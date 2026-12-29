// Things on the track to collect, pop, kick and knock over.
import * as THREE from 'three';
import * as TX from './textures.js';
import { roundedBox, starGeo, mergeParts, part } from './geo.js';
import { HALF_W } from './world.js';
import { loopPoint, LOOP } from './stunts.js';
import { Rand, clamp } from './util.js';

const o3 = new THREE.Object3D();
const close = (track, near, s, d = 45) => near !== null && [].concat(near).some((n) => Math.abs(track.sDelta(n, s)) < d);
const tmpC = new THREE.Color();

// ------------------------------------------------------------------ stars
export class Stars {
  // hunt: the star hunt game, with extra stars that grow back and big ones worth five
  constructor(world, hunt = false) {
    this.hunt = hunt; this.group = world.group;
    const track = (this.track = world.track);
    const L = track.length;
    const list = [];
    const add = (s, lat, yOff = 1.4) => {
      const p = track.pointAt(s, lat, {});
      list.push({ s: track.wrapS(s), lat, bx: p.x, by: p.y + yOff, bz: p.z, x: p.x, y: p.y + yOff, z: p.z, got: false, pop: 0, ph: Math.random() * 6, v: 1 });
      return list[list.length - 1];
    };
    const nearRamp = (s) => track.ramps.some((r) => { const d = track.sDelta(r.s, s); return d > -26 && d < r.len + 30; }) || track.stunts.some((q) => { const d = track.sDelta(q.s, s); return d > -20 && d < (q.kind === 'jelly' ? 48 : 13); });
    let k = 0;
    for (let s = 24; s < L - 62; s += hunt ? 21 : 32) {
      if (nearRamp(s) || nearRamp(s + 12)) continue;
      if (hunt && k % 5 === 4) { k++; const b = add(s + 6, [-3.5, 3.5, 0][k % 3], 2); b.v = 5; b.r = 1.6; continue; }
      const pat = k++ % 4;
      const base = [-4.2, 0, 4.2][k % 3];
      if (pat === 0) for (let j = 0; j < 5; j++) add(s + j * 3, base);
      else if (pat === 1) for (let j = 0; j < 6; j++) add(s + j * 2.8, Math.sin(j * 1.1) * 4.5);
      else if (pat === 2) for (let j = 0; j < 5; j++) add(s + j * 3, -5 + j * 2.5);
      else for (const l of [-4.5, 0, 4.5]) add(s + 4, l);
    }
    for (const r of track.ramps) {
      const v = 30, vy = v * (r.h / r.len) + 4.5, g = world.theme.gravity || 32;
      const n = g < 25 ? 9 : 6, dtj = g < 25 ? 0.13 : 0.1;
      for (let j = 1; j <= n; j++) { const t = j * dtj; add(r.s + r.len + v * t, 0, r.h + vy * t - 0.5 * g * t * t + 1.1); }
    }
    for (const q of track.stunts) { // round the loops and over the jellies
      if (q.kind === 'loop') for (let j = 1; j < 9; j++) { const th = (j / 9) * Math.PI * 2, p = loopPoint(track, q, th, 0, {}), a = add(q.s + (LOOP.D * j) / 9, 0), k = 1.5 / LOOP.R; a.x = a.bx = p.x - Math.sin(p.ang) * Math.sin(th) * LOOP.R * k; a.z = a.bz = p.z - Math.cos(p.ang) * Math.sin(th) * LOOP.R * k; a.y = a.by = p.y + Math.cos(th) * LOOP.R * k; }
      if (q.kind === 'jelly') { const g = world.theme.gravity || 32, vy = g < 25 ? 17 : 20; for (let j = 1; j < 7; j++) { const t = (j / 7) * (2 * vy) / g; add(q.s + 31 * t, 0, 1.9 + vy * t - 0.5 * g * t * t); } }
    }
    for (const st of list) st.grid = st.s > L - 62; // hidden while the cars line up
    this.list = list; this.lineUp = false; this.gridK = 1;
    this.bonus = [];
    const mat = new THREE.MeshStandardMaterial({ color: '#ffd21f', emissive: '#ffb300', emissiveIntensity: 1.1, metalness: 0.35, roughness: 0.25 });
    this.mesh = new THREE.InstancedMesh(starGeo(), mat, list.length + 44);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    world.group.add(this.mesh);
  }
  reset() {
    for (const st of this.list) { st.got = false; st.pop = 0; st.x = st.bx; st.y = st.by; st.z = st.bz; }
    this.bonus.length = 0;
  }
  // a trail of stars high in the sky, for balloon flights
  addSky(s0, count, height, keep = false) {
    if (!keep || this.bonus.length > 20) this.bonus.length = 0;
    for (let j = 0; j < count; j++) {
      const s = this.track.wrapS(s0 + j * 6);
      const lat = Math.sin(j * 0.7) * 3;
      const p = this.track.pointAt(s, lat, {});
      this.bonus.push({ s, x: p.x, y: p.y + height, z: p.z, got: false, pop: 0, ph: j, sky: true, v: 1 });
    }
  }
  // near: where the players are, so that stars never pop up right in front of them
  update(dt, t, near = null) {
    let n = 0;
    this.gridK = this.lineUp ? 0 : Math.min(1, this.gridK + dt * 2);
    if (this.hunt) for (const st of this.list) if (st.got && (st.back = (st.back || 0) + dt) > 7 && !close(this.track, near, st.s, 60)) { st.got = false; st.back = 0; st.x = st.bx; st.y = st.by; st.z = st.bz; }
    const draw = (st) => {
      let sc = 0.75;
      if (st.got) { st.pop = Math.min(1, st.pop + dt * 5); sc = st.pop < 1 ? 0.75 * (1 + st.pop * 0.8) * (1 - st.pop) : 0; }
      if (st.grid) sc *= this.gridK;
      o3.position.set(st.x, st.y + Math.sin(t * 3 + st.ph) * 0.18 + (st.got ? st.pop * 1.5 : 0), st.z);
      o3.rotation.set(0, t * 2.5 + st.ph, 0);
      o3.scale.setScalar(sc * (st.sky ? 1.2 : st.v > 1 ? 2.3 + Math.sin(t * 5) * 0.12 : 1));
      o3.updateMatrix();
      this.mesh.setMatrixAt(n++, o3.matrix);
    };
    for (const st of this.list) draw(st);
    for (const st of this.bonus) draw(st);
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  // pull nearby stars towards a point (star magnet power-up)
  magnet(x, y, z, s, dt) {
    for (const st of this.list.concat(this.bonus)) {
      if (st.got) continue;
      const ds = this.track.sDelta(s, st.s);
      if (ds < -8 || ds > 30) continue;
      const k = 1 - Math.exp(-6 * dt);
      st.x += (x - st.x) * k; st.y += (y - st.y) * k; st.z += (z - st.z) * k;
      st.s = s + ds * (1 - k);
    }
  }
  collect(x, y, z, s, radius = 2.7) {
    const got = [];
    for (const st of this.list.concat(this.bonus)) {
      if (st.got) continue;
      const ds = this.track.sDelta(s, st.s);
      if (ds < -6 || ds > 6) continue;
      if ((st.x - x) ** 2 + (st.y - y) ** 2 + (st.z - z) ** 2 < (radius + (st.r || 0)) ** 2) { st.got = true; st.pop = 0; st.back = 0; got.push(st); }
    }
    return got;
  }
  dispose() { this.group.remove(this.mesh); this.mesh.dispose(); this.mesh.material.dispose(); }
}

// ------------------------------------------------------------------ prop layout along the track
export function propSlots(track) {
  const slots = [];
  for (let s = 95; s < track.length - 40; s += 36) if (!track.busy(s, 14)) slots.push(s);
  const kinds = ['gift', 'blocks', 'wash', 'balloons', 'balls'];
  return slots.map((s, i) => ({ s, kind: kinds[i % kinds.length] }));
}

// ------------------------------------------------------------------ gift boxes (power-ups)
export class Gifts {
  constructor(world, slots) {
    this.track = world.track;
    const cols = ['#ff4f7b', '#3fb8ff', '#59d65a', '#a066ff'].map((h) => new THREE.Color(h));
    this.boxes = [];
    for (const sl of slots) {
      [-5.2, -1.75, 1.75, 5.2].forEach((lat, k) => {
        const p = this.track.pointAt(sl.s, lat, {});
        this.boxes.push({ s: sl.s, x: p.x, y: p.y + 1.35, z: p.z, alive: true, t: 1, respawn: 0, ph: k * 0.8, c: cols[k] });
      });
    }
    const n = this.boxes.length;
    this.box = new THREE.InstancedMesh(roundedBox(1.7, 1.7, 1.7, 0.28, 2), new THREE.MeshStandardMaterial({ map: TX.giftTexture(), roughness: 0.35, emissive: '#ffffff', emissiveIntensity: 0.12 }), n);
    const rib = mergeParts([
      part(roundedBox(0.36, 1.78, 1.78, 0.08, 1), '#ffd23f'),
      part(roundedBox(1.78, 1.78, 0.36, 0.08, 1), '#ffd23f'),
      part(new THREE.TorusGeometry(0.32, 0.12, 8, 14), '#ffd23f', [-0.3, 1.05, 0], [0, Math.PI / 2, 0.6]),
      part(new THREE.TorusGeometry(0.32, 0.12, 8, 14), '#ffd23f', [0.3, 1.05, 0], [0, Math.PI / 2, -0.6]),
    ]);
    this.ribbon = new THREE.InstancedMesh(rib, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.4, emissive: '#ffb300', emissiveIntensity: 0.35 }), n);
    this.boxes.forEach((b, i) => this.box.setColorAt(i, b.c));
    for (const m of [this.box, this.ribbon]) { m.castShadow = true; m.frustumCulled = false; world.group.add(m); }
  }
  reset() { for (const b of this.boxes) { b.alive = true; b.t = 1; } }
  // none, some or lots
  amount(k) { this.lots = k === 'lots'; this.off = k === 'off'; this.box.visible = this.ribbon.visible = !this.off; }
  update(dt, t, racers, onHit) {
    if (this.off) return;
    this.boxes.forEach((b, i) => {
      if (!b.alive) { b.respawn -= dt; if (b.respawn <= 0) { b.alive = true; b.t = 0; } }
      else b.t = Math.min(1, b.t + dt * 2);
      if (b.alive) for (const r of racers) {
        if (r.flyT > 0 || Math.abs(this.track.sDelta(r.s, b.s)) > 4) continue;
        if ((r.x - b.x) ** 2 + (r.z - b.z) ** 2 < (r.radius + 0.9) ** 2 && Math.abs(r.y + 1 - b.y) < 3) {
          b.alive = false; b.respawn = this.lots ? 1.2 : 5; onHit(r, b);
          break;
        }
      }
      const sc = b.alive ? (b.t < 1 ? b.t * b.t * (3 - 2 * b.t) : 1) : 0;
      o3.position.set(b.x, b.y + Math.sin(t * 2.5 + b.ph) * 0.25, b.z);
      o3.rotation.set(0.15 * Math.sin(t + b.ph), t * 1.6 + b.ph, 0);
      o3.scale.setScalar(sc + (b.alive ? Math.sin(t * 6 + b.ph) * 0.03 : 0));
      o3.updateMatrix();
      this.box.setMatrixAt(i, o3.matrix);
      this.ribbon.setMatrixAt(i, o3.matrix);
    });
    this.box.instanceMatrix.needsUpdate = this.ribbon.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ toy block towers
export class Blocks {
  constructor(world, slots) {
    this.world = world; this.track = world.track;
    const R = new Rand(31);
    const S = 1.3;
    const cols = ['#ff4b5c', '#ffd23f', '#3fb8ff', '#59d65a', '#ff9a3c', '#a066ff'].map((h) => new THREE.Color(h));
    this.towers = [];
    this.blocks = [];
    for (const sl of slots) {
      const lat0 = R.pick([-3.5, 0, 3.5]);
      const ang = this.track.angAtS(sl.s);
      const tower = { s: sl.s, blocks: [] };
      const rows = [4, 3, 2, 1];
      rows.forEach((n, row) => {
        for (let k = 0; k < n; k++) {
          const lat = lat0 + (k - (n - 1) / 2) * (S + 0.05);
          const p = this.track.pointAt(sl.s, lat, {});
          const b = { home: { x: p.x, y: p.y + S / 2 + row * S + 0.02, z: p.z, ry: ang }, row, c: R.pick(cols), tile: R.int(0, 7), tower };
          this.reset1(b);
          tower.blocks.push(b); this.blocks.push(b);
        }
      });
      this.towers.push(tower);
    }
    const geo = roundedBox(S, S, S, 0.16, 2).clone();
    const tiles = new Float32Array(this.blocks.length);
    this.blocks.forEach((b, i) => (tiles[i] = b.tile));
    geo.setAttribute('aTile', new THREE.InstancedBufferAttribute(tiles, 1));
    const mat = new THREE.MeshStandardMaterial({ map: TX.blockAtlas(), roughness: 0.45 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute float aTile;\n' + sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        vMapUv = vec2((vMapUv.x + mod(aTile, 4.0)) / 4.0, (vMapUv.y + (1.0 - floor(aTile / 4.0))) / 2.0);`);
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, this.blocks.length);
    this.blocks.forEach((b, i) => this.mesh.setColorAt(i, b.c));
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    world.group.add(this.mesh);
  }
  reset1(b) {
    Object.assign(b, { x: b.home.x, y: b.home.y, z: b.home.z, rx: 0, ry: b.home.ry, rz: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, state: 0 });
  }
  reset(nearS = null) {
    for (const t of this.towers) {
      if (close(this.track, nearS, t.s)) continue;
      for (const b of t.blocks) this.reset1(b);
    }
  }
  launch(b, r, k = 1) {
    const fx = Math.sin(r.heading), fz = Math.cos(r.heading);
    const dx = b.x - r.x, dz = b.z - r.z, d = Math.hypot(dx, dz) || 1;
    const sp = Math.max(r.speed, 8);
    b.vx = (fx * sp * 0.6 + (dx / d) * 6 + (Math.random() - 0.5) * 4) * k;
    b.vz = (fz * sp * 0.6 + (dz / d) * 6 + (Math.random() - 0.5) * 4) * k;
    b.vy = (6 + Math.random() * 5 + sp * 0.1) * k;
    b.wx = (Math.random() - 0.5) * 14; b.wy = (Math.random() - 0.5) * 10; b.wz = (Math.random() - 0.5) * 14;
    b.state = 1;
  }
  update(dt, racers, onHit) {
    for (const r of racers) {
      for (const t of this.towers) {
        if (Math.abs(this.track.sDelta(r.s, t.s)) > 8) continue;
        let hits = 0;
        for (const b of t.blocks) {
          if (b.state === 1 || b.state === 3) continue;
          if ((r.x - b.x) ** 2 + (r.z - b.z) ** 2 < (r.radius + 0.6) ** 2 && Math.abs(r.y + 1 - b.y) < 2.6) { this.launch(b, r); hits++; }
        }
        if (hits) {
          // whatever was stacked above now tumbles too
          for (const b of t.blocks) if (b.state === 0 && b.row > 0) { this.launch(b, r, 0.45); }
          onHit(r, hits, t);
        }
      }
    }
    const G = 30 * (this.world.theme.gravity || 32) / 32;
    this.blocks.forEach((b, i) => {
      if (b.state === 1 && b.y < b.home.y - 80) b.state = 3; // drifted off into space
      if (b.state === 1) {
        b.vy -= G * dt;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        b.rx += b.wx * dt; b.ry += b.wy * dt; b.rz += b.wz * dt;
        const g = this.world.groundAt(b.x, b.z) + 0.65;
        if (b.y < g) {
          b.y = g;
          if (b.vy < -3) { b.vy = -b.vy * 0.35; b.vx *= 0.65; b.vz *= 0.65; b.wx *= 0.5; b.wy *= 0.5; b.wz *= 0.5; }
          else {
            b.vy = 0; b.vx *= 0.8; b.vz *= 0.8;
            if (Math.hypot(b.vx, b.vz) < 0.8) {
              b.state = 2;
              const snap = (a) => Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
              b.rx = snap(b.rx); b.rz = snap(b.rz);
            }
          }
        }
      }
      o3.position.set(b.x, b.y, b.z);
      o3.rotation.set(b.rx, b.ry, b.rz);
      o3.scale.setScalar(b.state === 3 ? 0 : 1);
      o3.updateMatrix();
      this.mesh.setMatrixAt(i, o3.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ beach balls to kick along
export class Balls {
  constructor(world, slots) {
    this.world = world; this.track = world.track;
    this.R = 1.15;
    this.balls = [];
    for (const sl of slots) for (const lat of [-3.2, 3.2]) {
      const p = this.track.pointAt(sl.s, lat, {});
      const b = { home: { x: p.x, y: p.y + this.R, z: p.z, s: sl.s }, q: new THREE.Quaternion(), idx: Math.round(sl.s / this.track.spacing) };
      this.reset1(b);
      this.balls.push(b);
    }
    const g = new THREE.SphereGeometry(this.R, 28, 18);
    const col = [], pos = g.attributes.position;
    const segs = ['#ff4b5c', '#ffffff', '#3fb8ff', '#ffd23f', '#59d65a', '#ffffff'].map((h) => new THREE.Color(h));
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / this.R;
      const a = Math.atan2(pos.getZ(i), pos.getX(i));
      const c = Math.abs(y) > 0.9 ? segs[1] : segs[Math.floor(((a + Math.PI) / (Math.PI * 2)) * 6) % 6];
      col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.25, clearcoat: 0.8 }), this.balls.length);
    this.mesh.castShadow = true; this.mesh.frustumCulled = false;
    world.group.add(this.mesh);
    this.proj = {};
    this.axis = new THREE.Vector3(); this.dq = new THREE.Quaternion();
  }
  reset1(b) {
    Object.assign(b, { x: b.home.x, y: b.home.y, z: b.home.z, vx: 0, vy: 0, vz: 0, s: b.home.s, cd: 0 });
    b.q.identity();
  }
  reset(nearS = null) {
    for (const b of this.balls) if (!close(this.track, nearS, b.s)) this.reset1(b);
  }
  update(dt, racers, onHit) {
    const Rb = this.R;
    this.balls.forEach((b, i) => {
      b.cd -= dt;
      for (const r of racers) {
        if (Math.abs(this.track.sDelta(r.s, b.s)) > 6) continue;
        const dx = b.x - r.x, dy = b.y - (r.y + 1), dz = b.z - r.z;
        const d = Math.hypot(dx, dy, dz);
        if (d < r.radius + Rb && b.cd <= 0) {
          const fx = Math.sin(r.heading), fz = Math.cos(r.heading);
          const n = d || 1;
          b.vx = fx * r.speed * 1.15 + (dx / n) * 7;
          b.vz = fz * r.speed * 1.15 + (dz / n) * 7;
          b.vy = 6 + r.speed * 0.18;
          b.cd = 0.3;
          onHit(r, b);
        }
      }
      const moving = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz > 0.01 || b.y > b.home.y + 0.05;
      if (moving) {
        b.vy -= 26 * ((this.world.theme.gravity || 32) / 32) * dt;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        const g = this.world.groundAt(b.x, b.z) + Rb;
        if (b.y < g) { b.y = g; b.vy = b.vy < -2.5 ? -b.vy * 0.6 : 0; }
        const f = Math.exp(-(b.y <= g + 0.01 ? 0.7 : 0.1) * dt);
        b.vx *= f; b.vz *= f;
        // stay between the bumpers
        this.track.project(b.x, b.z, b.idx, this.proj);
        b.idx = this.proj.idx; b.s = this.proj.s;
        const lim = HALF_W + 0.7;
        if (Math.abs(this.proj.lat) > lim) {
          const rx = -Math.cos(this.proj.ang), rz = Math.sin(this.proj.ang);
          const over = this.proj.lat - Math.sign(this.proj.lat) * lim;
          b.x -= rx * over; b.z -= rz * over;
          const vl = b.vx * rx + b.vz * rz;
          if (vl * Math.sign(this.proj.lat) > 0) { b.vx -= rx * vl * 1.7; b.vz -= rz * vl * 1.7; }
        }
        const sp = Math.hypot(b.vx, b.vz);
        if (sp > 0.05) {
          this.axis.set(b.vz / sp, 0, -b.vx / sp);
          this.dq.setFromAxisAngle(this.axis, (sp * dt) / Rb);
          b.q.premultiply(this.dq);
        }
      }
      o3.position.set(b.x, b.y, b.z);
      o3.quaternion.copy(b.q);
      o3.scale.setScalar(1);
      o3.updateMatrix();
      this.mesh.setMatrixAt(i, o3.matrix);
      o3.rotation.set(0, 0, 0);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ balloon gates to pop
export class BalloonGates {
  // party: the balloon game, with balloons all round the track that float back after a while
  constructor(world, slots, party = false) {
    this.track = world.track; this.party = party; this.group = world.group;
    const cols = ['#ff4b5c', '#ffd23f', '#3fb8ff', '#59d65a', '#ff7ad9', '#a066ff', '#ff9a3c'].map((h) => new THREE.Color(h));
    this.list = [];
    for (const sl of slots) {
      for (let k = 0; k < 9; k++) {
        const lat = -6.4 + k * 1.6;
        const p = this.track.pointAt(sl.s + (k % 2) * 1.2, lat, {});
        this.list.push({ s: sl.s, x: p.x, y: p.y + 1.7 + (k % 3) * 0.5, z: p.z, c: cols[k % cols.length], ph: k, popped: false });
      }
    }
    if (party) {
      const T = this.track, add = (s, lat, up, k, v = 1) => { const p = T.pointAt(s, lat, {}); this.list.push({ s: T.wrapS(s), x: p.x, y: p.y + up, z: p.z, c: v > 1 ? new THREE.Color('#ffc21a') : cols[k % cols.length], ph: k, popped: false, v }); };
      const taken = slots.map((q) => q.s); let g = 0;
      for (let s = 34; s < T.length - 16; s += 24) {
        if (taken.some((q) => Math.abs(q - s) < 16) || T.ramps.some((r) => { const d = T.sDelta(r.s, s); return d > -14 && d < r.len + 34; })) continue;
        const pat = g++ % 4, side = g % 2 ? 1 : -1;
        if (pat === 0) for (let k = 0; k < 7; k++) add(s + k * 2.2, Math.sin(k * 0.9) * 4.6, 1.7, k);
        else if (pat === 1) for (let k = 0; k < 6; k++) add(s + (k % 2) * 2.6, side * 3.4 + (Math.floor(k / 2) - 1) * 1.9, 1.7 + (k % 2) * 0.3, k + g);
        else if (pat === 2) { add(s + 4, -side * 3.6, 2.2, g, 5); for (let k = 0; k < 3; k++) add(s + 4 + k * 2.4, side * 3.6, 1.7, k + g); } else for (let k = 0; k < 7; k++) add(s, -5.7 + k * 1.9, 1.7 + Math.abs(k - 3) * 0.12, k);
      }
    }
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.85, 16, 12), new THREE.MeshPhysicalMaterial({ roughness: 0.15, clearcoat: 1 }), this.list.length);
    this.list.forEach((b, i) => this.mesh.setColorAt(i, b.c));
    this.mesh.castShadow = true; this.mesh.frustumCulled = false;
    world.group.add(this.mesh);
  }
  reset(nearS = null) { for (const b of this.list) if (!close(this.track, nearS, b.s)) b.popped = false; }
  update(dt, t, racers, onPop) {
    this.list.forEach((b, i) => {
      if (this.party && b.popped && (b.back = (b.back || 0) + dt) > 6 && !racers.some((r) => Math.abs(this.track.sDelta(r.s, b.s)) < 55)) { b.popped = false; b.back = 0; }
      if (!b.popped) for (const r of racers) {
        if (Math.abs(this.track.sDelta(r.s, b.s)) > 5) continue;
        if ((r.x - b.x) ** 2 + (r.y + 1.2 - b.y) ** 2 + (r.z - b.z) ** 2 < (r.radius + (b.v > 1 ? 1.2 : 0.4)) ** 2) { b.popped = true; onPop(r, b); break; }
      }
      o3.position.set(b.x, b.y + Math.sin(t * 1.8 + b.ph) * 0.2, b.z);
      o3.rotation.set(0, 0, Math.sin(t + b.ph) * 0.15);
      const k = b.popped ? 0 : b.v > 1 ? 1.75 : 1;
      o3.scale.set(0.9 * k, 1.1 * k, 0.9 * k);
      o3.updateMatrix();
      this.mesh.setMatrixAt(i, o3.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.group.remove(this.mesh); this.mesh.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

// ------------------------------------------------------------------ bubble car wash
// see-through soap bubbles: clear in the middle, a rainbow rim and two little window glints
function bubbleMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vN, vV; varying float vS, vD;
      void main() { vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0), p = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vN = normalize(p.xyz - c.xyz); vV = normalize(-p.xyz); vS = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z; vD = -c.z; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec3 vN, vV; varying float vS, vD;
      void main() { vec3 n = normalize(vN); float f = 1.0 - max(dot(n, normalize(vV)), 0.0), rim = pow(f, 2.6);
        vec3 film = 0.5 + 0.5 * cos(6.2832 * (f * 1.5 + n.y * 0.35 + vS * 0.13 + vec3(0.0, 0.33, 0.67)));
        float g = smoothstep(0.93, 0.975, dot(n, normalize(vec3(-0.5, 0.62, 0.6)))) + 0.5 * smoothstep(0.965, 0.99, dot(n, normalize(vec3(0.5, -0.5, 0.7))));
        float near = smoothstep(2.0, 6.0, vD);
        gl_FragColor = vec4(mix(vec3(0.85, 0.95, 1.0), film, 0.62) * (0.75 + rim * 0.6) + g * 1.3, (0.05 + rim * 0.75 + g * 0.8) * near);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
export class CarWash {
  constructor(world, slots) {
    this.track = world.track;
    const g = world.group;
    this.arches = [];
    const frameMat = new THREE.MeshStandardMaterial({ color: '#4fc3ff', roughness: 0.35 });
    const signTex = TX.decal(512, 128, (c) => {
      c.fillStyle = '#ffffff'; TX.roundRect(c, 6, 6, 500, 116, 40); c.fill();
      c.lineWidth = 10; c.strokeStyle = '#3fb8ff'; c.stroke();
      TX.outlinedText(c, 'BUBBLE WASH', 256, 68, 70, '#ff4f9a', '#ffffff', 12);
    });
    // fluffy striped brush: a fat cylinder with rainbow rings
    const brushGeo = new THREE.CylinderGeometry(1.15, 1.15, 4.4, 18, 12);
    const bp = brushGeo.attributes.position, bc = [];
    const rb = ['#ff4b5c', '#ffd23f', '#59d65a', '#3fb8ff', '#a066ff'].map((h) => new THREE.Color(h));
    for (let i = 0; i < bp.count; i++) {
      const a = Math.atan2(bp.getZ(i), bp.getX(i));
      const wob = 1 + Math.sin(a * 9) * 0.08 + Math.sin(bp.getY(i) * 6) * 0.05;
      bp.setX(i, bp.getX(i) * wob); bp.setZ(i, bp.getZ(i) * wob);
      const c = rb[Math.max(0, Math.floor((bp.getY(i) + 2.25) * 1.2)) % rb.length];
      bc.push(c.r, c.g, c.b);
    }
    brushGeo.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
    brushGeo.computeVertexNormals();
    const brushMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    for (const sl of slots) {
      const p = this.track.pointAt(sl.s, 0, {});
      const arch = new THREE.Group();
      arch.position.set(p.x, p.y, p.z); arch.rotation.y = p.ang;
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(roundedBox(1.2, 7.6, 1.8, 0.3, 2), frameMat);
        post.position.set(sx * 11.2, 3.8, 0); post.castShadow = true; arch.add(post);
      }
      const beam = new THREE.Mesh(roundedBox(23.6, 1.5, 1.8, 0.4, 2), frameMat);
      beam.position.set(0, 7.6, 0); beam.castShadow = true; arch.add(beam);
      for (const face of [-1, 1]) {
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.75), new THREE.MeshStandardMaterial({ map: signTex, transparent: true, roughness: 0.4 }));
        sign.position.set(0, 7.6, face * 0.92); sign.rotation.y = face > 0 ? 0 : Math.PI;
        arch.add(sign);
      }
      const brushes = [];
      for (const sx of [-1, 1]) {
        const b = new THREE.Mesh(brushGeo, brushMat);
        b.position.set(sx * 7.4, 2.35, 0); b.castShadow = true;
        arch.add(b); brushes.push(b);
      }
      const top = new THREE.Mesh(brushGeo, brushMat);
      top.rotation.z = Math.PI / 2; top.scale.set(0.7, 3.0, 0.7); top.position.set(0, 6.2, 0);
      arch.add(top); brushes.push(top);
      g.add(arch);
      this.arches.push({ s: sl.s, x: p.x, y: p.y, z: p.z, ang: p.ang, brushes, top, cd: new Map() });
    }
    // shared pool of rainbow-sheen bubbles
    this.max = 220;
    this.bubbles = [];
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 24, 16), bubbleMaterial(), this.max);
    this.mesh.count = 0; this.mesh.frustumCulled = false;
    g.add(this.mesh);
    this.drip = 0;
  }
  spawn(x, y, z, n, spread = 2.5, up = 2, bvx = 0, bvz = 0) {
    for (let i = 0; i < n; i++) {
      if (this.bubbles.length >= this.max) this.bubbles.shift();
      this.bubbles.push({ x: x + (Math.random() - 0.5) * spread * 2, y: y + Math.random() * 1.5, z: z + (Math.random() - 0.5) * spread * 2,
        vx: bvx * (0.6 + Math.random() * 0.4) + (Math.random() - 0.5) * 2, vy: up * (0.5 + Math.random()), vz: bvz * (0.6 + Math.random() * 0.4) + (Math.random() - 0.5) * 2, life: 0, max: 1.8 + Math.random() * 1.8, s: 0.22 + Math.random() * 0.42, ph: Math.random() * 6 });
    }
  }
  reset() { this.bubbles.length = 0; }
  update(dt, t, racers, onWash) {
    for (const a of this.arches) {
      a.brushes[0].rotation.y += dt * 9; a.brushes[1].rotation.y -= dt * 9;
      a.top.rotation.x += dt * 7;
      // a gentle foam drip all the time
      if (Math.random() < dt * 6) this.spawn(a.x, a.y + 6.5, a.z, 1, 6, -0.6);
      for (const r of racers) {
        if (Math.abs(this.track.sDelta(a.s, r.s)) > 2.2) continue;
        const last = a.cd.get(r) || -9;
        if (t - last < 2) continue;
        a.cd.set(r, t);
        this.spawn(r.x, r.y + 1.5, r.z, r.isPlayer ? 32 : 10, 2.0, 3, Math.sin(r.heading) * r.speed, Math.cos(r.heading) * r.speed);
        onWash(r, a);
      }
    }
    const ps = this.bubbles;
    for (let i = ps.length - 1; i >= 0; i--) { ps[i].life += dt; if (ps[i].life > ps[i].max) ps.splice(i, 1); }
    let n = 0;
    for (const b of ps) {
      const dr = Math.exp(-0.9 * dt);
      b.vy += 0.6 * dt; b.vx *= dr; b.vz *= dr;
      b.x += (b.vx + Math.sin(t * 2 + b.ph) * 0.4) * dt; b.y += b.vy * dt * 0.6; b.z += b.vz * dt;
      const k = b.life / b.max;
      const sc = b.s * Math.min(1, b.life * 4) * (k > 0.9 ? 1 + (k - 0.9) * 4 : 1);
      o3.position.set(b.x, b.y, b.z); o3.rotation.set(0, 0, 0); o3.scale.setScalar(k > 0.97 ? 0 : sc);
      o3.updateMatrix(); this.mesh.setMatrixAt(n++, o3.matrix);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export { clamp };
