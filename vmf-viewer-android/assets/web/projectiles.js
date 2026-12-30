// TF2's things that fly: rockets, grenades, stickybombs and syringes: where they start, how they move, when they go off. After the public Source SDK 2013
// (tf_weaponbase_gun, tf_weaponbase_rocket, tf_weapon_grenade_pipebomb, tf_weaponbase_grenadeproj, tf_weapon_pipebomblauncher, tf_projectile_nail).
// Grenades and stickies are bodies of the physics engine there, which is not public: here a box of their size that bounces and slides by the numbers
// of the game's materials (surfaceproperties*.txt), without spinning into things. Runs on the game's ticks. Pure JavaScript.
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const TICK = 0.015;
const GRAVITY = 800, NONE = [0, 0, 0], BOX = [2, 2, 2];
export const RADIUS = 146, STICKIES = 8, LIVE = 0.8, FUSE = 2, FLIES = 6; // a syringe is seen for six seconds, in flight or stuck in a wall
// how much is left of a speed against, and along, a surface: the grenade's metal (0.25, 0.8) times what it meets, mostly concrete (0.2, 0.8)
const BOUNCE = 0.05, SLIDE = 0.64;
/** where it leaves the hand, and which way (GetProjectileFireSetup). eye; f, r, u: the view; offset: ahead, right, up; trace(a, b, half) */
export function setup(eye, f, r, u, offset, trace) {
  const src = add(add(add(eye, f, offset[0]), r, offset[1]), u, offset[2]), far = add(eye, f, 2000), t = trace(eye, far, NONE);
  return { src, dir: t.fraction > 0.1 ? unit(add(add(eye, f, 2000 * t.fraction), src, -1)) : f };
}
export class Projectiles {
  /** env: { trace(a, b, half) -> { fraction, normal, startSolid, sky, body, ... }, explode({ at, n, hit, kind, damage, radius, trace }), sound(name, at), stick(p, trace), gone(p) } */
  constructor(env, random = Math.random) { this.env = env; this.rnd = random; this.list = []; this.id = 0; this.time = 0; }
  _new(kind, pos, vel, more) { const p = { id: ++this.id, kind, pos, prev: pos.slice(), vel, dir: unit(vel), born: this.time, ...more }; this.list.push(p); return p; }
  /** v: { eye, f, r, u, ducked }; speed: of a sticky, by how long it was held */
  fire(kind, v, damage, speed) {
    const { trace } = this.env;
    if (kind === 'rocket') {
      const { src, dir } = setup(v.eye, v.f, v.r, v.u, [23.5, 12, v.ducked ? 8 : -3], trace), t = trace(v.eye, src, NONE);
      return this._new(kind, add(v.eye, add(src, v.eye, -1), t.fraction), dir.map((x) => x * 1100), { damage });
    }
    if (kind === 'syringe') {
      const { src, dir } = setup(v.eye, v.f, v.r, v.u, [16, 6, -8], trace), D = Math.PI / 180, off = () => (this.rnd() * 2 - 1) * 1.5 * D, p = -Math.asin(dir[2]) + off(), y = Math.atan2(dir[1], dir[0]) + off();
      return this._new(kind, src, [Math.cos(p) * Math.cos(y) * 1000, Math.cos(p) * Math.sin(y) * 1000, -Math.sin(p) * 1000], { damage });
    }
    const src = add(add(add(v.eye, v.f, 16), v.r, 8), v.u, -6), t = trace(v.eye, src, [8, 8, 8]); if (t.startSolid) return null; // no room for it
    const few = () => this.rnd() * 20 - 10, vel = add(add(add(v.f.map((x) => x * (speed || 1200)), v.u, 200), v.r, few()), v.u, few());
    const p = this._new(kind, add(v.eye, add(src, v.eye, -1), t.fraction), vel, { damage: kind === 'grenade' ? damage * 0.6 : damage, face: [v.f, v.r, v.u], spin: [600, Math.floor(this.rnd() * 2401) - 1200], turned: [0, 0] }); // on its fuse a grenade does six tenths
    if (kind === 'sticky') { const mine = this.list.filter((x) => x.kind === 'sticky' && x !== p && !x.due); if (mine.length >= STICKIES) mine[0].due = true; } // one too many: the oldest goes off
    return p;
  }
  get stickies() { return this.list.filter((p) => p.kind === 'sticky').length; }
  /** the right button: every sticky old enough goes off -> 'done', 'early' (some are too new) or null (there are none) */
  detonate() {
    const l = this.list.filter((p) => p.kind === 'sticky'); if (!l.length) return null; let early = false;
    for (const p of l) if (this.time - p.born < LIVE) early = true; else p.due = true;
    return early ? 'early' : 'done';
  }
  clear(kind = null) { for (const p of this.list) if (!kind || p.kind === kind) { p.dead = true; this.env.gone(p); } this.list = this.list.filter((p) => !p.dead); }
  tick(time) {
    this.time = time;
    for (const p of this.list) {
      p.prev = p.pos;
      if (p.kind === 'rocket') this._rocket(p); else if (p.kind === 'syringe') this._syringe(p); else this._bomb(p);
      if (Math.abs(p.pos[0]) > 40000 || Math.abs(p.pos[1]) > 40000 || Math.abs(p.pos[2]) > 40000) this._end(p);
    }
    this.list = this.list.filter((p) => !p.dead);
  }
  _end(p) { if (!p.dead) { p.dead = true; this.env.gone(p); } }
  _rocket(p) {
    const to = add(p.pos, p.vel, TICK), t = this.env.trace(p.pos, to, NONE);
    if (t.fraction >= 1 && !t.startSolid) { p.pos = to; return; }
    this._end(p); if (t.sky) return; // into the sky: gone without a sound
    const at = add(p.pos, p.vel, TICK * t.fraction); this.env.explode({ at: add(at, t.normal), hit: at, n: t.normal, kind: p.kind, damage: p.damage, radius: RADIUS, trace: t });
  }
  _syringe(p) {
    if (this.time - p.born > FLIES) { this._end(p); return; } if (p.stuck) return;
    const v = [p.vel[0], p.vel[1], p.vel[2] - 0.3 * GRAVITY * TICK], to = add(p.pos, add(p.vel, v), TICK / 2), t = this.env.trace(p.pos, to, NONE); p.vel = v; p.dir = unit(v);
    if (t.fraction >= 1) { p.pos = to; return; }
    p.pos = add(p.pos, add(to, p.pos, -1), t.fraction); if (t.sky) { this._end(p); return; }
    this.env.stick(p, t); if (t.body !== undefined) this._end(p); else p.stuck = true; // stays in the world's walls, not in doors
  }
  _bomb(p) {
    if (p.due || (p.kind === 'grenade' && this.time - p.born > FUSE)) { this._blow(p); return; }
    if (p.stuck) return;
    p.vel = [p.vel[0], p.vel[1], p.vel[2] - GRAVITY * TICK]; if (p.spin) { p.turned = [p.turned[0] + p.spin[0] * TICK, p.turned[1] + p.spin[1] * TICK]; }
    let left = TICK;
    for (let i = 0; i < 4 && left > 1e-6; i++) {
      const to = add(p.pos, p.vel, left), t = this.env.trace(p.pos, to, BOX);
      if (t.startSolid && t.allSolid) { p.vel = NONE.slice(); break; }
      p.pos = add(p.pos, p.vel, left * t.fraction); if (t.fraction >= 1) break; left *= 1 - t.fraction;
      const n = t.normal, into = -dot(p.vel, n);
      if (p.kind === 'sticky') { if (t.sky) { p.vel = add(p.vel, n, into); continue; } p.stuck = true; p.n = n; p.vel = NONE.slice(); break; } // to whatever it touches first
      if (into > 60) this.env.sound('weapon_grenade_pipebomb.bounce', p.pos);
      const along = add(p.vel, n, into), rest = into < 60; // it hardly bounces: it slides and rolls out
      p.vel = add(along.map((x) => x * (rest ? 1 - (1 - SLIDE) * Math.min(1, left / 0.1) : 1 - (1 - SLIDE) * Math.min(1, into / 400))), n, rest ? 0 : into * BOUNCE); p.touched = true; if (p.spin) p.spin = p.spin.map((x) => x * (rest ? 0.97 : 0.6));
      if (n[2] > 0.7 && len(p.vel) < 20) { p.vel = NONE.slice(); p.spin = null; break; }
    }
  }
  // CTFWeaponBaseGrenadeProj::Detonate: the ground just below it takes the mark
  _blow(p) {
    this._end(p); const from = add(p.pos, [0, 0, 8]), t = this.env.trace(from, add(from, [0, 0, -32]), NONE), hit = t.fraction < 1 ? add(from, [0, 0, -32], t.fraction) : null, n = p.n || (hit ? t.normal : NONE);
    // a sticky set off in the air reaches less far, until it is two seconds older
    const young = p.kind === 'sticky' && !p.stuck ? 0.85 + 0.15 * Math.min(1, Math.max(0, (this.time - p.born - LIVE) / 2)) : 1;
    this.env.explode({ at: hit ? add(hit, t.normal) : p.pos, hit, n, kind: p.kind, damage: p.damage, radius: RADIUS * young, trace: t });
  }
}
