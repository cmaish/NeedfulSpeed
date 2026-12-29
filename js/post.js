// Post-processing, written for this game so it stays small and quick:
// HDR scene with MSAA -> ambient occlusion -> wide soft bloom -> sun shafts
// -> speed blur, tone mapping, colour grade and vignette in one last pass.
import * as THREE from 'three';
import { U, setPuffLight } from './gfx.js';

const VERT = 'varying vec2 vUv;\nvoid main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const mat = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
const u = (value) => ({ value });

const DOWN = `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first, thr;
vec3 S(vec2 o){ return min(texture2D(t, vUv + o * px).rgb, vec3(40.0)); }
vec3 pre(vec3 c){ float l = max(c.r, max(c.g, c.b)); float k = clamp(l - thr + 0.5, 0.0, 1.0); k = max(k * k * 0.5, l - thr) / max(l, 1e-4); return c * max(k, 0.0); }
vec3 K(vec3 a, vec3 b, vec3 c, vec3 d){ // weigh by brightness on the first level: no flickering sparkles
  if (first > 0.5) { a = pre(a); b = pre(b); c = pre(c); d = pre(d);
    float wa = 1.0 / (1.0 + max(a.r, max(a.g, a.b))), wb = 1.0 / (1.0 + max(b.r, max(b.g, b.b))), wc = 1.0 / (1.0 + max(c.r, max(c.g, c.b))), wd = 1.0 / (1.0 + max(d.r, max(d.g, d.b)));
    return (a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd); }
  return (a + b + c + d) * 0.25; }
void main(){
  vec3 m0 = S(vec2(-1, -1)), m1 = S(vec2(1, -1)), m2 = S(vec2(-1, 1)), m3 = S(vec2(1, 1));
  vec3 a = S(vec2(-2, -2)), b = S(vec2(0, -2)), c = S(vec2(2, -2)), d = S(vec2(-2, 0)), e = S(vec2(0)), f = S(vec2(2, 0)), g = S(vec2(-2, 2)), h = S(vec2(0, 2)), i = S(vec2(2, 2));
  gl_FragColor = vec4(K(m0, m1, m2, m3) * 0.5 + (K(a, b, d, e) + K(b, c, e, f) + K(d, e, g, h) + K(e, f, h, i)) * 0.125, 1.0);
}`;
const UP = `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k;
void main(){ vec3 s = texture2D(t, vUv).rgb * 4.0;
  s += (texture2D(t, vUv + px * vec2(1, 0)).rgb + texture2D(t, vUv - px * vec2(1, 0)).rgb + texture2D(t, vUv + px * vec2(0, 1)).rgb + texture2D(t, vUv - px * vec2(0, 1)).rgb) * 2.0;
  s += texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + px * vec2(1, -1)).rgb + texture2D(t, vUv + px * vec2(-1, 1)).rgb;
  gl_FragColor = vec4(s / 16.0 * k, 1.0); }`;

