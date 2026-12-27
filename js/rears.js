// The back of every vehicle is what players look at all race long, so it gets
// extra love: windows with waving passengers, bumpers, badges and stripes.
import * as THREE from 'three';
import { cylX, cylZ, cyl, sphere, roundedBox, mergeParts, part } from './geo.js';
import * as TX from './textures.js';
import { M, paint, matte } from './vehicles.js';

const pane = new THREE.MeshPhysicalMaterial({ color: '#cfeaff', roughness: 0.05, transparent: true, opacity: 0.22, clearcoat: 1, depthWrite: false });
let inside = null; // made on first use: vehicles.js is still loading when this file runs
const FRIENDS = ['#ff7ad9', '#43c6ff', '#7bd35a', '#ffa53b', '#a066ff', '#ff5d73', '#ffd23f'];

// a picture on a flat back, seen the right way round from behind
function sticker(m, w, h, y, z, draw, res = 200, parent = m.body) {
  const tex = TX.decal(Math.round(w * res), Math.round(h * res), (g) => { g.scale(res, res); g.translate(w / 2, h / 2); draw(g); });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -4 }));
  p.position.set(0, y, z); p.rotation.y = Math.PI; p.receiveShadow = true; parent.add(p);
  return p;
}
const star = (g, x, y, r, fill) => { g.save(); g.translate(x, y); g.scale(0.01, 0.01); TX.star(g, 0, 0, r * 100, r * 45); g.restore(); g.fillStyle = fill; g.fill(); };
const word = (g, text, x, y, size, fill, line = '#1d1d3a', lw = 0.07) => { g.save(); g.translate(x, y); g.scale(0.01, 0.01); TX.outlinedText(g, text, 0, 0, size * 100, fill, line, lw * 100); g.restore(); };
const stripes = (g, w, h, a, b, step = 0.3) => { // two-way chevrons, like a fire engine
  g.save(); g.beginPath(); g.rect(-w / 2, -h / 2, w, h); g.clip(); g.fillStyle = a; g.fillRect(-w / 2, -h / 2, w, h); g.fillStyle = b;
  for (const s of [-1, 1]) for (let k = -1; k < 14; k++) { const x = k * step * 2; g.beginPath(); g.moveTo(s * x, h / 2); g.lineTo(s * (x + step), h / 2); g.lineTo(s * (x + step - h), -h / 2); g.lineTo(s * (x - h), -h / 2); g.save(); g.clip(); g.fillRect(s > 0 ? 0 : -w / 2, -h / 2, w / 2, h); g.restore(); }
  g.restore();
};

