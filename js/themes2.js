// Four more worlds: Sunny Beach, Dino Jungle, Toy Town and Under the Sea.
import * as THREE from 'three';
import { flowers, boulders, butterflies, addTrees, forestRing, tint, windowMat, prism, lakeLife } from './themes.js';
import { smoothstep, lerp, noise2, clamp } from './util.js';
import { loopPoints } from './courses.js';

const V3 = THREE.Vector3, PI = Math.PI;
const C = (h) => new THREE.Color(h);
export const glow = (h, k = 3) => new THREE.MeshBasicMaterial({ color: C(h).multiplyScalar(k), toneMapped: false });
export const sph = new THREE.SphereGeometry(1, 18, 13), lowSph = new THREE.SphereGeometry(1, 10, 8), tiny = new THREE.SphereGeometry(1, 6, 4), big = new THREE.SphereGeometry(1, 44, 30), box1 = new THREE.BoxGeometry(1, 1, 1);
// big bodies get a finer ball so that overlapping shapes meet in a clean line
export const smoothPart = (part) => (g, c, p, r, s) => part(g === sph && s && Math.max(...[].concat(s)) > 1.6 ? big : g, c, p, r, s);
export const cylG = (a, b, h, n = 14) => new THREE.CylinderGeometry(a, b, h, n);
export const cone = (r, h, n = 14) => new THREE.ConeGeometry(r, h, n);
const RAIN = ['#ff4b5c', '#ff9a3c', '#ffe14d', '#59d65a', '#3fb8ff', '#6b6bff', '#c86bff'];
for (const g of [sph, lowSph, tiny, big, box1]) g.userData.shared = true;

// friendly eyes looking along +z
export const eyes = (part, x, y, z, s, gap, tilt = 0) => [-1, 1].flatMap((k) => [part(sph, '#ffffff', [x + k * gap, y, z], [0, 0, 0], [s, s * 1.15, s * 0.6]), part(lowSph, '#16161f', [x + k * gap * 0.93, y + tilt, z + s * 0.45], [0, 0, 0], [s * 0.52, s * 0.6, s * 0.3]), part(lowSph, '#ffffff', [x + k * gap * 0.93 + s * 0.16, y + tilt + s * 0.24, z + s * 0.72], [0, 0, 0], s * 0.15)]);
// a tapering tube with round ends: tails, necks and tentacles
export const chain = (part, c, pts, r0, r1, n = 12, c2 = null) => {
  const cv = new THREE.CatmullRomCurve3(pts.map((p) => new V3(...p))), seg = n * 2, rad = r0 > 0.3 ? 14 : 6, g = new THREE.TubeGeometry(cv, seg, 1, rad), p = g.attributes.position, q = new V3();
  for (let i = 0; i <= seg; i++) { cv.getPointAt(i / seg, q); const r = lerp(r0, r1, i / seg); for (let j = 0; j <= rad; j++) { const k = i * (rad + 1) + j; p.setXYZ(k, q.x + (p.getX(k) - q.x) * r, q.y + (p.getY(k) - q.y) * r, q.z + (p.getZ(k) - q.z) * r); } }
  const out = [part(g, c)]; for (const [t, r] of [[0, r0], [1, r1]]) { cv.getPointAt(t, q); out.push(part(r0 > 0.3 ? sph : tiny, c, [q.x, q.y, q.z], [0, 0, 0], r)); }
  if (c2) for (let i = 1; i < n; i++) { cv.getPointAt(i / n, q); const r = lerp(r0, r1, i / n); for (const e of [-1, 1]) out.push(part(lowSph, c2, [q.x + e * r * 0.62, q.y + r * 0.5, q.z], [0, 0, 0], r * 0.42)); }
  return out;
};
export const place = (W, obj, sp, { y = 0, s = 1, face = true } = {}) => { obj.position.set(sp[0], W.heightAt(sp[0], sp[1]) + y, sp[1]); obj.scale.setScalar(s); if (face) W.faceTrack(obj, sp[0], sp[1]); obj.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); obj.userData.look = s; W.add(obj); return obj; };
// objects moved every frame from one instanced mesh
export function movers(W, geo, mat, list, step, shadow = true) {
  const m = W.add(new THREE.InstancedMesh(geo, mat, list.length)), o = new THREE.Object3D();
  m.castShadow = shadow; m.frustumCulled = false;
  list.forEach((l, k) => { if (l.c) m.setColorAt(k, l.c); });
  W.updaters.push((dt, t) => { list.forEach((l, k) => { o.rotation.set(0, 0, 0); o.scale.setScalar(l.s || 1); step(o, l, t, dt, k); o.updateMatrix(); m.setMatrixAt(k, o.matrix); }); m.instanceMatrix.needsUpdate = true; });
  return m;
}
export const stripes = (geo, cols, n) => { const p = geo.attributes.position, a = new Float32Array(p.count * 3), K = cols.map(C); for (let i = 0; i < p.count; i++) { const c = K[Math.floor(((Math.atan2(p.getZ(i), p.getX(i)) + PI) / (2 * PI)) * n * 0.9999) % K.length]; a.set([c.r, c.g, c.b], i * 3); } geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo; };

