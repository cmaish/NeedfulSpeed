// The racing world: sky, lighting, the track, terrain and all the scenery.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, wrapAngle, fbm, noise2, Rand } from './util.js';
import * as TX from './textures.js';
import { mergeParts, part, roundedBox, sphere, cyl, starGeo } from './geo.js';

export const ROAD_W = 16;
export const HALF_W = ROAD_W / 2;
const TRACK_PTS = [
  [0, 0, 0], [70, 0, 0], [120, 2, -12], [145, 6, -55], [130, 9, -100], [88, 7, -122], [45, 3, -112],
  [8, 1, -138], [-30, 0, -170], [-82, 3, -172], [-120, 6, -130], [-120, 4, -96], [-142, 2, -40],
  [-112, 0, 8], [-58, 0, 22],
];
export const LAKE = { x: 8, z: -62, r: 26 };
const TER = { S: 1400, RES: 240, CX: 0, CZ: -75 };
export const SUN_DIR = new THREE.Vector3(-0.45, 0.78, 0.42).normalize();

// ---------------------------------------------------------------- Track
export class Track {
  constructor() {
    const curve = new THREE.CatmullRomCurve3(TRACK_PTS.map((p) => new THREE.Vector3(p[0], p[1], p[2])), true, 'centripetal');
    const N = (this.N = 1600);
    const pts = curve.getSpacedPoints(N);
    pts.pop();
    this.length = curve.getLength();
    this.spacing = this.length / N;
    const f = () => new Float32Array(N);
    this.px = f(); this.py = f(); this.pz = f(); this.tx = f(); this.tz = f(); this.ang = f(); this.curv = f(); this.slope = f();
    for (let i = 0; i < N; i++) { this.px[i] = pts[i].x; this.py[i] = pts[i].y; this.pz[i] = pts[i].z; }
    for (let i = 0; i < N; i++) {
      const a = (i - 2 + N) % N, b = (i + 2) % N;
      const dx = this.px[b] - this.px[a], dz = this.pz[b] - this.pz[a];
      const l = Math.hypot(dx, dz);
      this.tx[i] = dx / l; this.tz[i] = dz / l;
      this.ang[i] = Math.atan2(this.tx[i], this.tz[i]);
      this.slope[i] = (this.py[b] - this.py[a]) / (4 * this.spacing);
    }
    for (let i = 0; i < N; i++) {
      this.curv[i] = wrapAngle(this.ang[(i + 8) % N] - this.ang[(i - 8 + N) % N]) / (16 * this.spacing);
    }
    this.ramps = [];
    this.boosts = [];
  }
  wrapI(i) { const N = this.N; return ((i % N) + N) % N; }
  wrapS(s) { const L = this.length; return ((s % L) + L) % L; }
  sDelta(a, b) { let d = b - a; const L = this.length; if (d > L / 2) d -= L; if (d < -L / 2) d += L; return d; }
  nearest(x, z, hint = -1) {
    const N = this.N; let best = 0, bd = Infinity;
    if (hint < 0) {
      for (let i = 0; i < N; i++) {
        const d = (x - this.px[i]) ** 2 + (z - this.pz[i]) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
    } else {
      for (let k = -40; k <= 40; k++) {
        const i = (hint + k + N) % N;
        const d = (x - this.px[i]) ** 2 + (z - this.pz[i]) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
    }
    return best;
  }
  project(x, z, hint, out) {
    const i = this.nearest(x, z, hint);
    const dx = x - this.px[i], dz = z - this.pz[i];
    const along = dx * this.tx[i] + dz * this.tz[i];
    out.idx = i;
    out.lat = -dx * this.tz[i] + dz * this.tx[i];
    out.s = this.wrapS(i * this.spacing + along);
    out.y = this.heightAtS(out.s);
    out.ang = this.angAtS(out.s);
    out.slope = this.slope[i];
    out.curv = this.curv[i];
    return out;
  }
  heightAtS(s) {
    const f = this.wrapS(s) / this.spacing, i0 = Math.floor(f), t = f - i0;
    return lerp(this.py[this.wrapI(i0)], this.py[this.wrapI(i0 + 1)], t);
  }
  angAtS(s) {
    const f = this.wrapS(s) / this.spacing, i0 = Math.floor(f), t = f - i0;
    const a = this.ang[this.wrapI(i0)], b = this.ang[this.wrapI(i0 + 1)];
    return a + wrapAngle(b - a) * t;
  }
  pointAt(s, lat = 0, out = {}) {
    const f = this.wrapS(s) / this.spacing, i0 = Math.floor(f), t = f - i0;
    const a = this.wrapI(i0), b = this.wrapI(i0 + 1);
    const tx = lerp(this.tx[a], this.tx[b], t), tz = lerp(this.tz[a], this.tz[b], t);
    out.x = lerp(this.px[a], this.px[b], t) - tz * lat;
    out.z = lerp(this.pz[a], this.pz[b], t) + tx * lat;
    out.y = lerp(this.py[a], this.py[b], t);
    out.ang = this.angAtS(s);
    return out;
  }
  // max |curvature| over the next `dist` metres (used for speed planning)
  curvAhead(s, dist) {
    const i0 = Math.floor(this.wrapS(s) / this.spacing);
    const n = Math.ceil(dist / this.spacing);
    let m = 0;
    for (let k = 0; k < n; k += 4) m = Math.max(m, Math.abs(this.curv[this.wrapI(i0 + k)]));
    return m;
  }
  rampHeight(s) {
    for (const r of this.ramps) {
      const d = this.sDelta(r.s, s);
      if (d >= 0 && d <= r.len) return (d / r.len) * r.h;
    }
    return 0;
  }
}

// Spatial hash for "how far is this point from the road?"
class TrackHash {
  constructor(track, cell = 12, step = 3) {
    this.t = track; this.cell = cell; this.map = new Map();
    for (let i = 0; i < track.N; i += step) {
      const k = this.key(Math.floor(track.px[i] / cell), Math.floor(track.pz[i] / cell));
      if (!this.map.has(k)) this.map.set(k, []);
      this.map.get(k).push(i);
    }
    this.res = { d: Infinity, i: 0 };
  }
  key(cx, cz) { return cx * 73856093 ^ cz * 19349663; }
  query(x, z, maxD = 45) {
    const c = this.cell, r = Math.ceil(maxD / c);
    const cx = Math.floor(x / c), cz = Math.floor(z / c);
    let bd = maxD * maxD, bi = -1;
    const t = this.t;
    for (let ix = -r; ix <= r; ix++) for (let iz = -r; iz <= r; iz++) {
      const arr = this.map.get(this.key(cx + ix, cz + iz));
      if (!arr) continue;
      for (const i of arr) {
        const d = (x - t.px[i]) ** 2 + (z - t.pz[i]) ** 2;
        if (d < bd) { bd = d; bi = i; }
      }
    }
    this.res.d = bi < 0 ? Infinity : Math.sqrt(bd);
    this.res.i = bi;
    return this.res;
  }
}

// ---------------------------------------------------------------- Sky
const skyVert = `
varying vec3 vDir;
void main(){
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const skyFrag = `
uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunCol;
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(mid, top, smoothstep(0.0, 0.6, h));
  col = mix(col, bottom, smoothstep(0.02, -0.2, h));
  float sd = max(dot(d, sunDir), 0.0);
  col += sunCol * (pow(sd, 1200.0) * 8.0 + pow(sd, 60.0) * 0.45 + pow(sd, 6.0) * 0.12);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function makeSky(radius, colors) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      top: { value: new THREE.Color(colors.top) },
      mid: { value: new THREE.Color(colors.mid) },
      bottom: { value: new THREE.Color(colors.bottom) },
      sunDir: { value: SUN_DIR.clone() },
      sunCol: { value: new THREE.Color(colors.sun || '#fff1c4') },
    },
    vertexShader: skyVert, fragmentShader: skyFrag,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), mat);
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

export const SKY = { top: '#2e86ff', mid: '#a6dcff', bottom: '#dff4ff', fog: '#b9e3ff' };

