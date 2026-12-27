// Things in the air: rain, snow, birds, butterflies, fireflies, and the
// street lamps that come on at night. All animated on the graphics card.
import * as THREE from 'three';
import { U } from './gfx.js';
import { mulberry32 } from './util.js';

const u = (value) => ({ value });
const NO_CULL = (m) => { m.frustumCulled = false; return m; };

// rain or snow in a box that wraps around the camera
export function makeWeather(kind, amount, night) {
  const g = new THREE.Group(), r = mulberry32(9);
  const cam = u(new THREE.Vector3());
  if (kind === 'snow') {
    const n = Math.round(2600 * amount), p = new Float32Array(n * 3), s = new Float32Array(n);
    for (let i = 0; i < n; i++) { p.set([r(), r(), r()], i * 3); s[i] = r(); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('aS', new THREE.BufferAttribute(s, 1));
    g.add(NO_CULL(new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { uTime: U.time, uCam: cam, uCol: u(new THREE.Color(night ? '#9fb4e6' : '#ffffff')), uH: U.viewH }, transparent: true, depthWrite: false,
      vertexShader: `attribute float aS; uniform float uTime, uH; uniform vec3 uCam; varying float vA;
        void main(){ vec3 B = vec3(70.0, 36.0, 70.0); vec3 q = position * B; q.y -= uTime * (2.2 + aS * 2.0); q.x += sin(uTime * 0.8 + aS * 40.0) * 1.4 + uTime * 0.8;
          q = mod(q - uCam + B * 0.5, B) - B * 0.5; vec4 mv = viewMatrix * vec4(q + uCam, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((0.09 + aS * 0.13) * uH / max(0.5, -mv.z), 1.0, 26.0); vA = smoothstep(0.6, 3.0, -mv.z) * smoothstep(36.0, 22.0, length(q)); }`,
      fragmentShader: 'uniform vec3 uCol; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(uCol * 1.15, smoothstep(0.5, 0.12, d) * vA * 0.95); }',
    }))));
  }
  if (kind === 'rain') {
    const n = Math.round(3200 * amount), geo = new THREE.InstancedBufferGeometry(), o = new Float32Array(n * 4);
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3)); geo.setIndex([0, 1, 2, 1, 3, 2]);
    for (let i = 0; i < n * 4; i++) o[i] = r();
    geo.setAttribute('aO', new THREE.InstancedBufferAttribute(o, 4)); geo.instanceCount = n;
    g.add(NO_CULL(new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { uTime: U.time, uCam: cam, uCol: u(new THREE.Color(night ? '#5f77b0' : '#dcebfa')) }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aO; uniform float uTime; uniform vec3 uCam; varying float vA, vY;
        void main(){ vec3 B = vec3(46.0, 26.0, 46.0); vec3 q = aO.xyz * B; q.y -= uTime * (24.0 + aO.w * 8.0); q.x += uTime * 3.0; q = mod(q - uCam + B * 0.5, B) - B * 0.5;
          vec3 up = normalize(vec3(-0.12, 1.0, 0.0)), side = normalize(cross(up, q + vec3(0.001)));
          vec3 w = q + uCam + up * position.y * (0.55 + aO.w * 0.5) + side * position.x * 0.022; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
          vY = position.y; vA = smoothstep(1.0, 4.0, length(q)) * smoothstep(23.0, 14.0, length(q)); }`,
      fragmentShader: 'uniform vec3 uCol; varying float vA, vY; void main(){ gl_FragColor = vec4(uCol, vA * 0.38 * (1.0 - abs(vY * 2.0 - 1.0) * 0.6)); }',
    }))));
  }
  return { group: g, update(c) { cam.value.copy(c); } };
}

// flapping birds wheeling over the track
export function makeBirds(cx, cy, cz, rad, n = 26, color = '#2d3550') {
  const r = mulberry32(31), geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.45, 0, 0, -0.4, 1.15, 0, -0.1, 0, 0, 0.45, 0, 0, -0.4, -1.15, 0, -0.1, 0, 0, -0.3, 0.2, 0, -0.75, -0.2, 0, -0.75], 3));
  const a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) a.set([Math.floor(i / 9) * 2.1 + (i % 9) * 0.045 + r() * 0.02, 0.75 + (i % 9) * 0.02 + r() * 0.12, r() * 6, r()], i * 4);
  geo.setAttribute('aB', new THREE.InstancedBufferAttribute(a, 4)); geo.instanceCount = n;
  return NO_CULL(new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uC: u(new THREE.Vector4(cx, cy, cz, rad)), uCol: u(new THREE.Color(color)) }, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aB; uniform float uTime; uniform vec4 uC; void main(){ float t = uTime * 0.055 + aB.x; vec3 p = position * 1.5;
      float glide = smoothstep(-0.2, 0.5, sin(uTime * 0.4 + aB.x)); p.y += abs(position.x) * (sin(uTime * 9.0 + aB.z) * 0.75 * glide + 0.2);
      float an = -t; vec2 f = vec2(cos(an), sin(an)); vec3 w = vec3(p.x * f.x + p.z * -f.y, p.y, p.x * f.y + p.z * f.x);
      w += vec3(uC.x + cos(an) * uC.w * aB.y, uC.y + sin(uTime * 0.5 + aB.z) * 2.5 + aB.w * 6.0, uC.z + sin(an) * uC.w * aB.y); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
    fragmentShader: 'uniform vec3 uCol; void main(){ gl_FragColor = vec4(uCol, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  })));
}

// spots: [[x, y, z], ...] places to flutter around
export function makeButterflies(spots, cols) {
  const n = spots.length, geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.12, 0, 0, -0.16, 0.34, 0, 0.2, 0, 0, -0.16, 0.26, 0, -0.24, 0.34, 0, 0.2, 0, 0, 0.12, 0, 0, -0.16, -0.34, 0, 0.2, 0, 0, -0.16, -0.26, 0, -0.24, -0.34, 0, 0.2], 3));
  const a = new Float32Array(n * 4), c = new Float32Array(n * 3), r = mulberry32(3), col = new THREE.Color();
  spots.forEach((s, i) => { a.set([s[0], s[1], s[2], r() * 40], i * 4); col.set(cols[i % cols.length]); c.set([col.r, col.g, col.b], i * 3); });
  geo.setAttribute('aB', new THREE.InstancedBufferAttribute(a, 4)); geo.setAttribute('aC', new THREE.InstancedBufferAttribute(c, 3)); geo.instanceCount = n;
  return NO_CULL(new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { uTime: U.time }, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aB; attribute vec3 aC; uniform float uTime; varying vec3 vC; void main(){ float t = uTime * 0.7 + aB.w; vec3 p = position * 1.5;
      float f = sin(uTime * 14.0 + aB.w) * 1.1 + 0.3; p.y += abs(p.x) * f; p.x *= 1.0 - 0.35 * abs(f);
      float an = t * 1.3 + sin(t * 2.1); p.xz = mat2(cos(an), -sin(an), sin(an), cos(an)) * p.xz;
      p += aB.xyz + vec3(sin(t) * 2.6 + sin(t * 2.7) * 0.8, 1.1 + sin(t * 1.9) * 0.6 + sin(t * 5.0) * 0.18, cos(t * 0.8) * 2.6);
      vC = aC * (0.75 + 0.35 * abs(f)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  })));
}

export function makeFireflies(spots, color = '#d8ff6a', size = 0.34, k = 5) {
  const n = spots.length, p = new Float32Array(n * 3), s = new Float32Array(n), r = mulberry32(8);
  spots.forEach((q, i) => { p.set(q, i * 3); s[i] = r() * 30; });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('aS', new THREE.BufferAttribute(s, 1));
  return NO_CULL(new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uCol: u(new THREE.Color(color).multiplyScalar(k)), uSz: u(size), uH: U.viewH }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aS; uniform float uTime, uSz, uH; varying float vA; void main(){ float t = uTime * 0.6 + aS; vec3 p = position + vec3(sin(t) * 1.8, sin(t * 1.7) * 0.7 + 1.0, cos(t * 0.8) * 1.8);
      vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(uSz * uH / max(1.0, -mv.z), 1.5, 60.0); vA = pow(0.5 + 0.5 * sin(uTime * 2.2 + aS * 7.0), 2.0) * smoothstep(90.0, 40.0, -mv.z); }`,
    fragmentShader: 'uniform vec3 uCol; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(uCol * (pow(max(0.0, 1.0 - d), 3.0) + smoothstep(0.25, 0.1, d)) * vA, 1.0); }',
  })));
}

