// The racing world: track maths, sky, lighting, terrain and the shared
// race furniture. Each theme (themes.js) supplies a track layout, a palette
// and its own scenery through `decorate(W)`.
import { placeFeatures } from './courses.js';
import * as THREE from 'three';
import { clamp, lerp, smoothstep, wrapAngle, fbm, noise2, Rand } from './util.js';
import * as TX from './textures.js';
import { mergeParts, part, roundedBox, sphere, cyl } from './geo.js';
import { U, atmosphere, makeSkyDome, makeStars, makeEnvironment } from './gfx.js';
import { Grid, groundMaterial, roadMaterial, waterMaterial, makeGrass, makeMountains, treeKit, leafMaterial, TREES, rockGeo } from './nature.js';
import { placeStunts } from './stunts.js';
import { makeWeather, makeBirds, poolTexture } from './ambient.js';

export const ROAD_W = 16;
export const HALF_W = ROAD_W / 2;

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
    this.ramps = []; this.boosts = []; this.tunnels = []; this.stunts = [];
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
    for (const q of this.stunts) { const d = this.sDelta(q.a, s); if (d > -pad && d < q.b - q.a + pad) return true; if (q.land && Math.abs(this.sDelta(q.land, s)) < pad) return true; }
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

// ---------------------------------------------------------------- wind sway for plants
export function addWind(mat, amp = 0.03, base = 1.5, freq = 1.6) {
  const params = new THREE.Vector3(amp, base, freq);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWindTime = U.time;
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
export function buildWorld(renderer, scene, theme, tier, opts = {}) {
  const atm = atmosphere(theme, opts.time, opts.weather);
  const night = atm.night;
  const quality = { shadowSize: tier.shadow, low: tier.grass === 0 };
  const group = new THREE.Group();
  scene.add(group);
  const add = (o) => { group.add(o); return o; };
  const points = opts.points || theme.track;
  const track = new Track(opts.mirror ? points.map(([x, y, z]) => [x, y, -z]) : points);
  const spots = opts.points || !theme.ramps ? placeFeatures(track, theme) : theme;
  track.ramps = spots.ramps.map((s) => ({ s, len: 9, h: 1.7 }));
  track.boosts = spots.boosts.map((s) => ({ s, len: 7, halfW: HALF_W - 0.3, lat: 0 }));
  track.tunnels = spots.tunnel ? [{ s0: spots.tunnel[0], s1: spots.tunnel[1] }] : [];
  if (opts.stunts !== false) track.stunts = placeStunts(track);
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
  const TER = { S: 1400, RES: tier.terrain, CX: cx, CZ: cz };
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
  U.sunDir.value.copy(atm.sunDir); U.sunCol.value.copy(atm.sunCol);
  U.wind.value = atm.weather === 'rain' ? 1.9 : 1;
  U.cloud.value = theme.under ? -1 : theme.space ? 0 : atm.weather === 'clear' ? (night ? 0.2 : 0.42) : 0.12;
  const sky = add(makeSkyDome(1800, atm, !!theme.space));
  const starField = atm.stars > 0 ? add(makeStars(new Rand(5), atm.stars, theme.space ? 4200 : 2600)) : null;
  scene.fog = theme.space ? new THREE.Fog(theme.sky.fog, theme.fogNear, theme.fogFar) : new THREE.FogExp2(atm.fog, atm.density);
  scene.background = atm.mid.clone();
  scene.environment = makeEnvironment(renderer, atm, theme.envGround, !!theme.space);
  scene.environmentIntensity = atm.env;
  const hemi = add(new THREE.HemisphereLight(atm.hemiSky, atm.hemiGround, atm.hemiInt));
  const sun = new THREE.DirectionalLight(atm.light, atm.lightInt);
  const SUN_DIR = atm.sunDir;
  sun.position.copy(SUN_DIR).multiplyScalar(140);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
  const SH = 46;
  Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 10, far: 340 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.05;
  sun.shadow.radius = 2.2;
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
  const grid = new Grid(S, RES, TER.CX, TER.CZ);
  const WATER_Y = -1.0;
  let terrain = null;
  if (!theme.space) {
    const tg = new THREE.PlaneGeometry(S, S, RES, RES);
    tg.rotateX(-Math.PI / 2);
    tg.translate(TER.CX, 0, TER.CZ);
    const tp = tg.attributes.position;
    const tcol = new Float32Array(tp.count * 3), road = new Float32Array(tp.count);
    const G = theme.ground;
    const cA = new THREE.Color(G.a), cB = new THREE.Color(G.b), cHigh = new THREE.Color(G.high), c = new THREE.Color();
    for (let vi = 0; vi < tp.count; vi++) {
      const x = tp.getX(vi), z = tp.getZ(vi);
      const q = hash.query(x, z, 46);
      let h = natural(x, z);
      if (q.d < 46) h = lerp(track.py[q.i] - 0.35, h, smoothstep(HALF_W + 3.5, HALF_W + 32, q.d));
      let dl = Infinity;
      if (lake) {
        dl = Math.hypot(x - lake.x, z - lake.z) + noise2(x * 0.08, z * 0.08) * 4;
        if (dl < lake.r + 12) h = lerp(h, -4.2, smoothstep(lake.r + 12, lake.r - 4, dl));
      }
      if (theme.shape) h = theme.shape(h, x, z, q.d, { cx, cz, avgR, inside: inside(x, z) });
      tp.setY(vi, h);
      road[vi] = Math.min(q.d, 46);
      const mixN = fbm(x * 0.025, z * 0.025, 3) * (G.patchy ? 4 : 1.6) + 0.5;
      c.copy(cA).lerp(cB, clamp(mixN, 0, 1));
      c.lerp(cHigh, smoothstep(22, 60, h) * 0.75);
      tcol[vi * 3] = c.r; tcol[vi * 3 + 1] = c.g; tcol[vi * 3 + 2] = c.b;
      const k = vi * 4;
      grid.data[k] = h; grid.data[k + 1] = road[vi];
      grid.data[k + 2] = smoothstep(WATER_Y + 1.6, WATER_Y + 2.6, h) * (1 - smoothstep(48, 80, h)) * (theme.grassWhere ? theme.grassWhere(x, z, h, inside(x, z)) : 1);
      c.convertLinearToSRGB();
      grid.rgb[k] = c.r * 255; grid.rgb[k + 1] = c.g * 255; grid.rgb[k + 2] = c.b * 255; grid.rgb[k + 3] = 255;
    }
    grid.textures();
    tg.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
    tg.setAttribute('aRoad', new THREE.BufferAttribute(road, 1));
    tg.computeVertexNormals();
    terrain = add(new THREE.Mesh(tg, groundMaterial({ ...G, waterY: theme.sea || lake ? WATER_Y : -1e4, wet: atm.wet })));
    terrain.receiveShadow = true;
  }

  const heightAt = theme.space ? () => -1e4 : (x, z) => grid.sample(x, z);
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
    const road = add(new THREE.Mesh(g, roadMaterial(roadTex, { wet: atm.wet, wear: theme.road.wear, gloss: Math.max(theme.road.gloss || 0, night ? 0.3 : 0), ice: theme.road.ice })));
    if (theme.road.glow) Object.assign(road.material, { emissive: new THREE.Color('#ffffff'), emissiveMap: roadTex, emissiveIntensity: theme.road.glow });
    road.receiveShadow = true;
  }

  // --- children's chalk drawings (they half wash away in the rain)
  {
    const pos = [], uv = [], idx = [], q = {}, SEG = 6;
    for (let s = 47, k = 0; s < L - 40; s += 53) {
      if (track.busy(s, 13)) continue;
      const pic = (k * 3 + 1) % 8, half = 2.35, lat = (k % 2 ? 1 : -1) * (3.1 + (k % 3) * 0.5), base = pos.length / 3; k++;
      for (let i = 0; i <= SEG; i++) for (const e of [-1, 1]) {
        track.pointAt(s + (i / SEG * 2 - 1) * half, lat + e * half, q);
        pos.push(q.x, q.y + 0.03, q.z); uv.push(((pic % 4) + 0.5 + e * 0.49) / 4, 1 - ((pic >> 2) + 1 - (i / SEG) * 0.98 - 0.01) / 2);
        if (i < SEG && e < 0) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
    }
    if (idx.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const map = TX.chalkTexture();
      const m = add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, transparent: true, opacity: atm.wet ? 0.4 : 0.9, roughness: 1, envMapIntensity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...(theme.space ? { emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 1.2 } : {}) })));
      m.receiveShadow = true;
    }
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

  const vcMat = (opts = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, ...opts });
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
    const backMat = new THREE.MeshStandardMaterial({ map: TX.rampBackTexture(theme.rampSide || '#ff8a1f'), roughness: 0.5, side: THREE.DoubleSide });
    for (const r of track.ramps) {
      const w = ROAD_W + 0.6, h = r.h, len = r.len;
      const A = [-w / 2, 0, 0], B = [w / 2, 0, 0], C = [w / 2, h, len], D = [-w / 2, h, len];
      const C2 = [w / 2, 0, len], D2 = [-w / 2, 0, len];
      const pos = [...A, ...C, ...B, ...A, ...D, ...C, ...D2, ...D, ...C, ...D2, ...C, ...C2, ...A, ...D2, ...D, ...B, ...C, ...C2];
      const uv = [0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 0, 1, 1, 0, 1, 1, 0, 0, 1, 0, 0, ...new Array(12).fill(0)];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.addGroup(0, 6, 0); g.addGroup(6, 6, 2); g.addGroup(12, 6, 1);
      g.computeVertexNormals();
      const m = add(placeOnTrack(new THREE.Mesh(g, [topMat, sideMat, backMat]), r.s, 0, 0.02));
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
      const inGeo = surf(inner, true), band = new Float32Array(inner.length);
      for (let i = 0; i < band.length / 3; i++) { const r = Math.floor(i / (K + 1)), a = i % (K + 1), v = (Math.floor(r / 5) % 2 ? 1 : 0.72) * (0.75 + 0.35 * Math.sin((a / K) * Math.PI)); band.set([v, v, v], i * 3); }
      inGeo.setAttribute('color', new THREE.BufferAttribute(band, 3));
      const inMat = new THREE.MeshStandardMaterial({ color: T.inner, roughness: 0.6, side: THREE.DoubleSide, vertexColors: true, emissive: T.inner, emissiveIntensity: 0.32 });
      inMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor;'); };
      const inMesh = add(new THREE.Mesh(inGeo, inMat));
      const outMesh = add(new THREE.Mesh(surf(outer, false), new THREE.MeshStandardMaterial({ color: T.outer, roughness: 0.95, side: THREE.DoubleSide })));
      inMesh.castShadow = outMesh.castShadow = true;
      inMesh.receiveShadow = outMesh.receiveShadow = true;
      // portal faces at both ends: an arch of chunky blocks with a raised keystone
      const stones = [], A = new THREE.Vector3(), B = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), P0 = new THREE.Color(T.portal);
      for (const e of [0, rows - 1]) {
        const k = track.wrapI(i0 + e * 2);
        Z.set(track.tx[k], 0, track.tz[k]).multiplyScalar(e ? 1 : -1);
        const n = 15, right = new THREE.Vector3(-track.tz[k], 0, track.tx[k]);
        for (let a = 0; a < n; a++) {
          const th = ((a + 0.5) / n) * Math.PI, key = a === 7, dirx = Math.cos(th), diry = Math.sin(th);
          A.copy(right).multiplyScalar(dirx * 13.1); A.y = diry * 10.6 - 0.7 * (1 - diry);
          A.x += track.px[k]; A.y += track.py[k]; A.z += track.pz[k]; A.addScaledVector(Z, 0.2);
          B.copy(right).multiplyScalar(dirx * 11.3); B.y = diry * 9.6; B.normalize(); // radial
          const X = new THREE.Vector3().crossVectors(B, Z).normalize();
          M.makeBasis(X, B, Z.clone()); M.setPosition(A);
          const tone = P0.clone().multiplyScalar(key ? 1.12 : a % 2 ? 0.92 : 1.02);
          stones.push({ geo: roundedBox(2.45, key ? 4.6 : 3.9, 1.7 + (key ? 0.5 : 0), 0.28), color: T.stripe && a % 2 ? new THREE.Color(T.stripe) : tone, matrix: M.clone() });
        }
      }
      const arch = add(new THREE.Mesh(mergeParts(stones), vcMat({ roughness: 0.75 })));
      arch.castShadow = arch.receiveShadow = true;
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
  // trees: detailed close to the road, simpler far away
  const leafMats = new Map();
  const plant = (kind, items) => {
    const def = TREES[kind];
    if (!leafMats.has(def.leaf + def.glow)) {
      const lm = leafMaterial(def.leaf, { glow: night ? def.glow * 0.4 : def.glow });
      if (tier.samples) Object.assign(lm, { alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor }); // keep soft edges out of the reflection mask
      leafMats.set(def.leaf + def.glow, lm);
    }
    const lm = leafMats.get(def.leaf + def.glow);
    if (!leafMats.has('core')) leafMats.set('core', addWind(new THREE.MeshLambertMaterial({ vertexColors: true }), 0.02, 2, 1.35));
    const near = [[], []], far = [];
    for (const it of items) (trackDist(it.x, it.z) < (tier.grass > 20000 ? 58 : 34) ? near[(it.x * 7 + it.z) & 1] : far).push(it);
    near.forEach((l, k) => {
      if (!l.length) return;
      const kit = treeKit(kind, false, 5 + k * 6);
      instanced(kit.leaves, lm, l, { chunk: 170, shadow: tier.shadow >= 2048 });
      instanced(kit.core, leafMats.get('core'), l, { chunk: 170 });
    });
    if (far.length) {
      const kit = treeKit(kind, true);
      instanced(kit.leaves, lm, far, { chunk: 300, shadow: false });
      instanced(kit.core, leafMats.get('core'), far, { chunk: 300, shadow: false });
    }
  };
  const rocks = (items, base, moss) => {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
    for (let k = 0; k < 3; k++) { const l = items.filter((_, i) => i % 3 === k); if (l.length) instanced(rockGeo(k + 1, moss, base), mat, l, { chunk: 220 }); }
  };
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

  // --- distant mountain ranges
  if (theme.mountains) add(makeMountains(cx, cz, theme.mountains, (theme.seed || 1) % 97));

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

  // --- water: the lake, and the sea where a world has one
  if (lake || theme.sea) {
    const Wt = theme.water;
    const wm = Wt.ice
      ? new THREE.MeshPhysicalMaterial({ color: Wt.ice, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.2 })
      : waterMaterial(Wt, grid, atm);
    if (lake) {
      const water = add(new THREE.Mesh(new THREE.CircleGeometry(lake.r + 11, 64), wm));
      water.rotation.x = -Math.PI / 2; water.position.set(lake.x, WATER_Y, lake.z); water.receiveShadow = true; water.renderOrder = 2;
    }
    if (theme.sea) {
      const sea = add(new THREE.Mesh(new THREE.RingGeometry(1, 1390, 96, 1), wm));
      sea.rotation.x = -Math.PI / 2; sea.position.set(cx, WATER_Y, cz); sea.receiveShadow = true; sea.renderOrder = 2;
    }
  }

  // --- grass, falling weather and birds
  let grass = null, weather = null;
  if (tier.grass && !theme.space && theme.grass !== false) grass = add(makeGrass(grid, tier.grass, { ...(theme.grass || {}), wet: atm.wet }));
  const falling = theme.under ? null : atm.weather === 'rain' ? 'rain' : atm.weather === 'snow' || (theme.snowfall && !theme.space) ? 'snow' : null;
  if (falling) { weather = makeWeather(falling, quality.low ? 0.4 : 1, night); add(weather.group); }
  if (!theme.space && !night && atm.weather !== 'rain' && theme.birds !== false) add(makeBirds(cx, 42, cz, avgR * 0.9, 27, theme.birds || '#39415c'));

  // --- street lamps, glowing after dark
  if (!theme.space) {
    const list = [], poolPos = [], poolUv = [], poolIdx = [], q = {};
    for (let s = 20, k = 0; s < L - 12; s += 31, k++) {
      if (track.inTunnel(s, 8)) continue;
      const side = k % 2 ? 1 : -1;
      track.pointAt(s, side * (HALF_W + 3.5), q);
      if (heightAt(q.x, q.z) < WATER_Y - 0.3 || trackDist(q.x, q.z) < HALF_W + 2.6) continue;
      list.push({ x: q.x, y: q.y - 0.4, z: q.z, ry: q.ang + (side > 0 ? 0 : Math.PI) });
      if (!night) continue;
      const base = poolPos.length / 3, SEG = 8;
      for (let i = 0; i <= SEG; i++) for (const e of [0, 1]) {
        track.pointAt(s + (i / SEG - 0.5) * 20, side * (3.6 + (e ? 1 : -1) * (e === (side > 0 ? 1 : 0) ? 4.2 : 9)), q);
        poolPos.push(q.x, q.y + 0.075, q.z); poolUv.push(i / SEG, e);
        if (i < SEG) { const a0 = base + i * 2 + e; if (!e) poolIdx.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3); }
      }
    }
    const LC = theme.lamp || ['#4a5170', '#ffd9a0'];
    const pole = mergeParts([
      part(new THREE.CylinderGeometry(0.09, 0.14, 5.4, 8), LC[0], [0, 2.7, 0]), part(new THREE.CylinderGeometry(0.28, 0.36, 0.5, 10), LC[0], [0, 0.25, 0]),
      part(new THREE.TorusGeometry(0.62, 0.07, 6, 14, Math.PI), LC[0], [0.62, 5.35, 0]), part(new THREE.ConeGeometry(0.5, 0.34, 12, 1, true), LC[0], [1.24, 5.34, 0]),
    ]);
    if (list.length) {
      const pm = new THREE.InstancedMesh(pole, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35, side: THREE.DoubleSide }), list.length);
      const bulb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.33, 14, 10).translate(1.24, 5.05, 0),
        night ? new THREE.MeshBasicMaterial({ color: new THREE.Color(LC[1]).multiplyScalar(5), toneMapped: false }) : new THREE.MeshStandardMaterial({ color: '#fff6e2', roughness: 0.2 }), list.length);
      const o = new THREE.Object3D();
      list.forEach((l, k) => { o.position.set(l.x, l.y, l.z); o.rotation.set(0, l.ry, 0); o.updateMatrix(); pm.setMatrixAt(k, o.matrix); bulb.setMatrixAt(k, o.matrix); });
      pm.castShadow = true; add(pm); add(bulb);
    }
    if (poolIdx.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(poolPos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(poolUv, 2)); g.setIndex(poolIdx);
      const m = add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: poolTexture(), color: new THREE.Color(LC[1]).multiplyScalar(0.42), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
      m.renderOrder = 1;
    }
  }

  // --- theme scenery
  const W = {
    THREE, R, track, group, add, heightAt, trackDist, groundAt, free, randSpot, landmark, faceTrack, instanced, vcMat, scatter,
    updaters, zones, inside, lake, cx, cz, avgR, theme, mergeParts, part, roundedBox, sphere, cyl, addWind,
    tier, atm, night, grid, WATER_Y, hash, plant, rocks,
  };
  theme.decorate(W);

  const camDir = new THREE.Vector3();
  return {
    lights: { sun, hemi },
    group, track, heightAt, trackDist, groundAt, startLights, sun, sky, crowd, lake, theme, atm, night, WATER_Y, grid,
    // things that follow the camera; called once per view in split screen
    view(camera, focus) {
      sky.position.copy(camera.position);
      if (starField) starField.position.copy(camera.position);
      if (grass) grass.userData.follow(camera);
      if (weather) weather.update(camera.position);
      if (focus) {
        // aim the shadow box a little ahead of the car, snapped to texels so edges don't crawl
        camera.getWorldDirection(camDir); camDir.y = 0; camDir.normalize();
        const tx = (SH * 2) / quality.shadowSize * 8;
        const fx = Math.round((focus.x + camDir.x * 16) / tx) * tx, fz = Math.round((focus.z + camDir.z * 16) / tx) * tx, fy = Math.round(focus.y);
        sun.target.position.set(fx, fy, fz);
        sun.position.set(fx + SUN_DIR.x * 140, fy + SUN_DIR.y * 140, fz + SUN_DIR.z * 140);
      }
    },
    update(dt, t, camera, focus) {
      U.time.value = t;
      this.view(camera, focus);
      for (const u of updaters) u(dt, t);
    },
    dispose() {
      scene.remove(group);
      grid.tex?.dispose(); grid.colTex?.dispose();
      const seen = new Set();
      group.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        if (o.geometry && !o.geometry.userData.shared && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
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