// ================================================================== SUNNY BEACH
function decorateBeach(W) {
  const part = smoothPart(W.part);
  const { R, mergeParts, roundedBox, instanced, vcMat, heightAt, scatter, landmark, add, updaters, cx, cz, avgR, WATER_Y, inside, trackDist } = W;
  const dry = (min, max, rad, n, f) => scatter(n, min, max, rad, (x, z, y) => (y < 0.4 ? null : f(x, z, y)));
  W.plant('palm', dry(13, 48, 2.4, 210, (x, z, y) => ({ x, y: y - 0.25, z, ry: R.range(0, 6.28), s: R.range(0.85, 1.45), c: tint(R) })));
  W.plant('bush', dry(13, 50, 1.5, 130, (x, z, y) => ({ x, y: y - 0.1, z, ry: R.range(0, 6), s: R.range(0.8, 1.7), c: tint(R) })));
  W.plant('fern', dry(12.5, 40, 1, 90, (x, z, y) => ({ x, y: y - 0.1, z, ry: R.range(0, 6), s: R.range(0.7, 1.2) })));
  flowers(W, ['#ff5d8f', '#ff8a3c', '#ffe14d', '#ffffff'], 40); boulders(W, 60, '#b8a88c', '#c9b98f'); butterflies(W, 22);

  // parasols, towels and rubber rings
  const para = [['#ff4b5c', '#ffffff'], ['#3fb8ff', '#ffffff'], ['#ffd23f', '#ff7ad9'], ['#59d65a', '#ffffff']].map((c) => {
    const top = stripes(new THREE.SphereGeometry(2.3, 24, 7, 0, 2 * PI, 0, 1.05).scale(1, 0.8, 1), c, 12), g = mergeParts([{ geo: top, color: C('#fff'), matrix: new THREE.Matrix4().makeTranslation(0, 2.3, 0) }, part(cylG(0.07, 0.07, 4.4, 8), '#fff6e0', [0, 2, 0]), part(sph, c[0], [0, 4.25, 0], [0, 0, 0], 0.17)]);
    g.attributes.color.array.set(top.attributes.color.array, 0); return g;
  });
  const beach = dry(12.5, 34, 3, 90, (x, z, y) => ({ x, y, z, ry: R.range(0, 6.28), rz: R.range(0.04, 0.2), s: R.range(0.95, 1.2) }));
  para.forEach((g, k) => { const l = beach.filter((_, i) => i % 4 === k); if (l.length) instanced(g, vcMat({ roughness: 0.6, side: THREE.DoubleSide }), l, { chunk: 220 }); });
  const towelC = RAIN.map(C);
  instanced(mergeParts([part(roundedBox(1.5, 0.08, 3, 0.04), '#ffffff', [0, 0.1, 0]), ...[-1, -0.4, 0.4, 1].map((z) => part(roundedBox(1.52, 0.09, 0.22, 0.03), '#ffe9a8', [0, 0.105, z]))]), vcMat(), beach.map((b) => { const x = b.x + Math.cos(b.ry) * 2, z = b.z + Math.sin(b.ry) * 2; return { x, y: heightAt(x, z), z, ry: b.ry, s: 1, c: R.pick(towelC) }; }), { chunk: 220 });
  const ring = stripes(new THREE.TorusGeometry(0.8, 0.32, 12, 28).rotateX(PI / 2), ['#ffffff', '#ff5a7a'], 8);
  instanced(ring, vcMat({ roughness: 0.25 }), dry(12, 30, 1.5, 40, (x, z, y) => ({ x, y: y + 0.3, z, ry: R.range(0, 6), rx: R.range(-0.2, 0.2), s: R.range(0.9, 1.5), c: C(R.pick(['#ffffff', '#c8f0ff', '#fff2a8'])) })), { chunk: 220 });

  // sandcastles
  const cst = [part(roundedBox(4, 1.1, 4, 0.2), '#efcf8a', [0, 0.5, 0]), part(cylG(1, 1.15, 2.6), '#f5d999', [0, 2.2, 0]), part(cone(1.2, 1.3), '#ff7a6b', [0, 4.1, 0]), part(roundedBox(0.9, 1, 0.3, 0.15), '#8b6a3a', [0, 0.6, 2])];
  for (const [x, z] of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]]) { cst.push(part(cylG(0.62, 0.72, 2.2), '#f5d999', [x, 1.2, z])); for (let k = 0; k < 6; k++) cst.push(part(roundedBox(0.26, 0.3, 0.22, 0.05), '#f5d999', [x + Math.cos(k * 1.047) * 0.52, 2.4, z + Math.sin(k * 1.047) * 0.52], [0, -k * 1.047, 0])); cst.push(part(cylG(0.03, 0.03, 1.2, 5), '#ffffff', [x, 2.9, z]), part(roundedBox(0.6, 0.36, 0.04, 0.02), '#ff4b5c', [x + 0.3, 3.3, z])); }
  instanced(mergeParts(cst), vcMat({ roughness: 1 }), dry(16, 30, 4, 12, (x, z, y) => ({ x, y: y - 0.1, z, ry: R.range(0, 6), s: R.range(0.8, 1.5) })));

  // striped beach huts in a row by the road
  const huts = [], pr = prism(), hutG = [['#ff6b6b', '#ffffff'], ['#4fc3ff', '#ffffff'], ['#ffd23f', '#fff6d8'], ['#7bd35a', '#ffffff'], ['#c08bff', '#ffffff']].map(([a, b]) => mergeParts([
    ...Array.from({ length: 9 }, (_, k) => part(roundedBox(0.47, 3.2, 3.6, 0.03), k % 2 ? b : a, [-1.84 + k * 0.46, 1.9, 0])), part(pr, a, [0, 3.45, 0], [0, PI / 2, 0], [4.5, 1.6, 2.5]), part(roundedBox(4.3, 0.35, 4.2, 0.08), '#c79a62', [0, 0.25, 0.2]), part(roundedBox(1.5, 2.4, 0.2, 0.08), b, [0, 1.5, 1.85]), part(sph, '#ffd23f', [0.5, 1.5, 2], [0, 0, 0], 0.1), part(new THREE.TorusGeometry(0.42, 0.14, 8, 18), '#ff5a5f', [0, 3.6, 2.3])]));
  for (const base of [0.24, 0.62, 0.8]) for (let k = 0; k < 6; k++) { const p = W.track.pointAt(W.track.length * base + k * 6.2, 17.5, {}); if (!W.free(p.x, p.z, 14, 3) || heightAt(p.x, p.z) < 0.3) continue; huts.push({ x: p.x, y: heightAt(p.x, p.z) - 0.2, z: p.z, ry: p.ang - PI / 2, k }); W.zones.push({ x: p.x, z: p.z, r: 4 }); }
  hutG.forEach((g, k) => { const l = huts.filter((h) => h.k % 5 === k); if (l.length) instanced(g, vcMat({ roughness: 0.6 }), l); });

  // a lighthouse with a turning beam
  let ls = null; for (let k = 0; k < 400 && !ls; k++) { const s = W.randSpot(19, 30, 4); if (s && !inside(s[0], s[1]) && heightAt(s[0], s[1]) > -0.2) ls = s; }
  if (ls) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(mergeParts([...Array.from({ length: 6 }, (_, k) => part(cylG(2.5 - (k + 1) * 0.2, 2.5 - k * 0.2, 2.6, 24), k % 2 ? '#ffffff' : '#ff4b5c', [0, 1.3 + k * 2.6, 0])), part(cylG(2.1, 2.1, 0.4, 24), '#33405f', [0, 15.8, 0]), part(cone(1.6, 1.7, 24), '#ff4b5c', [0, 19, 0]), part(roundedBox(1.3, 2.4, 0.4, 0.15), '#33405f', [0, 1.2, 2.45]), part(cylG(4.6, 5.4, 1.4, 20), '#b8a88c', [0, -0.2, 0])]), vcMat({ roughness: 0.5 })));
    const lamp = new THREE.Mesh(cylG(1.05, 1.05, 2, 20), W.night ? glow('#ffe9a8', 5) : new THREE.MeshStandardMaterial({ color: '#dff4ff', roughness: 0.1 })); lamp.position.y = 17.1; g.add(lamp);
    place(W, g, ls);
    if (W.night || W.atm.time === 'sunset') { const bm = new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, uniforms: { k: { value: W.night ? 0.62 : 0.2 } }, vertexShader: 'varying vec2 u; varying vec3 n, e; void main(){ u = uv; n = normalMatrix * normal; vec4 m = modelViewMatrix * vec4(position, 1.0); e = -m.xyz; gl_Position = projectionMatrix * m; }', fragmentShader: 'varying vec2 u; varying vec3 n, e; uniform float k; void main(){ float f = abs(dot(normalize(n), normalize(e))); gl_FragColor = vec4(vec3(1.0, 0.86, 0.6) * k * f * f * u.y * u.y, 1.0); }' }), cg = new THREE.ConeGeometry(9, 90, 24, 1, true).translate(0, -45, 0).rotateX(-PI / 2), b = new THREE.Group(); b.add(new THREE.Mesh(cg, bm), new THREE.Mesh(cg.clone().rotateY(PI), bm)); b.position.y = 17.1; g.add(b); updaters.push((dt) => { b.rotation.y += dt * 0.7; }); }
  }

  // sailing boats and leaping dolphins out at sea
  const seaSpot = (rad) => { for (let k = 0; k < 80; k++) { const a = R.range(0, 6.28), r = avgR + rad + R.range(0, 60), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (!inside(x, z) && heightAt(x, z) < -4 && trackDist(x, z) > 40) return [x, z, a]; } return null; };
  for (let k = 0; k < 11; k++) {
    const s = seaSpot(60 + k * 12); if (!s) continue;
    const tri = (w, h, c, x) => { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(w * 0.7, h * 0.35, 0, h); sh.lineTo(0, 0); return part(new THREE.ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: false }), c, [x, 1.9, 0]); };
    const col = RAIN[k % 7], b = add(new THREE.Mesh(mergeParts([part(sph, '#ffffff', [0, 0.35, 0], [0, 0, 0], [3.6, 1.3, 1.3]), part(roundedBox(5.6, 0.35, 2, 0.15), col, [0, 1.2, 0]), part(cylG(0.09, 0.12, 8.4, 8), '#8b5a2b', [0, 5.2, 0]), tri(5, 7, col, 0.15), tri(-4, 5.6, '#ffffff', -0.15)]), vcMat({ roughness: 0.5, side: THREE.DoubleSide })));
    b.castShadow = true; const r0 = Math.hypot(s[0] - cx, s[1] - cz), w = R.range(0.01, 0.022) * (k % 2 ? 1 : -1); let a = s[2];
    updaters.push((dt, t) => { a += w * dt; b.position.set(cx + Math.cos(a) * r0, WATER_Y + Math.sin(t * 1.4 + k) * 0.2, cz + Math.sin(a) * r0); b.rotation.set(Math.sin(t * 1.1 + k) * 0.05, -a - PI / 2 * Math.sign(w), Math.sin(t * 0.9 + k) * 0.06); });
  }
  const dol = mergeParts([part(sph, '#5f8fc4', [0, 0, 0], [0, 0, 0], [0.62, 0.66, 1.9]), part(sph, '#eaf4ff', [0, -0.2, 0.2], [0, 0, 0], [0.5, 0.52, 1.5]), part(sph, '#5f8fc4', [0, -0.05, 1.9], [0, 0, 0], [0.2, 0.16, 0.5]), part(cone(0.4, 1, 8), '#5f8fc4', [0, 0.85, -0.2], [-0.6, 0, 0], [0.35, 1, 1]), part(sph, '#5f8fc4', [0, 0.05, -2.1], [0, 0, 0], [1, 0.12, 0.45]), ...eyes(part, 0, 0.12, 1.4, 0.13, 0.42)]);
  const pods = [0, 1, 2, 3].map(() => seaSpot(48)).filter(Boolean).flatMap((s) => [0, 1, 2].map((j) => ({ x: s[0] + j * 3, z: s[1] + j * 2.4, a: s[2] + PI / 2, ph: j * 0.35 + s[2], s: 1.5 - j * 0.15 })));
  if (pods.length) movers(W, dol, vcMat({ roughness: 0.25 }), pods, (o, l, t) => { const k = ((t * 0.42 + l.ph) % 1.6) / 1.6, u = k * 2 - 1; o.position.set(l.x + Math.cos(l.a) * u * 13, WATER_Y - 1.6 + (1 - u * u) * 6.2, l.z + Math.sin(l.a) * u * 13); o.rotation.set(0, -l.a + PI / 2, 0); o.rotateX(u * 1.05); });

  // crabs that scuttle sideways and wave their claws
  const crab = mergeParts([part(sph, '#ff5a3c', [0, 0.5, 0], [0, 0, 0], [0.85, 0.5, 0.62]), ...eyes(part, 0, 1.15, 0.3, 0.2, 0.28), ...[-1, 1].flatMap((k) => [part(cylG(0.06, 0.06, 0.5, 6), '#ff5a3c', [k * 0.28, 0.9, 0.25]), part(sph, '#ff7a55', [k * 1.15, 0.95, 0.5], [0, 0, 0], [0.34, 0.42, 0.24]), part(cylG(0.09, 0.09, 0.7, 6), '#ff5a3c', [k * 0.85, 0.7, 0.4], [0, 0, -k * 0.7]), ...[0, 1, 2].map((j) => part(cylG(0.06, 0.04, 0.75, 5), '#e8482c', [k * 0.95, 0.25, -0.3 + j * 0.3], [0, 0, k * 0.8]))])]);
  const cl = dry(11.5, 26, 1, 34, (x, z, y) => ({ x, y, z, a: R.range(0, 6.28), ph: R.range(0, 6), s: R.range(0.8, 1.4) }));
  if (cl.length) movers(W, crab, vcMat({ roughness: 0.35 }), cl, (o, l, t) => { const u = Math.sin(t * 0.8 + l.ph) * 1.8; o.position.set(l.x + Math.cos(l.a) * u, l.y + Math.abs(Math.sin(t * 9 + l.ph)) * 0.08, l.z - Math.sin(l.a) * u); o.rotation.set(0, l.a, Math.sin(t * 9 + l.ph) * 0.06); });
  // shells and starfish
  const st = new THREE.Shape(); for (let i = 0; i < 40; i++) { const a = (i / 40) * 2 * PI, r = 0.55 + 0.42 * Math.pow(0.5 + 0.5 * Math.cos(a * 5), 1.4); st[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  instanced(new THREE.ExtrudeGeometry(st, { depth: 0.08, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.09, bevelSegments: 2 }).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.8 }), dry(11, 32, 0.6, 90, (x, z, y) => ({ x, y: y + 0.06, z, ry: R.range(0, 6), s: R.range(0.5, 0.9), c: C(R.pick(['#ff8a5c', '#ff6f9a', '#ffc04d'])) })), { chunk: 200 });
  // surfboards stuck in the sand
  const surf = (a, b) => mergeParts([part(sph, a, [0, 1.9, 0], [0, 0, 0], [0.62, 2.3, 0.13]), part(sph, b, [0, 1.9, 0.03], [0, 0, 0], [0.22, 2.15, 0.13])]);
  [['#ff7ad9', '#ffffff'], ['#3fd0c8', '#ffe14d'], ['#ffa53b', '#ffffff']].forEach((c) => instanced(surf(...c), vcMat({ roughness: 0.25 }), dry(12.5, 28, 1.5, 12, (x, z, y) => ({ x, y: y - 0.3, z, ry: R.range(0, 6), rx: R.range(-0.15, 0.15), rz: R.range(-0.15, 0.15), s: R.range(1, 1.25) }))));
}

