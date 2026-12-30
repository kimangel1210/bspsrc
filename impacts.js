// What flies off a wall that is hit: dust, flecks and sparks, after the public Source SDK 2013 (fx_impact.cpp PerformCustomEffects with cl_new_impact_effects 0,
// c_impact_effects.cpp FX_DebrisFlecks and FX_DustImpact, fx_sparks.cpp FX_MetalSpark and FX_ElectricSpark, particles_simple.cpp, fx_fleck.cpp, particle_collision.cpp).
// Bursts are drawn as particle systems are (fxdraw.js). Pure JavaScript.
const M = (n) => `effects/${n}.vmt`, DUST = 'particle/particle_smokegrenade.vmt', SPARK = M('spark');
export const IMPACT_MATS = ['fleck_cement1', 'fleck_cement2', 'fleck_wood1', 'fleck_wood2', 'blood', 'yellowflare', 'spark'].map(M).concat(DUST), BLINK = 'sprites/light_glow02_noz.vmt';
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
/** one lot of a single picture. how: { fn: 'sprite' | 'streak' | 'quad', near: fades out close to the eye, dust: slows as dust, gravity, damp: loses so much of its speed, bounce: off walls, keeping so much } */
export class Burst {
  constructor(material, how, list, env, rnd) {
    Object.assign(this, { how, list, env, rnd, cp: { pos: list.length ? list[0].pos.slice() : [0, 0, 0] } }); this.def = { material, renderers: [{ fn: { sprite: 'render_animated_sprites' }[how.fn] || how.fn }] };
    for (const p of list) { p.age = 0; p.seq = 0; p.vel = p.vel || [0, 0, 0]; p.near = !!how.near; this._look(p); }
  }
  get done() { return !this.list.length; }
  *all() { yield this; }
  stop() {} move() {}
  _look(p) {
    const t = Math.min(1, p.age / p.life), h = this.how; p.rot = (p.roll || 0) * 180 / Math.PI;
    if (h.fn === 'streak') { p.trail = Math.max(0.01, p.length * (1 - t)); p.alpha = 1; p.radius = p.width; return; }
    p.radius = p.from + (p.to - p.from) * t;
    if (h.dust) { const k = 1 - t; p.alpha = k < 0.75 ? k * k : k; } else p.alpha = p.a0 + (p.a1 - p.a0) * t; // CDustParticle::UpdateAlpha takes no notice of what it is given
  }
  step(dt) {
    dt = Math.min(dt, 0.1); const h = this.how; this.list = this.list.filter((p) => (p.age += dt) < p.life);
    for (const p of this.list) {
      if (h.dust) { // CDustParticle: down to a ten-thousandth in half a second, but never under 32; the turning dies away too
        const v = p.vel, k = Math.exp(Math.log(0.0001) * dt / 0.5), w = v.map((x) => x * k); p.vel = Math.hypot(...w) < 32 ? unit(v).map((x) => x * 32) : w;
        p.roll += p.turn * dt; p.turn += p.turn * dt * -8; if (Math.abs(p.turn) < 0.5) p.turn = p.turn > 0 ? 0.5 : -0.5;
      } else if (p.turn) p.roll += p.turn * dt;
      if (p.vel[0] || p.vel[1] || p.vel[2]) this._go(p, dt);
      if (h.damp) { const k = Math.max(0, 1 - dt * h.damp); p.vel = p.vel.map((x) => x * k); }
      this._look(p);
    }
  }
  // CParticleCollision::MoveParticle
  _go(p, dt) {
    const h = this.how, v = p.vel; if (h.gravity) v[2] -= h.gravity * dt; const to = add(p.pos, v, dt), t = h.bounce ? this.env.ray(p.pos, to) : null;
    if (!t || (t.fraction >= 1 && !t.startSolid)) { p.pos = to; return; }
    if (t.allSolid) { p.vel = [0, 0, 0]; p.turn = 0; return; }
    p.pos = add(p.pos, v, Math.max(0, t.fraction - 0.01) * dt);
    if (t.normal[2] >= 0.5 && Math.abs(v[2]) <= 48) { p.vel = [0, 0, 0]; p.turn = 0; return; } // it lies
    const d = dot(v, t.normal), k = h.bounce - 0.1 + this.rnd() * 0.2; p.vel = add(v, t.normal, -2 * d).map((x) => x * k); if (p.turn) p.turn *= -0.25;
  }
}
/** letter: of the surface (CHAR_TEX_*); at, n: where and its normal; dir: the way the shot went; color: of the surface as it is lit, 0-1 -> Bursts.
 *  Dust and flecks need the color; sparks do not */
