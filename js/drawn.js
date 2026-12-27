// Turns any line, even a toddler's scribble, into a track that is nice to
// drive: one closed loop, no tight corners, no stretches bumping into each
// other, and a straight for the start.
import { smoothstep } from './util.js';

const PI = Math.PI, TAU = PI * 2;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lengthOf = (p) => { let L = 0; for (let i = 0; i < p.length; i++) L += dist(p[i], p[(i + 1) % p.length]); return L; };

// n evenly spaced points round a closed line
function respace(p, n) {
  const m = p.length, L = lengthOf(p), out = []; let i = 0, a = 0, l = dist(p[0], p[1 % m]);
  for (let k = 0; k < n; k++) {
    const d = (k / n) * L; while (a + l < d && i < m - 1) { a += l; i++; l = dist(p[i], p[(i + 1) % m]); }
    const t = l ? (d - a) / l : 0, u = p[i], v = p[(i + 1) % m]; out.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]);
  }
  return out;
}
const blur = (p, k = 0.5) => { const n = p.length; return p.map((b, i) => { const a = p[(i + n - 1) % n], c = p[(i + 1) % n]; return [b[0] + ((a[0] + c[0]) / 2 - b[0]) * k, b[1] + ((a[1] + c[1]) / 2 - b[1]) * k]; }); };
function crosses(p) {
  const n = p.length, s = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const a = p[i], b = p[i + 1], c = p[j], d = p[(j + 1) % n];
    if (s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0) return true;
  }
  return false;
}

// scribbles that cross themselves: colour them in and walk round the outside
function outline(p) {
  const G = 72, xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), k = (G - 18) / Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0, 1e-6);
  const g = new Uint8Array(G * G), pen = 3.4;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], st = Math.max(1, Math.ceil(dist(a, b) * k));
    for (let j = 0; j < st; j++) {
      const x = (a[0] + ((b[0] - a[0]) * j) / st - x0) * k + 9, y = (a[1] + ((b[1] - a[1]) * j) / st - y0) * k + 9;
      for (let v = Math.floor(y - pen); v <= y + pen; v++) for (let u = Math.floor(x - pen); u <= x + pen; u++) if ((u - x) ** 2 + (v - y) ** 2 <= pen * pen && u > 0 && v > 0 && u < G - 1 && v < G - 1) g[v * G + u] = 1;
    }
  }
  const stack = [0]; g[0] = 2; // everything the outside can reach
  while (stack.length) { const i = stack.pop(), x = i % G, y = (i / G) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = x + a, v = y + b, j = v * G + u; if (u >= 0 && v >= 0 && u < G && v < G && !g[j]) { g[j] = 2; stack.push(j); } } }
  const solid = (x, y) => g[y * G + x] !== 2;
  // follow the border with the inside on the right
  let sx = -1, sy = 0; for (let i = 0; i < G * G && sx < 0; i++) if (g[i] !== 2) { sx = i % G; sy = (i / G) | 0; }
  const out = [], D = [[1, 0], [0, 1], [-1, 0], [0, -1]]; let x = sx, y = sy, d = 0;
  do {
    out.push([x, y]);
    const cell = (o) => { const [ax, ay] = D[d], px = -ay * o, py = ax * o; return solid(Math.floor(x + ax * 0.5 + px * 0.5), Math.floor(y + ay * 0.5 + py * 0.5)); };
    if (cell(-1)) d = (d + 3) % 4; else if (!cell(1)) d = (d + 1) % 4;
    x += D[d][0]; y += D[d][1];
  } while ((x !== sx || y !== sy) && out.length < 9000);
  return out;
}

