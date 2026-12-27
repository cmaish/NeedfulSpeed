// Four sillier members of the cast: a bath duck, a unicorn, a ladybird and a
// hot dog. Same Model kit as vehicles.js (only used once the game is running,
// so the two files can happily import each other).
import * as THREE from 'three';
import { cylX, cylZ, cyl, sphere, mergeParts, part, starGeo } from './geo.js';
import * as TX from './textures.js';
import { damp } from './util.js';
import { M, paint, matte, decoratedBody, decalPlanes } from './vehicles.js';

const RAINBOW = ['#ff4b5c', '#ff9a3c', '#ffe14d', '#59d65a', '#43b8ff', '#a066ff'];
const curve = (...p) => new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(...q)));
const tube = (r, seg, ...p) => new THREE.TubeGeometry(curve(...p), seg, r, 10);
const capsule = (r, len, seg = 28) => new THREE.CapsuleGeometry(r, len, 10, seg).rotateX(Math.PI / 2);

function buildQuackers(m) {
  const Y = '#ffd21f', O = '#ff8a1c';
  m.rbox(1.3, 0.3, 3.0, 0.12, M.dark, [0, 0.6, 0]);
  // plump body with a perky tail
  m.mesh(sphere(36), paint(Y), [0, 1.22, -0.25], [0, 0, 0], [1.12, 0.86, 1.85]);
  m.mesh(new THREE.SphereGeometry(1, 24, 18), paint(Y), [0, 1.62, -1.72], [0.75, 0, 0], [0.42, 0.3, 0.72]);
  // stripy swim ring
  const ring = [];
  for (let k = 0; k < 12; k++) {
    const g = new THREE.TorusGeometry(0.98, 0.27, 14, 8, Math.PI / 6 + 0.01).rotateZ((k / 12) * Math.PI * 2).rotateX(Math.PI / 2);
    ring.push(part(g, k % 2 ? '#ffffff' : '#ff4b6e', [0, 0, 0], [0, 0, 0], [1, 1, 1.92]));
  }
  m.mesh(mergeParts(ring), M.vc, [0, 0.98, -0.1]);
  // head, which nods along
  const head = new THREE.Group(); head.position.set(0, 1.95, 0.95); m.body.add(head);
  m.mesh(sphere(36), paint(Y), [0, 0.35, 0], [0, 0, 0], [0.88, 0.86, 0.86], head);
  for (const [x, r] of [[0, 0], [0.13, -0.5], [-0.13, 0.5]]) m.mesh(sphere(10), paint(Y), [x, 1.2, -0.1], [0.35, 0, r], [0.08, 0.24, 0.08], head);
  // the beak opens to quack
  m.mesh(sphere(24), paint(O), [0, 0.22, 0.9], [0.1, 0, 0], [0.46, 0.11, 0.44], head);
  const jaw = new THREE.Group(); jaw.position.set(0, 0.14, 0.62); head.add(jaw);
  m.mesh(sphere(24), paint(O), [0, 0, 0.24], [0, 0, 0], [0.38, 0.08, 0.38], jaw);
  m.mesh(sphere(16), matte('#ff5d78'), [0, 0.045, 0.24], [0, 0, 0], [0.24, 0.06, 0.28], jaw);
  for (const sx of [-1, 1]) m.mesh(sphere(8), M.dark, [sx * 0.12, 0.31, 1.12], [0, 0, 0], [0.04, 0.025, 0.05], head);
  m.face({ y: 0.62, z: 0.66, spacing: 0.35, size: 0.27, tilt: 0.3, iris: '#2f9bff', cheeks: { x: 0.62, y: 0.2, z: 0.6, r: 0.13 }, parent: head });
  // flappy wings
  const wings = [];
  for (const sx of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(sx * 1.0, 1.6, 0.15); m.body.add(w);
    m.mesh(sphere(22), paint(Y), [sx * 0.12, -0.18, -0.55], [0.2, 0, 0], [0.16, 0.42, 0.78], w);
    m.mesh(sphere(16), paint(Y), [sx * 0.1, -0.02, -1.25], [0.75, 0, 0], [0.12, 0.2, 0.4], w);
    wings.push([w, sx]);
  }
  let flap = 0;
  m.anims.push((dt, t, st) => {
    flap = damp(flap, st.honk > 0.2 || st.boost ? 1 : 0, 9, dt);
    for (const [w, sx] of wings) w.rotation.z = sx * (0.06 + flap * (0.65 + Math.sin(t * 26) * 0.5));
    jaw.rotation.x = 0.1 + Math.max(0, st.honk || 0) * 0.55 * (0.6 + 0.4 * Math.sin(t * 24)) + (st.boost ? 0.3 : 0);
    head.rotation.x = Math.sin(t * 5) * 0.03 * Math.min(1, st.speed / 10);
    head.rotation.z = Math.sin(t * 2.5) * 0.04;
  });
  m.wheel({ r: 0.5, w: 0.42, x: 1.02, z: 1.38, rim: O, steer: true });
  m.wheel({ r: 0.5, w: 0.42, x: 1.02, z: -1.5, rim: O });
  m.tailLights(0.42, 1.18, -2.0, 0.2, 0.16);
  m.plate('QUACK', 0.72, -1.95, 0.6);
  m.flame(0.4, 0.6, -1.75, 1); m.flame(-0.4, 0.6, -1.75, 1);
}

