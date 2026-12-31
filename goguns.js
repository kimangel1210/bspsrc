// Counter-Strike: Global Offensive's guns in hand: when they fire, how the shots stray and kick, clips, silencers, the Glock's burst, the scopes, and
// the knife beside them (goweapons.js). The numbers are the game's files (godata.js); how recoil and spread come and go was measured on the game's own
// server, tick by tick (tools/csgo/server/README.md). Same shape as csguns.js for app.js. Pure JavaScript.
import { UI_FILES, iconOf } from './goui.js';
import { parseAnimations, modelMaterials } from './mdl.js';
import { localPose, blendPose, worldPose, skinPose, seqDuration } from './anim.js';
import { DATA, GO_SOUNDS } from './godata.js';
import { bodyOf } from './csfloor.js';
import { Carried } from './csguns.js';
import { spotOf, buildModel, readMaterial, texturePath, texturesOf } from './weapons.js';
import * as Knife from './goweapons.js';
export const TICK = 0.015, GUNS = DATA, NADES = {};
// the wedge of the round buy menu each is on. The game has one of the M4s, as one chose it before; here both are there (the M4A1-S where the SSG 08 will be)
const WEDGE = { ak47: { 2: 2 }, m4a1: { 3: 2 }, m4a1_silencer: { 3: 3 }, awp: { 2: 5, 3: 5 }, deagle: { 2: 5, 3: 5 }, glock: { 2: 1 }, usp_silencer: { 3: 1 } };
for (const [id, g] of Object.entries(GUNS)) g.key = WEDGE[id] || {};
export { buildModel, texturePath, Carried };
/** a bullet through a wall, as the server does it (CCSPlayer::HandleBulletPenetration with sv_penetration_type 1). a, b: the letters of what it goes in and out of,
 *  ka, kb: how easily each is gone through (penetrationmodifier), thick: units, force: the damage it has there, pen: the gun's. What the damage is after it, or 0 */
export function through(a, b, ka, kb, thick, force, pen) {
  const open = a === 'Y' || a === 'G'; let k = 1 / (open ? 3 : (ka + kb) / 2); if (a === b) { if (a === 'W' || a === 'U') k = 1 / 3; else if (a === 'L') k = 1 / 2; }
  const left = force - (force * (open ? 0.05 : 0.16) + Math.max(0, 3 / pen * 1.25) * k * 3 + k * thick * thick / 24); return left >= 1 ? left : 0;
}
// what flies off what is hit, by the letter of its material (the table of the game's client, client_client.so)
const FLIES = { C: 'concrete', D: 'dirt', G: 'metal', J: 'grass', K: 'snow', L: 'plastic', M: 'metal', N: 'sand', O: 'leaves', P: 'computer', Q: 'asphalt', R: 'brick', S: 'wet', T: 'tile', U: 'cardboard', V: 'metal', W: 'wood', Y: 'glass',
  1: 'clay', 2: 'plaster', 3: 'rock', 4: 'rubber', 5: 'sheetrock', 6: 'cloth', 7: 'carpet', 8: 'paper', 9: 'upholstery', 10: 'puddle', 11: 'mud', 12: 'sandbarrel' };
