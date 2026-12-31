// A grenade's body (tf_weapon_grenade_pipebomb: a VPhysics object of the model's own .phy): a tapering cylinder that tumbles, bounces and rolls.
// The game's physics engine is not public, but it can be asked: the numbers here were measured by running the one of Valve's public dedicated server
// with this very model (tools/tf/physprobe.cpp, 2026-12-30): weight, inertia, air drag, the most spin, how much bounces back (the root of both
// sides' elasticity multiplied, never under 0.2) and rubs (both frictions multiplied). What is done with them is plain rigid body
// mechanics, impulses where corners touch: close to the engine's (physcompare.mjs), not the same. Pure JavaScript.
const G = 800, D = Math.PI / 180, MOST = 2000, SPIN = 3240 * D, M = 0.0254, AIR = 2, LIFT = 7.5; // LIFT: what every bounce there gets on top, inches a second
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// name: elasticity, friction, where they are not the default's 0.25 and 0.8
const of = (e, f, names) => names.split(' ').map((n) => [n, [e, f]]);
const STUFF = new Map([...of(0.1, 0.8, 'solidmetal metal_box metal_barrel floating_metal_barrel combine_metal metalvent wood wood_lowdensity wood_box wood_crate wood_plank wood_solid wood_furniture wood_panel water wade woodladder computer papercup foliage'),
  ...of(0.2, 0.8, 'metalpanel canister metalvehicle concrete rock porcelain boulder brick concrete_block rubber'), ...of(0.01, 0.8, 'dirt grass carpet plaster cardboard floatingstandable sand paper ceiling_tile snow plastic_barrel plastic_box plastic item plastic_barrel_buoyant antlionsand'),
  ...of(0.01, 0.6, 'mud'), ...of(0.01, 0.1, 'slipperyslime'), ...of(0.3, 0.8, 'tile'), ...of(0.1, 0.9, 'slime'), ...of(0.2, 0.5, 'glass combine_glass'), ...of(0.2, 0.4, 'gravel'), ...of(0.1, 0.1, 'ice'), ...of(0.15, 0.1, 'slipperymetal'),
  ...of(0.3, 0.4, 'glassbottle pottery'), ...of(0.2, 1, 'rubbertire'), ...of(0.99, 0.3, 'popcan paintcan')]);
