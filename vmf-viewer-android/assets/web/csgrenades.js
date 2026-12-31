// Counter-Strike: Source's grenades: what they are in hand, how they fly and bounce, the explosion and the smoke. How they are thrown, when they go off and
// how hard they hit was measured on the game's own server (tools/css/grenades.nut, hehurt.nut, grenadehands.nut); the explosion's and the smoke's looks are the public
// Source SDK 2013's (fx_explosion.cpp C_BaseExplosionEffect, c_te_explosion.cpp, c_particle_smokegrenade.cpp, smoke_fog_overlay.cpp). Pure JavaScript.
import { Burst } from './impacts.js';
const D = Math.PI / 180, TICK = 0.015, NONE = [0, 0, 0], HALF = [2, 2, 2];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const none = { crouch: 0, stand: 0, jump: 0, land: 0, ladder: 0, fire: 0, move: 0, spread: 0 }, PINS = ['pullpin', 'pullpin2', 'pullpin3', 'pullpin4'];
const nade = (o) => ({ nade: true, slot: 4, speed: 250, acc: [none], rest: [1, 1], seq: { idle: ['idle'], pull: PINS, throw: ['throw'], draw: ['deploy'] }, ...o });
/** slot 4, in the order the key goes through them; key: in the buy menu; weight: the heavier is drawn by itself */
export const NADES = {
  hegrenade: nade({ name: 'HE Grenade', shown: ['고폭 수류탄', 'HE Grenade'], pic: 'hegrenade', key: 4, most: 1, weight: 2, cross: 8, model: 'v_eq_fraggrenade', thrown: 'w_eq_fraggrenade_thrown', bounce: 'hegrenade.bounce' }),
  flashbang: nade({ name: 'Flashbang', shown: ['섬광탄', 'Flashbang'], pic: 'flashbang', key: 3, most: 2, weight: 1, cross: 7, model: 'v_eq_flashbang', thrown: 'w_eq_flashbang_thrown', bounce: 'flashbang.bounce' }),
  smokegrenade: nade({ name: 'Smoke Grenade', shown: ['연막탄', 'Smoke Grenade'], pic: 'smokegrenade', key: 5, most: 1, weight: 2, speed: 245, cross: 4, model: 'v_eq_smokegrenade', thrown: 'w_eq_smokegrenade_thrown', bounce: 'smokegrenade.bounce' }),
};
const W = 'sound/weapons/', s = (w, more) => ({ vol: 1, waves: w.map((x) => W + x + '.wav'), ...more });
export const NADE_SOUNDS = {
  'default.pullpin_grenade': s(['pinpull']), 'hegrenade.bounce': s(['hegrenade/he_bounce-1']), 'flashbang.bounce': s(['flashbang/grenade_hit1']), 'smokegrenade.bounce': s(['smokegrenade/grenade_hit1']),
  'basegrenade.explode': s([3, 4, 5].map((i) => 'hegrenade/explode' + i), { pitch: [80, 120] }), 'flashbang.explode': s([1, 2].map((i) => 'flashbang/flashbang_explode' + i), { pitch: [70, 130] }),
  'basesmokeeffect.sound': s(['smokegrenade/sg_explode']), 'cs.explosiondebris': s(['debris1', 'debris2'], { pitch: [80, 110] }), // BaseExplosionEffect.Sound
};
const FIRE = 'effects/fire_cloud2.vmt', EMBERS = ['effects/fire_embers1.vmt', 'effects/fire_embers2.vmt'], GLARE = 'sprites/light_glow02_add_noz.vmt', DUST = 'particle/particle_smokegrenade.vmt', FLECKS = ['effects/fleck_cement1.vmt', 'effects/fleck_cement2.vmt'];
export const SMOKE = 'particle/particle_smokegrenade1.vmt', SPLASH = ['effects/splash1.vmt', 'effects/splash2.vmt', 'effects/splash3.vmt', 'effects/splashwake1.vmt'], NADE_PICS = [FIRE, ...EMBERS, GLARE, SMOKE, ...SPLASH];

