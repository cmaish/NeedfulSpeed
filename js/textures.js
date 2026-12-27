// Procedurally painted canvas textures (no image downloads needed).
import * as THREE from 'three';
import { mulberry32 } from './util.js';

let maxAniso = 8;
export function setMaxAnisotropy(a) { maxAniso = a; }

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function toTex(c, { repeat = false, srgb = true, aniso = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (aniso) t.anisotropy = maxAniso;
  t.needsUpdate = true;
  return t;
}

function speckle(ctx, w, h, n, colors, rmin, rmax, seed = 7) {
  const r = mulberry32(seed);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[Math.floor(r() * colors.length)];
    const x = r() * w, y = r() * h, s = rmin + r() * (rmax - rmin);
    ctx.fillRect(x, y, s, s);
  }
}

// Road surface. u = across the road, v = along it (repeats).
export function roadTexture(o = {}) {
  const base = o.base || '#64676e';
  const fine = o.fine || ['#5f6269', '#6a6d75', '#5b5e65', '#70737b'];
  const coarse = o.coarse || ['#7d8089', '#53565d'];
  const [c, g] = canvas(512, 1024);
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 1024);
  speckle(g, 512, 1024, 16000, fine, 1, 2.5, 3);
  speckle(g, 512, 1024, o.coarseN || 1500, coarse, 2, o.coarseSize || 4, 9);
  // soft darker driving lanes
  const grd = g.createLinearGradient(0, 0, 512, 0);
  grd.addColorStop(0, 'rgba(0,0,0,0.10)');
  grd.addColorStop(0.25, 'rgba(0,0,0,0)');
  grd.addColorStop(0.75, 'rgba(0,0,0,0)');
  grd.addColorStop(1, 'rgba(0,0,0,0.10)');
  g.fillStyle = grd; g.fillRect(0, 0, 512, 1024);
  // white edge lines
  g.fillStyle = o.edge || '#f4f6ff';
  g.fillRect(14, 0, 14, 1024);
  g.fillRect(512 - 28, 0, 14, 1024);
  // dashed centre line
  g.fillStyle = o.dash || '#ffd23f';
  g.fillRect(256 - 8, 80, 16, 380);
  g.fillRect(256 - 8, 80 + 512, 16, 380);
  const t = toTex(c, { repeat: true });
  return t;
}

