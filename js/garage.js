// The garage: paint colours, finishes, hats and boost trails for the cars,
// and the cosy workshop they are shown in.
import * as THREE from 'three';
import * as TX from './textures.js';
import { U } from './gfx.js';
import { MORE_HATS, moreHats } from './dressup.js';
import { roundedBox, mergeParts, part, sphere, cyl, cylX, starGeo } from './geo.js';

const col = (h) => new THREE.Color(h);
const glow = (h, k = 3) => new THREE.MeshBasicMaterial({ color: col(h).multiplyScalar(k), toneMapped: false });

export const PAINTS = ['', '#ff2f3f', '#ff7a1a', '#ffd21f', '#4fd65a', '#14b8a6', '#35b6ff', '#2f5bff', '#8b3dff', '#ff6fb8', '#ffffff', '#23242e',
  '#b8f03c', '#8ff0cc', '#c9a8ff', '#ffb48c', '#ff2fa0', '#8a5230', '#9aa6b8'];
export const FINISHES = [
  { id: 'shiny', emoji: '✨', name: 'Shiny' }, { id: 'glitter', emoji: '🎇', name: 'Glitter' }, { id: 'spots', emoji: '🐞', name: 'Spots' }, { id: 'stripes', emoji: '🦓', name: 'Stripes' },
  { id: 'rainbow', emoji: '🌈', name: 'Rainbow' }, { id: 'gold', emoji: '🏆', name: 'Gold' }, { id: 'chrome', emoji: '🪞', name: 'Mirror' }, { id: 'glow', emoji: '💡', name: 'Glow' },
  { id: 'cow', emoji: '🐄', name: 'Moo cow' }, { id: 'hearts', emoji: '💖', name: 'Hearts' }, { id: 'sprinkles', emoji: '🍩', name: 'Sprinkles' }, { id: 'lava', emoji: '🌋', name: 'Lava' }, { id: 'galaxy', emoji: '🌌', name: 'Galaxy' }, { id: 'checks', emoji: '🏁', name: 'Checks' },
];
export const HATS = [
  { id: '', emoji: '🚫', name: 'No hat' }, { id: 'crown', emoji: '👑', name: 'Crown' }, { id: 'party', emoji: '🥳', name: 'Party hat' }, { id: 'propeller', emoji: '🧢', name: 'Whirly cap' },
  { id: 'top', emoji: '🎩', name: 'Top hat' }, { id: 'bunny', emoji: '🐰', name: 'Bunny ears' }, { id: 'wizard', emoji: '🧙', name: 'Wizard hat' }, { id: 'flower', emoji: '🌼', name: 'Flower' }, { id: 'pirate', emoji: '🏴‍☠️', name: 'Pirate hat' },
  ...MORE_HATS,
];
export const TRAILS = [
  { id: 'rainbow', emoji: '🌈', name: 'Rainbow', cols: ['#ff4b5c', '#ff9a3c', '#ffe14d', '#59d65a', '#3fb8ff', '#6b6bff', '#c86bff'], spark: ['#ffffff', '#ffe14d'] },
  { id: 'fire', emoji: '🔥', name: 'Fire', cols: ['#ff2a10', '#ff5a10', '#ff9a1c', '#ffe14d', '#ff9a1c', '#ff5a10', '#ff2a10'], spark: ['#ff9a1c', '#ffe14d', '#ff4b1c'] },
  { id: 'stars', emoji: '🌟', name: 'Stardust', cols: ['#4a2a9a', '#6b3fd0', '#8f6bff', '#d8c8ff', '#8f6bff', '#6b3fd0', '#4a2a9a'], spark: ['#ffe14d', '#ffffff', '#ffb3e6', '#9ff0ff'] },
  { id: 'ocean', emoji: '🌊', name: 'Splash', cols: ['#0a6fd0', '#1fa0ff', '#5fd0ff', '#e8ffff', '#5fd0ff', '#1fa0ff', '#0a6fd0'], spark: ['#9ff0ff', '#ffffff', '#5fd0ff'] },
  { id: 'candy', emoji: '🍬', name: 'Candy', cols: ['#ff4f9a', '#ffffff', '#ff4f9a', '#ffffff', '#ff4f9a', '#ffffff', '#ff4f9a'], spark: ['#ff9fd2', '#ffffff'] },
  { id: 'slime', emoji: '🟢', name: 'Slime', cols: ['#2fbf2a', '#5fe03a', '#a8ff4a', '#e0ff7a', '#a8ff4a', '#5fe03a', '#2fbf2a'], spark: ['#a8ff4a', '#e0ff7a'] },
  { id: 'lightning', emoji: '⚡', name: 'Lightning', cols: ['#2a5bff', '#5fb0ff', '#ffe14d', '#fffbd0', '#ffe14d', '#5fb0ff', '#2a5bff'], spark: ['#fff27a', '#ffffff', '#9fd0ff'] },
  { id: 'love', emoji: '💗', name: 'Lots of love', cols: ['#d81f6a', '#ff4f9a', '#ff9fc6', '#ffe3ef', '#ff9fc6', '#ff4f9a', '#d81f6a'], spark: ['#ff6fb0', '#ffffff', '#ffb3d6'] },
  { id: 'frost', emoji: '❄️', name: 'Frost', cols: ['#9fd8ff', '#c8ecff', '#ffffff', '#e8faff', '#ffffff', '#c8ecff', '#9fd8ff'], spark: ['#ffffff', '#c8f4ff'] },
  { id: 'sunset', emoji: '🌅', name: 'Sunset', cols: ['#5a2a9a', '#a83fb0', '#ff4f7b', '#ff8a4a', '#ffc85a', '#ffe9a0', '#fff6d8'], spark: ['#ffc85a', '#ff8a4a', '#ff6fb8'] },
  { id: 'neon', emoji: '🕺', name: 'Neon', cols: ['#ff2fd0', '#ff2fd0', '#1a1030', '#2ff0ff', '#1a1030', '#c8ff2f', '#c8ff2f'], spark: ['#2ff0ff', '#ff4fd0', '#d8ff5a'] },
  { id: 'zebra', emoji: '🦓', name: 'Zebra', cols: ['#ffffff', '#15151d', '#ffffff', '#15151d', '#ffffff', '#15151d', '#ffffff'], spark: ['#ffffff', '#c8ccd8'] },
];