export const DAMAGE = 99, RADIUS = 350, FUSE = 106, REST = 100, AGAIN = 0.2; // ticks: the fuse is 1.5 s, looked at every 0.2 s
/** what an explosion does so far away (measured at six distances, to the eyes) */
export const falls = (d) => (d > RADIUS ? 0 : DAMAGE * Math.exp(-d * d / (2 * (RADIUS / 3) ** 2)));
/** where one leaves the hand and how fast: view in degrees, down positive. Higher and harder the further one looks up */
export function throwFrom(pitch, yaw) {
  const p = -10 + pitch * (pitch < 0 ? 80 : 100) / 90, speed = Math.min(750, (90 - p) * 6), f = [Math.cos(p * D) * Math.cos(yaw * D), Math.cos(p * D) * Math.sin(yaw * D), -Math.sin(p * D)];
  return { f, speed };
}
export class Grenades {
  /** env: { trace(a, b, half), sound(name, at), breaks(trace) -> true when what it met is broken by it, off(grenade), gone(grenade) } */
  constructor(env, random = Math.random) { Object.assign(this, { env, rnd: random, list: [], n: 0 }); }
  throw(kind, { eye, pitch, yaw, vel }) {
    const { f, speed } = throwFrom(pitch, yaw), to = add(eye, f, 16), t = this.env.trace(eye, to, HALF), pos = t.fraction < 1 ? add(eye, f, 16 * t.fraction) : to;
    const g = { id: ++this.n, kind, pos, was: pos.slice(), vel: add(vel, f, speed), ang: [0, 0, 0], angWas: [0, 0, 0], turn: [(this.rnd() * 2 - 1) * 1200, 0, 600], age: 0, look: REST }; this.list.push(g); return g;
  }
  clear() { for (const g of this.list) this.env.gone(g); this.list = []; }
  tick() {
    for (const g of this.list.slice()) {
      g.age++; g.was = g.pos.slice(); g.angWas = g.ang.slice();
      if (g.out) { if (--g.out === 0) this._end(g); continue; }
      if (!g.lies) this._fly(g); else if (!(g.age % 14) && this.env.trace(g.pos, add(g.pos, [0, 0, -2]), HALF).fraction >= 1) g.lies = false; // what it lay on is gone
      if (g.kind !== 'smokegrenade') { if (g.age >= FUSE) { this._end(g); this.env.off(g); } } // the smoke waits until it lies still
      else if (g.age >= g.look) { if (g.lies) { g.out = Math.round(5 / TICK) + 255; this.env.off(g); } else g.look += AGAIN / TICK; }
    }
  }
  _end(g) { this.list = this.list.filter((x) => x !== g); this.env.gone(g); }
  // MOVETYPE_FLYGRAVITY, a point four units across; 0.4 of the gravity
  _fly(g) {
    const v = g.vel, z = v[2]; v[2] -= 800 * 0.4 * TICK; const step = [v[0] * TICK, v[1] * TICK, (z + v[2]) / 2 * TICK]; g.ang = g.ang.map((x, k) => x + g.turn[k] * TICK);
    const t = this.env.trace(g.pos, add(g.pos, step), HALF); if (t.allSolid) { g.vel = NONE.slice(); return; }
    g.pos = add(g.pos, step, t.fraction); if (t.fraction >= 1) return;
    if (this.env.breaks(t)) { g.vel = v.map((x) => x * 0.4); return; } // a window breaks and lets it through, slower
    const n = t.normal, u = add(v, n, -2 * dot(v, n)).map((x) => x * 0.45), slow = dot(u, u) < 900; this.env.sound(NADES[g.kind].bounce, g.pos); g.vel = u;
    if (slow) { g.vel = NONE.slice(); g.turn = NONE.slice(); if (n[2] > 0.7) { g.lies = true; g.ang = g.angWas = [-Math.asin(n[2]) / D, Math.atan2(n[1], n[0]) / D, this.rnd() * 360]; } return; }
    if (n[2] > 0.7) { const more = u.map((x) => x * (1 - t.fraction) * TICK), b = this.env.trace(g.pos, add(g.pos, more), HALF); g.pos = add(g.pos, more, b.fraction); }
  }
  /** a of the way from the tick before to this one: where it is and its axes */
  place(g, a) {
    const at = g.was.map((x, k) => x + (g.pos[k] - x) * a), [p, y, r] = g.angWas.map((x, k) => (x + (g.ang[k] - x) * a) * D), [sp, cp, sy, cy, sr, cr] = [Math.sin(p), Math.cos(p), Math.sin(y), Math.cos(y), Math.sin(r), Math.cos(r)];
    return { at, A: [[cp * cy, cp * sy, -sp], [sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, sr * cp], [cr * sp * cy + sr * sy, cr * sp * sy - sr * cy, cr * cp]] };
  }
}

