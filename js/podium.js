// The winners' stage: velvet curtains, turning sunburst, sweeping spotlights and a bouncing crowd.
import * as THREE from 'three';
import { decal, star, outlinedText } from './textures.js';
import { mergeParts, part, roundedBox, sphere, cyl, starGeo } from './geo.js';

const TAU = Math.PI * 2;
const vc = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, ...o });
const lit = (o = {}) => new THREE.MeshBasicMaterial({ toneMapped: false, ...o });
export const STEPS = [[0, 2.8], [-5.2, 2.0], [5.2, 1.45]];

const planks = (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1.6, 2.4); return t; };

function curtain(w, h, folds, depth, top, bottom) {
  const g = new THREE.PlaneGeometry(w, h, folds * 10, 8), p = g.attributes.position, col = [], a = new THREE.Color(top), b = new THREE.Color(bottom), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), v = p.getY(i) / h + 0.5, k = Math.sin((x / w) * folds * TAU + Math.sin(x * 0.7) * 0.8); p.setZ(i, k * depth * (1.15 - v * 0.4));
    c.copy(b).lerp(a, v).multiplyScalar(0.62 + 0.38 * k); if (v < 0.06) c.set('#ffc93c').multiplyScalar(0.8 + 0.2 * k); col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, vc({ roughness: 0.85, side: THREE.DoubleSide })); m.receiveShadow = true; return m;
}

