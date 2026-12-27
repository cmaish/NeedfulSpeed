// Graphics core: quality tiers, tileable noise, atmosphere (time of day and
// weather), the cloud sky, sun-tinted haze and image based lighting.
import * as THREE from 'three';
import { mulberry32, clamp } from './util.js';

// ---------------------------------------------------------------- quality tiers
export const TIERS = {
  low: { name: 'low', post: false, samples: 0, shadow: 1024, grass: 0, terrain: 200, ao: false, rays: false, ssr: 0, pr: 1, bloom: false },
  medium: { name: 'medium', post: true, samples: 2, shadow: 1024, grass: 9000, terrain: 220, ao: false, rays: false, ssr: 12, pr: 1.25, bloom: true },
  high: { name: 'high', post: true, samples: 4, shadow: 2048, grass: 26000, terrain: 280, ao: true, rays: true, ssr: 20, pr: 1.5, bloom: true },
  ultra: { name: 'ultra', post: true, samples: 4, shadow: 4096, grass: 60000, terrain: 320, ao: true, rays: true, ssr: 30, pr: 2, bloom: true },
};

// ---------------------------------------------------------------- shared uniforms
export const U = {
  time: { value: 0 },
  sunDir: { value: new THREE.Vector3(0, 1, 0) },
  sunCol: { value: new THREE.Color('#ffffff') },
  wind: { value: 1 },
  cloud: { value: 0.45 },
  viewH: { value: 720 },
  puffLit: { value: new THREE.Color('#ffffff') },
  puffDark: { value: new THREE.Color('#9aa6c4') },
};

