import { Liquid, word, calm } from './dots.js';
const cv = document.querySelector('#dots'), main = document.querySelector('main'), base = main.dataset.word, q = new Liquid(cv);
let shown = base, back = 0, px = 0;
const shape = w => word(w, parseFloat(getComputedStyle(main).paddingLeft), 74, Math.min(q.W * .8, 660), 19, true);
const say = (w, o = {}) => { shown = w; q.to(shape(w), { swirl: 2.4, wait: t => Math.abs(t[0] - px) / 1600, ...o }); };
if (calm()) say(base, { snap: true });
else { const to = shape(base).dots; q.to(shape(base), { from: i => [to[i][0] + 40 + i * 5, 250 + Math.sin(i * .5) * 26, 0], wait: t => t[0] / 2400, swirl: 3.4 }); }
for (const a of document.querySelectorAll('[data-say]')) {
  const on = () => { clearTimeout(back); if (shown !== a.dataset.say) say(a.dataset.say); }, off = () => { clearTimeout(back); back = setTimeout(() => { if (shown !== base) say(base); }, 260); };
  a.addEventListener('pointerenter', e => e.pointerType === 'touch' || on()); a.addEventListener('pointerleave', off); a.addEventListener('focus', on); a.addEventListener('blur', off);
}
main.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; const b = cv.getBoundingClientRect(); px = e.clientX - b.left; Object.assign(q.ptr, { x: px, y: e.clientY - b.top, on: !calm() && e.clientY - b.top < 220, R: 54, F: 2800 }); q.wake(); });
main.addEventListener('pointerleave', () => { q.ptr.on = false; });
new ResizeObserver(() => { if (cv.clientWidth !== q.W) { q.size(); say(shown, { snap: true }); } }).observe(cv);

/* find as you type */
const find = document.querySelector('#find');
if (find) find.addEventListener('input', () => {
  const want = find.value.trim().toLowerCase(); let n = 0;
  for (const s of document.querySelectorAll('[data-list]')) { let any = false; for (const r of s.querySelectorAll('.row')) { const hit = r.textContent.toLowerCase().includes(want); r.hidden = !hit; if (hit) { any = true; n++; } } s.hidden = !any; }
  document.querySelector('#none').hidden = n > 0;
});
