// TF2's weapons in hand: each class's default weapons, the files they need, how they are drawn, swung and heard.
// Behaviour after the public Source SDK 2013 (tf_weaponbase, tf_weaponbase_melee, tf_weapon_fists, tf_weapon_knife) and
// the game's own weapon scripts. Guns that hit at once fire (guns.js); the others are only held; melee weapons swing. Pure JavaScript; app.js draws and plays it.
import { parseModel, parseAnimations, modelMaterials } from './mdl.js';
import { decodeVtf } from './bsp.js';
import { parseKeyValues } from './vmf.js';
import { envKeys, envOf } from './envmap.js';
import { GUNS, ORIGINAL, Gun, TICK } from './guns.js';
import { localPose, blendPose, worldPose, skinPose, seqDuration } from './anim.js';

const C = 'models/weapons/c_models/', c = (n) => `${C}c_${n}/c_${n}`;
const gun = (key, model, pre) => ({ key, model, pre }), melee = (model, pre, snd, more) => ({ key: 3, model, pre, melee: { snd, every: 0.8, smack: 0.2, damage: 65, ...more } });
const shotgun = (key, pre = '') => gun(key, c('shotgun'), pre);
// per class: its arms and what the number keys draw. pre: the names of its motions in the arms' animations
export const HANDS = {
  scout: { arms: 'scout', slots: [gun(1, C + 'c_scattergun', 'sg_'), gun(2, c('pistol'), 'p_'), melee(C + 'c_bat', 'b_', 'bat', { every: 0.5, damage: 35 })] },
  soldier: { arms: 'soldier', original: gun(1, 'models/workshop_partner/weapons/c_models/c_bet_rocketlauncher/c_bet_rocketlauncher', 'bet_'), slots: [gun(1, c('rocketlauncher'), 'dh_'), shotgun(2), melee(c('shovel'), 's_', 'shovel')] },
  pyro: { arms: 'pyro', slots: [gun(1, c('flamethrower'), 'ft_'), shotgun(2), melee(c('fireaxe_pyro'), 'fa_', 'fireaxe')] },
  demoman: { arms: 'demo', slots: [gun(1, c('grenadelauncher'), 'g_'), gun(2, c('stickybomb_launcher'), 'sb_'), melee(c('bottle'), 'b_', 'bottle')] },
  heavy: { arms: 'heavy', slots: [gun(1, c('minigun'), 'm_'), shotgun(2), melee(null, 'f_', 'fist', { fists: true })] },
  engineer: { arms: 'engineer', slots: [shotgun(1, 'fj_'), gun(2, c('pistol'), 'pstl_'), melee(c('wrench'), 'pdq_', 'wrench'),
    gun(4, c('builder'), 'bld_'), gun(5, c('pda_engineer'), 'pda_')] },
  medic: { arms: 'medic', slots: [gun(1, c('syringegun'), 'sg_'), gun(2, c('medigun'), ''), melee(c('bonesaw'), 'bs_', 'bonesaw')] },
  sniper: { arms: 'sniper', slots: [gun(1, c('sniperrifle'), ''), gun(2, c('smg'), 'smg_'), melee(c('machete'), 'm_', 'machete')] },
  spy: { arms: 'spy', slots: [gun(1, c('revolver'), ''), gun(2, c('sapper'), 'c_sapper_'), melee(c('knife'), 'knife_', 'knife', { smack: 0, damage: 40 }),
    { key: 4, whole: 'models/weapons/v_models/v_pda_spy', pre: '' }] }, // the disguise kit brings its own hands
};

