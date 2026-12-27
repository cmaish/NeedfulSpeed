// The first four worlds: meadow, candy, snow and space. Each has its own track, palette and scenery.
import * as THREE from 'three';
import * as TX from './textures.js';
import { makeButterflies, makeFireflies } from './ambient.js';

const C = (h) => new THREE.Color(h);

// ------------------------------------------------------------------ shared bits
export function flowers(W, palette, count = 110, scale = [1.6, 2.6]) {
  const { R, part, mergeParts, instanced, vcMat, heightAt, trackDist, randSpot, addWind } = W;
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const stem = mergeParts([
    part(new THREE.CylinderGeometry(0.035, 0.045, 0.7, 4, 1, true), '#3f9a35', [0, 0.35, 0]),
    part(ico, '#ffd21f', [0, 0.75, 0], [0, 0, 0], 0.1),
  ]);
  const petalParts = [];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    petalParts.push(part(ico, '#ffffff', [Math.cos(a) * 0.17, 0.72, Math.sin(a) * 0.17], [0, -a, 0], [0.15, 0.05, 0.09]));
  }
  const petals = mergeParts(petalParts);
  const fcols = palette.map(C);
  const fl = [];
  for (let k = 0; k < count; k++) {
    const sp = randSpot(11, 45, 0.5); if (!sp) continue;
    const col = R.pick(fcols);
    const n = R.int(5, 12);
    for (let j = 0; j < n; j++) {
      const x = sp[0] + R.range(-3, 3), z = sp[1] + R.range(-3, 3);
      if (trackDist(x, z) < 10.8) continue;
      fl.push({ x, y: heightAt(x, z) - 0.05, z, ry: R.range(0, 6), s: R.range(scale[0], scale[1]), c: col });
    }
  }
  instanced(stem, addWind(vcMat(), 0.12, 0.1, 2.2), fl, { shadow: false, chunk: 150 });
  instanced(petals, addWind(vcMat({ roughness: 0.6 }), 0.12, 0.1, 2.2), fl, { shadow: false, chunk: 150 });
}

export function tufts(W, cols, count = 2000) {
  if (W.tier.grass) return; // the grass field does this job on better machines
  const { R, part, mergeParts, instanced, vcMat, heightAt, randSpot, addWind } = W;
  const tuft = mergeParts([
    part(new THREE.ConeGeometry(0.12, 0.9, 4), cols[0], [0, 0.4, 0], [0.2, 0, 0.1]),
    part(new THREE.ConeGeometry(0.1, 0.7, 4), cols[1], [0.15, 0.3, 0.05], [-0.1, 0, -0.35]),
    part(new THREE.ConeGeometry(0.1, 0.75, 4), cols[2], [-0.14, 0.32, -0.04], [0.1, 0, 0.4]),
  ]);
  const tl = [];
  for (let k = 0; k < count; k++) {
    const sp = randSpot(11, 70, 0.2, 10); if (!sp) continue;
    tl.push({ x: sp[0], y: heightAt(sp[0], sp[1]) - 0.05, z: sp[1], ry: R.range(0, 6), s: R.range(1, 2) });
  }
  instanced(tuft, addWind(vcMat({ roughness: 1 }), 0.18, 0.0, 2.6), tl, { shadow: false, chunk: 150 });
}

export function forestRing(W, lists, types, count = 260) {
  const { R, heightAt, free, cx, cz } = W;
  for (let k = 0; k < count; k++) {
    const a = R.range(0, Math.PI * 2), r = R.range(250, 420);
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (!free(x, z, 40, 3)) continue;
    lists[R.next() < 0.7 ? types[0] : types[1]].push({ x, y: heightAt(x, z) - 0.3, z, ry: R.range(0, 6.28), s: R.range(1.6, 2.8), c: tint(R) });
  }
}
export function boulders(W, count, base, moss, smin = 0.6, smax = 2.4) {
  const { R } = W;
  W.rocks(W.scatter(count, 13.5, 90, 2, (x, z, y) => { const s = R.range(smin, smax); return { x, y: y + s * 0.15, z, ry: R.range(0, 6), rx: R.range(-0.2, 0.2), s: [s * R.range(1, 1.4), s * R.range(0.8, 1.1), s * R.range(0.9, 1.3)] }; }), base, moss);
}
// butterflies by day, fireflies by night
export function butterflies(W, n, cols = ['#ffb32e', '#ff6fb0', '#5fb8ff', '#fff2a8', '#b98cff'], glow = '#d8ff6a') {
  const spots = [];
  for (let k = 0; k < n; k++) { const s = W.randSpot(11, 34, 1); if (s) spots.push([s[0], Math.max(W.heightAt(s[0], s[1]), W.WATER_Y), s[1]]); }
  if (!spots.length) return;
  if (W.night) W.add(makeFireflies(spots.concat(spots.map((s) => [s[0] + 5, s[1] + 0.6, s[2] - 4])), glow));
  else if (W.atm.weather !== 'rain') W.add(makeButterflies(spots, cols));
}
export const tint = (R) => { const v = R.range(0.86, 1.06); return new THREE.Color(v, R.range(0.9, 1.05), v); };

export function addTrees(W, lists, specs) {
  const { R, randSpot, heightAt } = W;
  for (const [type, n, minT, maxT, sMin, sMax] of specs) {
    for (let k = 0; k < n; k++) {
      const sp = randSpot(minT, maxT, 3); if (!sp) continue;
      lists[type].push({ x: sp[0], y: heightAt(sp[0], sp[1]) - 0.2, z: sp[1], ry: R.range(0, 6.28), s: R.range(sMin, sMax), c: tint(R) });
    }
  }
}

export const windowMat = (W) => (W.night ? new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc66b').multiplyScalar(2.6), toneMapped: false }) : new THREE.MeshStandardMaterial({ color: '#bfe9ff', roughness: 0.08, metalness: 0.2, envMapIntensity: 1.6 }));
// gable roof: length 1 along x, base at y=0, ridge at y=1, half-depth 1 along z
export function prism() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 3, 1);
  g.rotateZ(Math.PI / 2); g.rotateX(-Math.PI / 2);
  g.translate(0, 0.5, 0); g.scale(1, 1 / 1.5, 1 / 0.866);
  return g;
}

