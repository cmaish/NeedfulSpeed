// Landscape: ground shading, wind-blown grass, leafy trees, water, mountains.
import * as THREE from 'three';
import { U, noiseTexture, normalTexture } from './gfx.js';
import { mergeParts, part } from './geo.js';
import { mulberry32, clamp, lerp, smoothstep, noise2, fbm } from './util.js';

const V3 = THREE.Vector3;
const col = (h) => new THREE.Color(h);
// drifting cloud shadows, shared by ground, grass and road
const CLOUD_GLSL = `float cloudShade(vec2 p){ if (uCloud < 0.0) { vec2 w = (texture2D(uNoise, p * 0.02 + uTime * 0.011).rg - 0.5) * 5.0; float c = 1.0 - abs(texture2D(uNoise, (p + w) * 0.043 + uTime * vec2(0.012, 0.007)).g + texture2D(uNoise, (p - w) * 0.047 - uTime * vec2(0.009, 0.013)).g - 1.0) * 3.2; return mix(0.92, 0.62 + 1.9 * pow(max(c, 0.0), 3.5), smoothstep(210.0, 50.0, distance(cameraPosition.xz, p))); } float n = texture2D(uNoise, p * 0.0021 + uTime * vec2(0.0042, 0.0016)).r * 0.7 + texture2D(uNoise, p * 0.0063 + uTime * vec2(0.006, 0.002)).g * 0.3; return 1.0 - uCloud * smoothstep(0.5, 0.66, n); }`;

// ---------------------------------------------------------------- height field shared by CPU and GPU
export class Grid {
  constructor(S, RES, cx, cz) {
    this.S = S; this.RES = RES; this.x0 = cx - S / 2; this.z0 = cz - S / 2; this.cell = S / RES;
    const n = (RES + 1) ** 2;
    this.data = new Float32Array(n * 4); // height, distance to road, grassiness, wetness
    this.rgb = new Uint8Array(n * 4);
  }
  at(i, j, k = 0) { return this.data[(j * (this.RES + 1) + i) * 4 + k]; }
  // same triangles as the mesh, so nothing floats or sinks
  sample(x, z, k = 0) {
    const R = this.RES;
    const fx = clamp((x - this.x0) / this.cell, 0, R - 1e-3), fz = clamp((z - this.z0) / this.cell, 0, R - 1e-3);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const b = this.at(i, j + 1, k), d = this.at(i + 1, j, k);
    if (u + v < 1) { const a = this.at(i, j, k); return a + u * (d - a) + v * (b - a); }
    const c = this.at(i + 1, j + 1, k); return c + (1 - u) * (b - c) + (1 - v) * (d - c);
  }
  textures() {
    const n = this.RES + 1;
    this.tex = new THREE.DataTexture(this.data, n, n, THREE.RGBAFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.needsUpdate = true;
    this.colTex = new THREE.DataTexture(this.rgb, n, n, THREE.RGBAFormat);
    this.colTex.colorSpace = THREE.SRGBColorSpace; this.colTex.needsUpdate = true;
    this.vec = new THREE.Vector4(this.x0, this.z0, this.cell, this.RES);
    return this;
  }
}
const GRID_GLSL = `
uniform sampler2D uH; uniform vec4 uGrid;
vec4 gH(ivec2 p){ return texelFetch(uH, clamp(p, ivec2(0), ivec2(int(uGrid.w))), 0); }
vec4 gridAt(vec2 xz){
  vec2 g = (xz - uGrid.xy) / uGrid.z; ivec2 i = ivec2(floor(g)); vec2 f = fract(g);
  vec4 b = gH(i + ivec2(0, 1)), d = gH(i + ivec2(1, 0));
  if (f.x + f.y < 1.0) { vec4 a = gH(i); return a + f.x * (d - a) + f.y * (b - a); }
  vec4 c = gH(i + ivec2(1, 1)); return c + (1.0 - f.x) * (b - c) + (1.0 - f.y) * (d - c);
}`;

// ---------------------------------------------------------------- ground
export function groundMaterial(o = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.rough ?? 0.95, metalness: 0, envMapIntensity: 0.6 });
  const rock = col(o.rock || '#8b8378'), sparkle = o.sparkle || 0, bump = o.bump ?? 0.4, vary = o.vary ?? 0.55, rockAmt = o.rockAmt ?? 0.85;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uNoise: { value: noiseTexture() }, uNrm: { value: normalTexture() }, uRock: { value: rock }, uShoulder: { value: col(o.shoulder || '#f0dca6') }, uShore: { value: col(o.shore || '#e6d6a4') },
      uSet: { value: new THREE.Vector4(sparkle, bump, vary, rockAmt) }, uWater: { value: o.waterY ?? -1e4 }, uWetG: { value: o.wet || 0 }, uTime: U.time, uCloud: U.cloud, uLay: { value: col(o.strata || '#ffffff') }, uLayK: { value: o.strata ? 1 : 0 } });
    sh.vertexShader = 'attribute float aRoad; varying float vRoad; varying vec3 vWP; varying vec3 vWN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWP = (modelMatrix * vec4(position, 1.0)).xyz; vWN = normal; vRoad = aRoad;');
    sh.fragmentShader = `varying float vRoad; varying vec3 vWP; varying vec3 vWN; uniform sampler2D uNoise, uNrm; uniform vec3 uRock, uShoulder, uShore; uniform vec4 uSet; uniform float uWater, uWetG, uTime, uCloud, uLayK; uniform vec3 uLay; ${CLOUD_GLSL}\n` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 gp = vWP.xz; float gd = length(vViewPosition); float gf = 1.0 / (1.0 + gd * 0.02);
        float n1 = texture2D(uNoise, gp * 0.0091).r, n2 = texture2D(uNoise, gp * 0.047 + 0.3).g, n3 = texture2D(uNoise, gp * 0.31).b, n4 = texture2D(uNoise, gp * 1.3).b;
        diffuseColor.rgb *= 1.0 + ((n1 - 0.5) * 0.7 + (n2 - 0.5) * 0.5 + (n3 - 0.5) * 0.7 * gf + (n4 - 0.5) * 0.5 * gf * gf) * uSet.z;
        float slope = 1.0 - normalize(vWN).y;
        float rk = smoothstep(0.2, 0.36, slope + (n2 - 0.5) * 0.16) * uSet.w;
        float lay = vWP.y + (n1 - 0.5) * 9.0 + (n2 - 0.5) * 2.0; // layers of coloured rock
        vec3 rockC = mix(uRock, uLay, uLayK * smoothstep(-0.25, 0.25, sin(lay * 0.9) * 0.6 + sin(lay * 0.37 + 1.0) * 0.6)) * (1.0 - uLayK * 0.3 * smoothstep(0.82, 0.95, sin(lay * 1.7 + 0.6)));
        diffuseColor.rgb = mix(diffuseColor.rgb, rockC * (0.55 + n3 * 0.5 + n1 * 0.35), rk);
        float sho = smoothstep(12.3, 11.6, vRoad + (n2 - 0.5) * 2.2 + (n3 - 0.5) * 1.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, uShoulder * (0.72 + n3 * 0.4 + (n4 - 0.5) * 0.4 * gf), sho);
        float above = vWP.y - uWater, beach = smoothstep(1.9, 0.9, above + (n2 - 0.5) * 1.0 + (n3 - 0.5) * 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, uShore * (0.8 + n3 * 0.35), beach);
        diffuseColor.rgb *= 1.0 - 0.38 * smoothstep(0.42, 0.05, above) * beach; // damp sand
        diffuseColor.rgb *= 1.0 - uWetG * 0.28;`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directDiffuse *= cloudShade(gp);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 dn = (texture2D(uNrm, gp * 0.17).xyz * 2.0 - 1.0) * 0.6 + (texture2D(uNrm, gp * 0.73).xyz * 2.0 - 1.0) * 0.5 * gf;
        normal = normalize(normal + (viewMatrix * vec4(dn.x, 0.0, dn.y, 0.0)).xyz * uSet.y);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uSet.x > 0.0) { // glitter: tiny facets that flash as the camera moves
          vec2 cellp = floor(gp * 14.0); float hsh = fract(sin(dot(cellp, vec2(12.9898, 78.233))) * 43758.5453);
          float tw = fract(hsh * 37.0 + dot(normalize(vViewPosition), vec3(3.1, 7.7, 5.3)) * 5.0);
          totalEmissiveRadiance += vec3(1.0, 1.05, 1.15) * step(0.985, hsh) * smoothstep(0.86, 1.0, tw) * uSet.x / (1.0 + gd * 0.05);
        }`);
  };
  return m;
}