// Every volume here is the script's own (the user's wish: all sounds as loud as in the game).
// game_sounds_weapons.txt: volume, waves, and whether it takes the weapon's one channel (a new sound there cuts the last)
const W = 'sound/weapons/', s = (vol, ...w) => ({ vol, waves: w.map((x) => W + x + '.wav') }), on = (x) => ({ ...x, channel: true });
const primary = s(0.5, 'draw_primary'), secondary = s(0.5, 'draw_secondary'), draw3 = s(0.5, 'draw_melee'), swing = on(s(0.6, 'cbar_miss1')), metal = s(1, 'cbar_hit1', 'cbar_hit2');
const handHit = ['metal_hit_hand1', 'metal_hit_hand2', 'metal_hit_hand3'];
export const SOUNDS = {
  'weapon_scatter_gun.draw': secondary, 'weapon_pistol.draw': secondary, 'weapon_pistol.draw2': s(1, 'draw_pistol_engineer'), 'weapon_rpg.draw': on(primary),
  'weapon_shotgun.draw': secondary, 'weapon_shotgunpyro.draw': s(0.5, 'draw_shotgun_pyro'), 'weapon_flamethrower.draw': primary, 'weapon_grenadelauncher.draw': secondary,
  'weapon_minigun.draw': s(0.5, 'draw_minigun_heavy'), 'weapon_syringegun.draw': primary, 'weapon_medigun.draw': secondary, 'weapon_sniperrifle.draw': primary,
  'weapon_smg.draw': secondary, 'weapon_revolver.draw': secondary, 'weapon_sapper.draw': primary, 'weapon_sapper.drawswitch': s(1, 'draw_sapper_switch'),
  'weapon_pda.drawengineer': s(0.25, 'draw_pda_engineer'), 'weapon_pda.antennaeengineer': on(s(0.25, 'draw_pda_antennae')), 'weapon_pda.drawspy': s(0.25, 'draw_pda_spy'),
  'weapon_builder.switchengineer': on(s(0.74, 'draw_sapper_switch')),
  'weapon_bat.draw': s(0.5, 'bat_draw'), 'weapon_bat.drawswoosh1': s(0.45, 'bat_draw_swoosh1'), 'weapon_bat.drawswoosh2': s(0.45, 'bat_draw_swoosh2'), 'weapon_bat.drawcatch': on(s(1, 'metal_hit_hand1')),
  'weapon_bat.miss': swing, 'weapon_bat.hitworld': metal,
  'weapon_shovel.draw': s(1, 'draw_shovel_soldier'), 'weapon_shovel.miss': on(s(0.6, 'shovel_swing')), 'weapon_shovel.hitworld': metal,
  'weapon_fireaxe.draw': draw3, 'weapon_fireaxe.miss': swing, 'weapon_fireaxe.hitworld': metal,
  'weapon_bottle.draw': secondary, 'weapon_bottle.miss': swing, 'weapon_bottle.hitworld': s(1, 'bottle_hit1', 'bottle_hit2', 'bottle_hit3'),
  'weapon_fist.draw': draw3, 'weapon_fist.hithand': s(1, ...handHit), 'weapon_fist.miss': on(s(1, 'bat_draw_swoosh1', 'bat_draw_swoosh2')), 'weapon_fist.hitworld': s(1, 'fist_hit_world1', 'fist_hit_world2'),
  'weapon_wrench.draw': primary, 'weapon_wrench.draw2': s(1, 'draw_wrench_engineer'), 'weapon_wrench.hithand': s(0.1, ...handHit),
  'weapon_wrench.miss': on(s(0.6, 'wrench_swing')), 'weapon_wrench.hitworld': { ...s(0.5, 'wrench_hit_world'), pitch: [95, 105] },
  'weapon_scatter_gun.single': on(s(1, 'scatter_gun_shoot')), 'weapon_scatter_gun.empty': s(1, 'shotgun_empty'), 'weapon_scatter_gun.reload': s(1, 'scatter_gun_reload'),
  'weapon_shotgun.single': on(s(1, 'shotgun_shoot')), 'weapon_shotgun.empty': s(1, 'shotgun_empty'), 'weapon_shotgun.reload': s(1, 'shotgun_reload'),
  'weapon_shotgunengineer.cock_back': s(0.5, 'shotgun_cock_back'), 'weapon_shotgunengineer.cock_forward': s(0.5, 'shotgun_cock_forward'),
  'weapon_pistol.single': on(s(1, 'pistol_shoot')), 'weapon_pistol.clipempty': s(0.7, 'pistol/pistol_empty'), 'weapon_pistol.reloadscout': s(0.5, 'pistol_reload_scout'), 'weapon_pistol.clipin': s(0.35, 'pistol_clipin'),
  'weapon_smg.single': on(s(1, 'smg_shoot')), 'weapon_smg.clipempty': s(0.7, 'pistol/pistol_empty'), 'weapon_smg.clipout': s(0.35, 'smg_clip_out'), 'weapon_smg.clipin': s(0.35, 'smg_clip_in'),
  'weapon_revolver.single': on(s(1, 'revolver_shoot')), 'weapon_revolver.clipempty': s(0.7, 'pistol/pistol_empty'), 'weapon_revolver.reload1': s(1, 'revolver_reload_cylinder_open'), 'weapon_revolver.reload2': s(1, 'revolver_reload_cylinder_arm'), 'weapon_revolver.reload3': s(1, 'revolver_reload_cylinder_close'),
  'weapon_minigun.fire': s(1, 'minigun_shoot'), 'weapon_minigun.spin': s(1, 'minigun_spin'), 'weapon_minigun.windup': s(1, 'minigun_wind_up'), 'weapon_minigun.winddown': s(1, 'minigun_wind_down'), 'weapon_minigun.clipempty': s(1, 'minigun_empty'),
  'weapon_sniperrifle.single': on(s(1, 'sniper_shoot')), 'weapon_sniperrifle.clipempty': s(0.7, 'pistol/pistol_empty'), 'weapon_sniperrifle.boltback': s(0.45, 'sniper_bolt_forward'), 'weapon_sniperrifle.boltforward': s(0.45, 'sniper_bolt_back'),
  'weapon_rpg.single': on(s(1, 'rocket_shoot')), 'weapon_rpg.reload': s(1, 'rocket_reload'), 'baseexplosioneffect.sound': s(1, 'explode1', 'explode2', 'explode3'),
  'bounce.shrapnel': { waves: [1, 2, 3, 4, 5].map((i) => `sound/weapons/fx/rics/ric${i}.wav`), vol: 0.8, pitch: [90, 124] },
  'weapon_quakerpg.single': on(s(1, 'quake_rpg_fire_remastered')), 'weapon_quakerpg.reload': s(1, 'quake_rpg_reload_remastered'), 'weapon_quakerpg.draw': s(1, 'quake_ammo_pickup_remastered'), 'weapon_quakerpg.explode': s(1, 'quake_explosion_remastered'),
  'weapon_grenadelauncher.single': on(s(1, 'grenade_launcher_shoot')), 'weapon_grenadelauncher.drumstart': s(0.4, 'grenade_launcher_drum_start'), 'weapon_grenadelauncher.drumstop': s(0.4, 'grenade_launcher_drum_stop'),
  'weapon_grenadelauncher.drumopen': s(1, 'grenade_launcher_drum_open'), 'weapon_grenadelauncher.drumload': s(1, 'grenade_launcher_drum_load'), 'weapon_grenadelauncher.drumclose': s(1, 'grenade_launcher_drum_close'),
  'weapon_stickybomblauncher.single': on(s(1, 'stickybomblauncher_shoot')), 'weapon_stickybomblauncher.chargeup': on(s(1, 'stickybomblauncher_charge_up')), 'weapon_stickybomblauncher.modeswitch': on(s(1, 'stickybomblauncher_det')),
  'weapon_stickybomblauncher.boltback': s(0.45, 'stickybomblauncher_boltback'), 'weapon_stickybomblauncher.boltforward': s(0.45, 'stickybomblauncher_boltforward'), 'player.usedeny': { vol: 0.32, waves: ['sound/common/wpn_denyselect.wav'] },
  'weapon_grenade_pipebomb.explode': s(1, 'pipe_bomb1', 'pipe_bomb2', 'pipe_bomb3'), 'grenade.impacthard': s(1, 'grenade_impact', 'grenade_impact2', 'grenade_impact3'),
  'weapon_syringegun.single': on(s(1, 'syringegun_shoot')), 'weapon_syringegun.clipempty': s(0.7, 'pistol/pistol_empty'), 'weapon_syringegun.reload1': on(s(0.75, 'syringegun_reload_air1')), 'weapon_syringegun.reload2': s(0.5, 'syringegun_reload_glass2'), 'weapon_syringegun.reload3': s(0.75, 'syringegun_reload_air2'),
  'weapon_flamethrower.fire': s(1, 'flame_thrower_start'), 'weapon_flamethrower.fireloop': s(1, 'flame_thrower_loop'), 'weapon_flamethrower.winddown': s(1, 'flame_thrower_end'), 'weapon_flamethrower.pilotloop': s(0.25, 'flame_thrower_pilot'), 'weapon_flamethrower.airburstattack': { ...s(1, 'flame_thrower_airblast'), pitch: [95, 105] },
  'regenerate.touch': { vol: 1, waves: ['sound/items/regenerate.wav'] },
  'tfplayer.recharged': { vol: 1, waves: ['sound/player/recharged.wav'] },
  'weapon_bonesaw.miss': swing, 'weapon_bonesaw.hitworld': metal,
  'weapon_machete.draw': s(1, 'draw_machete_sniper'), 'weapon_machete.miss': on(s(0.6, 'machete_swing')), 'weapon_machete.hitworld': metal,
  'weapon_knife.draw': draw3, 'weapon_knife.open1': s(1, 'knife_open1'), 'weapon_knife.open5': s(1, 'knife_open5'), 'weapon_knife.open8': s(1, 'knife_open8'),
  'weapon_knife.miss': on(s(0.6, 'knife_swing')), 'weapon_knife.hitworld': s(1, 'blade_hitworld'),
};

