// Cups: three races in a row for points, with a shiny trophy at the end.
import * as THREE from 'three';
import { storage } from './util.js';
import { mergeParts, part, roundedBox } from './geo.js';
import { decal } from './textures.js';

// each round is a world, a track and, if the cup wants one, its own sky
export const CUPS = [
  { id: 'sunshine', name: 'Sunshine Cup', emoji: '🌻', card: 'linear-gradient(160deg, #ffe14d, #ff9a3c)', rounds: [['meadow', 'home', 'day'], ['beach', 'home', 'day'], ['toys', 'home', 'day']] },
  { id: 'adventure', name: 'Adventure Cup', emoji: '🧭', card: 'linear-gradient(160deg, #7ed957, #1f8f6a)', rounds: [['dino', 'home', 'day'], ['canyon', 'home', 'sunset'], ['snow', 'home', 'day']] },
  { id: 'sweet', name: 'Sweet Dreams Cup', emoji: '🍭', card: 'linear-gradient(160deg, #ffb0dc, #a880ff)', rounds: [['candy', 'home', 'day'], ['sea', 'home', 'day'], ['clouds', 'home', 'day']] },
  { id: 'moon', name: 'Moonlight Cup', emoji: '🌙', card: 'linear-gradient(160deg, #3a4fb8, #1b1550)', rounds: [['city', 'home', 'night'], ['spooky', 'home', 'day'], ['space', 'home', 'day']] },
  { id: 'shapes', name: 'Silly Shapes Cup', emoji: '🐱', card: 'linear-gradient(160deg, #ff8fa8, #ffd23f)', rounds: [['meadow', 'heart', 'day'], ['candy', 'cat', 'day'], ['beach', 'whale', 'sunset']] },
  { id: 'mystery', name: 'Mystery Cup', emoji: '🎁', card: 'linear-gradient(160deg, #a066ff, #3fb8ff)', rounds: null },
];
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

// the best trophy won in each cup: 1 is gold
export const trophies = {
  get: (id) => storage.get('cups', {})[id] || 0,
  win(id, place) { const all = storage.get('cups', {}), old = all[id] || 9; if (place > 3 || place >= old) return false; all[id] = place; storage.set('cups', all); return true; },
  count: () => Object.values(storage.get('cups', {})).filter((p) => p === 1).length,
};
export const TROPHY = ['', '🏆', '🥈', '🥉'];

export class CupRun {
  constructor(def, worlds, courses) {
    this.def = def; this.i = 0; this.done = false; this.field = null; this.pts = new Map();
    const pick = (a) => a.splice(Math.floor(Math.random() * a.length), 1)[0], w = [...worlds], c = courses.filter((x) => x !== 'mine' && x !== 'surprise');
    this.rounds = (def.rounds || [0, 1, 2].map(() => [pick(w), pick(c), Math.random() < 0.3 ? 'sunset' : 'day'])).map(([world, course, time]) => ({ world, course, time }));
  }
  get round() { return this.rounds[Math.min(this.i, this.rounds.length - 1)]; }
  // racers in the order they came home
  score(order) {
    order.forEach((r, k) => { const e = this.pts.get(r.def.id) || { id: r.def.id, emoji: r.def.emoji, me: r.isPlayer, pn: r.pn, n: 0 }; e.got = POINTS[k] || 1; e.n += e.got; e.last = k; e.r = r; this.pts.set(r.def.id, e); });
    if (this.i === this.rounds.length - 1) this.done = true;
  }
  // children win the ties
  get table() { return [...this.pts.values()].sort((a, b) => b.n - a.n || b.me - a.me || a.last - b.last); }
  next() { this.i++; }
}