export function makeEnvironment(renderer) {
  const envScene = new THREE.Scene();
  envScene.add(makeSky(50, SKY));
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 32), new THREE.MeshBasicMaterial({ color: '#4f9e3a' }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -4;
  envScene.add(ground);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.6, 4.8) }));
  sun.position.copy(SUN_DIR).multiplyScalar(40);
  envScene.add(sun);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(envScene, 0.02);
  pm.dispose();
  return rt.texture;
}

// ---------------------------------------------------------------- World
export function buildWorld(renderer, scene, quality) {
  const track = new Track();
  const hash = new TrackHash(track);
  const R = new Rand(2024);
  const L = track.length;
  const updaters = [];
  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  TX.setMaxAnisotropy(Math.min(8, anisotropy));

  // --- sky, fog, lights
  const sky = makeSky(1800, SKY);
  scene.add(sky);
  scene.fog = new THREE.Fog(SKY.fog, 180, 1100);
  scene.background = new THREE.Color(SKY.mid);

  const hemi = new THREE.HemisphereLight('#dff0ff', '#7fb35a', 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff4de', 2.4);
  sun.position.copy(SUN_DIR).multiplyScalar(120);
  sun.castShadow = true;
  const sm = quality.shadowSize;
  sun.shadow.mapSize.set(sm, sm);
  const sc = sun.shadow.camera;
  sc.left = -48; sc.right = 48; sc.top = 48; sc.bottom = -48; sc.near = 10; sc.far = 320;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun); scene.add(sun.target);

  // --- feature layout along the track
  track.ramps = [80, 378, 758].map((s) => ({ s, len: 9, h: 1.7 }));
  track.boosts = [36, 346, 580, 690].map((s) => ({ s, len: 7, halfW: HALF_W - 0.3, lat: 0 }));

  // --- natural terrain height
  const natural = (x, z) => {
    const r = Math.hypot(x - TER.CX, z - TER.CZ);
    let h = fbm(x * 0.0075 + 3.1, z * 0.0075 - 1.7, 4) * 22 + 4;
    h += Math.abs(fbm(x * 0.021, z * 0.021, 3)) * 5;
    h += smoothstep(300, 640, r) * 80;
    const infield = smoothstep(150, 70, Math.hypot(x - 0, z + 80));
    h = lerp(h, h * 0.3 + 1.2, infield);
    return h;
  };

  // --- terrain mesh
  const { S, RES, CX, CZ } = TER;
  const cell = S / RES;
  const heights = new Float32Array((RES + 1) * (RES + 1));
  const tg = new THREE.PlaneGeometry(S, S, RES, RES);
  tg.rotateX(-Math.PI / 2);
  tg.translate(CX, 0, CZ);
  const tp = tg.attributes.position;
  const tcol = new Float32Array(tp.count * 3);
  const cA = new THREE.Color('#58bb3c'), cB = new THREE.Color('#97da55'), cDry = new THREE.Color('#c3d763');
  const cSand = new THREE.Color('#f0dca6'), cLake = new THREE.Color('#d9c48d'), c = new THREE.Color();
  for (let j = 0; j <= RES; j++) for (let i = 0; i <= RES; i++) {
    const vi = j * (RES + 1) + i;
    const x = tp.getX(vi), z = tp.getZ(vi);
    const q = hash.query(x, z, 46);
    let h = natural(x, z);
    let shoulder = 0;
    if (q.d < 46) {
      const ty = track.py[q.i] - 0.35;
      h = lerp(ty, h, smoothstep(HALF_W + 3.5, HALF_W + 32, q.d));
      shoulder = smoothstep(HALF_W + 5.5, HALF_W + 3, q.d);
    }
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z) + noise2(x * 0.08, z * 0.08) * 4;
    if (dl < LAKE.r + 12) h = lerp(h, -3.6, smoothstep(LAKE.r + 12, LAKE.r - 3, dl));
    heights[vi] = h;
    tp.setY(vi, h);
    c.copy(cA).lerp(cB, clamp(0.5 + fbm(x * 0.025, z * 0.025, 3) * 1.6, 0, 1));
    c.lerp(cDry, smoothstep(22, 60, h) * 0.7);
    c.lerp(cLake, smoothstep(LAKE.r + 7, LAKE.r + 1, dl));
    c.lerp(cSand, shoulder);
    tcol[vi * 3] = c.r; tcol[vi * 3 + 1] = c.g; tcol[vi * 3 + 2] = c.b;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
  tg.computeVertexNormals();
  const grass = TX.grassTexture();
  grass.repeat.set(S / 7, S / 7);
  const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, map: grass, roughness: 1, metalness: 0 }));
  terrain.receiveShadow = true;
  scene.add(terrain);

  const heightAt = (x, z) => {
    const fx = clamp((x - (CX - S / 2)) / cell, 0, RES - 1e-3), fz = clamp((z - (CZ - S / 2)) / cell, 0, RES - 1e-3);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = heights[j * (RES + 1) + i], b = heights[j * (RES + 1) + i + 1];
    const c2 = heights[(j + 1) * (RES + 1) + i], d = heights[(j + 1) * (RES + 1) + i + 1];
    return lerp(lerp(a, b, u), lerp(c2, d, u), v);
  };
  const trackDist = (x, z) => hash.query(x, z, 60).d;

  // --- road ribbon
  const N = track.N;
  const tiles = Math.round(L / 16);
  const vScale = tiles / L;
  {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const k = i % N;
      const rx = -track.tz[k], rz = track.tx[k], y = track.py[k] + 0.02;
      pos.push(track.px[k] - rx * HALF_W, y, track.pz[k] - rz * HALF_W, track.px[k] + rx * HALF_W, y, track.pz[k] + rz * HALF_W);
      const v = i * track.spacing * vScale;
      uv.push(0, v, 1, v);
      if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const road = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: TX.roadTexture(), roughness: 0.78, metalness: 0.02 }));
    road.receiveShadow = true;
    scene.add(road);
  }

  // --- curbs (raised red/white strips with a skirt down to the ground)
  {
    const pos = [], uv = [], idx = [];
    const prof = [[0, 0.03], [0.12, 0.13], [1.1, 0.13], [1.25, -0.7]];
    let base = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i <= N; i++) {
        const k = i % N;
        const rx = -track.tz[k], rz = track.tx[k];
        for (let p = 0; p < prof.length; p++) {
          const lat = side * (HALF_W - 0.15 + prof[p][0]);
          pos.push(track.px[k] + rx * lat, track.py[k] + prof[p][1], track.pz[k] + rz * lat);
          uv.push(p / 3, (i * track.spacing) / 4);
        }
        if (i < N) for (let p = 0; p < prof.length - 1; p++) {
          const a = base + i * 4 + p, b = a + 4;
          if (side > 0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
      base += (N + 1) * 4;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const curb = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: TX.curbTexture(), roughness: 0.6 }));
    curb.receiveShadow = true;
    scene.add(curb);
  }

  // --- inflatable bumpers along both sides
  {
    const RAD = 0.62, SEG = 10, step = 2;
    const pos = [], nor = [], uv = [], idx = [];
    let base = 0;
    for (const side of [-1, 1]) {
      const rings = N / step;
      for (let r = 0; r <= rings; r++) {
        const k = (r * step) % N;
        const rx = -track.tz[k], rz = track.tx[k];
        const lat = side * (HALF_W + 1.85);
        const cx = track.px[k] + rx * lat, cz = track.pz[k] + rz * lat, cy = track.py[k] + 0.42;
        for (let a = 0; a <= SEG; a++) {
          const th = (a / SEG) * Math.PI * 2;
          const nx = Math.cos(th) * rx, nz = Math.cos(th) * rz, ny = Math.sin(th);
          pos.push(cx + nx * RAD, cy + ny * RAD * 0.85, cz + nz * RAD);
          nor.push(nx, ny, nz);
          uv.push((r * step * track.spacing) / 8, a / SEG);
        }
        if (r < rings) for (let a = 0; a < SEG; a++) {
          const i0 = base + r * (SEG + 1) + a, i1 = i0 + SEG + 1;
          if (side > 0) idx.push(i0, i1, i0 + 1, i0 + 1, i1, i1 + 1); else idx.push(i0, i0 + 1, i1, i0 + 1, i1 + 1, i1);
        }
      }
      base += (rings + 1) * (SEG + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const bump = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: TX.bumperTexture(), roughness: 0.3, metalness: 0 }));
    bump.castShadow = true; bump.receiveShadow = true;
    scene.add(bump);
  }

  // helper to place an object in the track frame
  const tmpP = {};
  const placeOnTrack = (obj, s, lat = 0, yOff = 0) => {
    track.pointAt(s, lat, tmpP);
    obj.position.set(tmpP.x, tmpP.y + yOff, tmpP.z);
    obj.rotation.set(0, tmpP.ang, 0);
    return obj;
  };

  // --- start / finish line
  {
    const ct = TX.checkerTexture(16, 2);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, 2.6), new THREE.MeshStandardMaterial({ map: ct, roughness: 0.6 }));
    m.geometry.rotateX(-Math.PI / 2);
    placeOnTrack(m, 0, 0, 0.045);
    m.receiveShadow = true;
    scene.add(m);
  }

  // --- rainbow arch over the start, with the countdown lights
  const startLights = (() => {
    const g = new THREE.Group();
    placeOnTrack(g, 0, 0, 0);
    const cols = ['#ff4b5c', '#ff9a3c', '#ffe14d', '#59d65a', '#3fb8ff', '#6b6bff', '#c86bff'];
    cols.forEach((col, i) => {
      const r = 15.6 - i * 0.66;
      const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.36, 12, 72, Math.PI),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, emissive: col, emissiveIntensity: 0.25 }));
      m.castShadow = true;
      g.add(m);
    });
    // fluffy cloud feet
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, emissive: '#dfefff', emissiveIntensity: 0.25 });
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 6; k++) {
        const m = new THREE.Mesh(sphere(16), cloudMat);
        const s = 1.4 + (k % 3) * 0.5;
        m.scale.set(s, s * 0.8, s);
        m.position.set(sx * (13.6 + Math.cos(k * 1.7) * 2.2), 0.6 + (k % 2) * 0.8, Math.sin(k * 2.3) * 1.6);
        g.add(m);
      }
    }
    // light pod
    const pod = new THREE.Group();
    pod.position.set(0, 7.8, 0);
    const body = new THREE.Mesh(roundedBox(5.2, 1.8, 1.1, 0.4), new THREE.MeshStandardMaterial({ color: '#2b2d42', roughness: 0.4 }));
    body.castShadow = true;
    pod.add(body);
    for (const sx of [-1.6, 1.6]) {
      const cable = new THREE.Mesh(cyl(0.06, 0.06, 7.2, 6), new THREE.MeshStandardMaterial({ color: '#333' }));
      cable.position.set(sx, 4.4, 0);
      pod.add(cable);
    }
    const lights = [];
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: '#333', emissive: '#000', roughness: 0.2 });
      for (const face of [-1, 1]) {
        const l = new THREE.Mesh(sphere(16), mat);
        l.scale.set(0.55, 0.55, 0.3);
        l.position.set((i - 1) * 1.6, 0, face * 0.55);
        pod.add(l);
      }
      lights.push(mat);
    }
    g.add(pod);
    scene.add(g);
    return {
      set(n) { // 0 off, 1..3 red count, 4 green
        lights.forEach((m, i) => {
          if (n === 4) { m.color.set('#3dff6a'); m.emissive.set('#2bff5a'); m.emissiveIntensity = 2.2; }
          else if (i < n) { m.color.set('#ff3344'); m.emissive.set('#ff2233'); m.emissiveIntensity = 2.2; }
          else { m.color.set('#333'); m.emissive.set('#000'); m.emissiveIntensity = 0; }
        });
      },
    };
  })();
  startLights.set(0);

  // --- boost pads
  const boostTex = TX.boostTexture();
  boostTex.repeat.set(1, 1.4);
  const boostMat = new THREE.MeshBasicMaterial({ map: boostTex, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const b of track.boosts) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(b.halfW * 2, b.len), boostMat);
    m.geometry.rotateX(-Math.PI / 2);
    placeOnTrack(m, b.s, b.lat, 0.05);
    scene.add(m);
  }
  updaters.push((dt) => { boostTex.offset.y -= dt * 1.8; });

  // --- jump ramps
  {
    const rt = TX.rampTexture();
    const topMat = new THREE.MeshStandardMaterial({ map: rt, roughness: 0.5 });
    const sideMat = new THREE.MeshStandardMaterial({ color: '#ff8a1f', roughness: 0.5 });
    for (const r of track.ramps) {
      const w = ROAD_W + 0.6, h = r.h, len = r.len;
      const A = [-w / 2, 0, 0], B = [w / 2, 0, 0], C = [w / 2, h, len], D = [-w / 2, h, len];
      const C2 = [w / 2, 0, len], D2 = [-w / 2, 0, len];
      const tris = [[A, C, B, [0, 0], [1, 1], [1, 0]], [A, D, C, [0, 0], [0, 1], [1, 1]]];
      const sideTris = [[D2, D, C], [D2, C, C2], [A, D2, D], [B, C, C2]];
      const g = new THREE.BufferGeometry();
      const pos = [], uv = [];
      for (const t of tris) { pos.push(...t[0], ...t[1], ...t[2]); uv.push(...t[3], ...t[4], ...t[5]); }
      for (const t of sideTris) { pos.push(...t[0], ...t[1], ...t[2]); uv.push(0, 0, 0, 0, 0, 0); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.addGroup(0, 6, 0); g.addGroup(6, 12, 1);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, [topMat, sideMat]);
      topMat.side = THREE.DoubleSide; sideMat.side = THREE.DoubleSide;
      placeOnTrack(m, r.s, 0, 0.02);
      m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
    }
  }

  // --- bunting flags over the start straight
  {
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.45, 0, 0, 0.45, 0, 0, 0, -1.1, 0], 3));
    tri.computeVertexNormals();
    const cols = ['#ff4b5c', '#ffd23f', '#3fb8ff', '#59d65a', '#ff7ad9', '#ff9a3c'];
    const lines = [26, 56, 790];
    const per = 22;
    const im = new THREE.InstancedMesh(tri, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7 }), lines.length * per);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 });
    let n = 0;
    const o = new THREE.Object3D();
    for (const s of lines) {
      const p = track.pointAt(s, 0, {});
      const rx = -Math.cos(p.ang), rz = Math.sin(p.ang); // right vector
      for (const side of [-1, 1]) {
        const pole = new THREE.Mesh(cyl(0.16, 0.2, 9, 8), poleMat);
        pole.position.set(p.x + rx * side * 11.2, p.y + 4.5, p.z + rz * side * 11.2);
        pole.castShadow = true;
        scene.add(pole);
      }
      for (let k = 0; k < per; k++) {
        const t = (k + 0.5) / per;
        const lat = (t - 0.5) * 22;
        const sag = Math.sin(t * Math.PI) * 1.8;
        o.position.set(p.x + rx * lat, p.y + 8.8 - sag, p.z + rz * lat);
        o.rotation.set(0, p.ang + Math.PI / 2, 0);
        o.updateMatrix();
        im.setMatrixAt(n, o.matrix);
        im.setColorAt(n, new THREE.Color(cols[k % cols.length]));
        n++;
      }
    }
    scene.add(im);
  }

  // ------------------------------------------------ scenery placement helpers
  const zones = [
    { x: 30, z: 22, r: 26 }, // grandstand
    { x: -62, z: -62, r: 12 }, // windmill
    { x: -86, z: -110, r: 16 }, // barn
    { x: -66, z: -88, r: 18 }, // sheep field
  ];
  const free = (x, z, minTrack, rad = 2) => {
    if (trackDist(x, z) < minTrack) return false;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 5 + rad) return false;
    for (const zn of zones) if (Math.hypot(x - zn.x, z - zn.z) < zn.r + rad) return false;
    return true;
  };
  const randSpot = (minTrack, maxTrack, rad = 2, tries = 60) => {
    for (let t = 0; t < tries; t++) {
      // pick a point near a random track sample so things cluster around the action
      const i = R.int(0, N - 1);
      const side = R.sign();
      const lat = side * R.range(minTrack, maxTrack);
      const x = track.px[i] - track.tz[i] * lat, z = track.pz[i] + track.tx[i] * lat;
      if (free(x, z, minTrack, rad)) return [x, z];
    }
    return null;
  };
  const instanced = (geo, mat, list, { shadow = true, chunk = 0 } = {}) => {
    const groups = new Map();
    for (const it of list) {
      const key = chunk ? `${Math.floor(it.x / chunk)},${Math.floor(it.z / chunk)}` : 'all';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(it);
    }
    const o = new THREE.Object3D();
    let first = null;
    for (const items of groups.values()) {
      const im = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((it, k) => {
        o.position.set(it.x, it.y, it.z);
        o.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
        const s = it.s || 1;
        if (Array.isArray(s)) o.scale.set(s[0], s[1], s[2]); else o.scale.set(s, s, s);
        o.updateMatrix();
        im.setMatrixAt(k, o.matrix);
        if (it.c) im.setColorAt(k, it.c);
      });
      im.computeBoundingSphere();
      im.castShadow = shadow; im.receiveShadow = true;
      scene.add(im);
      first = first || im;
    }
    return first;
  };
  const vcMat = (opts = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, ...opts });

  // --- trees
  {
    const sph = new THREE.SphereGeometry(1, 10, 7);
    const apl = new THREE.SphereGeometry(1, 6, 4);
    const trunk = new THREE.CylinderGeometry(0.28, 0.4, 3, 7);
    const roundTree = mergeParts([
      part(trunk, '#8a5a35', [0, 1.5, 0]),
      part(sph, '#4fb83b', [0, 3.9, 0], [0, 0, 0], 2.2),
      part(sph, '#5cc444', [1.1, 3.3, 0.5], [0, 0, 0], 1.45),
      part(sph, '#47ad36', [-0.9, 3.5, -0.6], [0, 0, 0], 1.5),
      part(sph, '#63cc4b', [0.1, 5.2, 0.2], [0, 0, 0], 1.3),
    ]);
    const blossomTree = mergeParts([
      part(trunk, '#7b4b2c', [0, 1.5, 0]),
      part(sph, '#ff9fd2', [0, 3.9, 0], [0, 0, 0], 2.2),
      part(sph, '#ffb7de', [1.1, 3.3, 0.5], [0, 0, 0], 1.45),
      part(sph, '#ff8cc8', [-0.9, 3.5, -0.6], [0, 0, 0], 1.5),
      part(sph, '#ffc4e5', [0.1, 5.2, 0.2], [0, 0, 0], 1.3),
    ]);
    const apple = [];
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4, y = 3.2 + (k % 3) * 0.8;
      apple.push(part(apl, '#ff3b3b', [Math.cos(a) * 2.05, y, Math.sin(a) * 2.05], [0, 0, 0], 0.26));
    }
    const fruitTree = mergeParts([
      part(trunk, '#8a5a35', [0, 1.5, 0]),
      part(sph, '#3fae3a', [0, 3.9, 0], [0, 0, 0], 2.25),
      part(sph, '#4dbb44', [0.2, 5.1, 0.1], [0, 0, 0], 1.4),
      ...apple,
    ]);
    const cone = new THREE.ConeGeometry(1, 1, 8);
    const pineTree = mergeParts([
      part(new THREE.CylinderGeometry(0.25, 0.35, 2.4, 7), '#7a4f30', [0, 1.2, 0]),
      part(cone, '#2f8f4e', [0, 3.2, 0], [0, 0, 0], [2.4, 3.2, 2.4]),
      part(cone, '#36a058', [0, 4.9, 0], [0, 0, 0], [1.85, 2.8, 1.85]),
      part(cone, '#3db062', [0, 6.4, 0], [0, 0, 0], [1.3, 2.4, 1.3]),
    ]);
    const lists = { round: [], blossom: [], fruit: [], pine: [] };
    const tint = () => { const v = R.range(0.85, 1.08); return new THREE.Color(v, R.range(0.9, 1.06), v); };
    const addTree = (type, minT, maxT, sMin = 0.9, sMax = 1.5) => {
      const sp = randSpot(minT, maxT, 3); if (!sp) return;
      const [x, z] = sp;
      lists[type].push({ x, y: heightAt(x, z) - 0.2, z, ry: R.range(0, 6.28), s: R.range(sMin, sMax), c: tint() });
    };
    for (let k = 0; k < 150; k++) addTree('round', 15, 70);
    for (let k = 0; k < 60; k++) addTree('blossom', 15, 60);
    for (let k = 0; k < 45; k++) addTree('fruit', 15, 55);
    for (let k = 0; k < 140; k++) addTree('pine', 30, 140, 1.1, 2.0);
    // dense forest further out
    for (let k = 0; k < 260; k++) {
      const a = R.range(0, Math.PI * 2), r = R.range(250, 420);
      const x = TER.CX + Math.cos(a) * r, z = TER.CZ + Math.sin(a) * r;
      if (!free(x, z, 40, 3)) continue;
      lists[R.next() < 0.7 ? 'pine' : 'round'].push({ x, y: heightAt(x, z) - 0.3, z, ry: R.range(0, 6.28), s: R.range(1.6, 2.8), c: tint() });
    }
    const mat = vcMat({ roughness: 0.8 });
    instanced(roundTree, mat, lists.round, { chunk: 200 });
    instanced(blossomTree, mat, lists.blossom, { chunk: 200 });
    instanced(fruitTree, mat, lists.fruit, { chunk: 200 });
    instanced(pineTree, mat, lists.pine, { chunk: 200 });
  }

  // --- bushes, flowers, grass tufts, rocks
  {
    const sph = new THREE.SphereGeometry(1, 8, 6);
    const ico = new THREE.IcosahedronGeometry(1, 0);
    const bush = mergeParts([
      part(sph, '#46ad3a', [0, 0.6, 0], [0, 0, 0], 1.1),
      part(sph, '#55bd45', [0.9, 0.45, 0.3], [0, 0, 0], 0.8),
      part(sph, '#3fa236', [-0.8, 0.45, -0.2], [0, 0, 0], 0.85),
    ]);
    const bl = [];
    for (let k = 0; k < 170; k++) {
      const sp = randSpot(12.5, 30, 1); if (!sp) continue;
      bl.push({ x: sp[0], y: heightAt(sp[0], sp[1]) - 0.1, z: sp[1], ry: R.range(0, 6), s: R.range(0.8, 1.6) });
    }
    instanced(bush, vcMat({ roughness: 0.85 }), bl, { chunk: 200 });

    // flowers: stems+centres, and petals (tinted per instance)
    const stem = mergeParts([
      part(new THREE.CylinderGeometry(0.035, 0.045, 0.7, 4, 1, true), '#3f9a35', [0, 0.35, 0]),
      part(ico, '#ffd21f', [0, 0.75, 0], [0, 0, 0], 0.1),
    ]);
    const petalParts = [];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      petalParts.push(part(ico, '#ffffff', [Math.cos(a) * 0.17, 0.72, Math.sin(a) * 0.17], [0, -a, 0], [0.15, 0.05, 0.09]));
    }
    const petals = mergeParts(petalParts);
    const fcols = ['#ff5d8f', '#ffe14d', '#ffffff', '#b07bff', '#ff8a3c', '#4fc3ff'].map((h) => new THREE.Color(h));
    const fl = [];
    for (let k = 0; k < 110; k++) {
      const sp = randSpot(11, 45, 0.5); if (!sp) continue;
      const col = R.pick(fcols);
      const n = R.int(5, 12);
      for (let j = 0; j < n; j++) {
        const x = sp[0] + R.range(-3, 3), z = sp[1] + R.range(-3, 3);
        if (trackDist(x, z) < 10.8) continue;
        fl.push({ x, y: heightAt(x, z) - 0.05, z, ry: R.range(0, 6), s: R.range(1.6, 2.6), c: col });
      }
    }
    instanced(stem, vcMat(), fl, { shadow: false, chunk: 150 });
    instanced(petals, vcMat({ roughness: 0.6 }), fl, { shadow: false, chunk: 150 });

    const tuft = mergeParts([
      part(new THREE.ConeGeometry(0.12, 0.9, 4), '#4aa83a', [0, 0.4, 0], [0.2, 0, 0.1]),
      part(new THREE.ConeGeometry(0.1, 0.7, 4), '#5ab845', [0.15, 0.3, 0.05], [-0.1, 0, -0.35]),
      part(new THREE.ConeGeometry(0.1, 0.75, 4), '#3f9b33', [-0.14, 0.32, -0.04], [0.1, 0, 0.4]),
    ]);
    const tl = [];
    for (let k = 0; k < 2000; k++) {
      const sp = randSpot(11, 70, 0.2, 10); if (!sp) continue;
      tl.push({ x: sp[0], y: heightAt(sp[0], sp[1]) - 0.05, z: sp[1], ry: R.range(0, 6), s: R.range(1, 2) });
    }
    instanced(tuft, vcMat({ roughness: 1 }), tl, { shadow: false, chunk: 150 });

    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rl = [];
    for (let k = 0; k < 60; k++) {
      const sp = randSpot(14, 90, 2); if (!sp) continue;
      const s = R.range(0.6, 2.4);
      rl.push({ x: sp[0], y: heightAt(sp[0], sp[1]) + s * 0.2, z: sp[1], rx: R.range(0, 3), ry: R.range(0, 6), s: [s * 1.3, s, s * 1.1], c: new THREE.Color().setHSL(0.6, 0.05, R.range(0.45, 0.62)) });
    }
    instanced(rockGeo, new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), rl, { chunk: 200 });
  }

  // --- giant toadstools as landmarks
  {
    const sph = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    const spots = [];
    for (let k = 0; k < 9; k++) {
      const a = k * 2.2, el = 0.35 + (k % 3) * 0.32;
      spots.push(part(new THREE.SphereGeometry(1, 8, 6), '#ffffff',
        [Math.cos(a) * Math.cos(el) * 2.0, 2.6 + Math.sin(el) * 1.05, Math.sin(a) * Math.cos(el) * 2.0], [0, 0, 0], [0.32, 0.12, 0.32]));
    }
    const mush = mergeParts([
      part(new THREE.CylinderGeometry(0.55, 0.75, 2.8, 14), '#fff3dc', [0, 1.4, 0]),
      part(sph, '#ff3b4e', [0, 2.6, 0], [0, 0, 0], [2.1, 1.15, 2.1]),
      part(new THREE.CircleGeometry(2.05, 20).rotateX(Math.PI / 2), '#f8e6c6', [0, 2.6, 0]),
      ...spots,
    ]);
    const ml = [];
    for (let k = 0; k < 14; k++) {
      const sp = randSpot(14, 26, 3); if (!sp) continue;
      ml.push({ x: sp[0], y: heightAt(sp[0], sp[1]) - 0.1, z: sp[1], ry: R.range(0, 6), s: R.range(1.0, 2.0) });
    }
    instanced(mush, vcMat({ roughness: 0.45 }), ml, { chunk: 200 });
  }

  // --- houses
  {
    const prism = new THREE.CylinderGeometry(1, 1, 1, 3, 1);
    prism.rotateZ(Math.PI / 2); prism.rotateX(Math.PI / 6 + Math.PI);
    const schemes = [
      ['#ffe7a8', '#ff5a5f'], ['#c9f0ff', '#3b82f6'], ['#ffd1e8', '#a855f7'], ['#d9ffd1', '#f97316'], ['#fff', '#14b8a6'],
    ];
    const houseGeo = schemes.map(([wall, roof]) => mergeParts([
      part(roundedBox(6, 4.2, 5.2, 0.2), wall, [0, 2.1, 0]),
      part(prism, roof, [0, 4.9, 0], [0, 0, 0], [3.6, 6.8, 3.8]),
      part(roundedBox(1.3, 2.3, 0.2, 0.1), '#8b5a2b', [0, 1.15, 2.62]),
      part(roundedBox(1.2, 1.2, 0.16, 0.08), '#bfe9ff', [-1.9, 2.5, 2.62]),
      part(roundedBox(1.2, 1.2, 0.16, 0.08), '#bfe9ff', [1.9, 2.5, 2.62]),
      part(roundedBox(1.2, 1.2, 0.16, 0.08), '#bfe9ff', [3.02, 2.5, 0], [0, Math.PI / 2, 0]),
      part(roundedBox(1.2, 1.2, 0.16, 0.08), '#bfe9ff', [-3.02, 2.5, 0], [0, Math.PI / 2, 0]),
      part(roundedBox(0.8, 2.2, 0.8, 0.1), '#b45a3c', [1.6, 6.2, -0.8]),
    ]));
    const spots = [[-20, 58], [12, 64], [44, 60], [78, 52], [196, -40], [200, -95], [-40, -218], [22, -196], [-188, -64], [-184, -136], [-170, 40], [120, 40]];
    spots.forEach(([x, z], k) => {
      if (!free(x, z, 22, 5)) return;
      const m = new THREE.Mesh(houseGeo[k % houseGeo.length], vcMat({ roughness: 0.6 }));
      // face the nearest bit of track
      const q = hash.query(x, z, 200);
      const ang = q.i >= 0 ? Math.atan2(track.px[q.i] - x, track.pz[q.i] - z) : 0;
      m.position.set(x, heightAt(x, z) - 0.2, z);
      m.rotation.y = ang;
      m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
    });
  }

  // --- farm: windmill, barn, sheep, cows
  {
    const wx = -62, wz = -62, wy = heightAt(wx, wz);
    const tower = mergeParts([
      part(new THREE.CylinderGeometry(2.2, 3.4, 12, 12), '#fff6e6', [0, 6, 0]),
      part(new THREE.ConeGeometry(3.0, 3.2, 12), '#e2483d', [0, 13.6, 0]),
      part(roundedBox(1.6, 2.6, 0.3, 0.1), '#8b5a2b', [0, 1.3, 3.15], [-0.08, 0, 0]),
      part(roundedBox(1.1, 1.1, 0.2, 0.1), '#9ad7ff', [0, 7, 2.65], [-0.08, 0, 0]),
    ]);
    const tm = new THREE.Mesh(tower, vcMat({ roughness: 0.6 }));
    tm.position.set(wx, wy - 0.3, wz); tm.castShadow = true; tm.receiveShadow = true;
    // face the start straight so it is visible
    tm.rotation.y = Math.atan2(0 - wx, 0 - wz);
    scene.add(tm);
    const blades = new THREE.Group();
    blades.position.set(0, 11.5, 3.3);
    const bladeGeo = mergeParts([
      part(roundedBox(0.4, 7.5, 0.15, 0.06), '#8b5a2b', [0, 3.9, 0]),
      part(roundedBox(1.7, 6.0, 0.08, 0.05), '#ffffff', [0.95, 4.4, 0.06]),
    ]);
    for (let k = 0; k < 4; k++) {
      const b = new THREE.Mesh(bladeGeo, vcMat({ roughness: 0.6 }));
      b.rotation.z = (k * Math.PI) / 2; b.castShadow = true;
      blades.add(b);
    }
    const hub = new THREE.Mesh(sphere(12), new THREE.MeshStandardMaterial({ color: '#e2483d' }));
    hub.scale.setScalar(0.6);
    blades.add(hub);
    tm.add(blades);
    updaters.push((dt) => { blades.rotation.z -= dt * 0.9; });

    // barn
    const bx = -86, bz = -110;
    const prism = new THREE.CylinderGeometry(1, 1, 1, 3, 1);
    prism.rotateZ(Math.PI / 2); prism.rotateX(Math.PI / 6 + Math.PI);
    const barnParts = [
      part(roundedBox(10, 6.5, 12, 0.25), '#d63a32', [0, 3.25, 0]),
      part(prism, '#5b4636', [0, 7.4, 0], [0, 0, 0], [5.8, 12.6, 6.2]),
      part(roundedBox(4.2, 4.6, 0.25, 0.1), '#ffffff', [0, 2.3, 6.05]),
      part(roundedBox(3.6, 4.0, 0.3, 0.1), '#a32a24', [0, 2.3, 6.1]),
      part(roundedBox(0.35, 5.2, 0.3, 0.1), '#ffffff', [0, 2.3, 6.25], [0, 0, 0.72]),
      part(roundedBox(0.35, 5.2, 0.3, 0.1), '#ffffff', [0, 2.3, 6.25], [0, 0, -0.72]),
      part(roundedBox(1.8, 1.4, 0.25, 0.1), '#fff2b3', [0, 7.2, 6.1]),
    ];
    const barn = new THREE.Mesh(mergeParts(barnParts), vcMat({ roughness: 0.65 }));
    barn.position.set(bx, heightAt(bx, bz) - 0.2, bz);
    barn.rotation.y = Math.atan2(-120 - bx, -96 - bz) + 0.4;
    barn.castShadow = true; barn.receiveShadow = true;
    scene.add(barn);

    // sheep (fluffy!)
    const sph = new THREE.SphereGeometry(1, 8, 6);
    const sheepParts = [];
    for (let k = 0; k < 9; k++) {
      const a = k * 0.7;
      sheepParts.push(part(sph, '#ffffff', [Math.cos(a) * 0.55, 1.15 + Math.sin(k * 1.3) * 0.2, Math.sin(a * 1.3) * 0.75], [0, 0, 0], 0.6));
    }
    sheepParts.push(
      part(sph, '#2b2b33', [0, 1.35, 1.15], [0, 0, 0], [0.38, 0.42, 0.45]),
      part(sph, '#ffffff', [-0.14, 1.48, 1.5], [0, 0, 0], 0.09), part(sph, '#ffffff', [0.14, 1.48, 1.5], [0, 0, 0], 0.09),
      part(sph, '#2b2b33', [-0.4, 1.55, 1.05], [0, 0, 0], [0.22, 0.1, 0.12]), part(sph, '#2b2b33', [0.4, 1.55, 1.05], [0, 0, 0], [0.22, 0.1, 0.12]),
    );
    for (const [lx, lz] of [[-0.35, 0.5], [0.35, 0.5], [-0.35, -0.5], [0.35, -0.5]]) {
      sheepParts.push(part(new THREE.CylinderGeometry(0.1, 0.1, 0.8, 6), '#2b2b33', [lx, 0.4, lz]));
    }
    const sheepGeo = mergeParts(sheepParts);
    const sheep = [];
    for (let k = 0; k < 12; k++) {
      const x = -66 + R.range(-14, 14), z = -88 + R.range(-12, 12);
      sheep.push({ x, y: heightAt(x, z), z, ry: R.range(0, 6.28), s: R.range(0.9, 1.15), ph: R.range(0, 6) });
    }
    const sheepMesh = instanced(sheepGeo, vcMat({ roughness: 0.95 }), sheep);
    // cows
    const cowParts = [
      part(roundedBox(1.4, 1.2, 2.4, 0.35), '#ffffff', [0, 1.5, 0]),
      part(sph, '#26262e', [0.5, 1.8, 0.4], [0, 0, 0], [0.25, 0.35, 0.45]),
      part(sph, '#26262e', [-0.55, 1.4, -0.5], [0, 0, 0], [0.2, 0.4, 0.5]),
      part(sph, '#26262e', [0.2, 2.05, -0.6], [0, 0, 0], [0.45, 0.12, 0.4]),
      part(roundedBox(0.9, 0.9, 1.0, 0.3), '#ffffff', [0, 2.0, 1.55]),
      part(roundedBox(0.8, 0.5, 0.4, 0.18), '#ffb3c4', [0, 1.75, 2.08]),
      part(sph, '#ffffff', [-0.24, 2.25, 2.02], [0, 0, 0], 0.13), part(sph, '#ffffff', [0.24, 2.25, 2.02], [0, 0, 0], 0.13),
      part(sph, '#111111', [-0.24, 2.25, 2.12], [0, 0, 0], 0.07), part(sph, '#111111', [0.24, 2.25, 2.12], [0, 0, 0], 0.07),
      part(new THREE.ConeGeometry(0.1, 0.35, 6), '#fff2b3', [-0.38, 2.55, 1.5], [0, 0, 0.5]),
      part(new THREE.ConeGeometry(0.1, 0.35, 6), '#fff2b3', [0.38, 2.55, 1.5], [0, 0, -0.5]),
    ];
    for (const [lx, lz] of [[-0.45, 0.8], [0.45, 0.8], [-0.45, -0.8], [0.45, -0.8]]) {
      cowParts.push(part(new THREE.CylinderGeometry(0.16, 0.16, 1.0, 6), '#ffffff', [lx, 0.5, lz]));
    }
    const cows = [];
    for (let k = 0; k < 5; k++) {
      const x = -42 + R.range(-10, 10), z = -118 + R.range(-8, 8);
      if (!free(x, z, 22, 2)) continue;
      cows.push({ x, y: heightAt(x, z), z, ry: R.range(0, 6.28), s: 1.1, ph: R.range(0, 6) });
    }
    instanced(mergeParts(cowParts), vcMat({ roughness: 0.8 }), cows);
    // animate sheep gently bobbing
    const o = new THREE.Object3D();
    updaters.push((dt, t) => {
      sheep.forEach((sh, k) => {
        o.position.set(sh.x, sh.y + Math.max(0, Math.sin(t * 3 + sh.ph)) * 0.25, sh.z);
        o.rotation.set(0, sh.ry + Math.sin(t * 0.4 + sh.ph) * 0.4, 0);
        o.scale.setScalar(sh.s);
        o.updateMatrix(); sheepMesh.setMatrixAt(k, o.matrix);
      });
      sheepMesh.instanceMatrix.needsUpdate = true;
    });
  }

  // --- lake, lily pads, ducks
  {
    const water = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r + 9, 64),
      new THREE.MeshStandardMaterial({ color: '#33b5ff', roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.86, normalMap: TX.waterNormalTexture() }));
    water.material.normalMap.repeat.set(6, 6);
    water.material.normalScale.set(0.35, 0.35);
    water.rotation.x = -Math.PI / 2;
    water.position.set(LAKE.x, -1.0, LAKE.z);
    water.receiveShadow = true;
    scene.add(water);
    updaters.push((dt) => { water.material.normalMap.offset.x += dt * 0.02; water.material.normalMap.offset.y += dt * 0.012; });
    const pads = [];
    for (let k = 0; k < 16; k++) {
      const a = R.range(0, 6.28), r = R.range(4, LAKE.r - 4);
      pads.push({ x: LAKE.x + Math.cos(a) * r, y: -0.95, z: LAKE.z + Math.sin(a) * r, ry: R.range(0, 6), s: [R.range(0.8, 1.5), 1, R.range(0.8, 1.5)] });
    }
    instanced(new THREE.CylinderGeometry(1, 1, 0.06, 14, 1, false, 0.3, Math.PI * 1.8), new THREE.MeshStandardMaterial({ color: '#3fae3a', roughness: 0.5 }), pads, { shadow: false });
    const sph = new THREE.SphereGeometry(1, 12, 9);
    const duckGeo = mergeParts([
      part(sph, '#ffd21f', [0, 0.35, 0], [0, 0, 0], [0.55, 0.42, 0.75]),
      part(sph, '#ffd21f', [0, 0.65, 0.2], [0, 0, 0], [0.12, 0.2, 0.5]),
      part(sph, '#ffd21f', [0, 0.95, 0.5], [0, 0, 0], 0.33),
      part(sph, '#ff8a1f', [0, 0.9, 0.85], [0, 0, 0], [0.16, 0.07, 0.2]),
      part(sph, '#111', [-0.17, 1.05, 0.72], [0, 0, 0], 0.06), part(sph, '#111', [0.17, 1.05, 0.72], [0, 0, 0], 0.06),
    ]);
    const ducks = Array.from({ length: 7 }, (_, k) => ({ r: 6 + k * 2.4, a: R.range(0, 6.28), sp: R.range(0.08, 0.2) * (k % 2 ? 1 : -1) }));
    const dm = new THREE.InstancedMesh(duckGeo, vcMat({ roughness: 0.4 }), ducks.length);
    dm.castShadow = true;
    scene.add(dm);
    const o = new THREE.Object3D();
    updaters.push((dt, t) => {
      ducks.forEach((d, k) => {
        d.a += d.sp * dt;
        o.position.set(LAKE.x + Math.cos(d.a) * d.r, -1.05 + Math.sin(t * 2 + k) * 0.06, LAKE.z + Math.sin(d.a) * d.r);
        o.rotation.set(0, -d.a + (d.sp > 0 ? 0 : Math.PI), Math.sin(t * 2 + k) * 0.08);
        o.scale.setScalar(1.4);
        o.updateMatrix(); dm.setMatrixAt(k, o.matrix);
      });
      dm.instanceMatrix.needsUpdate = true;
    });
  }

  // --- grandstand with cheering blobs
  const crowd = (() => {
    const p = track.pointAt(30, 0, {});
    const g = new THREE.Group();
    g.position.set(p.x, p.y, p.z);
    g.rotation.y = p.ang;
    // the stand sits on the right of the start straight (local -X), rows going back
    const sp2 = [];
    for (let k = 0; k < 4; k++) {
      const h = 1.0 + k * 1.1;
      sp2.push(part(roundedBox(2.4, h, 32, 0.15), k % 2 ? '#3fb8ff' : '#ffffff', [-(HALF_W + 6 + k * 2.4), h / 2 - 0.2, 0]));
    }
    sp2.push(part(roundedBox(0.4, 7, 32, 0.15), '#ff5a7a', [-(HALF_W + 6 + 4 * 2.4) + 1, 3.3, 0]));
    const standMesh = new THREE.Mesh(mergeParts(sp2), vcMat({ roughness: 0.6 }));
    standMesh.castShadow = true; standMesh.receiveShadow = true;
    g.add(standMesh);
    // canopy
    const canopy = new THREE.Mesh(roundedBox(11, 0.4, 34, 0.2), new THREE.MeshStandardMaterial({ color: '#ff5a7a', roughness: 0.5 }));
    canopy.position.set(-(HALF_W + 9.5), 8.2, 0); canopy.rotation.z = 0.12; canopy.castShadow = true;
    g.add(canopy);
    scene.add(g);
    // blobs
    const blobs = [];
    const bcols = ['#ff5d73', '#ffa53b', '#ffe14d', '#6fdc5c', '#43c6ff', '#8a7dff', '#ff7ad9', '#ffffff'];
    for (let k = 0; k < 4; k++) for (let j = 0; j < 11; j++) {
      blobs.push({ lat: -(HALF_W + 6 + k * 2.4), y: 1.0 + k * 1.1 - 0.2, z: -14 + j * 2.8 + (k % 2) * 1.2 + R.range(-0.3, 0.3), c: new THREE.Color(R.pick(bcols)), ph: R.range(0, 6), s: R.range(0.75, 1.0) });
    }
    const bodyM = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ roughness: 0.4 }), blobs.length);
    const eyeM = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 }), blobs.length * 2);
    const pupM = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: '#111122', roughness: 0.3 }), blobs.length * 2);
    blobs.forEach((b, k) => bodyM.setColorAt(k, b.c));
    bodyM.castShadow = true;
    g.add(bodyM); g.add(eyeM); g.add(pupM);
    const o = new THREE.Object3D();
    let excite = 0.3;
    updaters.push((dt, t) => {
      blobs.forEach((b, k) => {
        const jump = Math.max(0, Math.sin(t * (5 + excite * 4) + b.ph)) * (0.25 + excite * 1.0);
        const y = b.y + 0.7 * b.s + jump;
        o.position.set(b.lat, y, b.z); o.rotation.set(0, Math.PI / 2, 0);
        const sq = 1 + Math.sin(t * 10 + b.ph) * 0.05;
        o.scale.set(0.75 * b.s, 0.8 * b.s * sq, 0.75 * b.s);
        o.updateMatrix(); bodyM.setMatrixAt(k, o.matrix);
        for (let e = 0; e < 2; e++) {
          const ez = (e ? 0.25 : -0.25) * b.s;
          o.position.set(b.lat + 0.62 * b.s, y + 0.25 * b.s, b.z + ez); o.scale.setScalar(0.2 * b.s); o.updateMatrix(); eyeM.setMatrixAt(k * 2 + e, o.matrix);
          o.position.set(b.lat + 0.78 * b.s, y + 0.25 * b.s, b.z + ez); o.scale.setScalar(0.1 * b.s); o.updateMatrix(); pupM.setMatrixAt(k * 2 + e, o.matrix);
        }
      });
      bodyM.instanceMatrix.needsUpdate = eyeM.instanceMatrix.needsUpdate = pupM.instanceMatrix.needsUpdate = true;
    });
    return { setExcite(v) { excite = v; } };
  })();

  // --- balloon bunches near the start
  {
    const bl = [];
    const bcols = ['#ff4b5c', '#ffd23f', '#3fb8ff', '#59d65a', '#ff7ad9', '#a066ff', '#ff9a3c'].map((c2) => new THREE.Color(c2));
    for (const s of [-6, 6, 40, 120, 260, 420, 600, 720]) {
      for (const side of [-1, 1]) {
        const p = track.pointAt(s, side * (HALF_W + 4.5), {});
        for (let k = 0; k < 7; k++) {
          bl.push({ x: p.x + R.range(-1.2, 1.2), y: p.y + 6 + R.range(-0.8, 1.6), z: p.z + R.range(-1.2, 1.2), base: 0, c: R.pick(bcols), ph: R.range(0, 6) });
        }
      }
    }
    const bm = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial({ roughness: 0.15, metalness: 0.0 }), bl.length);
    bl.forEach((b, k) => bm.setColorAt(k, b.c));
    bm.castShadow = true;
    scene.add(bm);
    const o = new THREE.Object3D();
    updaters.push((dt, t) => {
      bl.forEach((b, k) => {
        o.position.set(b.x + Math.sin(t * 0.8 + b.ph) * 0.2, b.y + Math.sin(t * 1.3 + b.ph) * 0.3, b.z);
        o.scale.set(0.8, 1.0, 0.8);
        o.rotation.set(0, 0, Math.sin(t + b.ph) * 0.1);
        o.updateMatrix(); bm.setMatrixAt(k, o.matrix);
      });
      bm.instanceMatrix.needsUpdate = true;
    });
  }

  // --- hot air balloons
  {
    const env = new THREE.SphereGeometry(1, 24, 18);
    const sets = [['#ff4b5c', '#ffd23f'], ['#3fb8ff', '#ffffff'], ['#59d65a', '#ff7ad9'], ['#a066ff', '#ffe14d']];
    const balloons = sets.map(([c1, c2], k) => {
      const g = env.clone();
      const p = g.attributes.position;
      const col = new Float32Array(p.count * 3);
      const C1 = new THREE.Color(c1), C2 = new THREE.Color(c2);
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getZ(i), p.getX(i));
        const cc = Math.floor(((a + Math.PI) / (Math.PI * 2)) * 12) % 2 ? C1 : C2;
        col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
        // teardrop shape
        const y = p.getY(i);
        const sx = y < 0 ? 1 + y * 0.45 : 1;
        p.setX(i, p.getX(i) * sx); p.setZ(i, p.getZ(i) * sx);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.scale(5, 6, 5);
      g.computeVertexNormals();
      const geo = mergeParts([
        { geo: g, color: new THREE.Color('#ffffff'), matrix: null },
        part(roundedBox(1.8, 1.4, 1.8, 0.2), '#a8743f', [0, -9.6, 0]),
        part(new THREE.CylinderGeometry(0.05, 0.05, 4.2, 4), '#5b4636', [0.8, -7.4, 0.8]),
        part(new THREE.CylinderGeometry(0.05, 0.05, 4.2, 4), '#5b4636', [-0.8, -7.4, 0.8]),
        part(new THREE.CylinderGeometry(0.05, 0.05, 4.2, 4), '#5b4636', [0.8, -7.4, -0.8]),
        part(new THREE.CylinderGeometry(0.05, 0.05, 4.2, 4), '#5b4636', [-0.8, -7.4, -0.8]),
      ]);
      // restore stripe colours for the envelope (mergeParts paints white)
      const cAttr = geo.attributes.color;
      for (let i = 0; i < p.count; i++) cAttr.setXYZ(i, col[i * 3], col[i * 3 + 1], col[i * 3 + 2]);
      const m = new THREE.Mesh(geo, vcMat({ roughness: 0.5 }));
      const a = (k / sets.length) * Math.PI * 2 + 0.6;
      const r = 120 + k * 35;
      m.userData = { a, r, h: 45 + k * 12, sp: 0.02 + k * 0.006 };
      m.castShadow = false;
      scene.add(m);
      return m;
    });
    updaters.push((dt, t) => {
      for (const m of balloons) {
        const u = m.userData; u.a += u.sp * dt;
        m.position.set(TER.CX + Math.cos(u.a) * u.r, u.h + Math.sin(t * 0.5 + u.r) * 2, TER.CZ + Math.sin(u.a) * u.r);
      }
    });
  }

  // --- clouds (instanced puffs)
  {
    const puffs = [];
    for (let k = 0; k < 26; k++) {
      const a = R.range(0, Math.PI * 2), r = R.range(150, 700);
      const cx = TER.CX + Math.cos(a) * r, cz = TER.CZ + Math.sin(a) * r, cy = R.range(85, 150);
      const n = R.int(5, 9), sc = R.range(7, 14);
      for (let j = 0; j < n; j++) {
        puffs.push({ x: cx + (j - n / 2) * sc * 0.9 + R.range(-3, 3), y: cy + R.range(-2, 4) + Math.sin((j / n) * Math.PI) * sc * 0.6, z: cz + R.range(-sc, sc) * 0.6, s: sc * R.range(0.7, 1.3) * (0.6 + Math.sin((j / n) * Math.PI) * 0.6) });
      }
    }
    const cm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#c9e6ff', emissiveIntensity: 0.45, fog: false }), puffs.length);
    cm.frustumCulled = false;
    scene.add(cm);
    const o = new THREE.Object3D();
    let drift = 0;
    const write = () => {
      puffs.forEach((p, k) => {
        let x = p.x + drift;
        if (x > 800) x -= 1600;
        o.position.set(x, p.y, p.z); o.scale.set(p.s, p.s * 0.7, p.s); o.updateMatrix();
        cm.setMatrixAt(k, o.matrix);
      });
      cm.instanceMatrix.needsUpdate = true;
    };
    write();
    let acc = 0;
    updaters.push((dt) => { drift += dt * 1.5; acc += dt; if (acc > 0.25) { acc = 0; write(); } });
  }

  // --- mountains ring (pre-hazed colours, no fog)
  {
    const parts = [];
    const cone = new THREE.ConeGeometry(1, 1, 9, 1);
    for (let k = 0; k < 26; k++) {
      const a = (k / 26) * Math.PI * 2 + R.range(-0.08, 0.08);
      const r = R.range(620, 720);
      const h = R.range(140, 280), w = R.range(110, 180);
      const x = TER.CX + Math.cos(a) * r, z = TER.CZ + Math.sin(a) * r;
      const col = new THREE.Color().setHSL(R.range(0.55, 0.62), 0.35, R.range(0.6, 0.7));
      parts.push(part(cone, col, [x, h / 2 + 20, z], [0, R.range(0, 6), 0], [w, h, w]));
      parts.push(part(cone, '#f6fbff', [x, h + 20 - h * 0.15, z], [0, R.range(0, 6), 0], [w * 0.31, h * 0.3, w * 0.31]));
    }
    const mm = new THREE.Mesh(mergeParts(parts), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, fog: false, emissive: '#7f9fd0', emissiveIntensity: 0.25 }));
    scene.add(mm);
  }

  // --- corner chevron signs
  {
    const tex = TX.decal(256, 128, (g) => {
      g.fillStyle = '#ffffff'; TX.roundRect(g, 0, 0, 256, 128, 22); g.fill();
      g.fillStyle = '#ff3b4e';
      for (let k = 0; k < 3; k++) {
        const x = 50 + k * 70;
        g.beginPath(); g.moveTo(x, 20); g.lineTo(x + 40, 64); g.lineTo(x, 108); g.lineTo(x - 22, 108); g.lineTo(x + 18, 64); g.lineTo(x - 22, 20); g.closePath(); g.fill();
      }
    });
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, side: THREE.DoubleSide });
    const list = [];
    for (let i = 0; i < N; i += 22) {
      const cv = track.curv[i];
      if (Math.abs(cv) < 0.026) continue;
      // outside of the bend
      const side = cv > 0 ? -1 : 1;
      const lat = side * (HALF_W + 4);
      const x = track.px[i] - track.tz[i] * lat, z = track.pz[i] + track.tx[i] * lat;
      list.push({ x, y: track.py[i] + 1.7, z, ry: track.ang[i] + Math.PI, s: [side > 0 ? -1 : 1, 1, 1] });
    }
    const geo = new THREE.PlaneGeometry(3.2, 1.6);
    instanced(geo, mat, list);
    const posts = list.map((l) => ({ x: l.x, y: l.y - 1.0, z: l.z }));
    instanced(new THREE.CylinderGeometry(0.1, 0.1, 2, 6), new THREE.MeshStandardMaterial({ color: '#dddddd' }), posts);
  }

  return {
    track, heightAt, trackDist, startLights, sun, sky, crowd,
    update(dt, t, camera, focus) {
      sky.position.copy(camera.position);
      if (focus) {
        sun.position.set(focus.x + SUN_DIR.x * 120, focus.y + SUN_DIR.y * 120, focus.z + SUN_DIR.z * 120);
        sun.target.position.set(focus.x, focus.y, focus.z);
      }
      for (const u of updaters) u(dt, t);
    },
  };
}

