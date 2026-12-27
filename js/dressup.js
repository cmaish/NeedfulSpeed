// The dressing-up box: more hats, fancy wheels and a drawer full of horns.
import * as THREE from 'three';
import { roundedBox, mergeParts, part, sphere, cyl, cylX, starGeo } from './geo.js';

const VC = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: THREE.DoubleSide, ...o });
const TAU = Math.PI * 2;

export const MORE_HATS = [
  { id: 'chef', emoji: '🧑‍🍳', name: 'Chef hat' }, { id: 'cowboy', emoji: '🤠', name: 'Cowboy hat' }, { id: 'viking', emoji: '🐂', name: 'Viking horns' }, { id: 'cat', emoji: '🐱', name: 'Cat ears' },
  { id: 'cone', emoji: '🚧', name: 'Traffic cone' }, { id: 'duck', emoji: '🦆', name: 'Rubber duck' }, { id: 'burger', emoji: '🍔', name: 'Burger' }, { id: 'halo', emoji: '😇', name: 'Halo' },
];
export const moreHats = {
  chef() {
    const ps = [part(new THREE.CylinderGeometry(0.52, 0.48, 0.55, 30), '#ffffff', [0, 0.27, 0]), part(sphere(18), '#ffffff', [0, 0.82, 0], [0, 0, 0], [0.5, 0.42, 0.5]), part(new THREE.TorusGeometry(0.5, 0.04, 6, 30).rotateX(Math.PI / 2), '#ff5a6e', [0, 0.1, 0])];
    for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU; ps.push(part(sphere(16), k % 2 ? '#ffffff' : '#f3f1fb', [Math.cos(a) * 0.42, 0.76 + (k % 2) * 0.07, Math.sin(a) * 0.42], [0, 0, 0], 0.34)); }
    const o = new THREE.Group(), m = new THREE.Mesh(mergeParts(ps), VC({ roughness: 0.85 })); o.add(m);
    o.userData.anim = (dt, st, t) => { m.scale.y = 1 + Math.sin(t * 5) * 0.03 + (st.honk || 0) * 0.3; };
    return o;
  },
  cowboy() {
    const brim = new THREE.RingGeometry(0.3, 1.08, 40, 7).rotateX(-Math.PI / 2), p = brim.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = Math.abs(p.getX(i)); p.setY(i, 0.05 + Math.pow(x / 1.08, 2.4) * 0.46 - Math.pow(Math.abs(p.getZ(i)) / 1.08, 2) * 0.08); }
    brim.computeVertexNormals();
    const crown = new THREE.SphereGeometry(0.56, 30, 16, 0, TAU, 0, Math.PI / 2), c = crown.attributes.position;
    for (let i = 0; i < c.count; i++) { const y = c.getY(i) / 0.56, dip = Math.exp(-Math.pow(c.getX(i) / 0.16, 2)) * 0.2 * y; c.setY(i, Math.pow(y, 0.6) * 0.74 - dip); c.setX(i, c.getX(i) * (1 - y * 0.1)); }
    crown.computeVertexNormals();
    return new THREE.Mesh(mergeParts([part(brim, '#a8652e'), part(crown, '#b87338'), part(new THREE.CylinderGeometry(0.555, 0.57, 0.14, 30, 1, true), '#e8323f', [0, 0.12, 0]), part(starGeo(), '#ffd23f', [0, 0.2, 0.57], [0, 0, 0], 0.17)]), VC({ roughness: 0.75 }));
  },
  viking() {
    const ps = [part(new THREE.SphereGeometry(0.6, 30, 14, 0, TAU, 0, Math.PI / 2), '#c4cedb', [0, 0.06, 0]), part(new THREE.TorusGeometry(0.6, 0.075, 8, 32).rotateX(Math.PI / 2), '#ffc42e', [0, 0.08, 0]), part(new THREE.TorusGeometry(0.6, 0.06, 8, 24, Math.PI), '#ffc42e', [0, 0.06, 0], [0, Math.PI / 2, 0])];
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; ps.push(part(sphere(8), '#fff3c4', [Math.cos(a) * 0.66, 0.08, Math.sin(a) * 0.66], [0, 0, 0], 0.055)); }
    for (const s of [-1, 1]) { // a horn is a bent tube that gets thinner
      const path = new THREE.CatmullRomCurve3([[0.46, 0.26], [0.78, 0.3], [1.0, 0.52], [1.02, 0.82], [0.9, 1.06]].map(([x, y]) => new THREE.Vector3(s * x, y, 0))), g = new THREE.TubeGeometry(path, 22, 0.17, 14, false), q = g.attributes.position;
      for (let i = 0; i < q.count; i++) { const t = Math.floor(i / 15) / 22, c = path.getPointAt(t), k = 1 - Math.pow(t, 1.3) * 0.93; q.setXYZ(i, c.x + (q.getX(i) - c.x) * k, c.y + (q.getY(i) - c.y) * k, q.getZ(i) * k); }
      g.computeVertexNormals(); ps.push(part(g, '#fff4da'), part(new THREE.TorusGeometry(0.17, 0.05, 8, 20).rotateY(Math.PI / 2), '#ffc42e', [s * 0.6, 0.26, 0]));
    }
    return new THREE.Mesh(mergeParts(ps), VC({ roughness: 0.3, metalness: 0.25 }));
  },
  cat() {
    const o = new THREE.Group(), ears = [], band = new THREE.Mesh(mergeParts([part(new THREE.TorusGeometry(0.62, 0.06, 8, 26, Math.PI), '#23242e', [0, -0.18, 0])]), VC()); o.add(band);
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(mergeParts([part(new THREE.ConeGeometry(0.34, 0.7, 4), '#33343f', [0, 0.32, 0], [0, Math.PI / 4, 0], [1, 1, 0.55]), part(new THREE.ConeGeometry(0.21, 0.48, 4), '#ff9fc6', [0, 0.25, 0.09], [0, Math.PI / 4, 0], [1, 1, 0.5])]), VC({ roughness: 0.8 }));
      e.position.set(s * 0.42, 0.24, 0); e.rotation.z = -s * 0.28; o.add(e); ears.push([e, s]);
    }
    o.userData.anim = (dt, st, t) => { for (const [e, s] of ears) { const tw = Math.max(0, Math.sin(t * 2.1 + s * 1.3) - 0.9) * 10; e.rotation.z = -s * (0.28 + tw * 0.25 * Math.abs(Math.sin(t * 22)) + (st.honk || 0) * 0.3); e.rotation.x = -Math.min(0.5, st.speed * 0.012); } };
    return o;
  },
  cone() {
    return new THREE.Mesh(mergeParts([part(roundedBox(1.15, 0.12, 1.15, 0.05), '#ff6a14', [0, 0.06, 0]), part(new THREE.CylinderGeometry(0.09, 0.44, 1.25, 28), '#ff7a1a', [0, 0.72, 0]), part(new THREE.CylinderGeometry(0.265, 0.345, 0.27, 28), '#ffffff', [0, 0.62, 0]), part(new THREE.CylinderGeometry(0.15, 0.205, 0.18, 28), '#ffffff', [0, 1.02, 0])]), VC({ roughness: 0.55 }));
  },
  duck() {
    const Y = '#ffd21f', o = new THREE.Group(), m = new THREE.Mesh(mergeParts([
      part(sphere(24), Y, [0, 0.36, 0], [0, 0, 0], [0.5, 0.36, 0.62]), part(new THREE.ConeGeometry(0.24, 0.42, 14), Y, [0, 0.56, -0.58], [-0.9, 0, 0]), part(sphere(22), Y, [0, 0.92, 0.26], [0, 0, 0], 0.36),
      part(sphere(14), '#ff8a1c', [0, 0.86, 0.62], [0, 0, 0], [0.2, 0.075, 0.17]), part(sphere(14), '#ff7a10', [0, 0.8, 0.59], [0, 0, 0], [0.16, 0.05, 0.13]),
      ...[-1, 1].flatMap((s) => [part(sphere(16), '#f7c010', [s * 0.45, 0.42, -0.05], [0, 0, s * 0.25], [0.14, 0.2, 0.34]), part(sphere(12), '#ffffff', [s * 0.15, 1.02, 0.53], [0, 0, 0], [0.095, 0.11, 0.06]), part(sphere(10), '#15151d', [s * 0.145, 1.02, 0.585], [0, 0, 0], [0.05, 0.065, 0.03])]),
    ]), VC({ roughness: 0.22 })); o.add(m);
    o.userData.anim = (dt, st, t) => { m.rotation.z = Math.sin(t * 3.2) * 0.09; m.rotation.x = Math.sin(t * 2.3) * 0.05; m.position.y = Math.abs(Math.sin(t * 3.2)) * 0.04 + (st.honk || 0) * 0.25; };
    return o;
  },
  burger() {
    const leaf = new THREE.CylinderGeometry(0.72, 0.74, 0.07, 44, 1), l = leaf.attributes.position; for (let i = 0; i < l.count; i++) { const a = Math.atan2(l.getZ(i), l.getX(i)); l.setY(i, l.getY(i) + Math.sin(a * 9) * 0.05); } leaf.computeVertexNormals();
    const bun = new THREE.SphereGeometry(0.68, 32, 14, 0, TAU, 0, Math.PI / 2), ps = [part(new THREE.CylinderGeometry(0.66, 0.58, 0.22, 32), '#e0a050', [0, 0.11, 0]), part(new THREE.CylinderGeometry(0.7, 0.7, 0.17, 32), '#6b3a1e', [0, 0.3, 0]), part(roundedBox(1.12, 0.05, 1.12, 0.02), '#ffc42e', [0, 0.41, 0], [0, 0.5, 0]), part(leaf, '#6fd03a', [0, 0.5, 0]), part(new THREE.CylinderGeometry(0.62, 0.62, 0.08, 30), '#ff4b3c', [0, 0.57, 0]), part(bun, '#eda94f', [0, 0.6, 0], [0, 0, 0], [1, 0.72, 1])];
    for (let k = 0; k < 26; k++) { const a = k * 2.4, r = 0.1 + (k / 26) * 0.47, y = Math.sqrt(1 - (r / 0.68) ** 2) * 0.68 * 0.72; ps.push(part(sphere(6), '#fff1cf', [Math.cos(a) * r, 0.605 + y, Math.sin(a) * r], [0, a, 0], [0.05, 0.022, 0.03])); }
    const o = new THREE.Group(), m = new THREE.Mesh(mergeParts(ps), VC({ roughness: 0.55 })); o.add(m);
    o.userData.anim = (dt, st, t) => { m.scale.set(1, 1 + Math.sin(t * 6) * 0.02 - (st.honk || 0) * 0.2, 1); };
    return o;
  },
  halo() {
    const o = new THREE.Group(), m = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.075, 12, 44).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe27a').multiplyScalar(2.6), toneMapped: false })); o.add(m);
    o.userData.anim = (dt, st, t) => { m.position.y = 0.82 + Math.sin(t * 2.6) * 0.07 + (st.honk || 0) * 0.3; m.rotation.x = 0.16 + Math.sin(t * 1.9) * 0.06; m.rotation.z = Math.cos(t * 1.6) * 0.06; };
    return o;
  },
};

