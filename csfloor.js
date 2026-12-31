// Counter-Strike: Source's guns on the floor: thrown away with G, tumbling, lying, picked up by walking over them. How one flies off was
// measured on the game's own server (tools/css/README.md); the body is tumble.js's with the corners of the gun's own .phy. Pure JavaScript.
import { Tumble, turnOf, axes } from './tumble.js';
import { parsePhy } from './phy.js';
export const MOST = 30; // on the floor at once, the oldest goes first (the user's wish: the game keeps them all)
const WAIT = 0.765, NEAR = 36, D = Math.PI / 180, STILL = 0.5; // seconds until the one thrown away can be picked up; how much wider than itself it is to the touch
/** the corners of a gun's .phy around its middle */
export function bodyOf(phy) {
  const P = parsePhy(phy), all = (P.hulls || P).flatMap((h) => h.points || h), seen = new Map(); for (const p of all) seen.set(p.map((x) => Math.round(x * 4)).join(), p); let at = [...seen.values()];
  const mn = [0, 1, 2].map((k) => Math.min(...at.map((p) => p[k]))), mx = [0, 1, 2].map((k) => Math.max(...at.map((p) => p[k]))), com = mn.map((x, k) => (x + mx[k]) / 2), d = mx.map((x, k) => Math.max(1, x - mn[k]));
  if (at.length > 24) { const out = new Set(); for (let i = 0; i < 40; i++) { const a = i * 2.39996, z = 1 - 2 * (i + 0.5) / 40, r = Math.sqrt(1 - z * z), v = [r * Math.cos(a), r * Math.sin(a), z]; out.add(at.reduce((b, p) => ((p[0] - com[0]) * v[0] + (p[1] - com[1]) * v[1] + (p[2] - com[2]) * v[2] > (b[0] - com[0]) * v[0] + (b[1] - com[1]) * v[1] + (b[2] - com[2]) * v[2] ? p : b))); } at = [...out]; }
  at = at.map((p) => p.map((x, k) => x - com[k]));
  return { mid: com, half: d.map((x) => x / 2), shape: { at, com: 0, area: [0, 0, 0], turn: [0, 0, 0], inertia: [(d[1] ** 2 + d[2] ** 2) / 12, (d[0] ** 2 + d[2] ** 2) / 12, (d[0] ** 2 + d[1] ** 2) / 12], reach: Math.max(...at.map((p) => Math.hypot(...p))) } };
}
export class Floor {
  /** bodies: id -> bodyOf(); env: tumble.js's; gone(gun): its picture goes */
  constructor(bodies, env, gone) { Object.assign(this, { bodies, env, gone, list: [], time: 0, n: 0 }); }
  /** from: { eye, yaw, pitch (degrees, down positive), vel } */
  drop(gun, { eye, yaw, pitch, vel }) {
    const B = this.bodies[gun.id], y = yaw * D, f = [Math.cos(y), Math.sin(y), 0], r = [f[1], -f[0], 0], q = Math.max(-1, Math.min(1, pitch / 45)), ahead = 113 * Math.cos(pitch * D) - (q > 0 ? 32 * q : 0), up = 172 + (q < 0 ? -88 * q : 14 * q);
    const pos = eye.map((x, k) => x + r[k] * 8 + f[k] * 2 - (k === 2 ? 15 : 0)), a = (yaw - 60) * D, F = [Math.cos(a), Math.sin(a), 0], L = [-F[1], F[0], 0];
    const w = this.env.trace(eye, pos, [0, 0, 0]); if (w.fraction < 1) for (let k = 0; k < 3; k++) pos[k] = eye[k] + (pos[k] - eye[k]) * Math.max(0, w.fraction - 0.1); // not into the wall one stands at
    const body = new Tumble(B.shape, pos, f.map((x, k) => x * ahead + vel[k] + (k === 2 ? up : 0)), turnOf(F, L, [0, 0, 1]), [200, 200, 200]);
    const g = { gun, B, body, born: this.time, rest: 0, id: ++this.n, was: body.c.slice(), wasQ: body.q }; this.list.push(g); while (this.list.length > MOST) this._out(this.list[0]); return g;
  }
  _out(g) { this.list.splice(this.list.indexOf(g), 1); this.gone(g); }
  clear() { for (const g of this.list.slice()) this._out(g); }
  tick(dt) {
    this.time += dt;
    for (const g of this.list) { g.was = g.body.c.slice(); g.wasQ = g.body.q; if (g.rest >= STILL) { if (!(++g.look % 20)) { const c = g.body.c; if (this.env.trace(c, [c[0], c[1], c[2] - g.B.shape.reach - 2], [0, 0, 0]).fraction >= 1) g.rest = 0; } continue; } // what it lay on is gone: it falls on
      g.look = g.look || g.id; g.body.step(dt, this.env); if (Math.hypot(...g.body.v) < 12 && Math.hypot(...g.body.w) < 2) g.rest += dt; else g.rest = Math.max(0, g.rest - dt); if (g.rest >= STILL) { g.body.v = [0, 0, 0]; g.body.w = [0, 0, 0]; } }
  }
  /** where to draw it, a of the way from the tick before to this one: origin and axes */
  place(g, a) {
    const q = g.body.q, p = g.wasQ, s = q.reduce((n, x, k) => n + x * p[k], 0) < 0 ? -1 : 1, m = p.map((x, k) => x + (s * q[k] - x) * a), l = Math.hypot(...m) || 1, A = axes(m.map((x) => x / l)), c = g.was.map((x, k) => x + (g.body.c[k] - x) * a), o = g.B.mid;
    return { at: c.map((x, k) => x - A[0][k] * o[0] - A[1][k] * o[1] - A[2][k] * o[2]), A };
  }
  /** what a player at mn..mx (eye at eye) touches and wants(gun), taken off the floor, or null */
  touch(mn, mx, eye, wants) {
    for (const g of this.list) {
      if (this.time - g.born < WAIT || !wants(g.gun)) continue; const A = axes(g.body.q), c = g.body.c, h = [0, 1, 2].map((k) => g.B.half.reduce((n, x, j) => n + Math.abs(A[j][k]) * x, 0));
      if ([0, 1, 2].some((k) => c[k] + h[k] + (k === 2 ? NEAR / 2 : NEAR) < mn[k] || c[k] - h[k] - (k === 2 ? 0 : NEAR) > mx[k])) continue;
      if (this.env.trace(eye, c, [0, 0, 0]).fraction < 0.9) continue; // not through a wall
      this._out(g); return g.gun;
    }
    return null;
  }
}
