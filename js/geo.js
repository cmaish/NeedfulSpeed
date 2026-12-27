// Geometry helpers: rounded boxes, extruded car bodies, tyres, and a
// tiny "merge with vertex colours" utility that keeps draw calls low.
import * as THREE from 'three';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

export function matrixFrom(p = [0, 0, 0], r = [0, 0, 0], s = 1) {
  _p.set(p[0], p[1], p[2]);
  _q.setFromEuler(_e.set(r[0], r[1], r[2]));
  if (typeof s === 'number') _s.set(s, s, s); else _s.set(s[0], s[1], s[2]);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

// A part for mergeParts(): geometry + colour + transform.
export function part(geo, color, p, r, s) {
  return { geo, color: new THREE.Color(color), matrix: matrixFrom(p, r, s) };
}

// Merge many coloured parts into one indexed BufferGeometry with a colour attribute.
export function mergeParts(parts) {
  let vCount = 0, iCount = 0;
  const prepared = parts.map((pt) => {
    const g = pt.geo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (pt.matrix) g.applyMatrix4(pt.matrix);
    if (!g.index) {
      const n = g.attributes.position.count;
      const idx = new Uint32Array(n);
      for (let i = 0; i < n; i++) idx[i] = i;
      g.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    vCount += g.attributes.position.count;
    iCount += g.index.count;
    return { g, color: pt.color };
  });
  const pos = new Float32Array(vCount * 3);
  const nor = new Float32Array(vCount * 3);
  const col = new Float32Array(vCount * 3);
  const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
  let vo = 0, io = 0;
  for (const { g, color } of prepared) {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      pos[(vo + i) * 3] = p.getX(i); pos[(vo + i) * 3 + 1] = p.getY(i); pos[(vo + i) * 3 + 2] = p.getZ(i);
      nor[(vo + i) * 3] = n.getX(i); nor[(vo + i) * 3 + 1] = n.getY(i); nor[(vo + i) * 3 + 2] = n.getZ(i);
      col[(vo + i) * 3] = color.r; col[(vo + i) * 3 + 1] = color.g; col[(vo + i) * 3 + 2] = color.b;
    }
    const gi = g.index;
    for (let i = 0; i < gi.count; i++) idx[io + i] = gi.getX(i) + vo;
    vo += p.count; io += gi.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

const cache = new Map();
function cached(key, fn) {
  if (!cache.has(key)) cache.set(key, fn());
  return cache.get(key);
}

// Rounded box with exact sphere-like normals on the corners.
export function roundedBox(w, h, d, r = 0.1, k = 0) {
  if (!k) { const m = Math.max(w, h, d); k = m < 0.6 ? 1 : m < 2.5 ? 2 : 3; }
  return cached(`rb:${w}:${h}:${d}:${r}:${k}`, () => {
    r = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
    const m = 2 * k + 1;
    const g = new THREE.BoxGeometry(1, 1, 1, m, m, m);
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    const faces = p.count / 6;
    const half = [w / 2, h / 2, d / 2];
    const b = 1 / m;
    const v = [0, 0, 0], inner = [0, 0, 0];
    for (let i = 0; i < p.count; i++) {
      v[0] = p.getX(i); v[1] = p.getY(i); v[2] = p.getZ(i);
      for (let a = 0; a < 3; a++) {
        const c = v[a], t = Math.abs(c) * 2, sgn = Math.sign(c);
        const H = half[a];
        let nc;
        if (t <= b + 1e-6) nc = (t / b) * (H - r);
        else nc = (H - r) + ((t - b) / (1 - b)) * r;
        v[a] = nc * sgn;
        inner[a] = Math.max(-(H - r), Math.min(H - r, v[a]));
      }
      let dx = v[0] - inner[0], dy = v[1] - inner[1], dz = v[2] - inner[2];
      const len = Math.hypot(dx, dy, dz) || 1;
      dx /= len; dy /= len; dz /= len;
      p.setXYZ(i, inner[0] + dx * r, inner[1] + dy * r, inner[2] + dz * r);
      n.setXYZ(i, dx, dy, dz);
      // flat, undistorted texture on each side (faces come in the order +x -x +y -y +z -z)
      const f = Math.floor(i / faces), X = p.getX(i) / w + 0.5, Y = p.getY(i) / h + 0.5, Z = p.getZ(i) / d + 0.5;
      uv.setXY(i, [1 - Z, Z, X, X, X, 1 - X][f], [Y, Y, 1 - Z, Z, Y, Y][f]);
    }
    g.computeBoundingSphere();
    return g;
  });
}

// Car body from a side profile. `draw(shape)` draws in (z, y) coordinates,
// the result is extruded across the car's width with soft rounded edges.
export function profileBody(draw, width, bevel = 0.18) {
  const shape = new THREE.Shape();
  draw(shape);
  const depth = Math.max(0.01, width - bevel * 2);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 5,
    curveSegments: 14,
  });
  g.translate(0, 0, -depth / 2);
  g.rotateY(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

// Flat panel matching part of a profile (windows), lying in the YZ plane.
export function profilePanel(draw) {
  const shape = new THREE.Shape();
  draw(shape);
  const g = new THREE.ShapeGeometry(shape, 10);
  g.rotateY(-Math.PI / 2);
  return g;
}

// Tyre with rounded shoulders, axle along X.
export function tireGeo(r, w, lugs = 0) {
  return cached(`tire:${r}:${w}:${lugs}`, () => {
    const pts = [
      [r * 0.58, -w / 2], [r * 0.86, -w / 2], [r * 0.96, -w / 2 + w * 0.08], [r, -w / 2 + w * 0.24],
      [r, w / 2 - w * 0.24], [r * 0.96, w / 2 - w * 0.08], [r * 0.86, w / 2], [r * 0.58, w / 2],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    let g = new THREE.LatheGeometry(pts, 28);
    g.rotateZ(Math.PI / 2);
    if (lugs > 0) {
      const parts = [{ geo: g, color: new THREE.Color(0x26262c), matrix: null }];
      const lug = new THREE.BoxGeometry(w * 0.42, r * 0.16, r * 0.22);
      for (let i = 0; i < lugs; i++) {
        const a = (i / lugs) * Math.PI * 2;
        for (const side of [-1, 1]) {
          const off = side * w * 0.24 + (i % 2 ? 0.04 : -0.04);
          parts.push({
            geo: lug,
            color: new THREE.Color(0x26262c),
            matrix: matrixFrom([off, Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98], [-a, 0, 0]),
          });
        }
      }
      g = mergeParts(parts);
      g.deleteAttribute('color');
    }
    return g;
  });
}

export function cylX(r, w, seg = 20) {
  return cached(`cylx:${r}:${w}:${seg}`, () => {
    const g = new THREE.CylinderGeometry(r, r, w, seg);
    g.rotateZ(Math.PI / 2);
    return g;
  });
}
export function cylZ(r1, r2, len, seg = 24) {
  return cached(`cylz:${r1}:${r2}:${len}:${seg}`, () => {
    const g = new THREE.CylinderGeometry(r1, r2, len, seg);
    g.rotateX(Math.PI / 2);
    return g;
  });
}
export function cyl(r1, r2, h, seg = 16) {
  return cached(`cyl:${r1}:${r2}:${h}:${seg}`, () => new THREE.CylinderGeometry(r1, r2, h, seg));
}
export function sphere(seg = 24) {
  return cached(`sph:${seg}`, () => new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)));
}
export function box() {
  return cached('box', () => new THREE.BoxGeometry(1, 1, 1));
}

// Puffy five pointed star for the collectibles.
export function starGeo(r1 = 1, r2 = 0.48, depth = 0.32) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? r2 : r1;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.14, bevelSegments: 3,
  });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

