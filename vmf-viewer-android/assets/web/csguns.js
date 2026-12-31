// Counter-Strike: Source's guns in hand: when they fire, how the shots spread and kick, clips, silencers, the Glock's burst, the AWP's scope.
// Its code is not public. The numbers are the game's own scripts (weapon_*.ctx) and what its own server did when measured tick by tick
// (tools/css/README.md). Same shape as goweapons.js for app.js's ARMS; the knife stays viewmodel.js's. Pure JavaScript.
import { parseAnimations, modelMaterials } from './mdl.js';
import { localPose, blendPose, worldPose, skinPose, seqDuration } from './anim.js';
import { MORE, MORE_SOUNDS, acc, kick } from './csdata.js';
import { bodyOf } from './csfloor.js';
import { Burst, IMPACT_MATS } from './impacts.js';
import { NADES, NADE_SOUNDS, NADE_PICS } from './csgrenades.js';
import { spotOf, buildModel, readMaterial, texturePath, texturesOf } from './weapons.js';
export const TICK = 0.015;
export { NADES };
export { buildModel, texturePath }; // app.js asks the module of the game for them
const M4 = (n) => (n === 'air' ? kick(1.2, 0.5, 0.23, 0.15, 5.5, 3.5, 8) : n === 'move' ? kick(1, 0.45, 0.28, 0.045, 3.75, 3, 8) : n === 'duck' ? kick(0.6, 0.3, 0.2, 0.0125, 3.25, 2, 8) : kick(0.65, 0.35, 0.25, 0.015, 3.5, 2.25, 8));
const AK = (n) => (n === 'air' ? kick(2, 1, 0.5, 0.35, 9, 6, 6) : n === 'move' ? kick(1.5, 0.45, 0.225, 0.05, 6.5, 2.5, 8) : n === 'duck' ? kick(0.9, 0.35, 0.15, 0.025, 5.5, 1.5, 10) : kick(1, 0.375, 0.175, 0.0375, 5.75, 1.75, 9));
export const GUNS = {
  ak47: { menu: 'rifles', world: 'w_rif_ak47', shell: ['762nato', 150], flash: { scale: 1.6, x: true }, weight: 25, power: 39, key: { 2: 2 }, shown: ['CV-47', 'CV-47'], pic: 'ak47', slot: 1, name: 'AK-47', rounds: 'V', team: 2, model: 'v_rif_ak47', speed: 221, damage: 36, every: 0.1, clip: 30, carry: 90, pen: 2, range: 8192, falloff: 0.98, auto: true, kick: AK, rest: [0.34868, 0.48815], cross: 4,
    acc: [acc(0.0006, 0.00687, 0.00916, 0.43044, 0.08609, 0.01158, 0.09222)], fire: 'weapon_ak47.single', dry: 'default.clipempty_rifle',
    seq: { idle: ['ak47_idle'], shoot: ['ak47_fire1', 'ak47_fire2', 'ak47_fire3'], draw: ['ak47_draw'], reload: ['ak47_reload'] } },
  m4a1: { menu: 'rifles', world: 'w_rif_m4a1', shell: ['556', 150], flash: { scale: 1.6 }, weight: 25, power: 35, key: { 3: 3 }, shown: ['매버릭 M4A1 카빈', 'Maverick M4A1 Carbine'], pic: 'm4a1', slot: 1, name: 'M4A1', rounds: 'N', team: 3, model: 'v_rif_m4a1', speed: 230, damage: 33, every: 0.09, clip: 30, carry: 90, pen: 2, range: 8192, falloff: 0.97, auto: true, kick: M4, rest: [0.26973, 0.37762], cross: 4, silencer: true,
    acc: [acc(0.0006, 0.00525, 0.007, 0.34151, 0.0683, 0.01266, 0.06872), acc(0.00054, 0.00525, 0.007, 0.34846, 0.06969, 0.01165, 0.07039)], fire: 'weapon_m4a1.single', quiet: 'weapon_m4a1.silenced', dry: 'default.clipempty_rifle',
    seq: { idle: ['idle'], shoot: ['shoot1', 'shoot2', 'shoot3'], draw: ['draw'], reload: ['reload'], on: ['add_silencer'], off: ['detach_silencer'] } },
  awp: { menu: 'rifles', world: 'w_snip_awp', shell: ['338mag', 70, 0.63], flash: { scale: 1.35 }, weight: 30, power: 45, key: { 2: 5, 3: 6 }, shown: ['매그넘 저격소총', 'Magnum Sniper Rifle'], pic: 'awp', slot: 1, name: 'AWP', rounds: 'W', team: 0, model: 'v_snip_awp', speed: 210, slow: 150, damage: 115, every: 1.5, clip: 10, carry: 30, pen: 3, range: 8192, falloff: 0.99, up: 2, rest: [0.24671, 0.34539], cross: 0, zoom: [40, 10], glass: true, unzooms: true,
    acc: [acc(0.0002, 0.0606, 0.0808, 0.546, 0.0546, 0.14, 0.273), acc(0.0002, 0.0015, 0.002, 0.546, 0.0546, 0.14, 0.273)], fire: 'weapon_awp.single', dry: 'default.clipempty_rifle',
    seq: { idle: ['awm_idle'], shoot: ['awm_fire'], draw: ['awm_draw'], reload: ['awm_reload'] } },
  deagle: { menu: 'pistols', world: 'w_pist_deagle', shell: ['9mm', 100], flash: { scale: 1.2 }, weight: 7, power: 30, key: { 2: 4, 3: 4 }, shown: ['50구경 나이트 호크', 'Night Hawk .50C'], pic: 'deserteagle', slot: 2, name: 'Desert Eagle', rounds: 'U', team: 0, model: 'v_pist_deagle', speed: 250, damage: 54, every: 0.225, clip: 7, carry: 35, pen: 2, range: 4096, falloff: 0.81, up: 2, rest: [0.32236, 0.38683], cross: 8,
    acc: [acc(0.004, 0.00975, 0.013, 0.345, 0.069, 0.055, 0.0207)], fire: 'weapon_deagle.single', dry: 'default.clipempty_pistol',
    seq: { idle: ['idle1'], shoot: ['shoot1', 'shoot2'], last: ['shoot_empty'], draw: ['draw'], reload: ['reload'] } },
  glock: { menu: 'pistols', world: 'w_pist_glock18', shell: ['9mm', 90], flash: { scale: 1 }, weight: 5, power: 21, key: { 2: 1, 3: 1 }, shown: ['9X19MM 사이드암', '9x19mm Sidearm'], pic: 'glock18', slot: 2, name: 'Glock 18', rounds: 'R', team: 0, model: 'v_pist_glock18', speed: 250, damage: 25, every: 0.15, clip: 20, carry: 120, pen: 1, range: 4096, falloff: 0.75, rest: [0.21875, 0.26249], cross: 8, burst: { gap: 0.05, next: 0.5 },
    acc: [acc(0.004, 0.0075, 0.01, 0.2775, 0.0555, 0.03167, 0.01665), acc(0.004, 0.0075, 0.01, 0.2775, 0.0555, 0.02217, 0.01665)], fire: 'weapon_glock.single', dry: 'default.clipempty_pistol',
    seq: { idle: ['glock_idle'], shoot: ['glock_firesingle'], burst: ['glock_fireburst1', 'glock_fireburst2'], last: ['glock_firelast'], draw: ['glock_draw'], reload: ['glock_reload'] } },
  usp: { menu: 'pistols', world: 'w_pist_usp', shell: ['9mm', 100], flash: { scale: 1 }, weight: 5, power: 15, key: { 2: 2, 3: 2 }, shown: ['K&M 전술용 45구경', 'K&M .45 Tactical'], pic: 'usp45', slot: 2, name: 'USP', rounds: 'M', team: 0, model: 'v_pist_usp', speed: 250, damage: 34, every: 0.15, clip: 12, carry: 100, pen: 1, range: 4096, falloff: 0.79, up: 2, rest: [0.23371, 0.28045], cross: 8, silencer: true,
    acc: [acc(0.004, 0.006, 0.008, 0.28725, 0.05745, 0.03495, 0.01724), acc(0.003, 0.006, 0.008, 0.29625, 0.05925, 0.02504, 0.01778)], fire: 'weapon_usp.single', quiet: 'weapon_usp.silencedshot', dry: 'default.clipempty_pistol',
    seq: { idle: ['idle'], shoot: ['shoot1', 'shoot2', 'shoot3'], last: ['shootlast'], draw: ['draw'], reload: ['reload'], on: ['add_silencer'], off: ['detach_silencer'] } },
  ...MORE,
};
/** the pistol one starts with */
export const firstPistol = (team) => (team === 3 ? 'usp' : 'glock');