// things breaking (game_sounds_physics.txt; entities.js names them), a bundle of their own
const ph = (d, ...n) => n.map((x) => `sound/${/^ambient/.test(d) ? d : 'physics/' + d}/${x}.wav`), n3 = (x, ...k) => k.map((i) => x + i);
export const BREAK_FILE = 'weapons/break.bin.gz';
export const BREAKS = {
  'breakable.glass': ph('glass', ...n3('glass_largesheet_break', 1, 2, 3)), 'breakable.crate': ph('wood', ...n3('wood_crate_break', 1, 2, 3, 4)),
  'breakable.metal': ph('metal', ...n3('metal_box_break', 1, 2)), 'breakable.matmetal': ph('metal', ...n3('metal_box_break', 1, 2)), 'breakable.flesh': ph('flesh', 'flesh_bloody_break'),
  'breakable.concrete': ph('concrete', ...n3('concrete_break', 2, 3)), 'breakable.matconcrete': ph('concrete', 'concrete_break2'), 'breakable.ceiling': ph('plaster', ...n3('ceilingtile_break', 1, 2)),
  'breakable.computer': ph('ambient/energy', ...n3('spark', 5, 6)), 'breakable.matwood': ph('wood', ...n3('wood_plank_break', 1, 2, 3, 4)), 'breakable.matglass': ph('glass', 'glass_cup_break1', 'glass_cup_break2', 'glass_bottle_break2'),
};

