// The flamethrower's flames: points thrown out one after another that fly, slow down, rise and slide along walls; the fire that is seen hangs on them.
// After the public Source SDK 2013 (tf_point_manager.cpp, tf_flame.cpp) and the numbers of items_game.txt (weapon_newflame). Pure JavaScript.
export const FLAME = { speed: 2450, drag: 8.5, up: 50, gravity: 0, spread: 2.8, life: 0.6, vary: 0.1, box: 12, most: 30, from: [40, 5, 0] };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** where they start, and what must be free of walls for the weapon to work at all (GetMuzzlePosHelper). look: { eye, f, r, u } */
export const flameFrom = (look) => look.eye.map((x, k) => x + look.f[k] * FLAME.from[0] + look.r[k] * FLAME.from[1] + look.u[k] * FLAME.from[2]);
export class Flames {
  /** env: { trace(a, b, half) -> { fraction, normal, startSolid } for a box around its middle, water(at) } */
  constructor(env, random = Math.random) { this.env = env; this.rnd = random; this.list = []; this.newest = null; this.time = 0; }
  /** one more. vel: how the player moves */
  add(look, vel) {
    if (this.list.length >= FLAME.most) return null;
    // CShotManipulator::ApplySpread, bias 1: within a circle, more in its middle
    let x, y; const r = () => this.rnd() * 2 - 1; do { x = (r() + r()) / 2; y = (r() + r()) / 2; } while (x * x + y * y > 1);
    const s = FLAME.spread * Math.PI / 180, pos = flameFrom(look), vel0 = look.f.map((c, k) => (c + look.r[k] * x * s + look.u[k] * y * s) * FLAME.speed);
    const p = { pos, was: pos.slice(), at: pos.slice(), vel: vel0, push: vel.slice(), born: this.time, life: FLAME.life + r() * FLAME.vary, walls: 0, dead: false }; this.list.push(p); return (this.newest = p);
  }
  tick(dt) {
    this.time += dt; for (const p of this.list) if (this.time > p.born + p.life || this.env.water(p.pos) || !this._move(p, dt)) p.dead = true;
    if (this.list.some((p) => p.dead)) this.list = this.list.filter((p) => !p.dead);
  }
  // CTFPointManager::UpdatePoint, CTFFlameManager::OnPointHitWall
  _move(p, dt) {
    const h = [FLAME.box, FLAME.box, FLAME.box], sp = Math.hypot(...p.vel), dir = sp > 0 ? p.vel.map((x) => x / sp) : [0, 0, 0], along = dot(p.push, dir), g = FLAME.gravity * dt;
    let v = p.vel.map((x, k) => x + dir[k] * along + (k === 2 ? g + FLAME.up : 0)), to = p.pos.map((x, k) => x + v[k] * dt); const t = this.env.trace(p.pos, to, h);
    if (t.startSolid) return false;
    if (t.fraction < 1) { // on along the wall
      p.walls++; const n = t.normal, c = dot(n, v), end = p.pos.map((x, k) => x + (to[k] - x) * t.fraction); v = v.map((x, k) => x - c * n[k]); p.push = [0, 0, 0];
      to = end.map((x, k) => x + FLAME.box * n[k] + (1 - t.fraction) * dt * v[k]);
    } else v = p.vel;
    const keep = Math.max(0, 1 - dt * FLAME.drag); p.vel = v.map((x, k) => x * keep + (k === 2 ? g : 0)); p.was = p.pos; p.pos = to; return true;
  }
  /** where they are to be seen: k of the way from the last tick to this one */
  place(k) { for (const p of this.list) p.at = p.pos.map((x, i) => p.was[i] + (x - p.was[i]) * k); }
  clear() { for (const p of this.list) p.dead = true; this.list = []; this.newest = null; }
}
