import { Liquid, Year, word, ridge, clamp, calm } from './dots.js';

const $ = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
const q = new Liquid($('#dots')), main = $('main'), day = $('#day'), home = $('#home'), replay = $('#replay');
const PAGES = all('[data-page]').map(s => s.dataset.page);
let page = null, shown = 'GHEAT', year = null, pointerX = null, launch = 0, back = 0;

/* ---------- the year on GitHub ---------- */

async function loadYear() {
  const res = await fetch('/site/year.json', { credentials: 'omit' });
  const { from, n } = await res.json();
  if (!/^\d{4}-\d\d-\d\d$/.test(from) || !Array.isArray(n) || n.length < 300 || n.length > 380 || !n.every(v => Number.isSafeInteger(v) && v >= 0)) throw new Error('year');
  return { from, n };
}
const when = d => d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
let idle = '';

/* ---------- layout ---------- */

// Name and year share one width and are centred in whatever room the footer leaves.
function fit() {
  const two = q.W < 760, cols = two ? 27 : 53, rows = two ? 15 : 7;
  const room = q.H - $('footer').offsetHeight - parseFloat(getComputedStyle(main).paddingBottom);
  const g = Math.min(q.W * .88 / 17.8, (room * .88 - 34) / (5.6 + rows * 17.8 / cols)), P = 17.8 * g / cols;
  const top = (room - (5.6 * g + rows * P + 34)) / 2;
  return { two, rows, cols, g, P, cy: top + 2.4 * g, y0: top + 5.6 * g };
}
function shape(w) {
  if (page) return word(w, home.offsetLeft, q.H * .02 + 68, Math.min(q.W * .72, 520), 17, true);
  const f = fit();
  return word(w, q.W / 2, f.cy, q.W * .88, f.g);
}
const settle = p => p.x / q.W * .2 + p.y / q.H * .08 + p.z * .05;

function say(w, o = {}) {
  shown = w;
  if (q.pre || q.dust.length) { q.pre = null; if (o.snap) q.dust = []; else q.gather(shape(w), settle); }
  const x = pointerX ?? q.W / 2;
  q.to(shape(w), { swirl: 2.4, wait: t => Math.abs(t[0] - x) / q.W * .2, ...o });
}

function yearDots() {
  const { two, rows, cols, P, g, cy, y0 } = fit(), x0 = q.W / 2 - (cols - 1) * P / 2;
  q.calP = P;
  replay.style.top = `${cy - 2.4 * g}px`; replay.style.height = `${4.8 * g}px`; day.style.top = `${y0 + P * rows + 6}px`;
  const first = new Date(`${year.from}T12:00:00Z`).getUTCDay();
  return year.n.map((v, i) => {
    const at = i + first, w = Math.floor(at / 7), low = two && w >= 27 ? 1 : 0;
    return [x0 + (w - low * 27) * P, y0 + P / 2 + (at % 7 + low * 8) * P, v ? P * (.17 + .32 * year.weight[i]) : P * .08];
  });
}
function showYear(on, snap) {
  if (!year) return;
  const to = yearDots();
  if (!q.cal.length) q.cal = to.map(([x, y], i) => ({ x, y: y + 30, r: 0, vx: 0, vy: 0, tx: x, ty: y + 30, tr: 0, n: null, w: 0, ...year.days[i] }));
  q.day = null; day.classList.toggle('on', on);
  q.cal.forEach((p, i) => {
    const [x, y, r] = to[i], t = on ? [x, y, r] : [x, y + 26, 0];
    if (snap || calm()) { [p.x, p.y, p.r] = t; [p.tx, p.ty, p.tr] = t; p.vx = p.vy = 0; p.n = null; } else { p.n = t; p.sw = 0; p.w = on ? .1 + x / q.W * .3 : x / q.W * .1; }
  });
  q.wake();
}
// Some of the mountain's own dots become the year.
function seedYear() {
  if (!year || !q.dust.length) return;
  const to = yearDots(), D = [...q.dust].sort((a, b) => a.x - b.x), N = D.length;
  day.classList.add('on');
  q.cal = to.map(([x, y, r], i) => {
    const o = D[clamp(Math.floor((i + Math.random() * 24 - 12) / to.length * N), 0, N - 1)];
    return { x: o.x, y: o.y, r: o.r, vx: 0, vy: 0, tx: o.x, ty: o.y, tr: o.r, n: [x, y, r], sw: 2 + Math.random() * 2.5, w: x / q.W * .17 + Math.random() * .1, ...year.days[i] };
  });
}

/* ---------- opening: a range rises, the light crosses it, it blows apart into the name and the year ---------- */