export const impactOf = (letter) => (FLIES[letter] ? 'impact_' + FLIES[letter] : null);
export const whoOf = Knife.whoOf, HANDS = Knife.HANDS, PARTS = ['knife', 'arms', 'guns'], EXTRA = 'grenades';
/** one starts with the side's own pistol */
export const firstPistol = (team) => (team === 3 ? 'usp_silencer' : 'glock');
export const SOUNDS = { ...Knife.SOUNDS, ...GO_SOUNDS }, FIRST = Object.keys(GUNS);
export const bundleFile = (who, part) => (part === 'guns' ? 'guns/first.bin.gz' : Knife.bundleFile(who, part)), gunFile = (id) => `guns/${id}.bin.gz`;
const V = 'models/weapons/', LENS = 'materials/overlays/scope_lens.vtf', ARC = 'materials/sprites/scope_arc.vtf', CASINGS = { rifle: 'shell_762nato', '9mm': 'shell_9mm', '50cal': 'shell_338mag' };
export const casingOf = (g) => CASINGS[(g.casing || '').replace('weapon_shell_casing_', '')] || 'shell_9mm';
export const SCOPE = [LENS, ARC], FONT = null, PICS = () => '';
export const FLYERS = { ...Object.fromEntries(Object.values(CASINGS).map((n) => ['cs_' + n.replace('shell_', ''), 'models/shells/' + n])), ...Object.fromEntries(Object.entries(GUNS).map(([id, g]) => ['cs_' + id, V + g.world])), ...Object.fromEntries(Object.entries(GUNS).filter(([, g]) => g.silencer).map(([id, g]) => ['cs_' + id + '_quiet', V + g.world])) };
export const PCF = 'particles/weapons/cs_weapon_fx.pcf', IMPACTS = 'particles/impact_fx.pcf', FX_FILES = [PCF, IMPACTS], HITS = [...new Set(Object.values(FLIES))].map((n) => 'impact_' + n), FX_USED = [...new Set([...Object.values(GUNS).flatMap((g) => [...g.flash, ...(g.tracers ? [g.tracer] : [])]), ...HITS])], SPLASH = [];

/** every file of a bundle, through read(path) -> bytes | null. more(materials of particles): what the flashes need, by pcf.js */
export async function collect(who, part, read, more = null) {
  if (part === 'knife' || part === 'arms') return Knife.collect(who, part, read);
  const files = new Map(), get = async (p) => { if (!files.has(p)) { const b = await read(p); if (b) files.set(p, b); } return files.get(p); }, must = async (p) => { if (!await get(p)) throw new Error('missing ' + p); };
  const take = async (mat) => { const v = await get(`materials/${mat}.vmt`); if (v) for (const t of texturesOf(readMaterial(v))) await get(t); };
  const model = async (m, ani) => { for (const e of ['.mdl', '.vvd', '.dx90.vtx']) await must(m + e); if (ani) await must(m + '.ani'); for (const mat of modelMaterials(files.get(m + '.mdl'))) await take(mat.toLowerCase()); };
  for (const id of part === 'guns' ? FIRST : [part]) {
    const g = GUNS[id]; await model(V + g.model, true); await model(V + g.world); await must(V + g.world + '.phy'); const a = parseAnimations(files.get(V + g.model + '.mdl'), () => true, files.get(V + g.model + '.ani'));
    for (const n of new Set([g.fire, g.quiet, ...a.seqs.filter((q) => !/^lookat/.test(q.name)).flatMap((q) => q.events.map((e) => e[1]))])) if (n && SOUNDS[n]) for (const w of SOUNDS[n].waves) await must(w);
  }
  if (part !== 'guns') return files;
  for (const n of ['default.clipempty_rifle', 'default.clipempty_pistol', 'weapon_awp.zoom']) for (const w of SOUNDS[n].waves) await must(w);
  for (const n of new Set(Object.values(CASINGS))) await model('models/shells/' + n); for (const p of [...SCOPE, ...UI_FILES, ...FIRST.map(iconOf)]) await must(p); await must(PCF); await must(IMPACTS); if (more) for (const m of await more([files.get(PCF), files.get(IMPACTS)], FX_USED)) { const v = await get('materials/' + m); if (v) for (const t of texturesOf(readMaterial(v))) await must(t); else console.warn('no material', m); }
  return files;
}
export function addGun(set, id, files) {
  if (files !== set.files) for (const [p, b] of files) if (!set.files.has(p)) set.files.set(p, b);
  const g = GUNS[id], p = V + g.model, mdl = set.files.get(p + '.mdl'), m = buildModel(p, set.files, texturePath(set), true); m.anim = parseAnimations(mdl, () => true, set.files.get(p + '.ani'));
  m.spots = [{ muzzle: spotOf(mdl, '1'), brass: spotOf(mdl, '2') }]; m.far = spotOf(mdl, 'muzzle_flash2'); m.boneAt = new Map(m.anim.bones.map((b, i) => [b.name, i])); set.models[id] = m; set.bodies[id] = bodyOf(set.files.get(V + g.world + '.phy'));
}
export function build(who, part, files, set) {
  if (part !== 'guns') { set = Knife.build(who, part, files, set); set.go = set.cs = true; set.models = set.models || {}; set.bodies = set.bodies || {}; set.scope = SCOPE; return set; }
  for (const [p, b] of files) set.files.set(p, b); for (const id of FIRST) addGun(set, id, set.files); return set;
}
// thrown away: measured in the game's server (tools/csgo/server, the cases "drop" and "run"). Where it leaves the hand differs by how the gun is held
const LEAVES = { ak47: [19.4, 4.6, -5, -9.9, 4.4, 1.2], awp: [23, 4.7, -3.1, -7.2, 7.7, 3.7], deagle: [24.5, 3.3, -6.2, -13.5, 3.8, -2.5], glock: [21.9, 2.8, -7.4, -11.3, 8.2, -6], m4a1: [7.5, 8.2, -11.4, -6, -15.2, -0.2], usp_silencer: [21.8, 3.9, -8.1, -9.1, 4.6, -5.4], m4a1_silencer: [9.2, 8, -13.6, -7.6, -12.1, -0.3] };
export const tossOf = (id) => { const l = LEAVES[id] || LEAVES.ak47; return { at: l.slice(0, 3), turn: l.slice(3), ahead: 190, stray: 6, up: 283, own: 0.5, spin: 100 }; };
/** a silencer is on when one gets the gun */
export const newGun = (id) => ({ id, clip: GUNS[id].clip, left: GUNS[id].carry, quiet: !!GUNS[id].silencer, burst: false });