// little critters going round a lake
export function lakeLife(W, geo, count, y, scale, spin = false) {
  const { lake, add, vcMat, R } = W;
  if (!lake) return;
  const list = Array.from({ length: count }, (_, k) => ({ r: Math.min(lake.r - 3, 5 + k * 2.6), a: R.range(0, 6.28), sp: R.range(0.08, 0.2) * (k % 2 ? 1 : -1) }));
  const m = add(new THREE.InstancedMesh(geo, vcMat({ roughness: 0.4 }), count));
  m.castShadow = true;
  const o = new THREE.Object3D();
  W.updaters.push((dt, t) => {
    list.forEach((d, k) => {
      d.a += d.sp * dt;
      o.position.set(lake.x + Math.cos(d.a) * d.r, y + Math.sin(t * 2 + k) * 0.06, lake.z + Math.sin(d.a) * d.r);
      o.rotation.set(0, -d.a + (d.sp > 0 ? 0 : Math.PI) + (spin ? t * 0.8 : 0), Math.sin(t * 2 + k) * 0.08);
      o.scale.setScalar(scale);
      o.updateMatrix(); m.setMatrixAt(k, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
}

// ------------------------------------------------------------------ SUNNY MEADOW
function decorateMeadow(W) {
  const { R, part, mergeParts, roundedBox, instanced, vcMat, heightAt, randSpot, landmark, faceTrack, add, addWind } = W;
  const sph = new THREE.SphereGeometry(1, 10, 7);
  const lists = { oak: [], lime: [], blossom: [], fruit: [], pine: [] };
  addTrees(W, lists, [['oak', 90, 15, 70, 1.0, 1.7], ['lime', 60, 15, 60, 0.9, 1.5], ['blossom', 60, 15, 55, 0.9, 1.5], ['fruit', 45, 15, 50, 0.9, 1.4], ['pine', 150, 32, 140, 1.1, 2.0]]);
  forestRing(W, lists, ['pine', 'oak']);
  for (const k of Object.keys(lists)) W.plant(k, lists[k]);

  // bushes, flowers, grass
  W.plant('bush', W.scatter(170, 12.5, 30, 1, (x, z, y) => ({ x, y: y - 0.1, z, ry: R.range(0, 6), s: R.range(0.8, 1.6), c: tint(R) })));
  flowers(W, ['#ff5d8f', '#ffe14d', '#ffffff', '#b07bff', '#ff8a3c', '#4fc3ff']);
  tufts(W, ['#4aa83a', '#5ab845', '#3f9b33']);
  boulders(W, 70, '#96928a', '#6f9a4a');
  butterflies(W, 46);

  // toadstools
  const capGeo = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const spots = Array.from({ length: 9 }, (_, k) => {
    const a = k * 2.2, el = 0.35 + (k % 3) * 0.32;
    return part(new THREE.SphereGeometry(1, 8, 6), '#ffffff', [Math.cos(a) * Math.cos(el) * 2.0, 2.6 + Math.sin(el) * 1.05, Math.sin(a) * Math.cos(el) * 2.0], [0, 0, 0], [0.32, 0.12, 0.32]);
  });
  const mush = mergeParts([
    part(new THREE.CylinderGeometry(0.55, 0.75, 2.8, 14), '#fff3dc', [0, 1.4, 0]),
    part(capGeo, '#ff3b4e', [0, 2.6, 0], [0, 0, 0], [2.1, 1.15, 2.1]),
    part(new THREE.CircleGeometry(2.05, 20).rotateX(Math.PI / 2), '#f8e6c6', [0, 2.6, 0]),
    ...spots,
  ]);
  instanced(mush, vcMat({ roughness: 0.45 }), W.scatter(14, 14, 26, 3, (x, z, y) => ({ x, y: y - 0.1, z, ry: R.range(0, 6), s: R.range(1.0, 2.0) })), { chunk: 200 });

  // houses
  const pr = prism();
  const schemes = [['#ffe7a8', '#ff5a5f'], ['#c9f0ff', '#3b82f6'], ['#ffd1e8', '#a855f7'], ['#d9ffd1', '#f97316'], ['#fff', '#14b8a6']];
  const win = (x, y, z, ry = 0) => part(roundedBox(1.5, 1.5, 0.14, 0.06), '#ffffff', [x, y, z], [0, ry, 0]);
  const pane = (x, y, z, ry = 0) => [-0.29, 0.29].flatMap((a) => [-0.29, 0.29].map((b) => part(roundedBox(0.5, 0.5, 0.2, 0.05), '#ffffff', [x + a * Math.cos(ry), y + b, z - a * Math.sin(ry)], [0, ry, 0])));
  const paneGeo = mergeParts([...pane(-1.9, 2.5, 2.62), ...pane(1.9, 2.5, 2.62), ...pane(3.02, 2.5, 0, Math.PI / 2), ...pane(-3.02, 2.5, 0, Math.PI / 2)]);
  const wmat = windowMat(W);
  const box = (c, x, y, z) => [part(roundedBox(1.7, 0.35, 0.45, 0.08), '#8b5a2b', [x, y, z]), ...[-0.55, -0.2, 0.2, 0.55].map((d, k) => part(new THREE.IcosahedronGeometry(0.2, 1), k % 2 ? c : '#ffffff', [x + d, y + 0.28, z + 0.05]))];
  const houseGeo = schemes.map(([wall, roof]) => mergeParts([
    part(roundedBox(6, 4.2, 5.2, 0.2), wall, [0, 2.1, 0]),
    part(pr, wall, [0, 4.1, 0], [0, 0, 0], [5.9, 2.5, 2.7]), part(pr, roof, [0, 4.25, 0], [0, 0, 0], [6.9, 2.75, 3.35]),
    part(roundedBox(6.5, 0.5, 5.7, 0.1), '#b9b2a6', [0, 0.1, 0]),
    part(roundedBox(1.7, 2.6, 0.16, 0.1), '#ffffff', [0, 1.25, 2.6]), part(roundedBox(1.3, 2.3, 0.2, 0.1), roof, [0, 1.15, 2.66]),
    part(new THREE.SphereGeometry(0.09, 8, 6), '#ffd23f', [0.42, 1.15, 2.8]), part(roundedBox(2.2, 0.2, 1.4, 0.08), '#d9d2c6', [0, 0.15, 3.3]),
    ...box('#ff5d8f', -1.9, 1.62, 2.8), ...box('#ffd23f', 1.9, 1.62, 2.8),
    win(-1.9, 2.5, 2.62), win(1.9, 2.5, 2.62), win(3.02, 2.5, 0, Math.PI / 2), win(-3.02, 2.5, 0, Math.PI / 2),
    part(roundedBox(0.8, 2.2, 0.8, 0.1), '#b45a3c', [1.6, 6.2, -0.8]), part(roundedBox(1.05, 0.25, 1.05, 0.08), '#8d4630', [1.6, 7.3, -0.8]),
  ]));
  for (let k = 0; k < 12; k++) {
    const sp = landmark(5, { inner: k < 3 ? true : false, minTrack: 22, maxTrack: 60 }); if (!sp) continue;
    const m = add(new THREE.Mesh(houseGeo[k % houseGeo.length], vcMat({ roughness: 0.6 })));
    m.position.set(sp[0], heightAt(sp[0], sp[1]) - 0.2, sp[1]);
    m.add(new THREE.Mesh(paneGeo, wmat));
    faceTrack(m, sp[0], sp[1]);
    m.castShadow = m.receiveShadow = true;
  }

  // the farm: windmill, barn, sheep and cows
  const wm = landmark(10, { inner: true, minTrack: 26, maxTrack: 80 });
  if (wm) {
    const [wx, wz] = wm;
    const tower = mergeParts([
      part(new THREE.CylinderGeometry(2.2, 3.4, 12, 12), '#fff6e6', [0, 6, 0]),
      part(new THREE.ConeGeometry(3.0, 3.2, 12), '#e2483d', [0, 13.6, 0]),
      part(roundedBox(1.6, 2.6, 0.3, 0.1), '#8b5a2b', [0, 1.3, 3.15], [-0.08, 0, 0]),
      part(roundedBox(1.1, 1.1, 0.2, 0.1), '#9ad7ff', [0, 7, 2.65], [-0.08, 0, 0]),
    ]);
    const tm = add(new THREE.Mesh(tower, vcMat({ roughness: 0.6 })));
    tm.position.set(wx, heightAt(wx, wz) - 0.3, wz);
    faceTrack(tm, wx, wz);
    tm.castShadow = tm.receiveShadow = true;
    const blades = new THREE.Group();
    blades.position.set(0, 11.5, 3.3);
    const bladeGeo = mergeParts([
      part(roundedBox(0.4, 7.5, 0.15, 0.06), '#8b5a2b', [0, 3.9, 0]),
      part(roundedBox(1.7, 6.0, 0.08, 0.05), '#ffffff', [0.95, 4.4, 0.06]),
    ]);
    const bmat = vcMat({ roughness: 0.6 });
    for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(bladeGeo, bmat); b.rotation.z = (k * Math.PI) / 2; b.castShadow = true; blades.add(b); }
    const hub = new THREE.Mesh(W.sphere(12), new THREE.MeshStandardMaterial({ color: '#e2483d' }));
    hub.scale.setScalar(0.6);
    blades.add(hub);
    tm.add(blades);
    W.updaters.push((dt) => { blades.rotation.z -= dt * 0.9; });
  }
  const barnSpot = landmark(14, { inner: true, minTrack: 26, maxTrack: 90 });
  if (barnSpot) {
    const [bx, bz] = barnSpot;
    const barn = add(new THREE.Mesh(mergeParts([
      part(roundedBox(10, 6.5, 12, 0.25), '#d63a32', [0, 3.25, 0]),
      part(pr, '#d63a32', [0, 6.4, 0], [0, Math.PI / 2, 0], [12.2, 3.6, 5.0]), part(pr, '#6b5344', [0, 6.75, 0], [0, Math.PI / 2, 0], [11.6, 3.9, 5.9]),
      part(roundedBox(4.2, 4.6, 0.25, 0.1), '#ffffff', [0, 2.3, 6.05]),
      part(roundedBox(3.6, 4.0, 0.3, 0.1), '#a32a24', [0, 2.3, 6.1]),
      part(roundedBox(0.35, 5.2, 0.3, 0.1), '#ffffff', [0, 2.3, 6.25], [0, 0, 0.72]),
      part(roundedBox(0.35, 5.2, 0.3, 0.1), '#ffffff', [0, 2.3, 6.25], [0, 0, -0.72]),
      part(roundedBox(1.8, 1.4, 0.25, 0.1), '#fff2b3', [0, 7.2, 6.1]),
    ]), vcMat({ roughness: 0.65 })));
    barn.position.set(bx, heightAt(bx, bz) - 0.2, bz);
    faceTrack(barn, bx, bz);
    barn.castShadow = barn.receiveShadow = true;
    // sheep around the barn
    const s2 = new THREE.SphereGeometry(1, 8, 6);
    const sheepParts = [];
    for (let k = 0; k < 9; k++) {
      const a = k * 0.7;
      sheepParts.push(part(s2, '#ffffff', [Math.cos(a) * 0.55, 1.15 + Math.sin(k * 1.3) * 0.2, Math.sin(a * 1.3) * 0.75], [0, 0, 0], 0.6));
    }
    sheepParts.push(
      part(s2, '#2b2b33', [0, 1.35, 1.15], [0, 0, 0], [0.38, 0.42, 0.45]),
      part(s2, '#ffffff', [-0.14, 1.48, 1.5], [0, 0, 0], 0.09), part(s2, '#ffffff', [0.14, 1.48, 1.5], [0, 0, 0], 0.09),
      part(s2, '#2b2b33', [-0.4, 1.55, 1.05], [0, 0, 0], [0.22, 0.1, 0.12]), part(s2, '#2b2b33', [0.4, 1.55, 1.05], [0, 0, 0], [0.22, 0.1, 0.12]),
      ...[[-0.35, 0.5], [0.35, 0.5], [-0.35, -0.5], [0.35, -0.5]].map(([lx, lz]) => part(new THREE.CylinderGeometry(0.1, 0.1, 0.8, 6), '#2b2b33', [lx, 0.4, lz])),
    );
    const sheep = [];
    for (let k = 0; k < 14; k++) {
      const a = R.range(0, 6.28), r = R.range(10, 22);
      const x = bx + Math.cos(a) * r, z = bz + Math.sin(a) * r;
      if (W.trackDist(x, z) < 14) continue;
      sheep.push({ x, y: heightAt(x, z), z, ry: R.range(0, 6.28), s: R.range(0.9, 1.15), ph: R.range(0, 6) });
    }
    const sheepMesh = add(new THREE.InstancedMesh(mergeParts(sheepParts), vcMat({ roughness: 0.95 }), sheep.length));
    sheepMesh.castShadow = true;
    const o = new THREE.Object3D();
    W.updaters.push((dt, t) => {
      sheep.forEach((sh, k) => {
        o.position.set(sh.x, sh.y + Math.max(0, Math.sin(t * 3 + sh.ph)) * 0.25, sh.z);
        o.rotation.set(0, sh.ry + Math.sin(t * 0.4 + sh.ph) * 0.4, 0);
        o.scale.setScalar(sh.s);
        o.updateMatrix(); sheepMesh.setMatrixAt(k, o.matrix);
      });
      sheepMesh.instanceMatrix.needsUpdate = true;
    });
  }
  // cows
  const cowSpot = landmark(10, { inner: null, minTrack: 20, maxTrack: 60 });
  if (cowSpot) {
    const cowParts = [
      part(roundedBox(1.4, 1.2, 2.4, 0.35), '#ffffff', [0, 1.5, 0]),
      part(sph, '#26262e', [0.5, 1.8, 0.4], [0, 0, 0], [0.25, 0.35, 0.45]),
      part(sph, '#26262e', [-0.55, 1.4, -0.5], [0, 0, 0], [0.2, 0.4, 0.5]),
      part(sph, '#26262e', [0.2, 2.05, -0.6], [0, 0, 0], [0.45, 0.12, 0.4]),
      part(roundedBox(0.9, 0.9, 1.0, 0.3), '#ffffff', [0, 2.0, 1.55]),
      part(roundedBox(0.8, 0.5, 0.4, 0.18), '#ffb3c4', [0, 1.75, 2.08]),
      part(sph, '#ffffff', [-0.24, 2.25, 2.02], [0, 0, 0], 0.13), part(sph, '#ffffff', [0.24, 2.25, 2.02], [0, 0, 0], 0.13),
      part(sph, '#111111', [-0.24, 2.25, 2.12], [0, 0, 0], 0.07), part(sph, '#111111', [0.24, 2.25, 2.12], [0, 0, 0], 0.07),
      part(new THREE.ConeGeometry(0.1, 0.35, 6), '#fff2b3', [-0.38, 2.55, 1.5], [0, 0, 0.5]),
      part(new THREE.ConeGeometry(0.1, 0.35, 6), '#fff2b3', [0.38, 2.55, 1.5], [0, 0, -0.5]),
      ...[[-0.45, 0.8], [0.45, 0.8], [-0.45, -0.8], [0.45, -0.8]].map(([lx, lz]) => part(new THREE.CylinderGeometry(0.16, 0.16, 1.0, 6), '#ffffff', [lx, 0.5, lz])),
    ];
    const cows = Array.from({ length: 5 }, () => {
      const x = cowSpot[0] + R.range(-8, 8), z = cowSpot[1] + R.range(-8, 8);
      return { x, y: heightAt(x, z), z, ry: R.range(0, 6.28), s: 1.1 };
    });
    instanced(mergeParts(cowParts), vcMat({ roughness: 0.8 }), cows);
  }
  // ducks on the pond
  const sp = new THREE.SphereGeometry(1, 12, 9);
  lakeLife(W, mergeParts([
    part(sp, '#ffd21f', [0, 0.35, 0], [0, 0, 0], [0.55, 0.42, 0.75]),
    part(sp, '#ffd21f', [0, 0.65, 0.2], [0, 0, 0], [0.12, 0.2, 0.5]),
    part(sp, '#ffd21f', [0, 0.95, 0.5], [0, 0, 0], 0.33),
    part(sp, '#ff8a1f', [0, 0.9, 0.85], [0, 0, 0], [0.16, 0.07, 0.2]),
    part(sp, '#111', [-0.17, 1.05, 0.72], [0, 0, 0], 0.06), part(sp, '#111', [0.17, 1.05, 0.72], [0, 0, 0], 0.06),
  ]), 7, -1.05, 1.4);
  if (W.lake) {
    instanced(new THREE.CylinderGeometry(1, 1, 0.06, 14, 1, false, 0.3, Math.PI * 1.8), new THREE.MeshStandardMaterial({ color: '#3fae3a', roughness: 0.5 }),
      Array.from({ length: 16 }, () => { const a = R.range(0, 6.28), r = R.range(4, W.lake.r - 4); return { x: W.lake.x + Math.cos(a) * r, y: -0.95, z: W.lake.z + Math.sin(a) * r, ry: R.range(0, 6), s: [R.range(0.8, 1.5), 1, R.range(0.8, 1.5)] }; }), { shadow: false });
  }
}

// ------------------------------------------------------------------ CANDY LAND
function decorateCandy(W) {
  const { R, part, mergeParts, roundedBox, instanced, vcMat, heightAt, landmark, faceTrack, add, addWind } = W;
  const sph = new THREE.SphereGeometry(1, 10, 7);
  const stick = new THREE.CylinderGeometry(0.16, 0.16, 4, 6);

  // lollipops with a swirl painted into vertex colours
  const lolly = (c1, c2) => {
    const disc = new THREE.CylinderGeometry(1.7, 1.7, 0.5, 40, 1);
    const face = new THREE.RingGeometry(0.02, 1.7, 40, 14);
    disc.rotateX(Math.PI / 2);
    const col = [], p = disc.attributes.position, A = new THREE.Color(c1), B = new THREE.Color(c2);
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getY(i), p.getX(i)), r = Math.hypot(p.getX(i), p.getY(i));
      const sw = Math.sin(a * 1 + r * 3.2) > 0 ? A : B;
      col.push(sw.r, sw.g, sw.b);
    }
    const g = mergeParts([part(stick, '#ffffff', [0, 2, 0]), { geo: disc, color: new THREE.Color('#fff'), matrix: new THREE.Matrix4().makeTranslation(0, 4.9, 0) },
      part(face, '#ffffff', [0, 4.9, 0.27]), part(face, '#ffffff', [0, 4.9, -0.27], [0, Math.PI, 0]), part(new THREE.TorusGeometry(1.68, 0.2, 8, 40), c1, [0, 4.9, 0]),
      part(new THREE.TorusGeometry(0.34, 0.12, 6, 14).rotateY(1.57), c2, [-0.4, 3.0, 0.1], [0, 0.4, 0.3]), part(new THREE.TorusGeometry(0.34, 0.12, 6, 14).rotateY(1.57), c2, [0.4, 3.0, 0.1], [0, -0.4, -0.3])]);
    const ca = g.attributes.color, ps = g.attributes.position;
    // swirl on both flat faces
    const v0 = stick.attributes.position.count + p.count, v1 = v0 + face.attributes.position.count * 2;
    for (let i = v0; i < v1; i++) {
      const x = ps.getX(i), y = ps.getY(i) - 4.9, sw = Math.sin(Math.atan2(y, x) * 3 + Math.hypot(x, y) * 3.4) > 0 ? A : B;
      ca.setXYZ(i, sw.r, sw.g, sw.b);
    }
    return g;
  };
  // candy canes: a striped tube bent into a hook
  const cane = (() => {
    const path = new THREE.CurvePath();
    path.add(new THREE.LineCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 5, 0)));
    const arc = new THREE.EllipseCurve(1.1, 5, 1.1, 1.1, Math.PI, 0, true);
    const arcPts = arc.getPoints(14).map((v) => new THREE.Vector3(v.x, v.y, 0));
    path.add(new THREE.CatmullRomCurve3(arcPts));
    const tube = new THREE.TubeGeometry(path, 36, 0.34, 8, false);
    const col = [], uv = tube.attributes.uv;
    const red = new THREE.Color('#e8213a'), wht = new THREE.Color('#ffffff');
    for (let i = 0; i < uv.count; i++) { const s = (uv.getX(i) * 12 + uv.getY(i)) % 1 < 0.5 ? red : wht; col.push(s.r, s.g, s.b); }
    tube.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    tube.deleteAttribute('uv');
    return tube;
  })();
  const gumdrop = (() => {
    const g = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    g.scale(1, 1.2, 1);
    return g;
  })();
  const geos = {
    lollyA: lolly('#ff4f9a', '#ffffff'), lollyB: lolly('#7a5cff', '#ffe14d'), lollyC: lolly('#3fd1a8', '#ffffff'),
  };
  const lists = { lollyA: [], lollyB: [], lollyC: [], cottonPink: [], cottonBlue: [] };
  addTrees(W, lists, [['lollyA', 50, 14, 60, 0.9, 1.4], ['lollyB', 45, 14, 60, 0.9, 1.4], ['lollyC', 40, 14, 60, 0.9, 1.4],
    ['cottonPink', 110, 18, 120, 1.0, 1.8], ['cottonBlue', 90, 18, 120, 1.0, 1.8]]);
  forestRing(W, lists, ['cottonPink', 'cottonBlue'], 200);
  const treeMat = addWind(vcMat({ roughness: 0.22, envMapIntensity: 1.3 }), 0.02, 2.5, 1.3);
  for (const k of Object.keys(lists)) if (geos[k]) instanced(geos[k], treeMat, lists[k], { chunk: 200 }); else W.plant(k, lists[k]);
  butterflies(W, 40, ['#ffffff', '#ff6fb0', '#8fd8ff', '#ffe14d'], '#ff9fe0');
  instanced(cane, vcMat({ roughness: 0.3 }), W.scatter(60, 12.5, 40, 1.5, (x, z, y) => ({ x, y: y - 0.2, z, ry: R.range(0, 6.28), s: R.range(0.8, 1.4) })), { chunk: 200 });
  const gcols = ['#ff4b5c', '#ffd23f', '#3fb8ff', '#59d65a', '#ff7ad9', '#a066ff', '#ff9a3c'].map(C);
  instanced(gumdrop, new THREE.MeshPhysicalMaterial({ roughness: 0.25, clearcoat: 0.6, transmission: 0, sheen: 1, sheenColor: new THREE.Color('#ffffff') }),
    W.scatter(150, 12, 45, 1, (x, z, y) => ({ x, y: y - 0.1, z, ry: R.range(0, 6), s: R.range(0.5, 1.3), c: R.pick(gcols) })), { chunk: 200 });
  // peppermint rocks
  const mint = new THREE.CylinderGeometry(1, 1, 0.5, 20);
  const mc = [], mp = mint.attributes.position;
  for (let i = 0; i < mp.count; i++) {
    const a = Math.atan2(mp.getZ(i), mp.getX(i));
    const s = Math.floor(((a + Math.PI) / (Math.PI * 2)) * 8) % 2 ? new THREE.Color('#e8213a') : new THREE.Color('#ffffff');
    mc.push(s.r, s.g, s.b);
  }
  mint.setAttribute('color', new THREE.Float32BufferAttribute(mc, 3));
  instanced(mint, vcMat({ roughness: 0.3 }), W.scatter(50, 13, 60, 2, (x, z, y) => ({ x, y: y + 0.3, z, rx: R.range(-0.3, 0.3), ry: R.range(0, 6), rz: R.range(1.2, 1.5), s: R.range(0.7, 1.5) })), { chunk: 200 });
  flowers(W, ['#ff5d8f', '#ffe14d', '#ffffff', '#b07bff', '#7be0c3'], 90, [1.8, 2.8]);
  tufts(W, ['#7be0c3', '#ff9fd2', '#ffe14d'], 1200);

  // cupcake houses
  const cup = (frost, cherry = true) => {
    const ridges = [];
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      ridges.push(part(roundedBox(0.5, 3.4, 0.5, 0.2), k % 2 ? '#e3a857' : '#d18f3e', [Math.cos(a) * 3.0, 1.7, Math.sin(a) * 3.0], [0, -a, 0.12 * 0]));
    }
    const ps = [
      part(new THREE.CylinderGeometry(3.3, 2.8, 3.4, 24), '#e3a857', [0, 1.7, 0]), ...ridges,
      part(new THREE.TorusGeometry(2.9, 1.0, 12, 30).rotateX(Math.PI / 2), frost, [0, 3.7, 0]),
      part(new THREE.TorusGeometry(2.0, 0.9, 12, 26).rotateX(Math.PI / 2), frost, [0, 4.8, 0]),
      part(new THREE.TorusGeometry(1.0, 0.75, 12, 22).rotateX(Math.PI / 2), frost, [0, 5.8, 0]),
      part(sph, frost, [0, 6.5, 0], [0, 0, 0], 0.8),
      part(roundedBox(1.3, 2.0, 0.3, 0.12), '#8b4a2b', [0, 1.0, 3.15]),
      part(roundedBox(0.9, 0.9, 0.2, 0.1), '#bfe9ff', [-1.6, 2.2, 2.75], [0, -0.5, 0]),
      part(roundedBox(0.9, 0.9, 0.2, 0.1), '#bfe9ff', [1.6, 2.2, 2.75], [0, 0.5, 0]),
    ];
    if (cherry) ps.push(part(sph, '#e8213a', [0, 7.5, 0], [0, 0, 0], 0.55), part(new THREE.CylinderGeometry(0.05, 0.05, 0.8, 4), '#3f9a35', [0.2, 8.1, 0], [0, 0, 0.4]));
    return mergeParts(ps);
  };
  const cupGeos = [cup('#ffd1ec'), cup('#fff4c7'), cup('#c8f5e1'), cup('#e4d4ff')];
  for (let k = 0; k < 10; k++) {
    const sp = landmark(5, { inner: k < 3, minTrack: 22, maxTrack: 60 }); if (!sp) continue;
    const m = add(new THREE.Mesh(cupGeos[k % cupGeos.length], vcMat({ roughness: 0.45 })));
    m.position.set(sp[0], heightAt(sp[0], sp[1]) - 0.2, sp[1]);
    faceTrack(m, sp[0], sp[1]);
    m.castShadow = m.receiveShadow = true;
  }
  // giant donuts standing on their edge
  const donut = mergeParts([
    part(new THREE.TorusGeometry(2.4, 1.1, 14, 30), '#e3a857'),
    part(new THREE.TorusGeometry(2.4, 1.0, 14, 30, Math.PI * 2), '#ff7ab8', [0, 0, 0.35], [0, 0, 0], [1.02, 1.02, 0.8]),
    ...Array.from({ length: 18 }, (_, k) => {
      const a = (k / 18) * Math.PI * 2, r = 2.4 + Math.sin(k * 3.7) * 0.6;
      return part(roundedBox(0.12, 0.42, 0.12, 0.05), ['#ffffff', '#ffe14d', '#4fc3ff', '#7bd35a'][k % 4], [Math.cos(a) * r, Math.sin(a) * r, 1.15], [0, 0, a * 3]);
    }),
  ]);
  for (let k = 0; k < 6; k++) {
    const sp = landmark(4, { minTrack: 16, maxTrack: 40 }); if (!sp) continue;
    const m = add(new THREE.Mesh(donut, vcMat({ roughness: 0.4 })));
    m.position.set(sp[0], heightAt(sp[0], sp[1]) + 3.2, sp[1]);
    faceTrack(m, sp[0], sp[1]);
    m.castShadow = true;
  }
  // the big birthday cake with glowing candles
  const ck = landmark(12, { inner: true, minTrack: 28, maxTrack: 90 });
  if (ck) {
    const g = new THREE.Group();
    g.position.set(ck[0], heightAt(ck[0], ck[1]) - 0.3, ck[1]);
    const tiers = [[9, 4, '#ffd1ec'], [6.5, 3.5, '#fff4c7'], [4, 3, '#c8f5e1']];
    const ps = [];
    let y = 0;
    for (const [r, h, col] of tiers) {
      ps.push(part(new THREE.CylinderGeometry(r, r, h, 36), col, [0, y + h / 2, 0]));
      ps.push(part(new THREE.TorusGeometry(r, 0.45, 8, 40).rotateX(Math.PI / 2), '#ffffff', [0, y + h, 0]));
      for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; ps.push(part(sph, '#ff4f9a', [Math.cos(a) * r, y + h - 0.2, Math.sin(a) * r], [0, 0, 0], 0.35)); }
      y += h;
    }
    const candles = [];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const x = Math.cos(a) * 2.2, z = Math.sin(a) * 2.2;
      ps.push(part(new THREE.CylinderGeometry(0.25, 0.25, 2.2, 10), ['#ff4b5c', '#3fb8ff', '#ffd23f', '#59d65a', '#a066ff'][k], [x, y + 1.1, z]));
      candles.push([x, y + 2.6, z]);
    }
    const cake = new THREE.Mesh(mergeParts(ps), vcMat({ roughness: 0.5 }));
    cake.castShadow = cake.receiveShadow = true;
    g.add(cake);
    const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb347').multiplyScalar(4), toneMapped: false });
    const flames = candles.map(([x, fy, z]) => { const f = new THREE.Mesh(sph, flameMat); f.position.set(x, fy, z); f.scale.set(0.22, 0.4, 0.22); g.add(f); return f; });
    W.updaters.push((dt, t) => flames.forEach((f, k) => { f.scale.y = 0.38 + Math.sin(t * 13 + k) * 0.06; }));
    add(g);
  }
  // floating sprinkle donuts in the chocolate lake
  const smallDonut = mergeParts([
    part(new THREE.TorusGeometry(0.8, 0.38, 10, 20).rotateX(Math.PI / 2), '#e3a857'),
    part(new THREE.TorusGeometry(0.8, 0.34, 10, 20).rotateX(Math.PI / 2), '#ff9fd2', [0, 0.12, 0]),
  ]);
  lakeLife(W, smallDonut, 8, -0.9, 1.2, true);
}

