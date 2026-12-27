// The cast! Every vehicle is built from code: extruded bodies with painted
// side decals, big friendly eyes, smiles, wheels that roll and steer.
import * as THREE from 'three';
import {
  roundedBox, profileBody, smoothNormals, tireGeo, cylX, cylZ, cyl, sphere, box, mergeParts, part,
} from './geo.js';
import * as TX from './textures.js';
import { damp, clamp } from './util.js';
import { MORE_VEHICLES } from './vehicles2.js';
import { REARS } from './rears.js';

// ------------------------------------------------------------ materials
const cache = new Map();
const cached = (k, fn) => { if (!cache.has(k)) cache.set(k, fn()); return cache.get(k); };
export const paint = (color, o = {}) => cached(`paint:${color}:${JSON.stringify(o)}`, () =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, ...o }));
export const matte = (color, roughness = 0.6) => cached(`matte:${color}:${roughness}`, () =>
  new THREE.MeshStandardMaterial({ color, roughness }));
export const M = {
  tire: new THREE.MeshStandardMaterial({ color: '#25252b', roughness: 0.88 }),
  tread: new THREE.MeshStandardMaterial({ color: '#2c2c34', roughness: 0.8 }),
  chrome: new THREE.MeshStandardMaterial({ color: '#e9eef4', metalness: 1, roughness: 0.16 }),
  glass: new THREE.MeshPhysicalMaterial({ color: '#203550', roughness: 0.05, metalness: 0.3, clearcoat: 1 }),
  wing: new THREE.MeshPhysicalMaterial({ color: '#bfeaff', emissive: '#6fc8ff', emissiveIntensity: 0.25, roughness: 0.1, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }),
  eyeWhite: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.18 }),
  vc: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.15 }),
  vcFace: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
  head: new THREE.MeshStandardMaterial({ color: '#fffbe6', emissive: '#fff1b0', emissiveIntensity: 2.6, roughness: 0.2 }),
  tail: new THREE.MeshStandardMaterial({ color: '#ff3344', emissive: '#ff1a2c', emissiveIntensity: 2.4, roughness: 0.3 }),
  dark: new THREE.MeshStandardMaterial({ color: '#2a2c38', roughness: 0.5 }),
  flameOut: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff7a1c').multiplyScalar(3), transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false }),
  flameIn: new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff27a').multiplyScalar(4), transparent: true, opacity: 0.95, toneMapped: false, depthWrite: false }),
};

