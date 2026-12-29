// Little touches between and around the races: a star-shaped wipe, and stars that fly up to the score.
import { easeOutCubic } from './util.js';

// a star-shaped hole that closes on one screen and opens on the next
const starPath = (cx, cy, r, turn) => { let d = ''; for (let i = 0; i < 10; i++) { const a = turn + (i / 10) * Math.PI * 2 - Math.PI / 2, q = i % 2 ? r * 0.56 : r; d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * q).toFixed(1)} ${(cy + Math.sin(a) * q).toFixed(1)}`; } return d + 'Z'; };
const COLS = [['#ff4f7b', '#ffd23f'], ['#3f7bff', '#7fe0ff'], ['#8b4fe0', '#ff9ad5'], ['#1fae63', '#d8ff6a'], ['#ff7a1c', '#ffe98a']];
let pick = Math.floor(Math.random() * COLS.length), busy = null;
export const wiping = () => !!busy;
export function wipe(el, emoji, change, quick = false) {
  if (busy) return busy;
  if (quick) return Promise.resolve(change());
  const W = innerWidth, H = innerHeight, R = Math.hypot(W, H) * 1.05, cx = W / 2, cy = H / 2, [a, b] = COLS[pick = (pick + 1) % COLS.length], svg = el.querySelector('svg'), [p1, p2] = svg.querySelectorAll('path'), car = el.querySelector('i');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); p1.setAttribute('fill', b); p2.setAttribute('fill', a); car.textContent = emoji; el.hidden = false; el.classList.remove('shut');
  const all = `M0 0H${W}V${H}H0Z`, draw = (k) => { const r = R * k, t = (1 - k) * 1.5; p1.setAttribute('d', all + (r > 1 ? starPath(cx, cy, r, t) : '')); p2.setAttribute('d', all + (k > 0 ? starPath(cx, cy, r + Math.min(W, H) * 0.045 * Math.min(1, k * 6), t) : '')); };
  const go = (ms, f) => new Promise((done) => { const t0 = performance.now(), step = () => { const k = Math.min(1, (performance.now() - t0) / ms); f(k); if (k < 1) requestAnimationFrame(step); else done(); }; step(); });
  busy = (async () => {
    try {
      await go(340, (k) => draw(1 - easeOutCubic(k))); el.classList.add('shut');
      await change(); await new Promise((r) => setTimeout(r, 120)); // let the new picture settle
      el.classList.remove('shut'); await go(460, (k) => draw(k * k));
    } finally { el.hidden = true; busy = null; }
  })();
  return busy;
}

// a star hops from the road up to the score
let flying = 0;
export function flyStar(from, target, icon = '⭐') {
  if (flying > 7 || !target) return; const box = target.getBoundingClientRect(); if (!box.width) return;
  const e = document.createElement('span'); e.className = 'flyStar'; e.textContent = icon; document.body.appendChild(e); flying++;
  const x = box.left + box.height * 0.6, y = box.top + box.height / 2, mx = (from.x + x) / 2 + (from.x - x) * 0.25, my = Math.min(from.y, y) + Math.abs(from.y - y) * 0.2, at = (px, py, s) => `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -50%) scale(${s})`;
  const done = () => { e.remove(); flying--; };
  if (!e.animate) { done(); return; }
  e.animate([{ transform: at(from.x, from.y, 0.5), opacity: 0.9 }, { transform: at(mx, my, 1.25), opacity: 1, offset: 0.45 }, { transform: at(x, y, 0.5), opacity: 0.9 }], { duration: 480, easing: 'ease-in-out' }).finished.then(done, done);
}