// ================================================================== DINO JUNGLE
function decorateDino(W) {
  const part = smoothPart(W.part);
  const { R, mergeParts, roundedBox, instanced, vcMat, heightAt, scatter, landmark, add, updaters, cx, cz, avgR, track } = W;
  const lists = { jungle: [], palm: [], lime: [] };
  addTrees(W, lists, [['jungle', 170, 16, 80, 0.9, 1.5], ['palm', 110, 14, 60, 0.9, 1.4], ['lime', 50, 20, 60, 1, 1.6]]);
  forestRing(W, lists, ['jungle', 'palm'], 240);
  for (const k of Object.keys(lists)) W.plant(k, lists[k]);
  W.plant('fern', scatter(260, 12.3, 36, 1, (x, z, y) => ({ x, y: y - 0.1, z, ry: R.range(0, 6), s: R.range(0.8, 1.9), c: tint(R) })));
  W.plant('bush', scatter(120, 13, 34, 1, (x, z, y) => ({ x, y: y - 0.1, z, ry: R.range(0, 6), s: R.range(0.9, 1.8), c: tint(R) })));
  flowers(W, ['#ff5d3c', '#ffb32e', '#ff6fd0', '#ffe14d'], 60); boulders(W, 110, '#7d7468', '#5f8a3f', 0.8, 3); butterflies(W, 40, ['#ffb32e', '#3fd0ff', '#ff6f4d', '#c8ff5a'], '#b8ff5a');

  // the volcano: glowing lava rivers, a bubbling crater and big soft smoke puffs
  {
    const a0 = Math.atan2(-1, 0.25), vr = avgR + 215, vx = cx + Math.cos(a0) * vr, vz = cz + Math.sin(a0) * vr, H = 132, VY = -12;
    const g = new THREE.CylinderGeometry(20, 150, H, 72, 26, true), p = g.attributes.position, col = new Float32Array(p.count * 3), rock = C('#5b4a44'), dark = C('#3a2f30'), green = C('#4c8a3a'), t = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i) + H / 2, z = p.getZ(i), u = y / H, an = Math.atan2(z, x), r = Math.hypot(x, z), rr = (20 + 130 * Math.pow(1 - u, 1.9)) * (1 + noise2(Math.cos(an) * 3 + 9, Math.sin(an) * 3 + u * 2) * 0.24 * (1 - u * 0.5)); p.setXYZ(i, (x / r) * rr, y + noise2(an * 5, u * 6) * 3, (z / r) * rr); t.copy(green).lerp(rock, smoothstep(0.12, 0.4, u + noise2(an * 6, u * 5) * 0.15)).lerp(dark, smoothstep(0.7, 1, u)); col.set([t.r, t.g, t.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    const vol = add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }))); vol.position.set(vx, VY, vz);
    const lava = glow('#ff5a14', 3.2), top = add(new THREE.Mesh(new THREE.CircleGeometry(19, 30).rotateX(-PI / 2), glow('#ff7a1c', 4))); top.position.set(vx, H + VY - 5, vz);
    const toMid = Math.atan2(cz - vz, cx - vx), pos = [], idx = [];
    for (const [da, w0, end] of [[0, 4, 0.12], [0.5, 2.6, 0.35], [-0.55, 3, 0.28], [1.1, 2.2, 0.5], [-1.2, 2.4, 0.45]]) { const b = pos.length / 3, S = 34; for (let k = 0; k <= S; k++) { const u = 1 - (k / S) * (1 - end), an = toMid + da + noise2(da * 9, k * 0.22) * 0.22, rr = (20 + 130 * Math.pow(1 - u, 1.9)) * (1 + noise2(Math.cos(an) * 3 + 9, Math.sin(an) * 3 + u * 2) * 0.24 * (1 - u * 0.5)) + 1.6, w = (w0 + noise2(k * 0.4, da) * 1.6) * (0.5 + (1 - u) * 1.3) * (k > S - 4 ? (S - k + 0.5) / 4 : 1); for (const e of [-1, 1]) pos.push(vx + Math.cos(an) * rr - Math.sin(an) * w * e, u * H + VY + 0.8 + noise2(an * 5, u * 6) * 3, vz + Math.sin(an) * rr + Math.cos(an) * w * e); if (k < S) idx.push(b + k * 2, b + k * 2 + 1, b + k * 2 + 2, b + k * 2 + 1, b + k * 2 + 3, b + k * 2 + 2); } }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); lg.setIndex(idx); lava.side = THREE.DoubleSide; add(new THREE.Mesh(lg, lava));
    updaters.push((dt, t2) => { const k = 0.82 + 0.18 * Math.sin(t2 * 1.7) + 0.08 * Math.sin(t2 * 5.3); lava.color.set('#ff5a14').multiplyScalar(3.2 * k); });
    const puffs = Array.from({ length: 12 }, (_, k) => ({ ph: k / 12, a: R.range(0, 6), c: C(k % 2 ? '#fff1e6' : '#e8d8d8') }));
    movers(W, new THREE.IcosahedronGeometry(1, 3), new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, opacity: 0.86, emissive: W.night ? '#5a2410' : '#3a2620', emissiveIntensity: 0.5 }), puffs, (o, l, t2) => { const k = (t2 * 0.035 + l.ph) % 1; o.position.set(vx + k * 62 + Math.cos(l.a) * 9 * k, H + VY - 2 + k * 74, vz + Math.sin(l.a) * 12 * k); o.scale.setScalar((9 + k * 20) * smoothstep(0, 0.08, k) * smoothstep(1, 0.72, k)); }, false);
    const rocksL = Array.from({ length: 16 }, (_, k) => ({ ph: k / 16 * 2.6, a: k * 2.4, s: R.range(1, 2.2) }));
    movers(W, new THREE.IcosahedronGeometry(1, 0), glow('#ff8a2c', 4), rocksL, (o, l, t2) => { const k = (t2 * 0.55 + l.ph) % 2.6; o.position.set(vx + Math.cos(l.a) * k * 15, H + VY + 34 * k - 21 * k * k, vz + Math.sin(l.a) * k * 15); if (k > 2) o.scale.setScalar(0.001); }, false);
  }

  // big gentle long-necks
  const neckDino = (c, c2) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(mergeParts([part(sph, c, [0, 5.2, 0], [0, 0, 0], [2.6, 2.7, 4.2]), part(sph, c2, [0, 4.4, 0.4], [0, 0, 0], [2.3, 2.3, 3.7]), ...[[-1.5, 2.3], [1.5, 2.3], [-1.5, -2.2], [1.5, -2.2]].flatMap(([x, z]) => [part(cylG(0.85, 0.95, 4.2, 14), c, [x, 2.1, z]), ...[-0.4, 0, 0.4].map((d) => part(lowSph, '#fff4dc', [x + d, 0.28, z + 0.85], [0, 0, 0], 0.24))]), ...chain(part, c, [[0, 5.4, -3.4], [0, 4.6, -7], [0, 3.2, -10.5], [0.6, 3.4, -13.5]], 1.7, 0.25, 16), ...[-1.4, -0.3, 0.8, 1.9].flatMap((z, k) => [-1, 1].map((s) => part(lowSph, c2, [s * (2 - Math.abs(z) * 0.18), 6.4 - (k % 2) * 0.6, z], [0, 0, 0], [0.5, 0.5, 0.55])))]), vcMat({ roughness: 0.6 })));
    const neck = new THREE.Group(); neck.position.set(0, 6, 3);
    neck.add(new THREE.Mesh(mergeParts([...chain(part, c, [[0, 0, 0], [0, 2.6, 2], [0, 6, 3], [0, 9, 3.6]], 1.45, 0.78, 15), part(sph, c, [0, 9.8, 4.4], [0, 0, 0], [1.25, 1.1, 1.7]), part(sph, c2, [0, 9.35, 5], [0, 0, 0], [1.05, 0.75, 1.35]), ...eyes(part, 0, 10.5, 5, 0.42, 0.68), part(new THREE.TorusGeometry(0.62, 0.07, 6, 16, PI), '#4a2a2a', [0, 9.5, 6.22], [0, 0, PI]), part(lowSph, '#33222a', [-0.3, 9.9, 6.12], [0, 0, 0], 0.09), part(lowSph, '#33222a', [0.3, 9.9, 6.12], [0, 0, 0], 0.09)]), vcMat({ roughness: 0.6 })));
    g.add(neck); const ph = R.range(0, 6);
    updaters.push((dt, t) => { neck.rotation.set(0.12 + Math.sin(t * 0.7 + ph) * 0.16, Math.sin(t * 0.45 + ph) * 0.42, 0); g.children[0].scale.y = 1 + Math.sin(t * 1.4 + ph) * 0.012; });
    return g;
  };
  [['#5fb7e0', '#d8f2ff'], ['#7ccf5a', '#eaffc8'], ['#b98cf0', '#f0e2ff'], ['#ff9a6b', '#ffe6cf']].forEach((c, k) => { const s = landmark(9, { inner: k % 2 === 0, minTrack: 15, maxTrack: 58 }); if (s) place(W, neckDino(...c), s, { y: -0.2, s: 1 + (k % 2) * 0.3 }); });

  // goofy T. rexes that hop and roar with laughter
  const rex = (c, c2) => { const g = new THREE.Group(), b = new THREE.Group(); g.add(b);
    b.add(new THREE.Mesh(mergeParts([part(sph, c, [0, 4.1, -0.2], [-0.35, 0, 0], [1.8, 2.3, 2.1]), part(sph, c2, [0, 3.9, 0.7], [-0.35, 0, 0], [1.35, 1.9, 1.55]), part(sph, c, [0, 7, 1.3], [0, 0, 0], [1.7, 1.5, 1.8]), part(sph, c, [0, 6.8, 2.7], [0, 0, 0], [1.4, 0.95, 1.5]), part(sph, '#7a1f33', [0, 6.05, 2.5], [0.18, 0, 0], [1.15, 0.5, 1.4]), part(sph, c2, [0, 5.6, 2.3], [0.22, 0, 0], [1.2, 0.42, 1.5]), part(sph, '#ff8fa8', [0, 6, 2.8], [0.18, 0, 0], [0.6, 0.2, 0.9]), ...[-0.95, -0.55, -0.15, 0.25, 0.65, 1].map((x) => part(cone(0.15, 0.36, 6), '#ffffff', [x * 0.95, 6.22, 3.75 - Math.abs(x) * 0.55], [PI, 0, 0])), ...eyes(part, 0, 8, 2.25, 0.52, 0.78), ...chain(part, c, [[0, 3.6, -1.6], [0, 2.7, -4], [0, 2.4, -6.4], [0, 3.1, -8.4]], 1.4, 0.2, 13), ...[-1, 1].flatMap((s) => [part(sph, c, [s * 1.55, 2.6, -0.4], [0, 0, 0], [0.85, 1.3, 1.1]), part(cylG(0.5, 0.6, 2, 12), c, [s * 1.6, 1.1, -0.2]), part(sph, c, [s * 1.6, 0.35, 0.4], [0, 0, 0], [0.75, 0.4, 1.1]), part(cylG(0.2, 0.24, 1, 8), c, [s * 1.4, 4.7, 1.7], [1.1, 0, 0]), part(lowSph, c, [s * 1.4, 4.95, 2.25], [0, 0, 0], 0.27)]), ...[0, 1, 2, 3, 4].map((k) => part(cone(0.36, 0.8, 6), c2, [0, 8.2 - k * 1.05, -0.4 - k * 0.5 - (k > 2 ? 0.3 : 0)], [-0.5 - k * 0.12, 0, 0]))]), vcMat({ roughness: 0.55 })));
    const ph = R.range(0, 6); updaters.push((dt, t) => { const k = Math.max(0, Math.sin(t * 3.1 + ph)); b.position.y = k * 0.8; b.rotation.z = Math.sin(t * 1.55 + ph) * 0.07; b.scale.set(1, 1 + (k - 0.3) * 0.05, 1); }); return g; };
  [['#ff6b4d', '#ffe0a8'], ['#4fc97a', '#e8ffc0'], ['#ffb52e', '#fff3c4']].forEach((c) => { const s = landmark(5, { minTrack: 14, maxTrack: 34 }); if (s) place(W, rex(...c), s, { y: -0.1, s: 1.15 }); });

  // plate-backed stegosaurs and hatching babies
  const steg = (c, c2) => mergeParts([part(sph, c, [0, 2.3, 0], [0, 0, 0], [1.5, 1.6, 2.6]), part(sph, c, [0, 1.8, 2.9], [0, 0, 0], [0.75, 0.7, 1.05]), ...eyes(part, 0, 2.2, 3.5, 0.24, 0.42), part(new THREE.TorusGeometry(0.34, 0.05, 6, 14, PI), '#4a2a2a', [0, 1.75, 3.9], [0, 0, PI]), ...[[-0.9, 1.4], [0.9, 1.4], [-0.9, -1.4], [0.9, -1.4]].map(([x, z]) => part(cylG(0.42, 0.48, 1.6, 10), c, [x, 0.8, z])), ...chain(part, c, [[0, 2.1, -2.2], [0, 1.7, -4], [0, 2, -5.6]], 0.95, 0.2, 9), ...Array.from({ length: 8 }, (_, k) => part(cylG(0.62, 0.62, 0.16, 5), c2, [(k % 2 ? 0.3 : -0.3), 4 - Math.pow(Math.abs(k - 3.4) * 0.42, 2) * 0.75, 2 - k * 0.62], [0, 0, PI / 2 + (k % 2 ? -0.18 : 0.18)], [1.2 - Math.abs(k - 3.4) * 0.14, 1, 1.2 - Math.abs(k - 3.4) * 0.14])), ...[-1, 1].map((s) => part(cone(0.14, 0.9, 6), '#fff4dc', [s * 0.4, 2.2, -5.3], [0, 0, -s * 0.9]))]);
  [['#59c6b8', '#ff9a3c'], ['#f2a54a', '#ff5d6b'], ['#8f9bff', '#ffe14d']].forEach((c) => { const l = scatter(3, 14, 34, 4, (x, z, y) => ({ x, y: y - 0.05, z, ry: R.range(0, 6.28), s: R.range(1.1, 1.6) })); for (const s of l) W.zones.push({ x: s.x, z: s.z, r: 5 }); instanced(steg(...c), vcMat({ roughness: 0.55 }), l); });
  const eggP = [part(new THREE.SphereGeometry(1, 18, 14).scale(1, 1.3, 1), '#fff6df', [0, 1.2, 0])]; for (let k = 0; k < 11; k++) { const a = k * 2.4, y = -0.8 + k * 0.16, r = Math.sqrt(1 - y * y); eggP.push(part(lowSph, '#ffffff', [Math.cos(a) * r * 0.96, 1.2 + y * 1.26, Math.sin(a) * r * 0.96], [0, 0, 0], [0.2, 0.2, 0.2])); }
  const nests = scatter(26, 12.8, 28, 2, (x, z, y) => ({ x, y, z, ry: R.range(0, 6), s: R.range(1, 1.4) }));
  instanced(mergeParts([part(new THREE.TorusGeometry(1.9, 0.5, 8, 22).rotateX(PI / 2), '#a87c48', [0, 0.3, 0]), part(new THREE.TorusGeometry(1.8, 0.32, 6, 18).rotateX(PI / 2), '#8a6236', [0, 0.72, 0], [0.06, 0.4, 0])]), vcMat({ roughness: 1 }), nests, { chunk: 220 });
  const eggs = nests.flatMap((n, k) => [0, 1, 2].slice(0, 1 + (k % 3)).map((j) => ({ x: n.x + Math.cos(j * 2.1 + k) * 0.85, y: n.y + 0.2, z: n.z + Math.sin(j * 2.1 + k) * 0.85, ph: R.range(0, 6), s: 0.72, c: C(R.pick(['#ffd6e6', '#cdefff', '#e6ffd0', '#ffe9b8', '#e4d4ff'])) })));
  if (eggs.length) movers(W, mergeParts(eggP), vcMat({ roughness: 0.4 }), eggs, (o, l, t) => { const w = Math.max(0, Math.sin(t * 1.3 + l.ph)); o.position.set(l.x, l.y, l.z); o.rotation.z = Math.sin(t * 16 + l.ph) * 0.13 * w * w; });
  // gliding pterodactyls
  const pt = mergeParts([part(sph, '#ff8a5c', [0, 0, 0], [0, 0, 0], [0.5, 0.45, 1.3]), part(sph, '#ff8a5c', [0, 0.35, 1.5], [0, 0, 0], [0.36, 0.36, 0.5]), part(cone(0.2, 1.3, 8), '#ffd23f', [0, 0.3, 2.4], [PI / 2, 0, 0]), part(cone(0.18, 1.1, 8), '#ff5d5d', [0, 0.75, 0.95], [-1.9, 0, 0]), ...eyes(part, 0, 0.55, 1.75, 0.13, 0.24)]); 
  const wingS = new THREE.Shape(); wingS.moveTo(0, 0.7); wingS.quadraticCurveTo(2.2, 1.7, 4.6, 0.2); wingS.quadraticCurveTo(3, 0.2, 2.6, -0.7); wingS.quadraticCurveTo(1.6, -0.3, 1, -1.1); wingS.lineTo(0, -0.8);
  const wg = new THREE.ShapeGeometry(wingS, 8).rotateX(PI / 2);
  for (let k = 0; k < 5; k++) { const g = add(new THREE.Group()), body = new THREE.Mesh(pt, vcMat({ roughness: 0.5 })), wm = new THREE.MeshStandardMaterial({ color: k % 2 ? '#ffb36b' : '#ff9ab0', side: THREE.DoubleSide, roughness: 0.6 }), L = new THREE.Mesh(wg, wm), Rr = new THREE.Mesh(wg, wm); Rr.scale.x = -1; g.add(body, L, Rr); g.scale.setScalar(1.7); g.userData.look = 1; const r = avgR * (0.6 + k * 0.16), h = 24 + k * 5, w = 0.11 + k * 0.012; updaters.push((dt, t) => { const a = t * w + k * 1.7; g.position.set(cx + Math.cos(a) * r, h + Math.sin(t * 0.6 + k) * 3, cz + Math.sin(a) * r); g.rotation.set(0, -a, 0.32); const f = Math.sin(t * 3.2 + k) * 0.5 * (0.5 + 0.5 * Math.sin(t * 0.5 + k)); L.rotation.z = f; Rr.rotation.z = -f; }); }
  // a giant rib cage to drive through
  for (const f of [0.2, 0.86]) {
    const s0 = track.length * f; if (track.busy(s0 + 10, 16)) continue;
    const bone = new THREE.MeshStandardMaterial({ color: '#fff3dc', roughness: 0.7 });
    for (let k = 0; k < 6; k++) { const p = track.pointAt(s0 + k * 4.4, 0, {}), g = new THREE.Group(), r = 12.2 - Math.abs(k - 2.5) * 0.35; g.position.set(p.x, p.y - 1, p.z); g.rotation.y = p.ang; for (const e of [0, 1]) { const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.42, 10, 26, PI / 2 - 0.12), bone); m.scale.set(e ? -1 : 1, 0.92, 1); g.add(m); } const knob = new THREE.Mesh(sph, bone); knob.position.y = r * 0.92; knob.scale.set(0.95, 0.75, 1.4); g.add(knob); g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); add(g); }
  }
  // bubbling hot pool
  if (W.lake) { const L = W.lake; movers(W, sph, new THREE.MeshStandardMaterial({ color: '#e8fff6', roughness: 0.05, transparent: true, opacity: 0.6 }), Array.from({ length: 26 }, () => ({ a: R.range(0, 6.28), r: Math.sqrt(R.next()) * (L.r - 2), ph: R.next(), s: R.range(0.3, 0.8) })), (o, l, t) => { const k = (t * 0.5 + l.ph) % 1; o.position.set(L.x + Math.cos(l.a) * l.r, -1.1 + k * 0.5, L.z + Math.sin(l.a) * l.r); o.scale.setScalar(k < 0.9 ? l.s * k : 0.001); }, false); }
}

