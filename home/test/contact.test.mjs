import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { connect } from 'node:net';
import { mkdtemp, readdir, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LIMITS, clean, createApp, discordBody, makeDiscord, makeLimiter, makeStore, network } from '../server/contact.mjs';

const ORIGIN = 'https://gheat.net';
async function up(over = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'contact-')); let clock = Date.now(); const pings = [];
  const app = createApp({ origin: ORIGIN, store: await makeStore(dir), ping: async r => { pings.push(r); }, now: () => clock, ...over });
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  const get = (h = {}) => fetch(`${base}/contact/challenge`, { headers: { 'cf-connecting-ip': '203.0.113.7', ...h } });
  const post = (body, h = {}, raw) => fetch(`${base}/contact/send`, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN, 'cf-connecting-ip': '203.0.113.7', ...h }, body: raw ?? JSON.stringify(body) });
  const solved = async h => { const { token, bits } = await (await get(h)).json(); let n = 0; while (createHash('sha256').update(`${token}.${n}`).digest().readUInt32BE(0) >>> (32 - bits)) n++; return { token, n }; };
  const letter = async (o = {}, h) => { const s = await solved(h); clock += 3000; return { name: 'Ada', reply: 'ada@example.com', message: 'Hello, I have a job for you.', website: '', ...s, ...o }; };
  return { app, dir, base, get, post, solved, letter, pings, tick: ms => { clock += ms; }, files: () => readdir(dir), close: () => { app.closeAllConnections(); app.close(); } };
}
const err = async r => (await r.json()).error;