/** how thick a wall one gets through, as a share of the gun's power, by the letters of its two sides (measured: wood 2 and metal 1 with the same on both
 *  sides, half of that otherwise, concrete 0.4, sand and earth 0.5; the others are taken as those) */
export const pierce = (a, b) => (a === 'W' ? (b === 'W' ? 2 : 1) : a === 'M' || a === 'V' ? (b === 'M' || b === 'V' ? 1 : 0.5) : a === 'C' || a === 'T' ? 0.4 : 0.5);

// ---------------------------------------------------------------- sounds (game_sounds_weapons.txt; their loudness is the script's own)
const W = 'sound/weapons/', s = (w, more) => ({ vol: 1, waves: [W + w + '.wav'], ...more }), turned = { pitch: [95, 105] }, shot = { channel: true };
export const FIRST = Object.keys(GUNS).filter((id) => !MORE[id]); // in the bundle one starts with
export const SOUNDS = {
  ...MORE_SOUNDS, ...NADE_SOUNDS,
  'weapon_ak47.single': s('ak47/ak47-1', shot), ...Object.fromEntries(['boltpull', 'clipin', 'clipout'].map((n) => ['weapon_ak47.' + n, s('ak47/ak47_' + n, turned)])),
  'weapon_m4a1.single': s('m4a1/m4a1_unsil-1', shot), 'weapon_m4a1.silenced': s('m4a1/m4a1-1', shot), ...Object.fromEntries(['boltpull', 'clipin', 'clipout', 'deploy'].map((n) => ['weapon_m4a1.' + n, s('m4a1/m4a1_' + n)])),
  'weapon_m4a1.silencer_on': s('m4a1/m4a1_silencer_on', turned), 'weapon_m4a1.silencer_off': s('m4a1/m4a1_silencer_off', turned),
  'weapon_awp.single': s('awp/awp1', shot), ...Object.fromEntries(['bolt', 'clipin', 'clipout'].map((n) => ['weapon_awp.' + n, s('awp/awp_' + n, turned)])),
  'weapon_deagle.single': s('deagle/deagle-1', shot), ...Object.fromEntries(['clipout', 'clipin', 'deploy', 'slideback'].map((n) => ['weapon_deagle.' + n, s('deagle/de_' + n)])),
  'weapon_glock.single': s('glock/glock18-1', shot), ...Object.fromEntries(['clipout', 'clipin', 'sliderelease', 'slideback'].map((n) => ['weapon_glock.' + n, s('glock/glock_' + n)])),
  'weapon_usp.single': s('usp/usp_unsil-1', shot), 'weapon_usp.silencedshot': s('usp/usp1'), 'weapon_usp.attachsilencer': s('usp/usp_silencer_on', turned), 'weapon_usp.detachsilencer': s('usp/usp_silencer_off', turned),
  ...Object.fromEntries(['clipout', 'clipin', 'sliderelease', 'slideback', 'slideback2'].map((n) => ['weapon_usp.' + n, s('usp/usp_' + n, turned)])),
  'default.clipempty_rifle': s('clipempty_rifle', shot), 'default.clipempty_pistol': s('clipempty_pistol', shot), 'default.zoom': s('zoom'),
  'player.pickupweapon': { vol: 1, waves: ['sound/items/itempickup.wav'] }, 'basecombatcharacter.itempickup2': { vol: 1, waves: ['sound/items/ammopickup.wav'] }, 'bounce.shell': { vol: 0.8, waves: [1, 2, 3].map((i) => `sound/player/pl_shell${i}.wav`) },
};

