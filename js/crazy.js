// Crazy Race: a big reel spins and something daft happens to everybody. Also the toys that
// fall, roll and fly about: rubber ducks, giant donuts, custard pies, star showers, whirlwinds.
import * as THREE from 'three';
import { mergeParts, part, sphere, starGeo } from './geo.js';
import { decal } from './textures.js';
import { clamp, lerp, smoothstep, rnd, pickRandom as pickOne } from './util.js';

const TAU = Math.PI * 2;
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const vc = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, ...o });

// ---------------------------------------------------------------- shapes
function duckGeo() {
  const Y = '#ffd21f';
  return mergeParts([part(sphere(16), Y, [0, 0.36, 0], [0, 0, 0], [0.5, 0.36, 0.62]), part(new THREE.ConeGeometry(0.24, 0.42, 10), Y, [0, 0.56, -0.58], [-0.9, 0, 0]), part(sphere(16), Y, [0, 0.92, 0.26], [0, 0, 0], 0.36),
    part(sphere(10), '#ff8a1c', [0, 0.86, 0.62], [0, 0, 0], [0.2, 0.08, 0.17]), ...[-1, 1].flatMap((s) => [part(sphere(10), '#f7c010', [s * 0.45, 0.42, -0.05], [0, 0, s * 0.25], [0.14, 0.2, 0.34]), part(sphere(8), '#ffffff', [s * 0.15, 1.02, 0.53], [0, 0, 0], [0.095, 0.11, 0.06]), part(sphere(8), '#15151d', [s * 0.145, 1.02, 0.585], [0, 0, 0], [0.05, 0.065, 0.03])])]);
}
// stands up like a wheel, hole along x, centre at the origin, radius 1
function donutGeo() {
  const ps = [part(new THREE.TorusGeometry(0.66, 0.34, 14, 34).rotateY(Math.PI / 2), '#e0a04c')], ice = new THREE.TorusGeometry(0.66, 0.355, 14, 48), p = ice.attributes.position;
  for (const s of [-1, 1]) { // pink icing on both faces with a wavy edge
    const g = ice.clone(), q = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), a = Math.atan2(y, x), r = Math.hypot(x, y), z = p.getZ(i) * s, edge = 0.09 + Math.sin(a * 9) * 0.05; if (z < edge) { const k = 0.9; q.setXYZ(i, (x / r) * lerp(0.66, r, k), (y / r) * lerp(0.66, r, k), Math.min(z, edge) * k * s); } else q.setZ(i, z * s); }
    g.computeVertexNormals(); ps.push(part(g.rotateY(Math.PI / 2), '#ff6fb5'));
    for (let k = 0; k < 26; k++) { const a = k * 2.4, r = 0.66 + Math.sin(k * 5.1) * 0.17, h = Math.sqrt(Math.max(0, 0.355 ** 2 - (r - 0.66) ** 2)); ps.push(part(new THREE.BoxGeometry(0.05, 0.13, 0.045), ['#ffffff', '#ffe14d', '#35b6ff', '#59e06a', '#a066ff'][k % 5], [s * h, Math.sin(a) * r, Math.cos(a) * r], [k * 1.7, 0, 0])); }
  }
  return mergeParts(ps);
}
function pieGeo() {
  const ps = [part(new THREE.CylinderGeometry(0.62, 0.46, 0.26, 24), '#c9d2de', [0, 0.13, 0]), part(new THREE.CylinderGeometry(0.66, 0.66, 0.09, 24), '#e0a050', [0, 0.29, 0]), part(sphere(16), '#ffd95a', [0, 0.32, 0], [0, 0, 0], [0.56, 0.2, 0.56])];
  for (let k = 0; k < 6; k++) ps.push(part(sphere(10), '#ffffff', [Math.cos((k / 6) * TAU) * 0.36, 0.46, Math.sin((k / 6) * TAU) * 0.36], [0, 0, 0], [0.18, 0.15, 0.18]));
  ps.push(part(sphere(12), '#ffffff', [0, 0.52, 0], [0, 0, 0], [0.26, 0.24, 0.26]), part(sphere(12), '#ff2d46', [0, 0.82, 0], [0, 0, 0], 0.13)); return mergeParts(ps);
}
// a dollop of custard that sits on a car's roof and dribbles over the sides
function splatGeo() {
  const ps = [part(sphere(20), '#ffd95a', [0, 0, 0], [0, 0, 0], [1.05, 0.3, 1.15])];
  for (let k = 0; k < 9; k++) { const a = (k / 9) * TAU + 0.3, d = 0.86 + (k % 3) * 0.14; ps.push(part(sphere(12), k % 3 ? '#ffd95a' : '#ffe58a', [Math.cos(a) * d, -0.12 - (k % 3) * 0.12, Math.sin(a) * d], [0, 0, 0], [0.3, 0.3 + (k % 3) * 0.14, 0.3])); }
  ps.push(part(sphere(14), '#ffffff', [0, 0.22, 0], [0, 0, 0], [0.55, 0.3, 0.55]), part(sphere(12), '#ffffff', [0.1, 0.45, 0], [0, 0, 0], [0.28, 0.24, 0.28]), part(sphere(12), '#ff2d46', [0.1, 0.72, 0], [0, 0, 0], 0.16)); return mergeParts(ps);
}