// horizon-ish ambient occlusion from depth alone
const AO = `varying vec2 vUv; uniform sampler2D tD; uniform vec2 px, proj, clip; uniform float aspect, rad;
float lin(vec2 p){ float z = texture2D(tD, p).x * 2.0 - 1.0; return 2.0 * clip.x * clip.y / (clip.y + clip.x - z * (clip.y - clip.x)); }
vec3 P(vec2 p){ float z = lin(p); return vec3((p * 2.0 - 1.0) * proj * z, -z); }
void main(){
  vec3 p = P(vUv);
  if (-p.z > 95.0) { gl_FragColor = vec4(1.0, -p.z, 0.0, 1.0); return; }
  vec3 dx1 = P(vUv + vec2(px.x, 0)) - p, dx2 = p - P(vUv - vec2(px.x, 0)), dy1 = P(vUv + vec2(0, px.y)) - p, dy2 = p - P(vUv - vec2(0, px.y));
  vec3 n = normalize(cross(abs(dx1.z) < abs(dx2.z) ? dx1 : dx2, abs(dy1.z) < abs(dy2.z) ? dy1 : dy2));
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float r = rad / -p.z / proj.y * 0.5, occ = 0.0;
  for (int i = 0; i < 12; i++) {
    float t = (float(i) + ign) / 12.0, a = 6.2831853 * (float(i) * 0.61803399 + ign);
    vec2 o = vec2(cos(a) / aspect, sin(a)) * r * sqrt(t);
    vec3 v = P(vUv + o) - p; float d2 = dot(v, v);
    occ += max(0.0, dot(v, n) - 0.03 - 0.004 * -p.z) / (d2 + 0.12) * smoothstep(rad * rad * 2.2, 0.0, d2);
  }
  gl_FragColor = vec4(mix(clamp(1.0 - occ * 0.23, 0.0, 1.0), 1.0, smoothstep(55.0, 95.0, -p.z)), -p.z, 0.0, 1.0);
}`;
const AOBLUR = `varying vec2 vUv; uniform sampler2D t; uniform vec2 dir;
void main(){ vec2 c = texture2D(t, vUv).xy; float s = c.x, w = 1.0;
  for (int i = 1; i <= 3; i++) for (int k = -1; k <= 1; k += 2) { vec2 q = texture2D(t, vUv + dir * float(i * k)).xy; float g = exp(-abs(q.y - c.y) * 3.0 / (1.0 + c.y * 0.06)) * (1.0 - float(i) * 0.2); s += q.x * g; w += g; }
  gl_FragColor = vec4(s / w, c.y, 0.0, 1.0); }`;

// reflections of the scene itself on wet roads, ice and water. Shiny surfaces
// leave 1 - shininess in the alpha channel; each such pixel marches a ray
// through the depth buffer until it meets something and borrows its colour.
const SSR = `varying vec2 vUv; uniform sampler2D tD, tC; uniform vec2 px, proj, clip; uniform mat4 cw; uniform float time;
float lin(vec2 p){ float z = texture2D(tD, p).x * 2.0 - 1.0; return 2.0 * clip.x * clip.y / (clip.y + clip.x - z * (clip.y - clip.x)); }
vec3 P(vec2 p){ float z = lin(p); return vec3((p * 2.0 - 1.0) * proj * z, -z); }
vec2 S(vec3 q){ return q.xy / (proj * -q.z) * 0.5 + 0.5; }
void main(){
  float m = clamp(1.0 - texture2D(tC, vUv).a, 0.0, 1.0);
  gl_FragColor = vec4(0.0);
  if (m < 0.04) return;
  vec3 p = P(vUv), up = vec3(cw[0].y, cw[1].y, cw[2].y);
  if (-p.z > 240.0) return;
  vec2 o = px * 2.5;
  vec3 n = normalize(cross(P(vUv + vec2(o.x, 0.0)) - P(vUv - vec2(o.x, 0.0)), P(vUv + vec2(0.0, o.y)) - P(vUv - vec2(0.0, o.y))));
  float flat_ = dot(n, up);
  if (flat_ < 0.82) { if (m < 0.9) return; n = up; }
  vec3 wp = (cw * vec4(p, 1.0)).xyz;
  float calm = 1.0 / (1.0 - p.z * 0.02), amp = (m > 0.985 ? 0.055 : 0.012) * calm;
  vec2 rip = vec2(sin(wp.x * 1.9 + wp.z * 0.7 + time * 1.7) + sin(wp.x * -1.1 + wp.z * 2.7 - time * 2.1), sin(wp.z * 2.3 - time * 1.4) + sin(wp.x * 2.9 + wp.z * 1.3 + time * 1.9)) * amp;
  n = normalize(n + (vec4(rip.x, 0.0, rip.y, 0.0) * cw).xyz);
  vec3 v = normalize(p), r = reflect(v, n);
  float fres = pow(1.0 - clamp(dot(-v, n), 0.0, 1.0), 3.0), w = m * (0.16 + 0.84 * fres);
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float dt = 0.4, t = 0.18 + dt * ign, t0 = 0.0; vec2 s = vUv; bool hit = false;
  for (int i = 0; i < STEPS; i++) {
    vec3 q = p + r * t;
    if (q.z > -0.15) break;
    s = S(q);
    if (s.x < 0.0 || s.x > 1.0 || s.y > 1.0 || s.y < 0.0) break;
    float d = -q.z - lin(s);
    if (d > 0.0) {
      if (d < dt * 1.6 + 0.7) {
        for (int k = 0; k < 5; k++) { float h = (t0 + t) * 0.5; vec3 c = p + r * h; if (-c.z > lin(S(c))) t = h; else t0 = h; }
        s = S(p + r * t); hit = true; break;
      }
    }
    t0 = t; t += dt; dt *= GROW;
  }
  if (!hit) { // nothing in the way: the sky, if it is on screen
    vec3 q = p + r * 900.0; if (q.z > -1.0) return;
    s = S(q); if (s.x < 0.0 || s.x > 1.0 || s.y > 1.0 || s.y < 0.0 || texture2D(tD, s).x < 0.99999) return;
  }
  vec2 e = smoothstep(vec2(0.0), vec2(0.1, 0.06), s) * smoothstep(vec2(0.0), vec2(0.1, 0.16), 1.0 - s);
  w *= e.x * e.y * smoothstep(240.0, 150.0, -p.z);
  gl_FragColor = vec4(min(texture2D(tC, s).rgb, vec3(9.0)) * 0.94 * w, w);
}`;
// rough surfaces stretch reflections up and down
const SMEAR = `varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
void main(){ vec4 s = texture2D(t, vUv) * 1.4; float w = 1.4;
  for (int i = 1; i <= 4; i++) { float g = 1.0 - float(i) * 0.19; vec2 o = vec2(0.35 * float(i - 2), float(i) * 1.45) * px; s += (texture2D(t, vUv + o) + texture2D(t, vUv - o)) * g; w += 2.0 * g; }
  gl_FragColor = s / w; }`;