// ---------------------------------------------------------------- tileable noise
function lattice(seed, size) {
  const r = mulberry32(seed), a = new Float32Array(size * size);
  for (let i = 0; i < a.length; i++) a[i] = r();
  return a;
}
function tileNoise(lat, size, x, y) { // smooth value noise, period = size
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % size) + size) % size, x1 = (x0 + 1) % size, y0 = ((yi % size) + size) % size, y1 = (y0 + 1) % size;
  const a = lat[y0 * size + x0], b = lat[y0 * size + x1], c = lat[y1 * size + x0], d = lat[y1 * size + x1];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function tileFbm(seed, base, oct, N) {
  const out = new Float32Array(N * N);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const s = base << o, lat = lattice(seed + o * 17, s), k = s / N;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) out[y * N + x] += tileNoise(lat, s, x * k, y * k) * amp;
    tot += amp; amp *= 0.5;
  }
  let lo = 1e9, hi = -1e9;
  for (let i = 0; i < out.length; i++) { out[i] /= tot; lo = Math.min(lo, out[i]); hi = Math.max(hi, out[i]); }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
  return out;
}
let _noise = null, _normal = null;
export function noiseTexture() {
  if (_noise) return _noise;
  const N = 256;
  const a = tileFbm(11, 4, 5, N), b = tileFbm(57, 8, 4, N), c = tileFbm(91, 32, 3, N), r = mulberry32(5);
  const d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { d[i * 4] = a[i] * 255; d[i * 4 + 1] = b[i] * 255; d[i * 4 + 2] = c[i] * 255; d[i * 4 + 3] = r() * 255; }
  _noise = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  Object.assign(_noise, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
  return _noise;
}
// tangent-space normal map made from fine noise (rg) - used by ground, road and water
export function normalTexture() {
  if (_normal) return _normal;
  const N = 256;
  const h = tileFbm(203, 8, 5, N), d = new Uint8Array(N * N * 4);
  const at = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const nx = (at(x - 1, y) - at(x + 1, y)) * 7, ny = (at(x, y - 1) - at(x, y + 1)) * 7, l = Math.hypot(nx, ny, 1), i = (y * N + x) * 4;
    d[i] = (nx / l * 0.5 + 0.5) * 255; d[i + 1] = (ny / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = h[y * N + x] * 255;
  }
  _normal = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  Object.assign(_normal, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  return _normal;
}

// ---------------------------------------------------------------- haze that glows towards the sun
// Replaces three's fog chunks for every material in the game.
{
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogPos;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n vFogPos = mvPosition.xyz;\n#endif';
  C.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; varying vec3 vFogPos;\n #ifdef FOG_EXP2\n uniform float fogDensity;\n #else\n uniform float fogNear; uniform float fogFar;\n #endif\n#endif';
  C.fog_fragment = `#ifdef USE_FOG
    float fogD = length(vFogPos);
    #ifdef FOG_EXP2
      float fogK = 1.0 - exp(-pow(fogD * fogDensity, 1.4));
    #else
      float fogK = smoothstep(fogNear, fogFar, fogD);
    #endif
    vec3 fogC = fogColor;
    #if ( defined(STANDARD) || defined(LAMBERT) ) && NUM_DIR_LIGHTS > 0
      float fogS = max(dot(vFogPos / max(fogD, 0.001), directionalLights[0].direction), 0.0);
      fogC += directionalLights[0].color * (0.10 * pow(fogS, 4.0) + 0.12 * pow(fogS, 24.0));
    #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogC, fogK);
  #endif`;
}

// ---------------------------------------------------------------- atmosphere
const col = (h) => new THREE.Color(h);
const mix = (a, b, t) => col(a).lerp(col(b), t);
const dirFrom = (az, el) => new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize();

export const TIMES = {
  day: { name: 'Day', emoji: '☀️' },
  sunset: { name: 'Sunset', emoji: '🌇' },
  night: { name: 'Night', emoji: '🌙' },
};
export const WEATHERS = {
  clear: { name: 'Sunny', emoji: '🌤️' },
  rain: { name: 'Rainy', emoji: '🌧️' },
  snow: { name: 'Snowy', emoji: '❄️' },
};

// Work out all the lighting for a theme at a given time of day and weather.
export function atmosphere(theme, time = 'day', weather = 'clear') {
  const s = theme.sky;
  const a = {
    time, weather, night: false,
    top: col(s.top), mid: col(s.mid), bottom: col(s.bottom), fog: col(s.fog), sunCol: col(s.sun || '#fff1c4'),
    sunDir: dirFrom(theme.sunAz ?? -0.82, theme.sunEl ?? 0.72),
    light: col(theme.sun[0]), lightInt: theme.sun[1] * 1.55,
    hemiSky: col(theme.hemi[0]), hemiGround: col(theme.hemi[1]), hemiInt: theme.hemi[2] * 0.95,
    density: theme.density ?? 0.00125,
    cover: theme.cover ?? 0.5, cloudLit: col(theme.cloudLit || '#ffffff'), cloudDark: col(theme.cloudDark || '#a9c3e6'),
    stars: 0, moon: 0, env: theme.env ?? 0.85, exposure: theme.exposure ?? 1.0,
    grade: { sat: 1.12, con: 1.08, vig: 0.28, shadow: [0.98, 0.99, 1.05], high: [1.03, 1.01, 0.97], ...(theme.grade || {}) },
    glow: 1, wet: 0,
  };
  if (theme.space) { a.time = 'space'; a.night = true; a.stars = 1; return a; }
  if (theme.dusk && time !== 'night') { // a world where it is always lantern time, but never too dark
    a.night = true; a.moon = 1; a.stars = 0.55; a.sunDir = dirFrom(theme.sunAz ?? -0.7, theme.sunEl ?? 0.5); a.glow = 1.25;
    if (time === 'sunset') { a.top.lerp(col('#7a2f6a'), 0.5); a.mid.lerp(col('#ff7a4a'), 0.6); a.bottom.lerp(col('#ffb35a'), 0.6); a.fog.lerp(col('#c8607a'), 0.5); a.light = col('#ffb48a'); }
    if (weather === 'rain') { a.wet = 1; a.cover = 0.2; a.density *= 1.7; a.lightInt *= 0.75; a.stars = 0; }
    if (weather === 'snow') { a.density *= 1.4; a.cover = 0.34; }
    return a;
  }
  if (theme.under) { // beneath the waves the weather never changes, only the light
    a.weather = 'clear'; a.cover = 9;
    if (time === 'sunset') { a.top = col('#e58a8a'); a.mid.lerp(col('#7a5aa8'), 0.55); a.bottom.lerp(col('#2f3f86'), 0.4); a.fog.lerp(col('#6a5aa6'), 0.55); a.light = col('#ffc09a'); a.sunCol = col('#ffb27a'); a.hemiInt *= 0.9; }
    if (time === 'night') { a.night = true; a.top = col('#0c3f74'); a.mid = col('#07305e'); a.bottom = col('#041c40'); a.fog = col('#08315f'); a.light = col('#7fc4ff'); a.lightInt = 1.8; a.hemiSky = col('#3f8fd0'); a.hemiGround = col('#16306a'); a.hemiInt = 1.0; a.env = 0.45; a.sunCol = col('#6fb4ff'); a.exposure *= 1.1; a.glow = 1.5; }
    return a;
  }
  if (time === 'sunset') {
    a.sunDir = dirFrom(theme.sunsetAz ?? 1.95, 0.27);
    a.top = mix('#33539f', s.top, 0.3); a.mid = mix('#ff9d63', s.mid, 0.12); a.bottom = mix('#ffd49a', s.bottom, 0.15);
    a.fog = mix('#f0a883', s.fog, 0.22); a.sunCol = col('#ffb45e');
    a.light = col('#ffb273'); a.lightInt = 4.4;
    a.hemiSky = mix('#a69ad6', theme.hemi[0], 0.25); a.hemiGround = mix('#a8604a', theme.hemi[1], 0.45); a.hemiInt = 0.72;
    a.cloudLit = col('#ffd9a8'); a.cloudDark = col('#a5688c'); a.density *= 1.25;
    a.grade = { ...a.grade, sat: 1.15, con: 1.1, vig: 0.36, shadow: [1.0, 0.95, 1.09], high: [1.07, 1.0, 0.92] };
    a.glow = 1.15;
  } else if (time === 'night') {
    a.night = true; a.stars = 0.9; a.moon = 1;
    a.sunDir = dirFrom(-0.7, 0.82);
    a.top = mix('#050b2a', s.top, 0.05); a.mid = mix('#1d3372', s.mid, 0.08); a.bottom = mix('#2a4384', s.bottom, 0.06);
    a.fog = mix('#1a2d66', s.fog, 0.07); a.sunCol = col('#8fa8e0');
    a.light = col('#a9c1ff'); a.lightInt = 2.1;
    a.hemiSky = mix('#5f7fd6', theme.hemi[0], 0.12); a.hemiGround = mix('#2d3d78', theme.hemi[1], 0.14); a.hemiInt = 1.15;
    a.cloudLit = col('#5f77b8'); a.cloudDark = col('#1b2857'); a.cover += 0.08; a.env = 0.55;
    a.grade = { ...a.grade, sat: 1.1, con: 1.06, vig: 0.42, shadow: [0.95, 0.98, 1.12], high: [1, 1, 1.02] };
    a.glow = 1.5; a.exposure *= 1.12;
  }
  if (weather === 'rain') {
    const g = a.night ? '#111b3c' : time === 'sunset' ? '#a37a80' : '#8fa3b8';
    for (const k of ['top', 'mid', 'bottom', 'fog']) a[k].lerp(col(g), k === 'top' ? 0.55 : 0.6);
    a.lightInt *= 0.55; a.hemiInt *= 1.15; a.cover = 0.18; a.density *= 1.9; a.wet = 1;
    a.cloudLit.lerp(col(a.night ? '#26345f' : '#c7d0da'), 0.7); a.cloudDark.lerp(col(a.night ? '#0e1632' : '#6f7f92'), 0.7);
    a.stars = 0; a.sunCol.multiplyScalar(0.35); a.grade.sat *= 0.96;
  } else if (weather === 'snow') {
    a.cover = Math.min(a.cover, 0.34); a.density *= 1.5; a.lightInt *= 0.85;
    for (const k of ['mid', 'bottom', 'fog']) a[k].lerp(col(a.night ? '#3a4a80' : '#e6eef8'), 0.4);
  }
  return a;
}

// ---------------------------------------------------------------- sky dome with lit clouds
const skyFrag = `
uniform vec3 top, mid, bottom, sunCol, cloudLit, cloudDark, sunDir;
uniform float uTime, cover, moon, uSpace; uniform sampler2D noise;
varying vec3 vDir;
float cloud(vec2 p){
  float n = texture2D(noise, p).r * 0.56 + texture2D(noise, p * 2.13 + 0.17).r * 0.26;
  n += (1.0 - abs(texture2D(noise, p * 4.7 + 0.43).g * 2.0 - 1.0)) * 0.13 + texture2D(noise, p * 11.0).b * 0.05;
  return n;
}
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  float sd = max(dot(d, sunDir), 0.0);
  vec3 col = mix(mid, top, pow(smoothstep(0.0, 0.75, h), 0.62));
  col = mix(col, bottom, smoothstep(0.16, -0.06, h) * 0.75);
  float glow = pow(sd, 5.0) * 0.22 + pow(sd, 40.0) * 0.5;
  col += sunCol * glow * (1.0 - moon * 0.6);
  float disc = smoothstep(0.9994, 0.9997, sd);
  vec3 sunC = sunCol * (disc * 26.0 + pow(sd, 900.0) * 3.0);
  if (moon > 0.5) {
    float md = smoothstep(0.99905, 0.9992, sd);
    vec3 pit = vec3(0.85 + 0.3 * texture2D(noise, d.xz * 9.0).r);
    sunC = vec3(1.0, 0.97, 0.86) * pit * md * 3.2 + sunCol * pow(sd, 500.0) * 0.9;
  }
  if (uSpace > 0.5) {
    // milky nebula wrapped round the sky
    vec2 q = d.xz / (1.35 + d.y) * 0.62; // seen from below, so there is no seam
    float n = cloud(q * 0.7 + 0.2), m = cloud(q * 1.3 + 0.6);
    float band = exp(-pow((d.y - 0.25 * sin(atan(d.z, d.x) + 0.7)) * 2.6, 2.0));
    col += vec3(0.62, 0.12, 0.75) * pow(n, 3.0) * band * 1.5 + vec3(0.05, 0.42, 0.85) * pow(m, 3.5) * (0.35 + band) * 1.0;
    col += vec3(1.0, 0.65, 0.4) * pow(n * m, 4.0) * band * 3.0;
    gl_FragColor = vec4(col, 1.0);
  } else {
    float dens = 0.0;
    if (h > 0.005) {
      vec2 p = d.xz / (h + 0.16) * 0.085 + uTime * vec2(0.0011, 0.0004);
      float n = cloud(p);
      dens = smoothstep(cover, cover + 0.2, n);
      float n2 = cloud(p + sunDir.xz * 0.018 / (sunDir.y + 0.35));
      float lit = clamp((n - n2) * 5.0 + 0.62 - (n - cover) * 0.75, 0.0, 1.0);
      vec3 cc = mix(cloudDark, cloudLit, lit);
      cc += sunCol * (pow(sd, 8.0) * 0.5 * (1.0 - dens * 0.75) + pow(sd, 60.0) * 0.6) * (1.0 - moon * 0.7);
      dens *= smoothstep(0.0, 0.14, h) * 0.96;
      cc = mix(cc, col, smoothstep(0.32, 0.02, h) * 0.65);
      col = mix(col, cc, dens);
    }
    col += sunC * (1.0 - dens * 0.93);
    gl_FragColor = vec4(col, 1.0);
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// brightness of smoke and dust, which are drawn without the normal lights
export function setPuffLight(a) {
  U.puffDark.value.copy(a.hemiSky).lerp(a.hemiGround, 0.25).multiplyScalar(a.hemiInt * 0.55);
  U.puffLit.value.copy(a.light).multiplyScalar(a.lightInt * 0.26).add(U.puffDark.value);
}
export function makeSkyDome(radius, a, space = false) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), new THREE.ShaderMaterial({
    uniforms: {
      top: { value: a.top }, mid: { value: a.mid }, bottom: { value: a.bottom }, sunCol: { value: a.sunCol }, sunDir: { value: a.sunDir },
      cloudLit: { value: a.cloudLit }, cloudDark: { value: a.cloudDark }, cover: { value: a.cover }, moon: { value: a.moon },
      uSpace: { value: space ? 1 : 0 }, uTime: U.time, noise: { value: noiseTexture() },
    },
    vertexShader: 'varying vec3 vDir;\nvoid main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false,
  }));
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

// Star points for night skies and space.
export function makeStars(R, amount, n = 2600) {
  const pos = new Float32Array(n * 3), c = new Float32Array(n * 3);
  const tints = ['#ffffff', '#cfe3ff', '#ffd6f5', '#fff2c2', '#bff7ff'].map(col);
  for (let i = 0; i < n; i++) {
    const u = R.range(-0.35, 1), a = R.range(0, Math.PI * 2), r = Math.sqrt(1 - u * u);
    pos.set([Math.cos(a) * r * 1500, u * 1500, Math.sin(a) * r * 1500], i * 3);
    const k = Math.pow(R.next(), 3) * 3.4 + 0.35, t = R.pick(tints);
    c.set([t.r * k * amount, t.g * k * amount, t.b * k * amount], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, toneMapped: false, fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
  p.frustumCulled = false;
  p.renderOrder = -9;
  return p;
}

// Reflections and ambient light: the sky, a horizon of hills, and the ground.
export function makeEnvironment(renderer, a, ground = '#4f9e3a', space = false) {
  const s = new THREE.Scene();
  s.add(makeSkyDome(50, a, space));
  const g = col(ground).multiplyScalar(a.night ? 0.12 : a.time === 'sunset' ? 0.55 : 0.8);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(60, 32), new THREE.MeshBasicMaterial({ color: g }));
  disc.rotation.x = -Math.PI / 2; disc.position.y = -4; s.add(disc);
  // dark hill line on the horizon: this is what makes car paint look glossy
  const ring = new THREE.CylinderGeometry(42, 42, 1, 96, 1, true), p = ring.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const an = Math.atan2(p.getZ(i), p.getX(i));
    p.setY(i, p.getY(i) > 0 ? 3.2 + Math.sin(an * 5) * 1.3 + Math.sin(an * 13 + 1) * 0.8 : -5);
  }
  s.add(new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: g.clone().multiplyScalar(0.5), side: THREE.DoubleSide })));
  const key = new THREE.Mesh(new THREE.SphereGeometry(a.night ? 2 : 3.2, 16, 8), new THREE.MeshBasicMaterial({ color: a.light.clone().multiplyScalar(a.night ? 5 : 16) }));
  key.position.copy(a.sunDir).multiplyScalar(40); s.add(key);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.01);
  pm.dispose();
  s.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return rt.texture;
}

export { clamp };