// ---------------------------------------------------------------- files
export const SHOTS_FILE = 'weapons/shots.bin.gz'; // the sounds of shooting and the pictures of the ammo count and the scope, for all classes
// what flies (projectiles.js) and its model
const wm = (n) => `models/weapons/w_models/w_${n}`;
export const FLYERS = { rocket: wm('rocket'), grenade: wm('grenade_grenadelauncher'), sticky: wm('stickybomb'), syringe: wm('syringe_proj'), ...Object.fromEntries(['shotgun', 'sniperrifle'].map((n) => ['shell_' + n, `models/weapons/shells/shell_${n}`])) }; // and spent shells
// the particle systems (particles.js) of what flies and goes off, by team where they differ: tf_fx_explosions.cpp, GetTrailParticleName of each
// the flamethrower's own bundle: its particles, their pictures, its sounds. Until it is in the bucket the flamethrower is only held
export const FLAME_FILE = 'weapons/flame.bin.gz', FLAME_PCF = 'particles/flamethrower.pcf', PILOT = C + 'c_flamethrower/c_flamethrower_pilotlight', FLAME_FX = { fire: 'new_flame', wet: 'flamethrower_underwater', blast: 'pyro_blast' };
export const FX_MORE = 'particles/water.pcf', SPLASH = ['water_bulletsplash01', 'water_bulletsplash01_minigun']; // where bullets go into water; not in older bundles
export const FX_FILES = ['explosion', 'rockettrail', 'stickybomb', 'nailtrails', 'muzzle_flash', 'bullet_tracers', 'shellejection'].map((n) => `particles/${n}.pcf`);
const team = (n) => [`${n}_red`, `${n}_blue`];
export const TRAILS = { rocket: ['rockettrail', 'rockettrail'], grenade: team('pipebombtrail'), sticky: team('stickybombtrail'), syringe: team('nailtrails_medic') };
export const READY = team('stickybomb_pulse'); // a sticky that can go off now
export const TRAIL_WET = 'rockettrail_underwater', BOOMS = { wall: 'ExplosionCore_Wall', air: 'ExplosionCore_MidAir', wet: 'ExplosionCore_MidAir_underwater', wetWall: 'ExplosionCore_Wall_underwater' };
// by class and weapon key (tf_weapon_*.ctx MuzzleFlashParticleEffect, TracerEffect): what flashes at the muzzle, what a bullet leaves in the air, one bullet in so many
// (FX_FireBullets: 2, the minigun the usual 4). brass: the shell that comes out when the motion says so (event 6002; pistols have none), for the minigun a stream of them.
// A rocket launcher shows nothing in the first person, a sniper's bullet leaves nothing
const flash = (muzzle, tracer = null, every = 2) => ({ muzzle, tracer: tracer && team(tracer), every }), SG = { ...flash('muzzle_shotgun', 'bullet_shotgun_tracer01'), brass: 'shell_shotgun' }, PS = flash('muzzle_pistol', 'bullet_pistol_tracer01');
export const FLASH = { scout: { 1: { ...flash('muzzle_scattergun', 'bullet_scattergun_tracer01'), brass: 'shell_shotgun' }, 2: PS }, soldier: { 2: SG }, pyro: { 1: { flame: true }, 2: SG }, demoman: { 1: flash('muzzle_grenadelauncher'), 2: flash('muzzle_pipelauncher') },
  heavy: { 1: { ...flash('muzzle_minigun_constant', 'bullet_tracer01', 4), constant: true, stream: 'eject_minigunbrass' }, 2: SG }, engineer: { 1: SG, 2: PS }, medic: { 1: flash('muzzle_syringe') }, sniper: { 1: { ...flash('muzzle_sniperrifle'), brass: 'shell_sniperrifle' }, 2: flash('muzzle_smg', 'bullet_pistol_tracer01') }, spy: { 1: flash('muzzle_revolver', 'bullet_pistol_tracer01') } };
