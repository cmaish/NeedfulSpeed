// The racing world: track maths, sky, lighting, terrain and the shared
// race furniture. Each theme (themes.js) supplies a track layout, a palette
// and its own scenery through `decorate(W)`.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, wrapAngle, fbm, noise2, Rand } from './util.js';
import * as TX from './textures.js';
import { mergeParts, part, roundedBox, sphere, cyl } from './geo.js';

export const ROAD_W = 16;
export const HALF_W = ROAD_W / 2;
export const SUN_DIR = new THREE.Vector3(-0.45, 0.78, 0.42).normalize();

// ---------------------------------------------------------------- Track
export class Track {
  constructor(points) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])), true, 'centripetal');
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
    this.ramps = []; this.boosts = []; this.tunnels = [];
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
  inTunnel(s, pad = 0) {
    for (const t of this.tunnels) { const d = this.sDelta(t.s0, s); if (d >= -pad && d <= t.s1 - t.s0 + pad) return true; }
    return false;
  }
  // is s within `pad` metres of any ramp, boost pad or tunnel?
  busy(s, pad) {
    for (const r of this.ramps) { const d = this.sDelta(r.s, s); if (d > -pad && d < r.len + pad) return true; }
    for (const b of this.boosts) if (Math.abs(this.sDelta(b.s, s)) < pad) return true;
    return this.inTunnel(s, pad);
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
  col += sunCol * (pow(sd, 1200.0) * 9.0 + pow(sd, 60.0) * 0.45 + pow(sd, 6.0) * 0.12);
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

export function makeEnvironment(renderer, theme) {
  const envScene = new THREE.Scene();
  envScene.add(makeSky(50, theme.sky));
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 32), new THREE.MeshBasicMaterial({ color: theme.envGround }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -4;
  envScene.add(ground);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.6, 4.8) }));
  sun.position.copy(SUN_DIR).multiplyScalar(40);
  envScene.add(sun);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(envScene, 0.02);
  pm.dispose();
  envScene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return rt.texture;
}