function opening() {
  clearTimeout(launch);
  q.d = []; q.L.clear(); q.want.clear(); q.dust = []; q.cal = []; q.day = null; q.pre = null; day.classList.remove('on');
  if (calm()) { showYear(true, true); return say('GHEAT', { snap: true }); }
  const { W, H } = q, P = clamp(W / 61, 9.5, 25), hw = Math.min(W * .47, H * .98), mh = Math.min(hw * .86, H * .56), base = fit().cy + mh * .6, cells = [];
  for (let j = 0; j * P < mh * 1.02; j++) for (let i = Math.ceil(-hw / P); i * P <= hw; i++) {
    const u = i * P / hw, v = (j + .35) * P / mh;
    if (ridge(u, v, 1) > 0) cells.push({ u, v });
  }
  const n = shape('GHEAT').dots.length, keep = new Set(Array.from({ length: n }, (_, i) => Math.floor((i + .5) * cells.length / n)));
  cells.forEach((c, i) => {
    const x = W / 2 + c.u * hw, y = base - c.v * mh, foot = base + P * .5;
    (keep.has(i) ? q.d : q.dust).push({ x, y: foot, r: 0, vx: 0, vy: 0, tx: x, ty: foot, tr: 0, z: Math.random(), cell: c, n: [x, y, 0], w: Math.abs(c.u + .03) * .17 + c.v * .04, go: 0 });
  });
  q.swirl = 0;
  let t = 0;
  q.pre = dt => {
    t += dt;
    const k = clamp((t - .08) / .66, 0, 1), light = -.9 + 1.9 * k * k * (3 - 2 * k);
    for (const set of [q.d, q.dust]) for (const p of set) if (p.cell && !p.n) p.tr = P * .51 * ridge(p.cell.u, p.cell.v, light);
  };
  q.wake();
  launch = setTimeout(() => { seedYear(); say('GHEAT', { swirl: 4, wait: t => .08 + t[0] / W * .17 }); }, 780);
}

/* ---------- pages ---------- */

function open(name, push = true) {
  clearTimeout(launch); clearTimeout(back);
  const was = page;
  page = name;
  if (!!was !== !!name || !q.cal.length) showYear(!name);
  for (const s of all('[data-page]')) s.hidden = s.dataset.page !== name;
  for (const b of all('[data-go]')) b.setAttribute('aria-expanded', String(b.dataset.go === name));
  home.hidden = !name; replay.hidden = !!name;
  say(name ? (name === 'Contact' && !$('#sent').hidden ? 'THANKS' : name.toUpperCase()) : 'GHEAT');
  document.title = name ? `${name}, Gheat` : 'Gheat, software engineer';
  if (push) history.pushState(null, '', name ? `#${name.toLowerCase()}` : location.pathname);
  scrollTo(0, 0);
}
// Only names on this list ever come out of the address bar.
const fromAddress = () => PAGES.find(p => `#${p.toLowerCase()}` === location.hash) ?? null;
const resting = () => page ? (page === 'Contact' && !$('#sent').hidden ? 'THANKS' : page.toUpperCase()) : 'GHEAT';
const peek = w => { clearTimeout(launch); clearTimeout(back); if (!q.cal.length && !page) { seedYear(); } if (shown !== w) say(w); };
const unpeek = ms => { clearTimeout(back); back = setTimeout(() => { if (shown !== resting()) say(resting()); }, ms); };

for (const b of all('[data-go]')) {
  b.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') peek(b.dataset.go.toUpperCase()); });
  b.addEventListener('pointerleave', () => unpeek(260));
  b.addEventListener('click', () => open(page === b.dataset.go ? null : b.dataset.go));
}
// Point at a project and the word becomes its name.
for (const a of all('[data-word]')) {
  a.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') peek(a.dataset.word); });
  a.addEventListener('pointerleave', () => unpeek(260));
  a.addEventListener('focus', () => peek(a.dataset.word));
  a.addEventListener('blur', () => unpeek(260));
}
home.addEventListener('click', () => open(null));
replay.addEventListener('click', opening);
addEventListener('popstate', () => { const p = fromAddress(); if (p !== page) open(p, false); });

main.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch') return;
  const box = q.cv.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
  pointerX = x;
  Object.assign(q.ptr, { x, y, on: !calm(), R: page ? 50 : q.W * .085, F: page ? 2600 : 9000 });
  if (!page && q.cal.length) {
    let hit = null, near = (q.calP * .8) ** 2;
    for (const p of q.cal) { const d = (p.tx - x) ** 2 + (p.ty - y) ** 2; if (p.tr && d < near) { near = d; hit = p; } }
    if (hit !== q.day) { q.day = hit; day.textContent = hit ? `${hit.v.toLocaleString('en-US')} on ${when(hit.date)}` : idle; }
  }
  q.wake();
});
main.addEventListener('pointerleave', () => { q.ptr.on = false; q.day = null; day.textContent = idle; q.wake(); });
new ResizeObserver(() => {
  if (q.cv.clientWidth === q.W && q.cv.clientHeight === q.H) return;
  q.size(); clearTimeout(launch); showYear(!page, true); say(shown, { snap: true });
}).observe(q.cv);

/* ---------- how long, worked out today ---------- */

for (const t of all('[data-since]')) {
  const [y, m] = t.dataset.since.split('-').map(Number), now = new Date(), months = (now.getFullYear() - y) * 12 + now.getMonth() + 1 - m + 1;
  if (!(months > 0 && months < 600)) continue;
  const Y = Math.floor(months / 12), M = months % 12, s = (n, w) => n ? `${n} ${w}${n > 1 ? 's' : ''}` : '';
  t.textContent = [s(Y, 'year'), s(M, 'month')].filter(Boolean).join(' ');
}