function buildTwinkle(m) {
  const W = '#fff4fb', PINK = '#ff8fd0', GOLD = '#ffc93a';
  m.add(decoratedBody((s) => {
    s.moveTo(-1.95, 0.5); s.lineTo(1.75, 0.5);
    s.quadraticCurveTo(2.25, 0.55, 2.15, 1.1);
    s.quadraticCurveTo(2.0, 1.7, 1.3, 1.62);
    s.quadraticCurveTo(0.2, 1.3, -0.9, 1.66);
    s.quadraticCurveTo(-2.0, 1.95, -2.2, 1.3);
    s.quadraticCurveTo(-2.3, 0.55, -1.95, 0.5);
  }, 1.9, 0.3, W, { z0: -2.4, z1: 2.4, y0: 0.4, y1: 2.0 }, (g, P) => {
    // a rainbow sweeping up from the back wheel, and stars
    RAINBOW.forEach((c, k) => { g.beginPath(); g.ellipse(P.x(-0.35), P.y(0.38), P.s(1.02 - k * 0.09), P.s(1.02 - k * 0.09), 0, Math.PI, Math.PI * 2); g.lineWidth = P.s(0.095); g.strokeStyle = c; g.stroke(); });
    for (const [z, y, r] of [[1.05, 1.18, 0.17], [1.55, 0.85, 0.1], [0.92, 0.75, 0.08], [-1.75, 1.35, 0.13], [-1.55, 0.95, 0.08]]) P.star(z, y, r, GOLD);
  }));
  // a comfy saddle
  m.mesh(sphere(20), paint('#8f5bff'), [0, 1.5, -0.15], [0, 0, 0], [0.72, 0.2, 0.78]);
  m.mesh(new THREE.TorusGeometry(0.62, 0.07, 8, 24, Math.PI), paint(GOLD), [0, 1.44, -0.75], [-0.25, 0, 0], [1, 0.6, 1]);
  // neck and head
  const head = new THREE.Group(); head.position.set(0, 1.4, 1.35); m.body.add(head);
  m.mesh(tube(0.46, 14, [0, -0.35, -0.15], [0, 0.35, 0.02], [0, 1.05, 0.2]), paint(W), [0, 0, 0], [0, 0, 0], 1, head);
  m.mesh(sphere(32), paint(W), [0, 1.35, 0.32], [0, 0, 0], [0.68, 0.66, 0.72], head);
  m.mesh(sphere(26), paint('#ffc2e2'), [0, 1.06, 0.92], [0.12, 0, 0], [0.47, 0.38, 0.46], head);
  for (const sx of [-1, 1]) {
    m.mesh(sphere(8), matte('#d9669f'), [sx * 0.17, 1.2, 1.31], [0, 0, 0], [0.06, 0.05, 0.04], head);
    m.mesh(new THREE.ConeGeometry(0.17, 0.46, 12), paint(W), [sx * 0.42, 2.0, 0.12], [-0.15, 0, -sx * 0.3], [1, 1, 0.6], head);
    m.mesh(new THREE.ConeGeometry(0.1, 0.32, 10), matte(PINK), [sx * 0.42, 1.98, 0.17], [-0.15, 0, -sx * 0.3], [1, 1, 0.6], head);
  }
  // twisty golden horn that glows
  const hornMat = new THREE.MeshPhysicalMaterial({ color: GOLD, emissive: '#ffb21c', emissiveIntensity: 0.7, roughness: 0.2, metalness: 0.4, clearcoat: 1 });
  const horn = [part(new THREE.ConeGeometry(0.17, 1.0, 16), '#ffffff', [0, 0.5, 0])];
  for (let k = 0; k < 6; k++) { const y = 0.08 + k * 0.145; horn.push(part(new THREE.TorusGeometry(0.165 * (1 - y), 0.032, 6, 18).rotateX(Math.PI / 2), '#ffffff', [0, y, 0], [0.2, 0, 0])); }
  m.mesh(mergeParts(horn), hornMat, [0, 1.93, 0.55], [0.42, 0, 0], 1, head);
  // rainbow mane and forelock
  const mane = [];
  for (let k = 0; k < 9; k++) {
    const u = k / 8, c = RAINBOW[k % 6];
    mane.push(part(sphere(16), c, [Math.sin(k * 2.1) * 0.1, 2.0 - u * 1.75, -0.28 - Math.sin(u * 2.6) * 0.22], [0.3, 0, 0], [0.3, 0.27, 0.3]));
  }
  mane.push(part(sphere(16), '#ff6fb8', [0.12, 2.0, 0.5], [0.5, 0, 0.4], [0.24, 0.15, 0.3]), part(sphere(16), '#a066ff', [-0.16, 2.02, 0.42], [0.5, 0, -0.4], [0.24, 0.15, 0.3]));
  m.mesh(mergeParts(mane), M.vc, [0, 0, 0], [0, 0, 0], 1, head);
  m.face({ y: 1.55, z: 0.86, spacing: 0.33, size: 0.25, tilt: 0.2, iris: '#a05bff', lashes: true, mouth: { y: 1.03, z: 1.37, w: 0.24, tilt: -0.1, open: 0.6, teeth: false }, cheeks: { x: 0.5, y: 1.2, z: 0.82, r: 0.12 }, parent: head });
  // swishy rainbow tail
  const tail = new THREE.Group(); tail.position.set(0, 1.45, -2.05); m.body.add(tail);
  m.mesh(mergeParts(RAINBOW.map((c, k) => { const x = (k - 2.5) * 0.1; return part(tube(0.085, 16, [x * 0.4, 0, 0.1], [x * 1.2, 0.32, -0.45], [x * 2.2, 0.0, -0.95], [x * 2.6, -0.5, -1.05 - (k % 2) * 0.15]), c); })), M.vc, [0, 0, 0], [0, 0, 0], 1, tail);
  m.anims.push((dt, t, st) => {
    tail.rotation.y = Math.sin(t * 4.5) * 0.3; tail.rotation.x = st.boost ? -0.5 : Math.sin(t * 2.2) * 0.08;
    head.rotation.x = Math.sin(t * 6) * 0.045 * Math.min(1, st.speed / 12) - (st.honk > 0.2 ? 0.16 : 0);
    hornMat.emissiveIntensity = 0.7 + (st.honk || 0) * 5 + (st.boost ? 3 : 0) + Math.sin(t * 5) * 0.2;
  });
  m.wheel({ r: 0.52, w: 0.42, x: 0.98, z: 1.3, rim: PINK, steer: true });
  m.wheel({ r: 0.52, w: 0.42, x: 0.98, z: -1.45, rim: '#a066ff' });
  m.headLights(0.62, 0.9, 2.13, 0.13, 0.1);
  m.tailLights(0.6, 1.0, -2.24, 0.22, 0.16);
  m.plate('MAGIC', 0.72, -2.2);
  m.flame(0.4, 0.62, -2.1, 1); m.flame(-0.4, 0.62, -2.1, 1);
}