export const FX_USED = [...Object.values(FLASH).flatMap((c) => Object.values(c).filter((x) => x.muzzle).flatMap((x) => [x.muzzle, ...(x.tracer || []), ...(x.stream ? [x.stream] : [])])), ...Object.values(TRAILS).flat(), ...READY, TRAIL_WET, ...Object.values(BOOMS)];
export const DOT_FILES = ['red', 'blue'].map((c) => `materials/effects/sniperdot_${c}.vtf`); // a sniper's dot, by team
// Two bundles per class in the bucket: 'melee' (arms, motions, the melee weapon: all a phone needs) and 'guns'.
export const bundleFile = (cls, part) => `weapons/${cls}-${part}.bin.gz`;
const slotsOf = (cls, part) => part === 'original' ? [HANDS[cls].original] : HANDS[cls].slots.filter((w) => part === 'melee' ? w.melee : !w.melee);
const mdlSet = (m) => [m + '.mdl', m + '.vvd', m + '.dx90.vtx'];
const armsOf = (cls) => `${C}c_${HANDS[cls].arms}_arms`, animsOf = (cls) => `${C}c_${HANDS[cls].arms}_animations.mdl`;
const used = (cls) => { // the motions a class needs out of the hundred in its file
  const ok = new Set([...HANDS[cls].slots, ...(HANDS[cls].original ? [HANDS[cls].original] : [])].filter((w) => !w.whole).flatMap((w) => ['draw', 'idle', 'idle_tap', ...((GUNS[cls] || {})[w.key] ? ['fire', 'alt_fire', 'reload', 'reload_start', 'reload_loop', 'reload_end', 'spool_up', 'spool_idle', 'spool_down', 'autofire', 'reload_finish'] : []), ...(w.melee ? ['swing_a', 'swing_b', 'stab_a', 'stab_b', 'stab_c', 'swing_left', 'swing_right'] : [])].map((n) => w.pre + n)));
  return (n) => ok.has(n);
};
const slash = (p) => String(p).toLowerCase().replace(/\\/g, '/').replace(/\.vtf$/, '');
export const TEX_KEYS = ['$basetexture', '$bumpmap', '$phongexponenttexture', '$lightwarptexture', '$phongwarptexture'];
export function readMaterial(bytes) {
  const root = parseKeyValues(new TextDecoder('latin1').decode(bytes)).children[0], kv = {};
  for (const [k, v] of root.pairs) kv[k.toLowerCase()] = v;
  const all = { ...kv }; for (const c of root.children) if (/^>=?dx[89]\d$/.test(c.name)) Object.assign(all, c.kv);
  kv.env = envOf(envKeys(all), root.name, (t) => slash(t).replace(/^\/+/, ''));
  return kv;
}
/** every file of a bundle, through read(path) -> bytes | null (the game's VPKs, or the bundle itself) */
export async function collect(cls, part, read) {
  const files = new Map(), get = async (p) => { if (!files.has(p)) { const b = await read(p); if (b) files.set(p, b); } return files.get(p); };
  const models = [...(part === 'melee' ? [armsOf(cls)] : []), ...slotsOf(cls, part).map((w) => w.model || w.whole).filter(Boolean)];
  if (part === 'melee') await get(animsOf(cls));
  for (const m of models) {
    for (const f of mdlSet(m)) if (!await get(f)) throw new Error('missing ' + f);
    for (const mat of modelMaterials(files.get(m + '.mdl'))) {
      if (/_gold$/.test(mat)) continue;
      const v = await get(`materials/${mat}.vmt`); if (!v) continue;
      const kv = readMaterial(v);
      for (const k of TEX_KEYS) if (kv[k] && /[\\/]/.test(kv[k])) await get(`materials/${slash(kv[k])}.vtf`);
    }
  }
  const names = new Set(slotsOf(cls, part).filter((w) => w.melee).flatMap((w) => [`weapon_${w.melee.snd}.miss`, `weapon_${w.melee.snd}.hitworld`]));
  const evs = part === 'melee' ? parseAnimations(files.get(animsOf(cls)), () => false).seqs.filter((q) => used(cls)(q.name)).flatMap((q) => q.events) : [];
  for (const [, n] of evs) names.add(n);
  if (part === 'original') for (const n of ['single', 'reload', 'draw', 'explode']) names.add('weapon_quakerpg.' + n);
  if (cls === 'spy') names.add('weapon_pda.drawspy');
  for (const n of names) for (const w of (SOUNDS[n] || { waves: [] }).waves) await get(w);
  return files;
}

