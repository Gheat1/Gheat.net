/* gheat.net contact form. No dependencies.
 *
 *   GET  /contact/challenge   a signed, short lived, single use puzzle
 *   POST /contact/send        { name, reply, message, website, token, n }
 *
 * Listens on loopback only. Caddy is the one thing that talks to it.
 * Every message is written to disk first. The Discord ping is a courtesy on top.
 */
import { createServer } from 'node:http';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, open, readdir, readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const LIMITS = {
  body: 8192, name: 80, reply: 120, message: 4000, messageMin: 10,
  bits: 15, minAge: 2_000, maxAge: 20 * 60_000,
  window: 10 * 60_000, challenges: 40, attempts: 20, accepted: 4, acceptedDay: 12, globalHour: 60,
  stored: 5000, buckets: 20_000,
};

/* ---------- text ---------- */

// Control characters, bidirectional overrides and invisible joiners have no place in a
// message, and some of them can rewrite what a terminal or a chat window shows.
const UNSAFE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]|[\u{e0000}-\u{e007f}]/gu;
export const clean = (value, oneLine) => {
  let s = value.replace(/\r\n?/g, '\n').normalize('NFC').replace(UNSAFE, '');
  s = oneLine ? s.replace(/\s+/g, ' ') : s.replace(/\n{4,}/g, '\n\n\n');
  return s.trim();
};
const size = s => [...s].length;

export function validate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'invalid' };
  const allowed = new Set(['name', 'reply', 'message', 'website', 'token', 'n']);
  for (const key of Object.keys(input)) if (!allowed.has(key)) return { error: 'invalid' };
  for (const key of ['name', 'reply', 'message', 'website', 'token']) if (typeof input[key] !== 'string') return { error: 'invalid' };
  if (!Number.isSafeInteger(input.n) || input.n < 0) return { error: 'invalid' };
  const name = clean(input.name, true), reply = clean(input.reply, true), message = clean(input.message, false);
  if (!size(name) || size(name) > LIMITS.name) return { error: 'name' };
  if (size(reply) < 3 || size(reply) > LIMITS.reply) return { error: 'reply' };
  if (size(message) < LIMITS.messageMin || size(message) > LIMITS.message) return { error: 'message' };
  return { value: { name, reply, message }, trap: input.website !== '' };
}

/* ---------- puzzle ---------- */

export function makePuzzle(secret, now = Date.now) {
  const used = new Map();
  const sign = body => createHmac('sha256', secret).update(body).digest('base64url');
  return {
    issue() {
      const body = `${now()}.${randomBytes(16).toString('base64url')}.${LIMITS.bits}`;
      return { token: `${body}.${sign(body)}`, bits: LIMITS.bits };
    },
    check(token, n) {
      if (token.length > 200) return 'puzzle';
      const cut = token.lastIndexOf('.'), body = token.slice(0, cut);
      const got = Buffer.from(token.slice(cut + 1)), want = Buffer.from(sign(body));
      if (cut < 1 || got.length !== want.length || !timingSafeEqual(got, want)) return 'puzzle';
      const [issued, , bits] = body.split('.'), age = now() - Number(issued);
      if (age > LIMITS.maxAge) return 'expired';
      if (age < LIMITS.minAge) return 'fast';
      if (used.has(token)) return 'expired';
      const hash = createHash('sha256').update(`${token}.${n}`).digest();
      if (hash.readUInt32BE(0) >>> (32 - Number(bits)) !== 0) return 'puzzle';
      for (const [old, until] of used) { if (until > now()) break; used.delete(old); }
      used.set(token, now() + LIMITS.maxAge);
      return null;
    },
  };
}

/* ---------- rate limits ---------- */

export function makeLimiter(now = Date.now) {
  const seen = new Map();
  return (key, max, span) => {
    const t = now();
    let b = seen.get(key);
    if (!b || b.until <= t) {
      if (seen.size >= LIMITS.buckets) {
        for (const [k, v] of seen) if (v.until <= t) seen.delete(k);
        if (seen.size >= LIMITS.buckets) return false; // full of live entries: refuse, never grow
      }
      seen.set(key, b = { count: 0, until: t + span });
    }
    if (b.count >= max) return false;
    b.count++;
    return true;
  };
}

// One IPv6 customer holds at least a /64, so that is the unit worth counting.
export function network(ip) {
  const kind = isIP(ip);
  if (kind === 4) return ip;
  if (kind !== 6) return null;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  const [head, tail = ''] = ip.split('::'), h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const full = ip.includes('::') ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  return full.slice(0, 4).map(x => x.toLowerCase().replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

/* ---------- storage and ping ---------- */

export async function makeStore(dir) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  let count = (await readdir(dir)).filter(f => f.endsWith('.json')).length;
  return async record => {
    if (count >= LIMITS.stored) throw new Error('inbox is full');
    count++;
    try {
      const file = await open(join(dir, `${record.at.replace(/[:.]/g, '-')}-${randomBytes(6).toString('hex')}.json`), 'wx', 0o600);
      try { await file.writeFile(JSON.stringify(record, null, 2) + '\n'); await file.sync(); } finally { await file.close(); }
    } catch (err) { count--; throw err; }
  };
}

// Inside a code block nothing is a link, a mention or formatting.
export function discordBody({ name, reply, message }) {
  const box = s => '```\n' + s.replaceAll('`', '\u02cb') + '\n```';
  let short = '';
  for (const c of message) { if (short.length + c.length > 1500) break; short += c; } // Discord stops at 2000
  return {
    username: 'gheat.net', allowed_mentions: { parse: [] },
    content: `New message\n${box(`${name}\n${reply}`)}${box(short + (short.length < message.length ? '\n[the rest is in the inbox]' : ''))}`,
  };
}

export function makeDiscord(url) {
  if (!/^https:\/\/discord\.com\/api\/webhooks\/\d{5,25}\/[\w-]{20,120}$/.test(url)) throw new Error('that is not a Discord webhook address');
  return async record => {
    for (let i = 0; i < 3; i++) {
      try {
        const res = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000), headers: { 'content-type': 'application/json' }, body: JSON.stringify(discordBody(record)) });
        if (res.ok) return;
        if (res.status < 500 && res.status !== 429) break;
      } catch { /* try again */ }
      await new Promise(r => setTimeout(r, 2000 * (i + 1)));
    }
    console.error('ping failed, the message is safe in the inbox'); // never log the address or the message
  };
}

