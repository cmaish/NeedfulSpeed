// Race courses. Any course can be driven in any world: each is a closed loop
// drawn from a few numbers, and the jumps, boosts and tunnel find their own spots.
import { mulberry32, smoothstep } from './util.js';
import { tameLoop, SHAPES } from './drawn.js';

// A loop described by radius wobbles, with a straight spliced in for the start.
//   r: size, w: [[lobes, amount, phase]...], s: straight length, q: squash, h: [[bumps, height, phase]...]
export function loopPoints({ r, w = [], s = 90, q = 1, h = [] }, count = 0) {
  const n = 720, P = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    let k = 1; for (const [f, amt, ph] of w) k += amt * Math.cos(f * a + ph);
    P.push([Math.cos(a) * r * k, -Math.sin(a) * r * k * q]);
  }
  let lo = 0, hi = 0;
  P.forEach((p, i) => { if (p[1] > P[lo][1]) lo = i; if (p[1] < P[hi][1]) hi = i; });
  const [ox, oz] = P[lo], out = [], m = (hi - lo + n) % n;
  for (let i = 0; i < n; i++) { const p = P[(lo + i) % n]; out.push([p[0] - ox + (i > 0 && i <= m ? s * 0.62 : -s * 0.38), p[1] - oz]); }
  out.splice(1, 0, [s * 0.62, 0]);
  // even spacing along the loop, starting on the straight at the origin
  const seq = [[0, 0], ...out.slice(1), out[0]], len = [0];
  for (let i = 1; i <= seq.length; i++) { const a = seq[i - 1], b = seq[i % seq.length]; len.push(len[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const L = len[seq.length], N = count || Math.round(L / 24), pts = [];
  let j = 0;
  for (let i = 0; i < N; i++) {
    const d = (i / N) * L; while (len[j + 1] < d) j++;
    const a = seq[j], b = seq[(j + 1) % seq.length], t = (d - len[j]) / Math.max(1e-6, len[j + 1] - len[j]);
    const env = smoothstep(s * 0.62 + 5, s * 0.62 + 80, d) * smoothstep(s * 0.38 + 5, s * 0.38 + 80, L - d);
    let y = 0; for (const [f, amt, ph] of h) y += amt * (0.5 + 0.5 * Math.sin((d / L) * Math.PI * 2 * f + ph));
    pts.push([a[0] + (b[0] - a[0]) * t, y * env, a[1] + (b[1] - a[1]) * t]);
  }
  return pts;
}

// tightest corner, closest neighbouring stretch and steepest hill of a loop
export function loopStats(pts) {
  const n = pts.length, D = []; // resample roughly every 6 m with a uniform Catmull-Rom
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => pts[(i + k + n) % n]), st = 4;
    for (let k = 0; k < st; k++) { const t = k / st, f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); D.push([f(0), f(1), f(2)]); }
  }
  const m = D.length; let L = 0, rad = 1e9, gap = 1e9, steep = 0;
  const acc = [0]; for (let i = 0; i < m; i++) { const a = D[i], b = D[(i + 1) % m]; const l = Math.hypot(b[0] - a[0], b[2] - a[2]); L += l; acc.push(L); steep = Math.max(steep, Math.abs(b[1] - a[1]) / l); }
  for (let i = 0; i < m; i++) {
    const a = D[(i - 2 + m) % m], b = D[i], c = D[(i + 2) % m];
    const ab = Math.hypot(b[0] - a[0], b[2] - a[2]), bc = Math.hypot(c[0] - b[0], c[2] - b[2]), ca = Math.hypot(a[0] - c[0], a[2] - c[2]);
    const cr = Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]));
    if (cr > 1e-6) rad = Math.min(rad, (ab * bc * ca) / (2 * cr));
    for (let j = i + 1; j < m; j++) { let ds = acc[j] - acc[i]; ds = Math.min(ds, L - ds); if (ds > 95) gap = Math.min(gap, Math.hypot(D[j][0] - b[0], D[j][2] - b[2])); }
  }
  return { L, rad, gap, steep };
}
const fine = (st, max = 1300) => st.rad > 21 && st.gap > 50 && st.steep < 0.19 && st.L > 480 && st.L < max;

// a brand new course from a number; keeps trying until it is nice to drive
export function randomCourse(seed) {
  const R = mulberry32(seed), rg = (a, b) => a + (b - a) * R();
  for (let k = 0; k < 400; k++) {
    const c = { r: rg(92, 135), q: rg(0.72, 1.05), s: rg(85, 120), w: [[2, rg(0, 0.22), rg(0, 6.3)], [3, rg(0.05, 0.24), rg(0, 6.3)], [5, rg(0, 0.09), rg(0, 6.3)]], h: [[2, rg(0, 8), rg(0, 6.3)], [3, rg(1, 6), rg(0, 6.3)]] };
    const pts = loopPoints(c); if (fine(loopStats(pts), 1050)) return pts;
  }
  return loopPoints(COURSES[2].loop);
}