// ================================================================== TOY TOWN
function decorateToys(W) {
  const part = smoothPart(W.part);
  const { R, mergeParts, roundedBox, instanced, vcMat, heightAt, scatter, landmark, add, updaters, cx, cz, avgR, track, free, zones } = W;
  const pr = prism(), paneM = windowMat(W), BR = ['#ff5a5f', '#ffd84a', '#fff0b8', '#7fdc6a', '#4fc0ff', '#a08aff', '#ff9fd0', '#4fd8c8'];
  // buildings made of stacked blocks
  const make = (seed) => {
    const r = (n) => { const x = Math.sin(seed * 91.7 + n * 47.3) * 43758.5; return x - Math.floor(x); }, ps = [], win = [], floors = 1 + Math.floor(r(1) * 4); let y = 0, w = 7 + r(2) * 2.4;
    for (let f = 0; f < floors; f++) {
      const h = 4 + r(10 + f) * 3.4, c = BR[Math.floor(r(20 + f) * 8)], t = '#ffffff';
      ps.push(part(roundedBox(w, h, w, 0.35), c, [0, y + h / 2, 0]), part(roundedBox(w + 0.5, 0.45, w + 0.5, 0.15), t, [0, y + h, 0]));
      const n = Math.max(2, Math.floor(w / 2.3));
      for (let side = 0; side < 4; side++) for (let k = 0; k < n; k++) { if (f === 0 && side === 0 && k === Math.floor(n / 2)) continue; const u = (k - (n - 1) / 2) * (w / n), a = (side * PI) / 2, d = w / 2 + 0.02, sx = Math.cos(a) * u + Math.sin(a) * d, sz = -Math.sin(a) * u + Math.cos(a) * d; ps.push(part(box1, t, [sx, y + h * 0.55, sz], [0, a, 0], [1.35, 1.75, 0.2])); if (!W.night || r(100 + f * 40 + side * 9 + k) > 0.22) win.push(part(box1, '#ffffff', [sx, y + h * 0.55, sz], [0, a, 0], [1.02, 1.42, 0.28])); }
      if (f === 0) ps.push(part(roundedBox(1.8, 2.6, 0.3, 0.12), '#7a4a2a', [n % 2 ? 0 : (0.5) * (w / n), 1.3, w / 2 + 0.05]), part(roundedBox(3, 0.25, 1.4, 0.1), BR[Math.floor(r(33) * 8)], [n % 2 ? 0 : 0.5 * (w / n), 3, w / 2 + 0.6], [0.3, 0, 0]));
      y += h + 0.2; w *= 0.8;
    }
    const k = Math.floor(r(50) * 4), rc = BR[Math.floor(r(51) * 8)];
    if (k === 0) ps.push(part(pr, rc, [0, y, 0], [0, 0, 0], [w * 1.35, w * 0.6, w * 0.7])); else if (k === 1) ps.push(part(cone(w * 0.72, w * 0.9, 24), rc, [0, y + w * 0.45, 0])); else if (k === 2) ps.push(part(new THREE.SphereGeometry(w * 0.58, 22, 12, 0, 2 * PI, 0, PI / 2), rc, [0, y, 0])); else ps.push(part(cylG(0.09, 0.09, 4, 6), '#e8eef5', [0, y + 2, 0]), part(roundedBox(2, 1.1, 0.08, 0.03), rc, [1.05, y + 3.4, 0]), part(sph, '#ffd23f', [0, y + 4.1, 0], [0, 0, 0], 0.22));
    return { body: mergeParts(ps), win: mergeParts(win) };
  };
  const kinds = Array.from({ length: 9 }, (_, k) => make(k + 3)), bl = kinds.map(() => []);
  const tryB = (x, z, ang, rad, s) => { if (!free(x, z, rad, 4.2 * s)) return; const y = Math.min(heightAt(x, z), heightAt(x + 3, z), heightAt(x - 3, z), heightAt(x, z + 3), heightAt(x, z - 3)); if (y < 0) return; bl[R.int(0, 8)].push({ x, y: y - 0.25, z, ry: ang, s }); zones.push({ x, z, r: 5.2 * s }); };
  for (let s = 52; s < track.length - 20; s += 13) for (const side of [-1, 1]) { if (track.inTunnel(s, 14)) continue; if (R.next() < 0.78) { const p = track.pointAt(s + R.range(-2, 2), side * R.range(18.5, 22), {}); tryB(p.x, p.z, p.ang + (side > 0 ? -PI / 2 : PI / 2) + PI * 0, 16, R.range(0.8, 1.05)); } const q = track.pointAt(s, side * R.range(36, 46), {}); if (R.next() < 0.7) tryB(q.x, q.z, p2(R), 30, R.range(1.1, 1.7)); }
  for (let k = 0; k < 90; k++) { const a = R.range(0, 6.28), r = avgR + R.range(70, 190); tryB(cx + Math.cos(a) * r, cz + Math.sin(a) * r, p2(R), 50, R.range(1.8, 3.4)); }
  kinds.forEach((K, k) => { if (!bl[k].length) return; instanced(K.body, vcMat({ roughness: 0.42 }), bl[k], { chunk: 260 }); instanced(K.win, paneM, bl[k], { chunk: 260, shadow: false }); });
  W.plant('lime', scatter(90, 12.8, 34, 1.6, (x, z, y) => ({ x, y: y - 0.2, z, ry: R.range(0, 6), s: R.range(0.7, 1), c: tint(R) })));
  W.plant('blossom', scatter(40, 13, 34, 1.6, (x, z, y) => ({ x, y: y - 0.2, z, ry: R.range(0, 6), s: R.range(0.7, 1), c: tint(R) })));
  W.plant('bush', scatter(110, 12.4, 26, 1, (x, z, y) => ({ x, y: y - 0.1, z, ry: R.range(0, 6), s: R.range(0.7, 1.2), c: tint(R) })));
  flowers(W, ['#ff5d8f', '#ffe14d', '#ffffff', '#4fc3ff'], 60); butterflies(W, 20);

  // giant crayons and pencils standing about
  const cray = (c) => mergeParts([part(cylG(0.8, 0.8, 7, 18), c, [0, 3.5, 0]), part(cylG(0.32, 0.8, 1.2, 18), c, [0, 7.6, 0]), part(cylG(0.18, 0.32, 0.5, 14), c, [0, 8.4, 0]), ...[1.2, 5.8].map((y) => part(cylG(0.83, 0.83, 0.28, 18), '#23242e', [0, y, 0])), part(cylG(0.82, 0.82, 1.6, 18), '#ffffff', [0, 3.5, 0])]);
  RAIN.forEach((c) => instanced(cray(c), vcMat({ roughness: 0.5 }), scatter(6, 13, 30, 1.5, (x, z, y) => ({ x, y: y - 0.6, z, ry: R.range(0, 6), rx: R.range(-0.18, 0.18), rz: R.range(-0.18, 0.18), s: R.range(0.8, 1.3) }))));
  // the big wheel
  const ws = landmark(13, { minTrack: 17, maxTrack: 60 });
  if (ws) {
    const g = new THREE.Group(), wh = new THREE.Group(), rad = 13; wh.position.y = 16.5; g.add(wh);
    g.add(new THREE.Mesh(mergeParts([...[-1.7, 1.7].flatMap((z) => [-1, 1].map((s) => part(cylG(0.35, 0.45, 18, 10), '#ffffff', [s * 3.6, 8.2, z], [0, 0, s * 0.42]))), part(roundedBox(11, 0.7, 6, 0.2), '#ff5a5f', [0, 0.3, 0]), part(cylG(0.8, 0.8, 4.4, 16).rotateX(PI / 2), '#ffd23f', [0, 16.5, 0])]), vcMat({ roughness: 0.4 })));
    const rp = []; for (const z of [-1.1, 1.1]) { rp.push(part(new THREE.TorusGeometry(rad, 0.22, 8, 60), '#3fb8ff', [0, 0, z]), part(new THREE.TorusGeometry(rad * 0.55, 0.14, 8, 40), '#ff7ad9', [0, 0, z])); for (let k = 0; k < 12; k++) rp.push(part(cylG(0.1, 0.1, rad, 6), '#ffffff', [Math.cos(k * PI / 6) * rad / 2, Math.sin(k * PI / 6) * rad / 2, z], [0, 0, k * PI / 6 - PI / 2])); } wh.add(new THREE.Mesh(mergeParts(rp), vcMat({ roughness: 0.4 })));
    const cars = Array.from({ length: 12 }, (_, k) => { const c = new THREE.Mesh(mergeParts([part(roundedBox(2.4, 1.3, 2, 0.3), RAIN[k % 7], [0, -2, 0]), part(new THREE.SphereGeometry(1.5, 16, 8, 0, 2 * PI, 0, PI / 2), RAIN[(k + 3) % 7], [0, -0.6, 0], [0, 0, 0], [1, 0.5, 1]), ...[-1, 1].map((s) => part(cylG(0.06, 0.06, 1.8, 6), '#ffffff', [s, -1.1, 0])), part(sph, '#ffe0c0', [0, -1.1, 0.2], [0, 0, 0], 0.5), ...eyes(part, 0, -1, 0.6, 0.12, 0.17)]), vcMat({ roughness: 0.4 })); wh.add(c); return c; });
    const bm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), 48), o = new THREE.Object3D(); for (let k = 0; k < 48; k++) { const a = (k / 48) * 2 * PI; o.position.set(Math.cos(a) * rad, Math.sin(a) * rad, 1.4); o.updateMatrix(); bm.setMatrixAt(k, o.matrix); bm.setColorAt(k, C('#fff')); } wh.add(bm);
    place(W, g, ws); const tc = new THREE.Color();
    updaters.push((dt, t) => { wh.rotation.z += dt * 0.16; cars.forEach((c, k) => { const a = (k / 12) * 2 * PI; c.position.set(Math.cos(a) * rad, Math.sin(a) * rad, 0); c.rotation.z = -wh.rotation.z + Math.sin(t * 1.4 + k) * 0.05; }); for (let k = 0; k < 48; k++) bm.setColorAt(k, tc.setHSL((k / 48 + t * 0.12) % 1, 0.9, 0.55).multiplyScalar(W.night ? 3.4 : 1.2)); bm.instanceColor.needsUpdate = true; });
  }
  // a huge teddy, a stacking ring tower, a robot and a spinning top
  const ted = mergeParts([part(sph, '#c98b52', [0, 3.6, 0], [0, 0, 0], [3, 3.3, 2.6]), part(sph, '#f0cfa0', [0, 3.4, 1], [0, 0, 0], [2.1, 2.4, 1.9]), part(sph, '#c98b52', [0, 8.2, 0.2], [0, 0, 0], [2.5, 2.3, 2.2]), part(sph, '#f0cfa0', [0, 7.6, 2], [0, 0, 0], [1.15, 0.85, 0.7]), part(sph, '#3a2418', [0, 8, 2.65], [0, 0, 0], [0.42, 0.3, 0.22]), ...eyes(part, 0, 8.9, 2, 0.42, 0.85), part(new THREE.TorusGeometry(0.5, 0.07, 6, 14, PI), '#3a2418', [0, 7.45, 2.66], [0, 0, PI]), ...[-1, 1].flatMap((s) => [part(sph, '#c98b52', [s * 1.9, 10, 0], [0, 0, 0], [0.95, 0.95, 0.5]), part(sph, '#f0a8a8', [s * 1.9, 10, 0.3], [0, 0, 0], [0.6, 0.6, 0.35]), part(sph, '#c98b52', [s * 3, 4.6, 0.9], [0.5, 0, s * 0.6], [0.95, 2, 0.95]), part(sph, '#c98b52', [s * 1.9, 0.9, 2.2], [0, 0, 0], [1.1, 1.1, 1.9]), part(sph, '#f0cfa0', [s * 1.9, 0.9, 3.75], [0, 0, 0], [0.75, 0.8, 0.45])]), part(sph, '#ff4b5c', [-0.9, 5.9, 2], [0, 0, 0.3], [0.9, 0.6, 0.4]), part(sph, '#ff4b5c', [0.9, 5.9, 2], [0, 0, -0.3], [0.9, 0.6, 0.4]), part(sph, '#ffd23f', [0, 5.9, 2.2], [0, 0, 0], 0.4)]);
  for (let k = 0; k < 2; k++) { const s = landmark(6, { minTrack: 14, maxTrack: 40 }); if (s) { const m = place(W, new THREE.Mesh(ted, vcMat({ roughness: 0.95 })), s, { s: 1.2 }); const y = m.position.y; updaters.push((dt, t) => { m.position.y = y + Math.abs(Math.sin(t * 1.6 + k)) * 0.35; m.rotation.z = Math.sin(t * 1.6 + k) * 0.06; }); } }
  const rings = mergeParts([part(cylG(0.5, 0.5, 10, 14), '#ffe9c0', [0, 5, 0]), part(cylG(3.6, 3.8, 0.8, 30), '#ffffff', [0, 0.4, 0]), ...RAIN.slice(0, 5).map((c, k) => part(new THREE.TorusGeometry(2.7 - k * 0.38, 0.95 - k * 0.04, 14, 34).rotateX(PI / 2), c, [0, 1.7 + k * 1.75, 0])), part(sph, '#ff4b5c', [0, 10.4, 0], [0, 0, 0], 1.1)]);
  const rl = [0, 1, 2].map(() => landmark(4.5, { minTrack: 13, maxTrack: 40 })).filter(Boolean).map((s) => ({ x: s[0], y: heightAt(...s) - 0.1, z: s[1], s: 1.1 })); if (rl.length) instanced(rings, vcMat({ roughness: 0.3 }), rl);
  for (let k = 0; k < 2; k++) { const s = landmark(5, { minTrack: 14, maxTrack: 42 }); if (!s) continue; const c = k ? '#8fd0ff' : '#ffb35a', g = new THREE.Group(), arm = new THREE.Group(); g.add(new THREE.Mesh(mergeParts([part(roundedBox(4.4, 4.6, 3, 0.4), c, [0, 4.6, 0]), part(roundedBox(3.4, 2.8, 2.8, 0.4), '#e8eef5', [0, 8.8, 0]), part(cylG(0.5, 0.5, 0.8), '#55607a', [0, 7.2, 0]), ...eyes(part, 0, 9.2, 1.35, 0.55, 0.8), part(roundedBox(1.7, 0.4, 0.2, 0.1), '#ff4b5c', [0, 8, 1.42]), part(cylG(0.1, 0.1, 1.5, 8), '#55607a', [0, 10.9, 0]), part(sph, '#ff4b5c', [0, 11.7, 0], [0, 0, 0], 0.42), ...[-1.1, 1.1].flatMap((x) => [part(cylG(0.6, 0.6, 2, 12), '#55607a', [x, 1.5, 0]), part(roundedBox(1.7, 0.9, 2.6, 0.25), c, [x, 0.45, 0.3])]), part(cylG(0.45, 0.45, 3.2, 12), '#55607a', [-2.8, 4.8, 0], [0, 0, -0.25]), ...['#ff4b5c', '#ffd23f', '#59d65a'].map((q, j) => part(sph, q, [-1.1 + j * 1.1, 5.6, 1.5], [0, 0, 0], 0.32)), part(roundedBox(2.6, 1.2, 0.2, 0.1), '#23405f', [0, 3.9, 1.5])]), vcMat({ roughness: 0.35, metalness: 0.15 }))); arm.position.set(2.4, 6, 0); arm.add(new THREE.Mesh(mergeParts([part(cylG(0.45, 0.45, 3.4, 12), '#55607a', [0.4, 1.7, 0], [0, 0, -0.2]), part(sph, c, [0.8, 3.6, 0], [0, 0, 0], 0.85)]), vcMat())); g.add(arm); place(W, g, s); updaters.push((dt, t) => { arm.rotation.z = -0.5 + Math.sin(t * 4 + k) * 0.35; }); }
  { const s = landmark(5, { minTrack: 14, maxTrack: 40 }); if (s) { const top = stripes(new THREE.SphereGeometry(3, 36, 16).scale(1, 0.62, 1), RAIN, 14), g = new THREE.Group(), m = new THREE.Mesh(top, vcMat({ roughness: 0.2 })), rod = new THREE.Mesh(mergeParts([part(cone(0.9, 1.9), '#ffd23f', [0, -2, 0], [PI, 0, 0]), part(cylG(0.25, 0.25, 3), '#ffffff', [0, 2.6, 0]), part(sph, '#ff4b5c', [0, 4.2, 0], [0, 0, 0], 0.55)]), vcMat()); g.add(m, rod); place(W, g, s, { y: 2.9 }); updaters.push((dt, t) => { g.rotation.set(Math.sin(t * 1.3) * 0.16, t * 7, Math.cos(t * 1.3) * 0.16); }); } }
  // giant alphabet and number blocks
  const face = (ch, c) => { const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 256, 256); g.fillStyle = '#fffaf0'; g.beginPath(); g.roundRect(26, 26, 204, 204, 30); g.fill(); g.fillStyle = c; g.font = '700 178px Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 128, 138); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const box = new THREE.BoxGeometry(1, 1, 1);
  'ABCDE123'.split('').forEach((ch, k) => { const l = scatter(4, 12.8, 30, 2.4, (x, z, y) => ({ x, y: y + 1.2, z, ry: R.range(0, 6.28), s: R.range(2.6, 3.8) })); for (const b of [...l]) { b.y = heightAt(b.x, b.z) + b.s * 0.46; W.zones.push({ x: b.x, z: b.z, r: 3 }); } if (l.length) instanced(box, new THREE.MeshStandardMaterial({ map: face(ch, BR[(k * 3) % 8 === 2 ? 0 : (k * 3) % 8]), roughness: 0.55 }), l); });
  // a little train going round and round the pond
  if (W.lake) {
    const L = W.lake, rr = L.r + 9, tr = [], n = 7; let ok = true; for (let k = 0; k < 40; k++) if (W.trackDist(L.x + Math.cos(k * 0.157) * rr, L.z + Math.sin(k * 0.157) * rr) < 13) ok = false;
    lakeLife(W, mergeParts([part(sph, '#ffd21f', [0, 0.55, 0], [0, 0, 0], [0.95, 0.72, 1.25]), part(sph, '#ffd21f', [0, 1.6, 0.6], [0, 0, 0], 0.68), part(sph, '#ff8a1f', [0, 1.45, 1.25], [0, 0, 0], [0.36, 0.14, 0.36]), ...eyes(part, 0, 1.85, 1.05, 0.16, 0.26)]), 6, -1.05, 1.7);
    if (ok) {
      const h = 1.2, tm = [part(new THREE.TorusGeometry(rr - 0.55, 0.12, 6, 90).rotateX(PI / 2), '#8f9bb5', [0, 0.2, 0]), part(new THREE.TorusGeometry(rr + 0.55, 0.12, 6, 90).rotateX(PI / 2), '#8f9bb5', [0, 0.2, 0]), ...Array.from({ length: 60 }, (_, k) => part(roundedBox(2, 0.2, 0.5, 0.05), '#a8743f', [Math.cos(k * PI / 30) * rr, 0.05, Math.sin(k * PI / 30) * rr], [0, -k * PI / 30, 0])), ...Array.from({ length: 20 }, (_, k) => part(cylG(0.25, 0.35, 6, 8), '#d9b98a', [Math.cos(k * PI / 10) * rr, -3, Math.sin(k * PI / 10) * rr]))], rail = add(new THREE.Mesh(mergeParts(tm), vcMat())); rail.position.set(L.x, h, L.z); rail.castShadow = true;
      const car = (c, eng) => mergeParts([part(roundedBox(1.6, 1.3, 2.7, 0.2), c, [0, 1.1, 0]), ...[-0.8, 0.8].flatMap((z) => [-0.8, 0.8].map((x) => part(cylG(0.4, 0.4, 0.2, 14).rotateZ(PI / 2), '#23242e', [x, 0.5, z]))), ...(eng ? [part(cylG(0.62, 0.62, 1.8, 18).rotateX(PI / 2), '#ffd23f', [0, 1.9, 0.6]), part(cylG(0.24, 0.2, 0.9, 12), '#23242e', [0, 2.8, 1.1]), part(roundedBox(1.6, 1.7, 1.1, 0.15), '#3fb8ff', [0, 2.2, -0.8]), ...eyes(part, 0, 2.05, 1.5, 0.2, 0.26)] : [part(sph, '#ffe0c0', [0, 2.2, 0], [0, 0, 0], 0.55), ...eyes(part, 0, 2.35, 0.42, 0.13, 0.19)])]);
      for (let k = 0; k < n; k++) { const m = add(new THREE.Mesh(car(k ? RAIN[k % 7] : '#ff4b5c', !k), vcMat({ roughness: 0.4 }))); m.castShadow = true; tr.push(m); }
      updaters.push((dt, t) => tr.forEach((m, k) => { const a = t * 0.24 - k * (3 / rr); m.position.set(L.x + Math.cos(a) * rr, h + 0.1, L.z + Math.sin(a) * rr); m.rotation.y = -a; }));
    }
  }
  // paper planes looping overhead
  const pl = new THREE.BufferGeometry(); pl.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 2.4, -1.7, 0.2, -1.6, -0.25, 0, -1.6, 0, 0, 2.4, 0.25, 0, -1.6, 1.7, 0.2, -1.6, 0, 0, 2.4, -0.25, 0, -1.6, 0, -0.8, -1.6, 0, 0, 2.4, 0, -0.8, -1.6, 0.25, 0, -1.6], 3)); pl.computeVertexNormals();
  movers(W, pl, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8, emissive: '#444444' }), Array.from({ length: 9 }, (_, k) => ({ k, c: C(['#ffffff', '#ffd6e6', '#cdefff'][k % 3]), s: 1.5 })), (o, l, t) => { const a = t * 0.16 + l.k * 0.7, r = avgR * (0.5 + (l.k % 4) * 0.2); o.position.set(cx + Math.cos(a) * r, 19 + (l.k % 3) * 6 + Math.sin(t * 0.8 + l.k) * 3, cz + Math.sin(a) * r); o.rotation.set(-Math.cos(t * 0.8 + l.k) * 0.25, -a, 0.35); });
}
const p2 = (R) => R.int(0, 3) * (PI / 2);

