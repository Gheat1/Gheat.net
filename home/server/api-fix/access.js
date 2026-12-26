'use strict';
/* Proves that a caller really signed in through Cloudflare Access.
 * A header being present proves nothing, anyone can send one. This checks the signature against Cloudflare's
 * published keys, and that the pass was made for this dashboard, by this team, and has not run out. */
const crypto = require('crypto');

function makeAccess(opt) {
  const issuer = opt.issuer, aud = opt.aud, origin = opt.origin, now = opt.now || Date.now;
  const load = opt.load || function () {
    return fetch(issuer + '/cdn-cgi/access/certs', { redirect: 'error', signal: AbortSignal.timeout(5000) }).then(function (r) { if (!r.ok) throw new Error('certs'); return r.json(); });
  };
  let keys = new Map(), at = 0, busy = null;
  function refresh() {
    if (!busy) busy = load().then(function (j) {
      const next = new Map();
      (j.keys || []).forEach(function (k) { if (k.kty === 'RSA' && k.kid) next.set(k.kid, crypto.createPublicKey({ key: k, format: 'jwk' })); });
      if (next.size) keys = next;
    }).catch(function () {}).then(function () { at = now(); busy = null; });
    return busy;
  }
  async function keyFor(kid) {
    if (now() - at > 36e5) await refresh();
    if (!keys.has(kid) && now() - at > 3e4) await refresh(); // keys rotate; look again, but not on every bad guess
    return keys.get(kid);
  }
  const part = function (s) { return JSON.parse(Buffer.from(s, 'base64url').toString('utf8')); };

  async function valid(token) {
    try {
      if (typeof token !== 'string' || token.length > 6000) return false;
      const p = token.split('.');
      if (p.length !== 3 || !p.every(function (s) { return /^[\w-]+$/.test(s); })) return false;
      const head = part(p[0]);
      if (head.alg !== 'RS256' || typeof head.kid !== 'string') return false;
      const key = await keyFor(head.kid);
      if (!key || !crypto.verify('RSA-SHA256', Buffer.from(p[0] + '.' + p[1]), key, Buffer.from(p[2], 'base64url'))) return false;
      const c = part(p[1]), t = now() / 1000;
      return c.iss === issuer && [].concat(c.aud).includes(aud) && typeof c.exp === 'number' && c.exp > t && !(c.nbf > t + 60);
    } catch (e) { return false; }
  }
  return async function authed(req) {
    // Signing in sets a cookie. Without this, another site could use it to press buttons on your behalf.
    if (req.method !== 'GET' && req.headers.origin !== origin) return false;
    const m = /(?:^|;\s*)CF_Authorization=([^;]+)/.exec(req.headers.cookie || '');
    return (await valid(req.headers['cf-access-jwt-assertion'])) || (!!m && await valid(m[1]));
  };
}
module.exports = { makeAccess };
