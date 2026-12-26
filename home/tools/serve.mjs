/* Local copy of production: same headers (read out of the Caddy file), same form server.
 *   node tools/serve.mjs     http://localhost:4400
 *
 * http://localhost:4400/film lays an animation out as still frames, on a clock that does not depend on the tab being visible.
 *   ?t=.2,.5,.8   seconds to capture     ?go=Work    click that link first, then film the change
 *   ?p=/anode/    another page           ?w=390&h=844   phone size           ?cols=3 */
import { createServer, request } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp, makeStore } from '../server/contact.mjs';
const PORT = Number(process.env.PORT ?? 4400), ROOT = fileURLToPath(new URL('../public', import.meta.url));
const caddy = readFileSync(new URL('../server/gheat-site.caddy', import.meta.url), 'utf8');
const HEAD = Object.fromEntries([...caddy.slice(caddy.indexOf('header @gheat_front'), caddy.indexOf('@gheat_contact path')).matchAll(/^\t([A-Z][\w-]+) "(.*)"$/gm)].map(m => [m[1], m[2]]));
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png' };
// A clock the film page turns by hand. Runs before the page's own scripts.
const CLOCK = `(()=>{let now=0,id=0,frames=[],timers=[];performance.now=()=>now;requestAnimationFrame=f=>(frames.push([++id,f]),id);cancelAnimationFrame=i=>{frames=frames.filter(x=>x[0]!==i)};
setTimeout=(f,ms=0)=>(timers.push([++id,now+ms,f]),id);clearTimeout=i=>{timers=timers.filter(x=>x[0]!==i)};window.film={busy:()=>frames.length>0,go(ms){for(const end=now+ms;now<end-.01;){now=Math.min(end,now+1000/60);const due=timers.filter(t=>t[1]<=now);timers=timers.filter(t=>t[1]>now);due.forEach(t=>t[2]());const f=frames;frames=[];f.forEach(x=>x[1](now))}}}})()`;
const FILM = `<!doctype html><meta charset="utf-8"><title>Film</title><style>body{margin:0;padding:8px;background:#999;font:13px system-ui}#s{display:grid;gap:8px}figure{margin:0}canvas{display:block;width:100%;background:#fff}iframe{position:absolute;left:-9999px;border:0}</style><div id="s"></div><script>
(async()=>{const q=new URLSearchParams(location.search),W=+(q.get('w')||1440),H=+(q.get('h')||900),go=q.get('go'),T=(q.get('t')||(go?'0,.1,.2,.3,.4,.5,.7,.9,1.4':'.2,.5,.75,.9,1.05,1.2,1.3,1.4,1.8')).split(',').map(Number),wait=ms=>new Promise(r=>setTimeout(r,ms));
s.style.gridTemplateColumns='repeat('+(q.get('cols')||3)+',1fr)';const f=document.createElement('iframe');f.style.width=W+'px';f.style.height=H+'px';f.src='/film/page?p='+encodeURIComponent(q.get('p')||'/');document.body.append(f);await new Promise(r=>f.onload=r);
const w=f.contentWindow,d=f.contentDocument;for(let i=0;i<60&&!w.film.busy();i++)await wait(50);if(go){w.film.go(3000);d.querySelector('[data-go="'+CSS.escape(go)+'"]').click()}let at=0;
for(const t of T){w.film.go((t-at)*1000);at=t;const c=d.querySelector('#dots'),o=document.createElement('canvas');o.width=c.width/2;o.height=c.height/2;const g=o.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,o.width,o.height);g.drawImage(c,0,0,o.width,o.height);const b=document.createElement('figure');b.append(o,t+' s');s.append(b)}document.title='Film ready'})()</script>`;
const inbox = process.env.CONTACT_DIR ?? mkdtempSync(join(tmpdir(), 'gheat-inbox-'));
const form = createApp({ origin: `http://localhost:${PORT}`, store: await makeStore(inbox) });
form.listen(0, '127.0.0.1');
createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (path === '/contact/challenge' || path === '/contact/send') {
    const up = request({ host: '127.0.0.1', port: form.address().port, path: req.url, method: req.method, headers: { ...req.headers, 'cf-connecting-ip': '127.0.0.1' } }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', () => res.writeHead(502).end()); return req.pipe(up);
  }
  if (path === '/film' || path.startsWith('/film/')) {
    const q = new URL(req.url, 'http://x').searchParams;
    if (path === '/film/clock.js') return res.writeHead(200, { 'content-type': TYPE['.js'] }).end(CLOCK);
    if (path === '/film') return res.writeHead(200, { 'content-type': TYPE['.html'] }).end(FILM);
    const p = q.get('p') ?? '/', dir = p === '/' ? ROOT : ROOT.replace(/public$/, 'pages'), f = normalize(join(dir, p, 'index.html'));
    if (!f.startsWith(dir)) return res.writeHead(404).end();
    const page = await readFile(f, 'utf8').catch(() => null);
    return page ? res.writeHead(200, { 'content-type': TYPE['.html'] }).end(page.replace('<head>', '<head><script src="/film/clock.js"></script>')) : res.writeHead(404).end();
  }
  const older = /^\/(anode|shredsauce|OldPortfolio)\//.test(path), root = older ? ROOT.replace(/public$/, 'pages') : ROOT;
  const file = normalize(join(root, decodeURIComponent(path.endsWith('/') ? `${path}index.html` : path)));
  try { if (!file.startsWith(root)) throw 0; const body = await readFile(file); res.writeHead(200, { ...HEAD, 'content-type': TYPE[extname(file)] ?? 'application/octet-stream' }).end(body); }
  catch { res.writeHead(404, HEAD).end('Not found'); }
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}\nmessages land in ${inbox}`));
