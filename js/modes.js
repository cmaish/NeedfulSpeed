// Ways to play: racing, star hunting, balloon popping and chasing your own ghost.
import * as THREE from 'three';
import { storage, clamp, lerp } from './util.js';

export const MODES = {
  race: { id: 'race', emoji: '🏁', name: 'Race', say: 'Race!' },
  crazy: { id: 'crazy', emoji: '🎰', name: 'Crazy Race', say: 'Crazy race! Anything can happen!' },
  stars: { id: 'stars', emoji: '⭐', name: 'Star Hunt', time: 75, rivals: 2, unit: '⭐', word: 'STARS', goals: [80, 150, 220], say: 'Star hunt! Grab all the stars!' },
  pop: { id: 'pop', emoji: '🎈', name: 'Balloon Party', time: 75, rivals: 2, unit: '🎈', word: 'POPS', goals: [60, 110, 160], say: 'Balloon party! Pop pop pop!' },
  ghost: { id: 'ghost', emoji: '👻', name: 'Beat the Ghost', laps: 2, rivals: 0, solo: true, say: 'Can you beat the ghost?' },
};
export const MEDALS = ['🥉', '🥈', '🥇'];
export const fmtTime = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

// best scores, one per mode and track
export const best = {
  get: (k) => storage.get('best', {})[k] || 0,
  // returns true when it is a new record
  score(k, v) { const all = storage.get('best', {}); if (v <= (all[k] || 0)) return false; all[k] = v; storage.set('best', all); return true; },
};

// the fastest drive on each track, replayed as a see-through car
const session = new Map();
export const runs = {
  get: (k) => session.get(k) || (storage.get('runs', []).find((r) => r.k === k) ?? null),
  save(k, time, car, d, keep = true) {
    const run = { k, time: Math.round(time * 100) / 100, car, d }; session.set(k, run);
    if (keep) storage.set('runs', [run, ...storage.get('runs', []).filter((r) => r.k !== k)].slice(0, 16));
  },
};
export const STEP = 0.1; // seconds between recorded points
export const record = (r, list) => list.push(Math.round(r.x * 10), Math.round(r.y * 10), Math.round(r.z * 10), Math.round((r.heading + (r.spin || 0)) * 100));

export class Ghost {
  constructor(scene, model, run) {
    this.scene = scene; this.model = model; this.run = run; this.root = model.root;
    const m = new THREE.MeshStandardMaterial({ color: '#dff6ff', emissive: '#6fd0ff', emissiveIntensity: 0.55, roughness: 0.35, transparent: true, opacity: 0.34, depthWrite: false });
    this.mat = m; this.own = [];
    this.root.traverse((o) => { if (o.isMesh) { this.own.push(o.geometry); o.material = m; o.castShadow = o.receiveShadow = false; } if (o.isSprite || o.isLight) o.visible = false; });
    this.x = this.y = this.z = this.h = 0;
    scene.add(this.root);
  }
  get n() { return this.run.d.length / 4; }
  update(dt, T, t) {
    const d = this.run.d, k = clamp(t / STEP, 0, this.n - 1.001), i = Math.floor(k), f = k - i, a = i * 4, b = Math.min(this.n - 1, i + 1) * 4;
    const at = (j, s) => lerp(d[a + j], d[b + j], f) / s;
    const x = at(0, 10), z = at(2, 10), sp = Math.hypot(x - this.x, z - this.z) / Math.max(dt, 1e-3);
    this.x = x; this.y = at(1, 10); this.z = z;
    let dh = d[b + 3] - d[a + 3]; const turn = Math.round(Math.PI * 200); dh -= Math.round(dh / turn) * turn;
    this.h = (d[a + 3] + dh * f) / 100;
    this.root.position.set(this.x, this.y + 0.05 + Math.sin(T * 3) * 0.08, this.z); this.root.rotation.set(0, this.h, 0);
    this.model.update(dt, T, { speed: Math.min(sp, 60), steer: 0, boost: false, honk: 0 });
    this.mat.opacity = 0.3 + Math.sin(T * 4) * 0.06;
  }
  dispose() { this.scene.remove(this.root); this.mat.dispose(); }
}

// a friendly first ghost for tracks nobody has finished yet
export function paceRun(track, laps, s0, speed) {
  const d = [], L = track.length, dist = (L - s0) + laps * L, p = {};
  let s = 0, v = 0, t = 0;
  while (s < dist && t < 400) {
    const q = track.pointAt(s0 + s, Math.sin(s * 0.02) * 2.4, p);
    d.push(Math.round(q.x * 10), Math.round((q.y + track.rampHeight(track.wrapS(s0 + s))) * 10), Math.round(q.z * 10), Math.round(q.ang * 100));
    v = Math.min(speed, v + 1.6); s += v * STEP; t += STEP;
  }
  return { time: t, car: null, d };
}