/* ---------- contact ---------- */

const form = $('#form'), status = $('#status'), button = $('#send'), sent = $('#sent');
const SAY = {
  name: ['name', 'Add your name.'], reply: ['reply', 'Add an email or Discord name so I can reply.'], message: ['message', 'Write at least ten characters.'],
  busy: [null, 'That’s a few messages in a row. Try again in ten minutes.'], offline: [null, 'You seem to be offline. Your message is still here.'], later: [null, 'That didn’t send. Your message is still here, try again in a minute.'],
};
const tell = key => {
  const [field, text] = SAY[key] ?? SAY.later;
  for (const f of form.elements) f.removeAttribute('aria-invalid');
  status.textContent = text;
  if (field) { form.elements[field].setAttribute('aria-invalid', 'true'); form.elements[field].focus(); }
};

/* A small sum the browser does while someone types. One person never notices it. A thousand fake messages would. */
let work = null;
async function solve() {
  const res = await fetch('/contact/challenge', { credentials: 'omit', cache: 'no-store' });
  if (!res.ok) throw new Error(res.status === 429 ? 'busy' : 'later');
  const { token, bits } = await res.json(), at = Date.now(), enc = new TextEncoder();
  if (typeof token !== 'string' || !(bits > 0 && bits <= 20)) throw new Error('later');
  for (let n = 0; ; n += 256) {
    const tries = await Promise.all(Array.from({ length: 256 }, (_, i) => crypto.subtle.digest('SHA-256', enc.encode(`${token}.${n + i}`))));
    const hit = tries.findIndex(b => new DataView(b).getUint32(0) >>> (32 - bits) === 0);
    if (hit >= 0) return { token, n: n + hit, at };
  }
}
const ready = () => { if (!work) { work = solve(); work.catch(() => { work = null; }); } return work; };
form.addEventListener('input', e => { if (e.target.getAttribute('aria-invalid')) { e.target.removeAttribute('aria-invalid'); status.textContent = ''; } });
form.addEventListener('focusin', () => ready().catch(() => {}), { once: true });

form.addEventListener('submit', async e => {
  e.preventDefault();
  if (button.disabled) return;
  const v = Object.fromEntries(['name', 'reply', 'message', 'website'].map(k => [k, form.elements[k].value]));
  if (!v.name.trim()) return tell('name');
  if (v.reply.trim().length < 3) return tell('reply');
  if ([...v.message.trim()].length < 10) return tell('message');
  for (const f of form.elements) f.removeAttribute('aria-invalid');
  button.disabled = true; status.textContent = 'Sending';
  try {
    for (let go = 0; go < 2; go++) {
      let sum = await ready();
      if (Date.now() - sum.at > 15 * 60_000) { work = null; sum = await ready(); }
      const wait = 2200 - (Date.now() - sum.at);
      if (wait > 0) await new Promise(r => setTimeout(r, wait));
      work = null; // each one works once
      const res = await fetch('/contact/send', { method: 'POST', credentials: 'omit', cache: 'no-store', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...v, token: sum.token, n: sum.n }), signal: AbortSignal.timeout(15_000) });
      if (res.ok) {
        form.reset(); status.textContent = ''; form.hidden = true; sent.hidden = false; sent.focus({ preventScroll: true });
        if (page === 'Contact') say('THANKS', { swirl: 4 });
        return;
      }
      const { error } = await res.json().catch(() => ({}));
      if (go === 0 && ['expired', 'puzzle', 'fast'].includes(error)) continue;
      return tell(error);
    }
    tell('later');
  } catch (err) {
    work = null;
    tell(navigator.onLine === false ? 'offline' : err.message);
  } finally { button.disabled = false; }
});
$('#again').addEventListener('click', () => { sent.hidden = true; form.hidden = false; form.elements.name.focus(); ready().catch(() => {}); if (page === 'Contact') say('CONTACT'); });

/* ---------- start ---------- */

try {
  year = await loadYear();
  const top = Math.max(...year.n), order = [...year.n].sort((a, b) => a - b), t0 = Date.parse(`${year.from}T12:00:00Z`);
  year.weight = year.n.map(v => .45 * Math.sqrt(v / top) + .55 * (order.indexOf(v) / order.length) ** 1.6);
  year.days = year.n.map((v, i) => ({ v, date: new Date(t0 + i * 864e5) }));
  idle = `${year.n.reduce((a, b) => a + b, 0).toLocaleString('en-US')} contributions in the last year`;
  day.textContent = idle;
  const box = $('#year'), cap = box.querySelector('p');
  cap.textContent = `${idle}. Each dot is a day.`; box.hidden = false;
  new Year(box.querySelector('canvas'), cap, year);
} catch { year = null; } // the page is fine without it
const first = fromAddress();
if (first) { page = null; q.to(shape('GHEAT'), { snap: true }); open(first, false); } else opening();