// Smooth normals on a non-indexed geometry, but keep creases sharper than `crease` degrees.
export function smoothNormals(geo, crease = 45) {
  if (geo.index) geo = geo.toNonIndexed();
  const pos = geo.attributes.position;
  const n = pos.count, faces = n / 3;
  const cosT = Math.cos((crease * Math.PI) / 180);
  const fn = new Float32Array(faces * 3); // area weighted
  const fu = new Float32Array(faces * 3); // unit
  const map = new Map();
  const key = (i) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  const keys = new Array(n);
  for (let f = 0; f < faces; f++) {
    const a = f * 3, b = a + 1, c = a + 2;
    const abx = pos.getX(b) - pos.getX(a), aby = pos.getY(b) - pos.getY(a), abz = pos.getZ(b) - pos.getZ(a);
    const acx = pos.getX(c) - pos.getX(a), acy = pos.getY(c) - pos.getY(a), acz = pos.getZ(c) - pos.getZ(a);
    const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
    const l = Math.hypot(nx, ny, nz) || 1;
    fn[a] = nx; fn[a + 1] = ny; fn[a + 2] = nz;
    fu[f * 3] = nx / l; fu[f * 3 + 1] = ny / l; fu[f * 3 + 2] = nz / l;
    for (const v of [a, b, c]) {
      const k = (keys[v] = key(v));
      let arr = map.get(k);
      if (!arr) map.set(k, (arr = []));
      arr.push(f);
    }
  }
  const out = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    const f = Math.floor(v / 3);
    let sx = 0, sy = 0, sz = 0;
    for (const g of map.get(keys[v])) {
      const d = fu[f * 3] * fu[g * 3] + fu[f * 3 + 1] * fu[g * 3 + 1] + fu[f * 3 + 2] * fu[g * 3 + 2];
      if (d >= cosT) { sx += fn[g * 3]; sy += fn[g * 3 + 1]; sz += fn[g * 3 + 2]; }
    }
    const l = Math.hypot(sx, sy, sz) || 1;
    out[v * 3] = sx / l; out[v * 3 + 1] = sy / l; out[v * 3 + 2] = sz / l;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return geo;
}