const OWN = [0.25, 0.8]; // demoman_grenade, and the sticky's default
export const matter = (name) => { const [e, f] = STUFF.get((name || '').toLowerCase()) || OWN; return [Math.max(0.2, Math.sqrt(e * OWN[0])), f * OWN[1]]; };
// the .phy's corners: rings of twelve [along, radius]. One more ring half way, for edges that come between
const ring = (x, r, n = 12) => (r ? Array.from({ length: n }, (_, i) => [x, r * Math.cos(i * 2 * Math.PI / n), r * Math.sin(i * 2 * Math.PI / n)]) : [[x, 0, 0]]);
const shape = (points, com, inertia, area, turn) => ({ turn, at: points.map((p) => [p[0] - com, p[1], p[2]]), com, inertia, area, reach: Math.max(...points.map((p) => Math.hypot(p[0] - com, p[1], p[2]))) });
export const SHAPES = {
  grenade: shape([...ring(-6.19, 3.25), ...ring(-1.3, 3.18), ...ring(3.59, 3.12), ...ring(4.82, 2.75), ...ring(5.93, 1.64), [6.39, 0, 0]], -0.518, [3.297, 11.46, 11.46], [0.0039, 0.00996, 0.00996], [0.00727, 0.00303, 0.00303]),
  sticky: shape([-3.82, -2.2, 0, 2.2, 3.82].flatMap((x) => ring(x, Math.sqrt(4.41 ** 2 - x * x))).concat([[4.41, 0, 0], [-4.41, 0, 0]]), 0, [5.31, 5.31, 5.19], [0.00749, 0.00731, 0.00749], [0.006, 0.006, 0.006]),
};
/** a turn (x, y, z, w) out of three axes: ahead, left, up */
export function turnOf(f, l, u) {
  const t = f[0] + l[1] + u[2], q = t > 0 ? [l[2] - u[1], u[0] - f[2], f[1] - l[0], 1 + t] : f[0] > l[1] && f[0] > u[2] ? [1 + f[0] - l[1] - u[2], f[1] + l[0], u[0] + f[2], l[2] - u[1]]
    : l[1] > u[2] ? [f[1] + l[0], 1 + l[1] - f[0] - u[2], l[2] + u[1], u[0] - f[2]] : [u[0] + f[2], l[2] + u[1], 1 + u[2] - f[0] - l[1], f[1] - l[0]];
  const n = Math.hypot(...q); return q.map((x) => x / n);
}
export const axes = ([x, y, z, w]) => [[1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)], [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)], [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]];
const out = (A, p) => [0, 1, 2].map((k) => A[0][k] * p[0] + A[1][k] * p[1] + A[2][k] * p[2]), into = (A, v) => A.map((a) => dot(a, v));
export class Tumble {
  /** origin of the model, speed, turn, spin in degrees a second about its own axes */
  constructor(shape, origin, vel, turn, spin) { this.s = shape; this.q = turn; const A = axes(turn); this.c = origin.map((x, k) => x + A[0][k] * shape.com); this.v = vel.slice(); this.w = out(A, spin.map((x) => x * D)); }
  get origin() { const A = axes(this.q); return this.c.map((x, k) => x - A[0][k] * this.s.com); }
  /** dt seconds on. trace(a, b, half); near(min, max) -> a trace of points for what is in that box, or null; surf(trace) -> its material's name.
   *  -> null in the air, or { speed, n, trace }: the hardest touch, inches a second along the surface's normal. stop: at the first touch */
  step(dt, { trace, near, surf }, stop = false) {
    const s = this.s, to = this.c.map((x, k) => x + this.v[k] * dt - (k === 2 ? G * dt * dt : 0));
    const mn = [0, 1, 2].map((k) => Math.min(this.c[k], to[k]) - s.reach - 1), mx = [0, 1, 2].map((k) => Math.max(this.c[k], to[k]) + s.reach + 1), ray = near ? near(mn, mx) : (a, b) => trace(a, b, [0, 0, 0]);
    if (!ray) { this._fly(dt); return null; } // nothing about
    const n = Math.max(1, Math.min(12, Math.ceil((Math.hypot(...this.v) + Math.hypot(...this.w) * s.reach) * dt / 2.5))); let hit = null;
    for (let i = 0; i < n; i++) {
      const was = this.c.slice(); this._fly(dt / n);
      const r = ray(was, this.c); if (r.fraction < 1 && !r.startSolid) this.c = was.map((x, k) => x + (this.c[k] - x) * r.fraction + r.normal[k] * 0.1); // its middle never goes through
      const m = this._touch(ray, surf); if (m && (!hit || m.speed > hit.speed)) hit = m; if (m && stop) break;
    }
    return hit;
  }
  _fly(dt) {
    const v = this.v; v[2] -= G * dt;
    const A = axes(this.q), d = into(A, v), drag = Math.min(1, AIR / 2 * M * dt * d.reduce((x, c, k) => x + Math.abs(c) * this.s.area[k], 0)), l = Math.hypot(...v), k = (1 - drag) * Math.min(1, MOST / (l || 1));
    for (let i = 0; i < 3; i++) { v[i] *= k; this.c[i] += v[i] * dt; }
    // nothing turns it in the air: what it keeps is its angular momentum
    const I = this.s.inertia, a = into(A, this.w), g = cross(a, a.map((x, j) => x * I[j])), b = a.map((x, j) => x - g[j] / I[j] * dt), e = Math.hypot(...a), f = Math.hypot(...b); const slow = Math.max(0, 1 - dt * a.reduce((x, c, j) => x + Math.abs(c) * this.s.turn[j], 0)); this.w = out(A, b.map((x) => x * Math.min(e * slow, SPIN) / (f || 1)));
    const [x, y, z] = this.w.map((c) => c * dt / 2), [p, q, r, w] = this.q, t = [p + x * w + y * r - z * q, q + y * w + z * p - x * r, r + z * w + x * q - y * p, w - x * p - y * q - z * r], u = Math.hypot(...t); this.q = t.map((c) => c / u);
  }
  _touch(ray, surf) {
    const A = axes(this.q), I = this.s.inertia, hits = []; let deep = 0, most = null;
    for (const p of this.s.at) {
      const r = out(A, p), t = ray(this.c, this.c.map((x, k) => x + r[k])); if (t.fraction >= 1 || t.startSolid) continue;
      const n = t.normal, d = -(1 - t.fraction) * dot(r, n); if (d <= 0) continue; const vn = dot(this.v, n) + dot(cross(this.w, r), n), rn = cross(r, n), a = into(A, rn);
      hits.push({ r, n, d, vn, e: 0, f: 0, j: 0, jt: [0, 0, 0], m: 1 / (1 + a[0] * a[0] / I[0] + a[1] * a[1] / I[1] + a[2] * a[2] / I[2]), t });
      if (!most || -vn > most.speed) most = { speed: Math.max(0, -vn), n, trace: t };
    }
    if (!hits.length) return null;
    for (const h of hits) { [h.e, h.f] = matter(surf ? surf(h.t) : ''); if (this.s.slick) h.f *= this.s.slick; if (this.s.spring) h.e *= this.s.spring; }
    const push = (h, j) => { for (let k = 0; k < 3; k++) this.v[k] += j[k]; const a = into(A, cross(h.r, j)).map((x, k) => x / I[k]), w = out(A, a); for (let k = 0; k < 3; k++) this.w[k] += w[k]; };
    // one corner at a time, the one that comes in hardest first, as the engine does: together they would take too much of its speed
    const at = (h) => { const u = cross(this.w, h.r); return this.v.map((x, k) => x + u[k]); };
    for (let i = 0; i < 6; i++) {
      let h = null, c = -0.5; for (const x of hits) { const v = dot(at(x), x.n); if (v < c) { c = v; h = x; } } if (!h) break;
      const goal = c < -5 ? -c * h.e + LIFT * (i ? 0 : 1) : 0; h.j = 0; h.jt = [0, 0, 0];
      for (let q = 0; q < 4; q++) {
        const j = Math.max(0, h.j + (goal - dot(at(h), h.n)) * h.m), dj = j - h.j; h.j = j; push(h, h.n.map((x) => x * dj));
        const u = at(h), k = dot(u, h.n), s = u.map((x, y) => x - h.n[y] * k), l = Math.hypot(...s); if (l < 1e-6) continue;
        const d = s.map((x) => x / l), a = into(A, cross(h.r, d)), m = 1 / (1 + a[0] * a[0] / I[0] + a[1] * a[1] / I[1] + a[2] * a[2] / I[2]), was = h.jt, next = was.map((x, y) => x - s[y] * m), z = Math.hypot(...next), g = Math.min(1, h.f * h.j / (z || 1)); h.jt = next.map((x) => x * g); push(h, h.jt.map((x, y) => x - was[y]));
      }
      const w = Math.hypot(...this.w); if (w > SPIN) this.w = this.w.map((x) => x * SPIN / w);
    }
    // out of what it went into, each surface once
    const seen = []; for (const h of hits.sort((a, b) => b.d - a.d)) { if (seen.some((n) => dot(n, h.n) > 0.95)) continue; seen.push(h.n); deep = Math.max(0, h.d - 0.03); for (let k = 0; k < 3; k++) this.c[k] += h.n[k] * deep; }
    return most;
  }
}