// ================================================================== UNDER THE SEA
function decorateSea(W) {
  const part = smoothPart(W.part);
  const { R, mergeParts, roundedBox, instanced, vcMat, heightAt, scatter, landmark, add, addWind, updaters, cx, cz, avgR, track, night } = W;
  const tintC = (cols) => C(R.pick(cols));
  // the bright rippling surface far above
  const surf = add(new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, uniforms: { t: { value: 0 }, c: { value: C(night ? '#2f7fc8' : W.atm.time === 'sunset' ? '#ffb48a' : '#c8fff4') } }, vertexShader: 'varying vec2 v; void main(){ v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 v; uniform float t; uniform vec3 c; void main(){ vec2 p = v * 0.045; float a = 0.0; for (int i = 1; i < 5; i++) { float f = float(i); p += vec2(sin(p.y * 1.3 + t * 0.5 + f), cos(p.x * 1.2 - t * 0.4 + f * 1.7)) * 0.55; a += 1.0 / (abs(sin(p.x + p.y * 0.6 + f)) * 7.0 + 0.4); } float k = a * 0.25; gl_FragColor = vec4(c * (0.6 + k * 1.5), clamp(k * 0.75, 0.0, 0.9) * smoothstep(420.0, 40.0, length(v))); }' })));
  surf.rotation.x = PI / 2; surf.position.set(cx, 62, cz); updaters.push((dt, t) => { surf.material.uniforms.t.value = t; });

  // kelp forests
  const kelp = (c1, c2) => { const ps = []; for (let k = 0; k < 4; k++) { const a = k * 1.6, x = Math.cos(a) * 0.5, z = Math.sin(a) * 0.5, h = 7 + (k % 3) * 2; ps.push(part(cylG(0.05, 0.1, h, 5), c1, [x, h / 2, z])); for (let j = 0; j < 9; j++) { const y = 0.8 + j * (h / 10), b = j * 2.2 + k; ps.push(part(tiny, j % 2 ? c1 : c2, [x + Math.cos(b) * 0.5, y, z + Math.sin(b) * 0.5], [0, -b, 0.5], [0.62, 0.05, 0.2])); } } return mergeParts(ps); };
  const wave = () => addWind(vcMat({ roughness: 0.7, side: THREE.DoubleSide, emissive: '#0c4a2a', emissiveIntensity: 0.35 }), 0.12, 0.4, 1.1);
  for (const [a, b] of [['#2f8f4a', '#5fc45a'], ['#7f9a2e', '#c4d04a'], ['#1f8a78', '#4fd0b0']]) instanced(kelp(a, b), wave(), scatter(150, 13.5, 70, 1.6, (x, z, y) => ({ x, y: y - 0.3, z, ry: R.range(0, 6), s: R.range(0.8, 1.7), c: tint(R) })), { chunk: 170 });

  // corals
  const branch = (() => { const ps = []; const grow = (p, d, l, r, n) => { const e = p.clone().addScaledVector(d, l), q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d), m = new THREE.Euler().setFromQuaternion(q), c = p.clone().lerp(e, 0.5); ps.push(part(cylG(r * 0.75, r, l, 7), '#ffffff', [c.x, c.y, c.z], [m.x, m.y, m.z]), part(tiny, '#fff4f4', [e.x, e.y, e.z], [0, 0, 0], r * 0.86)); if (n) for (let k = 0; k < 3; k++) { const a = k * 2.1 + n * 1.3 + l; grow(e, d.clone().add(new V3(Math.cos(a) * 0.75, 0.15, Math.sin(a) * 0.75)).normalize(), l * 0.72, r * 0.72, n - 1); } }; for (let k = 0; k < 3; k++) grow(new V3(Math.cos(k * 2.1) * 0.3, 0, Math.sin(k * 2.1) * 0.3), new V3(Math.cos(k * 2.1) * 0.5, 1, Math.sin(k * 2.1) * 0.5).normalize(), 1.1, 0.24, 2); return mergeParts(ps); })();
  const tubes = mergeParts(Array.from({ length: 8 }, (_, k) => { const a = k * 2.4, r = 0.35 * Math.sqrt(k), h = 1.2 + ((k * 7) % 5) * 0.42; return [part(cylG(0.36, 0.26, h, 12), '#ffffff', [Math.cos(a) * r * 1.4, h / 2, Math.sin(a) * r * 1.4], [Math.sin(a) * 0.14, 0, -Math.cos(a) * 0.14]), part(new THREE.TorusGeometry(0.33, 0.09, 6, 14).rotateX(PI / 2), '#fff2c8', [Math.cos(a) * r * 1.4 + Math.cos(a) * 0.07 * h, h, Math.sin(a) * r * 1.4 + Math.sin(a) * 0.07 * h])]; }).flat());
  const brain = (() => { const g = new THREE.SphereGeometry(1, 30, 18, 0, 2 * PI, 0, PI * 0.6), p = g.attributes.position, c = []; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = Math.sin(x * 9 + Math.sin(z * 7) * 2) * Math.cos(z * 8 + Math.sin(y * 9)); const s = 1 + n * 0.05; p.setXYZ(i, x * s, y * s * 0.8, z * s); const k = 0.8 + n * 0.2; c.push(k, k, k); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return g; })();
  const fan = (() => { const s = new THREE.Shape(); for (let i = 0; i <= 40; i++) { const a = (i / 40) * PI, r = 1.7 + Math.sin(a * 9) * 0.14 + Math.sin(a * 4) * 0.16; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r * 1.15 + 0.6); } s.lineTo(-0.15, 0); s.lineTo(0.15, 0); const ps = [part(new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false }), '#ffffff')]; for (let k = 0; k < 9; k++) ps.push(part(cylG(0.03, 0.07, 2, 5), '#ffe8f0', [Math.cos(0.35 + k * 0.305) * 1, 0.1 + Math.sin(0.35 + k * 0.305) * 1.15 + 0.3, 0.05], [0, 0, 0.35 + k * 0.305 - PI / 2])); return mergeParts(ps); })();
  const CC = ['#ff5f8a', '#ff8a4d', '#ffd23f', '#c86bff', '#ff7ad9', '#4fe0c0', '#ff4b5c'];
  const cm = (o) => vcMat({ roughness: 0.55, emissive: '#ffffff', emissiveIntensity: 0, ...o });
  for (const [g, n, s0, s1, m] of [[branch, 190, 0.8, 1.8, cm()], [tubes, 120, 0.8, 1.7, cm()], [brain, 90, 0.8, 2.6, cm()], [fan, 120, 0.8, 1.7, addWind(cm({ side: THREE.DoubleSide }), 0.05, 0.4, 1.2)]]) instanced(g, m, scatter(n, 11.8, 40, 1, (x, z, y) => ({ x, y: y - 0.15, z, ry: R.range(0, 6.28), s: R.range(s0, s1), c: tintC(CC) })), { chunk: 170 });
  boulders(W, 130, '#6f8a94', '#4fa07a', 0.8, 3.4);
  if (night) { const spots = scatter(120, 11.6, 34, 0.8, (x, z, y) => ({ x, y: y + 0.4, z, s: R.range(0.16, 0.36), c: C(R.pick(['#3fffe0', '#ff6fe0', '#8fff6b', '#6fa8ff'])).multiplyScalar(3.4) })); instanced(sph, new THREE.MeshBasicMaterial({ toneMapped: false }), spots, { shadow: false, chunk: 200 }); }

  // schools of fish
  const fishG = (a, b, tall) => mergeParts([part(sph, a, [0, 0, 0], [0, 0, 0], [0.26, 0.5 * tall, 0.85]), part(sph, b, [0, 0, 0.15], [0, 0, 0], [0.275, 0.48 * tall, 0.16]), part(sph, b, [0, 0, -0.35], [0, 0, 0], [0.24, 0.42 * tall, 0.13]), part(cone(0.42, 0.62, 4).rotateX(PI / 2), b, [0, 0, -1.02], [0, 0, 0], [0.25, 1, 1]), part(cone(0.3, 0.55, 4), b, [0, 0.55 * tall, -0.1], [-0.5, 0, 0], [0.2, 1, 1]), ...[-1, 1].flatMap((s) => [part(lowSph, '#ffffff', [s * 0.19, 0.12, 0.55], [0, 0, 0], 0.15), part(lowSph, '#111118', [s * 0.27, 0.13, 0.6], [0, 0, 0], 0.085)])]);
  const schools = [['#ff7a1c', '#ffffff', 1], ['#ffd23f', '#3f6bff', 1.35], ['#3fd0ff', '#ffffff', 0.8], ['#ff6fb8', '#ffe14d', 1.2], ['#8f7bff', '#7affd8', 1], ['#59d65a', '#ffffff', 0.9]];
  schools.forEach((c, k) => { const near = k < 4, l = Array.from({ length: near ? 26 : 34 }, () => ({ dx: R.range(-4, 4), dy: R.range(-1.6, 1.6), dz: R.range(-6, 6), ph: R.range(0, 6), s: R.range(0.8, 1.25) * (near ? 1.15 : 1.5) })), s0 = track.length * (k / 6), dir = k % 2 ? 1 : -1, lat = (k % 3 - 1) * 15 + (k % 3 === 1 ? 0 : 0), q = {};
    movers(W, fishG(...c), vcMat({ roughness: 0.3, metalness: 0.1 }), l, (o, f, t) => { const s = s0 + dir * t * (5 + k * 0.7) + f.dz; track.pointAt(s, lat + f.dx + Math.sin(t * 0.5 + k) * 3, q); const y = Math.max(q.y, heightAt(q.x, q.z)) + 7.5 + (k % 3) * 2 + f.dy + Math.sin(t * 1.2 + f.ph) * 0.4; o.position.set(q.x, y, q.z); o.rotation.set(0, q.ang + (dir < 0 ? PI : 0) + Math.sin(t * 9 + f.ph) * 0.14, 0); }); });
  // jellyfish that glow after dark
  const jelly = mergeParts([part(new THREE.SphereGeometry(1, 22, 12, 0, 2 * PI, 0, PI * 0.55), '#ffffff', [0, 0, 0], [0, 0, 0], [1, 0.85, 1]), part(new THREE.TorusGeometry(0.95, 0.1, 8, 26).rotateX(PI / 2), '#ffe6fa', [0, -0.12, 0]), ...eyes(part, 0, 0.2, 0.86, 0.16, 0.25), ...Array.from({ length: 9 }, (_, k) => chain(part, '#ffd9f4', [[Math.cos(k * 0.7) * 0.6, -0.1, Math.sin(k * 0.7) * 0.6], [Math.cos(k * 0.7) * 0.75, -1.1, Math.sin(k * 0.7) * 0.75], [Math.cos(k * 0.7) * 0.5, -2.2 - (k % 3) * 0.4, Math.sin(k * 0.7) * 0.5]], 0.09, 0.04, 7)).flat()]);
  const jl = Array.from({ length: 34 }, () => { const s = W.randSpot(11, 60, 2); return s && { x: s[0], z: s[1], y: heightAt(...s) + R.range(6, 18), ph: R.range(0, 6), s: R.range(1, 2.3), c: C(R.pick(['#ff9fe0', '#9fd8ff', '#c8a8ff', '#a8ffe0'])) }; }).filter(Boolean);
  movers(W, jelly, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, transparent: true, opacity: 0.88, emissive: '#c86bff', emissiveIntensity: night ? 0.9 : 0.12 }), jl, (o, l, t) => { const k = Math.sin(t * 1.6 + l.ph); o.position.set(l.x + Math.sin(t * 0.2 + l.ph) * 3, l.y + Math.sin(t * 0.8 + l.ph) * 1.6, l.z); o.scale.set(l.s * (1 + k * 0.09), l.s * (1 - k * 0.1), l.s * (1 + k * 0.09)); o.rotation.y = t * 0.2 + l.ph; }, false);
  // rising bubbles
  const bu = Array.from({ length: 150 }, (_, k) => { const s = W.randSpot(10, 34, 0.5); return s && { x: s[0], z: s[1], y: heightAt(...s), ph: R.next(), sp: R.range(0.07, 0.14), s: R.range(0.14, 0.5) }; }).filter(Boolean);
  movers(W, sph, new THREE.MeshPhysicalMaterial({ color: '#dffcff', roughness: 0.02, transparent: true, opacity: 0.42, envMapIntensity: 2.4 }), bu, (o, l, t) => { const k = (t * l.sp + l.ph) % 1; o.position.set(l.x + Math.sin(t * 2 + l.ph * 20) * 0.4, l.y + k * 30, l.z + Math.cos(t * 1.7 + l.ph * 20) * 0.4); o.scale.setScalar(l.s * (0.5 + k)); }, false);

  // a singing whale and turtles circling overhead
  {
    const g = add(new THREE.Group()), tail = new THREE.Group(), fl = [new THREE.Group(), new THREE.Group()], c = '#3f7fc4', c2 = '#e4f4ff', m = vcMat({ roughness: 0.45 });
    g.add(new THREE.Mesh(mergeParts([part(sph, c, [0, 0, 0], [0, 0, 0], [4.6, 4.2, 9]), part(sph, c2, [0, -1.1, 1], [0, 0, 0], [4.2, 3.5, 7.9]), ...chain(part, c, [[0, 0, -6], [0, 0.5, -10], [0, 1, -13]], 2.9, 1, 8), ...eyes(part, 0, 0.7, 7.1, 0.75, 2.6), part(new THREE.TorusGeometry(2.3, 0.16, 8, 26, PI), '#2a4f86', [0, -0.3, 8.1], [0.2, 0, PI]), ...[-1, 1].map((s) => part(sph, '#ff9fc0', [s * 3.3, -0.4, 6.6], [0, s * 0.5, 0], [0.7, 0.45, 0.3]))]), m));
    tail.position.set(0, 1, -13); tail.add(new THREE.Mesh(mergeParts([-1, 1].map((s) => part(sph, c, [s * 2.3, 0, -1.3], [0, s * 0.55, 0], [2.7, 0.34, 1.3]))), m)); g.add(tail);
    fl.forEach((f, k) => { const s = k ? 1 : -1; f.position.set(s * 4, -1.5, 2.5); f.add(new THREE.Mesh(mergeParts([part(sph, c, [s * 2.4, 0, -0.6], [0, s * 0.4, 0], [2.9, 0.34, 1.2])]), m)); g.add(f); });
    g.scale.setScalar(1.25); g.userData.look = 1; const r = avgR * 0.82;
    updaters.push((dt, t) => { const a = t * 0.055 + 2; g.position.set(cx + Math.cos(a) * r, 33 + Math.sin(t * 0.3) * 4, cz + Math.sin(a) * r); g.rotation.set(Math.cos(t * 0.3) * 0.08, -a, 0.12); tail.rotation.x = Math.sin(t * 1.3) * 0.42; fl[0].rotation.z = Math.sin(t * 0.9) * 0.35; fl[1].rotation.z = -Math.sin(t * 0.9) * 0.35; });
    const tb = mergeParts([part(new THREE.SphereGeometry(1, 20, 10, 0, 2 * PI, 0, PI / 2), '#7a9a3a', [0, 0, 0], [0, 0, 0], [1.5, 0.85, 1.8]), part(sph, '#ffe6a8', [0, 0, 0], [0, 0, 0], [1.4, 0.3, 1.7]), part(sph, '#7fd07a', [0, 0.15, 2.1], [0, 0, 0], [0.55, 0.5, 0.65]), ...eyes(part, 0, 0.4, 2.5, 0.17, 0.27), ...Array.from({ length: 7 }, (_, k) => part(cylG(0.38, 0.45, 0.14, 6), '#a8c45a', [k ? Math.cos(k * 1.05) * 0.85 : 0, k ? 0.62 : 0.84, k ? Math.sin(k * 1.05) * 1.0 : 0], [k ? Math.sin(k * 1.05) * 0.55 : 0, 0, k ? -Math.cos(k * 1.05) * 0.6 : 0]))]), pad = mergeParts([part(sph, '#7fd07a', [1.3, 0, 0], [0, 0.35, 0], [1.4, 0.13, 0.5])]);
    for (let k = 0; k < 4; k++) { const u = add(new THREE.Group()), pads = [[1, 1, 1], [-1, 1, 1], [1, -1.1, 0.6], [-1, -1.1, 0.6]].map(([s, z, q]) => { const p = new THREE.Group(); p.position.set(s * 1.1, 0, z); const pm = new THREE.Mesh(pad, m); pm.scale.set(s * q, q, q); p.add(pm); u.add(p); return [p, s]; }); u.add(new THREE.Mesh(tb, m)); u.scale.setScalar(1.4); u.userData.look = 1; const rr = avgR * (0.55 + k * 0.17); updaters.push((dt, t) => { const a = -t * 0.075 + k * 1.6; u.position.set(cx + Math.cos(a) * rr, 15 + k * 3 + Math.sin(t * 0.5 + k) * 2, cz + Math.sin(a) * rr); u.rotation.set(0, -a + PI, -0.15); for (const [p, s] of pads) p.rotation.z = Math.sin(t * 2 + k) * 0.5 * s; }); }
  }
  // an octopus playing peekaboo
  for (let k = 0; k < 2; k++) { const s = landmark(6, { minTrack: 14, maxTrack: 40 }); if (!s) continue; const c = k ? '#ff8a5c' : '#b56bff', c2 = k ? '#ffd0a8' : '#e6c8ff', g = new THREE.Group(), m = vcMat({ roughness: 0.4 }); g.add(new THREE.Mesh(mergeParts([part(sph, c, [0, 5, 0], [0, 0, 0], [2.6, 3.1, 2.6]), part(sph, c, [0, 2.6, 0], [0, 0, 0], [2.2, 1.5, 2.2]), ...eyes(part, 0, 4.4, 2.35, 0.7, 0.95), part(new THREE.TorusGeometry(0.6, 0.1, 6, 16, PI), '#4a1f5a', [0, 3.2, 2.35], [0, 0, PI]), ...[-1, 1].map((q) => part(sph, '#ff9fc0', [q * 1.7, 3.5, 1.75], [0, q * 0.7, 0], [0.42, 0.26, 0.16])), ...[0, 1, 2, 3].map((j) => part(sph, c2, [Math.cos(j * 1.5 + 0.4) * 1.5, 6.6 + (j % 2) * 0.7, Math.sin(j * 1.5 + 0.4) * 1.4], [0, 0, 0], 0.4))]), m)); const arms = Array.from({ length: 8 }, (_, j) => { const p = new THREE.Group(); p.rotation.y = (j / 8) * 2 * PI; const a = new THREE.Mesh(mergeParts(chain(part, c, [[0, 1.8, 1.6], [0, 0.7, 3.2], [0, 0.6, 5], [0, 2.4, 6.4], [0, 3.2, 5.4]], 0.85, 0.2, 16, c2)), m); p.add(a); g.add(p); return a; }); place(W, g, s, { y: -0.2 }); updaters.push((dt, t) => arms.forEach((a, j) => { a.rotation.x = Math.sin(t * 1.5 + j * 0.8) * 0.12; a.rotation.y = Math.sin(t * 1.1 + j) * 0.22; })); }
  // sunken pirate ship and treasure
  const sh = landmark(13, { minTrack: 16, maxTrack: 62 });
  if (sh) { const hull = new THREE.SphereGeometry(1, 30, 14, 0, 2 * PI, PI / 2, PI / 2), hp = hull.attributes.position; for (let i = 0; i < hp.count; i++) hp.setY(i, hp.getY(i) * (1 + Math.pow(Math.abs(hp.getZ(i)), 3) * -0.35)); const g = new THREE.Mesh(mergeParts([part(hull, '#8a5a34', [0, 5, 0], [0, 0, 0], [4.6, 5.4, 11.5]), part(new THREE.CircleGeometry(1, 30).rotateX(-PI / 2), '#b88350', [0, 5, 0], [0, 0, 0], [4.5, 1, 11.4]), part(new THREE.TorusGeometry(1, 0.045, 6, 40).rotateX(PI / 2), '#5f3a20', [0, 5.3, 0], [0, 0, 0], [4.6, 5, 11.5]), part(roundedBox(6, 3.2, 5, 0.3), '#9a6a40', [0, 6.6, -7]), part(cylG(0.32, 0.45, 15, 10), '#6b4527', [0, 11, 1.5], [0.08, 0, 0.06]), part(cylG(0.28, 0.38, 10, 10), '#6b4527', [0, 9, -5]), part(roundedBox(8.5, 0.35, 0.35, 0.1), '#6b4527', [0, 14.4, 1.7]), part(roundedBox(7.4, 5.4, 0.14, 0.06), '#f0e4c8', [0, 11.4, 1.8], [0.14, 0, 0]), part(sph, '#33333d', [0, 11.8, 2.1], [0, 0, 0], [1.5, 1.4, 0.12]), ...[-1, 1].map((q) => part(lowSph, '#fff6dc', [q * 0.52, 12.1, 2.2], [0, 0, 0], [0.3, 0.38, 0.1])), part(new THREE.TorusGeometry(0.62, 0.1, 6, 16, PI), '#fff6dc', [0, 11.5, 2.24], [0, 0, PI]), ...[-3, 0, 3].flatMap((z) => [-1, 1].map((s) => part(sph, '#ffd98a', [s * 4.35, 3.6, z], [0, 0, 0], [0.4, 0.75, 0.75])))]), vcMat({ roughness: 0.85, side: THREE.DoubleSide })); place(W, g, sh, { y: -0.8, s: 1.1 }); g.rotation.y += PI / 2; g.rotation.z = 0.2; g.rotation.x = -0.09; }
  for (const s of scatter(7, 12.6, 24, 2.4, (x, z) => [x, z])) { const g = new THREE.Group(), lid = new THREE.Group(), wood = '#9a5f2e', gold = '#ffc42e'; g.add(new THREE.Mesh(mergeParts([part(roundedBox(3.2, 1.7, 2.1, 0.12), wood, [0, 0.85, 0]), ...[-1.2, 1.2].map((x) => part(roundedBox(0.3, 1.78, 2.2, 0.06), gold, [x, 0.86, 0])), ...Array.from({ length: 26 }, (_, k) => part(cylG(0.24, 0.24, 0.07, 10), gold, [((k * 0.37) % 2.4) - 1.2, 1.7 + (k % 4) * 0.1, ((k * 0.53) % 1.4) - 0.7], [k * 0.7, 0, k * 0.5])), part(new THREE.OctahedronGeometry(0.28), '#ff3b6b', [0.5, 2.05, 0.3]), part(new THREE.OctahedronGeometry(0.28), '#3fd0ff', [-0.5, 2.05, 0.1])]), vcMat({ roughness: 0.3, metalness: 0.35 }))); lid.position.set(0, 1.7, -1.05); const lm = new THREE.Mesh(mergeParts([part(new THREE.CylinderGeometry(1.05, 1.05, 3.2, 18, 1, false, 0, PI).rotateZ(PI / 2).rotateX(-PI / 2), wood, [0, 0, 1.05]), ...[-1.2, 1.2].map((x) => part(new THREE.CylinderGeometry(1.1, 1.1, 0.3, 18, 1, false, 0, PI).rotateZ(PI / 2).rotateX(-PI / 2), gold, [x, 0, 1.05]))]), vcMat({ roughness: 0.4, side: THREE.DoubleSide })); lid.add(lm); g.add(lid); place(W, g, s, { s: 1.1 }); const ph = R.range(0, 6); updaters.push((dt, t) => { lid.rotation.x = -0.75 - Math.max(0, Math.sin(t * 0.8 + ph)) * 0.65; }); }
  // starfish
  const st = new THREE.Shape(); for (let i = 0; i < 40; i++) { const a = (i / 40) * 2 * PI, r = 0.5 + 0.48 * Math.pow(0.5 + 0.5 * Math.cos(a * 5), 1.4); st[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  instanced(new THREE.ExtrudeGeometry(st, { depth: 0.1, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.1, bevelSegments: 2 }).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.7 }), scatter(110, 11, 32, 0.6, (x, z, y) => ({ x, y: y + 0.08, z, ry: R.range(0, 6), s: R.range(0.6, 1.2), c: tintC(['#ff7a4d', '#ff5f9a', '#ffc04d', '#c86bff']) })), { chunk: 200 });
}