function buildDotty(m) {
  const R = '#f0242f', K = '#262633';
  const dark = paint(K), S = [1.24, 1.3, 1.72];
  m.mesh(sphere(30), dark, [0, 0.82, -0.25], [0, 0, 0], [1.16, 0.5, 1.7]);
  // two wing cases that lift up; the dots sit on the curve
  const dots = [[0.55, 0.5], [1.0, 1.05], [0.95, 2.05], [0.5, 2.6], [1.3, 1.55]];
  const cases = [], flutter = [];
  for (const sx of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(0, 1.55, 1.05); m.body.add(w);
    const g = new THREE.SphereGeometry(1, 26, 20, sx > 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI, 0, Math.PI / 2);
    const shell = m.mesh(g, paint(R, { side: THREE.DoubleSide }), [sx * 0.012, -0.72, -1.3], [0, 0, 0], S, w);
    const spots = dots.map(([th, ph]) => {
      const n = new THREE.Vector3(sx * Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph));
      const p = n.clone().multiply(new THREE.Vector3(...S)), q = n.clone().divide(new THREE.Vector3(...S)).normalize();
      const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q));
      return part(sphere(18), K, p.toArray(), [e.x, e.y, e.z], [0.27, 0.035, 0.27]);
    });
    m.mesh(mergeParts(spots), M.vc, shell.position.toArray(), [0, 0, 0], 1, w);
    cases.push([w, sx]);
    const f = new THREE.Group(); f.position.set(sx * 0.15, 1.75, 0.5); m.body.add(f);
    m.mesh(sphere(18), M.wing, [sx * 0.95, 0, -0.75], [0, sx * 0.55, 0], [1.05, 0.02, 0.45], f);
    f.visible = false; flutter.push([f, sx]);
  }
  // head with bobbly feelers
  m.mesh(sphere(32), dark, [0, 1.18, 1.62], [0, 0, 0], [0.92, 0.82, 0.74]);
  m.mesh(sphere(26), matte('#fff1e0', 0.4), [0, 0.96, 1.86], [0, 0, 0], [0.66, 0.48, 0.55]);
  const feelers = [];
  for (const sx of [-1, 1]) {
    const f = new THREE.Group(); f.position.set(sx * 0.36, 1.85, 1.6); m.body.add(f);
    m.mesh(tube(0.045, 10, [0, 0, 0], [sx * 0.12, 0.35, 0.05], [sx * 0.34, 0.62, 0.2]), dark, [0, 0, 0], [0, 0, 0], 1, f);
    m.mesh(sphere(14), paint(R), [sx * 0.36, 0.66, 0.22], [0, 0, 0], 0.13, f);
    feelers.push([f, sx]);
  }
  m.face({ y: 1.5, z: 2.12, spacing: 0.38, size: 0.31, tilt: 0.3, iris: '#2fbf6a', lashes: true, mouth: { y: 0.98, z: 2.42, w: 0.34, tilt: 0.02, open: 0.6 }, cheeks: { x: 0.5, y: 1.02, z: 2.24, r: 0.12 } });
  let open = 0;
  m.anims.push((dt, t, st) => {
    open = damp(open, st.boost ? 1 : st.honk > 0.2 ? 0.55 : 0, 8, dt);
    for (const [w, sx] of cases) { w.rotation.z = -sx * open * 0.62; w.rotation.x = open * 0.42; w.rotation.y = sx * open * 0.4; }
    for (const [f, sx] of flutter) { f.visible = open > 0.12; f.scale.setScalar(Math.max(0.01, open)); f.rotation.z = sx * (0.35 + Math.sin(t * 60) * 0.4); }
    for (const [f, sx] of feelers) { f.rotation.z = Math.sin(t * 7 + sx) * 0.08 - m.spring * sx; f.rotation.x = -Math.min(0.4, st.speed * 0.008) + Math.sin(t * 5 + sx) * 0.05; }
  });
  m.wheel({ r: 0.5, w: 0.44, x: 1.1, z: 1.02, rim: R, steer: true });
  m.wheel({ r: 0.5, w: 0.44, x: 1.1, z: -1.35, rim: R });
  m.tailLights(0.45, 0.78, -1.88, 0.2, 0.15);
  m.plate('DOTTY', 0.56, -1.84, 0.56);
  m.flame(0.4, 0.62, -1.75, 1); m.flame(-0.4, 0.62, -1.75, 1);
}