export const takesColor = (letter) => 'CTWDN'.includes(letter), sparks = (letter) => 'MVP'.includes(letter);
export function burst(letter, at, n, dir, color, env, rnd = Math.random) {
  const F = (a, b) => a + rnd() * (b - a), I = (a, b) => a + Math.floor(rnd() * (b - a + 1)), shade = (a, b) => { const k = F(a, b); return color.map((c) => Math.min(1, c * k)); }, off = (k) => n.map((x) => x + F(-k, k)), roll = () => F(0, 360), out = [];
  const lot = (m, how, l) => { if (l.length) out.push(new Burst(m, how, l, env, rnd)); };
  if (letter === 'C' || letter === 'T' || letter === 'W') { // FX_DebrisFlecks
    const start = add(at, n), kinds = [[], []], spray = 0.4; // 0.6 less 0.2 of the scale, one
    for (let i = I(4, 16); i > 0; i--) { const size = I(1, 2), c = shade(0.75, 1.25), v = F(64, 128) * (3 - size); kinds[I(0, 1)].push({ pos: start.slice(), vel: off(spray).map((x) => x * v), from: size, to: size, a0: 1, a1: 0, roll: roll(), turn: F(0, 360), life: 3, color: c }); }
    kinds.forEach((l, i) => lot(M((letter === 'W' ? 'fleck_wood' : 'fleck_cement') + (i + 1)), { fn: 'sprite', gravity: 800, bounce: 0.3 }, l));
    const o = add(at, n, 2), dust = [], specks = [];
    for (let i = 0; i < 2; i++) { const d = off(0.8), s = I(2, 4), v = d.map((x) => x * F(2, 24) * (i + 1)); v[2] -= F(8, 32) * (i + 1); dust.push({ pos: o.slice(), vel: v, from: s, to: s * 8, a0: I(100, 200) / 255, a1: 0, roll: roll(), turn: F(-1, 1), life: 1, color: shade(0.5, 1.25) }); }
    for (let i = 0; i < 4; i++) { const k = F(8, 32), s = I(1, 4), v = off(0.8).map((x) => x * k); v[2] -= F(8, 64); specks.push({ pos: o.slice(), vel: v, from: s, to: s * 4, a0: 1, a1: 0, roll: roll(), turn: F(-2, 2), life: F(0.25, 0.5), color: shade(0.5, 1.25) }); }
    { const k = F(2, 24), s = I(4, 8), v = off(0.8).map((x) => x * k); v[2] = F(-2, 2); dust.push({ pos: o.slice(), vel: v, from: s, to: s * 4, a0: I(100, 200) / 255, a1: 0, roll: roll(), turn: F(-2, 2), life: F(1, 1.5), color: shade(0.5, 1.25) }); } // over the hole
    lot(DUST, { fn: 'sprite', near: true }, dust); lot(M('blood'), { fn: 'sprite', near: true }, specks);
  } else if (letter === 'D' || letter === 'N') { // FX_DustImpact
    const way = (s, k) => unit([0, 1, 2].map(() => F(-s, s)).map((x, j) => x + n[j] * k)), dust = [], specks = [], IDS = [3, 1, 2, 0];
    for (const id of IDS) { const v = F(250, 500) * id, s = I(3, 4) * (id + 1); dust.push({ pos: at.slice(), vel: way(0.2, F(1, 6)).map((x) => x * v), from: s, to: s * 4, roll: roll(), turn: F(-8, 8), life: F(0.5, 1), color: shade(0.75, 1.25) }); }
    for (const id of IDS) { const v = F(250, 500) * id, s = I(2, 4) * (id + 1); specks.push({ pos: at.slice(), vel: way(0.2, F(1, 6)).map((x) => x * v), from: s, to: s * 2, roll: roll(), turn: F(-2, 2), life: F(0.25, 0.75), color: shade(0.75, 1.25) }); }
    for (let i = 0; i < 4; i++) { const v = F(0, 50), s = I(1, 4); dust.push({ pos: at.slice(), vel: way(1, 1).map((x) => x * v), from: s, to: s * 4, roll: roll(), turn: F(-16, 16), life: F(0.5, 1), color: shade(0.75, 1.25) }); }
    lot(DUST, { fn: 'sprite', near: true, dust: true }, dust); lot(M('blood'), { fn: 'sprite', near: true, dust: true }, specks);
  } else if (letter === 'M' || letter === 'V') { // FX_MetalSpark, along the way the shot bounces
    const o = add(at, n), back = add(dir, n, -2 * dot(dir, n)).map((x) => x + F(-0.2, 0.2)), l = [];
    for (let i = I(4, 8) * 2; i > 0; i--) { const s = F(0, 2), v = F(128 * (2 - s), 512 * (2 - s)); l.push({ pos: o.slice(), vel: unit(back.map((x) => x + F(-0.5 * s, 0.5 * s))).map((x) => x * v), width: F(1, 4), length: F(0.025, 0.1), life: F(0.05, 0.1), color: [1, 1, 1] }); }
    lot(SPARK, { fn: 'streak', gravity: 400, damp: 8 }, l); lot(M('yellowflare'), { fn: 'quad' }, [{ pos: o, n, from: I(24, 28) / 2, to: 0, a0: 1, a1: 0, roll: roll() * Math.PI / 180, life: 0.1, color: [1, 1, 1] }]);
  } else if (letter === 'P') { // FX_ElectricSpark: a computer
    const o = add(at, n), any = () => [F(-1, 1), F(-1, 1), F(-1, 1)], big = [], small = [];
    for (let i = Math.floor(F(2, 4)); i > 0; i--) { const d = any(), v = F(64, 300); d[2] = F(0.5, 1); big.push({ pos: o.slice(), vel: d.map((x) => x * v), width: F(2, 5), length: F(0.02, 0.05), life: F(1, 2), color: [1, 1, 1] }); }
    for (let i = I(16, 32); i > 0; i--) { const v = F(128, 256); small.push({ pos: o.slice(), vel: any().map((x) => x * v), width: F(2, 4), length: F(0.02, 0.03), life: F(0.1, 0.2), color: [1, 1, 1] }); }
    lot(SPARK, { fn: 'streak', gravity: 800, bounce: 0.3 }, big); lot(SPARK, { fn: 'streak', gravity: 400 }, small);
    const g = I(32, 64) / 255; // the haze over it, a tenth as thick and gone as soon as the glow, is left out: its picture is not in the bundle
    lot(M('yellowflare'), { fn: 'sprite', near: true }, [{ pos: o.slice(), from: I(4, 8), to: 0, a0: 1, a1: 1, roll: roll(), life: 0.2, color: [1, 1, 1] }, { pos: o.slice(), from: I(32, 64), to: 0, a0: g, a1: 0, roll: roll(), turn: F(-1, 1), life: 0.2, color: [g, g, g] }]);
  }
  return out;
}
/** the small light where a rocket or a grenade goes out in a func_nogrenades (Destroy, StandardGlowBlend): as large on the screen wherever it is, gone in a second */
export function blink(at, env) { return new Burst(BLINK, { fn: 'glow' }, [{ pos: at.slice(), from: 1, to: 1, a0: 1, a1: 0, life: 1, color: [1, 1, 1] }], env, Math.random); }