// soft pool of light lying on the ground (additive)
let _pool = null;
export function poolTexture() {
  if (_pool) return _pool;
  const N = 128, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const r = Math.min(1, Math.hypot(x - 63.5, y - 63.5) / 63.5), v = Math.pow(1 - r, 1.8) * 255, i = (y * N + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
  }
  _pool = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); _pool.magFilter = _pool.minFilter = THREE.LinearFilter; _pool.needsUpdate = true;
  return _pool;
}
// two headlight beams spreading out in front of a car
let _beam = null;
export function beamTexture() {
  if (_beam) return _beam;
  const W = 128, H = 256, d = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = y / H, u0 = (x / W - 0.5) * 2; let v = 0;
    for (const s of [-1, 1]) { const c = s * (0.16 + t * 0.12), w = 0.07 + t * 0.42; v += Math.exp(-(((u0 - c) / w) ** 2)); }
    v *= Math.min(1, t * 9) * Math.pow(1 - t, 1.25) * 0.75;
    v *= Math.max(0, 1 - Math.pow(Math.abs(u0), 6));
    const i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = Math.min(255, v * 255); d[i + 3] = 255;
  }
  _beam = new THREE.DataTexture(d, W, H, THREE.RGBAFormat); _beam.magFilter = _beam.minFilter = THREE.LinearFilter; _beam.needsUpdate = true;
  return _beam;
}
