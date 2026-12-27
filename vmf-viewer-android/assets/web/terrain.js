// The ground made of displacements, to collide with. A map can have 300,000 triangles of it (CS:GO's Dust 2): they stay plain numbers, and the
// solid slab under one is only made when something comes near it (as objects they took 500 MB, twice over while a map opened). Pure JavaScript.
const THICK = 12, KEEP = 8192; // slabs kept at hand: the last 8192 to 16384 asked for

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** solid slab under a triangle (front = its winding's normal), thickness t; null for slivers */
export function triPrism(a, b, c, t = THICK) {
  const nr = cross3(sub3(b, a), sub3(c, a)), l = Math.hypot(nr[0], nr[1], nr[2]);
  if (l < 1e-4) return null;
  const n = [nr[0] / l, nr[1] / l, nr[2] / l];
  const planes = [{ n, d: dot3(n, a) }, { n: [-n[0], -n[1], -n[2]], d: -dot3(n, a) + t }];
  for (const [p, q, r] of [[a, b, c], [b, c, a], [c, a, b]]) {
    let s = cross3(sub3(q, p), n); const sl = Math.hypot(s[0], s[1], s[2]);
    if (sl < 1e-6) return null;
    s = [s[0] / sl, s[1] / sl, s[2] / sl];
    if (dot3(s, r) > dot3(s, p)) s = [-s[0], -s[1], -s[2]];
    planes.push({ n: s, d: dot3(s, p) });
  }
  const pts = [a, b, c].flatMap((p) => [p, [p[0] - n[0] * t, p[1] - n[1] * t, p[2] - n[2] * t]]);
  const min = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k]))), max = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])));
  return { min, max, planes };
}

/** t: what bsp.js hands over, { tris: 9 numbers a triangle, surf: which of names each is, names: floor materials, at: where among map.brushes they stand } */
export class Terrain {
  constructor(t) { this.t = t; this.count = t.tris.length / 9; this.at = t.at; this.min = [0, 0, 0]; this.max = [0, 0, 0]; this.now = new Map(); this.old = new Map(); }
  /** the box of slab i into this.min and this.max, by the same sums as triPrism; false for a sliver, which has none */
  box(i) {
    const T = this.t.tris, o = i * 9, ax = T[o], ay = T[o + 1], az = T[o + 2], bx = T[o + 3], by = T[o + 4], bz = T[o + 5], cx = T[o + 6], cy = T[o + 7], cz = T[o + 8];
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z); if (l < 1e-4) return false;
    x /= l; y /= l; z /= l;
    const edge = (px, py, pz) => Math.hypot(py * z - pz * y, pz * x - px * z, px * y - py * x) < 1e-6; if (edge(ux, uy, uz) || edge(cx - bx, cy - by, cz - bz) || edge(ax - cx, ay - cy, az - cz)) return false;
    const { min, max } = this, X = x * THICK, Y = y * THICK, Z = z * THICK;
    min[0] = Math.min(ax, ax - X, bx, bx - X, cx, cx - X); max[0] = Math.max(ax, ax - X, bx, bx - X, cx, cx - X);
    min[1] = Math.min(ay, ay - Y, by, by - Y, cy, cy - Y); max[1] = Math.max(ay, ay - Y, by, by - Y, cy, cy - Y);
    min[2] = Math.min(az, az - Z, bz, bz - Z, cz, cz - Z); max[2] = Math.max(az, az - Z, bz, bz - Z, cz, cz - Z);
    return true;
  }
  make(i) {
    const T = this.t.tris, p = (k) => [T[i * 9 + k], T[i * 9 + k + 1], T[i * 9 + k + 2]], b = triPrism(p(0), p(3), p(6));
    if (b) { b.k = 'disp'; b.surf = this.t.names[this.t.surf[i]] || null; b.flags = this.t.flags ? this.t.flags[i] : 0;
      const q = [p(0), p(3), p(6)], [front, , ...edges] = b.planes; // the ground as the engine has it for a box: the triangle alone
      b.sheet = { k: 'disp', surf: b.surf, planes: [front, { n: front.n.map((x) => -x), d: -front.d }, ...edges], min: [0, 1, 2].map((k) => Math.min(...q.map((v) => v[k]))), max: [0, 1, 2].map((k) => Math.max(...q.map((v) => v[k]))) }; } return b;
  }
  /** slab i, the same object for as long as it is in use */
  get(i) {
    let b = this.now.get(i); if (b) return b;
    b = this.old.get(i) || this.make(i); this.now.set(i, b);
    if (this.now.size >= KEEP) { this.old = this.now; this.now = new Map(); }
    return b;
  }
}

/** every solid piece of a map, the ground's slabs among them, one after another */
export function* allBrushes(map) {
  const t = map.terrain && new Terrain(map.terrain), at = t ? t.at : 0;
  for (let i = 0; i < at; i++) yield map.brushes[i];
  if (t) for (let i = 0; i < t.count; i++) { const b = t.make(i); if (b) yield b; }
  for (let i = at; i < map.brushes.length; i++) yield map.brushes[i];
}
