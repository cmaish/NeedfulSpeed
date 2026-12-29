// Crazy bits of track: loop-the-loops, a circus cannon and wobbly jellies.
// Each one takes a car over for a moment (a "ride"), so nobody can miss it or fall off.
import * as THREE from 'three';
import { decal, star } from './textures.js';
import { roundedBox, mergeParts, part, sphere, cyl, cylX, starGeo } from './geo.js';
import { clamp, lerp, smoothstep, wrapAngle } from './util.js';

const TAU = Math.PI * 2;
export const LOOP = { R: 8.2, D: 7, side: 3.35, half: 2.9 };  // size, how far it moves along, lane, half its width
export const CANNON = { lat: 3.35, len: 9, flight: 96, high: 25 };
const RAIN = ['#ff3b4e', '#ff9a2e', '#ffe14d', '#4fd65a', '#35b6ff', '#8b5bff'];

// find room on a track: a loop, a cannon and a jelly or two, on the straightest free bits
export function placeStunts(track) {
  const L = track.length, C = CANNON; let out = [];
  const bend = (a, b) => { let m = 0; for (let s = a; s <= b; s += 3) m = Math.max(m, Math.abs(track.curv[track.wrapI(Math.round(s / track.spacing))])); return m; };
  const steep = (a, b) => { let lo = 1e9, hi = -1e9; for (let s = a; s <= b; s += 3) { const y = track.heightAtS(s); lo = Math.min(lo, y); hi = Math.max(hi, y); } return hi - lo; };
  const tunnel = (a, b) => track.tunnels.some((t) => b > t.s0 && a < t.s1);
  const ramp = (a, b) => track.ramps.some((r) => b > r.s && a < r.s + r.len);
  const boost = (a, b) => track.boosts.some((q) => b > q.s - 5 && a < q.s + 5);
  const near = (s, pad) => out.some((o) => Math.abs(o.s - s) < pad + (o.kind === 'cannon' && s > o.s ? C.flight : 0));
  const best = (from, to, fits, score) => { let b = null, bs = Infinity; for (let s = from; s < to; s += 4) if (fits(s)) { const v = score(s); if (v < bs) { bs = v; b = s; } } return b; };
  const loopAt = (turn, before, after) => best(95, L - 72, (s) => free(s) && !tunnel(s - 24, s + 30) && !ramp(s - before, s + after) && !boost(s - 2, s + 12) && bend(s - 12, s + 16) < 1 / turn && steep(s - 8, s + 14) < 3.4, (s) => bend(s - 16, s + 20) * 90 + Math.abs(s / L - 0.4) * 0.6);
  const free = (s) => !out.some((o) => s > o.s - 52 && s < (o.land || o.s) + 52);
  const addLoop = () => { const s = loopAt(48, 58, 24) ?? loopAt(34, 50, 14) ?? loopAt(26, 42, 12); if (s !== null) out.push({ kind: 'loop', s, a: s - 10, b: s + 17 }); };
  const addGun = () => {
    const s = best(90, L - C.flight - 46, (s) => !tunnel(s - 26, s + C.flight + 30) && !ramp(s - 46, s + 12) && !ramp(s + C.flight - 12, s + C.flight + 24) && !boost(s - 9, s + 12) && !near(s, 52) && !out.some((o) => o.s > s && o.s < s + C.flight + 44) && bend(s - 12, s + 18) < 1 / 45, (s) => bend(s - 12, s + 18) * 40 + Math.abs(s / L - 0.7) * 0.5);
    if (s !== null) out.push({ kind: 'cannon', s, a: s - 9, b: s + 14, land: s + C.flight + 9 });
  };
  addLoop(); addGun();
  if (out.length < 2) { const was = out; out = []; addGun(); addLoop(); if (out.length < was.length) out = was; } // whichever way round fits more in
  for (let k = 0; k < 2; k++) {
    const j = best(80, L - 70, (s) => !tunnel(s - 14, s + 62) && !ramp(s - 48, s + 58) && !boost(s - 8, s + 8) && !near(s, 66) && bend(s - 6, s + 50) < 1 / 36, (s) => bend(s - 6, s + 50) * 20 + (out.length ? 60 / Math.min(...out.map((o) => Math.abs(o.s - s))) : 0));
    if (j !== null) out.push({ kind: 'jelly', s: j, a: j - 4, b: j + 6 });
  }
  return out;
}