const FADE = 0.2, D = Math.PI / 180, TOP = Math.sqrt(301.993377), spline = (x) => x * x * (3 - 2 * x), SCALE = 2, SEEN = 0.45; // weapon_recoil_scale, view_recoil_tracking
export class Hands {
  /** does: { shoot({ dirs, aim, damage, range, falloff, pen, power }), zoom(fov or 0, seconds, glass), flash(), body() -> { ground, duck, speed, fall, rise, jumped, walk } } */
  constructor(set, key, own, does, random = Math.random) {
    Object.assign(this, { set, own, does, random }); this.events = []; this.traced = 0; this.fades = []; this.ticks = 0; this.t = 0; this.next = this.next2 = 0; this.key = 0; this.gun = null; this.punch = [0, 0]; this.speedOf = [0, 0]; this.view = [0, 0]; this.pen = 0; this.index = 0; this.fired = -9; this.last = 0;
    this.knife = new Knife.Hands(set); this.knife.events = []; this.draw(own[key] ? key : own[2] ? 2 : own[1] ? 1 : 3, 0);
  }
  get spec() { return this.gun && GUNS[this.gun.id]; }
  get alt() { return this.spec.acc[1] && (this.zoomed || this.gun.quiet || this.gun.burst) ? 1 : 0; }
  get mode() { return this.spec.acc[this.alt]; }
  /** what one sees of the kick: up, aside in degrees */
  get aim() { return this.view.map((x, k) => x + this.punch[k] * SCALE * SEEN); }
  /** the part of the model that is not there now */
  get without() { if (!this.gun || !this.spec.silencer) return null; const s = this.swap; return (s && this.t < this.next ? this.t >= s[0] && this.t < s[1] : this.gun.quiet) ? null : 'silencer'; }
  get stray() { return this.gun ? this.wide + this.mode.spread : 0; }
  get speed() { return this.gun ? (this.zoomed ? this.spec.slow : this.spec.speed) : 250; }
  get spots() { const m = this.weapon.model; return this.gun.quiet && m.far ? { muzzle: m.far, brass: m.spots[0].brass } : m.spots[0]; }
  get anims() { return this.weapon.model.anim; }
  _seq(kind) { const s = this.spec.seq, l = (kind === 'draw' && this.gun.quiet && s.drawQuiet) || s[kind] || s.shoot, one = l[Math.floor(this.random() * l.length)]; return this.anims.seqs.findIndex((q) => q.name === one); }
  play(kind, now = this.t) {
    const i = this._seq(kind), q = this.anims.seqs[i]; if (!q) return 0;
    if (q.snap || this.seq === undefined || this.from !== this.anims) this.fades = []; else this.fades.push({ seq: this.seq, at: this.at, since: now, len: Math.min(this.anims.seqs[this.seq].fadeOut ?? FADE, q.fadeIn ?? FADE) || 0.001 });
    this.from = this.anims; this.seq = i; this.at = now; this.heard = -1; this.kind = kind; const len = seqDuration(this.anims, i); this.idleAt = now + len; return len;
  }
  draw(key, now = this.t, again = false) {
    if (key > 3 || (key !== 3 && !this.own[key])) return; if (key === this.key && !again && this.gun === (this.own[key] || null)) return;
    if (this.key && key !== this.key) this.last = this.key; this._zoom(0); this.swap = null; this.reloading = this.fitting = this.shots3 = this.rezoom = this.brass = 0; this.dried = false;
    this.key = key; this.gun = this.own[key] || null; this.index = 0; if (!this.gun) { this.weapon = this.knife.weapon; this.wide = 0; this.knife.draw(3, now); return; }
    this.weapon = { key, model: this.set.models[this.gun.id] }; this.pen = this.wide = this.mode.stand; this.next = this.next2 = now + this.play('draw', now);
  }
  take(gun, now = this.t) { const k = GUNS[gun.id].slot, old = this.own[k]; this.own[k] = gun; if (this.key === k) this.draw(k, now, true); else if (!this.gun || GUNS[gun.id].weight > this.spec.weight) this.draw(k, now); return old || null; }
  drop(now = this.t) { const g = this.gun; if (!g) return null; this.own[this.key] = null; this.draw(this.own[1] ? 1 : this.own[2] ? 2 : 3, now); if (this.last && this.last !== 3 && !this.own[this.last]) this.last = 3; return g; }
  step(d, now) { const l = [1, 2, 3].filter((k) => k === 3 || this.own[k]), i = l.indexOf(this.key); if (l.length > 1) this.draw(l[(i + d + l.length) % l.length], now); }
  gain() { return false; }
  _zoom(i, time = i ? 0.05 : 0.05) { if (!i === !this.zoomed && i === (this.zoomed || 0)) return; this.zoomed = i; this.does.zoom(i ? this.spec.zoom[i - 1] : 0, time, !!(i && this.spec.glass)); }
  tick(a, b, r) {
    this.ticks++; const now = this.t = this.ticks * TICK, B = this.does.body(); this.btn = [a, b];
    { // DecayAimPunchAngle: e^-8 a second and 18 degrees a second off, then on by its speed, which dies at e^-4.5; what is seen on top at e^-18
      const p = this.punch, v = this.speedOf, l = Math.hypot(...p), k = l ? Math.max(0, l * Math.exp(-8 * TICK) - 18 * TICK) / l : 0, q = Math.exp(-4.5 * TICK), e = Math.exp(-18 * TICK);
      this.punch = p.map((x, i) => x * k + v[i] * TICK / 2 + v[i] * q * TICK / 2); this.speedOf = v.map((x) => x * q); this.view = this.view.map((x) => x * e);
      if (Math.hypot(...this.speedOf) < 1e-3 && Math.hypot(...this.punch) < 1e-3) { this.punch = [0, 0]; this.speedOf = [0, 0]; }
    }
    const g = this.spec, landed = B.ground && this.up; this.up = !B.ground; if (!g) { this.held = a; this.held2 = b; return; }
    const m = this.mode, base = B.duck && B.ground ? m.duck : m.stand, R = g.rest[B.duck && B.ground ? 'duck' : 'stand'], far = g.rest.to > g.rest.from ? Math.max(0, Math.min(1, (this.index - g.rest.from) / (g.rest.to - g.rest.from))) : 1;
    if (landed) this.pen += m.land * B.fall / 1000 * 1; this.pen = Math.max(0, base + (this.pen - base) * 10 ** (-TICK / (R[0] + (R[1] - R[0]) * far)));
    if (this.pen < base) this.pen = base; if (now - this.fired > g.every * 1.1) this.index *= 10 ** (-2 * TICK);
    this._wide(B, m); this._run(now, a, b, r, B, g); this._wide(B, this.mode); this.held = a; this.held2 = b;
  }
  // CWeaponCSBase::GetInaccuracy
  _wide(B, m) {
    let k = Math.max(0, Math.min(1, (B.speed / this.speed - 0.34) / 0.61)); if (!B.walk) k **= 0.25; let w = this.pen + k * m.move;
    if (!B.ground) { const s = Math.sqrt(Math.abs(B.rise || 0)), lo = TOP / 4; w += Math.max(0, Math.min(2 * m.jump, m.apex + (s - lo) * (m.jump - m.apex) / (TOP - lo))); }
    this.wide = Math.min(1, w);
  }
  _run(now, a, b, r, B, g) {
    const w = this.gun;
    if (this.fitting && now >= this.fitting) { w.quiet = !w.quiet; this.fitting = 0; }
    if (this.shots3 && now >= this.burstAt) { this.shots3--; this.burstAt = now + g.burst.gap; if (w.clip > 0) this._shot(now, B, g); else this.shots3 = 0; }
    if (this.reloading && now >= this.reloading) { const n = Math.min(g.clip - w.clip, w.left); w.clip += n; if (!this.own.endless()) w.left -= n; this.reloading = 0; }
    if (this.unzoomAt && now >= this.unzoomAt) { this.unzoomAt = 0; this._zoom(0); }
    if (this.rezoom && now >= this.next) { this._zoom(this.rezoom); this.rezoom = 0; }
    if (!a) this.dried = false;
    if (b && !this.held2 && now >= this.next2 && !this.reloading) {
      if (g.zoom) { this._zoom(this.zoomed === g.zoom.length ? 0 : (this.zoomed || 0) + 1); this.events.push('weapon_awp.zoom'); this.next2 = now + 0.3; }
      else if (g.silencer) { const off = w.quiet, len = this.play(off ? 'off' : 'on'); this.next = this.next2 = now + len; this.fitting = now + len * g.fitted[off ? 1 : 0]; this.swap = off ? [now, now + len * g.hides] : [now + len * g.shows, 1e9]; }
      else if (g.burst) { w.burst = !w.burst; this.next2 = now + 0.3; this.said = { burst: w.burst }; }
    }
    if (now < this.next - 1e-6) return;
    if (a && (g.auto || !this.held)) {
      if (w.clip > 0) {
        if (g.unzooms && this.zoomed) this.rezoom = this.zoomed; this._shot(now, B, g); if (this.rezoom) this.unzoomAt = now + 0.2 * seqDuration(this.anims, this.seq); // AE_WPN_UNZOOM
        if (w.burst) { this.shots3 = 2; this.burstAt = now + g.burst.gap; this.next = this.next2 = now + g.burst.next; } else { this.next = (g.auto && now - this.next < TICK ? this.next : now) + g.every; this.next2 = Math.max(this.next2, this.next); } return;
      }
      if (!this.dried) { this.dried = true; this.events.push(g.slot === 1 ? 'default.clipempty_rifle' : 'default.clipempty_pistol'); this.next = now + 0.2; } return;
    }
    if (((r && w.clip < g.clip) || (w.clip === 0 && !a)) && w.left > 0 && !this.reloading && !this.shots3 && !this.fitting) {
      this._zoom(0, 0.001); this.rezoom = this.unzoomAt = 0; const len = this.play('reload'); this.next = this.next2 = now + len; this.reloading = now + len * g.filled; return; }
    if (now >= this.idleAt && !this.reloading) this.play('idle');
  }
  _shot(now, B, g) {
    const w = this.gun, m = this.mode, F = (x) => (this.random() * 2 - 1) * x, ring = (r) => { const a = this.random() * Math.PI * 2, d = this.random() * r; return [Math.cos(a) * d, Math.sin(a) * d]; }; w.clip--;
    const p = ring(this.wide), dirs = Array.from({ length: g.pellets || 1 }, () => { const q = ring(m.spread); return [p[0] + q[0], p[1] + q[1]]; });
    this.does.shoot({ dirs, aim: this.punch.map((x) => x * SCALE), damage: g.damage, range: g.range, falloff: g.falloff, pen: 4, power: g.pen, tracer: g.tracers && this.traced++ % g.tracers === 0 ? g.tracer : null });
    this.events.push(w.quiet && g.quiet ? g.quiet : g.fire); this.play(w.clip === 0 && g.seq.last ? 'last' : 'shoot', now); this.does.flash(); if (g.brass) this.brass = g.brass; else this.events.push('#brass');
    // automatic ones kick by their list, the number of the shot rounded down; the others differ each time
    const K = g.kick; let kick; if (Array.isArray(K[0])) kick = K[Math.min(K.length - 1, Math.floor(this.index + 1e-6))]; else { const q = K[Math.min(K.length - 1, this.alt)], l = q.mag + F(q.more), n = (q.way + F(q.wide)) * D; kick = [-Math.cos(n) * l, -Math.sin(n) * l]; }
    this.speedOf = this.speedOf.map((x, i) => x + kick[i]); this.view = this.view.map((x, i) => x + kick[i] * 0.055); this.pen += m.fire; this.index++; this.fired = now;
  }
  /** hit: for the knife, as goweapons.js has it */
  update(now, a, b, hit) {
    this.t = now; if (!this.gun) { this.knife.update(now, a, b, hit); this.events.push(...this.knife.events.splice(0)); this.struck = this.knife.struck; this.knife.struck = null; return; }
    const q = this.anims.seqs[this.seq], len = seqDuration(this.anims, this.seq), cyc = len ? (now - this.at) / len : 1; for (const [at, name] of (q && q.events) || []) if (at > this.heard && at <= cyc) this.events.push(name);
    if (this.brass && this.kind === 'shoot' && cyc >= this.brass) { this.brass = 0; this.events.push('#brass'); } this.heard = Math.max(this.heard, cyc); this.fades = this.fades.filter((f) => now - f.since < f.len);
  }
  pose() {
    if (!this.gun) return this.knife.pose(); const M = this.weapon.model, A = M.anim, now = this.t; let l = localPose(A, this.seq, Math.max(0, now - this.at));
    for (const f of this.fades) l = blendPose(l, localPose(A, f.seq, now - f.at), spline(Math.max(0, 1 - (now - f.since) / f.len)));
    const world = worldPose(A.bones, l), given = (bone) => { const i = M.boneAt.get(bone.name); return i === undefined ? null : [world, i * 12]; }, rest = (bones) => { const r = new Float32Array(bones.length * 7); bones.forEach((x, i) => { r.set(x.pos, i * 7); r.set(x.quat, i * 7 + 3); }); return r; };
    const w = skinPose(A.bones, world); return { parts: [[M, w], ...this.set.wear.map((m) => [m, skinPose(m.bones, worldPose(m.bones, rest(m.bones), given))])], weapon: w };
  }
}