// ---------------------------------------------------------------- the explosion (C_BaseExplosionEffect::Create)
const luma = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, bias = (x, a) => x ** (Math.log(a) / Math.log(0.5));
class Fire extends Burst { // CExplosionParticle: slows as dust does, thins out and darkens by a curve of its own; the smoke of it starts late
  _look(p) { const t = Math.min(1, p.age / p.life), k = bias(1 - t, 0.25); p.rot = (p.roll || 0) * 180 / Math.PI; p.radius = p.from + (p.to - p.from) * t; p.alpha = k; p.tone = p.tone || p.color; p.color = p.tone.map((c) => c * k); }
}
class Glare { // CExplosionOverlay: a wide glare for a tenth of a second
  constructor(at, eye) { this.def = { material: GLARE, renderers: [{ fn: 'render_animated_sprites' }] }; this.cp = { pos: at.slice() }; this.eye = eye; this.age = 0; this.p = { pos: at.slice(), vel: NONE, rot: 0, seq: 0, age: 0, life: 1 }; this.list = [this.p]; this.step(0); }
  get done() { return this.age >= 0.1; } *all() { yield this; } stop() {} move() {}
  step(dt) { this.age += dt; const k = Math.max(0, 1 - this.age / 0.1); Object.assign(this.p, { alpha: 1, color: [k, 0.9 * k, 0.7 * k], radius: Math.hypot(...this.eye().map((x, i) => x - this.cp.pos[i])) * 0.7 * (0.04 + 16 * this.age) }); }
}
/** at: where; light: of that place, 0-1 a colour; env: impacts.js's, with has(material) and eye() -> what is drawn */
export function explosion(at, light, env, rnd = Math.random) {
  const F = (a, b) => a + rnd() * (b - a), I = (a, b) => Math.floor(F(a, b + 1)), any = (k) => [F(-k, k), F(-k, k), F(-k, k)], out = [], roll = () => I(0, 360), lot = (T, m, how, l) => { if (l.length && env.has(m)) out.push(new T(m, how, l, env, rnd)); };
  // which way is free: away from what is near (GetForceDirection)
  let way = [0, 0, 0]; for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const k = 1 - env.ray(at, add(at, d, DAMAGE)).fraction; way = add(way, d, -k); } way = Math.hypot(...way) < 1e-6 ? [0, 0, 1] : unit(way);
  const force = 2, spread = 1 - 0.15 * force, dev = (v, k = spread) => k * Math.abs(dot(v, way)), dir = (k, lo, hi) => unit(add(any(k), way, F(lo, hi))), lum = luma(light), dim = () => { const n = F(lum * 0.5, lum); return light.map((c) => Math.min(1, c * n)); };
  const smoke = [], fire = [], embers = [[], []], sparks = [], flecks = [[], []];
  for (let i = 0; i < 4; i++) { const v = dir(spread, 1, 6); smoke.push({ pos: at.slice(), vel: v.map((x) => x * F(1, 750) * force * dev(v)), from: 72, to: 144, a: 1, roll: roll(), turn: F(-2, 2), life: F(2, 3), color: dim() }); }
  for (let i = 0; i < 8; i++) { const v = dir(spread, 1, 6), z = I(32, 64), f = F(1, 2000) * force * dev(v); smoke.push({ pos: add(at, any(16)), vel: v.map((x) => x * f), from: z, to: z * 2, a: F(128, 255) / 255, roll: roll(), turn: F(-8, 8), life: F(0.5, 1), color: dim() }); }
  for (let i = 1; i <= 32; i++) { const a = i * Math.PI / 16, v = [Math.cos(a), Math.sin(a), 0], z = I(16, 32), f = F(500, 2000) * force * spread; smoke.push({ pos: add(add(at, any(4)), v, F(8, 16)), vel: v.map((x) => x * f), from: z, to: z * 4, a: F(16, 32) / 255, roll: roll(), turn: F(-8, 8), life: F(0.5, 1.5), color: dim() }); }
  for (let i = 0; i < 16; i++) { const v = dir(spread * 2, 1, 1), k = dev(v), f = F(1, 400) * 8 * k * k, z = Math.max(4, Math.min(32, I(8, 16) * k)), c = I(192, 255) / 255; embers[I(0, 1)].push({ pos: add(at, any(32)), vel: v.map((x) => x * f), from: z, to: z, roll: roll(), turn: F(-8, 8), life: F(2, 3), color: [c, c, c] }); }
  for (let i = 0; i < 32; i++) { const v = dir(spread * 0.75, 1, 1), k = dev(v), f = F(400, 800) * 8 * k * k, z = Math.max(32, Math.min(85, I(32, 85) * k)), c = I(128, 255) / 255; fire.push({ pos: add(at, any(48)), vel: v.map((x) => x * f), from: z, to: z * 1.5, roll: roll(), turn: F(-16, 16), life: F(0.2, 0.4), color: [c, c, c] }); }
  for (let i = I(8, 16); i > 0; i--) { const v = dir(1, 1, 1), f = F(1500, 2500); sparks.push({ pos: at.slice(), vel: v.map((x) => x * f), width: F(2, 16), length: F(0.05, 0.1), life: F(0.1, 0.15), color: [1, 1, 1] }); }
  for (let i = I(16, 32); i > 0; i--) { const v = dir(1, 1, 1), z = I(1, 3), k = dev(v, 0.8), f = F(64, 256) * (4 - z) * 8 * k * k, c = Math.min(1, 0.25 * F(0.5, 1.5)); flecks[I(0, 1)].push({ pos: add(add(at, way, 16), any(8)), vel: v.map((x) => x * f), from: z, to: z, a0: 1, a1: 0, roll: roll(), turn: F(0, 360), life: 3, color: [c, c, c] }); }
  lot(Fire, DUST, { fn: 'sprite', near: true, dust: true }, smoke); embers.forEach((l, i) => lot(Fire, EMBERS[i], { fn: 'sprite', dust: true }, l)); lot(Fire, FIRE, { fn: 'sprite', dust: true }, fire);
  lot(Burst, FIRE, { fn: 'streak', gravity: 200, damp: 8 }, sparks); flecks.forEach((l, i) => lot(Burst, FLECKS[i], { fn: 'sprite', gravity: 800, bounce: 0.5 }, l)); if (env.has(GLARE)) out.push(new Glare(at, env.eye));
  return out;
}