test('a real message is stored privately and pinged', async t => {
  const s = await up(); t.after(s.close);
  const r = await s.post(await s.letter()); assert.equal(r.status, 200);
  const [f] = await s.files(), m = JSON.parse(await readFile(join(s.dir, f), 'utf8'));
  assert.equal(m.name, 'Ada'); assert.deepEqual(Object.keys(m), ['at', 'name', 'reply', 'message']); // no address, no browser details
  assert.equal((await stat(join(s.dir, f))).mode & 0o777, 0o600); assert.equal(s.pings.length, 1);
});
test('other sites cannot send', async t => {
  const s = await up(); t.after(s.close); const m = await s.letter();
  for (const origin of ['https://evil.example', 'null', 'http://gheat.net', 'https://gheat.net.evil.example', '']) assert.equal((await s.post(m, { origin })).status, 403);
  assert.equal((await s.post(m, { 'sec-fetch-site': 'cross-site' })).status, 403);
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data', 'application/json, text/plain']) assert.equal((await s.post(m, { 'content-type': type })).status, 415);
  const r = await s.get(); assert.equal(r.headers.get('access-control-allow-origin'), null); assert.equal((await s.files()).length, 0);
});
test('puzzles cannot be skipped, forged, reused, rushed or hoarded', async t => {
  const s = await up(); t.after(s.close); const m = await s.letter();
  assert.equal(await err(await s.post({ ...m, n: m.n + 1 })), 'puzzle');
  const p = m.token.split('.'); assert.equal(await err(await s.post({ ...m, token: [p[0], p[1], '0', p[3]].join('.') })), 'puzzle');
  for (const token of ['', '.', 'a.b.c.d', 'x'.repeat(5000)]) assert.ok((await s.post({ ...m, token })).status === 422);
  assert.equal((await s.post(m)).status, 200); assert.equal(await err(await s.post(m)), 'expired');
  const fast = await s.solved(); assert.equal(await err(await s.post({ ...m, ...fast })), 'fast');
  const old = await s.letter(); s.tick(LIMITS.maxAge + 1); assert.equal(await err(await s.post(old)), 'expired');
  assert.equal((await s.files()).length, 1);
});
test('the same puzzle sent many times at once only works once', async t => {
  const s = await up(); t.after(s.close); const m = await s.letter();
  const all = await Promise.all(Array.from({ length: 12 }, () => s.post(m)));
  assert.equal(all.filter(r => r.status === 200).length, 1); assert.equal((await s.files()).length, 1);
});
test('bad input is refused', async t => {
  const s = await up(); t.after(s.close); const m = await s.letter();
  const cases = [{ name: '' }, { name: 'x'.repeat(81) }, { reply: 'a' }, { message: 'short' }, { message: 'x'.repeat(4001) }, { name: 5 }, { message: { $ne: null } }, { name: ['a'] }, { extra: 'x' }, { n: 1.5 }, { n: -1 }, { n: '1' }, { name: '\u200b\u202e  ' }];
  for (const c of cases) assert.equal((await s.post({ ...m, ...c }, { 'cf-connecting-ip': `198.51.100.${cases.indexOf(c)}` })).status, 422, JSON.stringify(c).slice(0, 50));
  const h = { 'cf-connecting-ip': '198.51.100.99' };
  for (const raw of ['', '{', 'null', '[]', '"x"', '{"__proto__":{"a":1}}']) assert.ok([400, 422].includes((await s.post(null, h, raw)).status), raw);
  assert.equal((await s.post(null, h, Buffer.from([0x7b, 0xff, 0xfe, 0x7d]))).status, 400);
  assert.equal((await s.files()).length, 0); assert.equal({}.a, undefined);
});
test('oversized bodies are cut off, with or without a declared length', async t => {
  const s = await up(); t.after(s.close);
  assert.equal((await s.post(null, {}, 'x'.repeat(20_000))).status, 413);
  const said = await new Promise((ok, no) => { const c = connect(s.app.address().port, '127.0.0.1'); let got = ''; c.on('data', d => { got += d; if (got.includes('\r\n')) { ok(got.split('\r\n')[0]); c.destroy(); } }); c.on('error', () => got || no(new Error('no answer')));
    c.write(`POST /contact/send HTTP/1.1\r\nHost: x\r\nOrigin: ${ORIGIN}\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n`); for (let i = 0; i < 12; i++) c.write(`400\r\n${'x'.repeat(1024)}\r\n`); });
  assert.match(said, /413/);
});
test('bots that fill the hidden field are told it worked and nothing is kept', async t => {
  const s = await up(); t.after(s.close);
  assert.equal((await s.post(await s.letter({ website: 'http://spam.example' }))).status, 200); assert.equal((await s.files()).length, 0); assert.equal(s.pings.length, 0);
});
test('one person is limited, everyone else is not, and there is a ceiling', async t => {
  const s = await up(); t.after(s.close); const sent = [];
  for (let i = 0; i < 6; i++) sent.push((await s.post(await s.letter())).status);
  assert.deepEqual(sent, [200, 200, 200, 200, 429, 429]);
  const h = { 'cf-connecting-ip': '198.51.100.1' }; assert.equal((await s.post(await s.letter({}, h), h)).status, 200);
  s.tick(LIMITS.window + 1); assert.equal((await s.post(await s.letter())).status, 200);
  const allow = makeLimiter(() => 0); for (let i = 0; i < LIMITS.buckets; i++) allow(`k${i}`, 1, 1e9); assert.equal(allow('one more', 1, 1e9), false);
});
test('moving around inside one IPv6 block does not dodge the limit', () => {
  assert.equal(network('2001:db8:1:2::1'), network('2001:0db8:0001:0002:ffff:ffff:ffff:ffff')); assert.notEqual(network('2001:db8:1:2::1'), network('2001:db8:1:3::1'));
  assert.equal(network('::ffff:203.0.113.7'), '203.0.113.7'); assert.equal(network('nonsense'), null); assert.equal(network('1.2.3.4, 5.6.7.8'), null);
});
test('text cannot attack a terminal or Discord', () => {
  assert.equal(clean('a\u001b[31mred\u0000\u202egnp', true), 'a[31mredgnp'); assert.equal(clean('one\r\ntwo\nthree', true), 'one two three'); assert.equal(clean('👨‍👩‍👧 zoë', true), '👨‍👩‍👧 zoë');
  const b = discordBody({ name: '@everyone', reply: '```', message: '```\n@everyone [free](https://evil.example)' });
  assert.deepEqual(b.allowed_mentions, { parse: [] }); assert.equal(b.content.split('```').length, 5); assert.ok(discordBody({ name: 'n'.repeat(80), reply: 'r'.repeat(120), message: '😀'.repeat(4000) }).content.length < 2000);
  for (const u of ['http://discord.com/api/webhooks/123456/abc', 'https://discord.com.evil.example/api/webhooks/1/x', 'https://127.0.0.1/', 'file:///etc/passwd']) assert.throws(() => makeDiscord(u));
});
test('nothing else is reachable and answers are locked down', async t => {
  const s = await up(); t.after(s.close);
  for (const p of ['/', '/contact', '/contact/send/', '/contact/../etc/passwd', '/contact/send?x=1']) assert.equal((await fetch(s.base + p)).status, 404, p);
  assert.equal((await fetch(`${s.base}/contact/send`)).status, 405); assert.equal((await fetch(`${s.base}/contact/challenge`, { method: 'POST' })).status, 405);
  const h = (await s.get()).headers; assert.equal(h.get('cache-control'), 'no-store'); assert.equal(h.get('x-content-type-options'), 'nosniff'); assert.match(h.get('content-security-policy'), /default-src 'none'/);
});
test('a full or broken disk is reported, never hidden', async t => {
  const s = await up({ store: async () => { throw new Error('disk'); } }); t.after(s.close);
  const r = await s.post(await s.letter()); assert.equal(r.status, 500); assert.equal(await err(r), 'later'); assert.equal(s.pings.length, 0);
});
