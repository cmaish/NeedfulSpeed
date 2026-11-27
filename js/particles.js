// Pooled instanced particles: smoke puffs, sparkles, confetti, fireworks.
import * as THREE from 'three';

export class Particles {
  constructor(scene, geo, mat, max = 300, { shadow = false, spin = false } = {}) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    scene.add(this.mesh);
    this.max = max;
    this.spin = spin;
    this.p = [];
    this.o = new THREE.Object3D();
    this.c = new THREE.Color();
  }
  spawn(o) {
    if (this.p.length >= this.max) this.p.shift();
    this.p.push({
      x: o.x, y: o.y, z: o.z,
      vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0,
      life: 0, max: o.life || 1,
      s0: o.s0 ?? 0.5, s1: o.s1 ?? 1.2,
      g: o.g || 0, drag: o.drag ?? 1.5,
      color: new THREE.Color(o.color ?? 0xffffff).multiplyScalar(o.glow || 1),
      rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
      wx: (Math.random() - 0.5) * 12, wy: (Math.random() - 0.5) * 12,
      stretch: o.stretch || 0,
    });
  }
  update(dt, cam) {
    const o = this.o, ps = this.p;
    let n = 0;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life += dt;
      if (p.life >= p.max) { ps.splice(i, 1); continue; }
    }
    for (const p of ps) {
      const t = p.life / p.max;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy = p.vy * d - p.g * dt; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      let s = p.s0 + (p.s1 - p.s0) * (1 - (1 - t) * (1 - t));
      if (t > 0.7) s *= 1 - (t - 0.7) / 0.3;
      if (cam && this.nearFade) {
        // shrink anything that drifts right in front of the lens
        const d = Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z);
        s *= Math.min(1, Math.max(0, (d - 2) / 6));
      }
      o.position.set(p.x, p.y, p.z);
      if (this.spin) { p.rx += p.wx * dt; p.ry += p.wy * dt; o.rotation.set(p.rx, p.ry, p.rz); }
      else o.rotation.set(0, 0, 0);
      if (p.stretch) {
        o.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
        o.scale.set(s, s, s * p.stretch);
      } else o.scale.setScalar(s);
      o.updateMatrix();
      this.mesh.setMatrixAt(n, o.matrix);
      this.mesh.setColorAt(n, p.color);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  clear() { this.p.length = 0; this.mesh.count = 0; }
}

export function makeFx(scene) {
  const smoke = new Particles(scene, new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#666', emissiveIntensity: 0.3 }), 260);
  smoke.nearFade = true;
  const sparkle = new Particles(scene, new THREE.OctahedronGeometry(1, 0),
    new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), 400, { spin: true });
  const confetti = new Particles(scene, new THREE.PlaneGeometry(0.4, 0.22),
    new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6, emissive: '#222' }), 500, { spin: true });
  const streak = new Particles(scene, new THREE.BoxGeometry(0.05, 0.05, 1),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, toneMapped: false, depthWrite: false }), 80, {});
  const SPARK_COLS = ['#fff27a', '#ffd21f', '#ffffff', '#ffb3e6', '#9ff0ff'];
  const CONF_COLS = ['#ff4b5c', '#ffd23f', '#3fb8ff', '#59d65a', '#ff7ad9', '#a066ff', '#ff9a3c'];
  return {
    smoke, sparkle, confetti, streak,
    // bvx/bvz: velocity inherited from the vehicle so smoke trails gently instead of flying at the camera
    puff(x, y, z, col = '#ffffff', s = 0.5, vy = 1.5, bvx = 0, bvz = 0) {
      smoke.spawn({ x, y, z, vx: bvx + (Math.random() - 0.5) * 1.2, vy: vy + Math.random(), vz: bvz + (Math.random() - 0.5) * 1.2, life: 0.8 + Math.random() * 0.4, s0: s * 0.5, s1: s * 1.5, color: col, drag: 0.35 });
    },
    dust(x, y, z, n = 10, col = '#f3e2b5') {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, sp = 3 + Math.random() * 4;
        smoke.spawn({ x, y: y + 0.2, z, vx: Math.cos(a) * sp, vy: 1 + Math.random() * 2, vz: Math.sin(a) * sp, life: 0.6 + Math.random() * 0.4, s0: 0.4, s1: 1.1, color: col, drag: 3 });
      }
    },
    burst(x, y, z, n = 16, speed = 7, cols = SPARK_COLS, size = 0.22, life = 0.7) {
      for (let i = 0; i < n; i++) {
        const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
        const sp = speed * (0.5 + Math.random() * 0.6);
        sparkle.spawn({ x, y, z, vx: r * Math.cos(a) * sp, vy: u * sp + 2, vz: r * Math.sin(a) * sp, life: life * (0.7 + Math.random() * 0.6), s0: size, s1: size * 0.8, color: cols[i % cols.length], g: 6, drag: 2.2, glow: 2.6 });
      }
    },
    firework(x, y, z) {
      const base = CONF_COLS[Math.floor(Math.random() * CONF_COLS.length)];
      const cols = [base, '#ffffff', base, '#fff27a'];
      for (let i = 0; i < 60; i++) {
        const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
        const sp = 14 + Math.random() * 4;
        sparkle.spawn({ x, y, z, vx: r * Math.cos(a) * sp, vy: u * sp, vz: r * Math.sin(a) * sp, life: 1.3 + Math.random() * 0.5, s0: 0.45, s1: 0.35, color: cols[i % cols.length], g: 5, drag: 1.6, glow: 4 });
      }
    },
    confettiRain(cx, cy, cz, n = 80, spread = 14) {
      for (let i = 0; i < n; i++) {
        confetti.spawn({ x: cx + (Math.random() - 0.5) * spread, y: cy + Math.random() * 6, z: cz + (Math.random() - 0.5) * spread, vx: (Math.random() - 0.5) * 2, vy: -1 - Math.random() * 2, vz: (Math.random() - 0.5) * 2, life: 3 + Math.random() * 2, s0: 1, s1: 1, color: CONF_COLS[i % CONF_COLS.length], g: 0.6, drag: 0.8 });
      }
    },
    confettiPop(x, y, z, n = 50) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, sp = 4 + Math.random() * 6;
        confetti.spawn({ x, y, z, vx: Math.cos(a) * sp, vy: 6 + Math.random() * 6, vz: Math.sin(a) * sp, life: 2.5 + Math.random(), s0: 1, s1: 1, color: CONF_COLS[i % CONF_COLS.length], g: 9, drag: 1.4 });
      }
    },
    speedStreak(x, y, z, vx, vy, vz) {
      streak.spawn({ x, y, z, vx, vy, vz, life: 0.35, s0: 1, s1: 1, stretch: 3, drag: 0 });
    },
    update(dt, cam) { smoke.update(dt, cam); sparkle.update(dt); confetti.update(dt); streak.update(dt); },
    clear() { smoke.clear(); sparkle.clear(); confetti.clear(); streak.clear(); },
  };
}