// ---------------------------------------------------------------- grass
// A field of tufts that wraps around the camera. Every blade finds its own
// height, colour and thickness from the ground textures in the vertex shader.
export function makeGrass(grid, count, o = {}) {
  const size = count > 40000 ? 88 : count > 15000 ? 66 : 46;
  const r = mulberry32(77);
  const pos = [], idx = [], tuft = [];
  for (let b = 0; b < 3; b++) {
    const a = (b / 3) * Math.PI * 2 + 0.4, bx = Math.cos(a) * 0.13, bz = Math.sin(a) * 0.13, k = pos.length / 3;
    const s = Math.sin(a * 2.3), c = Math.cos(a * 2.3);
    for (const [w, h] of [[-1, 0], [1, 0], [-0.72, 0.5], [0.72, 0.5], [0, 1]]) { pos.push(w * 0.5, h, 0); tuft.push(bx, bz, s, c); }
    idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aTuft', new THREE.Float32BufferAttribute(tuft, 4));
  g.setIndex(idx);
  const off = new Float32Array(count * 2), rn = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) { off[i * 2] = r(); off[i * 2 + 1] = r(); for (let k = 0; k < 4; k++) rn[i * 4 + k] = r(); }
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 2));
  g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rn, 4));
  g.instanceCount = count;
  const ctr = { value: new THREE.Vector2() };
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      uH: { value: grid.tex }, uC: { value: grid.colTex }, uGrid: { value: grid.vec }, uCtr: ctr, uSize: { value: size }, uTime: U.time, uWindK: U.wind,
      uNoise: { value: noiseTexture() }, uCloud: U.cloud, uTall: { value: o.tall ?? 1 }, uRoot: { value: o.root ?? 0.5 }, uTint: { value: new THREE.Vector4(...col(o.tint || '#fff').toArray(), o.tint ? 0.85 : 0) }, uTip: { value: col(o.tip || '#e8ff9a') }, uAlt: { value: col(o.alt || '#c9d85a') },
    });
    sh.vertexShader = `attribute vec4 aTuft, aRnd; attribute vec2 aOff; uniform sampler2D uC, uNoise; uniform vec2 uCtr; uniform float uSize, uTime, uTall, uWindK, uRoot; uniform vec3 uTip, uAlt; uniform vec4 uTint;
      varying vec3 vGrass; varying float vCS; uniform float uCloud; ${CLOUD_GLSL} ${GRID_GLSL}\n` + sh.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `
        vec2 w = aOff * uSize;
        vec2 xz = w + floor((uCtr - w) / uSize + 0.5) * uSize;
        vec4 gd = gridAt(xz);
        float clump = texture2D(uNoise, xz * 0.021).g;
        float edge = length(xz - uCtr) / uSize;
        float hs = gd.z * smoothstep(10.6, 12.4, gd.y + (aRnd.x - 0.5)) * (1.0 - smoothstep(0.34, 0.5, edge)) * (0.4 + aRnd.y * 0.65) * (0.55 + clump * 0.95) * uTall;
        float near = 1.0 + edge * 1.6;
        float ca = aTuft.w, sa = aTuft.z, ang = aRnd.z * 6.283;
        vec2 dir = vec2(cos(ang + sa * 3.0), sin(ang + ca * 3.0));
        float t = position.y;
        float gust = texture2D(uNoise, xz * 0.0065 + uTime * vec2(-0.032, 0.014)).r;
        vec2 bend = vec2(0.75, -0.4) * ((gust - 0.35) * 1.5 + sin(uTime * 3.1 + xz.x * 0.7 + aRnd.w * 6.0) * 0.09) * uWindK + dir.yx * (aRnd.w - 0.3) * 0.65;
        vec3 transformed = vec3(xz.x + aTuft.x * 1.3, gd.x - 0.03, xz.y + aTuft.y * 1.3);
        transformed.xz += dir * position.x * 0.135 * near + bend * t * t * hs * 0.6;
        transformed.y += t * hs * (1.0 - 0.18 * dot(bend, bend) * t);
        if (hs < 0.07) transformed = vec3(0.0, -1e5, 0.0);
        vec3 gc = texelFetch(uC, ivec2((xz - uGrid.xy) / uGrid.z + 0.5), 0).rgb; gc = mix(gc, uTint.rgb, uTint.a);
        float shine = max(0.0, gust - 0.5) * 0.7; vCS = cloudShade(xz);
        vGrass = mix(gc * uRoot, mix(gc * 1.12, mix(uTip, uAlt, aRnd.x) * 0.62, 0.26 + shine + clump * 0.12), t * (0.55 + 0.45 * t)) * (0.86 + aRnd.w * 0.28);`);
    sh.fragmentShader = 'varying vec3 vGrass; varying float vCS;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vGrass;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float back = pow(max(dot(-normalize(vViewPosition), directionalLights[0].direction), 0.0), 3.0);
        reflectedLight.directDiffuse *= (1.0 + back * 1.1) * vCS;`);
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.receiveShadow = true;
  const f = new V3();
  mesh.userData.follow = (cam) => { cam.getWorldDirection(f); const l = Math.hypot(f.x, f.z) || 1; ctr.value.set(cam.position.x + (f.x / l) * size * 0.4, cam.position.z + (f.z / l) * size * 0.4); };
  return mesh;
}

// ---------------------------------------------------------------- leaves
const texCache = new Map();
function leafTexture(kind) {
  if (texCache.has(kind)) return texCache.get(kind);
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), r = mulberry32(kind.length * 31 + kind.charCodeAt(0));
  const shade = (v) => `rgb(${v | 0},${v | 0},${v | 0})`;
  if (kind === 'pine') {
    // a drooping needle spray: stem along +y (up in the texture)
    for (let k = 0; k < 420; k++) {
      const t = r(), y = N * (0.97 - t * 0.92), w = (1 - t * 0.82) * N * 0.46, s = r() < 0.5 ? -1 : 1, len = w * (0.5 + r() * 0.55);
      g.strokeStyle = shade(130 + r() * 120); g.lineWidth = 2.5 + r() * 2.5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(N / 2, y); g.lineTo(N / 2 + s * len, y - len * (0.28 + r() * 0.3) + r() * 10); g.stroke();
    }
  } else if (kind === 'palm') {
    for (let k = 0; k < 46; k++) for (const s of [-1, 1]) {
      const t = k / 46, y = N * (0.98 - t * 0.95), len = N * 0.47 * Math.sin(Math.PI * (0.12 + t * 0.86)) ** 0.7;
      g.fillStyle = shade(140 + r() * 110);
      g.beginPath(); g.moveTo(N / 2, y - 3); g.quadraticCurveTo(N / 2 + s * len * 0.6, y - 16, N / 2 + s * len, y - len * 0.42 - r() * 8); g.quadraticCurveTo(N / 2 + s * len * 0.5, y + 1, N / 2, y + 4); g.fill();
    }
    g.fillStyle = shade(225); g.fillRect(N / 2 - 3, 6, 6, N - 8);
  } else {
    const petals = kind === 'blossom', n = petals ? 95 : 120;
    for (let k = 0; k < n; k++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * N * 0.405, x = N / 2 + Math.cos(a) * d, y = N / 2 + Math.sin(a) * d;
      const s = (petals ? 13 : 17) * (0.75 + r() * 0.6), v = 135 + (k / n) * 75 + r() * 42;
      g.save(); g.translate(x, y); g.rotate(a + (r() - 0.5) * 2.4);
      g.fillStyle = shade(v);
      g.beginPath();
      if (petals) for (let p = 0; p < 5; p++) g.ellipse(Math.cos(p * 1.257) * s * 0.55, Math.sin(p * 1.257) * s * 0.55, s * 0.52, s * 0.42, p * 1.257, 0, 6.3);
      else { g.moveTo(-s, 0); g.quadraticCurveTo(0, -s * 0.78, s * 1.15, 0); g.quadraticCurveTo(0, s * 0.78, -s, 0); }
      g.fill();
      if (!petals) { g.strokeStyle = shade(Math.min(255, v + 34)); g.lineWidth = 1.5; g.beginPath(); g.moveTo(-s * 0.8, 0); g.lineTo(s, 0); g.stroke(); }
      g.restore();
    }
  }
  const d = g.getImageData(0, 0, N, N);
  for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] < 8) d.data[i] = d.data[i + 1] = d.data[i + 2] = 165;
  const t = new THREE.DataTexture(new Uint8Array(d.data.buffer.slice(0)), N, N, THREE.RGBAFormat);
  Object.assign(t, { colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4, flipY: true, needsUpdate: true });
  texCache.set(kind, t);
  return t;
}

export function leafMaterial(kind = 'leaf', o = {}) {
  const m = new THREE.MeshLambertMaterial({ map: leafTexture(kind), alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true });
  const p = new THREE.Vector3(o.sway ?? 0.022, o.base ?? 2, o.flutter ?? 0.05), glow = { value: o.glow ?? 0.55 };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: U.time, uWindK: U.wind, uSway: { value: p }, uGlow: glow });
    sh.vertexShader = 'uniform float uTime, uWindK; uniform vec3 uSway;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 ip = vec3(0.0);
      #ifdef USE_INSTANCING
        ip = instanceMatrix[3].xyz;
      #endif
      float sh0 = max(0.0, position.y - uSway.y), sp = uTime * 1.35 + ip.x * 0.09 + ip.z * 0.07;
      transformed.x += (sin(sp) + 0.4 * sin(sp * 2.3)) * sh0 * uSway.x * uWindK + sin(uTime * 4.7 + position.y * 5.0 + position.x * 3.0) * uSway.z * uWindK;
      transformed.z += cos(sp * 0.83) * sh0 * uSway.x * 0.7 * uWindK + cos(uTime * 4.1 + position.x * 4.0) * uSway.z * uWindK;`);
    sh.fragmentShader = 'uniform float uGlow;\n' + sh.fragmentShader
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float back = pow(max(dot(-normalize(vViewPosition), directionalLights[0].direction), 0.0), 3.0);
        reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * back * uGlow * 0.32;`);
  };
  return m;
}

// Bunches of leaf cards over a few spheres, with soft round normals.
export function canopy({ clumps, count = 90, size = 1.5, seed = 3, cols = ['#4fae35'], dark = 0.42 }) {
  const r = mulberry32(seed);
  const P = [], N = [], UV = [], C = [], I = [];
  const ctr = new V3(); let w = 0, lo = 1e9, hi = -1e9;
  for (const c of clumps) { const k = c[3] ** 2; ctr.x += c[0] * k; ctr.y += c[1] * k; ctr.z += c[2] * k; w += k; lo = Math.min(lo, c[1] - c[3]); hi = Math.max(hi, c[1] + c[3]); }
  ctr.multiplyScalar(1 / w);
  const pal = cols.map(col), dir = new V3(), n = new V3(), t = new V3(), b = new V3(), p = new V3(), nn = new V3(), c0 = new THREE.Color();
  for (let k = 0; k < count; k++) {
    let q = r() * w, ci = 0; while (q > clumps[ci][3] ** 2 && ci < clumps.length - 1) { q -= clumps[ci][3] ** 2; ci++; }
    const c = clumps[ci];
    const y = r() * 1.65 - 0.65, a = r() * 6.283, rr = Math.sqrt(Math.max(0, 1 - y * y));
    dir.set(Math.cos(a) * rr, y, Math.sin(a) * rr).normalize();
    p.set(c[0], c[1], c[2]).addScaledVector(dir, c[3] * (0.74 + r() * 0.26));
    n.copy(dir).add(t.set(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.1)).normalize();
    t.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(n).normalize(); b.crossVectors(n, t);
    nn.copy(p).sub(ctr).multiplyScalar(0.45 / c[3]).add(dir).add({ x: 0, y: 0.3, z: 0 }).normalize();
    const s = size * (0.75 + r() * 0.5), h = clamp((p.y - lo) / (hi - lo), 0, 1);
    c0.copy(pal[Math.floor(r() * pal.length)]).multiplyScalar((0.5 + 0.62 * Math.pow(h, 0.8)) * (0.88 + r() * 0.26));
    const i0 = P.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      P.push(p.x + (t.x * u + b.x * v) * s * 0.5, p.y + (t.y * u + b.y * v) * s * 0.5, p.z + (t.z * u + b.z * v) * s * 0.5);
      N.push(nn.x, nn.y, nn.z); UV.push(u * 0.5 + 0.5, v * 0.5 + 0.5); C.push(c0.r, c0.g, c0.b);
    }
    I.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }
  return { leaves: cardGeo(P, N, UV, C, I), core: clumps.map((c, i) => part(new THREE.IcosahedronGeometry(1, 1), pal[i % pal.length].clone().multiplyScalar(dark), [c[0], c[1], c[2]], [0, 0, 0], c[3] * 0.76)) };
}
function cardGeo(P, N, UV, C, I) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  return g;
}

// Trunk with a gentle bend, a root flare and a few boughs.
export function trunk(h, r0, r1, bend = 0.3, c1 = '#7d5636', boughs = [], c2 = '#5c3d26') {
  const g = new THREE.CylinderGeometry(1, 1, 1, 9, 6, true), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5, a = Math.atan2(p.getZ(i), p.getX(i));
    const rad = lerp(r0, r1, Math.pow(t, 0.7)) * (1 + 0.7 * Math.pow(1 - t, 6)) * (1 + 0.1 * Math.sin(a * 4 + t * 3));
    p.setXYZ(i, Math.cos(a) * rad + Math.sin(t * 2.6) * bend, t * h, Math.sin(a) * rad + Math.sin(t * 1.9 + 1) * bend * 0.5 - Math.sin(1) * bend * 0.5);
  }
  g.computeVertexNormals();
  return [part(g, c1), ...boughs.map(([x, y, z, x2, y2, z2, r]) => {
    const a = new V3(x, y, z), b = new V3(x2, y2, z2), d = b.clone().sub(a), len = d.length();
    const m = new THREE.Matrix4().compose(a.add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize()), new V3(1, 1, 1));
    return { geo: new THREE.CylinderGeometry(r * 0.55, r, len, 6, 1, true), color: col(c2), matrix: m };
  })];
}

// Conifer: whorls of drooping needle sprays round a straight trunk.
export function conifer({ h = 9, r = 2.7, tiers = 8, seed = 4, cols = ['#2f7f45', '#3a9152'], snow = 0, trunkCol = '#6b4a30' }) {
  const rn = mulberry32(seed), P = [], N = [], UV = [], C = [], I = [];
  const pal = cols.map(col), white = col('#f3f8ff').multiplyScalar(1.75), c0 = new THREE.Color(), core = [];
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1), y = 1.5 + t * (h - 1.9), rad = r * Math.pow(1 - t * 0.9, 0.92), n = Math.max(4, Math.round(9 - t * 4)), tw = rn() * 6;
    core.push(part(new THREE.ConeGeometry(1, 1, 8, 1, true), pal[0].clone().multiplyScalar(0.42), [0, y + 0.35, 0], [0, 0, 0], [rad * 0.72, h / tiers * 1.7, rad * 0.72]));
    for (let j = 0; j < n; j++) {
      const a = tw + (j / n) * 6.283 + (rn() - 0.5) * 0.4, L = rad * (0.95 + rn() * 0.3), W = L * 0.98, dx = Math.cos(a), dz = Math.sin(a), droop = 0.42 + rn() * 0.16;
      c0.copy(pal[Math.floor(rn() * pal.length)]).multiplyScalar(0.72 + t * 0.4 + rn() * 0.14);
      const i0 = P.length / 3;
      // two-segment card that droops at the tip
      for (const [u, v] of [[-1, 0], [1, 0], [-1, 0.55], [1, 0.55], [-1, 1], [1, 1]]) {
        const out = 0.05 + v * L, dy = 0.42 * L * 0.5 - v * v * L * droop - Math.abs(u) * W * 0.12;
        P.push(dx * out - dz * u * W * 0.5, y + dy, dz * out + dx * u * W * 0.5);
        const nn = new V3(dx * 0.85, 0.75, dz * 0.85).normalize(); N.push(nn.x, nn.y, nn.z);
        UV.push(u * 0.5 + 0.5, v);
        const e = snow * smoothstep(0.1, 0.65, v + rn() * 0.2), dk = 0.7 + v * 0.42; C.push(lerp(c0.r * dk, white.r, e), lerp(c0.g * dk, white.g, e), lerp(c0.b * dk, white.b, e));
      }
      I.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2, i0 + 2, i0 + 3, i0 + 4, i0 + 3, i0 + 5, i0 + 4);
    }
  }
  if (snow) core.push(part(new THREE.ConeGeometry(0.42, 1.1, 7), '#f3f8ff', [0, h + 0.1, 0]));
  return { leaves: cardGeo(P, N, UV, C, I), core: [...trunk(h * 0.75, 0.38, 0.12, 0.05, trunkCol), ...core] };
}

// Palm: curved ringed trunk and arching fronds.
export function palm({ h = 9, seed = 5, fronds = 13, len = 4.6, lean = 1.7, cols = ['#4fae3a', '#69c24a'], nuts = true }) {
  const rn = mulberry32(seed), P = [], N = [], UV = [], C = [], I = [], pal = cols.map(col), c0 = new THREE.Color();
  const g = new THREE.CylinderGeometry(1, 1, 1, 9, 14, true), p = g.attributes.position;
  const at = (t) => [Math.pow(t, 1.8) * lean, t * h];
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5, a = Math.atan2(p.getZ(i), p.getX(i)), [ox, y] = at(t);
    const rad = lerp(0.36, 0.2, t) * (1 + 0.8 * Math.pow(1 - t, 8)) * (1 + 0.09 * (Math.round(t * 14) % 2));
    p.setXYZ(i, Math.cos(a) * rad + ox, y, Math.sin(a) * rad);
  }
  g.computeVertexNormals();
  const [tx, ty] = at(1), SEG = 6;
  for (let k = 0; k < fronds; k++) {
    const a = k * 2.4 + rn() * 0.5, up = 0.95 - (k / fronds) * 1.15, L = len * (0.85 + rn() * 0.3), dx = Math.cos(a), dz = Math.sin(a), W = L * 0.42;
    c0.copy(pal[k % pal.length]).multiplyScalar(1.05 - (k / fronds) * 0.35);
    const i0 = P.length / 3;
    for (let s = 0; s <= SEG; s++) for (const u of [-1, 0, 1]) {
      const v = s / SEG, out = v * L * (0.96 - v * 0.14), y = ty + v * L * up - v * v * L * 0.95 - Math.abs(u) * W * 0.26;
      P.push(tx + dx * out - dz * u * W * 0.5, y, dz * out + dx * u * W * 0.5);
      const nn = new V3(dx * (0.2 + v * 0.7) - dz * u * 0.4, 0.85, dz * (0.2 + v * 0.7) + dx * u * 0.4).normalize(); N.push(nn.x, nn.y, nn.z);
      UV.push(u * 0.5 + 0.5, v); const e = 0.72 + v * 0.4; C.push(c0.r * e, c0.g * e, c0.b * e);
    }
    for (let s = 0; s < SEG; s++) for (let u = 0; u < 2; u++) { const q = i0 + s * 3 + u; I.push(q, q + 1, q + 3, q + 1, q + 4, q + 3); }
  }
  const core = [part(g, '#a88458')];
  if (nuts) for (let k = 0; k < 4; k++) core.push(part(new THREE.SphereGeometry(0.27, 10, 8), '#6b4423', [tx + Math.cos(k * 1.7) * 0.4, ty - 0.35, Math.sin(k * 1.7) * 0.4]));
  return { leaves: cardGeo(P, N, UV, C, I), core };
}

export const solid = (parts) => mergeParts(parts);

// ---------------------------------------------------------------- water
export function waterMaterial(o, grid, a) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: o.rough ?? 0.07, metalness: 0.0, transparent: true, envMapIntensity: 1.35, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.ZeroFactor }); // alpha 0: fully reflective
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      uNrm: { value: normalTexture() }, uNoise: { value: noiseTexture() }, uTime: U.time, uH: { value: grid.tex }, uGrid: { value: grid.vec },
      uShallow: { value: col(o.shallow) }, uDeep: { value: col(o.deep) }, uFoam: { value: col(o.foam || '#ffffff') },
      uW: { value: new THREE.Vector4(o.wave ?? 0.35, o.clarity ?? 0.42, o.foamAmt ?? 1, o.flow ?? 1) }, uDim: { value: a.night ? 0.35 : 1 },
    });
    sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWP = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = `varying vec3 vWP; uniform sampler2D uNrm, uNoise; uniform float uTime, uDim; uniform vec3 uShallow, uDeep, uFoam; uniform vec4 uW; ${GRID_GLSL}\n` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 wp = vWP.xz; float wt = uTime * uW.w;
        float depth = max(0.0, vWP.y - gridAt(wp).x);
        float murk = 1.0 - exp(-depth * uW.y);
        diffuseColor.rgb = mix(uShallow, uDeep, murk);
        float cau = texture2D(uNoise, wp * 0.09 + wt * 0.013).g + texture2D(uNoise, wp * 0.11 - wt * 0.011).g;
        diffuseColor.rgb += uShallow * pow(max(0.0, 1.0 - abs(cau - 1.0) * 5.0), 2.0) * 0.35 * exp(-depth * 0.7);
        float fn = texture2D(uNoise, wp * 0.13 + vec2(wt * 0.01, 0.0)).b * 0.6 + texture2D(uNoise, wp * 0.05).g * 0.4;
        float band = 0.5 + 0.5 * sin(depth * 6.5 - wt * 1.3 + fn * 7.0);
        float foam = smoothstep(0.42, 0.02, depth - fn * 0.24) + smoothstep(0.62, 0.95, band) * smoothstep(1.1, 0.1, depth) * 0.75 * fn * 1.5;
        foam = clamp(foam * uW.z, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, uFoam, foam);
        diffuseColor.a = mix(smoothstep(0.0, 0.22, depth) * mix(0.55, 0.97, murk), 0.95, foam);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.9, foam);')
      .replace('#include <normal_fragment_maps>', `
        vec3 wn = texture2D(uNrm, wp * 0.045 + wt * vec2(0.012, 0.007)).xyz + texture2D(uNrm, wp * 0.093 - wt * vec2(0.015, 0.011)).xyz + texture2D(uNrm, wp * 0.31 + wt * vec2(0.03, -0.02)).xyz * 0.6 - vec3(1.3, 1.3, 0.0);
        normal = normalize((viewMatrix * vec4(normalize(vec3(wn.x * uW.x, 1.0, wn.y * uW.x)), 0.0)).xyz);`);
  };
  return m;
}

// ---------------------------------------------------------------- far mountains
export function makeMountains(cx, cz, o, seed = 1) {
  const A = 300, B = 26, r0 = 540, r1 = 1300;
  const g = new THREE.PlaneGeometry(1, 1, A, B), p = g.attributes.position, c = new Float32Array(p.count * 3);
  const low = col(o.low), rock = col(o.rock), cap = col(o.cap), t = new THREE.Color();
  const ridge = (x, z) => { let s = 0, a = 1, f = 1, w = 1, tot = 0; for (let k = 0; k < 5; k++) { let n = 1 - Math.abs(noise2(x * f + k * 7.3, z * f + k * 3.1)) * 1.7; n *= n * w; s += n * a; tot += a; w = clamp(n * 1.6, 0, 1); a *= 0.5; f *= 2.07; } return s / tot; };
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5, v = 0.5 - p.getY(i), an = u * Math.PI * 2, r = lerp(r0, r1, Math.pow(v, 1.25));
    // sample on a cylinder so the ring closes without a seam
    const px = Math.cos(an) * (1.9 + v * 1.3) + seed * 13.7, pz = Math.sin(an) * (1.9 + v * 1.3) - seed * 5.1;
    const env = smoothstep(0, 0.42, v) * (1 - smoothstep(0.78, 1, v) * 0.5), big = 0.55 + 0.75 * clamp(fbm(px * 0.8, pz * 0.8, 2) + 0.5, 0, 1);
    const k = o.smooth ? clamp(fbm(px * 1.6, pz * 1.6, 3) * 1.1 + 0.45, 0, 1.3) : ridge(px * 0.9, pz * 0.9);
    const h = (o.base ?? 8) + env * big * k * o.h;
    p.setXYZ(i, cx + Math.sin(an) * r, h, cz + Math.cos(an) * r);
    const hn = h / o.h + noise2(px * 9, pz * 9) * 0.07;
    t.copy(low).lerp(rock, smoothstep(o.line ?? 0.16, (o.line ?? 0.16) + 0.2, hn)).lerp(cap, smoothstep(o.snow ?? 0.5, (o.snow ?? 0.5) + 0.1, hn));
    c.set([t.r, t.g, t.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.computeVertexNormals();
  // weld the normals where the ring meets itself
  const n = g.attributes.normal;
  for (let j = 0; j <= B; j++) { const a = j * (A + 1), b = a + A; const v = new V3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: !o.smooth, side: THREE.DoubleSide, envMapIntensity: 0.5 }));
  m.frustumCulled = false;
  return m;
}

// ---------------------------------------------------------------- road surface
// Worn driving lines, patchy tarmac, passing cloud shadows, and puddles in the rain.
// gloss: how much a dry road mirrors the world; ice: slippery-looking patches.
// The alpha channel tells the post-processing how reflective each spot is.
export function roadMaterial(map, o = {}) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.88, metalness: 0, envMapIntensity: o.wet ? 1.3 : 0.5 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uNoise: { value: noiseTexture() }, uNrm: { value: normalTexture() }, uTime: U.time, uCloud: U.cloud, uWet: { value: o.wet || 0 }, uWear: { value: o.wear ?? 0.16 }, uShine: { value: new THREE.Vector2(o.gloss || 0, o.ice || 0) } });
    sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWP = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = `varying vec3 vWP; uniform sampler2D uNoise, uNrm; uniform float uTime, uWet, uWear, uCloud; uniform vec2 uShine; ${CLOUD_GLSL}\n` + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 gp = vWP.xz; float gd = length(vViewPosition), gf = 1.0 / (1.0 + gd * 0.03);
        float n1 = texture2D(uNoise, gp * 0.021).g, n2 = texture2D(uNoise, gp * 0.13).b, n3 = texture2D(uNoise, gp * 0.9).b;
        float lane = abs(vMapUv.x - 0.5) * 16.0;
        float tyre = exp(-pow((lane - 1.4) / 0.42, 2.0)) + exp(-pow((lane - 3.6) / 0.5, 2.0)) * 0.7;
        tyre *= 0.55 + 0.6 * n1;
        diffuseColor.rgb *= 1.0 + (n1 - 0.5) * 0.3 + (n2 - 0.5) * 0.2 + (n3 - 0.5) * 0.34 * gf;
        diffuseColor.rgb *= 1.0 - tyre * uWear;
        diffuseColor.rgb *= 1.0 - smoothstep(6.8, 8.0, lane) * 0.16;
        float puddle = smoothstep(0.56, 0.63, texture2D(uNoise, gp * 0.017 + 0.37).g * 0.75 + n2 * 0.25 + smoothstep(5.0, 8.0, lane) * 0.07) * uWet;
        diffuseColor.rgb *= 1.0 - uWet * (0.42 + puddle * 0.25);
        float ice = smoothstep(0.5, 0.62, texture2D(uNoise, gp * 0.023 + 0.11).g * 0.8 + n2 * 0.2) * uShine.y;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.44, 0.62, 0.78), ice * 0.45);
        float shine = max(uShine.x * (0.75 + 0.5 * n1 - 0.3 * n3 * gf), max(ice * 0.8, uWet * mix(0.5 + n2 * 0.12, 0.95, puddle)));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor *= 1.0 - tyre * 0.22; roughnessFactor = mix(roughnessFactor, mix(0.32 + n3 * 0.2, 0.03, puddle), uWet); roughnessFactor = mix(roughnessFactor, 0.2, ice); roughnessFactor = mix(roughnessFactor, 0.46, uShine.x * 0.8);`)
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.a = 1.0 - clamp(shine, 0.0, 0.95);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 rn = (texture2D(uNrm, gp * 0.62).xy * 2.0 - 1.0) * 0.32 * gf * (1.0 - puddle) * (1.0 - ice * 0.8);
        rn += (texture2D(uNrm, gp * 0.35 + uTime * 0.09).xy + texture2D(uNrm, gp * 0.41 - uTime * 0.07).xy - 1.0) * 0.07 * puddle;
        normal = normalize(normal + (viewMatrix * vec4(rn.x, 0.0, rn.y, 0.0)).xyz);`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n float cs = cloudShade(gp); reflectedLight.directDiffuse *= cs; reflectedLight.directSpecular *= cs;');
  };
  return m;
}

// ---------------------------------------------------------------- rocks
const rockCache = new Map();
export function rockGeo(seed = 1, moss = '#6f9a4a', base = '#8d8a86', detail = 2) {
  const key = `${seed}${moss}${base}${detail}`;
  if (rockCache.has(key)) return rockCache.get(key);
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, c = new Float32Array(p.count * 3);
  const A = col(base), B = col(moss), t = new THREE.Color(), v = new V3(), planes = [], r = mulberry32(seed * 91);
  for (let k = 0; k < 9; k++) planes.push([new V3(r() - 0.5, r() - 0.4, r() - 0.5).normalize(), 0.62 + r() * 0.25]);
  for (let i = 0; i < p.count; i++) { // chip flat faces off a ball
    v.fromBufferAttribute(p, i).normalize();
    let d = 1; for (const [n, h] of planes) { const k = v.dot(n); if (k > 0.01) d = Math.min(d, h / k); }
    v.multiplyScalar(d * (1 + noise2(v.x * 3 + seed, v.z * 3 + v.y * 2) * 0.12)); p.setXYZ(i, v.x, v.y * 0.85, v.z);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const m = smoothstep(0.55, 0.85, n.getY(i) + noise2(p.getX(i) * 4, p.getZ(i) * 4) * 0.3);
    t.copy(A).multiplyScalar(0.72 + 0.4 * clamp(p.getY(i) + 0.4, 0, 1) + noise2(p.getX(i) * 6, p.getY(i) * 6) * 0.14).lerp(B, m);
    c.set([t.r, t.g, t.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv');
  g.userData.shared = true;
  rockCache.set(key, g);
  return g;
}

// ---------------------------------------------------------------- tree kits: near and far versions
const kits = new Map();
const OAK = [[0, 4.3, 0, 1.9], [1.45, 3.6, 0.5, 1.4], [-1.3, 3.8, -0.7, 1.45], [0.2, 5.7, 0.2, 1.35], [-0.3, 3.7, 1.35, 1.25], [0.5, 3.8, -1.4, 1.2]];
const BOUGHS = [[0.1, 2.0, 0, 1.3, 3.5, 0.4, 0.15], [0, 2.2, 0, -1.2, 3.6, -0.6, 0.14], [0.1, 2.4, 0, -0.2, 3.7, 1.2, 0.12]];
export const TREES = {
  oak: { leaf: 'leaf', glow: 0.6, make: (far, s) => crown(far, OAK, 150, 1.35, s, ['#4fa62f', '#5cb83a', '#6cc542', '#459a2c'], trunk(3.9, 0.42, 0.2, 0.28, '#7d5a3c', far ? [] : BOUGHS)) },
  lime: { leaf: 'leaf', glow: 0.7, make: (far, s) => crown(far, [[0, 4.6, 0, 1.7], [0.5, 6.1, 0.2, 1.35], [-0.6, 3.6, 0.4, 1.3], [0.7, 3.5, -0.5, 1.25]], 125, 1.25, s, ['#86c93a', '#9ad645', '#77ba33'], trunk(3.9, 0.3, 0.16, -0.25, '#8a6a4a')) },
  autumn: { leaf: 'leaf', glow: 0.8, make: (far, s) => crown(far, OAK, 140, 1.35, s, ['#f08a24', '#e8602c', '#f7b733', '#d9482b'], trunk(3.9, 0.4, 0.19, 0.3, '#6b4a34', far ? [] : BOUGHS)) },
  blossom: { leaf: 'blossom', glow: 0.55, make: (far, s) => crown(far, OAK, 150, 1.4, s, ['#ff9fce', '#ffb9dd', '#ffcfe8', '#ff8cc2'], trunk(3.8, 0.36, 0.17, 0.42, '#5f4336', far ? [] : BOUGHS), 0.62) },
  fruit: {
    leaf: 'leaf', glow: 0.55, make: (far, s) => {
      const k = crown(far, OAK, 150, 1.3, s, ['#3f9a30', '#4aa838', '#57b540'], trunk(3.8, 0.4, 0.2, -0.25, '#7a5638', far ? [] : BOUGHS));
      if (!far) for (let i = 0; i < 16; i++) { const c = OAK[i % OAK.length], a = i * 2.4, y = -0.35 + (i % 4) * 0.25, q = Math.sqrt(1 - y * y); k.core.push(part(new THREE.SphereGeometry(0.25, 10, 8), i % 5 ? '#ff2e35' : '#ff6a2b', [c[0] + Math.cos(a) * q * c[3] * 1.05, c[1] + y * c[3] * 1.05, c[2] + Math.sin(a) * q * c[3] * 1.05])); }
      return k;
    },
  },
  cottonPink: { leaf: 'blossom', glow: 0.6, make: (far, s) => crown(far, OAK, 150, 1.5, s, ['#ff9fd6', '#ffb4e0', '#ffc8ea'], trunk(3.6, 0.3, 0.2, 0.1, '#fff0d6'), 0.8) },
  cottonBlue: { leaf: 'blossom', glow: 0.6, make: (far, s) => crown(far, OAK, 150, 1.5, s, ['#8fd0ff', '#a9ddff', '#c4e9ff'], trunk(3.6, 0.3, 0.2, 0.1, '#fff0d6'), 0.8) },
  frosty: { leaf: 'blossom', glow: 0.3, make: (far, s) => crown(far, OAK, 140, 1.35, s, ['#f6faff', '#ffffff', '#e8f2ff'], trunk(3.8, 0.34, 0.16, 0.35, '#8d8178', far ? [] : BOUGHS), 0.95) },
  pine: { leaf: 'pine', glow: 0.25, make: (far, s) => conifer({ h: 9, r: 2.7, tiers: far ? 4 : 8, seed: s, cols: ['#3f9a50', '#4fae5e', '#358845'] }) },
  snowpine: { leaf: 'pine', glow: 0.2, make: (far, s) => conifer({ h: 9, r: 2.8, tiers: far ? 4 : 8, seed: s, cols: ['#3a8f6c', '#45a078', '#2f7d5e'], snow: 0.9 }) },
  palm: { leaf: 'palm', glow: 0.7, make: (far, s) => palm({ seed: s, fronds: far ? 8 : 14, lean: 1.2 + (s % 3) * 0.7, h: 8 + (s % 4) }) },
  jungle: { leaf: 'leaf', glow: 0.55, make: (far, s) => crown(far, [[0, 8.6, 0, 2.3], [2.2, 7.9, 0.6, 1.8], [-2.1, 8.1, -0.8, 1.9], [0.3, 8, 2.2, 1.7], [0.5, 8.2, -2.2, 1.7], [0, 10.1, 0.2, 1.7]], 190, 1.9, s, ['#2f8f3a', '#3da243', '#257a34', '#56b548'], trunk(8, 0.62, 0.3, 0.5, '#6e5a44', far ? [] : [[0.3, 5.5, 0.2, 2, 7.6, 0.6, 0.22], [0.2, 5.8, 0.1, -1.9, 7.8, -0.7, 0.2]])) },
  bush: { leaf: 'leaf', glow: 0.5, make: (far, s) => crown(far, [[0, 0.55, 0, 0.95], [0.85, 0.45, 0.3, 0.7], [-0.75, 0.45, -0.25, 0.75], [0.1, 0.45, -0.8, 0.65]], 75, 0.72, s, ['#4a9f33', '#58b23d', '#3f8f2c', '#6cc04a'], []) },
  fern: { leaf: 'palm', glow: 0.7, make: (far, s) => { const k = palm({ seed: s, fronds: far ? 6 : 11, len: 2.6, lean: 0, h: 0.5, cols: ['#3f9d3a', '#57b545'], nuts: false }); return k; } },
};
function crown(far, clumps, count, size, seed, cols, tr, dark = 0.45) {
  const k = canopy({ clumps: far ? clumps.slice(0, 4) : clumps, count: far ? 34 : count, size: far ? size * 1.9 : size, seed, cols, dark });
  if (far) k.core = k.core.map((c) => ({ ...c, geo: new THREE.IcosahedronGeometry(1, 0) }));
  k.core.push(...tr);
  return k;
}
export function treeKit(kind, far, seed = 5) {
  const key = `${kind}${far}${seed}`;
  if (!kits.has(key)) {
    const k = TREES[kind].make(far, seed);
    const o = { leaves: k.leaves, core: mergeParts(k.core) };
    o.leaves.userData.shared = o.core.userData.shared = true;
    kits.set(key, o);
  }
  return kits.get(key);
}