// ---------------------------------------------------------------- wheels
export const WHEELS = [
  { id: '', emoji: '🛞', name: 'Own wheels' }, { id: 'gold', emoji: '🥇', name: 'Gold wheels' }, { id: 'glow', emoji: '💡', name: 'Glowing wheels' }, { id: 'rainbow', emoji: '🌈', name: 'Rainbow wheels' }, { id: 'candy', emoji: '🍬', name: 'Candy wheels' },
  { id: 'flower', emoji: '🌸', name: 'Flower wheels' }, { id: 'star', emoji: '⭐', name: 'Star wheels' }, { id: 'pizza', emoji: '🍕', name: 'Pizza wheels' }, { id: 'lemon', emoji: '🍋', name: 'Lemon wheels' }, { id: 'paw', emoji: '🐾', name: 'Paw wheels' },
];
const RAIN = ['#ff3b4e', '#ff9a2e', '#ffe14d', '#4fd65a', '#35b6ff', '#8b5bff'];
// everything is drawn on a wheel one unit wide and one unit in radius, on both sides
const faces = {
  gold: (d) => { for (let k = 0; k < 6; k++) d.box(0.09, 0.56, '#ffc42e', 0, 0.34, (k / 6) * TAU); d.ring(0.56, 0.7, '#ffd86b'); d.dot('#fff0b0', 0, 0, 0.17); },
  glow: (d) => { d.ring(0.5, 0.68, '#2ff0ff'); d.ring(0.24, 0.36, '#ff4fd0'); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; d.dot('#fff27a', Math.cos(a) * 0.43, Math.sin(a) * 0.43, 0.055); } },
  rainbow: (d) => { RAIN.forEach((c, k) => d.pie(0, 0.68, (k / 6) * TAU, TAU / 6, c)); d.dot('#ffffff', 0, 0, 0.18); },
  candy: (d) => { for (let k = 0; k < 10; k++) d.swirl((k / 10) * TAU, TAU / 10, k % 2 ? '#ffffff' : '#ff3355'); d.dot('#ffffff', 0, 0, 0.12); },
  flower: (d) => { d.pie(0, 0.68, 0, TAU, '#5fcf4a'); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; d.dot(k % 2 ? '#ffffff' : '#ffd6ec', Math.cos(a) * 0.38, Math.sin(a) * 0.38, 0.24); } d.dot('#ffc42e', 0, 0, 0.2, 2); },
  star: (d) => { d.pie(0, 0.68, 0, TAU, '#2f5bff'); d.star('#ffe14d', 0.6); },
  pizza: (d) => { d.pie(0, 0.7, 0, TAU, '#d99040'); d.pie(0, 0.6, 0, TAU, '#ffd257', 1); for (const [x, y] of [[0.3, 0.15], [-0.12, 0.34], [-0.34, -0.06], [0.02, -0.02], [0.2, -0.33], [-0.2, -0.38]]) d.dot('#d8362a', x, y, 0.115, 1.5); for (const [x, y] of [[0.1, 0.2], [0.42, -0.1], [-0.4, 0.22], [-0.02, -0.24]]) d.dot('#4fb53a', x, y, 0.05, 1.5); },
  lemon: (d) => { d.pie(0, 0.7, 0, TAU, '#ffd21f'); d.pie(0, 0.61, 0, TAU, '#fff8d0', 1); for (let k = 0; k < 8; k++) d.pie(0.07, 0.55, (k / 8) * TAU + 0.06, TAU / 8 - 0.12, '#ffe84d', 2); },
  paw: (d) => { d.pie(0, 0.68, 0, TAU, '#ff9fc6'); d.dot('#ffffff', 0, -0.14, 0.25); for (const [x, y, r] of [[-0.36, 0.1, 0.105], [-0.14, 0.32, 0.12], [0.14, 0.32, 0.12], [0.36, 0.1, 0.105]]) d.dot('#ffffff', x, y, r); },
};
const wheelGeos = new Map(), wheelMats = {};
function wheelGeo(id) {
  if (wheelGeos.has(id)) return wheelGeos.get(id);
  const ps = [part(cylX(1, 1, 26), id === 'gold' ? '#c98a10' : '#2a2b35', [0, 0, 0], [0, 0, 0], [0.88, 0.71, 0.71])], G = THREE;
  for (const s of [-1, 1]) {
    // draw in the plane of the wheel; up is up, layer 1, 2.. sit further out
    const put = (geo, c, x, y, rot, scale, z = 0) => ps.push(part(geo.clone().rotateZ(rot).translate(x, y, 0).rotateY(s * Math.PI / 2), c, [s * (0.452 + z * 0.012), 0, 0], [0, 0, 0], scale || 1));
    faces[id]({
      pie: (r0, r1, a, da, c, z = 0) => put(new G.RingGeometry(Math.max(r0, 0.001), r1, Math.max(3, Math.round(da * 7)), 1, a, da), c, 0, 0, 0, 1, z),
      ring: (r0, r1, c) => put(new G.TorusGeometry((r0 + r1) / 2, (r1 - r0) / 2, 8, 32), c, 0, 0, 0),
      dot: (c, x, y, r, z = 1) => put(new G.SphereGeometry(r, 14, 8).scale(1, 1, 0.35), c, x, y, 0, 1, z),
      box: (w, h, c, x, y, a) => put(new G.BoxGeometry(w, h, 0.09).translate(x, y, 0), c, 0, 0, a),
      star: (c, r) => put(starGeo().clone().scale(r, r, r * 0.4), c, 0, 0, 0, 1, 1),
      swirl: (a, da, c) => { const g = new G.RingGeometry(0.001, 0.68, 4, 8, a, da), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), q = Math.atan2(y, x) + Math.hypot(x, y) * 1.5, r = Math.hypot(x, y); p.setXY(i, Math.cos(q) * r, Math.sin(q) * r); } put(g, c, 0, 0, 0); },
    });
  }
  const g = mergeParts(ps); wheelGeos.set(id, g); return g;
}
const wheelMat = (id) => (wheelMats[id === 'gold' || id === 'glow' ? id : 'plain'] ||= id === 'glow' ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: new THREE.Color(1.9, 1.9, 1.9) }) : id === 'gold' ? VC({ metalness: 0.9, roughness: 0.2, envMapIntensity: 1.5 }) : VC({ roughness: 0.4 }));
export function setWheels(model, id) {
  id = faces[id] ? id : '';
  if ((model._wheelId || '') === id) return;
  model._wheelId = id;
  for (const m of [model, ...(model.carriages || [])]) for (const w of m.wheels) {
    if (!w.hub) continue;
    w.own ||= { g: w.hub.geometry, m: w.hub.material };
    w.hub.geometry = id ? wheelGeo(id) : w.own.g; w.hub.material = id ? wheelMat(id) : w.own.m;
    if (id) w.hub.scale.set(w.w * 1.04, w.r0 ?? w.r, w.r0 ?? w.r); else w.hub.scale.setScalar(1);
  }
}