// Rainbow ribbon trail that follows a car while it boosts.
export class RainbowTrail {
  constructor(scene, segs = 48, width = 1.9) {
    this.segs = segs; this.width = width;
    this.pts = [];
    const bands = 7;
    this.bands = bands;
    const vCount = segs * bands * 2;
    this.pos = new Float32Array(vCount * 3);
    this.col = new Float32Array(vCount * 4);
    const idx = [];
    for (let s = 0; s < segs - 1; s++) for (let b = 0; b < bands; b++) {
      const a = (s * bands + b) * 2, c = ((s + 1) * bands + b) * 2;
      idx.push(a, c, a + 1, a + 1, c, c + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    this.geo = g;
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this.cols = ['#ff4b5c', '#ff9a3c', '#ffe14d', '#59d65a', '#3fb8ff', '#6b6bff', '#c86bff'].map((c) => new THREE.Color(c).multiplyScalar(2.2));
  }
  update(dt, active, x, y, z, ang) {
    if (active) {
      this.pts.unshift({ x, y, z, ang, age: 0 });
      if (this.pts.length > this.segs) this.pts.pop();
    } else if (this.pts.length) {
      this.pts.pop();
      if (this.pts.length) this.pts.pop();
    }
    for (const p of this.pts) p.age += dt;
    const n = this.pts.length;
    this.geo.setDrawRange(0, Math.max(0, n - 1) * this.bands * 6);
    for (let s = 0; s < n; s++) {
      const p = this.pts[s];
      const rx = -Math.cos(p.ang), rz = Math.sin(p.ang);
      const fade = 1 - s / this.segs;
      for (let b = 0; b < this.bands; b++) {
        const l0 = (b / this.bands - 0.5) * this.width, l1 = ((b + 1) / this.bands - 0.5) * this.width;
        const i = (s * this.bands + b) * 2;
        this.pos.set([p.x + rx * l0, p.y, p.z + rz * l0, p.x + rx * l1, p.y, p.z + rz * l1], i * 3);
        const c = this.cols[b];
        this.col.set([c.r, c.g, c.b, fade * 0.9, c.r, c.g, c.b, fade * 0.9], i * 4);
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}

// Dark tyre marks left on the road when cars skid or land.
export class Skids {
  constructor(scene, max = 600) {
    const g = new THREE.PlaneGeometry(0.42, 1);
    g.rotateX(-Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: '#1b1a24', transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.max = max; this.i = 0;
    this.o = new THREE.Object3D();
  }
  add(x, y, z, ang, len) {
    const o = this.o;
    o.position.set(x, y + 0.05, z); o.rotation.set(0, ang, 0); o.scale.set(1, 1, len);
    o.updateMatrix();
    this.mesh.setMatrixAt(this.i, o.matrix);
    this.i = (this.i + 1) % this.max;
    this.mesh.count = Math.min(this.max, this.mesh.count + 1);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() { this.mesh.count = 0; this.i = 0; }
}