// ------------------------------------------------------------------ SNOWY PEAKS
function decorateSnow(W) {
  const { R, part, mergeParts, roundedBox, instanced, vcMat, heightAt, landmark, faceTrack, add, addWind } = W;
  const sph = new THREE.SphereGeometry(1, 12, 9);
  const cone = new THREE.ConeGeometry(1, 1, 9);
  const lists = { snowpine: [], frosty: [] };
  addTrees(W, lists, [['snowpine', 240, 15, 140, 1.0, 2.0], ['frosty', 70, 15, 60, 0.9, 1.4]]);
  forestRing(W, lists, ['snowpine', 'snowpine'], 300);
  for (const k of Object.keys(lists)) W.plant(k, lists[k]);
  boulders(W, 50, '#8390a8', '#f6faff');
  // snow mounds
  instanced(sph, new THREE.MeshStandardMaterial({ color: '#f3f8ff', roughness: 0.9 }),
    W.scatter(150, 12.5, 50, 1, (x, z, y) => ({ x, y: y - 0.3, z, ry: R.range(0, 6), s: [R.range(1, 2.4), R.range(0.5, 1), R.range(1, 2.4)] })), { chunk: 200 });
  // glowing ice crystals
  const crystalMat = new THREE.MeshPhysicalMaterial({ color: '#9fe3ff', roughness: 0.05, metalness: 0.1, clearcoat: 1, emissive: '#3fb8ff', emissiveIntensity: 0.6, flatShading: true });
  instanced(new THREE.OctahedronGeometry(1, 0), crystalMat,
    W.scatter(50, 13, 50, 1.5, (x, z, y) => ({ x, y: y + 0.8, z, rx: R.range(-0.3, 0.3), ry: R.range(0, 6), s: [R.range(0.5, 0.9), R.range(1.2, 2.4), R.range(0.5, 0.9)] })), { chunk: 200 });
  // snowmen by the road
  const snowman = mergeParts([
    part(sph, '#ffffff', [0, 1.1, 0], [0, 0, 0], 1.2), part(sph, '#ffffff', [0, 2.7, 0], [0, 0, 0], 0.85), part(sph, '#ffffff', [0, 3.9, 0], [0, 0, 0], 0.62),
    part(new THREE.ConeGeometry(0.12, 0.7, 8).rotateX(Math.PI / 2), '#ff7a1c', [0, 3.9, 0.85]),
    part(sph, '#1d1d22', [-0.22, 4.1, 0.52], [0, 0, 0], 0.08), part(sph, '#1d1d22', [0.22, 4.1, 0.52], [0, 0, 0], 0.08),
    ...[-0.3, -0.12, 0.08, 0.26].map((x, k) => part(sph, '#1d1d22', [x, 3.68 - Math.abs(x) * 0.25 + (k === 1 || k === 2 ? -0.05 : 0), 0.55], [0, 0, 0], 0.05)),
    part(sph, '#1d1d22', [0, 2.9, 0.83], [0, 0, 0], 0.1), part(sph, '#1d1d22', [0, 2.5, 0.84], [0, 0, 0], 0.1),
    part(new THREE.TorusGeometry(0.62, 0.18, 8, 20).rotateX(Math.PI / 2), '#e8213a', [0, 3.35, 0]),
    part(roundedBox(0.3, 0.9, 0.12, 0.05), '#e8213a', [0.35, 2.95, 0.55], [0.1, 0, 0.2]),
    part(new THREE.CylinderGeometry(0.62, 0.62, 0.1, 18), '#1d1d22', [0, 4.42, 0]),
    part(new THREE.CylinderGeometry(0.42, 0.42, 0.75, 18), '#1d1d22', [0, 4.8, 0]),
    part(new THREE.CylinderGeometry(0.045, 0.03, 1.6, 5), '#6b4a32', [1.2, 2.9, 0], [0, 0, -1.0]),
    part(new THREE.CylinderGeometry(0.045, 0.03, 1.6, 5), '#6b4a32', [-1.2, 2.9, 0], [0, 0, 1.0]),
  ]);
  const sm = [];
  for (let k = 0; k < 16; k++) {
    const sp = W.randSpot(12.5, 22, 2); if (!sp) continue;
    const o = { x: sp[0], y: heightAt(sp[0], sp[1]) - 0.2, z: sp[1], s: R.range(1.0, 1.5) };
    const q = W.track.nearest(sp[0], sp[1]);
    o.ry = Math.atan2(W.track.px[q] - sp[0], W.track.pz[q] - sp[1]);
    sm.push(o);
  }
  instanced(snowman, vcMat({ roughness: 0.7 }), sm);
  // igloos
  const igloo = (() => {
    const dome = new THREE.SphereGeometry(4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = dome.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i));
      const row = Math.floor(y / 0.8), brick = Math.floor((a + Math.PI) * 4 + row * 0.5);
      const c = (Math.abs(y % 0.8) < 0.08 || brick % 2 === 0 && Math.abs(((a + Math.PI) * 4 + row * 0.5) % 1) < 0.08) ? new THREE.Color('#cfe2f6') : new THREE.Color('#f8fbff');
      col.push(c.r, c.g, c.b);
    }
    dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const g = mergeParts([{ geo: dome, color: new THREE.Color('#fff'), matrix: null },
      part(new THREE.CylinderGeometry(1.4, 1.4, 2.6, 16, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2), '#f3f8ff', [0, 0, 4.0], [0, 0, 0], 1),
      part(roundedBox(1.6, 1.6, 0.2, 0.3), '#3b5f8a', [0, 0.8, 5.3])]);
    const ca = g.attributes.color;
    for (let i = 0; i < p.count; i++) ca.setXYZ(i, col[i * 3], col[i * 3 + 1], col[i * 3 + 2]);
    dome.dispose();
    return g;
  })();
  for (let k = 0; k < 6; k++) {
    const sp = landmark(6, { minTrack: 20, maxTrack: 55 }); if (!sp) continue;
    const m = add(new THREE.Mesh(igloo, vcMat({ roughness: 0.7 })));
    m.position.set(sp[0], heightAt(sp[0], sp[1]) - 0.3, sp[1]);
    faceTrack(m, sp[0], sp[1]);
    m.castShadow = m.receiveShadow = true;
  }
  // chalets with twinkling fairy lights
  const pr = prism();
  const chalet = mergeParts([
    part(roundedBox(6, 4, 5.4, 0.15), '#a0663a', [0, 2, 0]),
    part(pr, '#a0663a', [0, 3.9, 0], [0, 0, 0], [5.9, 2.6, 2.8]), part(pr, '#7a4a2a', [0, 3.95, 0], [0, 0, 0], [7.0, 2.8, 3.5]), part(pr, '#f8fbff', [0, 4.2, 0], [0, 0, 0], [6.9, 2.95, 3.4]),
    part(roundedBox(1.3, 2.3, 0.2, 0.1), '#5a3519', [0, 1.15, 2.75]),
    part(roundedBox(1.5, 1.5, 0.12, 0.06), '#ffffff', [-1.9, 2.4, 2.72]), part(roundedBox(1.5, 1.5, 0.12, 0.06), '#ffffff', [1.9, 2.4, 2.72]),
    part(roundedBox(0.8, 2, 0.8, 0.1), '#7a7f8c', [1.6, 6.2, -0.8]),
  ]);
  const chaletPanes = mergeParts([-1.9, 1.9].flatMap((x) => [-0.29, 0.29].flatMap((a) => [-0.29, 0.29].map((b) => part(roundedBox(0.5, 0.5, 0.2, 0.05), '#fff', [x + a, 2.4 + b, 2.74])))));
  const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc66b').multiplyScalar(W.night ? 2.8 : 1.3), toneMapped: false });
  const lightPts = [];
  const lcols = ['#ff4b5c', '#ffd23f', '#3fb8ff', '#59d65a', '#ff7ad9'].map((h) => new THREE.Color(h).multiplyScalar(4));
  for (let k = 0; k < 10; k++) {
    const sp = landmark(5, { inner: k < 3, minTrack: 22, maxTrack: 60 }); if (!sp) continue;
    const m = add(new THREE.Mesh(chalet, vcMat({ roughness: 0.7 })));
    m.add(new THREE.Mesh(chaletPanes, warm));
    m.position.set(sp[0], heightAt(sp[0], sp[1]) - 0.2, sp[1]);
    faceTrack(m, sp[0], sp[1]);
    m.castShadow = m.receiveShadow = true;
    m.updateMatrixWorld();
    for (let j = 0; j < 14; j++) {
      const t = j / 13, x = -3.2 + t * 6.4;
      const v = new THREE.Vector3(x, 4.15 - Math.sin(t * Math.PI * 4) * 0.12, 2.95);
      v.applyMatrix4(m.matrixWorld);
      lightPts.push({ x: v.x, y: v.y, z: v.z, c: lcols[j % lcols.length] });
    }
  }
  if (lightPts.length) {
    const lm = add(new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), lightPts.length));
    const o = new THREE.Object3D();
    lightPts.forEach((p, k) => { o.position.set(p.x, p.y, p.z); o.updateMatrix(); lm.setMatrixAt(k, o.matrix); lm.setColorAt(k, p.c); });
    const tc = new THREE.Color();
    W.updaters.push((dt, t) => {
      lightPts.forEach((p, k) => lm.setColorAt(k, tc.copy(p.c).multiplyScalar(Math.sin(t * 3 + k * 1.7) > -0.3 ? 1 : 0.15)));
      lm.instanceColor.needsUpdate = true;
    });
  }
  // the giant tree with ornaments and a star on top
  const xt = landmark(10, { inner: true, minTrack: 26, maxTrack: 90 });
  if (xt) {
    const g = new THREE.Group();
    g.position.set(xt[0], heightAt(xt[0], xt[1]) - 0.3, xt[1]);
    const big = new THREE.Mesh(mergeParts([
      part(new THREE.CylinderGeometry(0.9, 1.2, 4, 10), '#6b4a32', [0, 2, 0]),
      part(cone, '#2c7a52', [0, 7, 0], [0, 0, 0], [8, 8, 8]),
      part(cone, '#317f57', [0, 11.5, 0], [0, 0, 0], [6.2, 7, 6.2]),
      part(cone, '#378a5e', [0, 15.5, 0], [0, 0, 0], [4.4, 6, 4.4]),
      part(cone, '#3f9466', [0, 19, 0], [0, 0, 0], [2.6, 5, 2.6]),
    ]), vcMat({ roughness: 0.8 }));
    big.castShadow = big.receiveShadow = true;
    g.add(big);
    const orn = [];
    for (let k = 0; k < 60; k++) {
      const y = 4 + (k / 60) * 15.5, r = (1 - (y - 3) / 19) * 7.6 + 0.2, a = k * 2.39;
      orn.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r, c: lcols[k % lcols.length] });
    }
    const om = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), orn.length);
    const o = new THREE.Object3D();
    orn.forEach((p, k) => { o.position.set(p.x, p.y, p.z); o.updateMatrix(); om.setMatrixAt(k, o.matrix); om.setColorAt(k, p.c); });
    g.add(om);
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.7 : 1.6, a = (i / 10) * Math.PI * 2 + Math.PI / 2; i ? starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r) : starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const topStar = new THREE.Mesh(new THREE.ExtrudeGeometry(starShape, { depth: 0.4, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.15 }),
      new THREE.MeshStandardMaterial({ color: '#ffd21f', emissive: '#ffc400', emissiveIntensity: 3.5 }));
    topStar.position.set(0, 22.6, -0.2);
    g.add(topStar);
    const tc = new THREE.Color();
    W.updaters.push((dt, t) => {
      topStar.rotation.y = t * 0.8;
      orn.forEach((p, k) => om.setColorAt(k, tc.copy(p.c).multiplyScalar(0.5 + 0.5 * Math.max(0, Math.sin(t * 2.5 + k)))));
      om.instanceColor.needsUpdate = true;
    });
    add(g);
  }
  // penguins sliding round the frozen lake
  lakeLife(W, mergeParts([
    part(sph, '#1d1f2b', [0, 0.9, 0], [0, 0, 0], [0.55, 0.85, 0.5]),
    part(sph, '#ffffff', [0, 0.85, 0.22], [0, 0, 0], [0.42, 0.7, 0.35]),
    part(sph, '#1d1f2b', [0, 1.75, 0.02], [0, 0, 0], 0.38),
    part(sph, '#ffffff', [-0.13, 1.8, 0.3], [0, 0, 0], 0.1), part(sph, '#ffffff', [0.13, 1.8, 0.3], [0, 0, 0], 0.1),
    part(sph, '#111111', [-0.13, 1.8, 0.38], [0, 0, 0], 0.05), part(sph, '#111111', [0.13, 1.8, 0.38], [0, 0, 0], 0.05),
    part(new THREE.ConeGeometry(0.1, 0.3, 8).rotateX(Math.PI / 2), '#ff9a1c', [0, 1.68, 0.45]),
    part(sph, '#ff9a1c', [-0.2, 0.08, 0.15], [0, 0, 0], [0.18, 0.06, 0.25]), part(sph, '#ff9a1c', [0.2, 0.08, 0.15], [0, 0, 0], [0.18, 0.06, 0.25]),
    part(sph, '#1d1f2b', [-0.55, 1.0, 0], [0, 0, 0.4], [0.12, 0.45, 0.25]), part(sph, '#1d1f2b', [0.55, 1.0, 0], [0, 0, -0.4], [0.12, 0.45, 0.25]),
  ]), 9, -0.95, 1.3);
}