/* ---------- server ---------- */

const HEADERS = {
  'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'", 'cross-origin-resource-policy': 'same-origin', 'referrer-policy': 'no-referrer',
};

export function createApp({ origin, store, ping = null, secret = randomBytes(32), now = Date.now }) {
  const puzzle = makePuzzle(secret, now), allow = makeLimiter(now), salt = randomBytes(16);
  const send = (res, status, body, extra) => { res.writeHead(status, { ...HEADERS, ...extra }); res.end(JSON.stringify(body)); };
  const drop = (req, res, status, error, extra) => { send(res, status, { error }, { connection: 'close', ...extra }); req.resume(); };

  const read = req => new Promise((done, fail) => {
    const parts = []; let total = 0;
    req.on('data', c => { total += c.length; if (total > LIMITS.body) { fail(new Error('large')); req.removeAllListeners('data'); req.resume(); } else parts.push(c); });
    req.on('end', () => done(Buffer.concat(parts)));
    req.on('error', fail); req.on('aborted', () => fail(new Error('aborted')));
  });

  const server = createServer({ maxHeaderSize: 8192, requestTimeout: 10_000, headersTimeout: 5_000, keepAliveTimeout: 5_000 }, async (req, res) => {
    try {
      // Cloudflare sets this and the tunnel is the only way in. Hashed, so no address is ever kept.
      const net = network(String(req.headers['cf-connecting-ip'] ?? '')) ?? 'unknown';
      const who = createHash('sha256').update(salt).update(net).digest('base64url').slice(0, 22);

      if (req.url === '/contact/challenge') {
        if (req.method !== 'GET') return drop(req, res, 405, 'method', { allow: 'GET' });
        if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return drop(req, res, 403, 'origin');
        if (!allow(`c${who}`, LIMITS.challenges, LIMITS.window)) return drop(req, res, 429, 'busy', { 'retry-after': '600' });
        return send(res, 200, puzzle.issue());
      }
      if (req.url !== '/contact/send') return drop(req, res, 404, 'missing');
      if (req.method !== 'POST') return drop(req, res, 405, 'method', { allow: 'POST' });

      // Only this site's own page may send. A form or script anywhere else fails one of these.
      if (req.headers.origin !== origin) return drop(req, res, 403, 'origin');
      if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return drop(req, res, 403, 'origin');
      if (!/^application\/json(;\s*charset=utf-8)?$/i.test(req.headers['content-type'] ?? '')) return drop(req, res, 415, 'type');
      if (req.headers['content-encoding']) return drop(req, res, 415, 'type');
      if (Number(req.headers['content-length'] ?? 0) > LIMITS.body) return drop(req, res, 413, 'large');
      if (!allow(`a${who}`, LIMITS.attempts, LIMITS.window)) return drop(req, res, 429, 'busy', { 'retry-after': '600' });

      let raw;
      try { raw = await read(req); } catch (err) { return err.message === 'large' ? drop(req, res, 413, 'large') : res.destroy(); }
      let input;
      try { input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)); } catch { return send(res, 400, { error: 'invalid' }); }

      const { error, value, trap } = validate(input);
      if (error) return send(res, 422, { error });
      const bad = puzzle.check(input.token, input.n);
      if (bad) return send(res, 422, { error: bad });
      if (trap) return send(res, 200, { ok: true }); // a bot filled the hidden field: let it think it worked

      if (!allow(`d${who}`, LIMITS.acceptedDay, 864e5) || !allow(`s${who}`, LIMITS.accepted, LIMITS.window)) return send(res, 429, { error: 'busy' }, { 'retry-after': '600' });
      if (!allow('global', LIMITS.globalHour, 36e5)) return send(res, 503, { error: 'later' }, { 'retry-after': '3600' });

      const record = { at: new Date(now()).toISOString(), ...value };
      await store(record);
      send(res, 200, { ok: true });
      if (ping) Promise.resolve(ping(record)).catch(() => console.error('ping failed'));
    } catch (err) {
      console.error('contact:', err?.code ?? err?.message ?? 'error');
      if (!res.headersSent) send(res, 500, { error: 'later' }); else res.destroy();
    }
  });
  server.maxConnections = 200;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const origin = process.env.CONTACT_ORIGIN ?? 'https://gheat.net';
  const dir = process.env.CONTACT_DIR ?? (process.env.STATE_DIRECTORY && join(process.env.STATE_DIRECTORY, 'messages'));
  if (!dir) { console.error('set CONTACT_DIR'); process.exit(1); }
  let ping = null;
  if (process.env.CREDENTIALS_DIRECTORY) {
    const url = (await readFile(join(process.env.CREDENTIALS_DIRECTORY, 'discord-webhook'), 'utf8').catch(() => '')).trim();
    if (url) ping = makeDiscord(url);
  }
  const server = createApp({ origin, store: await makeStore(dir), ping });
  server.listen(Number(process.env.CONTACT_PORT ?? 8377), '127.0.0.1', () => console.log(`contact form ready, Discord ping ${ping ? 'on' : 'off'}`));
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });
}