// ---------------------------------------------------------------- files: one bundle with all of them
export const HANDS = { cs: true }, PARTS = ['guns'], bundleFile = () => 'guns.bin.gz', EXTRA = 'grenades'; // EXTRA: all three grenades, a bundle of its own, fetched when one is bought
const V = 'models/weapons/', LENS = 'materials/overlays/scope_lens.vtf', ARC = 'materials/sprites/scope_arc.vtf';
export const SCOPE = [LENS, ARC], FONT = 'resource/cstrike.ttf', PICS = (id) => `materials/vgui/gfx/vgui/${(GUNS[id] || NADES[id]).pic}.vtf`;
export const FLYERS = { ...Object.fromEntries(['9mm', '556', '762nato', '338mag', '57', '12gauge'].map((n) => ['cs_' + n, 'models/shells/shell_' + n])), ...Object.fromEntries(Object.entries(GUNS).flatMap(([id, g]) => [['cs_' + id, V + g.world], ...(g.silencer ? [['cs_' + id + '_quiet', V + g.world + '_silencer']] : [])])), ...Object.fromEntries(Object.entries(NADES).map(([id, g]) => ['cs_' + id, V + g.thrown])) };
const FLASHES = [1, 2, 3, 4].map((i) => `effects/muzzleflash${i}.vmt`), CROSSED = 'effects/muzzleflashx.vmt';
export const FX_USED = [], SPLASH = [], FX_PICS = [...IMPACT_MATS, ...FLASHES, CROSSED]; // walls' dust and sparks, and the muzzle's flash
/** the flash of a shot: one picture that fades away in a tenth of a second. Its code is not public; the pictures, how large each gun's is against the
 *  others' and that the AK's is the crossed one are the game's own files, the rest was measured on pictures of the game (the user's, 2026-12-31: an AK, and an AWP twice) */