// a window with little friends looking out of it
function window_(m, { x = 0, y, z, w, h, who = [0], trim = '#ffffff', bee = false }) {
  inside ||= matte('#22304a', 0.9);
  const g = new THREE.Group(); g.position.set(x, y, z); m.body.add(g);
  m.mesh(roundedBox(w + 0.12, h + 0.12, 0.06, 0.03), paint(trim), [0, 0, 0.0], [0, 0, 0], 1, g);
  m.mesh(roundedBox(w, h, 0.05, 0.02), inside, [0, 0, -0.03], [0, 0, 0], 1, g);
  const R = Math.min(h * 0.4, (w / who.length) * 0.4), pals = [];
  who.forEach((c, i) => {
    const p = new THREE.Group(), col = FRIENDS[c % FRIENDS.length]; p.position.set(((i + 0.5) / who.length - 0.5) * w * 0.94, -h * 0.16, -0.06); g.add(p);
    const ps = [part(sphere(18), bee ? '#ffd23f' : col, [0, 0, 0], [0, 0, 0], [R, R * 1.05, 0.09])];
    for (const s of [-1, 1]) {
      ps.push(part(sphere(12), '#ffffff', [s * R * 0.38, R * 0.22, -0.07], [0, 0, 0], [R * 0.3, R * 0.34, 0.04]), part(sphere(10), '#15151f', [s * R * 0.34, R * 0.2, -0.1], [0, 0, 0], [R * 0.16, R * 0.2, 0.025]));
      if (bee) ps.push(part(cyl(0.012, 0.012, R * 0.6, 5), '#1d1d22', [s * R * 0.35, R * 1.2, 0], [0, 0, -s * 0.3]), part(sphere(8), '#1d1d22', [s * R * 0.45, R * 1.5, 0], [0, 0, 0], R * 0.14));
      else ps.push(part(sphere(10), col, [s * R * 0.7, R * 0.85, 0.02], [0, 0, 0], [R * 0.3, R * 0.3, 0.05]));
    }
    ps.push(part(new THREE.TorusGeometry(R * 0.34, R * 0.07, 6, 12, Math.PI), '#7a1f33', [0, -R * 0.2, -0.085], [0, 0, Math.PI]));
    m.mesh(mergeParts(ps), M.vc, [0, 0, 0], [0, 0, 0], 1, p);
    const hand = m.mesh(sphere(12), bee ? matte('#ffd23f') : matte(col), [R * 0.95, R * 0.1, -0.1], [0, 0, 0], [R * 0.26, R * 0.3, 0.05], p);
    pals.push([p, hand, R, i * 1.7 + x * 3]);
  });
  m.mesh(roundedBox(w, h, 0.02, 0.01), pane, [0, 0, -0.17], [0, 0, 0], 1, g).castShadow = false;
  for (const s of [-1, 1]) { m.rbox(0.05, h + 0.1, 0.16, 0.02, paint(trim), [s * (w / 2 + 0.02), 0, -0.1], [0, 0, 0], g); m.rbox(w + 0.1, 0.05, 0.16, 0.02, paint(trim), [0, s * (h / 2 + 0.02), -0.1], [0, 0, 0], g); }
  m.anims.push((dt, t, st) => {
    const hey = Math.min(1, (st.honk || 0) * 2);
    for (const [p, hand, R_, ph] of pals) {
      p.position.y = -h * 0.16 + Math.max(-0.12, Math.sin(t * 2.6 + ph)) * h * 0.09 + hey * Math.abs(Math.sin(t * 13 + ph)) * h * 0.12;
      p.rotation.z = Math.sin(t * 1.7 + ph) * 0.12 - st.steer * 0.18;
      const wave = Math.max(hey, Math.sin(t * 0.7 + ph * 2) > 0.55 ? 1 : 0);
      hand.position.y = R_ * (0.05 + wave * 0.55); hand.position.x = R_ * (0.98 + wave * Math.sin(t * 14) * 0.22);
    }
  });
}
const bumper = (m, w, y, z, mat = M.chrome) => { m.rbox(w, 0.17, 0.2, 0.08, mat, [0, y, z]); for (const s of [-1, 1]) m.rbox(0.16, 0.28, 0.24, 0.07, mat, [s * w * 0.3, y, z - 0.02]); };