// light shafts: smear the visible sky away from the sun
const RAYS = `varying vec2 vUv; uniform sampler2D tD, tC; uniform vec2 sun; uniform float aspect;
void main(){ vec2 d = (sun - vUv) * 0.9 / 28.0, p = vUv; vec3 s = vec3(0.0); float w = 1.0;
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); p += d * j;
  for (int i = 0; i < 28; i++) { float sky = step(0.99999, texture2D(tD, p).x); float r = length((p - sun) * vec2(aspect, 1.0)); s += min(texture2D(tC, p).rgb, vec3(6.0)) * sky * exp(-r * r * 7.0) * w; w *= 0.955; p += d; }
  gl_FragColor = vec4(s / 17.0, 1.0); }`;

export const NEUTRAL = `vec3 neutral(vec3 c){ float x = min(c.r, min(c.g, c.b)); float o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o; float p = max(c.r, max(c.g, c.b));
  if (p < 0.76) return c; float d = 0.24, np = 1.0 - d * d / (p + d - 0.76); c *= np / p; float g = 1.0 - 1.0 / (0.15 * (p - np) + 1.0); return mix(c, vec3(np), g); }`;
const FINAL = `varying vec2 vUv; uniform sampler2D tC, tB, tA, tR, tS; uniform float bloom, ao, rays, blur, sat, con, vig, exposure, time, flash; uniform vec3 shadow, high, rayCol; uniform vec2 px; uniform vec4 flashCol;
${NEUTRAL}
void main(){
  vec2 uv = vUv, dc = uv - vec2(0.5, 0.46); float r2 = dot(dc, dc);
  vec3 c;
  if (blur > 0.01) { c = vec3(0.0); float w = 0.0; float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    for (int i = 0; i < 8; i++) { float t = (float(i) + j) / 8.0; vec2 p = uv - dc * t * blur * smoothstep(0.02, 0.32, r2); c += min(texture2D(tC, p).rgb, vec3(20.0)); w += 1.0; } c /= w; }
  else c = texture2D(tC, uv).rgb;
  if (ao > 0.0) c *= mix(vec3(1.0), mix(vec3(0.10, 0.09, 0.17), vec3(1.0), texture2D(tA, uv).x), ao);
  vec4 mir = texture2D(tS, uv); c = c * (1.0 - mir.a) + mir.rgb;
  c += texture2D(tB, uv).rgb * bloom;
  c += texture2D(tR, uv).rgb * rayCol * rays;
  c *= exposure * (1.0 - vig * smoothstep(0.12, 0.62, r2) * 0.9);
  c = neutral(c);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, sat);
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  c = mix(c, c * c * (3.0 - 2.0 * c), (con - 1.0) * 2.0);
  c *= mix(shadow, high, smoothstep(0.1, 0.85, l));
  c = mix(c, flashCol.rgb, flash);
  float n = fract(sin(dot(gl_FragCoord.xy + time, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(c + (n - 0.5) / 170.0, 1.0);
}`;