export function flash(g, env, way, rnd = Math.random) { // way(): where one looks, as the muzzles' own axes point aside
  const k = Math.max(0.5, g.flash.scale - 0.25 + rnd() * 0.5), size = (g.flash.x ? 5.06 : 5.7) * k, ahead = g.flash.x ? 0 : 5.5 * g.flash.scale, out = [];
  const b = new Burst(g.flash.x ? CROSSED : FLASHES[Math.floor(rnd() * 4)], { fn: 'sprite' }, [{ pos: [0, 0, 0], from: size, to: size, a0: 1, a1: 0, roll: rnd() * Math.PI * 2, life: 0.09, color: [1, 1, 1] }], env, rnd);
  b.move = (cp) => { const f = way(); for (const p of b.list) p.pos = cp.pos.map((x, j) => x + f[j] * ahead); b.cp = { pos: cp.pos }; }; out.push(b);
  return out;
}
export const gunFile = (id) => `guns/${id}.bin.gz`; // one that is not among the first
const soundsOf = (id, mdl) => { const n = new Set([GUNS[id].fire, GUNS[id].quiet, GUNS[id].dry].filter(Boolean)); for (const q of parseAnimations(mdl, () => true).seqs) for (const [, e] of q.events) if (SOUNDS[e]) n.add(e); return n; };
/** every file of a bundle, through read(path) -> bytes | null: the first guns and what all need, or the one more */
export async function collect(cls, part, read) {
  const files = new Map(), get = async (p) => { if (!files.has(p)) { const b = await read(p); if (b) files.set(p, b); } return files.get(p); }, must = async (p) => { if (!await get(p)) throw new Error('missing ' + p); };
  const take = async (mat) => { const v = await get(`materials/${mat}`); if (v) for (const t of texturesOf(readMaterial(v))) await must(t); };
  const model = async (m) => { for (const e of ['.mdl', '.vvd', '.dx90.vtx']) await must(m + e); for (const mat of modelMaterials(files.get(m + '.mdl'))) if (await read(`materials/${mat.toLowerCase()}.vmt`)) { await take(`${mat.toLowerCase()}.vmt`); const kv = readMaterial(await get(`materials/${mat.toLowerCase()}.vmt`)), k = kv.env && kv.env.mask; if (typeof k === 'string') await get(`materials/${k}.vtf`); } };
  if (part === EXTRA) {
    for (const id in NADES) { await model(V + NADES[id].model); await model(V + NADES[id].thrown); await get(PICS(id)); }
    for (const n in NADE_SOUNDS) for (const w of NADE_SOUNDS[n].waves) await must(w); for (const m of NADE_PICS) await take(m); return files;
  }
  const first = part === 'guns', shells = (l) => [...new Set(l.map((id) => 'models/shells/shell_' + GUNS[id].shell[0]))];
  for (const id of first ? FIRST : [part]) {
    const g = GUNS[id]; await model(V + g.model); await model(V + g.world); if (g.silencer) await model(V + g.world + '_silencer'); await must(V + g.world + '.phy');
    for (const n of soundsOf(id, files.get(V + g.model + '.mdl'))) for (const w of SOUNDS[n].waves) await must(w);
  }
  for (const m of shells(first ? FIRST : [part])) if (first || !shells(FIRST).includes(m)) await model(m);
  if (!first) return files;
  for (const n of ['default.clipempty_rifle', 'default.clipempty_pistol', 'default.zoom', 'player.pickupweapon', 'basecombatcharacter.itempickup2', 'bounce.shell']) for (const w of SOUNDS[n].waves) await must(w);
  for (const m of FX_PICS) await take(m);
  for (const id in GUNS) await must(PICS(id));
  for (const p of [...SCOPE, FONT]) await must(p);
  return files;
}
/** puts a gun's files into the set: its model, and its body for the floor */
export function addGun(set, id, files) {
  if (files !== set.files) for (const [p, b] of files) if (!set.files.has(p)) set.files.set(p, b);
  const g = GUNS[id], mdl = set.files.get(V + g.model + '.mdl'), m = buildModel(V + g.model, set.files, texturePath(set), false); m.anim = parseAnimations(mdl, () => true); m.bones = m.anim.bones;
  m.spots = g.twin ? [{ muzzle: spotOf(mdl, '1'), brass: spotOf(mdl, '3') }, { muzzle: spotOf(mdl, '2'), brass: spotOf(mdl, '4') }] : [{ muzzle: spotOf(mdl, '1'), brass: spotOf(mdl, '2') }];
  set.models[id] = m; set.bodies[id] = bodyOf(set.files.get(V + g.world + '.phy'));
}
/** the three grenades' files into the set */
export function addNades(set, files) {
  for (const [p, b] of files) if (!set.files.has(p)) set.files.set(p, b);
  for (const id in NADES) { const p = V + NADES[id].model, m = buildModel(p, set.files, texturePath(set), false); m.anim = parseAnimations(set.files.get(p + '.mdl'), () => true); m.bones = m.anim.bones; m.spots = [{}]; set.models[id] = m; }
  set.nades = true;
}
export function build(cls, part, files) {
  const set = { cls, cs: true, slots: [], textures: [], files, texAt: new Map(), models: {}, bodies: {}, scope: SCOPE }; for (const id of FIRST) addGun(set, id, files); return set;
}