export function buildStage() {
  const G = new THREE.Group(), anims = [];
  // boards, with a round star carpet in front of the steps
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 80).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.32, map: planks(decal(1024, 512, (c) => {
    for (let i = 0; i < 16; i++) { c.fillStyle = ['#a8643a', '#b56f42', '#9d5b34', '#ae6a3e'][i % 4]; c.fillRect(0, i * 32, 1024, 32); c.fillStyle = 'rgba(60,25,10,0.5)'; c.fillRect(0, i * 32, 1024, 2); for (let k = 0; k < 3; k++) c.fillRect((i * 211 + k * 341) % 1024, i * 32, 2, 32); }
  })) })); floor.position.z = 28; floor.receiveShadow = true; G.add(floor);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(10.6, 72).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, map: decal(1024, 1024, (c) => {
    ['#ffd23f', '#ff3d7f', '#ff6fa8', '#ff3d7f', '#8b3fd9'].forEach((h, i) => { c.fillStyle = h; c.beginPath(); c.arc(512, 512, 512 - i * 34, 0, TAU); c.fill(); });
    for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU; c.fillStyle = '#ffe98a'; star(c, 512 + Math.cos(a) * 428, 512 + Math.sin(a) * 428, 22, 10); c.fill(); }
  }) })); rug.position.set(0, 0.02, 1); rug.scale.z = 0.82; rug.receiveShadow = true; G.add(rug);

  // curtains behind, drawn back at the sides
  const back = curtain(64, 26, 26, 0.7, '#6a1fb0', '#a02fc0'); back.position.set(0, 13, -9.5); G.add(back);
  for (const s of [-1, 1]) { const d = curtain(11, 26, 6, 0.9, '#c4123f', '#ff2f62'); d.position.set(s * 17.5, 13, -5.5); d.rotation.y = -s * 0.35; G.add(d); d.castShadow = true; }
  // a scalloped frill along the top
  const frill = [], shades = ['#ff2f62', '#ffc93c']; for (let i = 0; i < 17; i++) { const x = (i - 8) * 3.1; frill.push(part(new THREE.CylinderGeometry(1.9, 1.9, 0.5, 28, 1, false, 0, Math.PI).rotateZ(-Math.PI / 2).rotateY(-Math.PI / 2), shades[i % 2], [x, 14.6, -4.4 + (i % 2) * 0.3], [0, 0, 0], [1, 1.35, 1]), part(sphere(12), '#ffe98a', [x, 11.9, -4.3 + (i % 2) * 0.3], [0, 0, 0], 0.32)); }
  frill.push(part(roundedBox(56, 1, 1, 0.3), '#8b1a4a', [0, 14.9, -4.3])); G.add(new THREE.Mesh(mergeParts(frill), vc({ side: THREE.DoubleSide })));

  // a sunburst turning behind the winner
  const rays = new THREE.Mesh(new THREE.CircleGeometry(11, 64), lit({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.75, map: decal(1024, 1024, (c) => {
    for (let i = 0; i < 24; i += 2) { const a = (i / 24) * TAU, g = c.createRadialGradient(512, 512, 40, 512, 512, 505); g.addColorStop(0, 'rgba(255,220,120,1)'); g.addColorStop(0.5, 'rgba(255,150,70,0.55)'); g.addColorStop(1, 'rgba(255,90,120,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(512, 512); c.arc(512, 512, 505, a, a + TAU / 24); c.fill(); }
  }) })); rays.position.set(0, 5.6, -8.3); G.add(rays);

  // an arch of light bulbs with a big gold star on top
  const n = 41, bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.27, 12, 10), lit(), n), o = new THREE.Object3D(), c3 = new THREE.Color(), arch = [];
  for (let i = 0; i < n; i++) { const a = Math.PI * (i / (n - 1)); o.position.set(Math.cos(a) * 9.4, 2.2 + Math.sin(a) * 9.2, -6.6); o.updateMatrix(); bulbs.setMatrixAt(i, o.matrix); bulbs.setColorAt(i, c3.set('#ffffff')); }
  const path = new THREE.CatmullRomCurve3(Array.from({ length: 33 }, (_, i) => { const a = Math.PI * (i / 32); return new THREE.Vector3(Math.cos(a) * 9.4, 2.2 + Math.sin(a) * 9.2, -6.95); }));
  arch.push(part(new THREE.TubeGeometry(path, 80, 0.5, 10), '#ffc42e')); for (const s of [-1, 1]) arch.push(part(cyl(0.5, 0.62, 2.4, 16), '#ffc42e', [s * 9.4, 1.1, -6.95]), part(new THREE.CylinderGeometry(1.0, 1.2, 0.5, 20), '#e8323f', [s * 9.4, 0.25, -6.95]));
  const am = new THREE.Mesh(mergeParts(arch), vc({ roughness: 0.22, metalness: 0.45 })); am.castShadow = true; G.add(am, bulbs);
  const top = new THREE.Mesh(starGeo(), new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffae00', emissiveIntensity: 0.8, metalness: 0.4, roughness: 0.2 })); top.position.set(0, 12, -6.4); top.scale.setScalar(1.7); G.add(top);

  // spotlights
  const beamTex = decal(64, 256, (c) => { const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.55, 'rgba(255,255,255,0.28)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 256); });
  const cone = new THREE.CylinderGeometry(0.32, 2.7, 1, 32, 1, true).translate(0, -0.5, 0), spots = [[-11, '#ff7ad9'], [-4, '#6fd0ff'], [4, '#ffe066'], [11, '#8dff9a']].map(([x, col], i) => {
    const m = new THREE.Mesh(cone, lit({ map: beamTex, color: col, transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); m.position.set(x, 15, -1.5); m.renderOrder = 4;
    const pool = new THREE.Mesh(new THREE.CircleGeometry(2.7, 36).rotateX(-Math.PI / 2), lit({ color: col, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 })); pool.renderOrder = 3; G.add(m, pool); return { m, pool, x, i };
  });
  const at = new THREE.Vector3(), up = new THREE.Vector3(0, -1, 0), dir = new THREE.Vector3();

  // the steps
  const P = new THREE.Group(), ps = [], metal = ['#ffcf3a', '#dfe7f1', '#f2935a'], trim = ['#ff9d1c', '#9fb0c8', '#b85a26'];
  STEPS.forEach(([x, h], i) => {
    ps.push(part(roundedBox(4.9, h, 4.9, 0.22), metal[i], [x, h / 2, 0]), part(roundedBox(5.15, 0.32, 5.15, 0.14), trim[i], [x, h - 0.14, 0]), part(roundedBox(5.15, 0.26, 5.15, 0.12), trim[i], [x, 0.13, 0]));
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ transparent: true, map: decal(256, 256, (c) => { c.fillStyle = '#ffffff'; star(c, 128, 134, 122, 74, 12); c.fill(); outlinedText(c, String(i + 1), 128, 138, 150, ['#ff3d7f', '#3f7bff', '#ff7a1c'][i], '#23204a', 14); }) })); lab.position.set(x, h / 2, 2.5); lab.scale.setScalar(Math.min(1, h * 0.78)); P.add(lab);
  });
  const steps = new THREE.Mesh(mergeParts(ps), vc({ roughness: 0.25, metalness: 0.3 })); steps.castShadow = steps.receiveShadow = true; P.add(steps); G.add(P);

  // friends either side, jumping for joy
  const fans = [], cols = ['#ff5b6e', '#ffd23f', '#4fd65a', '#3fb8ff', '#a066ff', '#ff9a3c', '#ff7ad9', '#5fe0d0'];
  for (const s of [-1, 1]) for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) fans.push({ x: s * (10.6 + k * 2.0 + r * 0.7), y: 0.8 + r * 1.35, z: -1.2 - r * 1.9 + k * 0.25, ph: Math.random() * 6, sp: 5 + Math.random() * 3 });
  const fan = (geo, m) => { const im = new THREE.InstancedMesh(geo, m, fans.length); im.frustumCulled = false; G.add(im); return im; };
  const body = fan(sphere(20), new THREE.MeshStandardMaterial({ roughness: 0.45 })); fans.forEach((_, i) => body.setColorAt(i, c3.set(cols[(i * 5) % cols.length])));
  const face = fan(mergeParts([-1, 1].flatMap((e) => [part(sphere(12), '#ffffff', [e * 0.32, 0.25, 0.8], [0, 0, 0], [0.24, 0.28, 0.16]), part(sphere(10), '#15151d', [e * 0.3, 0.27, 0.94], [0, 0, 0], [0.11, 0.14, 0.06])]).concat([part(sphere(12), '#7a1230', [0, -0.2, 0.9], [0, 0, 0], [0.22, 0.18, 0.1])])), vc());
  const risers = []; for (const s of [-1, 1]) for (let r = 0; r < 3; r++) risers.push(part(roundedBox(11, 0.5 + r * 1.35, 1.9, 0.12), ['#5b3fb0', '#7a55d6', '#5b3fb0'][r], [s * (14.6 + r * 0.7), (0.5 + r * 1.35) / 2 - 0.3, -1 - r * 1.9])); const rm = new THREE.Mesh(mergeParts(risers), vc()); rm.receiveShadow = true; G.add(rm);

  G.userData.anim = (t) => {
    rays.rotation.z = t * 0.22; rays.scale.setScalar(1 + Math.sin(t * 2.2) * 0.04); top.rotation.y = Math.sin(t * 1.6) * 0.6; top.scale.setScalar(1.7 + Math.sin(t * 4) * 0.1);
    for (let i = 0; i < n; i++) bulbs.setColorAt(i, c3.setHSL((i / n + t * 0.15) % 1, 0.9, 0.6).multiplyScalar((i + Math.floor(t * 9)) % 3 ? 0.9 : 3)); bulbs.instanceColor.needsUpdate = true;
    for (const { m, pool, x, i } of spots) { at.set(Math.sin(t * (0.7 + i * 0.13) + i * 1.7) * 8, 0, 1.5 + Math.cos(t * 0.9 + i) * 2.4); pool.position.set(at.x, 0.05, at.z); dir.copy(at).sub(m.position); const len = dir.length(); m.quaternion.setFromUnitVectors(up, dir.normalize()); m.scale.set(1, len, 1); }
    fans.forEach((f, i) => { const j = Math.abs(Math.sin(t * f.sp * 0.5 + f.ph)), q = 1 + (j - 0.5) * 0.16; o.position.set(f.x, f.y + j * 0.75, f.z); o.rotation.set(0, -Math.sign(f.x) * 0.45, Math.sin(t * 3 + f.ph) * 0.12); o.scale.set(0.82 / q, 0.86 * q, 0.82 / q); o.updateMatrix(); body.setMatrixAt(i, o.matrix); face.setMatrixAt(i, o.matrix); });
    body.instanceMatrix.needsUpdate = face.instanceMatrix.needsUpdate = true; o.rotation.set(0, 0, 0); o.scale.setScalar(1);
  };
  return G;
}