const KINDS = {
  duck: { geo: duckGeo, max: 90, r: 2.2, mat: () => vc({ roughness: 0.22 }) },
  star: { geo: starGeo, max: 90, r: 2.4, mat: () => new THREE.MeshStandardMaterial({ color: '#ffd21f', emissive: '#ffb300', emissiveIntensity: 1.1, metalness: 0.35, roughness: 0.25 }) },
  donut: { geo: donutGeo, max: 18, r: 2.9, mat: () => vc() },
  pie: { geo: pieGeo, max: 24, r: 0, mat: () => vc() },
  splat: { geo: splatGeo, max: 12, r: 0, mat: () => vc({ roughness: 0.18 }) },
};

// ---------------------------------------------------------------- toys
// h: { hit(racer, item), land(item), splat(racer, by) }
export class Toys {
  constructor(world, h) {
    this.track = world.track; this.group = new THREE.Group(); world.group.add(this.group); this.h = h; this.items = []; this.mesh = {}; this.o = new THREE.Object3D(); this.p = {}; this.whirls = [];
  }
  kind(k) { // built the first time one is needed
    if (this.mesh[k]) return this.mesh[k];
    const K = KINDS[k], m = new THREE.InstancedMesh(K.geo(), K.mat(), K.max); m.castShadow = k !== 'splat'; m.frustumCulled = false; m.count = 0; this.group.add(m); return (this.mesh[k] = m);
  }
  clear() { this.items.length = 0; for (const m of Object.values(this.mesh)) { m.count = 0; m.visible = false; } this.whirls.forEach((w) => { w.visible = false; }); } // forEach skips a player who never had one
  floor(s, lat) { const q = this.track.pointAt(s, lat, this.p); q.y += this.track.rampHeight(this.track.wrapS(s)); return q; }
  add(it) { this.kind(it.kind); this.items.push(Object.assign({ t: 0, life: 12, size: 1, rot: rnd(0, TAU), roll: 0, pitch: 0, vy: 0, vx: 0, vz: 0 }, it)); return it; }

  // drop something out of the sky near s
  drop(kind, s, lat) {
    s = this.track.wrapS(s); if (this.track.inTunnel(s, 5) || this.items.length > 150) return;
    const q = this.floor(s, lat); this.add({ kind, mode: 'fall', s, lat, x: q.x, z: q.z, gy: q.y, y: q.y + rnd(20, 32), vy: -4, size: kind === 'duck' ? rnd(0.9, 1.7) : 0.9, life: 11, n: 0 });
  }
  roll(s, lat) { s = this.track.wrapS(s); this.add({ kind: 'donut', mode: 'roll', s, lat, x: 0, y: -50, z: 0, size: 0.01, big: rnd(1.7, 2.3), life: 11, ph: rnd(0, 6) }); }
  throwPie(from, to, by) { this.add({ kind: 'pie', mode: 'fly', from: { x: from.x, y: from.y + 2, z: from.z }, to, by, x: from.x, y: from.y + 2, z: from.z, dur: clamp(Math.hypot(to.x - from.x, to.z - from.z) / 42, 0.35, 1.3), life: 3 }); }
  splat(r) { const old = this.items.find((i) => i.kind === 'splat' && i.on === r); if (old) { old.t = 0.2; old.life = 5; return; } this.add({ kind: 'splat', mode: 'on', on: r, life: 5, s: 0 }); }
  // five rubber ducks in a V, wide enough to sweep the whole road
  squad(r, dur) { for (let i = 0; i < 6; i++) { const k = Math.floor(i / 2) + 1, e = i % 2 ? 1 : -1; this.add({ kind: 'duck', mode: 'squad', on: r, off: e * k * 2.3, back: k * 1.7 - 1.2, x: r.x, y: r.y, z: r.z, life: dur, size: 1.15, ph: i * 0.9, s: r.s }); } }