// ------------------------------------------------------------------ STARRY SPACE
function decorateSpace(W) {
  const { R, part, mergeParts, instanced, vcMat, add, track, cx, cz, avgR, updaters, trackDist } = W;
  const sph = new THREE.SphereGeometry(1, 16, 12);
  const glow = (h, k = 3) => new THREE.MeshBasicMaterial({ color: new THREE.Color(h).multiplyScalar(k), toneMapped: false });
  const yAt = (x, z) => { const i = track.nearest(x, z); return track.py[i]; };

  // floating asteroids of all sizes
  const rocks = [];
  for (let k = 0; k < 260; k++) {
    const a = R.range(0, Math.PI * 2), r = R.range(avgR * 0.15, avgR * 3);
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    const d = trackDist(x, z);
    const y = R.range(-45, 55);
    const s = R.next() < 0.08 ? R.range(8, 16) : R.range(0.8, 4.5);
    if (d < 14 + s && Math.abs(y) < 25) continue;
    rocks.push({ x, y, z, rx: R.range(0, 3), ry: R.range(0, 6), s: [s * R.range(0.8, 1.3), s, s * R.range(0.8, 1.2)], c: new THREE.Color().setHSL(R.range(0.68, 0.78), 0.18, R.range(0.42, 0.62)) });
  }
  instanced(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), rocks, { chunk: 250 });

  // glowing crystals near the road
  const crys = [];
  for (let k = 0; k < 70; k++) {
    const sp = W.randSpot(12, 40, 1); if (!sp) continue;
    crys.push({ x: sp[0], y: yAt(sp[0], sp[1]) + R.range(-6, 3), z: sp[1], rx: R.range(-0.4, 0.4), ry: R.range(0, 6), s: [R.range(0.5, 1), R.range(1.5, 3), R.range(0.5, 1)], c: new THREE.Color(R.pick(['#ff4fd8', '#3fe0ff', '#ffd23f', '#7cff6b'])) });
  }
  instanced(new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.1, flatShading: true, emissive: '#ffffff', emissiveIntensity: 0.55 }), crys);

  // planets
  const planet = (r, cols, bands, x, y, z, ring) => {
    const g = new THREE.SphereGeometry(r, 48, 32);
    const p = g.attributes.position, col = [];
    const C = cols.map((h) => new THREE.Color(h)), tmp = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const lat = p.getY(i) / r;
      const t = (Math.sin(lat * bands + Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 3) * 0.3) + 1) / 2;
      tmp.copy(C[0]).lerp(C[1], t).lerp(C[2], Math.max(0, Math.sin(lat * bands * 0.5)) * 0.4);
      col.push(tmp.r, tmp.g, tmp.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, fog: false, emissive: C[0], emissiveIntensity: 0.18 })));
    m.position.set(cx + x, y, cz + z);
    if (ring) {
      const rg = new THREE.RingGeometry(r * 1.35, r * 2.25, 120, 6);
      const rp = rg.attributes.position, rc = [];
      for (let i = 0; i < rp.count; i++) {
        const d = Math.hypot(rp.getX(i), rp.getY(i)) / r;
        tmp.copy(C[2]).lerp(C[1], (Math.sin(d * 14) + 1) / 2);
        rc.push(tmp.r, tmp.g, tmp.b);
      }
      rg.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3));
      const rm = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.85, fog: false, emissive: C[1], emissiveIntensity: 0.2 }));
      rm.rotation.x = -Math.PI / 2 + 0.35; rm.rotation.y = 0.3;
      m.add(rm);
    }
    updaters.push((dt) => { m.rotation.y += dt * 0.02; });
    return m;
  };
  planet(150, ['#ffb36b', '#ff7ab8', '#ffe6b0'], 9, -650, 170, -720, true);
  planet(75, ['#3fb8ff', '#59d65a', '#ffffff'], 4, 720, 280, -260, false);
  const moon = planet(55, ['#d9d6ea', '#b9b4d0', '#ffffff'], 2, 320, 400, 680, false);
  for (let k = 0; k < 14; k++) {
    const u = R.range(-0.8, 0.8), a = R.range(0, 6.28), rr = Math.sqrt(1 - u * u);
    const c = new THREE.Mesh(sph, new THREE.MeshStandardMaterial({ color: '#9f9ab8', roughness: 1, fog: false }));
    c.position.set(Math.cos(a) * rr * 53, u * 53, Math.sin(a) * rr * 53);
    c.scale.setScalar(R.range(4, 10)); c.scale.y *= 0.35;
    c.lookAt(0, 0, 0); c.rotateX(Math.PI / 2);
    moon.add(c);
  }

  // friendly UFOs with aliens and tractor beams
  const ufoGeo = mergeParts([
    part(sph, '#c9d3e8', [0, 0, 0], [0, 0, 0], [3.4, 0.7, 3.4]),
    part(new THREE.TorusGeometry(3.2, 0.22, 8, 40).rotateX(Math.PI / 2), '#8a5cff', [0, -0.05, 0]),
    part(sph, '#3fd16a', [0, 0.9, 0], [0, 0, 0], [0.9, 0.85, 0.9]),
    part(sph, '#ffffff', [-0.32, 1.1, 0.68], [0, 0, 0], 0.24), part(sph, '#ffffff', [0.32, 1.1, 0.68], [0, 0, 0], 0.24),
    part(sph, '#111122', [-0.32, 1.1, 0.86], [0, 0, 0], 0.12), part(sph, '#111122', [0.32, 1.1, 0.86], [0, 0, 0], 0.12),
    part(new THREE.CylinderGeometry(0.04, 0.04, 0.7, 5), '#3fd16a', [-0.35, 1.9, 0], [0, 0, 0.3]),
    part(new THREE.CylinderGeometry(0.04, 0.04, 0.7, 5), '#3fd16a', [0.35, 1.9, 0], [0, 0, -0.3]),
    part(sph, '#ffd23f', [-0.47, 2.25, 0], [0, 0, 0], 0.14), part(sph, '#ffd23f', [0.47, 2.25, 0], [0, 0, 0], 0.14),
  ]);
  const domeMat = new THREE.MeshPhysicalMaterial({ color: '#bfeaff', roughness: 0.05, transparent: true, opacity: 0.3, depthWrite: false });
  const beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#7fffd4').multiplyScalar(1.5), transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide });
  for (let k = 0; k < 4; k++) {
    const s0 = (k / 4) * track.length + 60;
    const side = k % 2 ? 1 : -1;
    const g = new THREE.Group();
    g.add(new THREE.Mesh(ufoGeo, vcMat({ roughness: 0.3, metalness: 0.3 })));
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.5, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
    dome.position.y = 0.3; g.add(dome);
    const lights = [];
    for (let j = 0; j < 10; j++) {
      const a = (j / 10) * Math.PI * 2;
      const l = new THREE.Mesh(sph, glow(['#ff4fd8', '#3fe0ff', '#ffd23f'][j % 3]));
      l.position.set(Math.cos(a) * 3.0, -0.25, Math.sin(a) * 3.0); l.scale.setScalar(0.2);
      g.add(l); lights.push(l);
    }
    const beam = new THREE.Mesh(new THREE.ConeGeometry(3.2, 12, 24, 1, true).translate(0, -6, 0), beamMat);
    beam.position.y = -0.4; g.add(beam);
    add(g);
    const base = track.pointAt(s0, side * 22, {});
    const ph = R.range(0, 6);
    updaters.push((dt, t) => {
      g.position.set(base.x + Math.sin(t * 0.3 + ph) * 6, base.y + 11 + Math.sin(t * 1.2 + ph) * 1.2, base.z + Math.cos(t * 0.3 + ph) * 6);
      g.rotation.y = t * 0.8;
      lights.forEach((l, j) => l.scale.setScalar(0.14 + 0.1 * Math.max(0, Math.sin(t * 6 + j))));
    });
  }

  // rockets that blast off now and then
  const rocketGeo = mergeParts([
    part(new THREE.CylinderGeometry(1.1, 1.1, 7, 20), '#f4f6ff', [0, 3.5, 0]),
    part(new THREE.ConeGeometry(1.1, 2.6, 20), '#ff3b4e', [0, 8.3, 0]),
    part(new THREE.TorusGeometry(1.12, 0.12, 8, 24).rotateX(Math.PI / 2), '#3f6bff', [0, 6.2, 0]),
    part(new THREE.CylinderGeometry(0.35, 0.35, 0.1, 16).rotateX(Math.PI / 2), '#3fb8ff', [0, 5, 1.1]),
    ...[0, 1, 2, 3].map((k) => part(W.roundedBox(0.2, 2.2, 1.4, 0.06), '#ff3b4e', [Math.cos((k * Math.PI) / 2) * 1.5, 1.0, Math.sin((k * Math.PI) / 2) * 1.5], [0, -(k * Math.PI) / 2, 0])),
  ]);
  const padGeo = mergeParts([
    part(new THREE.DodecahedronGeometry(1, 0), '#6d6488', [0, -2.4, 0], [0, 0, 0], [5, 2.6, 5]),
    part(new THREE.CylinderGeometry(3, 3, 0.4, 24), '#d9d6ea', [0, -0.2, 0]),
  ]);
  for (let k = 0; k < 3; k++) {
    const sp = W.landmark(6, { minTrack: 24, maxTrack: 50 }); if (!sp) continue;
    const y0 = yAt(sp[0], sp[1]) - 2;
    const pad = add(new THREE.Mesh(padGeo, vcMat({ roughness: 0.8, flatShading: true })));
    pad.position.set(sp[0], y0, sp[1]);
    const rocket = add(new THREE.Mesh(rocketGeo, vcMat({ roughness: 0.3 })));
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.8, 4, 16).rotateX(Math.PI), glow('#ffb347', 4));
    flame.position.y = -2; rocket.add(flame);
    let t0 = R.range(2, 10), phase = 0, y = 0, v = 0;
    updaters.push((dt, t) => {
      t0 -= dt;
      if (phase === 0 && t0 < 0) { phase = 1; t0 = 1.2; }
      else if (phase === 1 && t0 < 0) { phase = 2; v = 2; }
      else if (phase === 2) { v += dt * 18; y += v * dt; if (y > 260) { phase = 0; y = 0; v = 0; t0 = R.range(8, 14); } }
      flame.visible = phase > 0;
      flame.scale.set(1, phase === 1 ? 0.4 + Math.random() * 0.2 : 0.9 + Math.random() * 0.3, 1);
      const shake = phase === 1 ? (Math.random() - 0.5) * 0.12 : 0;
      rocket.position.set(sp[0] + shake, y0 + y, sp[1]);
    });
  }

  // satellites circling high above
  const satGeo = mergeParts([
    part(W.roundedBox(1.6, 1.6, 2.2, 0.2), '#e6e9ee'),
    part(W.roundedBox(4.5, 0.08, 1.6, 0.04), '#2f6bff', [3.2, 0, 0]),
    part(W.roundedBox(4.5, 0.08, 1.6, 0.04), '#2f6bff', [-3.2, 0, 0]),
    part(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 5), '#cccccc', [0, 1.4, 0]),
    part(sph, '#ff4fd8', [0, 2.2, 0], [0, 0, 0], 0.25),
  ]);
  for (let k = 0; k < 2; k++) {
    const m = add(new THREE.Mesh(satGeo, vcMat({ roughness: 0.3, metalness: 0.5 })));
    const r = avgR * (1.1 + k * 0.5), h = 70 + k * 30, sp = 0.05 + k * 0.03;
    updaters.push((dt, t) => { const a = t * sp + k * 3; m.position.set(cx + Math.cos(a) * r, h, cz + Math.sin(a) * r); m.rotation.set(t * 0.2, a, 0.3); });
  }

  // little aliens waving from rocks by the road
  const alien = mergeParts([
    part(new THREE.DodecahedronGeometry(1, 0), '#7a6f9a', [0, -0.9, 0], [0, 0, 0], [1.7, 0.9, 1.7]),
    part(sph, '#4fe06a', [0, 0.6, 0], [0, 0, 0], [0.7, 0.85, 0.7]),
    part(sph, '#ffffff', [-0.25, 0.9, 0.55], [0, 0, 0], 0.2), part(sph, '#ffffff', [0.25, 0.9, 0.55], [0, 0, 0], 0.2),
    part(sph, '#151520', [-0.25, 0.9, 0.72], [0, 0, 0], 0.1), part(sph, '#151520', [0.25, 0.9, 0.72], [0, 0, 0], 0.1),
    part(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 5), '#4fe06a', [-0.25, 1.65, 0], [0, 0, 0.3]),
    part(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 5), '#4fe06a', [0.25, 1.65, 0], [0, 0, -0.3]),
    part(sph, '#ff4fd8', [-0.35, 1.95, 0], [0, 0, 0], 0.13), part(sph, '#ff4fd8', [0.35, 1.95, 0], [0, 0, 0], 0.13),
    part(new THREE.CylinderGeometry(0.1, 0.1, 0.7, 6), '#4fe06a', [0.75, 0.9, 0.1], [0, 0, -0.9]),
  ]);
  const aliens = [];
  for (let k = 0; k < 18; k++) {
    const sp = W.randSpot(13, 24, 2); if (!sp) continue;
    const q = track.nearest(sp[0], sp[1]);
    aliens.push({ x: sp[0], y: track.py[q] + R.range(-0.5, 2.5), z: sp[1], ry: Math.atan2(track.px[q] - sp[0], track.pz[q] - sp[1]), ph: R.range(0, 6), s: R.range(1.1, 1.5) });
  }
  const am = add(new THREE.InstancedMesh(alien, vcMat({ roughness: 0.4 }), aliens.length));
  am.castShadow = true;
  const o = new THREE.Object3D();
  updaters.push((dt, t) => {
    aliens.forEach((a, k) => {
      o.position.set(a.x, a.y + Math.sin(t * 1.4 + a.ph) * 0.4, a.z);
      o.rotation.set(0, a.ry, Math.sin(t * 5 + a.ph) * 0.08);
      o.scale.setScalar(a.s); o.updateMatrix(); am.setMatrixAt(k, o.matrix);
    });
    am.instanceMatrix.needsUpdate = true;
  });

  // shooting stars
  const streakMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(4), toneMapped: false, transparent: true, opacity: 0.9, fog: false });
  for (let k = 0; k < 3; k++) {
    const m = add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 40), streakMat));
    let life = R.range(0, 4), dir = new THREE.Vector3(), from = new THREE.Vector3();
    updaters.push((dt) => {
      life -= dt;
      if (life < 0) {
        life = R.range(2.5, 6);
        const a = R.range(0, 6.28);
        from.set(cx + Math.cos(a) * 500, R.range(150, 320), cz + Math.sin(a) * 500);
        dir.set(-Math.cos(a) + R.range(-0.4, 0.4), -0.25, -Math.sin(a) + R.range(-0.4, 0.4)).normalize();
        m.position.copy(from); m.lookAt(from.clone().add(dir));
      }
      m.position.addScaledVector(dir, dt * 380);
      m.visible = life > 1.2;
    });
  }
}