// ------------------------------------------------------------ painted side decals
// Paints both flat sides of an extruded body. `draw(g, P, side)` gets a mapper P
// that converts car coordinates (z forward, y up) into canvas pixels.
function sidePainter(color, boxR, draw, res = 200) {
  const { z0, z1, y0, y1 } = boxR;
  const W = Math.round((z1 - z0) * res), H = Math.round((y1 - y0) * res);
  const make = (side) => TX.decal(W, H, (g) => {
    g.fillStyle = color; g.fillRect(0, 0, W, H);
    const P = {
      x: (z) => ((z - z0) / (z1 - z0)) * W,
      y: (y) => (1 - (y - y0) / (y1 - y0)) * H,
      s: (m) => m * res,
      side,
      text(str, z, y, size, fill, stroke = '#1d1d3a', lw = 0.06) {
        g.save();
        g.translate(P.x(z), P.y(y));
        if (side > 0) g.scale(-1, 1); // left side is seen mirrored
        g.font = `700 ${P.s(size)}px Fredoka, "Arial Rounded MT Bold", sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
        if (stroke) { g.lineWidth = P.s(lw); g.strokeStyle = stroke; g.strokeText(str, 0, 0); }
        g.fillStyle = fill; g.fillText(str, 0, 0);
        g.restore();
      },
      poly(pts, fill) {
        g.beginPath();
        pts.forEach(([z, y], i) => (i ? g.lineTo(P.x(z), P.y(y)) : g.moveTo(P.x(z), P.y(y))));
        g.closePath(); g.fillStyle = fill; g.fill();
      },
      glass(pts) {
        g.save();
        g.beginPath();
        pts.forEach(([z, y], i) => (i ? g.lineTo(P.x(z), P.y(y)) : g.moveTo(P.x(z), P.y(y))));
        g.closePath();
        g.lineJoin = 'round'; g.lineWidth = P.s(0.05); g.strokeStyle = 'rgba(0,0,0,0.35)'; g.stroke();
        const ys = pts.map((p) => p[1]);
        const grd = g.createLinearGradient(0, P.y(Math.max(...ys)), 0, P.y(Math.min(...ys)));
        grd.addColorStop(0, '#5f8fc4'); grd.addColorStop(1, '#1b2d4a');
        g.fillStyle = grd; g.fill();
        g.clip();
        g.fillStyle = 'rgba(255,255,255,0.28)';
        const zs = pts.map((p) => p[0]);
        const zm = (Math.min(...zs) + Math.max(...zs)) / 2;
        g.beginPath();
        g.moveTo(P.x(zm - 0.15), P.y(Math.max(...ys) + 0.1)); g.lineTo(P.x(zm + 0.15), P.y(Math.max(...ys) + 0.1));
        g.lineTo(P.x(zm - 0.25), P.y(Math.min(...ys) - 0.1)); g.lineTo(P.x(zm - 0.55), P.y(Math.min(...ys) - 0.1));
        g.closePath(); g.fill();
        g.restore();
      },
      circle(z, y, r, fill, stroke, lw = 0.04) {
        g.beginPath(); g.arc(P.x(z), P.y(y), P.s(r), 0, Math.PI * 2);
        g.fillStyle = fill; g.fill();
        if (stroke) { g.lineWidth = P.s(lw); g.strokeStyle = stroke; g.stroke(); }
      },
      star(z, y, r, fill) { TX.star(g, P.x(z), P.y(y), P.s(r), P.s(r * 0.45)); g.fillStyle = fill; g.fill(); },
      line(z0_, y0_, z1_, y1_, stroke, lw = 0.03) {
        g.beginPath(); g.moveTo(P.x(z0_), P.y(y0_)); g.lineTo(P.x(z1_), P.y(y1_));
        g.lineWidth = P.s(lw); g.strokeStyle = stroke; g.lineCap = 'round'; g.stroke();
      },
      g,
    };
    draw(g, P, side);
  });
  return { left: make(1), right: make(-1) };
}

export function decoratedBody(drawShape, width, bevel, color, boxR, draw) {
  let geo = profileBody(drawShape, width, bevel);
  const groups = geo.groups.map((g) => ({ ...g }));
  geo = smoothNormals(geo, 38);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  const cap = groups.find((g) => g.materialIndex === 0);
  const side = groups.find((g) => g.materialIndex === 1);
  const { z0, z1, y0, y1 } = boxR;
  for (let i = cap.start; i < cap.start + cap.count; i++) {
    uv.setXY(i, (pos.getZ(i) - z0) / (z1 - z0), (pos.getY(i) - y0) / (y1 - y0));
  }
  const half = cap.count / 2;
  const firstLeft = pos.getX(cap.start) > 0;
  geo.clearGroups();
  geo.addGroup(cap.start, half, firstLeft ? 1 : 2);
  geo.addGroup(cap.start + half, half, firstLeft ? 2 : 1);
  geo.addGroup(side.start, side.count, 0);
  const tex = sidePainter(color, boxR, draw);
  const base = { roughness: 0.3, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08 };
  const mats = [
    paint(color),
    new THREE.MeshPhysicalMaterial({ ...base, map: tex.left, userData: { side: true } }),
    new THREE.MeshPhysicalMaterial({ ...base, map: tex.right, userData: { side: true } }),
  ];
  const mesh = new THREE.Mesh(geo, mats);
  return mesh;
}

// Transparent decal plane for flat box sides (x = +-halfX).
export function decalPlanes(model, tex, w, h, halfX, y, z, parent) {
  const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -4 });
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(side * (halfX + 0.012), y, z);
    m.rotation.y = side * Math.PI / 2;
    (parent || model.body).add(m);
  }
}

function plateTexture(text, bg = '#ffffff', fg = '#1d1d3a') {
  return TX.decal(256, 96, (g) => {
    g.fillStyle = bg; TX.roundRect(g, 4, 4, 248, 88, 18); g.fill();
    g.lineWidth = 6; g.strokeStyle = fg; g.stroke();
    g.font = '700 54px Fredoka, "Arial Rounded MT Bold", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg;
    g.fillText(text, 128, 52);
  });
}

// ------------------------------------------------------------ cached sub-assemblies
const wheelHubGeo = (r, w, rim) => cached(`hub:${r}:${w}:${rim}`, () => {
  const parts = [
    part(cylX(1, 1, 22), rim, [0, 0, 0], [0, 0, 0], [w * 0.88, r * 0.6, r * 0.6]),
    part(cylX(1, 1, 16), '#eef2f6', [0, 0, 0], [0, 0, 0], [w * 1.0, r * 0.24, r * 0.24]),
  ];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    for (const sx of [-1, 1]) {
      parts.push(part(sphere(8), '#eef2f6', [sx * w * 0.44, Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4], [0, 0, 0], r * 0.07));
    }
  }
  return mergeParts(parts);
});

// iris + pupil + glint for a unit-size eye
const pupilGeo = (iris) => cached(`pupil:${iris}`, () => mergeParts([
  part(sphere(20), iris, [0, 0, 0.47], [0, 0, 0], [0.56, 0.62, 0.16]),
  part(sphere(16), '#0c0c14', [0, 0, 0.535], [0, 0, 0], [0.32, 0.36, 0.1]),
  part(sphere(10), '#ffffff', [0.15, 0.2, 0.6], [0, 0, 0], [0.11, 0.11, 0.05]),
  part(sphere(8), '#ffffff', [-0.12, -0.15, 0.59], [0, 0, 0], [0.05, 0.05, 0.03]),
]));

const mouthGeo = (open, teeth, tongue) => cached(`mouth:${open}:${teeth}:${tongue}`, () => {
  const parts = [part(new THREE.CircleGeometry(1, 28, Math.PI, Math.PI), '#3a0d16', [0, 0, 0], [0, 0, 0], [1, open, 1])];
  if (tongue) parts.push(part(new THREE.CircleGeometry(1, 20), '#ff6f8a', [0, -open * 0.72, 0.004], [0, 0, 0], [0.5, open * 0.3, 1]));
  if (teeth) parts.push(part(new THREE.PlaneGeometry(1, 1), '#ffffff', [0, -open * 0.11, 0.006], [0, 0, 0], [1.5, open * 0.2, 1]));
  // lips: a thin smile arc around the bottom
  parts.push(part(new THREE.TorusGeometry(1, 0.06, 6, 28, Math.PI), '#3a0d16', [0, 0, 0.002], [0, 0, Math.PI], [1.02, open * 1.02, 0.4]));
  return mergeParts(parts);
});

// ------------------------------------------------------------ Model
export class Model {
  constructor(def) {
    this.def = def;
    this.root = new THREE.Group();
    this.tilt = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.tilt);
    this.tilt.add(this.body);
    this.wheels = []; this.steerPivots = []; this.eyes = []; this.mouths = [];
    this.flames = []; this.exhausts = []; this.flashers = []; this.anims = [];
    this.spring = 0; this.springV = 0;
    this.blinkT = 1 + Math.random() * 3; this.blinkK = 0;
    this.wheelAngle = 0; this.seed = Math.random() * 100;
    this.lookX = 0;
  }
  add(o, parent = this.body, shadow = true) {
    if (shadow) o.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
    parent.add(o);
    return o;
  }
  mesh(geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = 1, parent = this.body) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(p[0], p[1], p[2]);
    m.rotation.set(r[0], r[1], r[2]);
    if (typeof s === 'number') m.scale.setScalar(s); else m.scale.set(s[0], s[1], s[2]);
    return this.add(m, parent);
  }
  rbox(w, h, d, r, mat, p, rot, parent) { return this.mesh(roundedBox(w, h, d, r), mat, p, rot, 1, parent); }
  wheel({ r, w, x, z, y = r, rim = '#d9dde3', steer = false, lugs = 0 }) {
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx * x, y, z);
      this.tilt.add(pivot);
      const spin = new THREE.Group();
      pivot.add(spin);
      this.mesh(tireGeo(r, w, lugs), M.tire, [0, 0, 0], [0, 0, 0], 1, spin);
      const hub = this.mesh(wheelHubGeo(r, w, rim), M.vc, [0, 0, 0], [0, 0, 0], 1, spin);
      this.wheels.push({ spin, r, w, hub });
      if (steer) this.steerPivots.push(pivot);
    }
  }
  face({ x = 0, y, z, spacing, size, tilt = 0, iris = '#3b8bff', mouth, cheeks, lashes = false, brows = false, parent = this.body }) {
    for (const sx of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(x + sx * spacing, y, z);
      eye.rotation.x = -tilt;
      const white = new THREE.Mesh(sphere(28), M.eyeWhite);
      white.scale.set(size, size * 1.18, size * 0.55);
      eye.add(white);
      const pup = new THREE.Mesh(pupilGeo(iris), M.vc);
      pup.scale.set(size, size * 1.18, size * 1.0);
      const pg = new THREE.Group();
      pg.add(pup);
      eye.add(pg);
      if (lashes) {
        for (let k = -1; k <= 1; k++) {
          const l = new THREE.Mesh(roundedBox(0.05, 0.2, 0.05, 0.02), M.dark);
          l.scale.setScalar(size / 0.33);
          l.position.set(sx * size * (0.25 + k * 0.32) + sx * size * 0.12, size * 1.18 * 0.98, size * 0.12);
          l.rotation.z = -sx * (0.35 + k * 0.35);
          eye.add(l);
        }
      }
      if (brows) {
        const b = new THREE.Mesh(roundedBox(size * 1.3, size * 0.26, size * 0.3, size * 0.12), M.dark);
        b.position.set(0, size * 1.45, size * 0.2);
        b.rotation.z = sx * 0.22;
        eye.add(b);
      }
      this.add(eye, parent, false);
      this.eyes.push({ eye, pg, size });
    }
    if (mouth) {
      const mg = new THREE.Group();
      mg.position.set(mouth.x ?? x, mouth.y, mouth.z);
      mg.rotation.x = -(mouth.tilt || 0);
      const m = new THREE.Mesh(mouthGeo(mouth.open ?? 0.62, mouth.teeth ?? true, mouth.tongue ?? true), M.vcFace);
      m.scale.set(mouth.w, mouth.w, 1);
      mg.add(m);
      this.add(mg, parent, false);
      this.mouths.push(m);
    }
    if (cheeks) {
      const mat = matte('#ff8fb0', 0.5);
      for (const sx of [-1, 1]) {
        const c = new THREE.Mesh(sphere(12), mat);
        c.position.set(x + sx * cheeks.x, cheeks.y, cheeks.z);
        c.scale.set(cheeks.r, cheeks.r * 0.7, cheeks.r * 0.3);
        c.rotation.x = -(cheeks.tilt || 0);
        this.add(c, parent, false);
      }
    }
  }
  flame(x, y, z, s = 1) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const cone = cached('flamecone', () => { const c = new THREE.ConeGeometry(1, 1, 12); c.translate(0, 0.5, 0); c.rotateX(-Math.PI / 2); return c; });
    const o = new THREE.Mesh(cone, M.flameOut); o.scale.set(0.24 * s, 0.24 * s, 1.1 * s);
    const i = new THREE.Mesh(cone, M.flameIn); i.scale.set(0.13 * s, 0.13 * s, 0.75 * s);
    g.add(o, i);
    g.visible = false;
    this.body.add(g);
    this.flames.push(g);
  }
  exhaust(x, y, z) { this.exhausts.push(new THREE.Vector3(x, y, z)); }
  tailLights(x, y, z, w = 0.32, h = 0.16) {
    for (const sx of [-1, 1]) this.rbox(w, h, 0.1, 0.05, M.tail, [sx * x, y, z]);
  }
  headLights(x, y, z, r = 0.14, tilt = 0) {
    for (const sx of [-1, 1]) this.mesh(sphere(14), M.head, [sx * x, y, z], [-tilt, 0, 0], [r, r * 0.8, r * 0.45]);
  }
  plate(text, y, z, w = 0.62, color) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.375), new THREE.MeshStandardMaterial({ map: plateTexture(text, '#ffffff', color || '#1d1d3a'), roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -4 }));
    m.position.set(0, y, z);
    m.rotation.y = Math.PI;
    this.body.add(m);
  }
  flasher(mat, phase, rate = 9) { this.flashers.push({ mat, phase, rate }); }
  // a bunch of party balloons tied to the roof (for the flying power-up)
  balloons() {
    if (this._balloons) return this._balloons;
    const g = new THREE.Group();
    const top = (this.height || 2) - 0.1;
    const cols = ['#ff4b5c', '#ffd23f', '#3fb8ff', '#59d65a', '#ff7ad9'];
    const up = new THREE.Vector3(0, 1, 0);
    cols.forEach((c, k) => {
      const a = (k / cols.length) * Math.PI * 2;
      const p = new THREE.Vector3(Math.sin(a) * 1.3, top + 3.4 + (k % 2) * 0.7, Math.cos(a) * 1.3);
      const b = new THREE.Mesh(sphere(18), paint(c, { roughness: 0.15 }));
      b.position.copy(p); b.scale.set(0.85, 1.05, 0.85);
      g.add(b);
      const from = new THREE.Vector3(0, top, 0), dir = p.clone().sub(from);
      const s = new THREE.Mesh(cyl(0.025, 0.025, 1, 4), M.dark);
      s.position.copy(from).addScaledVector(dir, 0.5);
      s.scale.y = dir.length() - 0.9;
      s.quaternion.setFromUnitVectors(up, dir.normalize());
      g.add(s);
    });
    g.visible = false;
    this.root.add(g);
    this._balloons = g;
    return g;
  }
  kick(v) { this.springV += v; }

  update(dt, t, st) {
    this.wheelAngle += st.speed * dt;
    for (const w of this.wheels) w.spin.rotation.x = this.wheelAngle / w.r;
    for (const p of this.steerPivots) p.rotation.y = damp(p.rotation.y, -st.steer * 0.42, 12, dt);
    // spring suspension + squash
    const k = 170, c = 10;
    this.springV += (-k * this.spring - c * this.springV) * dt;
    this.spring = clamp(this.spring + this.springV * dt, -0.35, 0.35);
    const rumble = Math.sin(t * 24 + this.seed) * 0.012 * (this.def.bouncy || 1) * (0.4 + Math.min(1, st.speed / 25));
    this.body.position.y = this.spring * 0.6 + rumble;
    const sq = clamp(this.spring * 0.6, -0.18, 0.18);
    this.body.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);
    this.body.rotation.z = damp(this.body.rotation.z, -st.steer * 0.07 * Math.min(1, st.speed / 15), 6, dt);
    // eyes: blink, look, excite
    this.blinkT -= dt;
    if (this.blinkT < 0) { this.blinkK = 1; this.blinkT = 2 + Math.random() * 3.5; }
    this.blinkK = Math.max(0, this.blinkK - dt * 7);
    const blink = this.blinkK > 0 ? Math.sin(this.blinkK * Math.PI) : 0;
    const ex = st.honk || 0;
    this.lookX = damp(this.lookX, clamp(st.look ?? st.steer, -1, 1), 6, dt);
    for (const e of this.eyes) {
      const s = (1 + ex * 0.25) * (this.eyeK || 1);
      e.eye.scale.set(s, s * (1 - blink * 0.92) * (st.boost ? 0.82 : 1), s);
      const lx = this.lookX * 0.32, ly = (st.lookY || 0) * 0.2 + (st.boost ? -0.05 : 0);
      const dz = 0.55 * (Math.sqrt(Math.max(0, 1 - lx * lx - ly * ly)) - 1);
      e.pg.position.set(-lx * e.size, ly * e.size * 1.18, dz * e.size);
    }
    for (const m of this.mouths) m.scale.y = m.scale.x * (1 + ex * 0.9);
    for (const f of this.flames) {
      f.visible = !!st.boost;
      if (f.visible) { const fl = 0.8 + Math.random() * 0.5; f.scale.set(1, 1, fl); }
    }
    for (const fl of this.flashers) {
      const on = Math.sin(t * fl.rate + fl.phase) > 0;
      fl.mat.emissiveIntensity = on ? 6 : 0.08;
    }
    for (const a of this.anims) a(dt, t, st);
    if (this._hatAnim) this._hatAnim(dt, st, t);
  }
}

// ------------------------------------------------------------ the cast
function buildZoomy(m) {
  const RED = '#e8202a';
  const body = decoratedBody((s) => {
    s.moveTo(-2.15, 0.36);
    s.lineTo(1.95, 0.36);
    s.quadraticCurveTo(2.4, 0.38, 2.34, 0.74);
    s.quadraticCurveTo(2.24, 0.96, 1.3, 1.0);
    s.lineTo(0.66, 1.04);
    s.lineTo(0.16, 1.46);
    s.quadraticCurveTo(0.02, 1.53, -0.25, 1.53);
    s.lineTo(-0.72, 1.5);
    s.quadraticCurveTo(-1.22, 1.44, -1.62, 1.08);
    s.lineTo(-2.08, 1.02);
    s.quadraticCurveTo(-2.3, 0.98, -2.26, 0.62);
    s.quadraticCurveTo(-2.22, 0.38, -2.15, 0.36);
  }, 2.0, 0.15, RED, { z0: -2.4, z1: 2.5, y0: 0.3, y1: 1.6 }, (g, P) => {
    // flame streak
    const fl = (y0, len, col) => {
      g.beginPath();
      g.moveTo(P.x(1.7), P.y(y0));
      for (let k = 0; k <= 6; k++) {
        const z = 1.7 - (k / 6) * len;
        g.lineTo(P.x(z - 0.12), P.y(y0 + (k % 2 ? 0.16 : 0.05)));
      }
      g.lineTo(P.x(1.7 - len - 0.2), P.y(y0 - 0.06));
      for (let k = 6; k >= 0; k--) {
        const z = 1.7 - (k / 6) * len;
        g.lineTo(P.x(z - 0.12), P.y(y0 - (k % 2 ? 0.16 : 0.08)));
      }
      g.closePath(); g.fillStyle = col; g.fill();
    };
    fl(0.66, 3.0, '#ffb020');
    fl(0.66, 2.4, '#ffe14d');
    P.circle(0.05, 0.7, 0.2, '#ffffff', '#1d1d3a', 0.035);
    P.text('7', 0.05, 0.69, 0.3, '#1d3cff', null);
    P.glass([[0.52, 1.07], [0.13, 1.4], [-0.68, 1.42], [-1.42, 1.08]]);
    P.star(-1.75, 0.82, 0.1, '#ffe14d');
    P.star(1.1, 0.88, 0.07, '#ffffff');
  });
  m.add(body);
  // spoiler
  m.rbox(0.1, 0.32, 0.22, 0.04, matte('#1d1d3a', 0.4), [0.62, 1.18, -1.95]);
  m.rbox(0.1, 0.32, 0.22, 0.04, matte('#1d1d3a', 0.4), [-0.62, 1.18, -1.95]);
  m.rbox(2.15, 0.1, 0.55, 0.05, paint('#ffd21f'), [0, 1.36, -1.98], [0.08, 0, 0]);
  m.rbox(0.06, 0.34, 0.62, 0.03, paint(RED), [1.06, 1.32, -1.98]);
  m.rbox(0.06, 0.34, 0.62, 0.03, paint(RED), [-1.06, 1.32, -1.98]);
  m.wheel({ r: 0.46, w: 0.44, x: 0.92, z: 1.42, rim: '#ffd21f', steer: true });
  m.wheel({ r: 0.48, w: 0.48, x: 0.92, z: -1.38, rim: '#ffd21f' });
  m.face({
    y: 1.24, z: 0.4, spacing: 0.34, size: 0.28, tilt: 0.86, iris: '#2f7bff',
    mouth: { y: 0.64, z: 2.355, w: 0.4, tilt: 0.3, open: 0.6 },
  });
  m.headLights(0.66, 0.84, 2.08, 0.16, 0.9);
  m.tailLights(0.6, 0.86, -2.24);
  m.plate('ZOOM 7', 0.6, -2.27, 0.6);
  m.flame(0.38, 0.5, -2.2, 1); m.flame(-0.38, 0.5, -2.2, 1);
  for (const sx of [-0.38, 0.38]) m.mesh(cylZ(0.09, 0.09, 0.25, 10), M.chrome, [sx, 0.5, -2.15]);
}

function buildBuzzBomb(m) {
  const Y = '#ffcc1a';
  const body = decoratedBody((s) => {
    s.moveTo(-2.3, 0.42);
    s.lineTo(2.15, 0.42);
    s.quadraticCurveTo(2.46, 0.44, 2.42, 0.82);
    s.lineTo(2.36, 1.08);
    s.quadraticCurveTo(2.28, 1.24, 1.85, 1.28);
    s.lineTo(1.25, 2.12);
    s.quadraticCurveTo(1.08, 2.36, 0.62, 2.36);
    s.lineTo(-1.95, 2.36);
    s.quadraticCurveTo(-2.35, 2.36, -2.36, 1.95);
    s.lineTo(-2.3, 0.42);
  }, 2.1, 0.2, Y, { z0: -2.5, z1: 2.6, y0: 0.35, y1: 2.45 }, (g, P) => {
    P.glass([[1.62, 1.45], [1.2, 2.06], [0.3, 2.06], [0.3, 1.45]]);
    P.text('BUZZ', -0.35, 1.72, 0.42, '#1d1d3a', '#ffffff', 0.08);
    P.text('BOMB', -0.35, 1.2, 0.42, '#1d1d3a', '#ffffff', 0.08);
    // little bee
    P.circle(0.95, 0.82, 0.16, '#1d1d3a');
    P.circle(0.88, 0.95, 0.09, 'rgba(210,240,255,0.95)');
    P.circle(1.02, 0.95, 0.09, 'rgba(210,240,255,0.95)');
    P.line(0.6, 0.82, 0.78, 0.82, '#1d1d3a', 0.03);
    P.line(0.45, 0.85, 0.55, 0.85, '#1d1d3a', 0.03);
  });
  m.add(body);
  // black stripes wrapping the cargo box
  for (const z of [-1.25, -2.0]) m.rbox(2.24, 2.04, 0.36, 0.24, paint('#1d1d22'), [0, 1.37, z]);
  // stinger
  m.mesh(new THREE.ConeGeometry(0.16, 0.55, 12).rotateX(-Math.PI / 2), paint('#1d1d22'), [0, 1.25, -2.55]);
  // antennae
  for (const sx of [-1, 1]) {
    const piv = new THREE.Group();
    piv.position.set(sx * 0.35, 2.34, 0.85);
    m.body.add(piv);
    m.mesh(cyl(0.035, 0.035, 0.9, 6), M.dark, [0, 0.45, 0], [0, 0, 0], 1, piv);
    m.mesh(sphere(12), M.dark, [0, 0.95, 0], [0, 0, 0], 0.14, piv);
    piv.rotation.set(0.45, 0, -sx * 0.35);
    m.anims.push((dt, t, st) => {
      piv.rotation.x = 0.45 + Math.sin(t * 7 + sx) * 0.08 + (st.boost ? -0.35 : 0) + st.speed * 0.004;
    });
  }
  // wings
  for (const sx of [-1, 1]) {
    const piv = new THREE.Group();
    piv.position.set(sx * 0.6, 2.42, -0.55);
    m.body.add(piv);
    const w = new THREE.Mesh(sphere(20), M.wing);
    w.scale.set(1.05, 0.03, 0.62);
    w.position.set(sx * 0.95, 0, -0.25);
    w.rotation.y = sx * 0.45;
    piv.add(w);
    const w2 = new THREE.Mesh(sphere(16), M.wing);
    w2.scale.set(0.7, 0.03, 0.4);
    w2.position.set(sx * 0.7, -0.02, -0.85);
    w2.rotation.y = sx * 0.9;
    piv.add(w2);
    m.anims.push((dt, t, st) => {
      const rate = st.speed > 1 || st.boost ? 38 : 16;
      piv.rotation.z = sx * (0.25 + Math.sin(t * rate) * 0.35);
    });
  }
  m.wheel({ r: 0.5, w: 0.46, x: 0.98, z: 1.5, rim: '#1d1d22', steer: true });
  m.wheel({ r: 0.5, w: 0.46, x: 0.98, z: -1.45, rim: '#1d1d22' });
  m.face({
    y: 1.66, z: 1.53, spacing: 0.43, size: 0.34, tilt: 0.62, iris: '#ffb000',
    mouth: { y: 0.98, z: 2.425, w: 0.42, tilt: 0.12, open: 0.6 },
  });
  m.headLights(0.75, 1.0, 2.34, 0.15, 0.2);
  m.tailLights(0.8, 1.4, -2.38, 0.22, 0.4);
  m.plate('BUZZ', 0.78, -2.4);
  m.flame(0.55, 0.55, -2.32, 1); m.flame(-0.55, 0.55, -2.32, 1);
}

function trainCarriage(kind) {
  const m = new Model({ bouncy: 1 });
  const red = paint('#e0283c');
  m.rbox(1.9, 0.35, 3.8, 0.1, red, [0, 0.7, 0]);
  m.mesh(cylZ(0.08, 0.08, 4.6, 8), M.dark, [0, 0.7, 0]);
  if (kind === 'coach') {
    m.rbox(2.0, 1.55, 3.5, 0.22, paint('#ffd23f'), [0, 1.62, 0]);
    m.rbox(2.25, 0.2, 3.85, 0.1, red, [0, 2.48, 0]);
    const glass = M.glass;
    for (const z of [-1.05, 0, 1.05]) for (const sx of [-1, 1]) {
      m.rbox(0.06, 0.62, 0.72, 0.06, glass, [sx * 1.0, 1.82, z]);
    }
    // happy passengers peeking out
    const cols = ['#ff7ad9', '#43c6ff', '#7bd35a', '#ffa53b'];
    let k = 0;
    for (const z of [-1.05, 1.05]) for (const sx of [-1, 1]) {
      const c = cols[k++ % cols.length];
      m.mesh(sphere(16), paint(c), [sx * 0.98, 1.85, z], [0, 0, 0], 0.27);
      for (const ez of [-0.09, 0.09]) {
        m.mesh(sphere(8), M.eyeWhite, [sx * 1.2, 1.92, z + ez], [0, 0, 0], 0.07);
        m.mesh(sphere(8), M.dark, [sx * 1.25, 1.92, z + ez], [0, 0, 0], 0.035);
      }
    }
  } else {
    const teal = paint('#16b4a6');
    m.rbox(2.0, 0.85, 0.16, 0.06, teal, [0, 1.3, 1.7]);
    m.rbox(2.0, 0.85, 0.16, 0.06, teal, [0, 1.3, -1.7]);
    m.rbox(0.16, 0.85, 3.5, 0.06, teal, [0.92, 1.3, 0]);
    m.rbox(0.16, 0.85, 3.5, 0.06, teal, [-0.92, 1.3, 0]);
    m.rbox(1.8, 0.1, 3.3, 0.04, matte('#0f6c64'), [0, 0.95, 0]);
    const cols = ['#ff4b5c', '#ffd23f', '#3fb8ff', '#59d65a', '#ff7ad9', '#a066ff'];
    for (let i = 0; i < 14; i++) {
      const r = 0.28 + (i % 3) * 0.06;
      m.mesh(sphere(14), paint(cols[i % cols.length]), [((i % 3) - 1) * 0.5 + Math.sin(i) * 0.1, 1.45 + (i % 2) * 0.25, -1.3 + (i / 14) * 2.6], [0, 0, 0], r);
    }
  }
  m.wheel({ r: 0.4, w: 0.26, x: 0.82, z: 1.15, rim: '#e0283c' });
  m.wheel({ r: 0.4, w: 0.26, x: 0.82, z: -1.15, rim: '#e0283c' });
  m.rbox(0.3, 0.2, 0.4, 0.05, M.dark, [0, 0.7, 2.05]);
  return m;
}

function buildChugga(m) {
  const ORANGE = '#ff7a1a', TEAL = '#16b4a6', RED = '#d61f3d', GOLD = '#ffc83d';
  m.rbox(1.95, 0.42, 4.9, 0.12, paint(RED), [0, 0.74, 0.1]);
  m.mesh(cylZ(0.8, 0.8, 3.1, 32), paint(ORANGE), [0, 1.62, 0.78]);
  m.mesh(cylZ(0.84, 0.84, 0.3, 32), paint('#2b2d3a'), [0, 1.62, 2.38]);
  m.mesh(cylZ(0.76, 0.76, 0.08, 32), matte('#ffe08a', 0.45), [0, 1.62, 2.56]);
  for (const z of [-0.2, 0.75, 1.7]) m.mesh(new THREE.TorusGeometry(0.81, 0.05, 8, 40), paint(GOLD, { metalness: 0.6 }), [0, 1.62, z]);
  m.mesh(cyl(0.24, 0.2, 0.75, 16), paint('#2b2d3a'), [0, 2.7, 1.75]);
  m.mesh(cyl(0.4, 0.26, 0.3, 18), paint('#2b2d3a'), [0, 3.14, 1.75]);
  m.mesh(new THREE.TorusGeometry(0.39, 0.05, 8, 24), paint(GOLD, { metalness: 0.6 }), [0, 3.29, 1.75], [Math.PI / 2, 0, 0]);
  m.mesh(sphere(18), paint(GOLD, { metalness: 0.6 }), [0, 2.36, 0.55], [0, 0, 0], [0.36, 0.34, 0.36]);
  // cab
  m.rbox(2.0, 1.8, 1.7, 0.18, paint(TEAL), [0, 2.0, -1.35]);
  m.rbox(2.3, 0.22, 2.1, 0.1, paint(RED), [0, 2.98, -1.3]);
  for (const sx of [-1, 1]) m.rbox(0.06, 0.62, 0.86, 0.08, M.glass, [sx * 1.0, 2.3, -1.3]);
  for (const sx of [-1, 1]) m.rbox(0.5, 0.48, 0.06, 0.08, M.glass, [sx * 0.52, 2.5, -0.49]);
  const numTex = TX.decal(128, 128, (g) => {
    g.fillStyle = GOLD; g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill();
    g.fillStyle = TEAL; g.beginPath(); g.arc(64, 64, 46, 0, Math.PI * 2); g.fill();
    TX.star(g, 64, 66, 38, 17); g.fillStyle = GOLD; g.fill();
  });
  decalPlanes(m, numTex, 0.6, 0.6, 1.0, 1.55, -1.35);
  // cow catcher + buffers + lamp
  m.mesh(new THREE.CylinderGeometry(0.05, 1.0, 0.6, 4, 1).rotateY(Math.PI / 4).scale(1.35, 1, 0.55), paint(RED), [0, 0.42, 2.55], [-0.5, 0, 0]);
  for (const sx of [-1, 1]) {
    m.mesh(cylZ(0.1, 0.1, 0.3, 10), M.chrome, [sx * 0.68, 0.82, 2.5]);
    m.mesh(cylZ(0.18, 0.18, 0.06, 16), paint(GOLD, { metalness: 0.6 }), [sx * 0.68, 0.82, 2.66]);
  }
  m.mesh(cylZ(0.17, 0.2, 0.26, 14), paint('#2b2d3a'), [0, 2.55, 2.28]);
  m.mesh(sphere(12), M.head, [0, 2.55, 2.42], [0, 0, 0], [0.13, 0.13, 0.05]);
  // wheels
  m.wheel({ r: 0.54, w: 0.3, x: 0.86, z: 1.5, rim: RED, steer: false });
  m.wheel({ r: 0.54, w: 0.3, x: 0.86, z: 0.35, rim: RED });
  m.wheel({ r: 0.54, w: 0.3, x: 0.86, z: -0.8, rim: RED });
  m.wheel({ r: 0.38, w: 0.26, x: 0.82, z: -1.85, y: 0.38, rim: RED });
  // connecting rods
  for (const sx of [-1, 1]) {
    const rod = m.mesh(roundedBox(0.07, 0.12, 2.5, 0.04), M.chrome, [sx * 1.07, 0.54, 0.35], [0, 0, 0], 1, m.tilt);
    m.anims.push(() => {
      const a = m.wheelAngle / 0.54;
      rod.position.y = 0.54 + Math.sin(a) * 0.2;
      rod.position.z = 0.35 + Math.cos(a) * 0.2;
    });
  }
  m.face({
    y: 1.85, z: 2.6, spacing: 0.28, size: 0.22, tilt: 0, iris: '#2b7a3d',
    mouth: { y: 1.47, z: 2.605, w: 0.32, tilt: 0, open: 0.62 },
    cheeks: { x: 0.48, y: 1.42, z: 2.6, r: 0.12 },
  });
  m.exhaust(0, 3.3, 1.75);
  m.flame(0.5, 0.75, -2.25, 0.9); m.flame(-0.5, 0.75, -2.25, 0.9);
  m.tailLights(0.7, 1.3, -2.22, 0.2, 0.2);
  m.carriages = [trainCarriage('coach'), trainCarriage('wagon')];
}

function buildStompy(m) {
  const P = '#8b3dff', LIME = '#7dff3a';
  const body = decoratedBody((s) => {
    s.moveTo(-2.15, 1.25);
    s.lineTo(2.1, 1.25);
    s.quadraticCurveTo(2.38, 1.3, 2.33, 1.66);
    s.lineTo(2.26, 1.98);
    s.quadraticCurveTo(2.15, 2.1, 1.55, 2.1);
    s.lineTo(0.96, 2.12);
    s.lineTo(0.6, 2.84);
    s.quadraticCurveTo(0.52, 2.94, 0.3, 2.94);
    s.lineTo(-0.55, 2.94);
    s.quadraticCurveTo(-0.72, 2.92, -0.75, 2.76);
    s.lineTo(-0.82, 2.1);
    s.lineTo(-2.05, 2.1);
    s.quadraticCurveTo(-2.2, 2.08, -2.2, 1.9);
    s.lineTo(-2.15, 1.25);
  }, 2.15, 0.17, P, { z0: -2.4, z1: 2.5, y0: 1.15, y1: 3.05 }, (g, Pm) => {
    // lime flames licking back from the front
    for (const [col, k] of [[LIME, 1], ['#e9ff6b', 0.65]]) {
      g.beginPath();
      g.moveTo(Pm.x(2.2), Pm.y(1.42));
      g.lineTo(Pm.x(2.2), Pm.y(1.85));
      const tips = [[1.1, 2.0], [0.7, 1.86], [0.2, 1.95], [-0.3, 1.78], [-0.9, 1.88], [-1.5, 1.66]];
      tips.forEach(([z, y], i) => {
        const zz = 2.2 - (2.2 - z) * k;
        g.quadraticCurveTo(Pm.x(zz + 0.3), Pm.y(y - 0.25 * k), Pm.x(zz), Pm.y(1.42 + (y - 1.42) * k));
        if (i < tips.length - 1) g.lineTo(Pm.x(zz - 0.05), Pm.y(1.62));
      });
      g.lineTo(Pm.x(2.2 - 3.6 * k), Pm.y(1.4));
      g.closePath(); g.fillStyle = col; g.fill();
    }
    Pm.glass([[0.8, 2.2], [0.56, 2.72], [-0.52, 2.72], [-0.62, 2.2]]);
    Pm.text('STOMPY', -1.4, 1.98, 0.17, '#ffffff', '#3a0d6e', 0.04);
  });
  m.add(body);
  // frame, axles, shocks
  m.rbox(1.4, 0.32, 3.9, 0.08, M.dark, [0, 1.05, 0], [0, 0, 0], m.tilt);
  for (const z of [1.45, -1.45]) {
    m.mesh(cylX(0.12, 2.5, 10), M.dark, [0, 0.95, z], [0, 0, 0], 1, m.tilt);
    for (const sx of [-1, 1]) m.mesh(cyl(0.09, 0.09, 0.85, 8), paint('#ffd21f'), [sx * 0.62, 1.15, z + 0.3], [0, 0, sx * 0.4], 1, m.tilt);
  }
  // roll bar + light bar
  for (const sx of [-1, 1]) m.mesh(cyl(0.06, 0.06, 0.75, 8), M.chrome, [sx * 0.82, 2.45, -1.05]);
  m.mesh(cylX(0.06, 1.7, 8), M.chrome, [0, 2.82, -1.05]);
  for (let k = 0; k < 4; k++) m.mesh(sphere(10), M.head, [-0.48 + k * 0.32, 2.94, -1.02], [0, 0, 0], [0.12, 0.12, 0.1]);
  // exhaust stacks
  for (const sx of [-1, 1]) m.mesh(cyl(0.08, 0.1, 1.2, 10), M.chrome, [sx * 1.0, 2.55, -0.65]);
  m.exhaust(1.0, 3.2, -0.65); m.exhaust(-1.0, 3.2, -0.65);
  m.wheel({ r: 0.95, w: 0.78, x: 1.3, z: 1.45, rim: LIME, steer: true, lugs: 16 });
  m.wheel({ r: 0.95, w: 0.78, x: 1.3, z: -1.45, rim: LIME, lugs: 16 });
  m.face({
    y: 2.47, z: 0.74, spacing: 0.4, size: 0.3, tilt: 0.47, iris: '#ff3d7f', brows: true,
    mouth: { y: 1.88, z: 2.29, w: 0.55, tilt: 0.15, open: 0.6 },
  });
  m.headLights(0.75, 1.82, 2.27, 0.15, 0.1);
  m.tailLights(0.75, 1.85, -2.17);
  m.plate('STOMP', 1.5, -2.2);
  m.flame(0.5, 1.3, -2.15, 1.2); m.flame(-0.5, 1.3, -2.15, 1.2);
}

function buildSparky(m) {
  const RED = '#e8262b';
  const body = decoratedBody((s) => {
    s.moveTo(-2.7, 0.5);
    s.lineTo(2.55, 0.5);
    s.quadraticCurveTo(2.73, 0.52, 2.7, 0.86);
    s.lineTo(2.62, 1.38);
    s.lineTo(2.42, 2.3);
    s.quadraticCurveTo(2.35, 2.48, 2.05, 2.48);
    s.lineTo(1.3, 2.48);
    s.quadraticCurveTo(1.12, 2.46, 1.1, 2.25);
    s.lineTo(1.08, 2.02);
    s.lineTo(-2.62, 2.02);
    s.quadraticCurveTo(-2.72, 2.0, -2.72, 1.8);
    s.lineTo(-2.7, 0.5);
  }, 2.1, 0.15, RED, { z0: -2.8, z1: 2.8, y0: 0.45, y1: 2.55 }, (g, P) => {
    P.poly([[-2.75, 1.02], [2.75, 1.02], [2.75, 1.16], [-2.75, 1.16]], '#ffffff');
    P.glass([[2.3, 1.5], [2.15, 2.28], [1.4, 2.28], [1.4, 1.5]]);
    for (const [a, b] of [[-2.5, -1.65], [-1.55, -0.7], [-0.6, 0.25]]) {
      P.poly([[a, 1.25], [b, 1.25], [b, 1.88], [a, 1.88]], '#c81e22');
      for (let k = 1; k < 6; k++) P.line(a + 0.05, 1.25 + k * 0.105, b - 0.05, 1.25 + k * 0.105, '#a8161a', 0.02);
    }
    P.text('SPARKY', -1.15, 1.56, 0.34, '#ffd21f', '#5a0a0a', 0.06);
    P.circle(0.75, 1.55, 0.22, '#ffd21f', '#5a0a0a', 0.03);
    P.text('1', 0.75, 1.54, 0.28, '#c81e22', null);
  });
  m.add(body);
  // ladder
  const silver = paint('#e6e9ee', { metalness: 0.6, roughness: 0.25 });
  for (const sx of [-1, 1]) m.rbox(0.1, 0.12, 4.4, 0.04, silver, [sx * 0.45, 2.26, -0.55], [0.03, 0, 0]);
  for (let k = 0; k < 10; k++) m.mesh(box(), silver, [0, 2.26 - (k - 5) * 0.012, -2.6 + k * 0.45], [0, 0, 0], [0.9, 0.05, 0.07]);
  m.rbox(0.9, 0.18, 0.3, 0.05, M.dark, [0, 2.1, -2.3]);
  // light bar
  m.rbox(1.4, 0.12, 0.4, 0.05, M.dark, [0, 2.54, 1.7]);
  for (const [sx, ph] of [[-1, 0], [1, Math.PI]]) {
    const mat = new THREE.MeshStandardMaterial({ color: '#ff3040', emissive: '#ff1a2c', emissiveIntensity: 2, roughness: 0.2 });
    m.rbox(0.48, 0.22, 0.34, 0.08, mat, [sx * 0.38, 2.68, 1.7]);
    m.flasher(mat, ph, 10);
  }
  // hose reel
  m.mesh(cylX(0.27, 0.86, 20), paint('#ffd21f'), [0, 1.17, -2.84]);
  m.mesh(cylX(0.12, 0.98, 12), M.chrome, [0, 1.17, -2.84]);
  m.wheel({ r: 0.55, w: 0.44, x: 1.0, z: 1.8, rim: '#f0f0f0', steer: true });
  m.wheel({ r: 0.55, w: 0.44, x: 1.0, z: -1.05, rim: '#f0f0f0' });
  m.wheel({ r: 0.55, w: 0.44, x: 1.0, z: -2.05, rim: '#f0f0f0' });
  m.face({
    y: 1.86, z: 2.505, spacing: 0.46, size: 0.34, tilt: 0.21, iris: '#3b8bff',
    mouth: { y: 1.17, z: 2.67, w: 0.46, tilt: 0.12, open: 0.6 },
  });
  m.headLights(0.8, 0.95, 2.66, 0.15, 0.1);
  m.tailLights(0.8, 0.9, -2.73);
  m.plate('NEE NAW', 0.75, -2.74, 0.7);
  m.flame(0.5, 0.62, -2.7, 1); m.flame(-0.5, 0.62, -2.7, 1);
}

function buildSprinkles(m) {
  const PINK = '#ff8fc8';
  const body = decoratedBody((s) => {
    s.moveTo(-2.25, 0.42);
    s.lineTo(2.05, 0.42);
    s.quadraticCurveTo(2.42, 0.45, 2.38, 0.82);
    s.lineTo(2.3, 1.06);
    s.quadraticCurveTo(2.2, 1.18, 1.75, 1.22);
    s.lineTo(1.1, 2.0);
    s.quadraticCurveTo(0.92, 2.28, 0.45, 2.28);
    s.lineTo(-1.85, 2.28);
    s.quadraticCurveTo(-2.28, 2.28, -2.3, 1.85);
    s.lineTo(-2.25, 0.42);
  }, 2.1, 0.22, PINK, { z0: -2.4, z1: 2.5, y0: 0.35, y1: 2.4 }, (g, P, side) => {
    P.poly([[-2.4, 0.58], [2.5, 0.58], [2.5, 0.92], [-2.4, 0.92]], '#ffffff');
    for (let k = 0; k < 12; k++) P.circle(-2.0 + k * 0.38, 0.75, 0.05, ['#ff5d8f', '#4fc3ff', '#ffe14d', '#7bd35a'][k % 4]);
    P.glass([[1.55, 1.32], [1.05, 1.95], [0.55, 1.95], [0.55, 1.32]]);
    if (side > 0) {
      // serving hatch with ice creams
      P.poly([[-1.6, 1.15], [0.2, 1.15], [0.2, 1.95], [-1.6, 1.95]], '#5a3a8a');
      for (const [z, c] of [[-1.25, '#ff6fa8'], [-0.7, '#9cf0c7'], [-0.15, '#fff3c4']]) {
        P.poly([[z - 0.12, 1.55], [z + 0.12, 1.55], [z, 1.22]], '#e3a857');
        P.circle(z, 1.62, 0.13, c);
      }
    } else {
      P.poly([[-1.0, 1.0], [-0.55, 1.0], [-0.775, 1.55]].map(([z, y]) => [z, y + 0.1]), '#e3a857');
      P.circle(-0.775, 1.78, 0.28, '#ff6fa8');
      P.circle(-0.775, 2.0, 0.07, '#ff2d55');
    }
    P.text('SPRINKLES', 0.0, 0.75, 0.24, '#ff4f9a', '#ffffff', 0.05);
  });
  m.add(body);
  // giant ice cream on the roof
  const waffle = matte('#e3a857', 0.7);
  m.mesh(new THREE.ConeGeometry(0.55, 1.3, 18).rotateX(Math.PI), waffle, [0, 2.95, -0.7]);
  m.mesh(sphere(24), paint('#ff6fa8'), [0, 3.72, -0.7], [0, 0, 0], 0.62);
  m.mesh(sphere(24), paint('#9cf0c7'), [0, 4.25, -0.7], [0, 0, 0], 0.5);
  m.mesh(sphere(16), paint('#ff2d55'), [0, 4.82, -0.7], [0, 0, 0], 0.16);
  m.mesh(cyl(0.02, 0.02, 0.25, 4), M.dark, [0.05, 5.0, -0.7], [0, 0, 0.3]);
  const scols = ['#ffffff', '#ffe14d', '#4fc3ff', '#7bd35a', '#a066ff', '#ff8a3c'];
  for (let k = 0; k < 22; k++) {
    const a = k * 2.4, el = 0.25 + (k % 4) * 0.28, big = k < 11;
    const r = big ? 0.62 : 0.5, cy = big ? 3.72 : 4.25;
    m.mesh(roundedBox(0.05, 0.05, 0.16, 0.024), matte(scols[k % scols.length], 0.4),
      [Math.cos(a) * Math.cos(el) * r, cy + Math.sin(el) * r, -0.7 + Math.sin(a) * Math.cos(el) * r], [a, a * 0.7, 0]);
  }
  // striped awning on the serving side
  for (let k = 0; k < 6; k++) {
    m.rbox(0.5, 0.06, 0.32, 0.02, matte(k % 2 ? '#ffffff' : '#ff4f9a', 0.5), [1.32, 2.05, -1.45 + k * 0.32], [0, 0, -0.5]);
  }
  m.wheel({ r: 0.48, w: 0.42, x: 0.97, z: 1.42, rim: '#ffffff', steer: true });
  m.wheel({ r: 0.48, w: 0.42, x: 0.97, z: -1.45, rim: '#ffffff' });
  m.face({
    y: 1.57, z: 1.45, spacing: 0.42, size: 0.33, tilt: 0.7, iris: '#8a4dff', lashes: true,
    mouth: { y: 0.98, z: 2.385, w: 0.38, tilt: 0.1, open: 0.62 },
    cheeks: { x: 0.72, y: 0.86, z: 2.37, r: 0.13, tilt: 0.1 },
  });
  m.headLights(0.72, 0.98, 2.33, 0.14, 0.2);
  m.tailLights(0.75, 1.3, -2.31, 0.2, 0.36);
  m.plate('YUMMY', 0.72, -2.39);
  m.flame(0.45, 0.55, -2.25, 1); m.flame(-0.45, 0.55, -2.25, 1);
}

function buildWeeWoo(m) {
  const BLUE = '#1f5fff';
  const body = decoratedBody((s) => {
    s.moveTo(-2.2, 0.4);
    s.lineTo(2.05, 0.4);
    s.quadraticCurveTo(2.38, 0.42, 2.34, 0.72);
    s.quadraticCurveTo(2.25, 0.96, 1.35, 1.0);
    s.lineTo(0.78, 1.05);
    s.lineTo(0.28, 1.6);
    s.quadraticCurveTo(0.18, 1.68, -0.05, 1.68);
    s.lineTo(-0.85, 1.68);
    s.quadraticCurveTo(-1.05, 1.66, -1.15, 1.55);
    s.lineTo(-1.6, 1.08);
    s.lineTo(-2.1, 1.04);
    s.quadraticCurveTo(-2.3, 1.0, -2.28, 0.7);
    s.quadraticCurveTo(-2.26, 0.42, -2.2, 0.4);
  }, 2.0, 0.15, BLUE, { z0: -2.4, z1: 2.5, y0: 0.32, y1: 1.75 }, (g, P) => {
    P.poly([[-1.05, 0.5], [0.85, 0.5], [0.85, 1.02], [-1.05, 1.02]], '#ffffff');
    P.glass([[0.65, 1.1], [0.24, 1.55], [-0.85, 1.55], [-1.3, 1.1]]);
    P.star(-0.1, 0.76, 0.2, '#ffd21f');
    P.text('WEE', -0.62, 0.77, 0.2, '#1f5fff', null);
    P.text('WOO', 0.42, 0.77, 0.2, '#1f5fff', null);
    for (let k = 0; k < 10; k++) P.poly([[-2.3 + k * 0.12, 0.92], [-2.24 + k * 0.12, 0.92], [-2.24 + k * 0.12, 0.98], [-2.3 + k * 0.12, 0.98]], k % 2 ? '#ffffff' : '#ffd21f');
  });
  m.add(body);
  m.rbox(1.3, 0.12, 0.42, 0.05, M.dark, [0, 1.74, -0.45]);
  const red = new THREE.MeshStandardMaterial({ color: '#ff3040', emissive: '#ff1a2c', emissiveIntensity: 2, roughness: 0.2 });
  const blue = new THREE.MeshStandardMaterial({ color: '#3d7bff', emissive: '#2a6bff', emissiveIntensity: 2, roughness: 0.2 });
  m.rbox(0.5, 0.24, 0.38, 0.09, red, [0.34, 1.88, -0.45]);
  m.rbox(0.5, 0.24, 0.38, 0.09, blue, [-0.34, 1.88, -0.45]);
  m.flasher(red, 0, 11); m.flasher(blue, Math.PI, 11);
  m.wheel({ r: 0.45, w: 0.42, x: 0.92, z: 1.4, rim: '#f0f0f0', steer: true });
  m.wheel({ r: 0.45, w: 0.42, x: 0.92, z: -1.4, rim: '#f0f0f0' });
  m.face({
    y: 1.3, z: 0.56, spacing: 0.38, size: 0.29, tilt: 0.78, iris: '#14a37f',
    mouth: { y: 0.66, z: 2.355, w: 0.37, tilt: 0.3, open: 0.6 },
  });
  m.headLights(0.66, 0.84, 2.1, 0.16, 0.9);
  m.tailLights(0.62, 0.86, -2.27);
  m.plate('WEE WOO', 0.62, -2.31, 0.66);
  m.flame(0.38, 0.5, -2.22, 1); m.flame(-0.38, 0.5, -2.22, 1);
}

function buildTilly(m) {
  const G = '#3fbf4f', YEL = '#ffd21f';
  m.rbox(1.25, 1.0, 2.15, 0.28, paint(G), [0, 1.38, 0.75]);
  m.rbox(1.1, 0.12, 2.0, 0.05, paint(YEL), [0, 1.92, 0.75]);
  m.rbox(0.95, 0.55, 3.0, 0.1, M.dark, [0, 0.88, 0.1]);
  m.rbox(1.45, 0.85, 1.5, 0.22, paint(G), [0, 1.35, -0.95]);
  m.rbox(0.75, 0.5, 0.6, 0.15, matte('#2b2d3a', 0.7), [0, 1.98, -1.1]);
  m.rbox(0.75, 0.6, 0.15, 0.07, matte('#2b2d3a', 0.7), [0, 2.32, -1.38]);
  m.mesh(new THREE.TorusGeometry(0.25, 0.04, 8, 20), M.dark, [0, 2.18, -0.55], [-0.9, 0, 0]);
  for (const [px, pz] of [[0.65, -0.35], [-0.65, -0.35], [0.65, -1.6], [-0.65, -1.6]]) m.mesh(cyl(0.06, 0.06, 1.75, 8), paint(YEL), [px, 2.15, pz]);
  m.rbox(1.62, 0.16, 1.55, 0.07, paint(YEL), [0, 3.02, -0.98]);
  // fenders over the big wheels
  const fender = new THREE.CylinderGeometry(1.08, 1.08, 0.66, 24, 1, true, 0, Math.PI);
  fender.rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) m.mesh(fender, paint(G, { side: THREE.DoubleSide }), [sx * 1.02, 0.95, -0.95]);
  m.mesh(cyl(0.08, 0.08, 1.2, 10), M.chrome, [0.35, 2.4, 1.3]);
  m.mesh(cyl(0.12, 0.08, 0.12, 10), M.dark, [0.35, 3.0, 1.3]);
  m.exhaust(0.35, 3.1, 1.3);
  const nameTex = TX.decal(256, 96, (g) => TX.outlinedText(g, 'TILLY', 128, 50, 70, YEL, '#1d5a24', 10));
  decalPlanes(m, nameTex, 1.0, 0.38, 0.625, 1.42, 0.72);
  m.wheel({ r: 0.95, w: 0.56, x: 1.02, z: -0.95, rim: YEL, lugs: 14 });
  m.wheel({ r: 0.5, w: 0.34, x: 0.75, z: 1.35, rim: YEL, steer: true, lugs: 10 });
  m.face({
    y: 1.55, z: 1.82, spacing: 0.3, size: 0.24, tilt: 0, iris: '#7a4a1d',
    mouth: { y: 1.18, z: 1.835, w: 0.3, tilt: 0, open: 0.62 },
    cheeks: { x: 0.46, y: 1.12, z: 1.83, r: 0.1 },
  });
  m.rbox(0.5, 0.2, 0.3, 0.06, M.dark, [0, 0.8, -1.7]);
  m.tailLights(0.5, 1.4, -1.71, 0.18, 0.16);
  m.flame(0.3, 0.9, -1.72, 0.9); m.flame(-0.3, 0.9, -1.72, 0.9);
}

function buildDiggy(m) {
  const Y = '#ffc21a', Y2 = '#e8a200';
  // caterpillar tracks with rollers
  for (const sx of [-1, 1]) {
    m.rbox(0.78, 0.95, 4.3, 0.44, M.tread, [sx * 1.05, 0.48, 0], [0, 0, 0], m.tilt);
    for (let k = 0; k < 11; k++) m.rbox(0.82, 0.08, 0.18, 0.03, M.tread, [sx * 1.05, 0.97, -1.9 + k * 0.38], [0, 0, 0], m.tilt);
  }
  for (const z of [1.55, 0.52, -0.52, -1.55]) m.wheel({ r: 0.34, w: 0.84, x: 1.05, z, rim: Y });
  m.mesh(cyl(0.95, 0.95, 0.32, 24), M.dark, [0, 1.12, -0.2]);
  m.rbox(2.15, 1.05, 2.8, 0.3, paint(Y), [0, 1.78, -0.45]);
  m.rbox(2.15, 0.85, 0.65, 0.26, paint(Y2), [0, 1.72, -2.05]);
  // cab with big front window
  m.rbox(1.2, 1.4, 1.3, 0.22, paint(Y), [-0.45, 2.95, 0.3]);
  m.rbox(1.34, 0.12, 1.44, 0.05, paint(Y2), [-0.45, 3.68, 0.3]);
  m.rbox(0.96, 0.82, 0.07, 0.08, M.glass, [-0.45, 3.02, 0.96]);
  m.rbox(0.07, 0.62, 0.86, 0.06, M.glass, [-1.06, 3.05, 0.3]);
  const amber = new THREE.MeshStandardMaterial({ color: '#ffb020', emissive: '#ff9a00', emissiveIntensity: 5, roughness: 0.2 });
  m.mesh(cyl(0.16, 0.2, 0.26, 12), amber, [-0.45, 3.86, 0.3]);
  m.flasher(amber, 0, 7);
  m.mesh(cyl(0.09, 0.11, 0.9, 10), M.chrome, [0.75, 2.7, -1.35]);
  m.exhaust(0.75, 3.2, -1.35);
  // the digging arm: boom, stick and bucket, each on its own hinge
  const boom = new THREE.Group(); boom.position.set(0.68, 2.15, 0.75); m.body.add(boom);
  m.mesh(roundedBox(0.38, 0.38, 2.1, 0.13), paint(Y), [0, 0, 1.05], [0, 0, 0], 1, boom);
  m.mesh(cylZ(0.07, 0.07, 1.3, 8), M.chrome, [0, -0.3, 0.7], [0.18, 0, 0], 1, boom);
  const stick = new THREE.Group(); stick.position.set(0, 0, 2.1); boom.add(stick);
  m.mesh(roundedBox(0.3, 0.3, 1.45, 0.11), paint(Y2), [0, 0, 0.72], [0, 0, 0], 1, stick);
  const bucket = new THREE.Group(); bucket.position.set(0, 0, 1.45); bucket.scale.setScalar(0.8); stick.add(bucket);
  m.mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.95, 16, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), paint('#55585f', { side: THREE.DoubleSide }), [0, -0.15, 0.25], [0, 0, 0], 1, bucket);
  for (let k = 0; k < 4; k++) m.mesh(new THREE.ConeGeometry(0.08, 0.28, 6), M.chrome, [-0.33 + k * 0.22, -0.62, 0.3], [Math.PI, 0, 0], 1, bucket);
  let scoop = 0;
  m.anims.push((dt, t, st) => {
    scoop = Math.max(st.honk > 0.6 ? 1 : 0, scoop - dt * 1.2);
    boom.rotation.x = -0.42 + Math.sin(t * 1.3) * 0.07 - scoop * 0.45;
    stick.rotation.x = 1.55 + Math.sin(t * 1.3 + 1) * 0.12 - scoop * 0.5;
    bucket.rotation.x = 0.5 + Math.sin(t * 1.3 + 2) * 0.25 - scoop * 1.1;
  });
  const nameTex = TX.decal(256, 96, (g) => TX.outlinedText(g, 'DIGGY', 128, 50, 66, '#2b2d3a', '#ffffff', 10));
  decalPlanes(m, nameTex, 1.5, 0.56, 1.075, 1.72, -0.75);
  m.face({
    x: -0.45, y: 3.04, z: 1.0, spacing: 0.27, size: 0.27, tilt: 0, iris: '#3b8bff',
    mouth: { x: -0.45, y: 2.05, z: 0.86, w: 0.34, tilt: 0, open: 0.62 },
  });
  m.headLights(1.05, 0.75, 2.2, 0.15, 0);
  m.tailLights(0.7, 1.65, -2.39, 0.26, 0.2);
  m.flame(0.5, 1.4, -2.4, 0.9); m.flame(-0.5, 1.4, -2.4, 0.9);
}

function buildChompy(m) {
  const G = '#4fd65a', SPIKE = '#ff9a3c';
  const body = decoratedBody((s) => {
    s.moveTo(-2.2, 0.45);
    s.lineTo(2.0, 0.45);
    s.quadraticCurveTo(2.58, 0.5, 2.52, 1.0);
    s.quadraticCurveTo(2.46, 1.42, 1.65, 1.52);
    s.lineTo(0.95, 1.72);
    s.quadraticCurveTo(0.35, 2.08, -0.45, 1.98);
    s.quadraticCurveTo(-1.45, 1.86, -2.0, 1.3);
    s.lineTo(-2.25, 0.92);
    s.quadraticCurveTo(-2.3, 0.5, -2.2, 0.45);
  }, 2.0, 0.24, G, { z0: -2.4, z1: 2.7, y0: 0.35, y1: 2.2 }, (g, P) => {
    P.poly([[-2.3, 0.6], [2.4, 0.6], [2.4, 0.9], [-2.3, 0.9]], '#fff1b8');
    const spots = [[-1.6, 1.25, 0.16], [-0.9, 1.45, 0.12], [-1.2, 1.05, 0.1], [0.1, 1.3, 0.14], [0.7, 1.15, 0.1], [1.4, 1.25, 0.12], [-0.3, 1.0, 0.08]];
    for (const [z, y, r] of spots) P.circle(z, y, r, '#33a84a');
    P.text('CHOMPY', 0.2, 0.75, 0.2, '#2f8f44', null);
  });
  m.add(body);
  // back spikes
  const spine = [[0.75, 1.92], [0.1, 2.02], [-0.55, 1.97], [-1.15, 1.82], [-1.65, 1.5]];
  spine.forEach(([z, y], k) => m.mesh(new THREE.ConeGeometry(0.3 - k * 0.02, 0.62, 4), paint(SPIKE), [0, y + 0.18, z], [-0.25, Math.PI / 4, 0]));
  // wagging tail
  const tail = new THREE.Group(); tail.position.set(0, 1.0, -2.15); m.body.add(tail);
  m.mesh(new THREE.ConeGeometry(0.48, 2.1, 14).translate(0, 1.05, 0).rotateX(-Math.PI / 2), paint(G), [0, 0, 0], [0, 0, 0], 1, tail);
  for (let k = 0; k < 3; k++) m.mesh(new THREE.ConeGeometry(0.14, 0.32, 4), paint(SPIKE), [0, 0.34 - k * 0.1, -0.4 - k * 0.5], [-0.3, 0, 0], 1, tail);
  // tiny waving arms
  const arms = [];
  for (const sx of [-1, 1]) {
    const a = new THREE.Group(); a.position.set(sx * 1.0, 1.0, 1.55); m.body.add(a);
    m.mesh(cyl(0.09, 0.09, 0.5, 8), paint(G), [0, -0.2, 0.1], [0.6, 0, 0], 1, a);
    m.mesh(sphere(10), paint(G), [0, -0.38, 0.28], [0, 0, 0], 0.13, a);
    arms.push([a, sx]);
  }
  m.anims.push((dt, t, st) => {
    tail.rotation.y = Math.sin(t * 4 + st.speed * 0.02) * 0.35;
    tail.rotation.x = -0.18 + Math.sin(t * 2) * 0.05;
    for (const [a, sx] of arms) a.rotation.x = Math.sin(t * 9 + sx) * 0.4 * (st.honk > 0.2 ? 2 : 0.6);
  });
  m.wheel({ r: 0.55, w: 0.5, x: 0.95, z: 1.5, rim: SPIKE, steer: true });
  m.wheel({ r: 0.55, w: 0.5, x: 0.95, z: -1.45, rim: SPIKE });
  m.face({
    y: 1.86, z: 0.72, spacing: 0.42, size: 0.32, tilt: 0.55, iris: '#ff8a1c',
    mouth: { y: 1.05, z: 2.53, w: 0.56, tilt: 0.1, open: 0.62 },
    cheeks: { x: 0.78, y: 0.98, z: 2.4, r: 0.12, tilt: 0.3 },
  });
  for (let k = 0; k < 4; k++) m.mesh(new THREE.ConeGeometry(0.07, 0.2, 6), M.eyeWhite, [-0.33 + k * 0.22, 0.97, 2.56], [Math.PI, 0, 0]);
  for (const sx of [-1, 1]) m.mesh(sphere(8), M.dark, [sx * 0.24, 1.4, 2.32], [0, 0, 0], [0.07, 0.05, 0.05]);
  m.tailLights(0.6, 0.85, -2.26, 0.22, 0.16);
  m.plate('ROAR', 0.62, -2.27);
  m.flame(0.45, 0.55, -2.25, 1); m.flame(-0.45, 0.55, -2.25, 1);
}

function buildBlastoff(m) {
  const W = '#f4f6ff', RED = '#ff3b4e', BLUE = '#3f6bff';
  m.rbox(1.5, 0.28, 3.4, 0.12, M.dark, [0, 0.72, -0.2]);
  m.mesh(cylZ(0.95, 0.95, 3.4, 32), paint(W), [0, 1.6, -0.3]);
  m.mesh(new THREE.ConeGeometry(0.95, 1.75, 32).rotateX(Math.PI / 2), paint(RED), [0, 1.6, 2.27]);
  m.mesh(new THREE.TorusGeometry(0.96, 0.07, 8, 36), paint(BLUE), [0, 1.6, 1.32]);
  m.mesh(new THREE.TorusGeometry(0.96, 0.07, 8, 36), paint(RED), [0, 1.6, -1.15]);
  m.mesh(cylZ(0.62, 0.8, 0.5, 24), M.dark, [0, 1.6, -2.2]);
  m.mesh(cylZ(0.4, 0.4, 0.04, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff9a3c').multiplyScalar(3), toneMapped: false }), [0, 1.6, -2.36]);
  // portholes
  for (const sx of [-1, 1]) for (const z of [0.4, -0.6]) {
    m.mesh(cylX(0.32, 0.1, 20), M.glass, [sx * 0.93, 1.8, z]);
    m.mesh(new THREE.TorusGeometry(0.33, 0.06, 8, 22).rotateY(Math.PI / 2), M.chrome, [sx * 0.97, 1.8, z]);
  }
  // four fins in an X
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0); finShape.lineTo(1.2, 0); finShape.lineTo(0.2, 0.95); finShape.lineTo(0, 0.95); finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
  finGeo.translate(0, 0, -0.06); finGeo.rotateY(Math.PI / 2); // shape x -> -z (backwards), shape y -> radial
  for (const a of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) {
    const g = new THREE.Group(); g.position.set(0, 1.6, -0.95); g.rotation.z = a;
    m.mesh(finGeo, paint(RED), [0, 0.85, 0], [0, 0, 0], 1, g);
    m.body.add(g);
  }
  for (const [x, z] of [[1, 1.3], [-1, 1.3], [1, -1.5], [-1, -1.5]]) m.rbox(0.5, 0.18, 0.25, 0.06, M.chrome, [x * 0.82, 0.78, z]);
  m.wheel({ r: 0.45, w: 0.4, x: 1.15, z: 1.3, rim: BLUE, steer: true });
  m.wheel({ r: 0.45, w: 0.4, x: 1.15, z: -1.5, rim: BLUE });
  m.face({
    y: 2.12, z: 1.98, spacing: 0.3, size: 0.25, tilt: 0.95, iris: '#3f6bff',
    mouth: { y: 1.62, z: 2.38, w: 0.3, tilt: 0.45, open: 0.62 },
  });
  const starTex = TX.decal(128, 128, (g) => { TX.star(g, 64, 64, 56, 24); g.fillStyle = '#ffd23f'; g.fill(); g.lineWidth = 6; g.strokeStyle = '#ff9a3c'; g.stroke(); });
  decalPlanes(m, starTex, 0.5, 0.5, 0.95, 2.05, -1.65);
  m.flame(0, 1.6, -2.45, 2.2);
}

function buildBusyBus(m) {
  const Y = '#ffad0a';
  const body = decoratedBody((s) => {
    s.moveTo(-3.2, 0.5);
    s.lineTo(2.9, 0.5);
    s.quadraticCurveTo(3.27, 0.52, 3.23, 0.92);
    s.lineTo(3.15, 1.32);
    s.quadraticCurveTo(3.05, 1.46, 2.72, 1.5);
    s.lineTo(2.46, 1.56);
    s.lineTo(2.3, 2.7);
    s.quadraticCurveTo(2.25, 2.95, 1.9, 2.95);
    s.lineTo(-2.9, 2.95);
    s.quadraticCurveTo(-3.25, 2.95, -3.25, 2.6);
    s.lineTo(-3.2, 0.5);
  }, 2.3, 0.22, Y, { z0: -3.4, z1: 3.4, y0: 0.4, y1: 3.1 }, (g, P, side) => {
    P.poly([[-3.4, 1.3], [3.4, 1.3], [3.4, 1.38], [-3.4, 1.38]], '#1d1d22');
    P.poly([[-3.4, 0.95], [3.4, 0.95], [3.4, 1.02], [-3.4, 1.02]], '#1d1d22');
    for (let k = 0; k < 5; k++) { const z0 = -2.75 + k * 0.92; P.glass([[z0, 1.75], [z0 + 0.74, 1.75], [z0 + 0.74, 2.55], [z0, 2.55]]); }
    if (side < 0) { P.glass([[1.85, 1.0], [2.25, 1.0], [2.25, 2.55], [1.85, 2.55]]); P.line(2.05, 1.0, 2.05, 2.55, '#1d1d22', 0.03); }
    else P.glass([[1.85, 1.75], [2.25, 1.75], [2.25, 2.55], [1.85, 2.55]]);
    P.text('BUSY BUS', -0.6, 1.15, 0.24, '#1d1d22', null);
  });
  m.add(body);
  // happy passengers in the windows (one merged mesh)
  const ph = [];
  const cols = ['#ff7ad9', '#43c6ff', '#7bd35a', '#ffa53b', '#a066ff', '#ff5d73'];
  let k = 0;
  for (const sx of [-1, 1]) for (const z of [-2.38, -0.54, 1.3]) {
    const c = cols[k++ % cols.length];
    ph.push(part(sphere(14), c, [sx * 1.0, 2.1, z], [0, 0, 0], 0.3));
    for (const ez of [-0.1, 0.1]) {
      ph.push(part(sphere(8), '#ffffff', [sx * 1.25, 2.18, z + ez], [0, 0, 0], 0.075));
      ph.push(part(sphere(8), '#151520', [sx * 1.31, 2.18, z + ez], [0, 0, 0], 0.04));
    }
  }
  m.mesh(mergeParts(ph), M.vc);
  // stop sign that swings out on a honk
  const stopTex = TX.decal(128, 128, (g) => {
    g.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; g.lineTo(64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60); }
    g.closePath(); g.fillStyle = '#e8213a'; g.fill(); g.lineWidth = 6; g.strokeStyle = '#ffffff'; g.stroke();
    TX.outlinedText(g, 'STOP', 64, 66, 34, '#ffffff', '#e8213a', 2);
  });
  const arm = new THREE.Group(); arm.position.set(1.2, 1.65, 1.55); m.body.add(arm);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshStandardMaterial({ map: stopTex, transparent: true, side: THREE.DoubleSide, roughness: 0.4 }));
  sign.position.set(0, 0, -0.45); sign.rotation.y = Math.PI / 2;
  arm.add(sign);
  let out = 0;
  m.anims.push((dt, t, st) => { out = Math.max(st.honk > 0.5 ? 1 : 0, out - dt * 0.8); arm.rotation.y = -out * (Math.PI / 2); });
  for (const [z, ph2] of [[2.3, 0], [-3.1, Math.PI]]) for (const sx of [-1, 1]) {
    const mat = new THREE.MeshStandardMaterial({ color: '#ff3040', emissive: '#ff1a2c', emissiveIntensity: 2, roughness: 0.2 });
    m.mesh(sphere(10), mat, [sx * 0.8, 2.88, z], [0, 0, 0], [0.14, 0.1, 0.1]);
    m.flasher(mat, ph2 + (sx > 0 ? 0 : Math.PI), 6);
  }
  m.wheel({ r: 0.56, w: 0.48, x: 1.06, z: 2.2, rim: '#2b2d3a', steer: true });
  m.wheel({ r: 0.56, w: 0.48, x: 1.06, z: -1.9, rim: '#2b2d3a' });
  m.face({
    y: 2.15, z: 2.4, spacing: 0.5, size: 0.36, tilt: 0.13, iris: '#3b8bff',
    mouth: { y: 1.18, z: 3.2, w: 0.5, tilt: 0.12, open: 0.6 },
    cheeks: { x: 0.85, y: 1.05, z: 3.18, r: 0.13 },
  });
  m.headLights(0.85, 0.98, 3.17, 0.15, 0.1);
  m.tailLights(0.85, 1.0, -3.27, 0.24, 0.3);
  m.plate('BUSY', 0.75, -3.27);
  m.flame(0.5, 0.62, -3.25, 1); m.flame(-0.5, 0.62, -3.25, 1);
}

// ------------------------------------------------------------ registry
export const VEHICLES = [
  { id: 'zoomy', name: 'Zoomy McZoom', short: 'Zoomy', emoji: '🏎️', color: '#e8202a', horn: 'vroom', say: 'Zoomy McZoom! Vroom vroom!', build: buildZoomy, speed: 1.0, len: 4.6, bouncy: 1 },
  { id: 'buzz', name: 'Buzz Bomb', short: 'Buzz Bomb', emoji: '🐝', color: '#ffcc1a', horn: 'buzz', say: 'Buzz Bomb! Bzzzz!', build: buildBuzzBomb, speed: 0.98, len: 4.8, bouncy: 1.2 },
  { id: 'chugga', name: 'Chugga Choo', short: 'Chugga', emoji: '🚂', color: '#ff7a1a', horn: 'choo', say: 'Chugga Choo! Choo choo!', build: buildChugga, speed: 0.96, len: 5.2, bouncy: 0.8, camDist: 12.5 },
  { id: 'stompy', name: 'Stompy', short: 'Stompy', emoji: '🛻', color: '#8b3dff', horn: 'stomp', say: 'Stompy! Stomp stomp stomp!', build: buildStompy, speed: 0.97, len: 4.6, bouncy: 2.2 },
  { id: 'sparky', name: 'Sparky', short: 'Sparky', emoji: '🚒', color: '#e8262b', horn: 'siren', say: 'Sparky the fire truck! Nee naw!', build: buildSparky, speed: 0.96, len: 5.6, bouncy: 1 },
  { id: 'sprinkles', name: 'Sprinkles', short: 'Sprinkles', emoji: '🍦', color: '#ff8fc8', horn: 'jingle', say: 'Sprinkles! Ice cream time!', build: buildSprinkles, speed: 0.97, len: 4.8, bouncy: 1.1 },
  { id: 'weewoo', name: 'Wee-Woo', short: 'Wee-Woo', emoji: '🚓', color: '#1f5fff', horn: 'wee', say: 'Wee-Woo! Wee woo wee woo!', build: buildWeeWoo, speed: 1.0, len: 4.6, bouncy: 1 },
  { id: 'tilly', name: 'Tilly Tractor', short: 'Tilly', emoji: '🚜', color: '#3fbf4f', horn: 'moo', say: 'Tilly Tractor! Moo!', build: buildTilly, speed: 0.95, len: 3.8, bouncy: 1.6 },
  { id: 'diggy', name: 'Diggy Digger', short: 'Diggy', emoji: '🏗️', color: '#ffc21a', horn: 'dig', say: 'Diggy Digger! Dig dig dig!', build: buildDiggy, speed: 0.95, len: 5.0, bouncy: 0.7 },
  { id: 'chompy', name: 'Chompy', short: 'Chompy', emoji: '🦖', color: '#4fd65a', horn: 'roar', say: 'Chompy the dino! Roooar!', build: buildChompy, speed: 0.98, len: 5.2, bouncy: 1.3 },
  { id: 'blastoff', name: 'Blastoff', short: 'Blastoff', emoji: '🚀', color: '#ff3b4e', paint: '#f4f6ff', horn: 'blast', say: 'Blastoff! Three, two, one, zoom!', build: buildBlastoff, speed: 1.0, len: 5.0, bouncy: 0.9 },
  { id: 'bus', name: 'Busy Bus', short: 'Busy Bus', emoji: '🚌', color: '#ffad0a', horn: 'bus', say: 'Busy Bus! The wheels go round and round!', build: buildBusyBus, speed: 0.95, len: 6.4, bouncy: 1, camDist: 11.5 },
  ...MORE_VEHICLES,
];

export function buildVehicle(def) {
  const m = new Model(def);
  def.build(m);
  REARS[def.id]?.(m);
  const box = new THREE.Box3().setFromObject(m.root);
  m.height = box.max.y;
  return m;
}