// ---------------------------------------------------------------- wind sway for plants
const windTime = { value: 0 };
export function tickWind(t) { windTime.value = t; }
export function addWind(mat, amp = 0.03, base = 1.5, freq = 1.6) {
  const params = new THREE.Vector3(amp, base, freq);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWindTime = windTime;
    sh.uniforms.uWind = { value: params };
    sh.vertexShader = 'uniform float uWindTime;\nuniform vec3 uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 wIp = vec3(0.0);
      #ifdef USE_INSTANCING
        wIp = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #endif
      float wH = max(0.0, position.y - uWind.y);
      float wPh = uWindTime * uWind.z + wIp.x * 0.13 + wIp.z * 0.11;
      transformed.x += sin(wPh) * wH * uWind.x;
      transformed.z += cos(wPh * 0.83 + 1.3) * wH * uWind.x * 0.7;`);
  };
  return mat;
}

// ---------------------------------------------------------------- World
export function buildWorld(renderer, scene, theme, quality) {
  const group = new THREE.Group();
  scene.add(group);
  const add = (o) => { group.add(o); return o; };
  const track = new Track(theme.track);
  track.ramps = theme.ramps.map((s) => ({ s, len: 9, h: 1.7 }));
  track.boosts = theme.boosts.map((s) => ({ s, len: 7, halfW: HALF_W - 0.3, lat: 0 }));
  track.tunnels = theme.tunnel ? [{ s0: theme.tunnel[0], s1: theme.tunnel[1] }] : [];
  const hash = new TrackHash(track);
  const R = new Rand(theme.seed || 2024);
  const L = track.length, N = track.N;
  const updaters = [];
  TX.setMaxAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));

  // --- size of the circuit, inside/outside test
  let cx = 0, cz = 0, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < N; i++) {
    cx += track.px[i]; cz += track.pz[i];
    minX = Math.min(minX, track.px[i]); maxX = Math.max(maxX, track.px[i]);
    minZ = Math.min(minZ, track.pz[i]); maxZ = Math.max(maxZ, track.pz[i]);
  }
  cx /= N; cz /= N;
  let avgR = 0;
  for (let i = 0; i < N; i++) avgR += Math.hypot(track.px[i] - cx, track.pz[i] - cz);
  avgR /= N;
  const TER = { S: 1400, RES: 240, CX: cx, CZ: cz };
  const poly = [];
  for (let i = 0; i < N; i += 6) poly.push([track.px[i], track.pz[i]]);
  const inside = (x, z) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i], [xj, zj] = poly[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };

  // --- lake in the roomiest part of the infield
  let lake = null;
  if (theme.water) {
    let best = 0, bx = cx, bz = cz;
    for (let x = minX; x <= maxX; x += 6) for (let z = minZ; z <= maxZ; z += 6) {
      if (!inside(x, z)) continue;
      const d = hash.query(x, z, 200).d;
      if (d > best) { best = d; bx = x; bz = z; }
    }
    lake = { x: bx, z: bz, r: clamp(best - 24, 12, 28) };
  }

  // --- sky, fog, lights
  const sky = add(makeSky(1800, theme.sky));
  scene.fog = new THREE.Fog(theme.sky.fog, theme.fogNear ?? 180, theme.fogFar ?? 1100);
  scene.background = new THREE.Color(theme.sky.mid);
  add(new THREE.HemisphereLight(theme.hemi[0], theme.hemi[1], theme.hemi[2]));
  const sun = new THREE.DirectionalLight(theme.sun[0], theme.sun[1]);
  sun.position.copy(SUN_DIR).multiplyScalar(120);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 10, far: 320 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  add(sun); add(sun.target);

  // --- natural terrain height
  const hills = theme.hills || { amp: 22, rim: 80 };
  const natural = (x, z) => {
    const r = Math.hypot(x - cx, z - cz);
    let h = fbm(x * 0.0075 + 3.1, z * 0.0075 - 1.7, 4) * hills.amp + 4;
    h += Math.abs(fbm(x * 0.021, z * 0.021, 3)) * hills.amp * 0.22;
    h += smoothstep(300, 640, r) * hills.rim;
    const infield = smoothstep(avgR * 1.05, avgR * 0.45, r);
    return lerp(h, h * 0.3 + 1.2, infield);
  };

  // --- terrain mesh
  const { S, RES } = TER;
  const cell = S / RES;
  const heights = new Float32Array((RES + 1) * (RES + 1));
  if (!theme.space) {
  const tg = new THREE.PlaneGeometry(S, S, RES, RES);
  tg.rotateX(-Math.PI / 2);
  tg.translate(TER.CX, 0, TER.CZ);
  const tp = tg.attributes.position;
  const tcol = new Float32Array(tp.count * 3);
  const G = theme.ground;
  const cA = new THREE.Color(G.a), cB = new THREE.Color(G.b), cHigh = new THREE.Color(G.high);
  const cShoulder = new THREE.Color(G.shoulder), cShore = new THREE.Color(G.shore), c = new THREE.Color();
  for (let vi = 0; vi < tp.count; vi++) {
    const x = tp.getX(vi), z = tp.getZ(vi);
    const q = hash.query(x, z, 46);
    let h = natural(x, z);
    let shoulder = 0;
    if (q.d < 46) {
      const ty = track.py[q.i] - 0.35;
      h = lerp(ty, h, smoothstep(HALF_W + 3.5, HALF_W + 32, q.d));
      shoulder = smoothstep(HALF_W + 5.5, HALF_W + 3, q.d);
    }
    let dl = Infinity;
    if (lake) {
      dl = Math.hypot(x - lake.x, z - lake.z) + noise2(x * 0.08, z * 0.08) * 4;
      if (dl < lake.r + 12) h = lerp(h, -3.6, smoothstep(lake.r + 12, lake.r - 3, dl));
    }
    heights[vi] = h;
    tp.setY(vi, h);
    const mixN = fbm(x * 0.025, z * 0.025, 3) * (G.patchy ? 4 : 1.6) + 0.5;
    c.copy(cA).lerp(cB, clamp(mixN, 0, 1));
    c.lerp(cHigh, smoothstep(22, 60, h) * 0.75);
    if (lake) c.lerp(cShore, smoothstep(lake.r + 7, lake.r + 1, dl));
    c.lerp(cShoulder, shoulder);
    tcol[vi * 3] = c.r; tcol[vi * 3 + 1] = c.g; tcol[vi * 3 + 2] = c.b;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
  tg.computeVertexNormals();
  const detail = TX.grassTexture();
  detail.repeat.set(S / 7, S / 7);
  const terrain = add(new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, roughness: G.rough ?? 1, metalness: 0 })));
  terrain.receiveShadow = true;
  }

  const heightAt = theme.space ? () => -1e4 : (x, z) => {
    const fx = clamp((x - (TER.CX - S / 2)) / cell, 0, RES - 1e-3), fz = clamp((z - (TER.CZ - S / 2)) / cell, 0, RES - 1e-3);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = heights[j * (RES + 1) + i], b = heights[j * (RES + 1) + i + 1];
    const c2 = heights[(j + 1) * (RES + 1) + i], d = heights[(j + 1) * (RES + 1) + i + 1];
    return lerp(lerp(a, b, u), lerp(c2, d, u), v);
  };
  const trackDist = (x, z) => hash.query(x, z, 60).d;
  // ground under a loose object: the road surface on the road, terrain elsewhere
  const groundAt = (x, z) => {
    const q = hash.query(x, z, 14);
    if (q.i >= 0) {
      const dx = x - track.px[q.i], dz = z - track.pz[q.i];
      const lat = Math.abs(-dx * track.tz[q.i] + dz * track.tx[q.i]);
      if (lat < HALF_W + 0.8) return track.py[q.i] + 0.02;
    }
    return heightAt(x, z);
  };

  // --- road ribbon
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
      if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const roadTex = TX.roadTexture(theme.road);
    const road = add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.92, metalness: 0, envMapIntensity: 0.35 })));
    if (theme.road.glow) Object.assign(road.material, { emissive: new THREE.Color('#ffffff'), emissiveMap: roadTex, emissiveIntensity: theme.road.glow });
    road.receiveShadow = true;
  }

  // --- curbs (raised stripes with a skirt down to the ground)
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
          if (side > 0) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
      base += (N + 1) * 4;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const curbTex = TX.curbTexture(...theme.curb);
    const curb = add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.6 })));
    if (theme.edgeGlow) Object.assign(curb.material, { emissive: new THREE.Color('#ffffff'), emissiveMap: curbTex, emissiveIntensity: theme.edgeGlow });
    curb.receiveShadow = true;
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
        const bx = track.px[k] + rx * lat, bz = track.pz[k] + rz * lat, by = track.py[k] + 0.42;
        for (let a = 0; a <= SEG; a++) {
          const th = (a / SEG) * Math.PI * 2;
          const nx = Math.cos(th) * rx, nz = Math.cos(th) * rz, ny = Math.sin(th);
          pos.push(bx + nx * RAD, by + ny * RAD * 0.85, bz + nz * RAD);
          nor.push(nx, ny, nz);
          uv.push((r * step * track.spacing) / 8, a / SEG);
        }
        if (r < rings) for (let a = 0; a < SEG; a++) {
          const i0 = base + r * (SEG + 1) + a, i1 = i0 + SEG + 1;
          idx.push(i0, i1, i0 + 1, i0 + 1, i1, i1 + 1);
        }
      }
      base += (rings + 1) * (SEG + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const bumpTex = TX.bumperTexture(theme.bumper);
    const bump = add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: bumpTex, roughness: 0.3, metalness: 0 })));
    if (theme.edgeGlow) Object.assign(bump.material, { emissive: new THREE.Color('#ffffff'), emissiveMap: bumpTex, emissiveIntensity: theme.edgeGlow * 1.4 });
    bump.castShadow = true; bump.receiveShadow = true;
  }

  const tmpP = {};
  const placeOnTrack = (obj, s, lat = 0, yOff = 0) => {
    track.pointAt(s, lat, tmpP);
    obj.position.set(tmpP.x, tmpP.y + yOff, tmpP.z);
    obj.rotation.set(0, tmpP.ang, 0);
    return obj;
  };

  // --- start / finish line
  {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, 2.6), new THREE.MeshStandardMaterial({ map: TX.checkerTexture(16, 2), roughness: 0.6 }));
    m.geometry.rotateX(-Math.PI / 2);
    placeOnTrack(m, 0, 0, 0.045);
    m.receiveShadow = true;
    add(m);
  }

  // --- rainbow arch over the start with the countdown lights
  const startLights = (() => {
    const g = new THREE.Group();
    placeOnTrack(g, 0, 0, 0);
    const cols = ['#ff4b5c', '#ff9a3c', '#ffe14d', '#59d65a', '#3fb8ff', '#6b6bff', '#c86bff'];
    cols.forEach((col, i) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(15.6 - i * 0.66, 0.36, 12, 72, Math.PI),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, emissive: col, emissiveIntensity: 0.35 }));
      m.castShadow = true;
      g.add(m);
    });
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, emissive: '#dfefff', emissiveIntensity: 0.25 });
    for (const sx of [-1, 1]) for (let k = 0; k < 6; k++) {
      const m = new THREE.Mesh(sphere(16), cloudMat);
      const s = 1.4 + (k % 3) * 0.5;
      m.scale.set(s, s * 0.8, s);
      m.position.set(sx * (13.6 + Math.cos(k * 1.7) * 2.2), 0.6 + (k % 2) * 0.8, Math.sin(k * 2.3) * 1.6);
      g.add(m);
    }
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
    add(g);
    return {
      set(n) {
        lights.forEach((m, i) => {
          if (n === 4) { m.color.set('#3dff6a'); m.emissive.set('#2bff5a'); m.emissiveIntensity = 6; }
          else if (i < n) { m.color.set('#ff3344'); m.emissive.set('#ff2233'); m.emissiveIntensity = 6; }
          else { m.color.set('#333'); m.emissive.set('#000'); m.emissiveIntensity = 0; }
        });
      },
    };
  })();
  startLights.set(0);

  // --- boost pads (glowing, scrolling chevrons)
  const boostTex = TX.boostTexture();
  boostTex.repeat.set(1, 1.4);
  const boostMat = new THREE.MeshBasicMaterial({ map: boostTex, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  boostMat.color.setScalar(2.2);
  for (const b of track.boosts) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(b.halfW * 2, b.len), boostMat);
    m.geometry.rotateX(-Math.PI / 2);
    placeOnTrack(m, b.s, b.lat, 0.05);
    add(m);
  }
  updaters.push((dt) => { boostTex.offset.y -= dt * 1.8; });

  // --- jump ramps
  {
    const topMat = new THREE.MeshStandardMaterial({ map: TX.rampTexture(), roughness: 0.5, side: THREE.DoubleSide });
    const sideMat = new THREE.MeshStandardMaterial({ color: theme.rampSide || '#ff8a1f', roughness: 0.5, side: THREE.DoubleSide });
    for (const r of track.ramps) {
      const w = ROAD_W + 0.6, h = r.h, len = r.len;
      const A = [-w / 2, 0, 0], B = [w / 2, 0, 0], C = [w / 2, h, len], D = [-w / 2, h, len];
      const C2 = [w / 2, 0, len], D2 = [-w / 2, 0, len];
      const pos = [...A, ...C, ...B, ...A, ...D, ...C, ...D2, ...D, ...C, ...D2, ...C, ...C2, ...A, ...D2, ...D, ...B, ...C, ...C2];
      const uv = [0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, ...new Array(24).fill(0)];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.addGroup(0, 6, 0); g.addGroup(6, 12, 1);
      g.computeVertexNormals();
      const m = add(placeOnTrack(new THREE.Mesh(g, [topMat, sideMat]), r.s, 0, 0.02));
      m.castShadow = true; m.receiveShadow = true;
    }
  }

  // --- bunting over the start straight
  {
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.45, 0, 0, 0.45, 0, 0, 0, -1.1, 0], 3));
    tri.computeVertexNormals();
    const cols = theme.bunting || ['#ff4b5c', '#ffd23f', '#3fb8ff', '#59d65a', '#ff7ad9', '#ff9a3c'];
    const lines = [26, 56, L - 16];
    const per = 22;
    const im = add(new THREE.InstancedMesh(tri, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7 }), lines.length * per));
    const poleMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 });
    let n = 0;
    const o = new THREE.Object3D();
    for (const s of lines) {
      const p = track.pointAt(s, 0, {});
      const rx = -Math.cos(p.ang), rz = Math.sin(p.ang);
      for (const side of [-1, 1]) {
        const pole = add(new THREE.Mesh(cyl(0.16, 0.2, 9, 8), poleMat));
        pole.position.set(p.x + rx * side * 11.2, p.y + 4.5, p.z + rz * side * 11.2);
        pole.castShadow = true;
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
  }

  // --- the tunnel: an arched shell along the road with glowing light rings inside
  if (track.tunnels.length && theme.tunnelStyle.rings) {
    const T = theme.tunnelStyle;
    for (const tun of track.tunnels) {
      const rings = [];
      const cols = T.lights.map((h) => new THREE.Color(h));
      const geo = new THREE.TorusGeometry(11.2, 0.38, 10, 48, Math.PI * 1.1);
      geo.rotateZ(-0.05 * Math.PI);
      for (let s = tun.s0, n = 0; s <= tun.s1; s += 7, n++) {
        const mat = new THREE.MeshBasicMaterial({ color: cols[n % cols.length].clone().multiplyScalar(2.5), toneMapped: false });
        const m = add(placeOnTrack(new THREE.Mesh(geo, mat), s, 0, -0.6));
        rings.push({ mat, base: cols[n % cols.length], n });
      }
      updaters.push((dt, t) => {
        for (const r of rings) r.mat.color.copy(r.base).multiplyScalar(1.2 + 2.6 * Math.max(0, Math.sin(t * 7 - r.n * 0.8)));
      });
    }
  } else if (track.tunnels.length) {
    const T = theme.tunnelStyle;
    for (const tun of track.tunnels) {
      const i0 = Math.round(tun.s0 / track.spacing), i1 = Math.round(tun.s1 / track.spacing);
      const K = 16;
      const inner = [], outer = [];
      const ring = (Rw, Rh, out, wobble) => {
        const pos = [];
        for (let i = i0; i <= i1; i += 2) {
          const k = track.wrapI(i);
          const rx = -track.tz[k], rz = track.tx[k];
          for (let a = 0; a <= K; a++) {
            const th = (a / K) * Math.PI;
            const bump = wobble ? 1 + noise2(i * 0.05, a * 0.6) * 0.18 + Math.sin(a / K * Math.PI) * 0.06 : 1;
            const lat = Math.cos(th) * Rw * (wobble ? 1 + noise2(i * 0.03 + 7, a) * 0.08 : 1);
            const h = Math.sin(th) * Rh * bump - 0.7 * (1 - Math.sin(th));
            pos.push(track.px[k] + rx * lat, track.py[k] + h, track.pz[k] + rz * lat);
          }
        }
        out.push(...pos);
      };
      ring(11.3, 8.8, inner, false);
      ring(14.5, 12.2, outer, true);
      const rows = Math.floor((i1 - i0) / 2) + 1;
      const surf = (pos, flip) => {
        const idx = [];
        for (let r = 0; r < rows - 1; r++) for (let a = 0; a < K; a++) {
          const p = r * (K + 1) + a, q = p + K + 1;
          if (flip) idx.push(p, p + 1, q, p + 1, q + 1, q); else idx.push(p, q, p + 1, p + 1, q, q + 1);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        return g;
      };
      const inMesh = add(new THREE.Mesh(surf(inner, true), new THREE.MeshStandardMaterial({ color: T.inner, roughness: 0.85, side: THREE.DoubleSide })));
      const outMesh = add(new THREE.Mesh(surf(outer, false), new THREE.MeshStandardMaterial({ color: T.outer, roughness: 0.95, side: THREE.DoubleSide })));
      inMesh.castShadow = outMesh.castShadow = true;
      inMesh.receiveShadow = outMesh.receiveShadow = true;
      // portal faces at both ends
      const cap = [];
      for (const r of [0, rows - 1]) for (let a = 0; a <= K; a++) {
        const j = (r * (K + 1) + a) * 3;
        cap.push(inner[j], inner[j + 1], inner[j + 2], outer[j], outer[j + 1], outer[j + 2]);
      }
      const capIdx = [];
      for (let e = 0; e < 2; e++) for (let a = 0; a < K; a++) {
        const p = (e * (K + 1) + a) * 2;
        capIdx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
      }
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', new THREE.Float32BufferAttribute(cap, 3));
      cg.setIndex(capIdx);
      cg.computeVertexNormals();
      const capMesh = add(new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: T.portal, roughness: 0.6, side: THREE.DoubleSide })));
      capMesh.castShadow = true;
      // glowing bulbs
      const bulbs = [];
      const cols = T.lights.map((h) => new THREE.Color(h).multiplyScalar(4));
      for (let i = i0 + 4, n = 0; i <= i1 - 4; i += 9, n++) {
        const k = track.wrapI(i);
        const rx = -track.tz[k], rz = track.tx[k];
        for (let a = 1; a < 8; a++) {
          const th = (a / 8) * Math.PI;
          const lat = Math.cos(th) * 10.9, h = Math.sin(th) * 8.45 - 0.7 * (1 - Math.sin(th));
          bulbs.push({ x: track.px[k] + rx * lat, y: track.py[k] + h, z: track.pz[k] + rz * lat, c: cols[(n + a) % cols.length] });
        }
      }
      const bm = add(new THREE.InstancedMesh(new THREE.SphereGeometry(0.26, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), bulbs.length));
      const o = new THREE.Object3D();
      bulbs.forEach((b, k) => { o.position.set(b.x, b.y, b.z); o.updateMatrix(); bm.setMatrixAt(k, o.matrix); bm.setColorAt(k, b.c); });
      const base = bulbs.map((b) => b.c.clone());
      const tmpC = new THREE.Color();
      updaters.push((dt, t) => {
        // chasing lights
        bulbs.forEach((b, k) => {
          const w = 0.45 + 0.55 * Math.max(0, Math.sin(t * 6 - Math.floor(k / 7) * 0.7));
          bm.setColorAt(k, tmpC.copy(base[k]).multiplyScalar(w));
        });
        bm.instanceColor.needsUpdate = true;
      });
    }
  }

  // ------------------------------------------------ scenery helpers shared with themes
  const zones = [];
  {
    const p = track.pointAt(30, 19, {});
    zones.push({ x: p.x, z: p.z, r: 22 }); // grandstand
  }
  if (lake) zones.push({ x: lake.x, z: lake.z, r: lake.r + 5 });
  const tunnelClear = (x, z, pad) => {
    if (!track.tunnels.length) return true;
    const q = hash.query(x, z, 30);
    return !(q.i >= 0 && q.d < 18 + pad && track.inTunnel(q.i * track.spacing, 8));
  };
  const free = (x, z, minTrack, rad = 2) => {
    if (trackDist(x, z) < minTrack) return false;
    for (const zn of zones) if (Math.hypot(x - zn.x, z - zn.z) < zn.r + rad) return false;
    return tunnelClear(x, z, rad);
  };
  const randSpot = (minTrack, maxTrack, rad = 2, tries = 60) => {
    for (let t = 0; t < tries; t++) {
      const i = R.int(0, N - 1);
      const lat = R.sign() * R.range(minTrack, maxTrack);
      const x = track.px[i] - track.tz[i] * lat, z = track.pz[i] + track.tx[i] * lat;
      if (free(x, z, minTrack, rad)) return [x, z];
    }
    return null;
  };
  // a roomy spot for a landmark: inside or outside the loop
  const landmark = (rad, { inner = null, minTrack = 24, maxTrack = 90, tries = 600 } = {}) => {
    for (let t = 0; t < tries; t++) {
      const x = R.range(minX - maxTrack, maxX + maxTrack), z = R.range(minZ - maxTrack, maxZ + maxTrack);
      if (inner !== null && inside(x, z) !== inner) continue;
      const d = trackDist(x, z);
      if (d < minTrack + rad || d > maxTrack) continue;
      if (!free(x, z, minTrack, rad)) continue;
      zones.push({ x, z, r: rad });
      return [x, z];
    }
    return null;
  };
  // face an object towards the nearest bit of road
  const faceTrack = (obj, x, z) => {
    const q = hash.query(x, z, 300);
    obj.rotation.y = q.i >= 0 ? Math.atan2(track.px[q.i] - x, track.pz[q.i] - z) : 0;
  };
  const instanced = (geo, mat, list, { shadow = true, chunk = 0 } = {}) => {
    const groups = new Map();
    for (const it of list) {
      const key = chunk ? `${Math.floor(it.x / chunk)},${Math.floor(it.z / chunk)}` : 'all';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(it);
    }
    const o = new THREE.Object3D();
    const meshes = [];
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
      add(im);
      meshes.push(im);
    }
    return meshes[0];
  };
  const vcMat = (opts = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, ...opts });
  const scatter = (count, minT, maxT, rad, make) => {
    const list = [];
    for (let k = 0; k < count; k++) {
      const sp = randSpot(minT, maxT, rad); if (!sp) continue;
      const it = make(sp[0], sp[1], heightAt(sp[0], sp[1]));
      if (it) list.push(it);
    }
    return list;
  };

  // --- grandstand with cheering blobs
  const crowd = (() => {
    const p = track.pointAt(30, 0, {});
    const g = new THREE.Group();
    g.position.set(p.x, p.y, p.z);
    g.rotation.y = p.ang;
    const st = theme.stand || ['#3fb8ff', '#ffffff', '#ff5a7a'];
    const sp2 = [];
    for (let k = 0; k < 4; k++) {
      const h = 1.0 + k * 1.1;
      sp2.push(part(roundedBox(2.4, h, 32, 0.15), k % 2 ? st[0] : st[1], [-(HALF_W + 6 + k * 2.4), h / 2 - 0.2, 0]));
    }
    sp2.push(part(roundedBox(0.4, 7, 32, 0.15), st[2], [-(HALF_W + 6 + 4 * 2.4) + 1, 3.3, 0]));
    const standMesh = new THREE.Mesh(mergeParts(sp2), vcMat({ roughness: 0.6 }));
    standMesh.castShadow = true; standMesh.receiveShadow = true;
    g.add(standMesh);
    const canopy = new THREE.Mesh(roundedBox(11, 0.4, 34, 0.2), new THREE.MeshStandardMaterial({ color: st[2], roughness: 0.5 }));
    canopy.position.set(-(HALF_W + 9.5), 8.2, 0); canopy.rotation.z = 0.12; canopy.castShadow = true;
    g.add(canopy);
    add(g);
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

  // --- balloon bunches around the start
  {
    const bl = [];
    const bcols = ['#ff4b5c', '#ffd23f', '#3fb8ff', '#59d65a', '#ff7ad9', '#a066ff', '#ff9a3c'].map((c2) => new THREE.Color(c2));
    for (const s of [-6, 6, 40, L * 0.15, L * 0.33, L * 0.53, L * 0.75, L * 0.9]) {
      if (track.inTunnel(s, 10)) continue;
      for (const side of [-1, 1]) {
        const p = track.pointAt(s, side * (HALF_W + 4.5), {});
        for (let k = 0; k < 7; k++) {
          bl.push({ x: p.x + R.range(-1.2, 1.2), y: p.y + 6 + R.range(-0.8, 1.6), z: p.z + R.range(-1.2, 1.2), c: R.pick(bcols), ph: R.range(0, 6) });
        }
      }
    }
    const bm = add(new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial({ roughness: 0.15 }), bl.length));
    bl.forEach((b, k) => bm.setColorAt(k, b.c));
    bm.castShadow = true;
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

  // --- hot air balloons drifting around
  if (theme.hotAir !== false) {
    const sets = theme.hotAir || [['#ff4b5c', '#ffd23f'], ['#3fb8ff', '#ffffff'], ['#59d65a', '#ff7ad9'], ['#a066ff', '#ffe14d']];
    const balloons = sets.map(([c1, c2], k) => {
      const g = new THREE.SphereGeometry(1, 24, 18);
      const p = g.attributes.position;
      const col = new Float32Array(p.count * 3);
      const C1 = new THREE.Color(c1), C2 = new THREE.Color(c2);
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getZ(i), p.getX(i));
        const cc = Math.floor(((a + Math.PI) / (Math.PI * 2)) * 12) % 2 ? C1 : C2;
        col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
        const y = p.getY(i);
        const sx = y < 0 ? 1 + y * 0.45 : 1;
        p.setX(i, p.getX(i) * sx); p.setZ(i, p.getZ(i) * sx);
      }
      g.scale(5, 6, 5);
      g.computeVertexNormals();
      const geo = mergeParts([
        { geo: g, color: new THREE.Color('#ffffff'), matrix: null },
        part(roundedBox(1.8, 1.4, 1.8, 0.2), '#a8743f', [0, -9.6, 0]),
        ...[[0.8, 0.8], [-0.8, 0.8], [0.8, -0.8], [-0.8, -0.8]].map(([x, z]) => part(new THREE.CylinderGeometry(0.05, 0.05, 4.2, 4), '#5b4636', [x, -7.4, z])),
      ]);
      const cAttr = geo.attributes.color;
      for (let i = 0; i < p.count; i++) cAttr.setXYZ(i, col[i * 3], col[i * 3 + 1], col[i * 3 + 2]);
      g.dispose();
      const m = add(new THREE.Mesh(geo, vcMat({ roughness: 0.5 })));
      m.userData = { a: (k / sets.length) * Math.PI * 2 + 0.6, r: avgR * 0.9 + k * 35, h: 45 + k * 12, sp: 0.02 + k * 0.006 };
      return m;
    });
    updaters.push((dt, t) => {
      for (const m of balloons) {
        const u = m.userData; u.a += u.sp * dt;
        m.position.set(cx + Math.cos(u.a) * u.r, u.h + Math.sin(t * 0.5 + u.r) * 2, cz + Math.sin(u.a) * u.r);
      }
    });
  }

  // --- clouds
  if (theme.clouds !== false) {
    const puffs = [];
    for (let k = 0; k < 26; k++) {
      const a = R.range(0, Math.PI * 2), r = R.range(150, 700);
      const pcx = cx + Math.cos(a) * r, pcz = cz + Math.sin(a) * r, pcy = R.range(85, 150);
      const n = R.int(5, 9), sc = R.range(7, 14);
      for (let j = 0; j < n; j++) {
        puffs.push({ x: pcx + (j - n / 2) * sc * 0.9 + R.range(-3, 3), y: pcy + R.range(-2, 4) + Math.sin((j / n) * Math.PI) * sc * 0.6, z: pcz + R.range(-sc, sc) * 0.6, s: sc * R.range(0.7, 1.3) * (0.6 + Math.sin((j / n) * Math.PI) * 0.6) });
      }
    }
    const cl = theme.clouds || { color: '#ffffff', emissive: '#c9e6ff' };
    const cm = add(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshStandardMaterial({ color: cl.color, roughness: 1, emissive: cl.emissive, emissiveIntensity: 0.45, fog: false }), puffs.length));
    cm.frustumCulled = false;
    const o = new THREE.Object3D();
    let drift = 0, acc = 0;
    const write = () => {
      puffs.forEach((p, k) => {
        let x = p.x + drift;
        if (x > cx + 800) x -= 1600;
        o.position.set(x, p.y, p.z); o.scale.set(p.s, p.s * 0.7, p.s); o.updateMatrix();
        cm.setMatrixAt(k, o.matrix);
      });
      cm.instanceMatrix.needsUpdate = true;
    };
    write();
    updaters.push((dt) => { drift += dt * 1.5; acc += dt; if (acc > 0.25) { acc = 0; write(); } });
  }

  // --- distant mountains (pre-hazed colours, no fog)
  if (theme.mountains) {
    const Mt = theme.mountains;
    const parts = [];
    const cone = new THREE.ConeGeometry(1, 1, 9, 1);
    for (let k = 0; k < 26; k++) {
      const a = (k / 26) * Math.PI * 2 + R.range(-0.08, 0.08);
      const r = R.range(620, 720);
      const h = R.range(Mt.h[0], Mt.h[1]), w = R.range(110, 180);
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const col = new THREE.Color().setHSL(R.range(Mt.hue[0], Mt.hue[1]), Mt.sat, R.range(Mt.light[0], Mt.light[1]));
      parts.push(part(cone, col, [x, h / 2 + 20, z], [0, R.range(0, 6), 0], [w, h, w]));
      parts.push(part(cone, Mt.cap, [x, h + 20 - h * Mt.capFrac * 0.5, z], [0, R.range(0, 6), 0], [w * Mt.capFrac * 1.05, h * Mt.capFrac, w * Mt.capFrac * 1.05]));
      if (Mt.cherry) parts.push(part(new THREE.SphereGeometry(1, 12, 9), '#e8213a', [x, h + 20 + w * 0.06, z], [0, 0, 0], w * 0.08));
    }
    add(new THREE.Mesh(mergeParts(parts), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: !Mt.smooth, roughness: 1, fog: false, emissive: Mt.haze, emissiveIntensity: 0.25 })));
  }

  // --- corner chevron signs
  {
    const tex = TX.decal(256, 128, (g) => {
      g.fillStyle = '#ffffff'; TX.roundRect(g, 0, 0, 256, 128, 22); g.fill();
      g.fillStyle = theme.chevron || '#ff3b4e';
      for (let k = 0; k < 3; k++) {
        const x = 50 + k * 70;
        g.beginPath(); g.moveTo(x, 20); g.lineTo(x + 40, 64); g.lineTo(x, 108); g.lineTo(x - 22, 108); g.lineTo(x + 18, 64); g.lineTo(x - 22, 20); g.closePath(); g.fill();
      }
    });
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, side: THREE.DoubleSide });
    const list = [];
    for (let i = 0; i < N; i += 22) {
      const cv = track.curv[i];
      if (Math.abs(cv) < 0.026 || track.inTunnel(i * track.spacing, 6)) continue;
      const side = cv > 0 ? -1 : 1;
      const lat = side * (HALF_W + 4);
      list.push({ x: track.px[i] - track.tz[i] * lat, y: track.py[i] + 1.7, z: track.pz[i] + track.tx[i] * lat, ry: track.ang[i] + Math.PI, s: [side > 0 ? -1 : 1, 1, 1] });
    }
    if (list.length) {
      instanced(new THREE.PlaneGeometry(3.2, 1.6), mat, list);
      instanced(new THREE.CylinderGeometry(0.1, 0.1, 2, 6), new THREE.MeshStandardMaterial({ color: '#dddddd' }), list.map((l) => ({ x: l.x, y: l.y - 1.0, z: l.z })));
    }
  }

  // --- lake surface
  if (lake) {
    const Wt = theme.water;
    const mat = new THREE.MeshStandardMaterial({ color: Wt.color, roughness: Wt.rough, metalness: 0.1, transparent: Wt.opacity < 1, opacity: Wt.opacity });
    if (Wt.ripples) {
      mat.normalMap = TX.waterNormalTexture();
      mat.normalMap.repeat.set(6, 6);
      mat.normalScale.set(0.35, 0.35);
      updaters.push((dt) => { mat.normalMap.offset.x += dt * 0.02; mat.normalMap.offset.y += dt * 0.012; });
    }
    const water = add(new THREE.Mesh(new THREE.CircleGeometry(lake.r + 9, 64), mat));
    water.rotation.x = -Math.PI / 2;
    water.position.set(lake.x, -1.0, lake.z);
    water.receiveShadow = true;
  }

  // --- stars all around (space)
  let starField = null;
  if (theme.space) {
    const n = 2600, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const tints = ['#ffffff', '#cfe3ff', '#ffd6f5', '#fff2c2', '#bff7ff'].map((h) => new THREE.Color(h));
    for (let i = 0; i < n; i++) {
      const u = R.range(-1, 1), a = R.range(0, Math.PI * 2), r = Math.sqrt(1 - u * u);
      pos[i * 3] = Math.cos(a) * r * 1500; pos[i * 3 + 1] = u * 1500; pos[i * 3 + 2] = Math.sin(a) * r * 1500;
      const c3 = R.pick(tints).clone().multiplyScalar(R.range(0.8, 3));
      col[i * 3] = c3.r; col[i * 3 + 1] = c3.g; col[i * 3 + 2] = c3.b;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    starField = add(new THREE.Points(g, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, toneMapped: false, fog: false, depthWrite: false })));
    starField.frustumCulled = false;
    starField.renderOrder = -9;
    // soft nebula glows far away
    const neb = TX.decal(256, 256, (g2) => {
      const grd = g2.createRadialGradient(128, 128, 4, 128, 128, 128);
      grd.addColorStop(0, 'rgba(255,255,255,0.9)'); grd.addColorStop(0.4, 'rgba(255,255,255,0.35)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g2.fillStyle = grd; g2.fillRect(0, 0, 256, 256);
    });
    for (const [x, y, z, sc, col2] of [[-900, 300, -700, 900, '#ff4fd8'], [800, 200, -900, 1100, '#3f7bff'], [200, 500, 900, 800, '#8a5cff'], [-700, -200, 600, 700, '#3fe0ff']]) {
      const sp = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: neb, color: col2, transparent: true, opacity: 0.35, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })));
      sp.position.set(cx + x, y, cz + z); sp.scale.setScalar(sc);
      sp.renderOrder = -8;
    }
  }

  // --- snowfall that follows the camera
  let snow = null;
  if (theme.snowfall) {
    const n = quality.low ? 700 : 1500, B = 90;
    const pos = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos[i * 3] = R.range(-B, B); pos[i * 3 + 1] = R.range(0, 45); pos[i * 3 + 2] = R.range(-B, B); seed[i] = R.range(0, 6); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    const pts = add(new THREE.Points(g, new THREE.PointsMaterial({ map: TX.dotTexture(), size: 0.5, transparent: true, depthWrite: false, color: '#ffffff' })));
    pts.frustumCulled = false;
    const local = pos.slice();
    snow = (dt, t, cam) => {
      for (let i = 0; i < n; i++) {
        local[i * 3 + 1] -= dt * (2.2 + (seed[i] % 1.5));
        if (local[i * 3 + 1] < -10) local[i * 3 + 1] += 55;
        const wx = local[i * 3] + Math.sin(t * 0.7 + seed[i]) * 1.5;
        pos[i * 3] = cam.x + ((((wx - cam.x) % (2 * B)) + 3 * B) % (2 * B)) - B;
        pos[i * 3 + 1] = cam.y + local[i * 3 + 1] - 15;
        pos[i * 3 + 2] = cam.z + ((((local[i * 3 + 2] - cam.z) % (2 * B)) + 3 * B) % (2 * B)) - B;
      }
      g.attributes.position.needsUpdate = true;
    };
  }

  // --- theme scenery
  const W = {
    THREE, R, track, group, add, heightAt, trackDist, groundAt, free, randSpot, landmark, faceTrack, instanced, vcMat, scatter,
    updaters, zones, inside, lake, cx, cz, avgR, theme, mergeParts, part, roundedBox, sphere, cyl, addWind,
  };
  theme.decorate(W);

  return {
    group, track, heightAt, trackDist, groundAt, startLights, sun, sky, crowd, lake, theme,
    update(dt, t, camera, focus) {
      sky.position.copy(camera.position);
      if (starField) starField.position.copy(camera.position);
      if (focus) {
        sun.position.set(focus.x + SUN_DIR.x * 120, focus.y + SUN_DIR.y * 120, focus.z + SUN_DIR.z * 120);
        sun.target.position.set(focus.x, focus.y, focus.z);
      }
      tickWind(t);
      for (const u of updaters) u(dt, t);
      if (snow) snow(dt, t, camera.position);
    },
    dispose() {
      scene.remove(group);
      const seen = new Set();
      group.traverse((o) => {
        if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) {
          if (seen.has(m)) continue;
          seen.add(m);
          for (const v of Object.values(m)) if (v && v.isTexture && !seen.has(v)) { seen.add(v); v.dispose(); }
          m.dispose();
        }
      });
      sun.shadow.map?.dispose();
    },
  };
}