export const COURSES = [
  { id: 'home', name: 'Home Track', emoji: '🏠' },
  { id: 'oval', name: 'Zoom Oval', emoji: '🥚', loop: { r: 88, q: 0.77, s: 110, h: [[1, 2, 0]] } },
  { id: 'bean', name: 'Jelly Bean', emoji: '🫘', loop: { r: 103, q: 0.81, s: 104, w: [[1, 0.108, 5.34], [2, 0.063, 0.11], [3, 0.232, 2.04], [4, 0.023, 4.24]], h: [[2, 6, 1], [3, 3, 2]] } },
  { id: 'worm', name: 'Wiggly Worm', emoji: '🐛', loop: { r: 145, q: 0.75, s: 97, w: [[7, 0.075, 3.8], [2, 0.135, 0.26], [1, 0.087, 0]], h: [[3, 4, 0]] } },
  { id: 'hills', name: 'Rolly Hills', emoji: '🎢', loop: { r: 126, q: 0.88, s: 97, w: [[2, 0.177, 2.65], [3, 0.055, 5.95], [4, 0.095, 1.49]], h: [[5, 9, 1.1], [2, 7, 1.56]] } },
  { id: 'star', name: 'Superstar', emoji: '⭐', loop: { r: 142, q: 0.95, s: 92, w: [[5, 0.187, 6.29]], h: [[5, 3, 0]] } },
  { id: 'tour', name: 'Grand Tour', emoji: '🌍', loop: { r: 189, q: 0.9, s: 108, w: [[2, 0.143, 5.7], [3, 0.222, 5.82], [4, 0.033, 3.96], [6, 0.044, 3.21]], h: [[3, 8, 1], [2, 5, 3]] } },
  { id: 'heart', name: 'Big Heart', emoji: '❤️', shape: 'heart', hills: [[2, 6, 1], [3, 3, 2]] },
  { id: 'cat', name: 'Kitty Cat', emoji: '🐱', shape: 'cat', hills: [[3, 5, 0], [2, 3, 2]] },
  { id: 'whale', name: 'Big Whale', emoji: '🐳', shape: 'whale', hills: [[4, 5, 1], [2, 4, 0]] },
  { id: 'mine', name: 'Draw One!', emoji: '✏️' },
  { id: 'surprise', name: 'Surprise!', emoji: '🎁' },
];
const shaped = new Map();
export function shapePoints(c) {
  if (!shaped.has(c.id)) shaped.set(c.id, tameLoop(SHAPES[c.shape], { L: 880, hills: c.hills }));
  return shaped.get(c.id);
}

// find good places for a tunnel, jumps and boost pads on any track
export function placeFeatures(track, { gravity = 32 } = {}) {
  const L = track.length, N = track.N, sp = track.spacing;
  const bend = (s0, s1) => { let m = 0; for (let s = s0; s <= s1; s += 3) m = Math.max(m, Math.abs(track.curv[((Math.round(s / sp) % N) + N) % N])); return m; };
  const land = gravity < 25 ? 52 : 36;
  // tunnel: the gentlest 70 m well away from the start
  let tunnel = null, best = 1 / 34;
  for (let s = L * 0.3; s < L * 0.82; s += 8) { const b = bend(s - 6, s + 78) + Math.abs(s / L - 0.55) * 0.012; if (b < best) { best = b; tunnel = [Math.round(s), Math.round(s + 72)]; } }
  const inT = (a, b) => tunnel && b > tunnel[0] - 14 && a < tunnel[1] + 14;
  const ramps = [];
  for (const lim of [1 / 90, 1 / 55]) for (let s = 58; s < L - 70 && ramps.length < 4; s += 4) {
    if (bend(s - 8, s + 9 + land) > lim || inT(s - 10, s + 9 + land)) continue;
    if (ramps.every((r) => Math.abs(r - s) > 135)) ramps.push(Math.round(s));
  }
  ramps.sort((a, b) => a - b);
  const boosts = [30];
  for (const lim of [1 / 90, 1 / 50]) for (let s = 90; s < L - 50 && boosts.length < 5; s += 5) {
    if (bend(s - 4, s + 26) > lim || inT(s - 6, s + 6)) continue;
    if (ramps.some((r) => s > r - 24 && s < r + 9 + land) || boosts.some((b) => Math.abs(b - s) < 105)) continue;
    boosts.push(Math.round(s));
  }
  return { ramps, boosts, tunnel };
}

// a little map for the picker
export function drawMap(canvas, pts, { road = '#ffffff', edge = '#23204a', mirror = false } = {}) {
  if (pts.turn) { const c = Math.cos(pts.turn), s = Math.sin(pts.turn); pts = pts.map(([x, y, z]) => [x * c - z * s, y, x * s + z * c]); } // drawings are shown the way they were drawn
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, m = mirror ? -1 : 1, n = pts.length;
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[2] * m), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const pad = W * 0.13, k = Math.min((W - pad * 2) / (x1 - x0), (H - pad * 2) / (z1 - z0));
  const X = (i) => W / 2 + (xs[((i % n) + n) % n] - (x0 + x1) / 2) * k, Y = (i) => H / 2 + (zs[((i % n) + n) % n] - (z0 + z1) / 2) * k;
  g.clearRect(0, 0, W, H); g.beginPath(); g.moveTo(X(0), Y(0));
  for (let i = 0; i < n; i++) g.bezierCurveTo(X(i) + (X(i + 1) - X(i - 1)) / 6, Y(i) + (Y(i + 1) - Y(i - 1)) / 6, X(i + 1) - (X(i + 2) - X(i)) / 6, Y(i + 1) - (Y(i + 2) - Y(i)) / 6, X(i + 1), Y(i + 1));
  g.closePath(); g.lineJoin = 'round';
  for (const [w, c] of [[0.105, edge], [0.07, road]]) { g.lineWidth = W * w; g.strokeStyle = c; g.stroke(); }
  g.setLineDash([W * 0.03, W * 0.035]); g.lineWidth = W * 0.012; g.strokeStyle = '#ffb400'; g.stroke(); g.setLineDash([]);
  const s = W * 0.028; for (let a = 0; a < 2; a++) for (let b = 0; b < 4; b++) { g.fillStyle = (a + b) % 2 ? '#ffffff' : '#23204a'; g.fillRect(X(0) - s + a * s, Y(0) - 2 * s + b * s, s, s); }
}