const N = 240, RAD = 26, GAP = 56;
// how tight and how crowded is it? also says where
function trouble(p, L) {
  const n = p.length, ds = L / n, bad = new Float32Array(n), push = p.map(() => [0, 0]); let rad = 1e9, gap = 1e9;
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 2) % n], b = p[i], c = p[(i + 2) % n], t = Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])));
    const r = (dist(a, b) + dist(b, c)) / 2 / Math.max(t, 1e-6); rad = Math.min(rad, r); if (r < RAD * 1.15) bad[i] = 1;
    for (let j = i + 1; j < n; j++) {
      let s = (j - i) * ds; s = Math.min(s, L - s); if (s < 100) continue;
      const d = dist(b, p[j]); if (d < gap) gap = d;
      if (d < GAP * 1.12) { const f = ((GAP * 1.12 - d) * 0.32) / Math.max(d, 1), x = (b[0] - p[j][0]) * f, y = (b[1] - p[j][1]) * f; push[i][0] += x; push[i][1] += y; push[j][0] -= x; push[j][1] -= y; bad[i] = bad[j] = Math.max(bad[i], 0.4); }
    }
  }
  return { rad, gap, bad, push };
}
const cap = (v, m) => { const l = Math.hypot(v[0], v[1]); return l > m ? [(v[0] / l) * m, (v[1] / l) * m] : v; };

// line: [[x, y], ...] in any units. Returns [[x, height, z], ...] ready for a Track,
// with .turn = how far the drawing was turned to put the start straight along x.
export function tameLoop(line, { L = 820, hills = [[2, 5, 1], [3, 3, 2]], straight = 128 } = {}) {
  let p = respace(line, 200);
  const messy = crosses(p); if (messy) p = outline(p);
  p = respace(p, N); for (let k = 0; k < (messy ? 26 : 5); k++) p = blur(p);
  const fit = () => { p = respace(p, N); const k = L / lengthOf(p); p = p.map((q) => [q[0] * k, q[1] * k]); };
  fit();
  // ease every trouble spot a little at a time; keep() may put some points back
  const settle = (rounds, keep) => {
    for (let it = 0; it < rounds; it++) {
      const t = trouble(p, L); if (t.rad > RAD && t.gap > GAP && (!keep || it > 30)) return true;
      let w = t.bad; for (let k = 0; k < 6; k++) w = w.map((v, i) => Math.max(v * 0.97, (w[(i + 1) % N] + w[(i + N - 1) % N]) / 2)); // spread to the neighbours
      const q = blur(p, 1), all = 0.05 + Math.min(0.6, it / 160);
      p = p.map((a, i) => { const v = cap(t.push[i], 2.5), k = Math.max(all, w[i]); return [a[0] + (q[i][0] - a[0]) * k + v[0], a[1] + (q[i][1] - a[1]) * k + v[1]]; });
      if (it > 50 && L < 1080) L *= 1.004;
      if (keep) keep(); else fit();
    }
    return false;
  };
  settle(420);
  // the straightest stretch becomes the start
  const w = Math.round(straight / (L / N)), G = 6;
  const bend = (i) => { let sum = 0; for (let k = -G; k <= w + G; k += G) { const a = p[(i + k - G + N) % N], b = p[(i + k + N) % N], c = p[(i + k + G + N) % N]; sum += Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))) * (k < 0 || k > w ? 0.5 : 1); } return sum; };
  let at = 0, best = 1e9; for (let i = 0; i < N; i++) { const b = bend(i); if (b < best) { best = b; at = i; } }
  p = [...p.slice(at), ...p.slice(0, at)]; p = [...p.slice(-20), ...p.slice(0, -20)]; // it now begins at 20
  let ux = 1, uy = 0;
  settle(500, () => {
    let mx = 0, my = 0; for (let i = 20; i <= 20 + w; i++) { mx += p[i][0] / (w + 1); my += p[i][1] / (w + 1); }
    const a = p[20], b = p[20 + w], l = dist(a, b); ux = (b[0] - a[0]) / l; uy = (b[1] - a[1]) / l;
    for (let i = 20; i <= 20 + w; i++) { // firm in the middle, soft towards the ends so there is no kink
      const e = Math.min(i - 20, 20 + w - i) / w, f = smoothstep(0, 0.27, e) ** 2, t = (p[i][0] - mx) * ux + (p[i][1] - my) * uy; p[i] = [p[i][0] + (mx + ux * t - p[i][0]) * f, p[i][1] + (my + uy * t - p[i][1]) * f];
    }
    const k = L / lengthOf(p); p = p.map((q) => [q[0] * k, q[1] * k]);
  });
  // start a little under half way along the straight, heading along +x
  const o = p[20 + Math.round(w * 0.42)], turn = Math.atan2(uy, ux), c = Math.cos(-turn), s = Math.sin(-turn), st = 20 + Math.round(w * 0.42);
  L = lengthOf(p); const M = Math.round(L / 15), out = [], even = respace([...p.slice(st), ...p.slice(0, st)], M);
  for (let i = 0; i < M; i++) {
    const d = (i / M) * L, x = even[i][0] - o[0], y = even[i][1] - o[1], env = smoothstep(62, 135, d) * smoothstep(40, 115, L - d);
    let h = 0; for (const [f, amt, ph] of hills) h += amt * (0.5 + 0.5 * Math.sin((d / L) * TAU * f + ph));
    out.push([x * c - y * s, h * env, x * s + y * c]);
  }
  out.turn = turn;
  return out;
}