// in water (C_WaterExplosionEffect): a ring, a column and drops where the surface is, bubbles when it is deep
class Ring extends Burst { _look(p) { const t = Math.min(1, p.age / p.life); p.rot = (p.roll || 0) * 180 / Math.PI; p.radius = p.from + (p.to - p.from) * bias(t, 0.85); p.alpha = p.a0 * (1 - bias(t, 0.25)); } }
class Column extends Burst { // FX_AddLine: from the surface up, its top rising
  _look(p) { const t = Math.min(1, p.age / p.life); p.rot = 0; p.trail = 1; p.vel = [0, 0, p.high + p.up * p.age]; p.radius = 2 * (p.from + (p.to - p.from) * t); p.alpha = p.a0 * (1 - t); }
  step(dt) { this.list = this.list.filter((p) => (p.age += dt) < p.life); for (const p of this.list) this._look(p); }
}
class Spray extends Burst { // CSplashParticle: slows, falls, and is gone once under the surface
  _look(p) { const t = Math.min(1, p.age / p.life); p.rot = (p.roll || 0) * 180 / Math.PI; p.radius = p.from + (p.to - p.from) * t; p.alpha = p.a0 * Math.max(0, Math.min(1, 1 - (this.how.floor - p.pos[2]) / (p.radius / 2))); }
  step(dt) {
    const k = Math.exp(Math.log(0.0001) * dt / 3); this.list = this.list.filter((p) => (p.age += dt) < p.life);
    for (const p of this.list) { p.vel = p.vel.map((x) => x * k); p.vel[2] -= 800 * dt; p.pos = add(p.pos, p.vel, dt); p.roll += p.turn * dt; p.turn -= p.turn * dt * 4; if (Math.abs(p.turn) < 0.5) p.turn = p.turn > 0 ? 0.5 : -0.5; this._look(p); }
    this.list = this.list.filter((p) => p.pos[2] + p.radius >= this.how.floor);
  }
}
/** top: the surface above (or below) at; depth: how far under it, 512 at the most */
export function waterBlast(at, top, depth, light, env, rnd = Math.random) {
  const F = (a, b) => a + rnd() * (b - a), I = (a, b) => Math.floor(F(a, b + 1)), any = (k) => [F(-k, k), F(-k, k), F(-k, k)], out = [], lot = (T, m, how, l) => { if (l.length && env.has(m)) out.push(new T(m, how, l, env, rnd)); };
  const most = Math.max(...light), color = light.map((c) => (most ? c / most : 0) * 0.25 + 0.75), lum = Math.max(0.25, Math.min(1, luma(light) * 4)), shade = (a, b) => { const k = F(a, b); return color.map((c) => Math.min(1, c * k)); }, life = F(0.8, 1) / 2, R = 50;
  lot(Ring, SPLASH[3], { fn: 'quad' }, [{ pos: add(top, [0, 0, 2]), n: [0, 0, 1], from: 32, to: 128, a0: lum, roll: F(0, Math.PI * 2), life: 2, color }]);
  lot(Column, SPLASH[2], { fn: 'streak' }, [{ pos: top.slice(), high: F(R, R * 1.5), up: F(650, 750), from: R / 2, to: R * 2, a0: lum, life, color: [1, 1, 1] }, { pos: top.slice(), high: F(32, 64), up: F(64, 128), from: R, to: R * 2, a0: lum, life, color: [1, 1, 1] }]);
  if (depth > 128) { const b = [[], []]; for (let i = 0; i < 16; i++) { const v = unit(add(any(0.7), [0, 0, 1], F(1, 6))), z = I(32, 64); b[I(0, 1)].push({ pos: add(at, any(32)), vel: v.map((x) => x * 3000 * 0.7 * Math.abs(v[2])), from: z, to: z * 2, roll: I(0, 360), turn: F(-8, 8), life: F(2, 3), color }); } b.forEach((l, i) => lot(Burst, SPLASH[i], { fn: 'sprite', near: true, dust: true }, l)); }
  const drops = []; for (let i = 0; i < 36; i++) { const few = i >= 32, v = add([0, 0, 1], any(few ? 0.2 : 1)), f = few ? F(300, 600) : F(200, 400); drops.push({ pos: add(top, [F(-32, 32), F(-32, 32), 0]), vel: [v[0] * f, v[1] * f, v[2] * f + F(64, 256)], width: Math.min(4, F(few ? 2 : 1, 3) * 2), length: F(0.025, 0.1), life: F(0.5, 1), color: shade(1.5, 2) }); }
  lot(Burst, SPLASH[1], { fn: 'streak', gravity: 800, damp: 2 }, drops);
  const spray = []; for (let i = 0; i < 16; i++) { const v = unit(add(any(0.2), [0, 0, F(4, 6)])), k = Math.min(1, Math.max(0, (7 - i) / 7)), z = 48 * (1 - k / 2); spray.push({ pos: top.slice(), vel: v.map((x) => x * 100 * (8 - i)), from: z, to: z * 2, a0: (1 - k * (1 - 32 / 255)) * lum, roll: I(0, 360), turn: F(-4, 4), life: 2, color: shade(0.75, 1.25) }); }
  lot(Spray, SPLASH[1], { fn: 'sprite', floor: top[2] }, spray); return out;
}

