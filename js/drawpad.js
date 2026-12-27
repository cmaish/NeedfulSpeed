// The drawing screen: scribble with a finger, and a little car lays a real
// road along whatever was drawn.
import { tameLoop, packLine } from './drawn.js';

const CRAYON = ['#ff4f7b', '#ff8a2c', '#ffc61a', '#46c95a', '#2fa8ff', '#9a5cff'];
export class DrawPad {
  constructor(canvas, { ready = () => {}, start = () => {}, tooSmall = () => {}, tick = () => {} } = {}) {
    Object.assign(this, { canvas, g: canvas.getContext('2d'), ready, start, tooSmall, tick, line: [], breaks: new Set(), pts: null, wait: 0, t: 0, emoji: '🚗', seed: [] });
    this.id = null;
    const at = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    canvas.addEventListener('pointerdown', (e) => {
      if (this.id !== null) return; e.preventDefault(); this.id = e.pointerId; try { canvas.setPointerCapture(e.pointerId); } catch { /* not a real finger */ }
      if (this.pts) this.clear(); // drawing again starts a new one
      if (this.line.length) this.breaks.add(this.line.length);
      this.line.push(at(e)); this.wait = 0; this.start();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.id) return;
      for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const p = at(c), q = this.line[this.line.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 4) { this.line.push(p); if (this.line.length % 6 === 0) this.tick(); } }
    });
    // lifting the finger for a moment is fine: carry on and it joins up
    const up = (e) => { if (e.pointerId === this.id) { this.id = null; this.wait = 0.75; } };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  }
  size() {
    const c = this.canvas, d = Math.min(2, window.devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); this.place(); }
    this.w = w; this.h = h; this.g.setTransform(d, 0, 0, d, 0, 0);
  }
  clear() { this.line = []; this.breaks.clear(); this.pts = null; this.wait = 0; this.saved = null; }
  // show a drawing made earlier
  open(saved) { this.clear(); this.id = null; this.size(); if (saved) { this.saved = saved; this.build(saved); this.t = 9; } }
  build(line) {
    this.pts = tameLoop(line); this.t = 0;
    const c = Math.cos(this.pts.turn), s = Math.sin(this.pts.turn); this.flat = this.pts.map(([x, , z]) => [x * c - z * s, x * s + z * c]);
    this.len = this.flat.map((p, i, a) => Math.hypot(a[(i + 1) % a.length][0] - p[0], a[(i + 1) % a.length][1] - p[1]));
    this.deco = Array.from({ length: 26 }, (_, i) => [(i * 0.7549 + 0.13) % 1, (i * 0.5698 + 0.07) % 1, i % 5]);
    this.place();
  }
  // fit the road over the drawing, or into the middle of the page
  place() {
    if (!this.pts) return;
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight, box = (p) => { const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
    const b = box(this.flat), top = H * 0.17, low = H * 0.8, room = Math.min((W * 0.8) / (b[2] - b[0]), (low - top) / (b[3] - b[1]));
    let k = room, cx = W / 2, cy = (top + low) / 2;
    if (this.line.length > 3) { const a = box(this.line); k = Math.min(room, Math.max(room * 0.55, Math.max((a[2] - a[0]) / (b[2] - b[0]), (a[3] - a[1]) / (b[3] - b[1])))); cx = (a[0] + a[2]) / 2; cy = (a[1] + a[3]) / 2; }
    const hw = ((b[2] - b[0]) * k) / 2, hh = ((b[3] - b[1]) * k) / 2; cx = Math.min(W * 0.92 - hw, Math.max(W * 0.08 + hw, cx)); cy = Math.min(low - hh, Math.max(top + hh, cy));
    this.road = this.flat.map(([x, y]) => [cx + (x - (b[0] + b[2]) / 2) * k, cy + (y - (b[1] + b[3]) / 2) * k]);
  }
  update(dt) {
    this.size(); this.t += dt;
    if (this.wait > 0 && this.id === null && (this.wait -= dt) <= 0) {
      let L = 0; for (let i = 1; i < this.line.length; i++) L += Math.hypot(this.line[i][0] - this.line[i - 1][0], this.line[i][1] - this.line[i - 1][1]);
      if (L < Math.min(this.w, this.h) * 0.35) { this.clear(); this.tooSmall(); } else { this.saved = packLine(this.line); this.build(this.saved); this.ready(this.saved); }
    }
    this.paint();
  }
  paint() {
    const { g, w, h, t } = this, U = Math.min(w, h);
    g.clearRect(0, 0, w, h); g.lineCap = g.lineJoin = 'round';
    // crayon
    if (this.line.length > 1) {
      g.globalAlpha = this.pts ? Math.max(0, 1 - this.t * 0.8) * 0.8 : 1; let d = 0;
      for (let i = 1; i < this.line.length; i++) {
        const a = this.line[i - 1], b = this.line[i]; if (this.breaks.has(i)) continue;
        d += Math.hypot(b[0] - a[0], b[1] - a[1]); g.strokeStyle = CRAYON[Math.floor(d / (U * 0.16)) % CRAYON.length]; g.lineWidth = U * (0.026 + 0.004 * Math.sin(i * 1.7)); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      }
      g.globalAlpha = 1;
    } else if (!this.pts) { // a wiggly hint and a pointing finger
      const cx = w / 2, cy = h * 0.49, rx = Math.min(w * 0.3, h * 0.42), ry = h * 0.2, P = (a) => [cx + Math.cos(a) * rx * (1 + 0.13 * Math.cos(3 * a)), cy + Math.sin(a) * ry * (1 + 0.13 * Math.cos(3 * a))];
      g.setLineDash([U * 0.012, U * 0.04]); g.lineWidth = U * 0.014; g.strokeStyle = 'rgba(70,80,130,0.35)'; g.beginPath(); for (let k = 0; k <= 90; k++) g.lineTo(...P((k / 90) * 6.2832)); g.stroke(); g.setLineDash([]);
      const [x, y] = P(t * 1.3 - 1.6); g.font = `${U * 0.13}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'top'; g.fillText('👆', x + U * 0.012, y);
    }
    if (!this.pts) return;
    const R = this.road, n = R.length, f = Math.min(1, t / 1.6), done = f >= 1, m = Math.round(f * n), trace = (c) => { g.beginPath(); for (let i = 0; i <= m; i++) g.lineTo(...R[i % n]); if (done) g.closePath(); g.stroke(); void c; };
    // trees and flowers spring up around it
    g.textAlign = 'center'; g.textBaseline = 'middle';
    this.deco.forEach(([u, v, k], i) => {
      const x = w * (0.05 + u * 0.9), y = h * (0.17 + v * 0.62), pop = Math.min(1, Math.max(0, t * 1.2 - 0.4 - i * 0.05)); if (pop <= 0) return;
      let near = 1e9; for (let j = 0; j < n; j += 2) near = Math.min(near, Math.hypot(R[j][0] - x, R[j][1] - y)); if (near < U * 0.085) return;
      g.font = `${U * 0.06 * (pop < 1 ? pop * 1.15 : 1)}px sans-serif`; g.fillText('🌳🌼🌲🍄🌷'.match(/./gu)[k], x, y);
    });
    for (const [wd, c] of [[0.082, '#ffffff'], [0.07, '#ff5d73'], [0.056, '#4a5170']]) { g.lineWidth = U * wd; g.strokeStyle = c; trace(); }
    g.setLineDash([U * 0.022, U * 0.026]); g.lineWidth = U * 0.007; g.strokeStyle = '#ffd23f'; trace(); g.setLineDash([]);
    // start line
    const a = Math.atan2(R[1][1] - R[0][1], R[1][0] - R[0][0]), q = U * 0.0105; g.save(); g.translate(...R[0]); g.rotate(a); for (let i = 0; i < 2; i++) for (let j = -3; j < 3; j++) { g.fillStyle = (i + j) & 1 ? '#23204a' : '#ffffff'; g.fillRect(i * q - q, j * q * 0.94, q, q); } g.restore();
    // the little car
    const s = done ? ((t - 1.6) * 0.13) % 1 : f, i = Math.floor(s * n) % n, e = s * n - Math.floor(s * n), b = R[(i + 1) % n], x = R[i][0] + (b[0] - R[i][0]) * e, y = R[i][1] + (b[1] - R[i][1]) * e;
    g.save(); g.translate(x, y - U * 0.018 - Math.abs(Math.sin(t * 9)) * U * 0.008); if (b[0] > R[i][0]) g.scale(-1, 1); g.font = `${U * 0.085}px sans-serif`; g.fillText(this.emoji, 0, 0); g.restore();
  }
}