// ---------------------------------------------------------------- horns
export const HORNS = [
  { id: '', emoji: '↩️', name: 'Own horn' }, { id: 'vroom', emoji: '🏎️', name: 'Vroom' }, { id: 'choo', emoji: '🚂', name: 'Choo choo' }, { id: 'buzz', emoji: '🐝', name: 'Buzz' }, { id: 'siren', emoji: '🚒', name: 'Nee naw' }, { id: 'jingle', emoji: '🍦', name: 'Ice cream' },
  { id: 'moo', emoji: '🐮', name: 'Moo' }, { id: 'quack', emoji: '🦆', name: 'Quack' }, { id: 'meow', emoji: '🐱', name: 'Meow' }, { id: 'woof', emoji: '🐶', name: 'Woof' }, { id: 'rooster', emoji: '🐓', name: 'Cock a doodle doo' }, { id: 'roar', emoji: '🦖', name: 'Roar' },
  { id: 'laugh', emoji: '😂', name: 'Giggle' }, { id: 'fanfare', emoji: '🎺', name: 'Ta da' }, { id: 'cuckoo', emoji: '🕰️', name: 'Cuckoo' }, { id: 'magic', emoji: '🦄', name: 'Magic' }, { id: 'boing', emoji: '🦘', name: 'Boing' }, { id: 'rude', emoji: '💨', name: 'Toot' },
];