// ---------------------------------------------------------------- the flashbang
/** how it blinds one looking along f from eye (RadiusFlash, CCSPlayer::Blind and Deafen, read off the server): { time: seconds, most: how white, deaf: the row of dsp_presets.txt 134-136 or null } */
export function flashed(at, eye, f, seen) {
  const d = at.map((x, k) => x - eye[k]), l = Math.hypot(...d) || 1, k = 4 * (1 - l / 1500), facing = dot(d, f) / l, out = { time: 0, most: 0, deaf: l < 600 ? 0 : l < 800 ? 1 : l < 1000 ? 2 : null };
  if (k <= 0 || !seen) return { ...out, deaf: seen ? out.deaf : null }; return { ...out, time: k * (facing >= 0.5 ? 2.5 : facing >= -0.5 ? 1.75 : 1) / 1.4, most: facing >= -0.5 ? 1 : 200 / 255 };
}
// how it goes away is the client's own, and not public: measured on a recording of the game (the user's, 2026-12-31: 5.25 s long), frame by frame. White laid over the
// picture, and with it the picture of the moment it went off, both added on. Shares of the whole time: [when, white, the old picture]
const GOES = [[0, 1, 0.3], [0.571, 1, 0.28], [0.61, 0.787, 0.265], [0.648, 0.583, 0.25], [0.686, 0.452, 0.236], [0.724, 0.361, 0.218], [0.762, 0.271, 0.199], [0.8, 0.197, 0.174], [0.838, 0.15, 0.125], [0.876, 0.106, 0.101], [0.914, 0.051, 0.08], [0.952, 0, 0.07], [0.99, 0, 0.055], [1, 0, 0]];
export function goes(t) { if (t >= 1) return [0, 0]; const i = GOES.findIndex((x) => x[0] > t), a = GOES[i - 1], b = GOES[i], k = (t - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
/** the ears: everything else down to a ninth within 0.08 s, a tone of 3000 Hz for so long, then both back within 0.85 s (dsp_presets.txt; heard on the same recording) */
export const DEAF = { tone: 3000, quiet: 0.11, down: 0.08, long: [1.6, 0.2, 0.1], back: 0.85 };

// ---------------------------------------------------------------- the smoke (C_ParticleSmokeGrenade)
const SIDE = 4, REACH = (80 - 20) * SIDE / 2, FADE = [15, 20];
export class Smoke {
  /** light(at) -> the colour of the light there, 0-1 */
  constructor(at, light, random = Math.random) {
    this.def = { material: SMOKE, renderers: [{ fn: 'render_animated_sprites' }] }; this.cp = { pos: at.slice() }; this.rnd = random; this.age = 0; this.list = []; this.wide = 0; this.fade = 0; this.cells = [];
    const g = (i) => i / (SIDE - 1) * REACH * 2 - REACH;
    for (let z = 0; z < SIDE; z++) for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) { const o = [g(x), g(y), g(z)]; this.cells.push({ x, y, z, o, light: light(add(at, o)), other: null, p: { o, tone: 0.5 + random() * 0.1, rot: 0, roll: (random() * 2 - 1) * 6, turn: (random() * 2 - 1) * 0.1, light: null, seq: 0, age: 0, life: 1, vel: NONE, pos: at.slice(), radius: 80, alpha: 0, color: [1, 1, 1] } }); }
    this.step(0);
  }
  get done() { return this.age >= FADE[1]; }
  *all() { yield this; } stop() {} move() {}
  step(dt) {
    this.age += dt; const T = this.age; this.wide = REACH * 2 * Math.sin(Math.min(1, T) * Math.PI / 2);
    this.fade = (T < FADE[0] ? 1 : T < FADE[1] ? Math.cos((T - FADE[0]) / (FADE[1] - FADE[0]) * Math.PI) * 0.5 + 0.5 : 0) * this.wide / (REACH * 2);
    for (const c of this.cells) { // two next to each other change places, slowly
      const e = c.other; if (!e) { c.p.o = c.o; c.p.light = c.light; this._pair(c); continue; } if (this.cells.indexOf(c) > this.cells.indexOf(e)) continue;
      c.clock += dt; if (c.clock >= c.long) { const p = c.p; c.p = e.p; e.p = p; c.other = e.other = null; c.p.o = c.o; e.p.o = e.o; c.p.light = c.light; e.p.light = e.light; continue; }
      const k = 0.5 - Math.cos(c.clock * Math.PI / c.long) / 2, mix = (a, b, q) => a.map((x, i) => x + (b[i] - x) * q); c.p.o = mix(c.o, e.o, k); e.p.o = mix(e.o, c.o, k); c.p.light = mix(c.light, e.light, k); e.p.light = mix(e.light, c.light, k);
    }
    this.list = []; const w = this.wide;
    for (const { p } of this.cells) {
      p.roll += p.turn * dt; p.rot = p.roll * 180 / Math.PI; const l = Math.hypot(...p.o); if (l > w || !w) continue; // the ball grows
      p.pos = add(this.cp.pos, p.o, l > w / 2 ? w / 2 / l : 1); const a = 1 - l / w; p.alpha = (a > 0.3 ? 1 : a / 0.3) * this.fade; p.color = (p.light || [1, 1, 1]).map((c) => (c * p.tone + 0.5) / 2); this.list.push(p);
    }
  }
  _pair(c) {
    const r = [0, 1, 2].map(() => Math.floor(this.rnd() * 3)), O = [-1, 0, 1];
    for (let i = 0; i < 27; i++) {
      const x = c.x + O[(Math.floor(i / 9) + r[0]) % 3], y = c.y + O[(Math.floor(i / 3) + r[1]) % 3], z = c.z + O[(i + r[2]) % 3]; if ([x, y, z].some((n) => n < 0 || n >= SIDE)) continue;
      const e = this.cells[z * SIDE * SIDE + y * SIDE + x]; if (!e || e === c || e.other) continue; c.other = e; e.other = c; c.clock = e.clock = 0; c.long = e.long = 10 + this.rnd() * 10; return;
    }
  }
  /** how much of the grey over one's eyes, from there */
  over(eye) { const d = Math.hypot(...eye.map((x, k) => x - this.cp.pos[k])), w = this.wide; return d >= w ? 0 : d < w * 0.3 ? this.fade : (1 - (d - w * 0.3) / (w * 0.7)) * this.fade; }
}