// ---------------------------------------------------------------- models
const num = (v, d) => { const x = parseFloat(v); return Number.isFinite(x) ? x : d; };
const vec = (v, d) => { const a = (String(v || '').match(/-?\d*\.?\d+/g) || []).map(Number); return a.length > 2 ? a.slice(0, 3) : d; };
/** one model with its materials and decoded textures; anim: only its bones matter */
export const texturesOf = (kv) => TEX_KEYS.filter((k) => kv[k] && /[\\/]/.test(kv[k])).map((k) => `materials/${slash(kv[k])}.vtf`);
/** a model's attachment of that name: { bone, m: 3x4 in that bone's space }, or null */
export function spotOf(u8, wanted) {
  const d = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), n = d.getInt32(240, true), at = d.getInt32(244, true);
  for (let i = 0; i < n; i++) { const p = at + i * 92; let s = p + d.getInt32(p, true), name = ''; while (u8[s]) name += String.fromCharCode(u8[s++]); if (name.toLowerCase() === wanted) return { bone: d.getInt32(p + 8, true), m: Array.from({ length: 12 }, (_, k) => d.getFloat32(p + 12 + k * 4, true)) }; }
  return null;
}
export function buildModel(path, files, tex, held = true) { // held: its bones follow the arms'; otherwise it stands as it was made
  const m = parseModel(...mdlSet(path).map((f) => files.get(f)), 0, held ? () => /v_pda_spy/.test(path) : null); // the others move with the arms' motions
  const materials = m.textures.map((t) => {
    const kv = [...(m.cdtextures.length ? m.cdtextures : ['']), ''].map((cd) => files.get(`materials/${(cd + t).replace(/^\/+/, '')}.vmt`)).filter(Boolean).map(readMaterial)[0];
    if (!kv) return { tex: -1, name: t };
    const at = (k) => (kv[k] && /[\\/]/.test(kv[k]) ? tex(`materials/${slash(kv[k])}.vtf`) : -1);
    const flag = (k) => num(kv[k], 0) !== 0;
    return { name: t, env: kv.env && kv.env.cube === 'env_cubemap' ? kv.env : null, tex: at('$basetexture'), tex2: at('$texture2'), bump: at('$bumpmap'), exponentTex: at('$phongexponenttexture'), warp: at('$lightwarptexture'), phongWarp: at('$phongwarptexture'),
      translucent: flag('$translucent'), alphatest: flag('$alphatest'), additive: flag('$additive'), nocull: flag('$nocull'),
      phong: flag('$phong'), halflambert: flag('$halflambert') || (flag('$phong') && !flag('$phongdisablehalflambert')), albedoBoost: num(kv.$phongalbedoboost, 0), phongTint: vec(kv.$phongtint, [1, 1, 1]), exponent: num(kv.$phongexponent, kv.$phongexponenttexture ? -1 : 5), exponentFactor: num(kv.$phongexponentfactor, 0), boost: num(kv.$phongboost, 1),
      fresnel: vec(kv.$phongfresnelranges, [0, 0.5, 1]), maskInBase: flag('$basemapalphaphongmask'), invertMask: flag('$invertphongmask'), albedoTint: flag('$phongalbedotint'),
      rim: flag('$rimlight'), rimExponent: num(kv.$rimlightexponent, 4), rimBoost: num(kv.$rimlightboost, 1), rimMask: flag('$rimmask') };
  });
  return { name: path, muzzle: spotOf(files.get(path + '.mdl'), 'muzzle'), brass: spotOf(files.get(path + '.mdl'), 'eject_brass'), meshes: m.meshes, skins: m.skins, materials, anim: m.anim, bones: m.anim ? m.anim.bones : [] };
}
/** path -> which of the set's decoded textures it is, decoded the first time */
export const texturePath = (set) => (p) => {
  if (!set.texAt.has(p)) { const b = set.files.get(p), t = b && decodeVtf(b, 1024); set.texAt.set(p, t ? set.textures.push(t) - 1 : -1); }
  return set.texAt.get(p);
};
/** the files of one or both bundles of a class -> what app.js draws. set: the class's earlier build, to add to */
export function build(cls, part, files, set) {
  set = set || { cls, slots: [], textures: [], files: new Map(), texAt: new Map() };
  for (const [p, b] of files) set.files.set(p, b);
  const tex = texturePath(set);
  if (part === 'melee') {
    set.anims = parseAnimations(files.get(animsOf(cls)), used(cls));
    set.arms = buildModel(armsOf(cls), files, tex);
    set.boneAt = new Map(set.anims.bones.map((b, i) => [b.name, i]));
  }
  if (part === 'original') { set.slots = set.slots.filter((w) => w.key !== 1); set.original = true; } // in place of the usual launcher
  for (const w of slotsOf(cls, part)) set.slots.push({ ...w, model: w.model || w.whole ? buildModel(w.model || w.whole, set.files, tex) : null });
  set.slots.sort((a, b) => a.key - b.key);
  return set;
}