  // a stripy whirlwind around a racer; k is how grown it is
  whirl(slot, r, k, t) {
    let w = this.whirls[slot];
    if (!w) {
      const tex = decal(256, 256, (c) => { c.fillStyle = 'rgba(205,238,255,0.42)'; c.fillRect(0, 0, 256, 256); c.lineCap = 'round'; for (let i = 0; i < 12; i++) { const y = (i * 43) % 256; c.strokeStyle = ['rgba(255,255,255,0.95)', 'rgba(150,235,255,0.9)', 'rgba(255,190,240,0.85)'][i % 3]; c.lineWidth = 8 + (i % 4) * 6; for (const d of [-256, 0, 256]) { c.beginPath(); c.moveTo(-30 + (i % 3) * 40, y + d); c.lineTo(190 + (i % 3) * 30, y + d - 60); c.stroke(); } } });
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping; w = this.whirls[slot] = new THREE.Group();
      for (const [a, dir] of [[1, 1], [0.78, 1.5]]) { const g = new THREE.LatheGeometry([[1.5, 0], [2.0, 1.2], [2.5, 2.8], [3.4, 4.6], [4.7, 6.4], [6.0, 7.6]].map(([x, y]) => new THREE.Vector2(x * a, y)), 36), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false })); m.userData.dir = dir; m.renderOrder = 3; w.add(m); }
      this.group.add(w);
    }
    w.visible = k > 0.01; if (!w.visible) return;
    w.position.set(r.x, r.y, r.z); w.scale.set(k, k, k); w.children.forEach((m) => { m.rotation.y = -t * 9 * m.userData.dir; m.position.x = Math.sin(t * 7) * 0.12; });
  }

  update(dt, t, racers) {
    const T = this.track, { o } = this, counts = {}, keep = [];
    for (const it of this.items) {
      it.t += dt; it.life -= dt; let show = true, sx = 1, sy = 1;
      if (it.mode === 'fall') {
        it.vy -= 26 * dt; it.y += it.vy * dt;
        if (it.y < it.gy + (it.kind === 'star' ? 1.2 : 0)) { it.y = it.gy + (it.kind === 'star' ? 1.2 : 0); if (it.n++ === 0) this.h.land?.(it); it.sq = 1; it.vy = Math.abs(it.vy) > 3 && it.n < 5 ? Math.abs(it.vy) * 0.48 : 0; }
        it.sq = Math.max(0, (it.sq || 0) - dt * 4); const q = Math.sin(it.sq * Math.PI) * 0.35; sy = 1 - q; sx = 1 + q * 0.6;
        if (it.kind === 'star') it.rot += dt * 3; else { it.rot += dt * (it.vy ? 3 : 0.3); it.roll = Math.sin(t * 4 + it.s) * 0.12; }
      } else if (it.mode === 'roll') { // donuts come rolling to meet you
        it.s = T.wrapS(it.s - 8.5 * dt); const l = it.lat + Math.sin(it.t * 0.9 + it.ph) * 1.6, q = this.floor(it.s, l); it.size = Math.min(it.big, it.size + dt * 4) * Math.min(1, it.life * 2);
        it.y = q.y + it.size + Math.abs(Math.sin(it.t * 3 + it.ph)) * 0.7; it.x = q.x; it.z = q.z; it.rot = q.ang + Math.PI; it.pitch += dt * 8.5 / it.big; it.roll = Math.sin(it.t * 2.2 + it.ph) * 0.14;
      } else if (it.mode === 'fly') {
        const e = Math.min(1, it.t / it.dur), a = it.from, b = it.to; it.x = lerp(a.x, b.x, e); it.z = lerp(a.z, b.z, e); it.y = lerp(a.y, b.y + 1.6, e) + Math.sin(e * Math.PI) * 4; it.rot += dt * 9; it.pitch = Math.sin(e * 5) * 0.5; it.size = 1.5;
        if (e >= 1) { it.life = 0; if (b.model) this.h.splat(b, it.by, it); else this.h.plop?.(it); } // used up first, whatever it hits
      } else if (it.mode === 'on') {
        const r = it.on, k = smoothstep(0, 0.15, it.t) * smoothstep(0, 0.6, it.life), top = (r.model.height || 2) * 0.93;
        o.matrix.makeScale(k * 1.1, k * (1 + Math.sin(it.t * 22) * 0.3 * Math.max(0, 1 - it.t * 1.6)), k * 1.1); o.matrix.setPosition(0, top, r.def.len * 0.02); o.matrix.premultiply(r.model.tilt.matrixWorld);
        if (it.life > 0 && racers.includes(r) && r.model.root.visible) { const m = this.kind('splat'), n = (counts.splat = (counts.splat || 0) + 1); if (n <= KINDS.splat.max) m.setMatrixAt(n - 1, o.matrix); keep.push(it); }
        continue;
      } else if (it.mode === 'squad') {
        const r = it.on; if (!racers.includes(r) || r.finished) it.life = Math.min(it.life, 0.3);
        it.s = T.wrapS(r.s - it.back); const q = this.floor(it.s, clamp(r.lat + it.off * smoothstep(0, 0.8, it.t), -6.6, 6.6)), up = Math.max(0, r.y - r.groundY); it.x = q.x; it.z = q.z; it.y = q.y + up + Math.abs(Math.sin(t * 9 + it.ph)) * 0.7; it.rot = q.ang; it.roll = Math.sin(t * 9 + it.ph) * 0.22; show = !r.ride; sx = sy = Math.min(1, it.t * 3) * Math.min(1, it.life * 3);
        if (show) this.h.sweep(r, it);
      } else if (it.mode === 'gone') { it.vy -= 24 * dt; it.x += it.vx * dt; it.y += it.vy * dt; it.z += it.vz * dt; it.roll += dt * 9; it.pitch += dt * 7; sx = sy = Math.min(1, it.life * 2); }
      // has a car driven into it?
      if (it.mode === 'fall' || it.mode === 'roll') for (const r of racers) {
        if (r.ride || Math.abs(T.sDelta(r.s, it.s)) > 9) continue; const R = KINDS[it.kind].r * (0.7 + it.size * 0.3) + r.radius * 0.35;
        if ((r.x - it.x) ** 2 + (r.z - it.z) ** 2 < R * R && Math.abs(r.y + 1 - it.y) < R + 0.8) {
          this.h.hit(r, it);
          if (it.kind === 'duck') { it.mode = 'gone'; it.life = 1.3; const a = r.heading + rnd(-0.9, 0.9); it.vx = Math.sin(a) * (r.speed + 9); it.vz = Math.cos(a) * (r.speed + 9); it.vy = rnd(10, 16); } else it.life = 0;
          break;
        }
      }
      if (it.life <= 0) continue; keep.push(it); if (!show) continue;
      const m = this.kind(it.kind), n = (counts[it.kind] = (counts[it.kind] || 0) + 1); if (n > KINDS[it.kind].max) continue;
      const k = it.size * (it.mode === 'fall' ? Math.min(1, it.life * 2) : 1); o.position.set(it.x, it.y, it.z); o.rotation.set(it.pitch, it.rot, it.roll, 'YXZ'); o.scale.set(k * sx, k * sy, k * sx); o.updateMatrix(); m.setMatrixAt(n - 1, o.matrix);
    }
    this.items = keep;
    for (const [k, m] of Object.entries(this.mesh)) { m.count = Math.min(counts[k] || 0, KINDS[k].max); m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; }
  }
}

