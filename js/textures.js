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