// ---------------------------------------------------------------- paint shader
function paintMaterial(src, u) {
  const m = src.clone();
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'varying vec3 vObj;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vObj = position;');
    sh.fragmentShader = `varying vec3 vObj; uniform vec3 uFrom, uTo; uniform vec2 uRM; uniform float uFin, uTime; float pk; vec3 pc;
      vec3 hue(float h){ return clamp(abs(fract(h + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
      float h31(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0);
        return mix(mix(mix(h31(i), h31(i + e.yxx), f.x), mix(h31(i + e.xyx), h31(i + e.yyx), f.x), f.y), mix(mix(h31(i + e.xxy), h31(i + e.yxy), f.x), mix(h31(i + e.xyy), h31(i + e.yyy), f.x), f.y), f.z); }\n` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        pk = 1.0 - smoothstep(0.015, 0.09, distance(diffuseColor.rgb, uFrom)); pc = uTo;
        if (uFin > 1.5 && uFin < 2.5) { vec2 q = vec2(vObj.z, vObj.y + vObj.x * 0.7) * 1.9; vec2 c = floor(q); q = fract(q + vec2(0.5 * mod(c.y, 2.0), 0.0)) - 0.5; pc = mix(vec3(1.0) - step(0.6, dot(uTo, vec3(0.33))) * 0.9, uTo, smoothstep(0.25, 0.29, length(q))); }
        if (uFin > 2.5 && uFin < 3.5) { float s = fract(vObj.z * 0.95 + vObj.y * 0.5 + abs(vObj.x) * 0.4); pc = mix(vec3(1.0) - step(0.6, dot(uTo, vec3(0.33))) * 0.9, uTo, smoothstep(0.0, 0.03, s) * smoothstep(0.62, 0.59, s)); }
        if (uFin > 3.5 && uFin < 4.5) { pc = hue(vObj.z * 0.17 + vObj.y * 0.12 - uTime * 0.12); pc = pc * pc * 0.95 + 0.03; }
        if (uFin > 7.5) {
          vec3 nf = abs(cross(dFdx(vObj), dFdy(vObj))); // which way this bit of the car faces, so shapes don't stretch
          vec2 q = nf.y > max(nf.x, nf.z) * 1.05 ? vec2(vObj.x, -vObj.z) : nf.z > nf.x ? vec2(vObj.x, vObj.y) : vec2(vObj.z, vObj.y); q += 0.13; float dark = step(0.6, dot(uTo, vec3(0.33))); vec3 other = vec3(1.0) - dark * 0.95;
          if (uFin < 8.5) { float n = vn(vObj * vec3(1.5, 1.9, 1.35) + 7.0) * 0.72 + vn(vObj * 3.6) * 0.28; pc = mix(uTo, mix(vec3(0.95), vec3(0.03), step(0.12, dot(uTo, vec3(0.33)))), smoothstep(0.52, 0.55, n)); }
          else if (uFin < 9.5) { q *= 1.75; vec2 c = floor(q); q = fract(q + vec2(0.5 * mod(c.y, 2.0), 0.0)) - 0.5; q = vec2(abs(q.x), q.y + 0.06) * 3.1; q.y -= sqrt(q.x) * 0.55; pc = mix(other, uTo, smoothstep(0.74, 0.82, length(q))); }
          else if (uFin < 10.5) { q *= 4.6; vec2 c = floor(q); float h = h31(vec3(c, 3.0)), a = h * 6.2832; q = fract(q) - 0.5; q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q; q.x -= clamp(q.x, -0.2, 0.2); pc = mix(pow(hue(floor(h * 6.0) / 6.0) * 0.85 + 0.15, vec3(1.6)), uTo, smoothstep(0.1, 0.14, length(q))); }
          else if (uFin < 11.5) pc = mix(vec3(0.035, 0.012, 0.012), vec3(0.16, 0.05, 0.03), vn(vObj * 7.0));
          else if (uFin < 12.5) { float n = vn(vObj * 1.7 + 3.0) * 0.65 + vn(vObj * 4.1) * 0.35; pc = mix(vec3(0.012, 0.008, 0.07), mix(vec3(0.55, 0.05, 0.6), vec3(0.03, 0.35, 0.8), vn(vObj * 1.1 + 9.0)), smoothstep(0.42, 0.78, n)); }
          else { q *= 2.6; pc = mix(other, uTo, mod(floor(q.x) + floor(q.y), 2.0)); }
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, pc, pk);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, uRM.x, pk);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, uRM.y, pk);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uFin > 0.5 && uFin < 1.5) { vec3 g = floor(vObj * 34.0); float h = fract(sin(dot(g, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          float tw = fract(h * 57.0 + dot(normalize(vViewPosition), vec3(4.1, 9.7, 6.3)) * 4.0 + uTime * 0.25);
          totalEmissiveRadiance += (pc * 0.6 + 0.6) * step(0.9, h) * smoothstep(0.72, 1.0, tw) * 3.2 * pk; }
        if (uFin > 6.5 && uFin < 7.5) totalEmissiveRadiance += pc * pk * (1.0 + 0.35 * sin(uTime * 3.0));
        if (uFin > 10.5 && uFin < 11.5) { vec3 p = vObj * 2.3 + vec3(0.0, uTime * 0.12, 0.0); float r = abs(vn(p + vn(p * 2.0) * 0.6) - 0.5), k = smoothstep(0.085, 0.0, r); totalEmissiveRadiance += pk * (vec3(2.6, 0.55, 0.05) * k + vec3(2.2, 1.6, 0.3) * k * k * k) * (0.85 + 0.25 * sin(uTime * 2.4 + vObj.z * 2.0)); }
        if (uFin > 11.5 && uFin < 12.5) { vec3 g = vObj * 11.0, c = floor(g); float h = h31(c), d = length(fract(g) - 0.5 - (vec3(h, fract(h * 17.0), fract(h * 71.0)) - 0.5) * 0.5); totalEmissiveRadiance += pk * (pc * 0.55 + step(0.84, h) * smoothstep(0.17, 0.02, d) * mix(vec3(0.6, 0.8, 1.0), vec3(1.0, 0.8, 0.6), fract(h * 31.0)) * (1.6 + 1.4 * sin(uTime * 3.0 + h * 400.0))); }`);
  };
  return m;
}
const RM = { shiny: [0.28, 0.05], glitter: [0.3, 0.35], spots: [0.28, 0.05], stripes: [0.28, 0.05], rainbow: [0.22, 0.25], gold: [0.2, 1], chrome: [0.04, 1], glow: [0.4, 0], cow: [0.3, 0.05], hearts: [0.28, 0.05], sprinkles: [0.26, 0.05], lava: [0.75, 0], galaxy: [0.2, 0.3], checks: [0.26, 0.05] };

// Repaint a vehicle. color '' keeps its own colour.
export function applyPaint(model, color, finish = 'shiny') {
  const def = model.def, main = def.paint || def.color;
  if (!model._paint) {
    if (!color && finish === 'shiny') return;
    const u = model._paint = { uFrom: { value: col(main) }, uTo: { value: col(main) }, uRM: { value: new THREE.Vector2() }, uFin: { value: 0 }, uTime: U.time };
    const done = new Map(), from = col(main);
    const swap = (mt) => {
      const hit = mt.isMeshStandardMaterial && (mt.userData.side || (!mt.vertexColors && !mt.map && mt.color.equals(from) && mt.emissiveIntensity * mt.emissive.r === 0));
      if (!hit) return mt;
      if (!done.has(mt)) done.set(mt, paintMaterial(mt, u));
      return done.get(mt);
    };
    for (const root of [model.root, ...(model.carriages || []).map((c) => c.root)]) root.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material); });
  }
  const u = model._paint;
  u.uTo.value.set(finish === 'gold' ? '#ffb52e' : finish === 'chrome' ? (color || '#e9eef4') : color || main);
  if (finish === 'chrome' && color) u.uTo.value.lerp(col('#ffffff'), 0.25);
  u.uFin.value = Math.max(0, FINISHES.findIndex((f) => f.id === finish));
  u.uRM.value.fromArray(RM[finish] || RM.shiny);
}

// ---------------------------------------------------------------- hats
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, ...o });
const VC = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: THREE.DoubleSide, ...o });
const hatMakers = {
  ...moreHats,
  crown() {
    const ps = [part(new THREE.CylinderGeometry(0.62, 0.55, 0.42, 30, 1, true), '#ffc42e', [0, 0.21, 0]), part(new THREE.TorusGeometry(0.57, 0.07, 8, 30).rotateX(Math.PI / 2), '#ffd86b', [0, 0.04, 0])];
    for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.283, x = Math.cos(a) * 0.6, z = Math.sin(a) * 0.6; ps.push(part(new THREE.ConeGeometry(0.2, 0.42, 4), '#ffc42e', [x, 0.6, z], [0, -a, 0], [0.5, 1, 1]), part(sphere(10), ['#ff3b5c', '#3fb8ff', '#59e06a'][k % 3], [x * 1.02, 0.86, z * 1.02], [0, 0, 0], 0.09), part(sphere(10), ['#3fb8ff', '#59e06a', '#ff3b5c'][k % 3], [x, 0.22, z], [0, 0, 0], 0.085)); }
    return new THREE.Mesh(mergeParts(ps), VC({ metalness: 0.75, roughness: 0.22 }));
  },
  party() {
    const g = new THREE.ConeGeometry(0.52, 1.25, 28, 12), p = g.attributes.position, c = [];
    const A = ['#ff4f9a', '#ffe14d', '#3fb8ff'].map(col);
    for (let i = 0; i < p.count; i++) { const s = Math.floor(((Math.atan2(p.getZ(i), p.getX(i)) / 6.283) * 3 + p.getY(i) * 2.4 + 10) * 1) % 3; const k = A[s]; c.push(k.r, k.g, k.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.translate(0, 0.62, 0);
    const o = new THREE.Group(); o.add(new THREE.Mesh(g, VC()));
    const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 2), std('#ffffff', { roughness: 0.9 })); pom.position.y = 1.28; o.add(pom);
    const trim = new THREE.Mesh(mergeParts(Array.from({ length: 14 }, (_, k) => part(sphere(8), k % 2 ? '#ffffff' : '#ffe14d', [Math.cos(k * 0.449) * 0.52, 0.04, Math.sin(k * 0.449) * 0.52], [0, 0, 0], 0.1))), VC({ roughness: 0.9 })); o.add(trim);
    o.rotation.z = 0.12; return o;
  },
  propeller() {
    const o = new THREE.Group(), g = new THREE.SphereGeometry(0.62, 32, 14, 0, 6.2832, 0, Math.PI / 2), p = g.attributes.position, c = [], A = ['#ff3b4e', '#ffd23f', '#3fb8ff', '#59d65a'].map(col);
    for (let i = 0; i < p.count; i++) { const k = A[Math.floor(((Math.atan2(p.getZ(i), p.getX(i)) + Math.PI) / 6.2832) * 7.999) % 4]; c.push(k.r, k.g, k.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.scale(1, 0.8, 1); o.add(new THREE.Mesh(g, VC()));
    const brim = new THREE.Mesh(roundedBox(0.9, 0.08, 0.6, 0.04), std('#ff3b4e')); brim.position.set(0, 0.05, 0.68); o.add(brim);
    const pr = new THREE.Group(); pr.position.y = 0.66;
    pr.add(new THREE.Mesh(mergeParts([part(cyl(0.04, 0.04, 0.24, 8), '#dddddd', [0, -0.08, 0]), part(roundedBox(0.7, 0.04, 0.2, 0.02), '#ffd23f', [0.36, 0.05, 0], [0.35, 0, 0]), part(roundedBox(0.7, 0.04, 0.2, 0.02), '#3fb8ff', [-0.36, 0.05, 0], [-0.35, 0, 0]), part(sphere(10), '#ff3b4e', [0, 0.08, 0], [0, 0, 0], 0.09)]), VC()));
    o.add(pr); o.userData.anim = (dt, st) => { pr.rotation.y += dt * (4 + st.speed * 0.9 + (st.honk || 0) * 25); };
    return o;
  },
  top() {
    return new THREE.Mesh(mergeParts([part(cyl(0.8, 0.8, 0.07, 32), '#22222c', [0, 0.04, 0]), part(new THREE.CylinderGeometry(0.56, 0.48, 0.95, 32), '#22222c', [0, 0.52, 0]), part(new THREE.CylinderGeometry(0.51, 0.5, 0.2, 32), '#ff3b5c', [0, 0.18, 0]), part(roundedBox(0.2, 0.24, 0.08, 0.03), '#ffd23f', [0, 0.18, 0.5])]), VC({ roughness: 0.35 }));
  },
  bunny() {
    const o = new THREE.Group(), ears = [];
    for (const s of [-1, 1]) {
      const e = new THREE.Group(); e.position.set(s * 0.3, 0, 0);
      e.add(new THREE.Mesh(mergeParts([part(sphere(20), '#ffffff', [0, 0.72, 0], [0, 0, 0], [0.22, 0.78, 0.13]), part(sphere(16), '#ffa6cf', [0, 0.74, 0.07], [0, 0, 0], [0.13, 0.6, 0.09])]), VC({ roughness: 0.8 })));
      o.add(e); ears.push([e, s]);
    }
    let v = 0;
    o.userData.anim = (dt, st, t) => { v += ((st.speed * 0.011 + (st.boost ? 0.35 : 0)) - v) * Math.min(1, dt * 5); for (const [e, s] of ears) { e.rotation.x = -v + Math.sin(t * 9 + s) * 0.05; e.rotation.z = -s * (0.18 + Math.sin(t * 5 + s) * 0.05); } };
    return o;
  },
  wizard() {
    const g = new THREE.CylinderGeometry(0.03, 0.55, 1.5, 24, 10), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 0.75) / 1.5; p.setX(i, p.getX(i) + Math.pow(t, 2.5) * 0.4); }
    g.translate(0, 0.78, 0); g.computeVertexNormals();
    const st = starGeo(), ps = [part(g, '#4a34c8'), part(cyl(0.92, 0.92, 0.06, 32), '#4a34c8', [0, 0.04, 0]), part(new THREE.CylinderGeometry(0.55, 0.57, 0.16, 28), '#ffd23f', [0, 0.14, 0])];
    for (let k = 0; k < 7; k++) { const a = k * 2.2, y = 0.42 + (k % 4) * 0.22, r = 0.55 * (1 - y / 1.55) + 0.05; ps.push(part(st, '#ffe14d', [Math.cos(a) * r + Math.pow(y / 1.5, 2.5) * 0.4, y, Math.sin(a) * r], [0, Math.PI / 2 - a, 0], 0.12)); }
    return new THREE.Mesh(mergeParts(ps), VC());
  },
  flower() {
    const ps = [part(cyl(0.05, 0.06, 0.8, 8), '#3fa83a', [0, 0.4, 0]), part(sphere(16), '#ffc42e', [0, 0.95, 0.08], [0, 0, 0], [0.24, 0.24, 0.16])];
    for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283; ps.push(part(sphere(12), k % 2 ? '#ffffff' : '#fff0f7', [Math.cos(a) * 0.38, 0.95 + Math.sin(a) * 0.38, 0], [0, 0, a], [0.27, 0.15, 0.07])); }
    ps.push(part(sphere(10), '#57c24a', [0.2, 0.35, 0], [0, 0, 0.6], [0.22, 0.08, 0.12]), part(sphere(8), '#23242e', [-0.08, 1.0, 0.22], [0, 0, 0], 0.035), part(sphere(8), '#23242e', [0.08, 1.0, 0.22], [0, 0, 0], 0.035));
    const o = new THREE.Group(), m = new THREE.Mesh(mergeParts(ps), VC({ roughness: 0.6 })); o.add(m);
    o.userData.anim = (dt, st, t) => { m.rotation.z = Math.sin(t * 4) * 0.12; m.rotation.x = -Math.min(0.5, st.speed * 0.01) + Math.sin(t * 7) * 0.04; };
    return o;
  },
  pirate() {
    const s = new THREE.Shape(); s.moveTo(-1.05, 0.1); s.quadraticCurveTo(-0.9, 0.55, -0.45, 0.62); s.quadraticCurveTo(-0.3, 1.02, 0, 1.02); s.quadraticCurveTo(0.3, 1.02, 0.45, 0.62); s.quadraticCurveTo(0.9, 0.55, 1.05, 0.1); s.quadraticCurveTo(0, -0.25, -1.05, 0.1);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, curveSegments: 14 });
    const ps = [part(g, '#23242e', [0, 0.05, 0.22], [-0.14, 0, 0]), part(g, '#23242e', [0, 0.05, -0.36], [0.14, 0, 0]), part(new THREE.CylinderGeometry(0.5, 0.55, 0.6, 20), '#23242e', [0, 0.3, 0])];
    ps.push(part(sphere(14), '#ffffff', [0, 0.52, 0.42], [0, 0, 0], [0.2, 0.18, 0.08]), part(roundedBox(0.2, 0.12, 0.08, 0.03), '#ffffff', [0, 0.36, 0.45]), part(sphere(8), '#23242e', [-0.08, 0.52, 0.49], [0, 0, 0], 0.05), part(sphere(8), '#23242e', [0.08, 0.52, 0.49], [0, 0, 0], 0.05));
    return new THREE.Mesh(mergeParts(ps), VC({ roughness: 0.55 }));
  },
};
// where the hat sits: [x, z, size]
const HAT_SPOT = { zoomy: [0, -0.35, 0.9], buzz: [0, -0.4, 1], chugga: [0, -1.3, 1], stompy: [0, -0.2, 0.95], sparky: [0, 1.75, 1], sprinkles: [0, 1.0, 0.85], weewoo: [0, -0.35, 0.9], tilly: [0, -0.7, 0.95], diggy: [0, 0, 1], chompy: [0, 1.4, 0.8], blastoff: [0, 0.6, 0.9], bus: [0, 1.2, 1.1], quackers: [0, 0.85, 0.8], twinkle: [0, 1.42, 0.62], dotty: [0, 1.5, 0.8], hotdog: [0, 1.15, 0.75] };
const ray = new THREE.Raycaster();
export function setHat(model, id) {
  if (model._hatId === (id || '')) return;
  if (model._hat) { model._hat.removeFromParent(); model._hat = null; }
  model._hatId = id || '';
  if (!hatMakers[id]) return;
  const [x, z, s] = HAT_SPOT[model.def.id] || [0, 0, 1];
  if (!model._roof) { // find the roof by dropping a ray onto the car
    const keep = { p: model.root.position.clone(), r: model.root.rotation.clone(), s: model.root.scale.clone(), par: model.root.parent, by: model.body.position.y };
    model.root.removeFromParent(); model.root.position.set(0, 0, 0); model.root.rotation.set(0, 0, 0); model.root.scale.setScalar(1); model.body.position.y = 0; model.body.scale.setScalar(1); model.body.rotation.set(0, 0, 0); model.tilt.rotation.set(0, 0, 0);
    model.root.updateMatrixWorld(true);
    let y = 0;
    for (const [dx, dz] of [[0, 0], [0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]]) { ray.set(new THREE.Vector3(x + dx, 12, z + dz), new THREE.Vector3(0, -1, 0)); const h = ray.intersectObject(model.body, true).find((k) => k.object.visible); if (h) y = Math.max(y, h.point.y); }
    model._roof = y ? y - model.tilt.position.y : model.height || 2;
    model.root.position.copy(keep.p); model.root.rotation.copy(keep.r); model.root.scale.copy(keep.s); model.body.position.y = keep.by; if (keep.par) keep.par.add(model.root);
  }
  const h = hatMakers[id]();
  const g = new THREE.Group(); g.add(h); g.position.set(x, model._roof - 0.03, z); g.scale.setScalar(s);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  model.body.add(g); model._hat = g; model._hatAnim = h.userData.anim || null;
}

// ---------------------------------------------------------------- the workshop
export function buildWorkshop() {
  const g = new THREE.Group(), ps = [], sph = sphere(14);
  const wallY = 5, W = 34, back = -11;
  // floor: glossy checkerboard
  const floorTex = TX.decal(512, 512, (c) => { for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) { c.fillStyle = (x + y) % 2 ? '#f3e4cf' : '#e9a7bd'; c.fillRect(x * 64, y * 64, 64, 64); c.strokeStyle = 'rgba(90,40,70,0.25)'; c.lineWidth = 2; c.strokeRect(x * 64, y * 64, 64, 64); } });
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(4, 4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(56, 56), new THREE.MeshPhysicalMaterial({ map: floorTex, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.7 }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = 8; floor.receiveShadow = true; g.add(floor);
  // walls with painted stripes
  const wallTex = TX.decal(1024, 512, (c) => {
    const grd = c.createLinearGradient(0, 0, 0, 512); grd.addColorStop(0, '#2f7fa8'); grd.addColorStop(1, '#49a8c4'); c.fillStyle = grd; c.fillRect(0, 0, 1024, 512);
    c.fillStyle = '#ffd86b'; c.fillRect(0, 300, 1024, 26); c.fillStyle = '#ff7f6b'; c.fillRect(0, 332, 1024, 26); c.fillStyle = '#fff3dc'; c.fillRect(0, 366, 1024, 146);
    c.fillStyle = 'rgba(0,0,0,0.06)'; for (let x = 0; x < 1024; x += 64) c.fillRect(x, 366, 3, 146);
  });
  const wm = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.85 });
  const wall = (w, x, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 13), wm); m.position.set(x, 6.5, z); m.rotation.y = ry; m.receiveShadow = true; g.add(m); };
  wall(W, 0, back, 0); wall(30, -W / 2, back + 13, Math.PI / 2 - 0.25); wall(30, W / 2, back + 13, -Math.PI / 2 + 0.25);
  // window with a sunny view
  const view = TX.decal(512, 320, (c) => { const s = c.createLinearGradient(0, 0, 0, 320); s.addColorStop(0, '#5ab4ff'); s.addColorStop(0.7, '#d8f1ff'); c.fillStyle = s; c.fillRect(0, 0, 512, 320); c.fillStyle = '#fff'; for (const [x, y, r] of [[90, 80, 28], [125, 72, 36], [165, 84, 26], [360, 60, 24], [392, 52, 32], [430, 64, 24]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } c.fillStyle = '#7ed957'; c.beginPath(); c.moveTo(0, 230); c.quadraticCurveTo(130, 160, 270, 225); c.quadraticCurveTo(400, 180, 512, 220); c.lineTo(512, 320); c.lineTo(0, 320); c.fill(); c.fillStyle = '#5cc33c'; c.beginPath(); c.moveTo(0, 280); c.quadraticCurveTo(200, 220, 512, 285); c.lineTo(512, 320); c.lineTo(0, 320); c.fill(); });
  for (const x of [-9.6, 9.6]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 4), new THREE.MeshBasicMaterial({ map: view, toneMapped: false, color: col('#ffffff').multiplyScalar(1.25) })); w.position.set(x, 5.7, back + 0.05); g.add(w);
    for (const [bx, by, bw, bh] of [[0, 2.1, 7, 0.35], [0, -2.1, 7.2, 0.4], [-3.3, 0, 0.35, 4.4], [3.3, 0, 0.35, 4.4], [0, 0, 0.18, 4], [0, 0, 6.4, 0.18]]) ps.push(part(roundedBox(bw, bh, 0.35, 0.08), '#ffffff', [x + bx, 5.7 + by, back + 0.15]));
  }
  // neon star sign
  const neon = new THREE.Group(); neon.position.set(0, 4.7, back + 0.35);
  const starPts = []; for (let i = 0; i <= 10; i++) { const r = i % 2 ? 0.95 : 2.1, a = (i / 10) * Math.PI * 2 + Math.PI / 2; starPts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0)); }
  const path = new THREE.CurvePath(); for (let i = 0; i < 10; i++) path.add(new THREE.LineCurve3(starPts[i], starPts[i + 1]));
  neon.add(new THREE.Mesh(new THREE.TubeGeometry(path, 100, 0.1, 8, false), glow('#ffd23f', 4)));
  for (const [r, c] of [[2.75, '#ff4f9a'], [3.1, '#3fd0ff']]) neon.add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.07, 8, 60), glow(c, 3.4)));
  g.add(neon);
  // tyre stacks, toolbox, cones, petrol pump, shelves
  const tyre = new THREE.TorusGeometry(0.62, 0.3, 12, 26).rotateX(Math.PI / 2);
  for (const [x, z, n] of [[-8.2, -7.6, 4], [-6.7, -8.6, 3], [8.6, -8.4, 3], [-9.6, -6.6, 2]]) for (let k = 0; k < n; k++) ps.push(part(tyre, k % 2 ? '#33343f' : '#2a2b35', [x + Math.sin(k * 2) * 0.08, 0.32 + k * 0.56, z]));
  ps.push(part(roundedBox(3, 2.3, 1.5, 0.12), '#e8323f', [5.6, 1.15, -9.4]), part(roundedBox(3.1, 0.15, 1.6, 0.05), '#33343f', [5.6, 2.35, -9.4]));
  for (let k = 0; k < 4; k++) ps.push(part(roundedBox(2.7, 0.42, 0.1, 0.04), '#ff6470', [5.6, 0.43 + k * 0.52, -8.63]), part(roundedBox(1.2, 0.08, 0.12, 0.03), '#e9eef4', [5.6, 0.53 + k * 0.52, -8.56]));
  for (const [x, z] of [[-10.6, -4.4], [10.8, -5.2], [10, -3.6]]) ps.push(part(new THREE.ConeGeometry(0.5, 1.4, 20), '#ff7a1a', [x, 0.8, z]), part(new THREE.CylinderGeometry(0.25, 0.34, 0.26, 20), '#ffffff', [x, 0.86, z]), part(roundedBox(1.2, 0.12, 1.2, 0.05), '#ff7a1a', [x, 0.06, z]));
  ps.push(part(roundedBox(1.7, 3.4, 1.2, 0.25), '#35b6ff', [11.2, 1.7, -8.2]), part(roundedBox(1.2, 0.9, 0.1, 0.05), '#fff7dc', [11.2, 2.6, -7.58]), part(sph, '#ffffff', [11.2, 4.0, -8.2], [0, 0, 0], 0.62), part(roundedBox(0.3, 0.9, 0.3, 0.08), '#23242e', [12.2, 2, -8]));
  for (const y of [3.2, 4.6]) { ps.push(part(roundedBox(4.6, 0.16, 1, 0.05), '#b8793f', [-6.6, y - 1.7, back + 0.6])); }
  const jar = ['#ff4b5c', '#ffd23f', '#59d65a', '#3fb8ff', '#a066ff', '#ff9a3c'];
  for (let k = 0; k < 12; k++) { const x = -8.5 + (k % 6) * 0.76, y = (k < 6 ? 1.58 : 2.98) + 0.28; ps.push(part(cyl(0.26, 0.26, 0.56, 16), jar[(k * 5) % 6], [x, y, back + 0.6]), part(cyl(0.28, 0.28, 0.1, 16), '#e9eef4', [x, y + 0.32, back + 0.6])); }
  const room = new THREE.Mesh(mergeParts(ps), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })); room.castShadow = room.receiveShadow = true; g.add(room);
  // hanging lamps
  for (const x of [-6.3, 6.3]) {
    const l = new THREE.Mesh(mergeParts([part(cyl(0.03, 0.03, 4, 6), '#333333', [0, 2.3, 0]), part(new THREE.ConeGeometry(0.95, 0.7, 28, 1, true), '#ff5a6e', [0, 0.1, 0])]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, side: THREE.DoubleSide }));
    l.position.set(x, 6.4, -4.5); g.add(l);
    const b = new THREE.Mesh(sph, glow('#ffe0a8', 5)); b.scale.setScalar(0.3); b.position.set(x, 6.2, -4.5); g.add(b);
  }
  // bunting
  const tri = new THREE.ConeGeometry(0.42, 0.9, 3, 1).rotateX(Math.PI).scale(1, 1, 0.08), flags = [];
  for (let k = 0; k < 26; k++) { const t = k / 25, x = -13 + t * 26; flags.push(part(tri, jar[k % 6], [x, 8.0 - Math.abs(Math.sin(t * Math.PI * 3)) * 1.1, back + 1.2])); }
  g.add(new THREE.Mesh(mergeParts(flags), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide })));
  g.userData.anim = (t) => { neon.children.forEach((m, i) => { m.visible = i === 0 || Math.sin(t * 2.4 + i * 2) > -0.85; }); neon.children[0].scale.setScalar(1 + Math.sin(t * 3) * 0.03); };
  return g;
}