// ---------------------------------------------------------------- Stars
export class Stars {
  constructor(scene, track) {
    this.track = track;
    const L = track.length;
    const list = [];
    const add = (s, lat, yOff = 1.4) => {
      const p = track.pointAt(s, lat, {});
      list.push({ s: track.wrapS(s), lat, x: p.x, y: p.y + yOff, z: p.z, got: false, pop: 0, ph: Math.random() * 6 });
    };
    const nearRamp = (s) => track.ramps.some((r) => { const d = track.sDelta(r.s, s); return d > -26 && d < r.len + 30; });
    let k = 0;
    for (let s = 24; s < L - 20; s += 32) {
      if (nearRamp(s) || nearRamp(s + 12)) continue;
      const pat = k++ % 4;
      const base = [-4.2, 0, 4.2][k % 3];
      if (pat === 0) for (let j = 0; j < 5; j++) add(s + j * 3, base);
      else if (pat === 1) for (let j = 0; j < 6; j++) add(s + j * 2.8, Math.sin(j * 1.1) * 4.5);
      else if (pat === 2) for (let j = 0; j < 5; j++) add(s + j * 3, -5 + j * 2.5);
      else for (const l of [-4.5, 0, 4.5]) add(s + 4, l);
    }
    // arcs of stars over the jumps
    for (const r of track.ramps) {
      const v = 30, vy = v * (r.h / r.len) + 4.5, g = 32;
      for (let j = 1; j <= 6; j++) {
        const t = j * 0.1;
        add(r.s + r.len + v * t, 0, r.h + vy * t - 0.5 * g * t * t + 1.1);
      }
    }
    this.list = list;
    this.mesh = new THREE.InstancedMesh(starGeo(), new THREE.MeshStandardMaterial({
      color: '#ffd21f', emissive: '#ffb300', emissiveIntensity: 0.55, metalness: 0.35, roughness: 0.25,
    }), list.length);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.o = new THREE.Object3D();
  }
  reset() { for (const st of this.list) { st.got = false; st.pop = 0; } }
  update(dt, t) {
    const o = this.o;
    this.list.forEach((st, k) => {
      let sc = 0.75;
      if (st.got) { st.pop = Math.min(1, st.pop + dt * 5); sc = st.pop < 1 ? 0.75 * (1 + st.pop * 0.8) * (1 - st.pop) : 0; }
      o.position.set(st.x, st.y + Math.sin(t * 3 + st.ph) * 0.18 + (st.got ? st.pop * 1.5 : 0), st.z);
      o.rotation.set(0, t * 2.5 + st.ph, 0);
      o.scale.setScalar(sc);
      o.updateMatrix();
      this.mesh.setMatrixAt(k, o.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  // returns list of stars collected by a body at (x,y,z) near track pos s
  collect(x, y, z, s, radius = 2.7) {
    const got = [];
    for (const st of this.list) {
      if (st.got) continue;
      const ds = this.track.sDelta(s, st.s);
      if (ds < -6 || ds > 6) continue;
      if ((st.x - x) ** 2 + (st.y - y) ** 2 + (st.z - z) ** 2 < radius * radius) { st.got = true; st.pop = 0; got.push(st); }
    }
    return got;
  }
}