export const REARS = {
  zoomy(m) {
    m.rbox(1.24, 0.05, 0.86, 0.02, M.glass, [0, 1.345, -1.2], [-0.43, 0, 0]);
    for (let k = 0; k < 3; k++) m.rbox(1.3, 0.05, 0.07, 0.02, paint('#e8202a'), [0, 1.44 - k * 0.12, -1.03 - k * 0.25], [-0.43, 0, 0]);
    m.rbox(1.72, 0.26, 0.16, 0.05, M.dark, [0, 0.42, -2.2]);
    for (let k = -2; k <= 2; k++) m.rbox(0.05, 0.24, 0.3, 0.02, matte('#0f0f16', 0.4), [k * 0.2, 0.36, -2.22]);
    m.rbox(1.0, 0.07, 0.06, 0.03, M.tail, [0, 0.87, -2.25]);
    const top = sticker(m, 1.7, 0.44, 1.425, -1.98, (g) => word(g, 'ZOOMY', 0, 0.02, 0.36, '#ffffff', '#e8202a', 0.09), 220);
    top.rotation.set(-Math.PI / 2 + 0.08, Math.PI, 0, 'YXZ'); top.position.y = 1.42;
    for (const s of [-1, 1]) m.mesh(cylZ(0.13, 0.13, 0.2, 14), M.chrome, [s * 0.6, 0.45, -2.27]);
  },
  buzz(m) {
    window_(m, { x: 0.45, y: 1.8, z: -2.33, w: 0.62, h: 0.52, who: [6], bee: true, trim: '#1d1d22' });
    window_(m, { x: -0.45, y: 1.8, z: -2.33, w: 0.62, h: 0.52, who: [6], bee: true, trim: '#1d1d22' });
    sticker(m, 1.72, 1.6, 1.36, -2.372, (g) => {
      g.strokeStyle = 'rgba(80,45,0,0.55)'; g.lineWidth = 0.03; g.strokeRect(-0.83, -0.76, 1.66, 1.52); g.beginPath(); g.moveTo(0, -0.76); g.lineTo(0, 0.76); g.stroke();
      g.fillStyle = '#ff9d00'; g.strokeStyle = '#ffe58a'; g.lineWidth = 0.028;
      for (const [x, y] of [[-0.6, 0.42], [-0.42, 0.53], [-0.6, 0.64], [0.6, 0.42], [0.42, 0.53], [0.6, 0.64], [-0.24, 0.64], [0.24, 0.64]]) { g.beginPath(); for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.2832; g.lineTo(x + Math.cos(a) * 0.115, y + Math.sin(a) * 0.115); } g.closePath(); g.fill(); g.stroke(); }
    });
    for (const s of [-1, 1]) m.rbox(0.05, 0.22, 0.08, 0.02, M.chrome, [s * 0.1, 1.3, -2.4]);
    bumper(m, 1.9, 0.5, -2.38, M.dark);
  },
  chugga(m) {
    window_(m, { y: 2.32, z: -2.2, w: 1.1, h: 0.6, who: [0, 6], trim: '#ffc93a' });
    sticker(m, 1.6, 0.5, 1.62, -2.206, (g) => word(g, 'CHUGGA', 0, 0.02, 0.32, '#ffe14d', '#0b4a44', 0.08));
    const w = m.carriages && m.carriages[1]; if (!w) return;
    const z = -1.95;
    sticker(w, 1.3, 0.46, 1.12, z - 0.03, (g) => word(g, 'CHOO!', 0, 0.02, 0.36, '#ffe14d', '#7a1420', 0.08), 200);
    for (const s of [-1, 1]) { w.mesh(cylZ(0.09, 0.09, 0.26, 10), M.chrome, [s * 0.62, 0.72, z - 0.1]); w.mesh(cylZ(0.18, 0.18, 0.06, 16), paint('#ffc93a'), [s * 0.62, 0.72, z - 0.26]); w.mesh(sphere(12), M.tail, [s * 0.78, 1.42, z - 0.04], [0, 0, 0], [0.11, 0.11, 0.06]); }
  },
  stompy(m) {
    sticker(m, 1.5, 0.44, 1.86, -2.28, (g) => { for (const s of [-1, 1]) star(g, s * 0.64, 0, 0.13, '#7dff3a'); word(g, 'STOMP', 0, 0.01, 0.3, '#7dff3a', '#2a1050', 0.07); });
    m.mesh(new THREE.TorusGeometry(0.13, 0.045, 8, 16), M.chrome, [0, 1.22, -2.36]);
    for (const s of [-1, 1]) m.rbox(0.52, 0.5, 0.05, 0.02, M.dark, [s * 1.12, 0.62, -2.62]);
  },
  sparky(m) {
    sticker(m, 1.86, 1.36, 1.27, -2.722, (g) => stripes(g, 1.86, 1.36, '#ffd21f', '#e8262b', 0.24));
    window_(m, { y: 1.72, z: -2.7, w: 0.95, h: 0.42, who: [1, 3], trim: '#f4f4f8' });
    bumper(m, 2.0, 0.52, -2.75, paint('#f4f4f8'));
  },
  sprinkles(m) {
    window_(m, { y: 1.62, z: -2.3, w: 1.0, h: 0.5, who: [0, 2], trim: '#ffffff' });
    sticker(m, 1.4, 0.62, 1.02, -2.365, (g) => {
      const col = ['#ff5d8f', '#4fc3ff', '#ffe14d', '#7bd35a', '#a066ff'];
      for (let k = 0; k < 5; k++) { const x = (k - 2) * 0.27; g.fillStyle = '#e8c48a'; g.fillRect(x - 0.022, 0.08, 0.044, 0.18); g.fillStyle = col[k]; g.beginPath(); g.roundRect(x - 0.09, -0.26, 0.18, 0.38, 0.085); g.fill(); g.strokeStyle = '#ffffff'; g.lineWidth = 0.025; g.stroke(); g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(x - 0.045, -0.17, 0.025, 0.17); }
    });
    for (let k = 0; k < 7; k++) m.rbox(0.28, 0.05, 0.24, 0.02, matte(k % 2 ? '#ffffff' : '#ff4f9a', 0.5), [-0.84 + k * 0.28, 2.0, -2.38], [-0.5, 0, 0]);
    bumper(m, 1.9, 0.5, -2.3, paint('#ffffff'));
  },
  weewoo(m) {
    m.rbox(1.24, 0.05, 0.92, 0.02, M.glass, [0, 1.42, -1.24], [-0.66, 0, 0]);
    sticker(m, 1.84, 0.2, 0.68, -2.292, (g) => { for (let r = 0; r < 2; r++) for (let k = 0; k < 20; k++) { g.fillStyle = (k + r) % 2 ? '#ffffff' : '#ffd21f'; g.fillRect(-0.92 + k * 0.092, -0.1 + r * 0.1, 0.092, 0.1); } });
    const badge = sticker(m, 0.62, 0.42, 1.09, -1.86, (g) => { star(g, 0, 0.02, 0.2, '#ffd21f'); g.strokeStyle = '#ffffff'; g.lineWidth = 0.03; g.stroke(); }, 220);
    badge.rotation.set(-Math.PI / 2, Math.PI, 0, 'YXZ'); badge.position.y = 1.115;
    m.rbox(1.0, 0.07, 0.06, 0.03, M.tail, [0, 0.88, -2.28]);
    bumper(m, 1.8, 0.42, -2.26, M.dark);
  },
  tilly(m) { // Henrietta the hen rides along, looking back at everyone
    const hen = new THREE.Group(); hen.position.set(0, 2.62, -1.4); m.body.add(hen);
    const h = [part(sphere(20), '#ffffff', [0, 0.18, 0], [0, 0, 0], [0.28, 0.27, 0.33]), part(sphere(16), '#ffffff', [0, 0.3, 0.3], [0.7, 0, 0], [0.13, 0.12, 0.22]), part(sphere(18), '#ffffff', [0, 0.52, -0.2], [0, 0, 0], [0.17, 0.2, 0.17]), part(new THREE.ConeGeometry(0.06, 0.16, 10).rotateX(-Math.PI / 2), '#ff9a1c', [0, 0.5, -0.42]), part(sphere(10), '#ff3040', [0, 0.41, -0.35], [0, 0, 0], [0.04, 0.07, 0.04])];
    for (let k = 0; k < 3; k++) h.push(part(sphere(10), '#ff3040', [0, 0.73 - k * 0.015, -0.27 + k * 0.08], [0, 0, 0], [0.04, 0.075, 0.055]));
    for (const s of [-1, 1]) h.push(part(sphere(10), '#15151f', [s * 0.1, 0.56, -0.33], [0, 0, 0], 0.032), part(sphere(14), '#eef0f6', [s * 0.27, 0.2, 0.04], [0, 0, 0], [0.05, 0.15, 0.2]));
    m.mesh(mergeParts(h), M.vc, [0, 0, 0], [0, 0, 0], 1, hen);
    m.anims.push((dt, t, st) => { hen.position.y = 2.62 + Math.abs(Math.sin(t * 9)) * 0.16 * Math.min(1, (st.honk || 0) * 2) + Math.max(0, Math.sin(t * 5)) * 0.012; hen.rotation.y = Math.sin(t * 0.9) * 0.5; hen.rotation.x = Math.sin(t * 5.3) * 0.05; });
    sticker(m, 0.9, 0.34, 1.5, -1.712, (g) => word(g, 'MOO!', 0, 0.01, 0.27, '#ffd21f', '#1d5a24', 0.06));
  },
  diggy(m) {
    sticker(m, 1.96, 0.34, 1.98, -2.392, (g) => { g.beginPath(); g.roundRect(-0.98, -0.17, 1.96, 0.34, 0.08); g.clip(); stripes(g, 1.96, 0.34, '#ffd21f', '#23232d', 0.17); });
    for (let k = 0; k < 4; k++) m.rbox(0.8, 0.045, 0.06, 0.02, M.dark, [0, 1.42 + k * 0.1, -2.39]);
    window_(m, { x: -0.45, y: 3.08, z: -0.36, w: 0.78, h: 0.62, who: [3], trim: '#e8a200' });
  },
  blastoff(m) {
    m.mesh(cylZ(0.92, 0.66, 0.42, 28), paint('#55608a', { metalness: 0.5 }), [0, 1.6, -2.5]);
    m.mesh(new THREE.TorusGeometry(0.9, 0.08, 10, 36), M.chrome, [0, 1.6, -2.7]);
    const hot = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff8a2a'), toneMapped: false }), core = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe27a'), toneMapped: false });
    m.mesh(cylZ(0.84, 0.84, 0.03, 28), matte('#2a1a22', 0.8), [0, 1.6, -2.68]); m.mesh(new THREE.TorusGeometry(0.56, 0.1, 10, 32), hot, [0, 1.6, -2.7]); m.mesh(sphere(18), core, [0, 1.6, -2.69], [0, 0, 0], [0.34, 0.34, 0.1]);
    m.anims.push((dt, t, st) => { const k = (st.boost ? 4.5 : 1.3 + Math.min(1, st.speed / 40)) + Math.sin(t * 31) * 0.25; hot.color.set('#ff7a1c').multiplyScalar(k); core.color.set('#ffdf70').multiplyScalar(k); });
    for (const [x, y] of [[0.78, 2.4], [-0.78, 2.4]]) m.mesh(sphere(12), M.tail, [x * 0.9, y - 0.05, -1.92], [0, 0, 0], 0.13);
    m.plate('ZOOM!', 0.72, -1.93, 0.6);
  },
  bus(m) {
    window_(m, { y: 2.2, z: -3.24, w: 1.5, h: 0.72, who: [0, 1, 2], trim: '#1d1d22' });
    sticker(m, 2.0, 0.62, 1.42, -3.265, (g) => { g.fillStyle = '#1d1d22'; g.fillRect(-1, -0.3, 2, 0.055); g.fillRect(-1, 0.25, 2, 0.055); word(g, 'BUSY BUS', 0, 0, 0.32, '#1d1d22', '#ffffff', 0.07); });
    bumper(m, 2.1, 0.55, -3.28, M.dark);
  },
  hotdog(m) { sticker(m, 0.5, 0.5, 1.62, -2.47, (g) => { star(g, 0, 0, 0.22, '#ffe14d'); }); },
};
