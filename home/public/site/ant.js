/* Langton's ant. On white: turn right, paint. On black: turn left, clear. */
const $ = s => document.querySelector(s), cv = $('#ant'), g = cv.getContext('2d'), S = 11, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let W, H, cells, ants, on = false, owed = 0, last = 0, steps = 0;
const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0], ink = getComputedStyle(document.body).color, paper = getComputedStyle(document.body).backgroundColor;
function dot(x, y, r) { g.fillStyle = paper; g.fillRect(x * S, y * S, S, S); if (r) { g.fillStyle = ink; g.beginPath(); g.arc(x * S + S / 2, y * S + S / 2, r, 0, 7); g.fill(); } }
const show = (x, y) => dot(x, y, cells[y * W + x] ? S * .4 : S * .07);
function reset() {
  const r = Math.max(2, devicePixelRatio || 1); W = Math.ceil(innerWidth / S); H = Math.ceil(innerHeight / S); cv.width = innerWidth * r; cv.height = innerHeight * r; g.setTransform(r, 0, 0, r, 0, 0);
  cells = new Uint8Array(W * H); ants = [{ x: W >> 1, y: (H >> 1) - 3, d: 0 }]; steps = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) show(x, y); draw();
}
const draw = () => { for (const a of ants) dot(a.x, a.y, S * .5); $('#steps').textContent = `${steps.toLocaleString('en-US')} steps`; };
function step(a) { const i = a.y * W + a.x; a.d = (a.d + (cells[i] ? 3 : 1)) % 4; cells[i] ^= 1; show(a.x, a.y); a.x = (a.x + DX[a.d] + W) % W; a.y = (a.y + DY[a.d] + H) % H; }
function tick(t) { if (!on) return; owed += Math.min(.1, (t - last) / 1000) * 2 ** $('#speed').value; last = t; while (owed >= 1) { ants.forEach(step); owed--; steps++; } draw(); requestAnimationFrame(tick); }
function run(v) { on = v; const b = $('#go'); b.dataset.label = v ? 'Stop' : 'Start'; b.firstElementChild.textContent = `[\u00a0${b.dataset.label}\u00a0]`; if (v) { last = performance.now(); requestAnimationFrame(tick); } }
$('#go').addEventListener('click', () => run(!on)); $('#reset').addEventListener('click', reset);
$('#more').addEventListener('click', () => { ants.push({ x: Math.random() * W | 0, y: Math.random() * H | 0, d: Math.random() * 4 | 0 }); draw(); });
let wait; addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(reset, 200); });
reset(); if (!still) run(true);