function buildHotDiggity(m) {
  const BUN = '#f0a848', SAUSAGE = '#d9502e', GREEN = '#63c93f';
  // toasty bun
  for (const sx of [-1, 1]) {
    m.mesh(capsule(0.62, 2.7), paint(BUN, { roughness: 0.45, clearcoat: 0.4 }), [sx * 0.55, 1.02, -0.15], [0, 0, sx * 0.18], [1, 1.04, 1]);
    m.mesh(capsule(0.5, 2.55), matte('#fff0cf', 0.7), [sx * 0.42, 1.24, -0.15], [0, 0, 0], [0.9, 0.95, 1]);
  }
  m.rbox(1.5, 0.3, 3.2, 0.12, M.dark, [0, 0.55, -0.15]);
  // frilly lettuce along both sides
  const leaf = [];
  for (const sx of [-1, 1]) for (let k = 0; k < 13; k++) leaf.push(part(sphere(12), k % 2 ? GREEN : '#86dd55', [sx * (0.78 + (k % 2) * 0.07), 1.5 + (k % 3) * 0.03, -1.78 + k * 0.27], [0, 0, sx * -0.5], [0.24, 0.07, 0.2]));
  m.mesh(mergeParts(leaf), M.vc);
  // the sausage pokes out at both ends
  m.mesh(capsule(0.6, 3.5, 32), paint(SAUSAGE), [0, 1.62, 0.02]);
  m.mesh(sphere(12), paint('#a83a20'), [0, 1.62, -2.36], [0, 0, 0], [0.16, 0.16, 0.1]);
  // mustard squiggle, with a wobbly blob on the nose
  const pts = [];
  for (let k = 0; k <= 26; k++) { const x = Math.sin(k * 1.05) * 0.3; pts.push([x, 1.62 + Math.sqrt(0.36 - x * x) + 0.02, -1.75 + k * 0.105]); }
  m.mesh(tube(0.085, 150, ...pts), paint('#ffd21f'));
  for (const p of [pts[0], pts[26]]) m.mesh(sphere(12), paint('#ffd21f'), p, [0, 0, 0], 0.1);
  // a little flag on a cocktail stick
  const flag = new THREE.Group(); flag.position.set(0, 2.1, -1.75); m.body.add(flag);
  m.mesh(cyl(0.03, 0.03, 1.35, 8), matte('#e8c48a'), [0, 0.6, 0], [0, 0, 0], 1, flag);
  m.mesh(sphere(12), paint('#3fb8ff'), [0, 1.3, 0], [0, 0, 0], 0.09, flag);
  const tex = TX.decal(192, 128, (g) => { g.fillStyle = '#ff4b6e'; g.fillRect(0, 0, 192, 128); g.fillStyle = '#ffffff'; TX.star(g, 96, 66, 48, 21); g.fill(); });
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.5, 6, 1).rotateY(Math.PI / 2).translate(0, 0, -0.38), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.6 }));
  cloth.position.y = 0.98; flag.add(cloth);
  const cp = cloth.geometry.attributes.position, cz = Array.from({ length: cp.count }, (_, i) => cp.getZ(i));
  m.anims.push((dt, t, st) => {
    for (let i = 0; i < cp.count; i++) cp.setX(i, Math.sin(cz[i] * 7 + t * (6 + st.speed * 0.25)) * 0.09 * -cz[i] * 1.4);
    cp.needsUpdate = true;
    flag.rotation.x = -Math.min(0.3, st.speed * 0.007);
  });
  m.wheel({ r: 0.52, w: 0.44, x: 1.08, z: 1.22, rim: '#ff5a3c', steer: true });
  m.wheel({ r: 0.52, w: 0.44, x: 1.08, z: -1.5, rim: '#ff5a3c' });
  m.face({ y: 2.0, z: 1.83, spacing: 0.31, size: 0.26, tilt: 0.55, iris: '#7a4bff', brows: true, mouth: { y: 1.62, z: 2.38, w: 0.33, tilt: 0.02, open: 0.66 }, cheeks: { x: 0.44, y: 1.66, z: 2.16, r: 0.1 } });
  m.headLights(0.62, 1.0, 1.8, 0.14, 0.1);
  m.tailLights(0.62, 1.0, -2.1, 0.2, 0.18);
  m.plate('YUMMY', 0.6, -1.78, 0.6);
  m.flame(0.42, 0.55, -1.8, 1); m.flame(-0.42, 0.55, -1.8, 1);
}

export const MORE_VEHICLES = [
  { id: 'quackers', name: 'Quackers', short: 'Quackers', emoji: '🦆', color: '#ffd21f', horn: 'quack', say: 'Quackers! Quack quack quack!', build: buildQuackers, speed: 0.97, len: 4.3, bouncy: 1.6 },
  { id: 'twinkle', name: 'Twinkle', short: 'Twinkle', emoji: '🦄', color: '#fff4fb', horn: 'magic', say: 'Twinkle the unicorn! Magic!', build: buildTwinkle, speed: 1.0, len: 4.8, bouncy: 1.1 },
  { id: 'dotty', name: 'Dotty', short: 'Dotty', emoji: '🐞', color: '#f0242f', horn: 'bell', say: 'Dotty the ladybird! Ring ring!', build: buildDotty, speed: 0.98, len: 4.4, bouncy: 1.3 },
  { id: 'hotdog', name: 'Hot Diggity', short: 'Hot Diggity', emoji: '🌭', color: '#d9502e', horn: 'toot', say: 'Hot Diggity! Yummy, yummy, zoom!', build: buildHotDiggity, speed: 0.96, len: 4.9, bouncy: 1.2 },
];