// ---------------------------------------------------------------- the surprises
// g is the game: see `crazyGame` in main.js
export const EVENTS = [
  { id: 'huge', emoji: '🐘', name: 'EVERYBODY HUGE!', say: 'Everybody huge!', silly: ['huge'], start: (g) => g.sound.giant() },
  { id: 'tiny', emoji: '🐜', name: 'TEENY TINY!', say: 'Teeny tiny cars!', silly: ['tiny', 'eyes'], start: (g) => g.sound.squeaky() },
  { id: 'flat', emoji: '🥞', name: 'PANCAKES!', say: 'Flat as a pancake!', silly: ['flat'], start: (g) => g.sound.kick() },
  { id: 'tall', emoji: '🦒', name: 'STRETCHY!', say: 'Stretchy cars!', silly: ['tall'], start: (g) => g.sound.whee() },
  { id: 'wheels', emoji: '🛞', name: 'MONSTER WHEELS!', say: 'Monster wheels!', silly: ['wheels', 'eyes'], start: (g) => g.sound.giant() },
  { id: 'moon', emoji: '🌙', name: 'MOON JUMPS!', say: 'Moon jumps!', silly: ['moon', 'boing'], start: (g) => g.sound.float() },
  { id: 'disco', emoji: '🪩', name: 'DISCO TIME!', say: 'Disco time! Dance!', silly: ['disco'], dur: 11, start: (g) => g.sound.fanfare(), tick: (g, dt) => { for (const r of g.racers()) if (!r.ride && Math.random() < dt * 1.3) { r.model.kick(2.5); r.honk = 1; } } },
  { id: 'swap', emoji: '🔀', name: 'SWAP!', say: 'All change! Everybody swap!', dur: 3, start: (g) => g.swap() },
  { id: 'ducks', emoji: '🦆', name: 'RAINING DUCKS!', say: 'It is raining ducks!', dur: 10, start: (g) => g.sound.horn('quack'), tick: (g, dt, e) => g.rain('duck', dt, e < 7 ? 9 : 0) },
  { id: 'stars', emoji: '🌠', name: 'STAR SHOWER!', say: 'Star shower! Catch them!', dur: 10, start: (g) => g.sound.powerUp(), tick: (g, dt, e) => g.rain('star', dt, e < 7.5 ? 8 : 0) },
  { id: 'donuts', emoji: '🍩', name: 'GIANT DONUTS!', say: 'Giant donuts! Yum yum!', dur: 10, start: (g) => g.sound.thump(), tick: (g, dt, e) => g.donuts(dt, e < 7 ? 1.5 : 0) },
  { id: 'pies', emoji: '🥧', name: 'PIE FIGHT!', say: 'Pie fight!', dur: 8, start: (g) => { for (const p of g.players()) g.power(p, 'pie'); }, tick: (g, dt, e) => { if (e > 1 && Math.random() < dt * 0.9) g.rivalPie(); } },
  { id: 'fly', emoji: '🎈', name: 'EVERYBODY FLY!', say: 'Up, up and away, everybody!', dur: 7, start: (g) => g.everybodyFly(6.2) },
  { id: 'turbo', emoji: '🌈', name: 'TURBO FOR ALL!', say: 'Turbo for everybody!', dur: 5, start: (g) => { for (const p of g.players()) g.power(p, 'turbo'); for (const r of g.racers()) r.boostT = Math.max(r.boostT, 3.6); } },
  { id: 'dizzy', emoji: '🌀', name: 'DIZZY!', say: 'Round and round! So dizzy!', dur: 7, start: (g) => g.sound.whee(), tick: (g) => { for (const r of g.racers()) if (r.spinV < 5 && !r.ride) r.spinV = 13; } },
  { id: 'roof', emoji: '🙃', name: 'UPSIDE DOWN!', say: 'Upside down! Silly!', wacky: 'roof', start: (g) => g.sound.horn('cuckoo', 0.8) },
  { id: 'back', emoji: '🔄', name: 'BACK TO FRONT!', say: 'Back to front!', wacky: 'back', start: (g) => g.sound.horn('boing', 0.8) },
];

