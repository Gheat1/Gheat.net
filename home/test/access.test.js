const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { makeAccess } = require('../server/api-fix/access.js');
const iss = 'https://team.example', aud = 'app', mk = () => crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), good = mk(), evil = mk();
const b = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url'), t = Math.floor(Date.now() / 1000);
const make = (c = {}, h = {}, k = good.privateKey) => { const s = `${b({ alg: 'RS256', kid: 'k1', ...h })}.${b({ iss, aud: [aud], exp: t + 60, nbf: t - 5, ...c })}`; return `${s}.${crypto.sign('RSA-SHA256', Buffer.from(s), k).toString('base64url')}`; };
let loads = 0; const authed = makeAccess({ issuer: iss, aud, origin: 'https://gheat.net', load: async () => { loads++; return { keys: [{ ...good.publicKey.export({ format: 'jwk' }), kid: 'k1' }] }; } });
const ask = (tok, o = {}) => authed({ method: 'GET', headers: { ...(tok === undefined ? {} : { 'cf-access-jwt-assertion': tok }) }, ...o });
test('a genuine sign in works, as header or cookie', async () => { assert.equal(await ask(make()), true); assert.equal(await authed({ method: 'GET', headers: { cookie: `a=1; CF_Authorization=${make()}; b=2` } }), true); });
test('everything forged is refused', async () => {
  const real = make().split('.'), none = `${b({ alg: 'none', kid: 'k1' })}.${real[1]}.`;
  const hs = (() => { const s = `${b({ alg: 'HS256', kid: 'k1' })}.${real[1]}`; return `${s}.${crypto.createHmac('sha256', good.publicKey.export({ type: 'spki', format: 'pem' })).update(s).digest('base64url')}`; })();
  for (const [n, x] of Object.entries({ missing: undefined, fake: 'fake', empty: '', none, 'none with a tail': none + 'x', 'public key as a password': hs, 'wrong signer': make({}, {}, evil.privateKey), 'edited contents': [real[0], b({ iss, aud, exp: t + 9e9 }), real[2]].join('.'), expired: make({ exp: t - 1 }), 'no expiry': make({ exp: undefined }), 'not yet': make({ nbf: t + 900 }), 'another app': make({ aud: ['other'] }), 'another team': make({ iss: 'https://evil.example' }), 'unknown key': make({}, { kid: 'zz' }), huge: 'a'.repeat(9000) })) assert.equal(await ask(x), false, n);
});
test('another site cannot press buttons with your cookie', async () => { const c = { cookie: `CF_Authorization=${make()}` }; assert.equal(await authed({ method: 'POST', headers: { ...c, origin: 'https://evil.example' } }), false); assert.equal(await authed({ method: 'POST', headers: c }), false); assert.equal(await authed({ method: 'POST', headers: { ...c, origin: 'https://gheat.net' } }), true); });
test('bad guesses do not hammer Cloudflare', async () => { const n = loads; for (let i = 0; i < 50; i++) await ask(make({}, { kid: `g${i}` })); assert.ok(loads - n <= 1); });
test('if Cloudflare cannot be reached nobody gets in', async () => { const off = makeAccess({ issuer: iss, aud, origin: 'x', load: async () => { throw new Error(); } }); assert.equal(await off({ method: 'GET', headers: { 'cf-access-jwt-assertion': make() } }), false); });