const tmp = {};
// where the loop's road is at angle th (0..2π); lane is the offset from the middle of the loop's road
export function loopPoint(track, st, th, lane, out = {}) {
  const k = th / TAU, q = track.pointAt(st.s + LOOP.D * k, lerp(-LOOP.side, LOOP.side, smoothstep(0.1, 0.9, k)) + lane, tmp), h = track.angAtS(st.s + LOOP.D / 2), f = LOOP.R * Math.sin(th);
  out.x = q.x + Math.sin(h) * f; out.z = q.z + Math.cos(h) * f; out.y = q.y + LOOP.R * (1 - Math.cos(th)); out.ang = lerp(q.ang, h, Math.sin(th / 2)); out.gy = q.y;
  return out;
}
// the way through the air from the cannon's mouth to the landing mat, e = 0..1
export function flightPoint(track, st, e, lat, out = {}) {
  const s = st.s + 7 + (CANNON.flight + 2) * e, q = track.pointAt(s, lat, tmp);
  out.x = q.x; out.z = q.z; out.ang = q.ang; out.gy = q.y; out.s = s;
  out.y = q.y + CANNON.high * 4 * e * (1 - e) + 5.5 * (1 - e) * (1 - e);
  return out;
}

// gentle hands: which way a car should drift as it comes up to a stunt. Returns null, or [where, how firmly]
export function guide(track, r) {
  for (const st of track.stunts) {
    const d = track.sDelta(r.s, st.s);
    if (st.kind === 'loop' && d > -1 && d < 34) return [clamp(-LOOP.side + clamp(r.lat + LOOP.side, -1.2, 1.2), -LOOP.side - 1.2, -LOOP.side + 1.2), smoothstep(34, 9, d) * 5];
    if (st.kind === 'cannon' && d > -9 && d < 46) {
      if (r.isPlayer && !r.finished) { if (d > 15) r.wants = r.lat > 0.2; } else if (r.wantsFor !== st.s + r.lap * 1e4) { r.wantsFor = st.s + r.lap * 1e4; r.wants = Math.random() < 0.4; }
      return r.wants ? [CANNON.lat, smoothstep(r.isPlayer ? 26 : 44, 6, d) * 5] : [Math.min(r.lat, -2.6), smoothstep(r.isPlayer ? 18 : 40, 5, d) * 5];
    }
  }
  return null;
}

// paint every triangle one flat colour, for crisp stripes
function stripes(geo, pick) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) { c.set(pick((p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, i / 3)); for (let k = 0; k < 9; k += 3) c.toArray(col, i * 3 + k); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}
const glowing = (o = {}) => new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, ...o });
const solid = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, ...o });

export class Stunts {
  constructor(world) {
    this.world = world; this.track = world.track; this.list = world.track.stunts; this.group = new THREE.Group(); world.group.add(this.group); this.anims = [];
    for (const st of this.list) this[st.kind](st);
  }
  // a group standing on the road at s, facing along it
  at(s, lat = 0) { const g = new THREE.Group(), p = this.track.pointAt(s, lat, {}); g.position.set(p.x, p.y, p.z); g.rotation.y = p.ang; this.group.add(g); return g; }

