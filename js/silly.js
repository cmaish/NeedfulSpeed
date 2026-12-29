// Silly stuff: switches that make the whole game daft. Any mix can be on at once (but only one size).
import * as THREE from 'three';
import { O, setOption } from './options.js';
import { poolTexture } from './ambient.js';

export const SILLY = [
  { id: 'tiny', emoji: '🐜', name: 'Tiny cars', size: [0.55, 0.55, 0.55] },
  { id: 'huge', emoji: '🐘', name: 'Huge cars', size: [1.7, 1.7, 1.7] },
  { id: 'flat', emoji: '🥞', name: 'Pancakes', size: [1.25, 0.36, 1.15] },
  { id: 'tall', emoji: '🦒', name: 'Stretchy', size: [0.88, 1.75, 0.88] },
  { id: 'wheels', emoji: '🛞', name: 'Monster wheels' },
  { id: 'eyes', emoji: '👀', name: 'Giant eyes' },
  { id: 'moon', emoji: '🌙', name: 'Moon jumps' },
  { id: 'boing', emoji: '🦘', name: 'Boing boing' },
  { id: 'toot', emoji: '💨', name: 'Toot toot' },
  { id: 'confetti', emoji: '🎉', name: 'Confetti horn' },
  { id: 'bubbles', emoji: '🫧', name: 'Bubbles' },
  { id: 'disco', emoji: '🪩', name: 'Disco' },
];
const NORMAL = [1, 1, 1];
// what is switched on right now, as flags, plus the size of the cars
export const silly = { any: false, size: [...NORMAL], goal: NORMAL, big: 1, party: false };
let extra = []; const vel = [0, 0, 0];
export function readSilly() {
  const mine = O.silly || [];
  for (const s of SILLY) silly[s.id] = mine.includes(s.id) || (s.id !== 'disco' && extra.includes(s.id));
  silly.party = silly.disco || extra.includes('disco'); // a disco for a moment doesn't change the time of day
  silly.any = mine.length > 0; silly.goal = (SILLY.find((s) => s.size && extra.includes(s.id)) || SILLY.find((s) => s.size && silly[s.id]))?.size || NORMAL;
}
// Crazy Race borrows the switches for a few seconds at a time
export function surprise(ids) { extra = ids; readSilly(); }
// cars wobble like jelly on their way to a new size
export function tickSize(dt, now = false) {
  const z = silly.size;
  for (let i = 0; i < 3; i++) {
    if (now) { z[i] = silly.goal[i]; vel[i] = 0; continue; }
    vel[i] += ((silly.goal[i] - z[i]) * 95 - vel[i] * 9) * Math.min(dt, 0.03); z[i] = Math.max(0.25, z[i] + vel[i] * Math.min(dt, 0.03));
  }
  silly.big = Math.cbrt(z[0] * z[1] * z[2]);
}
export function toggleSilly(id) {
  const s = SILLY.find((x) => x.id === id), was = O.silly || [], on = !was.includes(id);
  setOption('silly', on ? [...was.filter((x) => !(s.size && SILLY.find((y) => y.id === x)?.size)), id] : was.filter((x) => x !== id));
  return on;
}
readSilly(); tickSize(0, true);

// wheels and eyes are part of the car itself, so they show in the garage too
export function sillyLook(model) {
  const k = silly.wheels ? 1.6 : 1;
  for (const m of [model, ...(model.carriages || [])]) {
    m.eyeK = silly.eyes ? 1.65 : 1;
    if ((m._wk || 1) === k) continue;
    m._wk = k; let lift = 0;
    for (const w of m.wheels) { w.r0 ??= w.r; w.y0 ??= w.spin.parent.position.y; lift = Math.max(lift, w.r0 * (k - 1)); }
    for (const w of m.wheels) { w.r = w.r0 * k; w.spin.scale.set(k > 1 ? 1.35 : 1, k, k); w.spin.parent.position.y = w.y0 + w.r0 * (k - 1) - lift; }
    m._lift = lift; m.tilt.position.y = lift;
  }
}