const SPIN = 1.7, GAP = 3.6;
export class CrazyShow {
  constructor(g, el) { this.g = g; this.el = el; this.strip = el.querySelector('.strip'); this.bag = []; this.last = null; this.phase = 'wait'; this.t = 2.6; el.className = ''; el.hidden = true; this.count = 0; }
  next() { if (!this.bag.length) { this.bag = shuffle([...EVENTS]); if (this.bag[0] === this.last) this.bag.push(this.bag.shift()); } return this.bag.shift(); }
  update(dt) {
    const { g, el } = this; this.t -= dt;
    if (this.phase === 'wait' && this.t <= 0) { // spin the reel
      const ev = (this.ev = this.pick || this.next()), shown = [...Array.from({ length: 13 }, () => pickOne(EVENTS).emoji), ev.emoji]; this.pick = null;
      this.strip.innerHTML = shown.map((e) => `<b><i>${e}</i></b>`).join(''); this.strip.style.transition = 'none'; this.strip.style.transform = 'translateY(0)'; el.hidden = false; el.className = 'spin'; void el.offsetWidth;
      this.strip.style.transition = `transform ${SPIN}s cubic-bezier(.2,.55,.25,1.02)`; this.strip.style.transform = `translateY(${-100 * (shown.length - 1) / shown.length}%)`; this.phase = 'spin'; this.t = SPIN; this.tick = 0;
    } else if (this.phase === 'spin') {
      if ((this.tick -= dt) <= 0) { const k = 1 - this.t / SPIN; this.tick = 0.06 + k * k * 0.22; g.sound.pop(); }
      if (this.t <= 0) { const ev = this.ev; this.last = ev; this.count++; this.phase = 'on'; this.dur = this.t = ev.dur || 9; el.className = 'on'; this.strip.style.transition = 'none'; g.begin(ev); ev.start?.(g); }
    } else if (this.phase === 'on') {
      this.ev.tick?.(g, dt, this.dur - this.t); el.style.setProperty('--p', `${clamp((this.t / this.dur) * 100, 0, 100).toFixed(1)}%`);
      if (this.t <= 0) { this.stop(); this.phase = 'wait'; this.t = GAP; }
    }
  }
  stop() { if (this.phase === 'on') this.g.end(this.ev); this.el.className = ''; this.el.hidden = true; this.phase = 'wait'; this.t = GAP; }
}