// chalk drawings for the road: eight pictures in a 4 x 2 sheet
export function chalkTexture() {
  const [c, g] = canvas(1024, 512), P = Math.PI * 2;
  const pen = (col, w = 11) => { g.strokeStyle = col; g.lineWidth = w; };
  const ring = (x, y, r, a = 0, b = P) => { g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };
  const line = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  const fill = (col) => { g.save(); g.globalAlpha = 0.5; g.fillStyle = col; g.fill(); g.restore(); };
  const face = (x, y, s = 1) => { pen('#ffffff', 9); ring(x - 22 * s, y - 12 * s, 4 * s); ring(x + 22 * s, y - 12 * s, 4 * s); ring(x, y + 4 * s, 28 * s, 0.3, Math.PI - 0.3); };
  const W = '#ffffff', Y = '#ffe45c', K = '#ff8fc4', B = '#7fd4ff', G = '#9af08a', O = '#ffb066', V = '#c9a4ff';
  const pics = [
    () => { pen(Y, 12); ring(0, 0, 58); fill(Y); for (let k = 0; k < 10; k++) { const a = (k / 10) * P; line(Math.cos(a) * 76, Math.sin(a) * 76, Math.cos(a) * 106, Math.sin(a) * 106); } face(0, 0); },
    () => { pen(K, 11); for (let k = 0; k < 6; k++) { const a = (k / 6) * P; ring(Math.cos(a) * 46, Math.sin(a) * 46 - 28, 25); fill(K); } pen(Y); ring(0, -28, 22); fill(Y); pen(G, 12); line(0, 44, 0, 108); ring(24, 86, 20, Math.PI * 0.8, P * 0.95); },
    () => { pen(Y, 12); star(g, 0, 4, 106, 48); g.stroke(); fill(Y); face(0, 12, 0.95); },
    () => { pen(K, 13); g.beginPath(); g.moveTo(0, 92); g.bezierCurveTo(-130, 10, -84, -96, 0, -38); g.bezierCurveTo(84, -96, 130, 10, 0, 92); g.stroke(); fill(K); face(0, 4, 0.9); },
    () => { // hopscotch
      const sq = [[0, 88, 1], [0, 34, 2], [-29, -20, 3], [29, -20, 4], [0, -74, 5]], col = [K, B, G, Y, O]; g.font = '700 38px Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      sq.forEach(([x, y, n], i) => { pen(W, 8); g.beginPath(); g.rect(x - 27, y - 25, 54, 50); g.stroke(); fill(col[i]); g.fillStyle = W; g.fillText(n, x, y + 2); }); ring(0, -100, 14, Math.PI, P); },
    () => { [K, O, Y, G, B, V].forEach((q, i) => { pen(q, 13); ring(0, 56, 108 - i * 14, Math.PI, P); }); pen(W, 9); for (const x of [-78, 78]) { ring(x - 16, 70, 17); fill(W); ring(x + 14, 68, 20); fill(W); } },
    () => { pen(O, 11); ring(0, 14, 68); fill(O); line(-62, -14, -58, -84, -20, -50); line(62, -14, 58, -84, 20, -50); face(0, 8); pen(W, 6); for (const s of [-1, 1]) { line(s * 46, 22, s * 98, 12); line(s * 46, 34, s * 98, 40); } },
    () => { pen(W, 10); g.beginPath(); g.moveTo(0, -108); g.bezierCurveTo(58, -60, 46, 20, 36, 52); g.lineTo(-36, 52); g.bezierCurveTo(-46, 20, -58, -60, 0, -108); g.stroke(); fill(B); pen(Y); ring(0, -30, 17); pen(K, 11); line(-40, 12, -72, 62, -36, 50); line(40, 12, 72, 62, 36, 50); pen(O); line(-18, 66, 0, 108, 18, 66); },
  ];
  g.lineCap = g.lineJoin = 'round';
  pics.forEach((draw, k) => { g.save(); g.translate(128 + (k % 4) * 256, 128 + (k >> 2) * 256); draw(); g.restore(); });
  // chalk catches only the top of the tarmac
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 26000; i++) { g.globalAlpha = 0.25 + Math.random() * 0.6; g.fillRect(Math.random() * 1024, Math.random() * 512, 1 + Math.random() * 2.6, 1 + Math.random() * 2.6); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  return toTex(c);
}

export function curbTexture(a = '#ff3b4e', b = '#ffffff') {
  const [c, g] = canvas(64, 128);
  g.fillStyle = a; g.fillRect(0, 0, 64, 64);
  g.fillStyle = b; g.fillRect(0, 64, 64, 64);
  return toTex(c, { repeat: true });
}

// Candy stripes for the inflatable bumpers.
export function bumperTexture(cols = ['#ff4d6d', '#ffffff', '#ffb627', '#ffffff', '#3ec1ff', '#ffffff', '#7bd35a', '#ffffff']) {
  const [c, g] = canvas(512, 32);
  const w = 512 / cols.length;
  cols.forEach((col, i) => { g.fillStyle = col; g.fillRect(i * w, 0, w + 1, 32); });
  return toTex(c, { repeat: true });
}

export function checkerTexture(nx = 8, ny = 2) {
  const [c, g] = canvas(256, 64);
  const w = 256 / nx, h = 64 / ny;
  for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) {
    g.fillStyle = (x + y) % 2 ? '#111' : '#fff';
    g.fillRect(x * w, y * h, w, h);
  }
  const t = toTex(c);
  t.magFilter = THREE.NearestFilter;
  return t;
}

// Glowing chevrons for boost pads (scrolled in the shader via offset).
export function boostTexture() {
  const [c, g] = canvas(256, 256);
  const grd = g.createLinearGradient(0, 0, 256, 0);
  grd.addColorStop(0, '#ff3dd6'); grd.addColorStop(0.5, '#43e8ff'); grd.addColorStop(1, '#ff3dd6');
  g.fillStyle = '#1a1540'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = grd; g.lineWidth = 34; g.lineJoin = 'round'; g.lineCap = 'round';
  for (const y of [70, 198]) {
    g.beginPath(); g.moveTo(40, y + 50); g.lineTo(128, y - 30); g.lineTo(216, y + 50); g.stroke();
  }
  return toTex(c, { repeat: true });
}

// the tall back of a ramp: a row of stars between scalloped edges
export function rampBackTexture(color) {
  const [c, g] = canvas(1024, 128);
  g.fillStyle = color; g.fillRect(0, 0, 1024, 128);
  g.fillStyle = '#ffffff';
  for (let i = 0; i <= 16; i++) { g.beginPath(); g.arc(i * 64, 0, 26, 0, 7); g.fill(); }
  g.fillStyle = '#4a2f7a'; g.fillRect(0, 116, 1024, 12);
  ['#ffe14d', '#ffffff', '#6fe0ff', '#ffffff', '#ffe14d', '#ffffff', '#6fe0ff', '#ffffff'].forEach((k, i) => { star(g, 64 + i * 128, 78, 34, 15); g.fillStyle = k; g.fill(); });
  return toTex(c);
}
export function rampTexture() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#ffcf33'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#ff7a1a';
  for (let i = -4; i < 8; i++) {
    g.beginPath();
    g.moveTo(i * 64, 0); g.lineTo(i * 64 + 32, 0); g.lineTo(i * 64 + 32 + 256, 256); g.lineTo(i * 64 + 256, 256);
    g.closePath(); g.fill();
  }
  g.fillStyle = '#ffffff';
  g.font = 'bold 120px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('▲', 128, 132);
  return toTex(c, { repeat: true });
}