// ---------------------------------------------------------------- what the hands do
const SWITCH = 0.5, DRAW_RATE = 0.67 / SWITCH; // weapons are ready half a second after a switch; the motion is hurried to match
const FADE = 0.2, REACH = 48, BOX = [18, 18, 18];
const spline = (x) => x * x * (3 - 2 * x);
const MOTION = { pull: 'autofire', reload_end: 'reload_finish' }; // called otherwise by some
export class Hands {
  /** set: build()'s; key: the weapon to start with; own: what the class carries (guns.js Ammo); does: { shoot, punch, zoom, jumping } for its guns */
  constructor(set, key, own = null, does = null) {
    this.set = set; this.guns = {}; this.gun = null; this.ticks = 0;
    const play = (n) => { const i = this.find(n === 'idle' ? [this.weapon.pre + 'idle', this.weapon.pre + 'idle_tap'] : [this.weapon.pre + n, ...(MOTION[n] ? [this.weapon.pre + MOTION[n]] : [])]); if (i < 0) return 0; this.play(i, this.t); return seqDuration(this.anims, i); };
    if (own && does) for (const [k, spec] of Object.entries(GUNS[set.cls] || {})) if ((!spec.launch && spec.kind !== 'flame') || does.has(spec.launch || 'flame')) this.guns[k] = new Gun(set.original && k === '1' ? ORIGINAL : spec, k, own, { ...does, play, sound: (n) => this.events.push(n), loop: (n) => this.events.push({ loop: n }) });
    this.events = []; this.fades = []; this.next = 0; this.t = 0; this.draw(key, 0); }
  get anims() { return this.weapon.whole ? this.weapon.model.anim : this.set.anims; }
  find(names) { const q = this.anims.seqs.map((x, i) => [x, i]).filter(([x]) => names.includes(x.name)); return q.length ? q[Math.floor(Math.random() * q.length)][1] : -1; }
  play(si, now, rate = 1) {
    const q = this.anims.seqs[si]; if (!q) return;
    // the motion before fades out over 0.2 s, unless the new one is marked to snap in
    if (q.snap || this.seq === undefined || this.from !== this.anims) this.fades = []; else this.fades.push({ seq: this.seq, at: this.at, rate: this.rate, since: now, len: Math.min(this.anims.seqs[this.seq].fadeOut ?? FADE, q.fadeIn ?? FADE) || 0.001 }); // the shorter of what the two motions say
    this.from = this.anims; this.seq = si; this.at = now; this.rate = rate; this.heard = -1;
    this.idleAt = now + seqDuration(this.anims, si);
  }
  /** draws a weapon, also the one already in hand (the viewer's own: the game ignores that key) */
  draw(key, now) {
    if (this.gun) { if (this.gun.stuck) return; this.gun.holster(); }
    const w = this.set.slots.find((x) => x.key === key) || this.set.slots.find((x) => x.melee);
    this.weapon = w; this.key = w.key; this.smack = 0;
    this.play(this.find([w.pre + 'draw']), now, DRAW_RATE);
    if (w.whole) this.events.push('weapon_pda.drawspy');
    if (this.set.original && w.key === 1) this.events.push('weapon_quakerpg.draw');
    this.next = Math.max(this.next, now + SWITCH);
    this.gun = this.guns[w.key] || null; if (this.gun) this.gun.draw(now, now + SWITCH, (this.idleAt - now) / DRAW_RATE);
  }
  /** the next weapon (step 1 or -1), round the end */
  step(step, now) { const l = this.set.slots, i = l.indexOf(this.weapon); if (l.length > 1) this.draw(l[(i + step + l.length) % l.length].key, now); }
  /** one tick of the game for the gun in hand, after the player has moved in it (app.js step) */
  tick(a, b, r) { this.ticks++; if (this.gun) { this.t = this.ticks * TICK; this.gun.tick(this.t, { attack: a, attack2: b, reload: r }); } }
  /** a, b: the mouse buttons; hit(reach, box): what is solid that far ahead, or null */
  update(now, a, b, hit) {
    this.t = now;
    // sounds written into the motion
    const q = this.anims.seqs[this.seq], len = seqDuration(this.anims, this.seq), cyc = len ? (now - this.at) * this.rate / len : 1;
    for (const [at, name] of (q && q.events) || []) if (at > this.heard && at <= cyc) this.events.push(name);
    this.heard = Math.max(this.heard, cyc);
    const m = this.weapon.melee;
    if (this.smack && now > this.smack) { this.smack = 0; this.land(hit); }
    if (m && now >= this.next && (a || (b && m.fists))) {
      this.play(this.find(m.fists ? [this.weapon.pre + (a ? 'swing_left' : 'swing_right')] : ['swing_a', 'swing_b', 'stab_a', 'stab_b', 'stab_c'].map((n) => this.weapon.pre + n)), now);
      this.next = this.idleAt = now + m.every;
      this.events.push(`weapon_${m.snd}.miss`);
      if (m.smack) this.smack = now + m.smack; else this.land(hit); // the spy's knife lands at once
    }
    if (now > this.idleAt && !this.gun) this.play(this.find([this.weapon.pre + 'idle', this.weapon.pre + 'idle_tap']), now);
    this.fades = this.fades.filter((f) => now - f.since < FADE);
  }
  land(hit) {
    const met = hit(REACH, null) || hit(REACH, BOX), m = this.weapon.melee; if (!met) return;
    this.events.push(`weapon_${m.snd}.hitworld`); this.struck = { hit: met, damage: m.damage, type: 'club' }; // what app.js hurts
  }
  // how far the minigun's barrel has turned: up to 20 radians a second, a tenth more or less every tick
  barrel(now) {
    const B = this.turn = this.turn || { v: 0, a: 0, at: now, n: this.ticks }, to = this.gun.state === 'idle' ? 0 : 20;
    for (; B.n < this.ticks; B.n++) B.v += Math.max(-0.1, Math.min(0.1, to - B.v));
    B.a = (B.a + B.v * Math.min(0.1, now - B.at)) % (Math.PI * 2); B.at = now; return B.a;
  }
  /** skinning matrices now: { arms, weapon } (weapon's bones of the same name follow the hands') */
  pose() {
    const A = this.anims, now = this.t; let l = localPose(A, this.seq, (now - this.at) * this.rate);
    for (const f of this.fades) l = blendPose(l, localPose(A, f.seq, (now - f.at) * f.rate), spline(Math.max(0, 1 - (now - f.since) / f.len)));
    const world = worldPose(A.bones, l);
    if (this.weapon.whole) return { arms: null, weapon: skinPose(A.bones, world) };
    const at = (bone) => { const i = this.set.boneAt.get(bone.name); return i === undefined ? null : [world, i * 12]; };
    const arms = this.set.arms.bones, w = this.weapon.model, rest = (bones) => { const r = new Float32Array(bones.length * 7); bones.forEach((x, i) => { r.set(x.pos, i * 7); r.set(x.quat, i * 7 + 3); }); return r; };
    let own = w && w.bones.length ? rest(w.bones) : null;
    if (own && this.gun && this.gun.spec.kind === 'minigun') { const i = w.bones.findIndex((x) => x.name === 'barrel'); if (i >= 0) { const h = this.barrel(now) / 2; own.set([0, 0, Math.sin(h), Math.cos(h)], i * 7 + 3); } } // turned by hand (CTFMinigun::StandardBlendingRules)
    return { arms: skinPose(arms, worldPose(arms, rest(arms), at)), weapon: own ? skinPose(w.bones, worldPose(w.bones, own, at)) : null };
  }
}