  loop(st) {
    const T = this.track, n = 96, across = 12, pos = [], uv = [], shade = [], idx = [], p = {}, night = this.world.night;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= across; j++) { loopPoint(T, st, (i / n) * TAU, (j / across - 0.5) * 2 * LOOP.half, p); pos.push(p.x, p.y + (i === 0 || i === n ? 0.05 : 0), p.z); uv.push(j / across, (i / n) * 9); shade.push(1, 1, 1, lerp(1, 0.42, smoothstep(0.44, 0.6, i / n) * smoothstep(1, 0.93, i / n))); } // the way down is clearer, so the car shows through
    for (let i = 0; i < n; i++) for (let j = 0; j < across; j++) { const a = i * (across + 1) + j, b = a + across + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(shade, 4)); g.setIndex(idx); g.computeVertexNormals();
    const tex = decal(256, 256, (c) => {
      RAIN.forEach((h, k) => { c.fillStyle = h; c.globalAlpha = 0.8; c.fillRect((k * 256) / 6, 0, 256 / 6 + 1, 256); }); c.globalAlpha = 1;
      c.strokeStyle = 'rgba(255,255,255,0.95)'; c.lineWidth = 22; c.lineJoin = 'round'; c.lineCap = 'round';
      for (const y of [-70, 58, 186]) { c.beginPath(); c.moveTo(62, y + 64); c.lineTo(128, y + 12); c.lineTo(194, y + 64); c.stroke(); }
    });
    tex.wrapT = THREE.RepeatWrapping;
    const deck = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: night ? 0.75 : 0.3, transparent: true, opacity: 0.88, vertexColors: true, side: THREE.DoubleSide, roughness: 0.25, depthWrite: false })); deck.renderOrder = 1; deck.castShadow = true; this.group.add(deck);
    // striped tubes along both edges, with chasing lamps on them
    const tube = [], lamps = [];
    for (const e of [-1, 1]) {
      const path = new THREE.CatmullRomCurve3(Array.from({ length: 49 }, (_, i) => { loopPoint(T, st, (i / 48) * TAU, e * (LOOP.half + 0.22), p); return new THREE.Vector3(p.x, p.y, p.z); }));
      tube.push(stripes(new THREE.TubeGeometry(path, 120, 0.3, 9, false), (x, y, z, i) => (Math.floor(i / 18 / 6) % 2 ? '#ffffff' : e < 0 ? '#ff3b6e' : '#35b6ff')));
      for (let i = 0; i < 30; i++) { loopPoint(T, st, ((i + 0.5) / 30) * TAU, e * (LOOP.half + 0.22), p); const m = loopPoint(T, st, ((i + 0.5) / 30) * TAU, 0, {}), up = 0.36 / LOOP.R; lamps.push([p.x + (p.x - m.x) * 0.1, p.y + (LOOP.R - (p.y - p.gy)) * up, p.z + (p.z - m.z) * 0.1, i]); }
    }
    for (const tg of tube) { const m = new THREE.Mesh(tg, solid({ metalness: 0.1 })); m.castShadow = true; this.group.add(m); }
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.24, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), lamps.length), o = new THREE.Object3D(), c = new THREE.Color(); bulbs.frustumCulled = false;
    lamps.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.updateMatrix(); bulbs.setMatrixAt(i, o.matrix); bulbs.setColorAt(i, c.set('#ffffff')); }); this.group.add(bulbs);
    // two towers hold it up, with a big star on each
    const S = this.at(st.s + LOOP.D / 2), ps = [], glow = [], H = LOOP.R * 2 + 2.5, X = 9.6;
    for (const e of [-1, 1]) {
      ps.push(part(new THREE.CylinderGeometry(1.5, 1.9, 0.9, 20), '#5b3fb0', [e * X, 0.2, 0]), part(cyl(0.42, 0.55, H, 14), '#ffffff', [e * X, H / 2, 0]));
      for (let k = 0; k < 6; k++) ps.push(part(cyl(0.5, 0.56, H / 12, 14), '#ff4f9a', [e * X, 1.2 + (k * H) / 6.4, 0]));
      glow.push(part(starGeo(), '#ffe14d', [e * X, H + 1.5, 0], [0, 0, 0], 1.7));
    }
    // the sign across the top
    ps.push(part(roundedBox(13, 2.6, 0.5, 0.3), '#3a2a9a', [0, H + 0.6, 0])); const poles = new THREE.Mesh(mergeParts(ps), solid()); poles.castShadow = true; S.add(poles);
    const stars = new THREE.Mesh(mergeParts(glow), glowing({ color: new THREE.Color(1.7, 1.7, 1.7) })); S.add(stars);
    const word = decal(1024, 200, (k) => { k.font = '700 150px Fredoka, sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.lineWidth = 22; k.lineJoin = 'round'; [...'LOOPY!'].forEach((ch, i) => { k.strokeStyle = '#ffffff'; k.fillStyle = RAIN[i]; k.strokeText(ch, 210 + i * 122, 106); k.fillText(ch, 210 + i * 122, 106); }); });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(12.4, 2.42), new THREE.MeshBasicMaterial({ map: word, transparent: true, toneMapped: false })); sign.position.set(0, H + 0.6, -0.27); sign.rotation.y = Math.PI; S.add(sign);
    this.arrows(st.s - 22, st.s - 2, -LOOP.side, '#ffe14d');
    this.anims.push((dt, t) => {
      tex.offset.y -= dt * 0.9;
      lamps.forEach((l, i) => bulbs.setColorAt(i, c.set(RAIN[(l[3] + Math.floor(t * 8)) % 6]).multiplyScalar((l[3] + Math.floor(t * 8)) % 3 ? 0.8 : 3))); bulbs.instanceColor.needsUpdate = true;
    });
  }

  // running arrows painted on the road
  arrows(s0, s1, lat, color) {
    const n = Math.round((s1 - s0) / 5), g = new THREE.PlaneGeometry(4, 3).rotateX(-Math.PI / 2), tex = decal(256, 192, (c) => { c.strokeStyle = '#fff'; c.lineWidth = 42; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(40, 36); c.lineTo(128, 148); c.lineTo(216, 36); c.stroke(); });
    const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), n), o = new THREE.Object3D(), c = new THREE.Color(), base = new THREE.Color(color), p = {};
    for (let i = 0; i < n; i++) { this.track.pointAt(s0 + i * 5, lat, p); o.position.set(p.x, p.y + 0.09, p.z); o.rotation.set(-Math.atan(this.track.slope[this.track.wrapI(Math.round((s0 + i * 5) / this.track.spacing))]), p.ang, 0, 'YXZ'); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, base); }
    m.frustumCulled = false; m.renderOrder = 2; this.group.add(m);
    this.anims.push((dt, t) => { for (let i = 0; i < n; i++) m.setColorAt(i, c.copy(base).multiplyScalar(0.45 + 1.5 * Math.pow(0.5 + 0.5 * Math.sin(t * 7 - i * 1.3), 3))); m.instanceColor.needsUpdate = true; });
  }

  cannon(st) {
    const G = this.at(st.s + 3, CANNON.lat), tilt = new THREE.Group(); tilt.position.y = 2.85; G.add(tilt);
    // the barrel lies along z and its mouth looks down the road; cars drive in at the back
    const prof = [[2.45, -4.6], [2.95, -4.6], [3.05, -4.2], [2.8, -3.9], ...Array.from({ length: 6 }, (_, i) => [2.8 - i * 0.03, -3.9 + (i + 1) * 1.07]), [2.62, 3.6], [3.05, 3.9], [3.1, 4.5], [2.8, 4.7], [2.4, 4.6], [2.4, -4.5]].map(([r, z]) => new THREE.Vector2(r, z));
    const lathe = stripes(new THREE.LatheGeometry(prof, 40), (x, y, z) => (Math.hypot(x, z) < 2.5 ? '#2a1c4a' : y < -3.9 || y > 3.6 ? '#ffc42e' : Math.floor((y + 3.9) / 1.0701) % 2 ? '#ffffff' : '#ff3355')).rotateX(Math.PI / 2);
    const barrel = new THREE.Mesh(lathe, solid({ side: THREE.DoubleSide, roughness: 0.3, metalness: 0.15 })); barrel.castShadow = true; tilt.add(barrel);
    const deco = []; for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; for (const z of [-4.2, 4.2]) deco.push(part(sphere(10), k % 2 ? '#ff4f9a' : '#3fb8ff', [Math.cos(a) * 3.08, Math.sin(a) * 3.08, z], [0, 0, 0], 0.22)); }
    for (const e of [-1, 1]) deco.push(part(starGeo(), '#ffe14d', [e * 2.86, 0, 0], [0, (e * Math.PI) / 2, 0], 1.0));
    deco.push(part(cyl(0.12, 0.12, 1.2, 8), '#d8c8a0', [0, 3.3, -3.4], [0.35, 0, 0]));
    tilt.add(new THREE.Mesh(mergeParts(deco), solid()));
    // carriage and big wheels
    const ps = []; for (const e of [-1, 1]) {
      const x = e * 3.55; ps.push(part(cylX(1.9, 0.42, 26), '#7a3f1c', [x, 1.75, -0.4]), part(cylX(1.5, 0.46, 26), '#ffd23f', [x, 1.75, -0.4]), part(cylX(0.5, 0.6, 16), '#e8323f', [x, 1.75, -0.4]));
      for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; ps.push(part(roundedBox(0.5, 1.5, 0.26, 0.05), '#7a3f1c', [x, 1.75 + Math.cos(a) * 0.85, -0.4 + Math.sin(a) * 0.85], [a, 0, 0])); }
      ps.push(part(roundedBox(0.4, 2.0, 3.4, 0.15), '#8b4fd0', [e * 3.1, 1.9, -0.4]));
    }
    const cart = new THREE.Mesh(mergeParts(ps), solid({ roughness: 0.5 })); cart.castShadow = true; G.add(cart);
    // a little spark on the fuse, burning while someone is inside
    const spark = new THREE.Mesh(sphere(10), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd23f').multiplyScalar(5), toneMapped: false })); spark.position.set(0, 3.95, -3.2); spark.visible = false; tilt.add(spark);
    this.arrows(st.s - 34, st.s - 5, CANNON.lat, '#ff5a7a');
    // rainbow hoops to fly through, then a big target to land on
    const hoops = []; [0.2, 0.36, 0.52, 0.68, 0.84].forEach((e, k) => {
      const p = flightPoint(this.track, st, e, 0, {}), a = flightPoint(this.track, st, e + 0.02, 0, {}), h = new THREE.Mesh(new THREE.TorusGeometry(5.4, 0.34, 10, 44), new THREE.MeshBasicMaterial({ color: new THREE.Color(RAIN[k]).multiplyScalar(1.5), toneMapped: false }));
      h.position.set(p.x, p.y + 1, p.z); h.lookAt(a.x, a.y + 1, a.z); this.group.add(h); hoops.push(h);
    });
    const mat = new THREE.Mesh(new THREE.CircleGeometry(6.6, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: decal(512, 512, (k) => { ['#ff3355', '#ffffff', '#ff3355', '#ffffff', '#ffd23f'].forEach((h, i) => { k.fillStyle = h; k.beginPath(); k.arc(256, 256, 250 - i * 50, 0, TAU); k.fill(); }); k.fillStyle = '#ff7a1a'; star(k, 256, 256, 42, 20); k.fill(); }), transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    const M = this.at(st.land, 0); mat.position.y = 0.07; mat.receiveShadow = true; M.add(mat); M.rotation.order = 'YXZ'; M.rotation.x = -Math.atan(this.track.slope[this.track.wrapI(Math.round(st.land / this.track.spacing))]);
    st.up = 0; st.kick = 0; st.load = 0; st.gone = hoops.map(() => 0); // a hoop pops when a player flies through, and comes back
    this.anims.push((dt, t) => {
      st.up += ((st.load > 0 ? 1 : 0.12) - st.up) * Math.min(1, dt * 5); st.load = Math.max(0, st.load - dt); st.kick = Math.max(0, st.kick - dt * 2.4);
      const sh = st.load > 0 && st.up > 0.7 ? 0.03 : 0;
      tilt.rotation.set(-st.up * 0.62 + (Math.random() - 0.5) * sh, 0, (Math.random() - 0.5) * sh); const k = Math.sin(st.kick * Math.PI) * 0.16; barrel.scale.set(1 + k, 1 + k, 1 - k * 1.5); tilt.position.z = -k * 6;
      spark.visible = st.load > 0; spark.scale.setScalar(0.2 + Math.random() * 0.22);
      hoops.forEach((h, i) => { st.gone[i] = Math.max(0, st.gone[i] - dt); h.visible = st.gone[i] <= 0.5; h.scale.setScalar((1 + Math.sin(t * 4 - i) * 0.04) * (1 - smoothstep(0, 0.5, st.gone[i]))); });
    });
  }

  jelly(st) {
    const G = this.at(st.s), cols = ['#ff5fa2', '#59e06a', '#ffb52e'], dome = new THREE.SphereGeometry(1, 30, 16, 0, TAU, 0, Math.PI / 2); st.wob = [0, 0, 0]; st.hit = -9;
    const js = cols.map((h, k) => { const m = new THREE.Mesh(dome, new THREE.MeshPhysicalMaterial({ color: h, roughness: 0.08, transparent: true, opacity: 0.8, clearcoat: 1, emissive: h, emissiveIntensity: 0.28 })); m.position.set((k - 1) * 4.7, 0.02, 0); m.castShadow = true; G.add(m); return m; });
    const eyes = new THREE.Mesh(mergeParts(cols.flatMap((_, k) => [-1, 1].flatMap((e) => [part(sphere(14), '#ffffff', [(k - 1) * 4.7 + e * 0.5, 0.95, -1.62], [0, 0, 0], [0.34, 0.4, 0.22]), part(sphere(12), '#15151d', [(k - 1) * 4.7 + e * 0.47, 0.98, -1.81], [0, 0, 0], [0.17, 0.21, 0.09])]))), solid({ roughness: 0.2 })); G.add(eyes);
    this.arrows(st.s - 18, st.s - 5, 0, '#ff8ac0');
    this.anims.push((dt, t) => {
      const w = Math.max(0, 1 - (t - st.hit) / 1.3);
      js.forEach((m, k) => { const q = Math.sin(t * 3 + k * 2) * 0.03 + Math.sin(t * 21 + k) * 0.3 * w * w; m.scale.set(2.25 * (1 - q * 0.4), 1.5 * (1 + q), 2.25 * (1 - q * 0.4)); });
      eyes.scale.y = 1 + Math.sin(t * 21) * 0.22 * w * w; eyes.position.y = Math.sin(t * 3) * 0.02;
    });
  }

  update(dt, t) { for (const a of this.anims) a(dt, t); }
}