// ---------------------------------------------------------------- one gun, wherever it is: in hand, on the back or on the floor
export const newGun = (id) => ({ id, clip: GUNS[id].clip, left: GUNS[id].carry, quiet: false, burst: false });
/** what one carries: { 1: gun, 2: gun, 4: the grenade chosen last }, nades: how many of each. It stays when one restarts */
export class Carried {
  constructor(first = null, endless = () => false) { this.endless = endless; this[1] = this[2] = this[4] = null; this.nades = {}; if (first) this[GUNS[first].slot] = newGun(first); }
  has(id) { return this.nades[id] || 0; }
  /** the kinds there are, in the order the key goes through them */
  get kinds() { return Object.keys(NADES).filter((id) => this.has(id)); }
}

// ---------------------------------------------------------------- the hands
const FADE = 0.2, JUMP = Math.sqrt(2 * 800 * 57), spline = (x) => x * x * (3 - 2 * x);
export class Hands {
  /** does: { shoot({ dirs, damage, range, falloff, pen }), zoom(fov or 0, seconds), body() -> { ground, duck, speed, fall, jumped } } */
  constructor(set, key, own, does, random = Math.random) {
    Object.assign(this, { set, own, does, random }); this.events = []; this.fades = []; this.ticks = 0; this.t = 0; this.next = this.next2 = 0; this.key = 0; this.gun = null; this.weapon = null; this.was = {};
    this.aim = [0, 0]; this.side = 1; this.last = 0; this.draw(own[key] ? key : own[2] ? 2 : own[1] ? 1 : 3, 0);
  }
  get spec() { return this.gun && (GUNS[this.gun.id] || NADES[this.gun.id]); }
  /** what the shot of this moment would stray by (tangent), all together */
  get stray() { return this.gun ? this.loose + this.moving + this.mode.spread : 0; }
  get mode() { const g = this.spec; return g.acc[(this.zoomed || this.gun.quiet || this.gun.burst) && g.acc[1] ? 1 : 0]; }
  get speed() { return this.gun ? (this.zoomed && this.spec.slow) || this.spec.speed : 250; }
  /** where its muzzle is and where shells come out, of the pair the one that fired last */
  get spots() { return this.weapon.model.spots[this.left ? 1 : 0]; }
  get anims() { return this.weapon.model.anim; }
  _seq(kind) { const g = this.spec, bare = g.silencer && !this.gun.quiet && kind !== 'on' && kind !== 'off' ? '_unsil' : '', l = (g.seq[kind] || g.seq.shoot).map((n) => n + bare), one = l[Math.floor(this.random() * l.length)]; return this.anims.seqs.findIndex((q) => q.name === one); }
  play(kind, now = this.t) {
    const i = this._seq(kind), q = this.anims.seqs[i]; if (!q) return 0;
    if (q.snap || this.seq === undefined || this.from !== this.anims) this.fades = []; else this.fades.push({ seq: this.seq, at: this.at, since: now, len: Math.min(this.anims.seqs[this.seq].fadeOut ?? FADE, q.fadeIn ?? FADE) || 0.001 });
    this.from = this.anims; this.seq = i; this.at = now; this.heard = -1; this.kind = kind; const len = seqDuration(this.anims, i); this.idleAt = now + len; return len;
  }
  /** 1, 2, 3 (the knife) or 4: a grenade, the next kind when one is in hand. again: also when it is in hand already */
  draw(key, now = this.t, again = false, kind = null) {
    if (key === 4) { const l = this.own.kinds, was = this.own[4]; if (!l.length) return; const id = kind || (this.key === 4 && was ? l[(l.indexOf(was.id) + 1) % l.length] : l[0]); if (!was || was.id !== id) this.own[4] = { id }; }
    this.pin = this.throwAt = this.after = 0;
    if (key !== 3 && !this.own[key]) return; if (key === this.key && !again && this.gun === (this.own[key] || null)) return;
    if (this.key && key !== this.key) this.last = this.key; this._zoom(0); this.reloading = 0; this.fitting = 0; this.shots3 = 0; this.tube = null; this.left = false; this.rezoom = 0; this.dried = false;
    this.key = key; this.gun = this.own[key] || null; this.count = 0; this.easeAt = 0; this.brass = 0; if (!this.gun) { this.weapon = null; this.loose = this.moving = 0; return; }
    this.weapon = { key, model: this.set.models[this.gun.id] }; this.loose = this.mode.stand; this.moving = 0; this.next = this.next2 = now + this.play('draw', now);
  }
  /** a gun into its slot: bought (what was there is thrown away: returned) or picked up. Heavier ones are drawn at once (cl_autowepswitch) */
  take(gun, now = this.t) {
    const k = GUNS[gun.id].slot, old = this.own[k]; this.own[k] = gun; if (this.key === k) this.draw(k, now, true); else if (!this.gun || GUNS[gun.id].weight > this.spec.weight) this.draw(k, now); return old || null;
  }
  /** away with the one in hand; null: the knife stays */
  drop(now = this.t) { const g = this.gun; if (!g || g.id in NADES) return null; // grenades cannot be thrown away
    if (this.fitting) this.fitting = 0; this.own[this.key] = null; this.draw(this.own[1] ? 1 : this.own[2] ? 2 : 3, now); if (this.last && this.last !== 3 && !this.own[this.last]) this.last = 3; return g; }
  step(d, now) {
    const l = [...[1, 2, 3].filter((k) => k === 3 || this.own[k]).map((k) => [k, null]), ...this.own.kinds.map((id) => [4, id])], i = l.findIndex(([k, id]) => k === this.key && (k !== 4 || id === this.gun.id)); if (l.length > 1) { const [k, id] = l[(i + d + l.length) % l.length]; this.draw(k, now, false, id); }
  }
  /** one more grenade, unless there are as many as one can carry; drawn at once when what is in hand weighs less */
  gain(id, now = this.t) {
    const g = NADES[id], n = this.own.has(id); if (n >= g.most) return false; this.own.nades[id] = n + 1; if (!this.gun || g.weight > this.spec.weight) this.draw(4, now, true, id); return true;
  }
  /** the heaviest thing there is, after the last grenade (the game's choice, not the one before) */
  _best(now) {
    const l = [1, 2].filter((k) => this.own[k]).map((k) => [GUNS[this.own[k].id].weight, k, null]).concat(this.own.kinds.map((id) => [NADES[id].weight, 4, id]), [[0, 3, null]]).sort((a, b) => b[0] - a[0])[0]; this.draw(l[1], now, true, l[2]);
  }
  // held: the pin is out; let go: it flies a tenth of a second later (tools/css/grenadehands.nut)
  _nade(now, a) {
    const id = this.gun.id;
    if (this.throwAt) {
      if (now >= this.throwAt) { this.throwAt = 0; this.does.toss(id); if (!this.own.endless()) this.own.nades[id]--; }
      return;
    }
    if (this.after) { if (now >= this.after) { this.after = 0; if (this.own.has(id)) this.draw(4, now, true, id); else this._best(now); } return; }
    if (this.pin) { if (!a) { this.pin = 0; this.throwAt = now + 0.1; this.after = now + this.play('throw', now); } return; }
    if (now < this.next) return; if (a) { this.pin = 1; this.play('pull', now); return; } if (now >= this.idleAt) this.play('idle', now);
  }
  _zoom(i, time = this.spec && this.spec.zoomTime ? this.spec.zoomTime[i ? 0 : 1] : 0.1) { if (!i === !this.zoomed && i === (this.zoomed || 0)) return; this.zoomed = i; this.does.zoom(i ? this.spec.zoom[i - 1] : 0, time, !!(i && this.spec.glass)); }
  /** one tick of the game, after the player has moved in it */
  tick(a, b, r) {
    this.ticks++; const now = this.t = this.ticks * TICK, B = this.does.body();
    { const [x, y] = this.aim, l = Math.hypot(x, y), n = Math.max(0, l - (10 + l * 0.5) * TICK); this.aim = l ? [x * n / l, y * n / l] : [0, 0]; } // the kick goes back
    const g = this.spec, landed = B.ground && this.up; this.up = !B.ground; if (!g || g.nade) { if (g) this._nade(now, a); this.held = a; this.held2 = b; return; }
    const m = this.mode, base = !B.ground || B.duck ? m.crouch : m.stand, rest = !B.ground ? g.rest[0] * 3 : g.rest[B.duck ? 0 : 1];
    if (B.jumped) this.loose += m.jump; if (landed) this.loose += m.land * B.fall / JUMP; // as hard as one lands
    this.loose = Math.max(B.ground ? base : m.stand, base + (this.loose - base) * Math.exp(-TICK * Math.LN10 / rest));
    this.moving = m.move * Math.max(0, Math.min(1, (B.speed / this.speed - 0.34) / 0.61));
    this._run(now, a, b, r, B, g); this.held = a; this.held2 = b;
  }
  _run(now, a, b, r, B, g) {
    const w = this.gun;
    if (this.fitting && now >= this.fitting) { w.quiet = !w.quiet; this.fitting = 0; }
    if (this.shots3 && now >= this.burstAt) { this.shots3--; this.burstAt = now + g.burst.gap; if (w.clip > 0) this._shot(now, B, g, true); else this.shots3 = 0; }
    if (this.reloading && now >= this.next) { const n = Math.min(g.clip - w.clip, w.left); w.clip += n; if (!this.own.endless()) w.left -= n; this.reloading = 0; }
    if (this.rezoom && now >= this.next) { this._zoom(this.rezoom, 0.05); this.rezoom = 0; }
    if (!a) { // shots forgotten: at most fifteen, after a rest of 0.4 s one by one
      this.dried = false; if (this.held) { this.count = Math.min(15, this.count); this.easeAt = now + 0.4; }
      if (this.count > 0 && now >= this.easeAt) { this.count--; this.easeAt = now + 0.0225; }
    }
    if (b && !this.held2 && now >= this.next2 && !this.reloading) {
      if (g.zoom) { this._zoom(this.zoomed === g.zoom.length ? 0 : (this.zoomed || 0) + 1); this.events.push('default.zoom'); this.next2 = now + 0.3; }
      else if (g.silencer) { this.next = this.next2 = this.fitting = now + this.play(w.quiet ? 'off' : 'on'); }
      else if (g.burst) { w.burst = !w.burst; this.next2 = now + 0.3; this.said = { burst: w.burst }; }
    }
    if (this.tube && now >= this.tube.at) { // shells go in one by one, half a second each
      if (this.tube.in) { w.clip++; if (!this.own.endless()) w.left--; }
      if (w.clip < g.clip && w.left > 0) { this.play('insert'); this.tube = { in: true, at: now + 0.5 }; } else { this.play('after'); this.tube = null; }
    }
    if (now < this.next - 1e-6) return;
    if (a && (g.auto || !this.held)) {
      if (w.clip > 0) {
        this.tube = null; const pace = (this.zoomed && g.everyZoomed) || g.every; if (g.unzooms) this.rezoom = this.zoomed || 0; this._shot(now, B, g); if (g.unzooms && this.zoomed) this._zoom(0);
        if (w.burst) { this.shots3 = 2; this.burstAt = now + g.burst.gap; this.next = this.next2 = now + g.burst.next; } else { this.next = (g.auto && now - this.next < TICK ? this.next : now) + pace; this.next2 = Math.max(this.next2, this.next); }
        return;
      }
      if (!this.dried) { this.dried = true; this.events.push(g.dry); this.next = now + 0.15; } return;
    }
    if (((r && w.clip < g.clip) || (w.clip === 0 && (!a || g.tube))) && w.left > 0 && !this.reloading && !this.shots3 && !this.tube) {
      this._zoom(0, 0.001); if (g.tube) { this.count = 0; this.play('reload'); this.next = this.next2 = now + 0.5; this.tube = { in: false, at: now + 0.5 }; return; }
      this.rezoom = 0; this.count = 0; this.next = this.next2 = now + this.play('reload'); this.reloading = 1; return; }
    if (now >= this.idleAt && !this.reloading && !this.tube) this.play('idle');
  }
  _shot(now, B, g, more = false) {
    const w = this.gun, m = this.mode, ring = (r) => { const a = this.random() * Math.PI * 2, d = this.random() * r; return [Math.cos(a) * d, Math.sin(a) * d]; };
    const p = ring(this.loose + this.moving), dirs = Array.from({ length: g.pellets || 1 }, () => { const q = ring(m.spread); return [p[0] + q[0], p[1] + q[1]]; }); // pellets stray together, then each by itself
    if (g.twin) this.left = w.clip % 2 === 0; w.clip--; this.count++;
    this.does.shoot({ dirs, aim: this.aim.map((x) => x * 2), damage: g.damage, range: g.range, falloff: g.falloff, pen: g.pen, power: g.power }); // bullets follow twice the kick one sees
    this.events.push(w.quiet && g.quiet ? g.quiet : g.fire); this.loose += m.fire;
    if (!w.burst) this.play(this.left ? (w.clip === 1 ? 'leftlast' : 'left') : w.clip === 0 && g.seq.last ? 'last' : 'shoot', now); else if (!more || !g.seq.burst) this.play('burst', now);
    if (!w.quiet && g.flash) this.does.flash(); if (g.twin || !(w.clip === 0 && g.seq.last)) { if (g.shell[2]) this.brass = g.shell[2]; else this.events.push('#brass'); } // the last round of a pistol throws none out here
    if (g.jolt) { const [lo, hi] = (!B.ground && g.jolt.air) || g.jolt.up; this.aim = [this.aim[0] - (g.jolt.whole ? lo + Math.floor(this.random() * (hi - lo + 1)) : lo + this.random() * (hi - lo)), this.aim[1] + (g.jolt.side ? (this.random() * 2 - 1) * g.jolt.side : 0)]; }
    else if (more && g.burst) { /* only the first of a burst kicks */ }
    else if (g.up) this.aim[0] -= g.up;
    else if (g.kick) {
      const k = g.kick(!B.ground ? 'air' : B.speed > 5 ? 'move' : B.duck ? 'duck' : 'stand'), n = this.count === 1 ? 0 : this.count;
      this.aim = [Math.max(-k.upMost, this.aim[0] - k.up - n * k.upMore), Math.max(-k.sideMost, Math.min(k.sideMost, this.aim[1] + this.side * (k.side + n * k.sideMore)))];
      if (this.random() < 1 / k.turn) this.side = -this.side;
    }
  }
  /** what is heard of the motion */
  update(now) {
    this.t = now; if (!this.gun) return; const q = this.anims.seqs[this.seq], len = seqDuration(this.anims, this.seq), cyc = len ? (now - this.at) / len : 1;
    for (const [at, name] of (q && q.events) || []) if (at > this.heard && at <= cyc) this.events.push(name);
    if (this.brass && this.kind === 'shoot' && cyc >= this.brass) { this.brass = 0; this.events.push('#brass'); }
    this.heard = Math.max(this.heard, cyc); this.fades = this.fades.filter((f) => now - f.since < f.len);
  }
  pose() {
    const A = this.anims, now = this.t; let l = localPose(A, this.seq, Math.max(0, now - this.at));
    for (const f of this.fades) l = blendPose(l, localPose(A, f.seq, now - f.at), spline(Math.max(0, 1 - (now - f.since) / f.len)));
    const w = skinPose(A.bones, worldPose(A.bones, l)); return { parts: [[this.weapon.model, w]], weapon: w };
  }
}
