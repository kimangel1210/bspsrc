// Counter-Strike: Source's guns on the floor: thrown away with G, tumbling, lying, picked up by walking over them. How one flies off was
// measured on the game's own server (tools/css/README.md); the body is tumble.js's with the corners of the gun's own .phy. Pure JavaScript.
import { Tumble, turnOf, axes } from './tumble.js';
import { parsePhy } from './phy.js';
export const MOST = 30; // on the floor at once, the oldest goes first (the user's wish: the game keeps them all)
const WAIT = 0.765, NEAR = 36, D = Math.PI / 180, STILL = 0.5; // seconds until the one thrown away can be picked up; how much wider than itself it is to the touch
/** the corners of a gun's .phy around its centre of mass, which the file tells with its inertia (in metres, and with other axes) */
export function bodyOf(phy) {
  const P = parsePhy(phy), all = P.hulls.flatMap((h) => h.points), seen = new Map(); for (const p of all) seen.set(p.map((x) => Math.round(x * 4)).join(), p); let at = [...seen.values()];
  const v = new DataView(phy.buffer, phy.byteOffset, phy.byteLength), o = v.getInt32(0, true) + 32, f = (k) => v.getFloat32(o + k * 4, true) / 0.0254, com = [f(0), f(2), -f(1)], I = [3, 5, 4].map((k) => v.getFloat32(o + k * 4, true) / 0.0254 ** 2);
  const mn = [0, 1, 2].map((k) => Math.min(...at.map((p) => p[k]))), mx = [0, 1, 2].map((k) => Math.max(...at.map((p) => p[k])));
  if (at.length > 24) { const out = new Set(); for (let i = 0; i < 40; i++) { const a = i * 2.39996, z = 1 - 2 * (i + 0.5) / 40, r = Math.sqrt(1 - z * z), w = [r * Math.cos(a), r * Math.sin(a), z], far = (p) => p.reduce((n, x, k) => n + x * w[k], 0); out.add(at.reduce((b, p) => (far(p) > far(b) ? p : b))); } at = [...out]; }
  at = at.map((p) => p.map((x, k) => x - com[k]));
  // it flies as on the game's server and springs up as hard (spring, slick: against tumble.js's own); which way it ends up lying is as much a mix
  return { mid: com, lo: mn.map((x, k) => x - com[k]), hi: mx.map((x, k) => x - com[k]), shape: { at, com: 0, area: [0, 0, 0], turn: [0.05, 0.05, 0.05], slick: 0.45, spring: 2.2, inertia: I, reach: Math.max(...at.map((p) => Math.hypot(...p))) } };
}
export class Floor {
  /** bodies: id -> bodyOf(); env: tumble.js's; gone(gun): its picture goes */
  constructor(bodies, env, gone) { Object.assign(this, { bodies, env, gone, list: [], time: 0, n: 0 }); }
  /** from: { eye, yaw, pitch (degrees, down positive), vel } */
  drop(gun, { eye, yaw, pitch, vel, toss = null }) {
    if (toss) return this._toss(gun, eye, yaw * D, vel, toss);
    // it leaves the right hand pointing the way one looks, with these speeds for its centre of mass (level, and 40 degrees up and down)
    const B = this.bodies[gun.id], y = yaw * D, e = pitch * D, f = [Math.cos(y), Math.sin(y), 0], r = [f[1], -f[0], 0], q = pitch / 40, ahead = 131 - (q > 0 ? 43 * q : 0), up = 150 + (q > 0 ? 7 * q : -40 * q) + 6;
    const F = [Math.cos(e) * f[0], Math.cos(e) * f[1], -Math.sin(e)], L = [-r[0], -r[1], 0], U = [F[1] * L[2] - F[2] * L[1], F[2] * L[0] - F[0] * L[2], F[0] * L[1] - F[1] * L[0]];
    const pos = eye.map((x, k) => x + r[k] * 8 + f[k] * 11 - (k === 2 ? 18 : 0) + F[k] * B.mid[0] + L[k] * B.mid[1] + U[k] * B.mid[2]);
    const w = this.env.trace(eye, pos, [0, 0, 0]); if (w.fraction < 1) for (let k = 0; k < 3; k++) pos[k] = eye[k] + (pos[k] - eye[k]) * Math.max(0, w.fraction - 0.1); // not into the wall one stands at
    const body = new Tumble(B.shape, pos, f.map((x, k) => x * ahead + r[k] * 26 + vel[k] + (k === 2 ? up : 0)), turnOf(F, L, U), [200, 200, 200]);
    return this._add(gun, B, body);
  }
  /** CS:GO's, as its server throws them: out of the hand of the body, however far up or down one looks. at: ahead, to the right, up from the eye; turn: pitch, yaw, roll */
  _toss(gun, eye, yaw, vel, { at, turn, ahead, stray, up, own, spin }) {
    const B = this.bodies[gun.id], f = [Math.cos(yaw), Math.sin(yaw), 0], r = [f[1], -f[0], 0], p = turn[0] * D, y = yaw + turn[1] * D, o = turn[2] * D, sp = Math.sin(p), cp = Math.cos(p), sy = Math.sin(y), cy = Math.cos(y), so = Math.sin(o), co = Math.cos(o), any = () => (Math.random() * 2 - 1) * stray, x = ahead + any(), z = any();
    const F = [cp * cy, cp * sy, -sp], L = [so * sp * cy - co * sy, so * sp * sy + co * cy, so * cp], U = [co * sp * cy + so * sy, co * sp * sy - so * cy, co * cp], pos = eye.map((c, k) => c + f[k] * at[0] + r[k] * at[1] + (k === 2 ? at[2] : 0));
    const w = this.env.trace(eye, pos, [0, 0, 0]); if (w.fraction < 1) for (let k = 0; k < 3; k++) pos[k] = eye[k] + (pos[k] - eye[k]) * Math.max(0, w.fraction * 0.9);
    return this._add(gun, B, new Tumble(B.shape, pos, f.map((c, k) => c * x + r[k] * z + vel[k] * own + (k === 2 ? up : 0)), turnOf(F, L, U), [spin, spin, spin]));
  }
  _add(gun, B, body) {
    const g = { gun, B, body, born: this.time, rest: 0, id: ++this.n, was: body.c.slice(), wasQ: body.q }; this.list.push(g); while (this.list.length > MOST) this._out(this.list[0]); return g;
  }
  _out(g) { this.list.splice(this.list.indexOf(g), 1); this.gone(g); }
  clear() { for (const g of this.list.slice()) this._out(g); }
  tick(dt) {
    this.time += dt;
    for (const g of this.list) { g.was = g.body.c.slice(); g.wasQ = g.body.q; if (g.rest >= STILL) { if (!(++g.look % 20)) { const c = g.body.c; if (this.env.trace(c, [c[0], c[1], c[2] - g.B.shape.reach - 2], [0, 0, 0]).fraction >= 1) g.rest = 0; } continue; } // what it lay on is gone: it falls on
      g.look = g.look || g.id; g.body.step(dt, this.env); if (Math.hypot(...g.body.v) < 12 && Math.hypot(...g.body.w) < 2) g.rest += dt; else g.rest = Math.max(0, g.rest - dt); if (this.time - g.born > 3 && Math.hypot(...g.body.v) < 40) g.rest = STILL; if (g.rest >= STILL) { g.body.v = [0, 0, 0]; g.body.w = [0, 0, 0]; } }
  }
  /** where to draw it, a of the way from the tick before to this one: origin and axes */
  place(g, a) {
    const q = g.body.q, p = g.wasQ, s = q.reduce((n, x, k) => n + x * p[k], 0) < 0 ? -1 : 1, m = p.map((x, k) => x + (s * q[k] - x) * a), l = Math.hypot(...m) || 1, A = axes(m.map((x) => x / l)), c = g.was.map((x, k) => x + (g.body.c[k] - x) * a), o = g.B.mid;
    return { at: c.map((x, k) => x - A[0][k] * o[0] - A[1][k] * o[1] - A[2][k] * o[2]), A };
  }
  /** what a player at mn..mx (eye at eye) touches and wants(gun), taken off the floor, or null */
  touch(mn, mx, eye, wants) {
    for (const g of this.list) {
      if (this.time - g.born < WAIT || !wants(g.gun)) continue; const A = axes(g.body.q), c = g.body.c, lo = [0, 1, 2].map((k) => g.B.lo.reduce((n, x, j) => n + Math.min(A[j][k] * x, A[j][k] * g.B.hi[j]), 0)), hi = [0, 1, 2].map((k) => g.B.lo.reduce((n, x, j) => n + Math.max(A[j][k] * x, A[j][k] * g.B.hi[j]), 0));
      if ([0, 1, 2].some((k) => c[k] + hi[k] + (k === 2 ? NEAR / 2 : NEAR) < mn[k] || c[k] + lo[k] - (k === 2 ? 0 : NEAR) > mx[k])) continue;
      if (this.env.trace(eye, c, [0, 0, 0]).fraction < 0.9) continue; // not through a wall
      this._out(g); return g.gun;
    }
    return null;
  }
}