// Detail texture multiplied over the vertex-coloured terrain.
export function grassTexture() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, 256, 256);
  speckle(g, 256, 256, 9000, ['#c4c4c4', '#ececec', '#b8b8b8', '#ffffff', '#cfcfcf'], 1, 3, 11);
  const r = mulberry32(5);
  g.strokeStyle = 'rgba(120,120,120,0.35)'; g.lineWidth = 1.2;
  for (let i = 0; i < 900; i++) {
    const x = r() * 256, y = r() * 256;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y - 3 - r() * 5); g.stroke();
  }
  return toTex(c, { repeat: true });
}

export function waterNormalTexture() {
  const [c, g] = canvas(256, 256);
  const img = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const a = (x / 256) * Math.PI * 2, b = (y / 256) * Math.PI * 2;
    const nx = Math.sin(a * 3 + Math.sin(b * 2) * 1.5) * 0.35 + Math.sin(a * 7 + b * 5) * 0.12;
    const ny = Math.cos(b * 4 + Math.sin(a * 3) * 1.2) * 0.35 + Math.cos(b * 9 - a * 4) * 0.12;
    const i = (y * 256 + x) * 4;
    img.data[i] = (nx * 0.5 + 0.5) * 255;
    img.data[i + 1] = (ny * 0.5 + 0.5) * 255;
    img.data[i + 2] = 230; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return toTex(c, { repeat: true, srgb: false });
}

// Radial rainbow for the showroom turntable.
export function turntableTexture() {
  const [c, g] = canvas(512, 512);
  const cols = ['#ff5d73', '#ffa53b', '#ffe14d', '#6fdc5c', '#43c6ff', '#8a7dff', '#ff7ad9'];
  const n = 14;
  for (let i = 0; i < n; i++) {
    g.beginPath(); g.moveTo(256, 256);
    g.arc(256, 256, 256, (i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2);
    g.closePath(); g.fillStyle = cols[i % cols.length]; g.fill();
  }
  g.beginPath(); g.arc(256, 256, 150, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
  g.beginPath(); g.arc(256, 256, 130, 0, Math.PI * 2); g.fillStyle = '#fff4c7'; g.fill();
  return toTex(c);
}

// Transparent decal drawn with a callback: draw(ctx, w, h)
export function decal(w, h, draw) {
  const [c, g] = canvas(w, h);
  g.clearRect(0, 0, w, h);
  draw(g, w, h);
  const t = toTex(c);
  return t;
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function star(g, cx, cy, r1, r2, n = 5) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1;
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  g.closePath();
}

export function outlinedText(g, text, x, y, size, fill, stroke = '#1d1d3a', lw = 10) {
  g.font = `700 ${size}px Fredoka, "Arial Rounded MT Bold", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = lw; g.strokeStyle = stroke; g.strokeText(text, x, y);
  g.fillStyle = fill; g.fillText(text, x, y);
}

// Soft round blob used for contact shadows under the cars.
export function blobTexture() {
  const [c, g] = canvas(128, 128);
  const grd = g.createRadialGradient(64, 64, 6, 64, 64, 62);
  grd.addColorStop(0, 'rgba(0,0,0,0.85)');
  grd.addColorStop(0.55, 'rgba(0,0,0,0.45)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return toTex(c, { srgb: false, aniso: false });
}

// Round soft dot for snowflakes.
export function dotTexture() {
  const [c, g] = canvas(64, 64);
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.8)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return toTex(c, { aniso: false });
}

// Gift wrap for the power-up boxes (tinted per box): polka dots and a big "?".
export function giftTexture() {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#e9e9e9'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#ffffff';
  for (let i = 0; i < 12; i++) { g.beginPath(); g.arc((i * 37 + 10) % 128, (i * 53 + 20) % 128, 7, 0, Math.PI * 2); g.fill(); }
  g.font = '700 70px Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.lineJoin = 'round'; g.strokeStyle = '#ffffff'; g.strokeText('?', 64, 68);
  g.fillStyle = '#3a2a5a'; g.fillText('?', 64, 68);
  return toTex(c);
}

// Letter atlas for toy blocks: 4 x 2 tiles, white with a grey glyph (tinted per block).
export function blockAtlas() {
  const [c, g] = canvas(512, 256);
  const glyphs = ['A', 'B', 'C', '1', '2', '3', '\u2605', '\u2665'];
  glyphs.forEach((ch, i) => {
    const x = (i % 4) * 128, y = Math.floor(i / 4) * 128;
    g.fillStyle = '#ffffff'; g.fillRect(x, y, 128, 128);
    g.strokeStyle = '#d0d0d0'; g.lineWidth = 10; roundRect(g, x + 10, y + 10, 108, 108, 18); g.stroke();
    g.font = '700 80px Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#7a7a7a'; g.fillText(ch, x + 64, y + 70);
  });
  return toTex(c);
}
