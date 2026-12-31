// A body that has died: its parts fall, held together at the joints as the model's .phy says (weights, how far each joint turns). The game's physics engine is
// not public: this solves places directly, step by step (position based dynamics), so it falls as the game's do in kind, not in every move. Pure JavaScript.
const D = Math.PI / 180, IN = 1 / 0.0254, STEPS = 8, GRAVITY = 800;
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(a[0], a[1], a[2]);
const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]], inv = (q) => [-q[0], -q[1], -q[2], q[3]], norm = (q) => { const l = Math.hypot(...q) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
const turn = (q, v) => { const t = cross(q, v).map((x) => x * 2); return add(add(v, t, q[3]), cross(q, t)); };
const vecOf = (q) => { const s = q[3] < 0 ? -1 : 1, l = Math.hypot(q[0], q[1], q[2]); if (l < 1e-9) return [0, 0, 0]; const a = 2 * Math.atan2(l, q[3] * s) / l * s; return [q[0] * a, q[1] * a, q[2] * a]; }; // a turn as axis times angle
/** a 3x4 matrix (12 numbers from o) -> { at, q } */
export function placeOf(W, o = 0) {
  const m = (r, c) => W[o + r * 4 + c], t = m(0, 0) + m(1, 1) + m(2, 2), at = [W[o + 3], W[o + 7], W[o + 11]]; if (t > 0) { const s = Math.sqrt(t + 1) * 2; return { at, q: norm([(m(2, 1) - m(1, 2)) / s, (m(0, 2) - m(2, 0)) / s, (m(1, 0) - m(0, 1)) / s, s / 4]) }; }
  const i = m(0, 0) > m(1, 1) && m(0, 0) > m(2, 2) ? 0 : m(1, 1) > m(2, 2) ? 1 : 2, j = (i + 1) % 3, k = (i + 2) % 3, s = Math.sqrt(1 + m(i, i) - m(j, j) - m(k, k)) * 2, q = [0, 0, 0, 0]; q[i] = s / 4; q[j] = (m(j, i) + m(i, j)) / s; q[k] = (m(k, i) + m(i, k)) / s; q[3] = (m(k, j) - m(j, k)) / s; return { at, q: norm(q) };
}
const put = (W, o, at, [x, y, z, w]) => W.set([1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), at[0], 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), at[1], 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y), at[2]], o);
/** a player's .phy -> { parts: [{ bone, mass, mid, inertia, corners, spin }], joints: [{ parent, child, min, max }] } */
export function readBody(phy) {
  const v = new DataView(phy.buffer, phy.byteOffset, phy.byteLength), n = v.getInt32(8, true), solids = []; let p = 16;
  for (let s = 0; s < n; s++) {
    const size = v.getInt32(p, true), o = p + 32, f = (k) => v.getFloat32(o + k * 4, true), pts = new Map(), stack = [o + v.getInt32(o + 32, true)]; // surface: centre of mass, inertia for each kilogram
    while (stack.length) { const a = stack.pop(), right = v.getInt32(a, true), l = v.getInt32(a + 4, true); if (right) { stack.push(a + 28, a + right); continue; } if (!l) continue; const e = a + l, base = e + v.getInt32(e, true); for (let t = 0; t < v.getInt16(e + 12, true); t++) for (let k = 0; k < 3; k++) { const i = v.getUint32(e + 16 + t * 16 + 4 + k * 4, true) & 0xffff, q = base + i * 16; pts.set(q, [v.getFloat32(q, true) * IN, v.getFloat32(q + 8, true) * IN, -v.getFloat32(q + 4, true) * IN]); } }
    solids.push({ mid: [f(0) * IN, f(2) * IN, -f(1) * IN], inertia: [f(3), f(5), f(4)].map((x) => x * IN * IN), points: [...pts.values()] }); p += 4 + size;
  }
  const text = new TextDecoder('latin1').decode(phy.subarray(p)), blocks = [...text.matchAll(/(solid|ragdollconstraint)\s*\{([^}]*)\}/g)].map((m) => [m[1], Object.fromEntries([...m[2].matchAll(/"([^"]+)"\s+"([^"]*)"/g)].map((x) => [x[1].toLowerCase(), x[2]]))]), parts = [], joints = [];
  for (const [kind, k] of blocks) if (kind === 'solid') { const s = solids[+k.index]; parts[+k.index] = { bone: k.name.toLowerCase(), mass: +k.mass, spin: +k.rotdamping, mid: s.mid, inertia: s.inertia.map((x) => x * +k.mass * (+k.inertia || 1)), corners: far(s.points, s.mid) }; } else joints.push({ parent: +k.parent, child: +k.child, min: ['x', 'y', 'z'].map((a) => +k[a + 'min'] * D), max: ['x', 'y', 'z'].map((a) => +k[a + 'max'] * D) });
  return { parts, joints };
}
// the corners that stick out furthest, around the middle
function far(points, mid) { const out = new Set(); for (let i = 0; i < 14; i++) { const z = 1 - 2 * (i + 0.5) / 14, r = Math.sqrt(1 - z * z), a = i * 2.39996, w = [r * Math.cos(a), r * Math.sin(a), z]; out.add(points.reduce((b, p) => (dot(p, w) > dot(b, w) ? p : b))); } return [...out].map((p) => sub(p, mid)); }
export class Ragdoll {
  /** body: readBody(); bones: the model's (parents, poseToBone); world: each bone's matrix in the map; near(mn, mx) -> trace(a, b) -> { fraction, normal, startSolid } or null */
  constructor(body, bones, world, near) {
    Object.assign(this, { bones, near, age: 0, still: 0, done: false }); const at = new Map(bones.map((b, i) => [b.name.toLowerCase(), i]));
    this.parts = body.parts.map((s) => { const b = at.get(s.bone), P = placeOf(world, b * 12); return { ...s, b, q: P.q, c: add(P.at, turn(P.q, s.mid)), v: [0, 0, 0], w: [0, 0, 0], im: 1 / s.mass, ii: s.inertia.map((x) => 1 / x) }; }); this.of = new Map(this.parts.map((p) => [p.b, p]));
    const rest = (i) => { const M = bones[i].poseToBone, P = placeOf(M), q = inv(P.q); return { q, at: turn(q, P.at.map((x) => -x)) }; }; // where bones are as the model was made: the joints are straight there
    this.joints = body.joints.map((j) => { const a = this.parts[j.parent], b = this.parts[j.child], A = rest(a.b), B = rest(b.b), o = sub(b.c, turn(b.q, b.mid)); return { ...j, a, b, ra: turn(inv(a.q), sub(o, a.c)), rb: b.mid.map((x) => -x), to: norm(mul(inv(A.q), B.q)) }; });
    this.local = bones.map((b, i) => { const P = placeOf(world, i * 12); if (b.parent < 0) return P; const Q = placeOf(world, b.parent * 12), q = inv(Q.q); return { at: turn(q, sub(P.at, Q.at)), q: norm(mul(q, P.q)) }; }); this.W = Float32Array.from(world);
  }
  /** a blow at a place: kilograms times inches a second */
  hit(at, push) { let p = null, l = Infinity; for (const x of this.parts) { const d = len(sub(x.c, at)); if (d < l) { l = d; p = x; } } p.v = add(p.v, push, p.im); p.w = add(p.w, this._spin(p, cross(sub(at, p.c), push))); this.done = false; this.still = 0; }
  _spin(p, t) { const l = turn(inv(p.q), t); return turn(p.q, [l[0] * p.ii[0], l[1] * p.ii[1], l[2] * p.ii[2]]); } // what a turning force does to it
  _roll(p, r) { const l = len(r); if (l < 1e-12) return; const k = Math.sin(Math.min(1, l) / 2) / l; p.q = norm(mul([r[0] * k, r[1] * k, r[2] * k, Math.cos(Math.min(1, l) / 2)], p.q)); }
  // two places brought together by d (b's towards a's), each part giving way by its weight
  _pull(a, ra, b, rb, d) { const l = len(d); if (l < 1e-6) return; const n = d.map((x) => x / l), give = (p, r) => (p ? p.im + dot(cross(r, n), this._spin(p, cross(r, n))) : 0), s = l / (give(a, ra) + give(b, rb)), P = n.map((x) => x * s); if (a) { a.c = add(a.c, P, -a.im); this._roll(a, this._spin(a, cross(ra, P)).map((x) => -x)); } if (b) { b.c = add(b.c, P, b.im); this._roll(b, this._spin(b, cross(rb, P))); } }
  tick(dt) {
    if (this.done) return; this.age += dt; const h = dt / STEPS, mn = [0, 1, 2].map((k) => Math.min(...this.parts.map((p) => p.c[k])) - 40), mx = [0, 1, 2].map((k) => Math.max(...this.parts.map((p) => p.c[k])) + 40), trace = this.near(mn, mx), touch = []; let fast = 0;
    if (trace) for (const p of this.parts) for (const r of p.corners) { // which walls its corners are at, or will be in this tick
      const w = turn(p.q, r), l = len(w), more = 1 + (2 + len(p.v) * dt) / l, t = trace(p.c, add(p.c, w, more)); if (t.startSolid || t.fraction >= 1) continue; const at = add(p.c, w, more * t.fraction); if (dot(t.normal, w) < 0) touch.push({ p, r, n: t.normal, d: dot(t.normal, at) + 0.05 });
    }
    const start = this.parts.map((p) => p.c);
    for (let s = 0; s < STEPS; s++) {
      for (const p of this.parts) { p.c0 = p.c; p.q0 = p.q; p.v[2] -= GRAVITY * h; p.c = add(p.c, p.v, h); this._roll(p, p.w.map((x) => x * h)); }
      for (const j of this.joints) {
        const { a, b } = j, rest = mul(a.q, j.to), v = vecOf(mul(inv(rest), b.q)), over = v.map((x, k) => (x < j.min[k] ? x - j.min[k] : x > j.max[k] ? x - j.max[k] : 0)), l = len(over); // turned too far: back
        if (l > 1e-4) { const n = turn(rest, over.map((x) => x / l)), ga = dot(n, this._spin(a, n)), gb = dot(n, this._spin(b, n)), k = Math.min(l, 0.2) * 0.5 / (ga + gb); this._roll(a, this._spin(a, n).map((x) => x * k)); this._roll(b, this._spin(b, n).map((x) => -x * k)); }
        const ra = turn(a.q, j.ra), rb = turn(b.q, j.rb); this._pull(a, ra, b, rb, sub(add(a.c, ra), add(b.c, rb)));
      }
      for (const { p, r, n, d } of touch) {
        let w = turn(p.q, r), deep = d - dot(n, add(p.c, w)); if (deep <= 0) continue; deep = Math.min(deep, 1); this._pull(null, null, p, w, n.map((x) => x * deep));
        w = turn(p.q, r); const slid = sub(add(p.c, w), add(p.c0, turn(p.q0, r))), side = add(slid, n, -dot(slid, n)), l = len(side); if (l > 1e-6) this._pull(null, null, p, w, side.map((x) => -x * Math.min(1, 0.64 * deep / l))); // it grips
      }
      for (const p of this.parts) { p.v = sub(p.c, p.c0).map((x) => x / h); p.w = vecOf(mul(p.q, inv(p.q0))).map((x) => x / h); const k = Math.max(0, 1 - p.spin * h), u = 1 - 0.05 * h, sp = len(p.v), w = len(p.w); p.w = p.w.map((x) => x * k * (w > 30 ? 30 / w : 1)); p.v = p.v.map((x) => x * u * (sp > 2000 ? 2000 / sp : 1)); }
    }
    this.parts.forEach((p, i) => { if (trace) { const t = trace(start[i], p.c); if (!t.startSolid && t.fraction < 1) { p.c = add(add(start[i], sub(p.c, start[i]), t.fraction), t.normal, 1); p.v = add(p.v, t.normal, -Math.min(0, dot(p.v, t.normal))); } } fast = Math.max(fast, len(p.v)); });
    this.still = fast < 12 ? this.still + dt : 0; if (this.still > 0.6 || this.age > 12) this.done = true;
  }
  /** every bone's matrix in the map now */
  world() { const P = []; this.bones.forEach((b, i) => { const p = this.of.get(i); let at, q; if (p) { q = p.q; at = sub(p.c, turn(q, p.mid)); } else { const l = this.local[i], up = P[b.parent]; if (up) { q = norm(mul(up.q, l.q)); at = add(up.at, turn(up.q, l.at)); } else { at = l.at; q = l.q; } } P[i] = { at, q }; put(this.W, i * 12, at, q); }); return this.W; }
  /** how far the joints are pulled apart, at most (for tests) */
  get gap() { return Math.max(...this.joints.map((j) => len(sub(add(j.a.c, turn(j.a.q, j.ra)), add(j.b.c, turn(j.b.q, j.rb)))))); }
}