// ------------------------------------------------------------------ registry
const island = (h, x, z, d, { inside }) => { if (inside) return h; const e = d + noise2(x * 0.02 + 5, z * 0.02) * 9; return lerp(h, -9, smoothstep(23, 45, Math.min(e, d > 45 ? 99 : e))); };
export const MORE_THEMES = [
  {
    id: 'beach', name: 'Sunny Beach', emoji: '🏖️', seed: 311, card: 'linear-gradient(160deg, #35c3f0 0%, #a8ecff 45%, #ffe6a8 46%, #f7c873 100%)',
    track: loopPoints({ r: 114, q: 0.81, s: 107, w: [[1, 0.093, 2.87], [2, 0.184, 1.53], [3, 0.153, 3.17], [4, 0.072, 5.86]], h: [[2, 5, 1], [3, 2.5, 2]] }),
    sky: { top: '#1f8cf5', mid: '#a2e4ff', bottom: '#e8fbff', fog: '#c4ecfb', sun: '#fff0c0' }, sunEl: 0.86,
    envGround: '#e0c890', hemi: ['#e2f6ff', '#f0d9a0', 1.2], sun: ['#fff3d6', 2.45], exposure: 0.95,
    ground: { a: '#f0d594', b: '#f8e6b4', high: '#a9cf62', shoulder: '#fff0c6', shore: '#ecd097', rock: '#b39b78', vary: 0.3, sparkle: 0.7 },
    hills: { amp: 12, rim: 0 }, shape: island, grassWhere: (x, z, h, inn) => (inn ? smoothstep(-0.02, 0.18, noise2(x * 0.03, z * 0.03)) : 0), grass: { tall: 1.1, root: 0.6, tint: '#8cc04a', tip: '#f0f59a', alt: '#c4e06a' },
    road: { base: '#5d6270', fine: ['#595e6c', '#626777', '#555a68', '#686d7d'], coarse: ['#f2dca8', '#4c515f'], coarseN: 1500 }, curb: ['#1fb5e8', '#ffffff'],
    bumper: ['#ff7a5c', '#ffffff', '#ffd23f', '#ffffff', '#2ec4b6', '#ffffff', '#ff8fc8', '#ffffff'],
    sea: true, water: { shallow: '#62ecdc', deep: '#0878be', wave: 0.42, clarity: 0.34, foamAmt: 1.15 }, mountains: { h: 190, low: '#5fae4c', rock: '#8f8a72', cap: '#a8d070', snow: 0.8, base: -46, line: 0.4, smooth: true },
    stand: ['#2ec4b6', '#ffffff', '#ff7a5c'], chevron: '#ff7a5c', rampSide: '#ff9a3c', birds: '#ffffff', density: 0.0009, tunnelStyle: { inner: '#2a7f9f', outer: '#e8c98a', portal: '#fff0cc', lights: ['#ffd23f', '#ff7a5c', '#2ec4b6', '#ffffff'] }, decorate: decorateBeach,
  },
  {
    id: 'dino', name: 'Dino Jungle', emoji: '🦕', seed: 650, card: 'linear-gradient(160deg, #ffb35a 0%, #ffe0a0 40%, #3f9a4a 41%, #1f6a3a 100%)',
    track: loopPoints({ r: 116, q: 1.02, s: 78, w: [[3, 0.357, 3.25], [6, 0.012, 0.34]], h: [[3, 6, 0], [2, 3, 2]] }),
    sky: { top: '#3f93d8', mid: '#ffe2ae', bottom: '#fff0d0', fog: '#dfe2b4', sun: '#ffe2a0' }, sunEl: 0.62,
    envGround: '#3f7a35', hemi: ['#f4f4d8', '#5f8f45', 1.15], sun: ['#ffeec4', 2.4], cloudLit: '#fff6e2', cloudDark: '#d9b890',
    ground: { a: '#3f9a3a', b: '#6fb544', high: '#8a8a55', shoulder: '#c49a63', shore: '#b08f5a', rock: '#6f655a' }, hills: { amp: 26, rim: 70 },
    road: { base: '#6a5a4c', fine: ['#665647', '#706051', '#605143', '#776656'], coarse: ['#8d7a66', '#4f4237'], coarseN: 1600, edge: '#fff3dc', dash: '#ffd23f' }, curb: ['#ff8a2c', '#fff3dc'],
    bumper: ['#59c65a', '#ffe9b8', '#ff8a2c', '#ffe9b8', '#3fc0c8', '#ffe9b8', '#ffd23f', '#ffe9b8'], water: { shallow: '#5fe0b8', deep: '#0f7f7a', wave: 0.25, clarity: 0.5 },
    mountains: { h: 250, low: '#3f8a45', rock: '#6f7a60', cap: '#a9c48a', snow: 0.7, line: 0.3 }, grass: { tall: 1.35, tip: '#c8f06a', alt: '#8fd04a' }, density: 0.00125, birds: false,
    stand: ['#ff8a2c', '#fff3dc', '#59c65a'], chevron: '#ff6a2c', rampSide: '#ff8a2c', lamp: ['#6b4a30', '#ffb35a'], tunnelStyle: { inner: '#5a4a3f', outer: '#4c8a3a', portal: '#a89a84', stripe: '#8a7c68', lights: ['#ff8a2c', '#ffd23f', '#7cff6b', '#3fe0ff'] }, decorate: decorateDino,
  },
  {
    id: 'toys', name: 'Toy Town', emoji: '🧸', seed: 88, card: 'linear-gradient(160deg, #ffd23f 0%, #ff9a6b 45%, #8a6bff 46%, #4f8bff 100%)',
    track: loopPoints({ r: 106, q: 0.77, s: 98, w: [[1, 0.133, 4.58], [2, 0.17, 2.57], [3, 0.216, 0.7]], h: [[2, 3.4, 1], [3, 2, 2]] }),
    sky: { top: '#4a8cff', mid: '#c4e2ff', bottom: '#fff1e0', fog: '#d6e4fb', sun: '#fff0cc' },
    envGround: '#a8c8a0', hemi: ['#eaf2ff', '#b8c890', 1.25], sun: ['#fff2dc', 2.35], ground: { a: '#58ba4c', b: '#82cc58', high: '#a2d868', shoulder: '#e9e4da', shore: '#e6d6a4', vary: 0.3 },
    hills: { amp: 7, rim: 34 }, road: { base: '#59607a', fine: ['#555c75', '#5e6580', '#515870', '#646b87'], coarse: ['#6f7693', '#4b5169'], coarseN: 900, gloss: 0.4, edge: '#ffffff', dash: '#ffffff' }, curb: ['#3f7bff', '#ffe14d'],
    bumper: ['#ff4b5c', '#ffe14d', '#3fb8ff', '#ffffff', '#59d65a', '#ffe14d', '#a066ff', '#ffffff'], water: { shallow: '#7fe4f4', deep: '#2a8fd8', wave: 0.26, clarity: 0.5 },
    mountains: { h: 170, low: '#9fd68a', rock: '#8fb8e8', cap: '#ffffff', snow: 0.62, smooth: true }, grass: { tall: 0.55, root: 0.78, tip: '#f0ffb0', alt: '#d4f58a' },
    stand: ['#ffd23f', '#ffffff', '#3f7bff'], chevron: '#3f7bff', rampSide: '#8a6bff', lamp: ['#ff5a5f', '#ffe0a8'], tunnelStyle: { inner: '#5f6bd0', outer: '#ffb35a', portal: '#ff6b6b', stripe: '#ffe14d', lights: RAIN }, decorate: decorateToys,
  },
  {
    id: 'sea', name: 'Under the Sea', emoji: '🐙', seed: 1207, under: true, gravity: 17, card: 'linear-gradient(160deg, #3fe0e8 0%, #1f9ad8 50%, #1a4fa8 100%)',
    track: loopPoints({ r: 119, q: 1.03, s: 109, w: [[2, 0.139, 3.09], [3, 0.166, 3.4], [4, 0.051, 3.79]], h: [[4, 8, 0.61], [2, 6, 5.67]] }),
    sky: { top: '#4fe0e4', mid: '#1fa6cf', bottom: '#0e6fae', fog: '#1c93c4', sun: '#c8fff4' }, sunEl: 1.12, sunAz: 0.5, cloudLit: '#bff6ff', cloudDark: '#3fb0d0',
    envGround: '#4f9aa8', hemi: ['#d2eeff', '#6f8fa8', 1.45], sun: ['#fff4e2', 2.15], density: 0.0062, env: 0.75, ground: { a: '#e0cf96', b: '#c9d6a0', high: '#7fb8a8', shoulder: '#f7e8bc', shore: '#e0cf96', rock: '#5f7f8f', vary: 0.4 },
    hills: { amp: 20, rim: 60 }, grassWhere: (x, z) => smoothstep(0, 0.2, noise2(x * 0.035 + 3, z * 0.035)), grass: { tall: 1.7, root: 0.55, tint: '#3fb87a', tip: '#b8ffb0', alt: '#5fe0b0' },
    road: { base: '#4a6a86', fine: ['#466682', '#4f708d', '#42617c', '#557793'], coarse: ['#f7e8bc', '#9fe8ff', '#3b5670'], coarseN: 1100, gloss: 0.34, edge: '#fff6d8', dash: '#ffd23f' }, curb: ['#ff7a8a', '#ffffff'],
    bumper: ['#ff7a5c', '#ffffff', '#ffd23f', '#ffffff', '#3fe0c8', '#ffffff', '#c08bff', '#ffffff'], mountains: { h: 200, low: '#2f8aa0', rock: '#2a6f98', cap: '#5fc8d0', snow: 0.6, smooth: true }, birds: false, hotAir: false,
    stand: ['#ff7a8a', '#ffffff', '#3fc8d8'], chevron: '#ff5f7a', rampSide: '#ff8a5c', lamp: ['#ff8fa8', '#a8f6ff'], tunnelStyle: { inner: '#1f5f98', outer: '#5f9aa0', portal: '#ffb0a0', stripe: '#ff7a8a', lights: ['#3fffe0', '#ff7ad9', '#ffe14d', '#8fd0ff'] }, grade: { sat: 1.16, con: 1.06, vig: 0.4 }, decorate: decorateSea,
  },
];