// a proper big trophy with handles and a star
const METAL = { 1: ['#ffc93a', '#ff9f1a'], 2: ['#dfe8f2', '#8fa8c8'], 3: ['#e8935a', '#a8522f'] };
export function buildTrophy(place) {
  const [c, dark] = METAL[place] || METAL[3], g = new THREE.Group();
  const prof = [[0.02, 0.62], [0.32, 0.62], [0.2, 0.78], [0.15, 1.05], [0.22, 1.22], [0.62, 1.42], [0.92, 1.8], [1.02, 2.3], [1.08, 2.75], [1.16, 2.86], [1.04, 2.88], [0.94, 2.3], [0.8, 1.85], [0.4, 1.5], [0.02, 1.44]].map(([x, y]) => new THREE.Vector2(x, y));
  const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.19 : 0.42; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.62, roughness: 0.2, envMapIntensity: 1.7, emissive: c, emissiveIntensity: 0.22, side: THREE.DoubleSide });
  const cup = new THREE.Mesh(mergeParts([
    part(new THREE.LatheGeometry(prof, 48), c),
    ...[-1, 1].map((s) => part(new THREE.TorusGeometry(0.52, 0.1, 12, 30, Math.PI * 1.15), c, [s * 1.0, 2.15, 0], [0, 0, s > 0 ? -Math.PI * 0.62 : Math.PI * 0.47])),
    ...[-1, 1].map((s) => part(new THREE.ExtrudeGeometry(star, { depth: 0.1, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }), dark, [0, 2.15, s > 0 ? 0.94 : -0.94], [0, s > 0 ? 0 : Math.PI, 0])),
  ]), metal);
  const base = new THREE.Mesh(mergeParts([part(new THREE.CylinderGeometry(0.62, 0.72, 0.34, 40), '#7a3f9a', [0, 0.47, 0]), part(new THREE.CylinderGeometry(0.82, 0.92, 0.32, 40), '#4a2470', [0, 0.16, 0])]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 }));
  cup.castShadow = base.castShadow = true; g.add(cup, base); return g;
}

// the shelves in the garage: a trophy for every cup won, and a shadow of the ones still to win
export function buildShelf() {
  const g = new THREE.Group(), shade = new THREE.MeshStandardMaterial({ color: '#2c5f7c', roughness: 0.9 }), slots = [];
  const wood = new THREE.Mesh(mergeParts([0, 1.62].flatMap((y) => [part(roundedBox(3.05, 0.16, 0.9, 0.05), '#b8793f', [0, y, 0]), part(roundedBox(3.05, 0.42, 0.08, 0.03), '#fff0d2', [0, y - 0.14, 0.44])])), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
  wood.castShadow = wood.receiveShadow = true; g.add(wood);
  const tags = decal(768, 256, (c) => { c.font = '104px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; CUPS.forEach((q, k) => c.fillText(q.emoji, 128 + (k % 3) * 256, k < 3 ? 64 : 192)); });
  for (const r of [0, 1]) { const geo = new THREE.PlaneGeometry(3.05, 0.5), uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 0.5 + (r ? 0 : 0.5)); const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tags, transparent: true })); m.position.set(0, (r ? 0 : 1.62) - 0.14, 0.49); g.add(m); }
  const sync = () => CUPS.forEach((q, k) => {
    const place = trophies.get(q.id), was = slots[k]; if (was && was.place === place) return;
    if (was) { g.remove(was.o); was.o.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material !== shade) o.material.dispose(); } }); }
    const o = buildTrophy(place || 1); o.scale.setScalar(0.37); o.position.set(((k % 3) - 1) * 1.017, (k < 3 ? 1.62 : 0) + 0.08, 0);
    o.traverse((m) => { if (m.isMesh) { m.castShadow = false; if (!place) { m.material.dispose(); m.material = shade; } } });
    slots[k] = { place, o }; g.add(o);
  });
  sync();
  g.userData = { sync, anim: (t) => slots.forEach((s, k) => { s.o.rotation.y = s.place ? Math.sin(t * 0.8 + k) * 0.5 : 0; }) };
  return g;
}