export class Post {
  constructor(renderer, tier) {
    this.renderer = renderer;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.fsScene = new THREE.Scene(); this.fsScene.add(this.quad);
    this.none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); this.none.needsUpdate = true;
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true;
    this.m = {
      down: mat(DOWN, { t: u(null), px: u(new THREE.Vector2()), first: u(0), thr: u(1.35) }),
      up: mat(UP, { t: u(null), px: u(new THREE.Vector2()), k: u(1) }, { blending: THREE.AdditiveBlending, transparent: true }),
      ao: mat(AO, { tD: u(null), px: u(new THREE.Vector2()), proj: u(new THREE.Vector2()), clip: u(new THREE.Vector2()), aspect: u(1), rad: u(1.7) }),
      blur: mat(AOBLUR, { t: u(null), dir: u(new THREE.Vector2()) }),
      ssr: mat(SSR, { tD: u(null), tC: u(null), px: u(new THREE.Vector2()), proj: u(new THREE.Vector2()), clip: u(new THREE.Vector2()), cw: u(new THREE.Matrix4()), time: u(0) }, { defines: { STEPS: 20, GROW: '1.24' } }),
      smear: mat(SMEAR, { t: u(null), px: u(new THREE.Vector2()) }),
      rays: mat(RAYS, { tD: u(null), tC: u(null), sun: u(new THREE.Vector2()), aspect: u(1) }),
      final: mat(FINAL, {
        tC: u(null), tB: u(null), tA: u(null), tR: u(null), tS: u(null), bloom: u(0.5), ao: u(0), rays: u(0), blur: u(0), sat: u(1.1), con: u(1.05), vig: u(0.3), exposure: u(1), time: u(0),
        flash: u(0), flashCol: u(new THREE.Vector4(1, 1, 1, 1)), shadow: u(new THREE.Vector3(1, 1, 1)), high: u(new THREE.Vector3(1, 1, 1)), rayCol: u(new THREE.Color(1, 1, 1)), px: u(new THREE.Vector2()),
      }),
    };
    this.dim = 1; // darker while there is a disco
    this.look = { sunDir: null, sunCol: null, speed: 0, night: false };
    this.w = 2; this.h = 2;
    this.setTier(tier);
  }
  setTier(tier) {
    this.tier = tier;
    this.enabled = tier.post; this.bloomOn = tier.bloom; this.aoOn = tier.ao; this.raysOn = tier.rays; this.ssrOn = tier.ssr > 0;
    if (this.ssrOn && this.m.ssr.defines.STEPS !== tier.ssr) { Object.assign(this.m.ssr.defines, { STEPS: tier.ssr, GROW: tier.ssr < 16 ? '1.42' : tier.ssr < 26 ? '1.24' : '1.15' }); this.m.ssr.needsUpdate = true; }
    this.build();
  }
  get target() { return this.enabled ? this.rt : null; }
  setSize(w, h, pr) {
    const W = Math.max(2, Math.round(w * pr)), H = Math.max(2, Math.round(h * pr));
    if (W === this.w && H === this.h && this.rt) return;
    this.w = W; this.h = H; this.build();
  }
  build() {
    for (const t of this.all || []) t.dispose();
    this.rt?.depthTexture?.dispose();
    this.all = [];
    if (!this.enabled) { this.rt = null; return; }
    const { w, h } = this, mk = (x, y, o = {}) => { const t = new THREE.WebGLRenderTarget(Math.max(1, x | 0), Math.max(1, y | 0), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o }); this.all.push(t); return t; };
    this.rt = mk(w, h, { depthBuffer: true, samples: this.tier.samples, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    this.mips = [];
    for (let i = 1; i <= 6; i++) { const x = w >> i, y = h >> i; if (x < 6 || y < 6) break; this.mips.push(mk(x, y)); }
    if (this.aoOn) { this.ao1 = mk(w / 2, h / 2, { minFilter: THREE.LinearFilter }); this.ao2 = mk(w / 2, h / 2); }
    if (this.ssrOn) { this.s1 = mk(w / 2, h / 2); this.s2 = mk(w / 2, h / 2); }
    if (this.raysOn) this.ray = mk(w / 4, h / 4);
  }
  pass(material, target, clear = true) {
    const r = this.renderer;
    this.quad.material = material;
    r.autoClear = clear;
    r.setRenderTarget(target);
    r.render(this.fsScene, this.cam);
  }
  setLook(a) {
    const f = this.m.final.uniforms, g = a.grade;
    f.sat.value = g.sat; f.con.value = g.con; f.vig.value = g.vig; f.shadow.value.fromArray(g.shadow); f.high.value.fromArray(g.high);
    this.expo = a.exposure; f.bloom.value = 0.55 * a.glow; f.rayCol.value.copy(a.sunCol).multiplyScalar(a.night ? 0.25 : a.time === 'sunset' ? 0.55 : 0.4);
    this.look.sunDir = a.sunDir; this.look.night = a.night;
    U.sunDir.value.copy(a.sunDir); setPuffLight(a);
  }
  // regions: null for the whole screen, or [{ camera, x, y, w, h }] in 0..1 for split screen
  render(scene, camera, views = null) {
    const r = this.renderer, m = this.m, f = m.final.uniforms;
    f.exposure.value = (this.expo ?? 1) * this.dim;
    const draw = (target) => {
      r.setRenderTarget(target); r.autoClear = true;
      const px = target ? this.h : r.domElement.height;
      U.viewH.value = px;
      if (!views) { r.render(scene, camera); return; }
      const W = target ? this.w : r.domElement.width / r.getPixelRatio(), H = target ? this.h : r.domElement.height / r.getPixelRatio();
      r.clear(); r.autoClear = false;
      for (const v of views) {
        const q = [Math.round(v.x * W), Math.round(v.y * H), Math.round(v.w * W), Math.round(v.h * H)];
        if (target) { target.viewport.set(...q); target.scissor.set(...q); target.scissorTest = true; r.setRenderTarget(target); } else { r.setViewport(...q); r.setScissor(...q); r.setScissorTest(true); }
        U.viewH.value = px * v.h; v.before?.();
        r.render(scene, v.camera);
      }
      if (target) { target.viewport.set(0, 0, W, H); target.scissor.set(0, 0, W, H); target.scissorTest = false; } else { r.setViewport(0, 0, W, H); r.setScissorTest(false); }
      r.autoClear = true;
    };
    if (!this.enabled) { draw(null); return; }
    draw(this.rt);
    const shadowAuto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    const D = this.rt.depthTexture, C = this.rt.texture;
    f.tC.value = C;
    // ambient occlusion
    const aoOn = this.aoOn && !views;
    f.ao.value = aoOn ? 1 : 0; f.tA.value = this.white;
    if (aoOn) {
      const q = m.ao.uniforms, t = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
      q.tD.value = D; q.px.value.set(1 / this.w, 1 / this.h); q.proj.value.set(t * camera.aspect, t); q.clip.value.set(camera.near, camera.far); q.aspect.value = camera.aspect;
      this.pass(m.ao, this.ao1);
      const b = m.blur.uniforms;
      b.t.value = this.ao1.texture; b.dir.value.set(1 / this.ao1.width, 0); this.pass(m.blur, this.ao2);
      b.t.value = this.ao2.texture; b.dir.value.set(0, 1 / this.ao1.height); this.pass(m.blur, this.ao1);
      f.tA.value = this.ao1.texture;
    }
    // reflections
    f.tS.value = this.none;
    if (this.ssrOn && !views) {
      const q = m.ssr.uniforms, t = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
      q.tD.value = D; q.tC.value = C; q.px.value.set(1 / this.w, 1 / this.h); q.proj.value.set(t * camera.aspect, t); q.clip.value.set(camera.near, camera.far); q.cw.value.copy(camera.matrixWorld); q.time.value = U.time.value;
      this.pass(m.ssr, this.s1);
      m.smear.uniforms.t.value = this.s1.texture; m.smear.uniforms.px.value.set(1 / this.s1.width, 1 / this.s1.height); this.pass(m.smear, this.s2);
      f.tS.value = this.s2.texture;
    }
    // sun shafts
    let rays = 0; f.tR.value = this.black;
    if (this.raysOn && !views && this.look.sunDir) {
      const v = this._v ||= new THREE.Vector3();
      v.copy(this.look.sunDir).transformDirection(camera.matrixWorldInverse);
      if (v.z < -0.05) {
        const t = Math.tan((camera.fov * Math.PI) / 360), sx = v.x / -v.z / (t * camera.aspect) * 0.5 + 0.5, sy = v.y / -v.z / t * 0.5 + 0.5;
        const off = Math.max(0, Math.abs(sx - 0.5) - 0.5, Math.abs(sy - 0.5) - 0.5);
        rays = Math.max(0, 1 - off * 1.4);
        if (rays > 0) {
          const q = m.rays.uniforms; q.tD.value = D; q.tC.value = C; q.sun.value.set(sx, sy); q.aspect.value = camera.aspect;
          this.pass(m.rays, this.ray); f.tR.value = this.ray.texture;
        }
      }
    }
    f.rays.value = rays;
    // bloom
    f.tB.value = this.black;
    if (this.bloomOn && this.mips.length > 2) {
      const q = m.down.uniforms, M = this.mips;
      for (let i = 0; i < M.length; i++) {
        q.t.value = i ? M[i - 1].texture : C; q.first.value = i ? 0 : 1;
        q.px.value.set(1 / (i ? M[i - 1].width : this.w), 1 / (i ? M[i - 1].height : this.h));
        this.pass(m.down, M[i]);
      }
      for (let i = M.length - 1; i > 0; i--) {
        m.up.uniforms.t.value = M[i].texture; m.up.uniforms.px.value.set(1 / M[i].width, 1 / M[i].height); m.up.uniforms.k.value = 0.72;
        this.pass(m.up, M[i - 1], false);
      }
      f.tB.value = M[0].texture;
    }
    f.blur.value = views ? 0 : this.look.speed * 0.13;
    f.time.value = (f.time.value + 0.37) % 7;
    this.pass(m.final, null);
    r.autoClear = true; r.shadowMap.autoUpdate = shadowAuto;
  }
}