// keep a drawing small enough to save: whole numbers from 0 to 999
export function packLine(p) {
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), k = 999 / Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0, 1);
  return respace(p, 110).map((q) => [Math.round((q[0] - x0) * k), Math.round((q[1] - y0) * k)]);
}

// a few pictures you can drive round
const arc = (cx, cy, r, a0, a1, n = 24, ry = r) => Array.from({ length: n }, (_, i) => { const a = a0 + ((a1 - a0) * i) / (n - 1); return [cx + Math.cos(a) * r, cy + Math.sin(a) * ry]; });
export const SHAPES = {
  heart: Array.from({ length: 120 }, (_, i) => { const t = (i / 120) * TAU + Math.PI; return [16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]; }),
  cat: [...arc(0, 0, 10, 2.2, 3.75, 20, 8.4), [-10.2, -12], [-4, -7.6], [4, -7.6], [10.2, -12], ...arc(0, 0, 10, -0.6, 0.94, 20, 8.4), [3, 8.4], [-3, 8.4]],
  whale: [[-13, 1], [-12, -4.5], [-7, -7.5], [0, -7.5], [6, -5], [10, -1.5], [12, -5.5], [10.5, -10.5], [15, -9.5], [19.5, -10.5], [17.5, -5], [15.5, 1], [11, 6.5], [3, 8.2], [-7, 8], [-12, 5.5]],
  blocks: [[-9, 0], [3, 0], [3, 3.6], [10, 3.6], [10, -4], [6, -4], [6, -9], [-3, -9], [-3, -5.4], [-9, -5.4]],
  horseshoe: [...arc(0, 0, 11, 2.35, 6.9 + 0.6, 40), [6, 11], [3.4, 6.5], ...arc(0, 0, 4.9, 6.9, 2.7, 18), [-5.5, 6.5], [-8.6, 11.2]],
  ghost: [...arc(0, -4, 7, PI, PI * 2, 24), [7.4, 4], [8.6, 9], [5.6, 11], [2.7, 7.4], [0, 10.4], [-2.7, 7.4], [-5.6, 11], [-8.6, 9], [-7.4, 4]],
  cloud: [...arc(-7.5, 1, 4.4, PI * 0.62, PI * 1.55, 14), ...arc(-1, -3, 6, PI * 1.08, PI * 1.86, 16), ...arc(7.6, 0.6, 4.8, PI * 1.36, PI * 2.4, 14), [3, 5.2], [-3, 5.2]],
  boot: [[-6, -11], [5, -11], [5, -1], [8, 2], [14, 3.4], [15.5, 7], [13, 10], [4, 10], [0.5, 8.2], [-3, 10], [-7, 9.4], [-7.6, 4]],
  bone: [[-9, -3.2], [9, -3.2], ...arc(12.5, -5.2, 4.6, 2.7, 5.4 + 1.1, 12), ...arc(12.5, 5.2, 4.6, -0.4, 3.5, 12), [9, 3.2], [-9, 3.2], ...arc(-12.5, 5.2, 4.6, -0.4, 3.5, 12), ...arc(-12.5, -5.2, 4.6, 2.7, 6.5, 12)],
};