// a mirror ball on a long string: every little mirror has its own shine, so it twinkles as it turns
function ballGeo() {
  const g = new THREE.SphereGeometry(1.5, 22, 14).toNonIndexed(), n = g.attributes.position.count, col = [], c = new THREE.Color();
  for (let i = 0; i < n; i += 3) { // two triangles make one mirror, apart from at the poles
    const p = g.attributes.position, a = Math.atan2(p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2), p.getX(i) + p.getX(i + 1) + p.getX(i + 2)), h = p.getY(i) + p.getY(i + 1) + p.getY(i + 2);
    const u = Math.floor((a + Math.PI) / 6.2832 * 22), v = Math.floor((h / 3 + 1.5) * 4.6), r = Math.abs(Math.sin(u * 12.9898 + v * 78.233) * 43758.5453) % 1;
    c.setHSL((r * 7) % 1, r > 0.7 ? 0.85 : 0.25, 0.25 + r * 0.45).multiplyScalar(r > 0.86 ? 3 : 1); for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
  }
  const s = new THREE.CylinderGeometry(0.05, 0.05, 60, 5).toNonIndexed(); s.translate(0, 31, 0); for (let i = 0; i < s.attributes.position.count; i++) col.push(0.35, 0.36, 0.45);
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute([...g.attributes.position.array, ...s.attributes.position.array], 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return o;
}

// spots of coloured light sweeping over the road, mirror balls above it
export class Disco {
  constructor(world) {
    this.world = world; this.track = world.track; const n = this.n = 54;
    this.spots = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: poolTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), n);
    this.spots.frustumCulled = false; this.spots.renderOrder = 2; this.cols = Array.from({ length: n }, (_, i) => new THREE.Color().setHSL((i * 0.618) % 1, 0.95, 0.55));
    const at = []; for (let s = 45; s < this.track.length - 20; s += 78) if (!this.track.inTunnel(s, 14)) at.push(this.track.pointAt(s, 0, {}));
    this.at = at; const g = ballGeo();
    this.balls = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), at.length);
    this.balls.frustumCulled = false; world.group.add(this.spots, this.balls);
    const L = world.lights; this.was = { h: L.hemi.color.clone(), s: L.sun.color.clone() }; this.c = new THREE.Color(); this.o = new THREE.Object3D(); this.p = {};
  }
  update(t, s0, bpm = 120, bright = 1) {
    const { o, p, track, c } = this, calm = O.calm, beat = (t * bpm) / 60, pulse = calm ? 1 : 1.25 - 0.55 * (beat % 1), step = calm ? t * 0.05 : Math.floor(beat / 2) * 0.17;
    for (let i = 0; i < this.n; i++) {
      const dir = i % 2 ? 1 : -1, u = ((((i * 7.31 + t * dir * (4 + (i % 5) * 2)) % 120) + 120) % 120) - 18, s = track.wrapS(s0 + u), k = 2.6 + (i % 4) * 0.9;
      track.pointAt(s, Math.sin(t * (0.7 + (i % 3) * 0.35) + i * 2.1) * 7, p);
      o.position.set(p.x, p.y + track.rampHeight(s) + 0.12, p.z); o.rotation.set(0, p.ang, 0); o.scale.set(k, 1, k); o.updateMatrix(); this.spots.setMatrixAt(i, o.matrix);
      this.spots.setColorAt(i, c.copy(this.cols[i]).multiplyScalar(bright * (this.world.night ? 1.9 : 1.3) * (i % 3 === Math.floor(beat) % 3 ? pulse * 1.3 : pulse * 0.8)));
    }
    this.at.forEach((q, i) => { o.position.set(q.x, q.y + 12.5 + Math.sin(t + i) * 0.4, q.z); o.rotation.set(0, t * 0.9 + i, 0); o.scale.setScalar(1); o.updateMatrix(); this.balls.setMatrixAt(i, o.matrix); });
    this.spots.instanceMatrix.needsUpdate = this.balls.instanceMatrix.needsUpdate = this.spots.instanceColor.needsUpdate = true;
    const L = this.world.lights; L.hemi.color.lerp(c.setHSL((step + 0.6) % 1, 0.75, 0.7), 0.12); L.sun.color.lerp(c.setHSL((step + 0.1) % 1, 0.7, 0.72), 0.12);
  }
  dispose() {
    const L = this.world.lights; L.hemi.color.copy(this.was.h); L.sun.color.copy(this.was.s);
    for (const m of [this.spots, this.balls]) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); m.dispose(); }
  }
}

// the panel of big switches
export function buildSilly(box, onPick) {
  for (const s of SILLY) {
    const b = document.createElement('button'); b.dataset.id = s.id; b.innerHTML = `<i>${s.emoji}</i><span>${s.name}</span>`;
    b.addEventListener('click', () => { onPick(s, toggleSilly(s.id)); syncSilly(box); });
    box.appendChild(b);
  }
  syncSilly(box);
}
export function syncSilly(box) { for (const b of box.children) { const on = (O.silly || []).includes(b.dataset.id); b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); } }