// ------------------------------------------------------------------ registry
export const THEMES = [
  {
    id: 'meadow', name: 'Sunny Meadow', emoji: '🌻', seed: 2024,
    card: 'linear-gradient(160deg, #6ec6ff 0%, #bfe9ff 45%, #7ed957 46%, #4fb83b 100%)',
    track: [[0, 0, 0], [70, 0, 0], [120, 2, -12], [145, 6, -55], [130, 9, -100], [88, 7, -122], [45, 3, -112],
      [8, 1, -138], [-30, 0, -170], [-82, 3, -172], [-120, 6, -130], [-120, 4, -96], [-142, 2, -40], [-112, 0, 8], [-58, 0, 22]],
    ramps: [80, 378, 758], boosts: [36, 346, 580, 690], tunnel: [430, 505],
    sky: { top: '#2e86ff', mid: '#a6dcff', bottom: '#dff4ff', fog: '#b9e3ff', sun: '#fff1c4' },
    envGround: '#4f9e3a', hemi: ['#dff0ff', '#7fb35a', 1.25], sun: ['#fff4de', 2.4],
    ground: { a: '#58bb3c', b: '#97da55', high: '#c3d763', shoulder: '#f0dca6', shore: '#d9c48d' },
    hills: { amp: 22, rim: 80 },
    road: {}, curb: ['#ff3b4e', '#ffffff'],
    bumper: ['#ff4d6d', '#ffffff', '#ffb627', '#ffffff', '#3ec1ff', '#ffffff', '#7bd35a', '#ffffff'],
    water: { shallow: '#58d8d0', deep: '#0f6fae', wave: 0.32, clarity: 0.5 },
    mountains: { h: 330, low: '#5f9a48', rock: '#8a8f98', cap: '#ffffff', snow: 0.46 },
    grass: { tall: 1, tip: '#e6ff8a', alt: '#bfe05a' },
    tunnelStyle: { inner: '#3a3f8f', outer: '#5cbf45', portal: '#e8dcc4', lights: ['#ff4b5c', '#ffd23f', '#59d65a', '#3fb8ff', '#c86bff'] },
    decorate: decorateMeadow,
  },
  {
    id: 'candy', name: 'Candy Land', emoji: '🍭', seed: 77,
    card: 'linear-gradient(160deg, #8fa6ff 0%, #ffc8ec 45%, #ffb0d8 46%, #b9f2d6 100%)',
    track: [[0, 0, 0], [60, 0, 0], [109, 1, -12], [127, 3, -53], [111, 5, -83], [75, 4, -101], [64, 2, -116], [56, 3, -179],
      [19, 4, -208], [-30, 3, -191], [-54, 1, -155], [-80, 2, -139], [-131, 3, -103], [-133, 2, -57], [-105, 0, -30], [-78, 0, -18], [-36, 0, 6]],
    ramps: [66, 274, 505, 686], boosts: [30, 212, 440, 630], tunnel: [330, 400],
    sky: { top: '#7f95ff', mid: '#ffcdee', bottom: '#fff1f8', fog: '#ffd9f0', sun: '#fff0d8' },
    envGround: '#ff9fd0', hemi: ['#ffe9f6', '#ff9fd0', 1.3], sun: ['#fff0e8', 2.3],
    ground: { a: '#ffb3da', b: '#b9f2d6', high: '#fff0f7', shoulder: '#ffffff', shore: '#8a4b2d', patchy: true, rock: '#f7c9e4', vary: 0.22, rockAmt: 0.4 },
    hills: { amp: 14, rim: 70 },
    road: { base: '#6b3a2a', fine: ['#683828', '#723f2d', '#643424', '#77442f'], coarse: ['#ff5d8f', '#ffe14d', '#4fc3ff', '#7bd35a', '#ffffff'], coarseN: 900, coarseSize: 5, wear: 0.08, gloss: 0.42, edge: '#fff7fb', dash: '#ff8fc8' },
    curb: ['#ff4f9a', '#ffffff'],
    bumper: ['#ff4f9a', '#ffffff', '#7be0c3', '#ffffff', '#ffd23f', '#ffffff', '#b07bff', '#ffffff'],
    water: { shallow: '#9a5a34', deep: '#5a2a15', foam: '#f6d9bf', wave: 0.3, clarity: 6, rough: 0.12, flow: 0.7 },
    grass: { tall: 0.62, root: 0.86, tip: '#ffffff', alt: '#fff3c4' }, density: 0.0014, lamp: ['#ffffff', '#ffb0de'],
    mountains: { h: 260, low: '#ffa6d6', rock: '#ff8fc8', cap: '#fff7fc', snow: 0.42, smooth: true }, cloudLit: '#fff4fb', cloudDark: '#e7a6d8', exposure: 0.9,
    stand: ['#ff7ab8', '#ffffff', '#7be0c3'], chevron: '#ff4f9a', rampSide: '#ff4f9a',
    bunting: ['#ff7ab8', '#ffe14d', '#7be0c3', '#b07bff', '#ffffff'],
    hotAir: [['#ff7ab8', '#ffffff'], ['#7be0c3', '#ffe14d'], ['#b07bff', '#ffffff'], ['#ff9a3c', '#ffe14d']],
    tunnelStyle: { inner: '#c98f7a', outer: '#7a4127', portal: '#ffffff', stripe: '#ff5fa2', lights: ['#ff4f9a', '#ffe14d', '#7be0c3', '#b07bff'] },
    decorate: decorateCandy,
  },
  {
    id: 'snow', name: 'Snowy Peaks', emoji: '⛄', seed: 913,
    card: 'linear-gradient(160deg, #3a7bd5 0%, #bfe0ff 45%, #f4f8ff 46%, #d6e6fb 100%)',
    track: [[0, 0, 0], [80, 0, 0], [129, 3, 10], [168, 8, -22], [154, 12, -76], [115, 15, -96], [63, 14, -88], [32, 10, -97],
      [2, 6, -138], [-58, 4, -162], [-94, 3, -130], [-94, 2, -81], [-124, 1, -34], [-116, 0, -1], [-60, 0, 14]],
    ramps: [56, 312, 433, 764], boosts: [28, 392, 610, 718], tunnel: [470, 548],
    sky: { top: '#2a6fd6', mid: '#c3e2ff', bottom: '#eef7ff', fog: '#d9ecff', sun: '#fff6e0' },
    envGround: '#dce9f7', hemi: ['#e8f4ff', '#c9d9f2', 1.3], sun: ['#fff6ea', 2.15],
    ground: { a: '#e9f1fd', b: '#d8e6fa', high: '#f7fbff', shoulder: '#ffffff', shore: '#c3dcf3', rough: 0.8, sparkle: 2.6, vary: 0.16, rock: '#7f8ca6', rockAmt: 0.6 },
    hills: { amp: 30, rim: 110 },
    road: { base: '#4b5263', fine: ['#495061', '#50586a', '#464d5e', '#545c6e'], coarse: ['#dfe9f7', '#3f4555'], coarseN: 1800, ice: 1 },
    curb: ['#e8323f', '#ffffff'],
    bumper: ['#3fb8ff', '#ffffff', '#ff4f7b', '#ffffff', '#8a5cff', '#ffffff', '#4fd65a', '#ffffff'],
    water: { ice: '#a9dcf5' }, grass: false, density: 0.0016,
    mountains: { h: 420, low: '#dbe6f5', rock: '#6f7f99', cap: '#ffffff', snow: 0.3, line: 0.12 },
    stand: ['#3fb8ff', '#ffffff', '#e8323f'], chevron: '#3f7bff',
    tunnelStyle: { inner: '#7fc8ff', outer: '#f4f8ff', portal: '#a9d6ff', lights: ['#9ff0ff', '#c8a8ff', '#ffffff', '#7fd6ff'] },
    snowfall: true,
    decorate: decorateSnow,
  },
  {
    id: 'space', name: 'Starry Space', emoji: '🪐', seed: 4242,
    card: 'linear-gradient(160deg, #0b0630 0%, #3a1a8a 55%, #ff4fd8 100%)',
    track: [[0, 0, 0], [70, 0, 0], [116, 6, -13], [135, 16, -71], [108, 22, -102], [49, 14, -107], [13, 6, -145], [-15, 10, -171],
      [-86, 20, -166], [-105, 14, -127], [-103, 6, -74], [-120, 4, -27], [-108, 0, 5], [-55, 0, 18]],
    ramps: [76, 314, 518, 715], boosts: [44, 250, 300, 460], tunnel: [600, 680],
    space: true, gravity: 15,
    sky: { top: '#05021a', mid: '#251060', bottom: '#05021a', fog: '#1d0e4a', sun: '#ffffff' },
    fogNear: 450, fogFar: 2600,
    envGround: '#2a1660', hemi: ['#c8b8ff', '#3a1f7a', 1.25], sun: ['#fff6ee', 2.7],
    road: { base: '#251a52', fine: ['#221849', '#2a1f5c', '#20164a', '#2e2264'], coarse: ['#ffffff', '#9ff0ff', '#ffd6f5'], coarseN: 700, coarseSize: 3, edge: '#7fe9ff', dash: '#ffd23f', glow: 2.6, gloss: 0.75 },
    curb: ['#ff4fd8', '#3fe0ff'], edgeGlow: 1.5,
    bumper: ['#ff4fd8', '#2a1f5c', '#3fe0ff', '#2a1f5c', '#ffd23f', '#2a1f5c', '#7cff6b', '#2a1f5c'],
    clouds: false, hotAir: false,
    stand: ['#8a5cff', '#3a2a7a', '#ff4fd8'], chevron: '#8a5cff', rampSide: '#8a5cff',
    bunting: ['#ff4fd8', '#3fe0ff', '#ffd23f', '#7cff6b'],
    tunnelStyle: { rings: true, lights: ['#ff4fd8', '#3fe0ff', '#ffd23f', '#7cff6b', '#8a5cff'] },
    decorate: decorateSpace,
  },
];
