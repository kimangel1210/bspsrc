// CS:GO's hands and knife, for the same drawing as TF2's weapons (app.js ARMS). The knife's motions are a file of their own; gloves and sleeves
// are two models that follow it bone by bone. What a map's teams wear is the game's (gamemodes.txt: arms); which glove goes with which sleeve is
// read off the older arms models, that had both in one. When a swing may follow and how far it reaches is not public. Counter-Strike: Source's
// (viewmodel.js). The times agree with a count in the game, a button held for 10 s: 25 slashes and 11 stabs in the air, 20-21 and 10 at a wall. Reach and damage are presumed. Pure JavaScript; built into bundles by tools/csgo/handpack.mjs.
import { parseAnimations, modelMaterials } from './mdl.js';
import { localPose, blendPose, worldPose, skinPose, seqDuration } from './anim.js';
import { buildModel, readMaterial, TEX_KEYS, texturePath, texturesOf } from './weapons.js';

const W = 'models/weapons/', A = W + 'v_models/arms/', K = (s) => 'sound/weapons/knife/' + s + '.wav';
const full = 'glove_fullfinger/v_glove_fullfinger', knuckle = 'glove_hardknuckle/v_glove_hardknuckle';
export const WEAR = {
  phoenix: [full], leet: ['glove_fingerless/v_glove_fingerless'], separatist: [full, 'separatist/v_sleeve_separatist'], balkan: [full, 'balkan/v_sleeve_balkan'], professional: [full, 'professional/v_sleeve_professional'],
  anarchist: ['anarchist/v_glove_anarchist'], pirate: ['bare/v_bare_hands', 'pirate/v_pirate_watch'],
  gign: [knuckle + '_blue', 'gign/v_sleeve_gign'], sas: [knuckle + '_blue', 'sas/v_sleeve_sas'], fbi: [knuckle + '_blue', 'fbi/v_sleeve_fbi'], swat: [knuckle + '_blue', 'swat/v_sleeve_swat'],
  gsg9: [knuckle + '_black', 'gsg9/v_sleeve_gsg9'], st6: [knuckle, 'st6/v_sleeve_st6'], idf: [knuckle, 'idf/v_sleeve_idf'],
};
const TEAMS = `separatist gign cs_italy de_coast|anarchist fbi cs_museum cs_office|phoenix fbi ar_lunacy cs_assault cs_militia de_boyard de_chalice de_nuke de_shortnuke de_rails de_lite de_guard de_zoo gd_lunacy|phoenix st6 cs_insertion de_aztec de_canals de_lake de_mist de_ruins dz_blacksite dz_ember dz_sirocco dz_vineyard gd_lake|balkan st6 de_train de_empire|leet idf de_dust de_dust2 de_shortdust|separatist sas de_inferno de_ali|leet sas de_mirage de_bazaar de_overgrown|professional fbi cs_agency de_vertigo cs_downtown de_breach de_studio|phoenix gsg9 ar_baggage de_overpass de_austria|phoenix gign de_cache de_cbble de_santorini gd_cbble|professional swat ar_dizzy de_bank de_safehouse gd_bank gd_dizzy gd_rialto|pirate gign ar_shoots de_stmarc de_sugarcane gd_sugarcane|leet gign de_ancient de_anubis de_biome de_tuscan|balkan gsg9 ar_monastery|balkan sas de_castle de_shorttrain|phoenix sas de_subzero de_season`
  .split('|').flatMap((l) => { const [t, ct, ...m] = l.split(' '); return m.map((x) => [x, [t, ct]]); });
const ON = new Map(TEAMS);
/** who a player is on a map: 'knife-ct:gign'; team 3 is the counter-terrorists. A map the game does not know: phoenix and sas */
export const whoOf = (map, team) => { const w = ON.get(map) || ['phoenix', 'sas']; return team === 3 ? 'ct:' + w[1] : 't:' + w[0]; };
export const HANDS = new Proxy({}, { get: () => true });
export const PARTS = ['knife', 'arms'];
export const bundleFile = (who, part) => `hands/${part === 'knife' ? 'knife-' + who.split(':')[0] : who.split(':')[1]}.bin.gz`;
const knifeOf = (who) => `${W}v_knife_default_${who.split(':')[0]}`, motionOf = (who) => `${W}v_${who.split(':')[0]}_knife_anim`;
const MOTIONS = new Set(['draw', 'idle1', 'idle2', 'light_miss1', 'light_miss2', 'light_hit1', 'light_hit2', 'heavy_miss1', 'heavy_hit1']); // the others are for hitting somebody
// game_sounds_weapons.txt, Weapon_Knife.*
export const SOUNDS = {
  deploy: { vol: 0.1, waves: [K('knife_deploy1')], channel: true }, slash: { vol: [0.1, 0.6], pitch: [97, 105], waves: [K('knife_slash1'), K('knife_slash2')], channel: true },
  wall: { vol: 0.6, waves: [1, 2, 3, 4, 5].map((i) => K('knife_hit_0' + i)) },
};
/** every file of a bundle, through read(path) -> bytes | null */
export async function collect(who, part, read) {
  const files = new Map(), get = async (p) => { if (!files.has(p)) { const b = await read(p); if (b) files.set(p, b); } return files.get(p); };
  if (part === 'knife') { for (const e of ['.mdl', '.ani']) if (!await get(motionOf(who) + e)) throw new Error('missing ' + motionOf(who) + e); for (const s of Object.values(SOUNDS)) for (const w of s.waves) await get(w); }
  for (const m of part === 'knife' ? [knifeOf(who)] : WEAR[who.split(':')[1]].map((x) => A + x)) {
    for (const e of ['.mdl', '.vvd', '.dx90.vtx']) if (!await get(m + e)) throw new Error('missing ' + m + e);
    for (const mat of modelMaterials(files.get(m + '.mdl'))) { if (/bare_arm_(?!133)/.test(mat)) continue; const v = await get(`materials/${mat}.vmt`); if (v) for (const t of texturesOf(readMaterial(v))) await get(t); }
  }
  return files;
}
/** both bundles -> what app.js draws */
export function build(who, part, files, set) {
  set = set || { cls: who, slots: [], textures: [], files: new Map(), texAt: new Map(), arms: null, wear: [] };
  for (const [p, b] of files) set.files.set(p, b);
  const tex = texturePath(set);
  if (part === 'knife') {
    set.anims = parseAnimations(files.get(motionOf(who) + '.mdl'), (n) => MOTIONS.has(n), files.get(motionOf(who) + '.ani')); set.boneAt = new Map(set.anims.bones.map((b, i) => [b.name, i]));
    set.slots.push({ key: 3, melee: true, model: buildModel(knifeOf(who), set.files, tex, true) });
  } else set.wear = WEAR[who.split(':')[1]].map((x) => buildModel(A + x, set.files, tex, true));
  return set;
}

const SLASH = { reach: 48, miss: 0.4, hit: 0.5, damage: 20 }, STAB = { reach: 32, miss: 1.0, hit: 1.1, damage: 65 }, BOX = [16, 16, 18], FADE = 0.2;
export class Hands {
  constructor(set) { this.set = set; this.key = 3; this.weapon = set.slots[0]; this.events = []; this.fades = []; this.next = 0; this.t = 0; this.side = 0; this.draw(3, 0); }
  play(name, now) {
    const A = this.set.anims, si = A.seqs.findIndex((s) => s.name === name), q = A.seqs[si]; if (!q) return;
    if (q.snap || this.seq === undefined) this.fades = []; else this.fades.push({ seq: this.seq, at: this.at, since: now }); // marked to snap in, or faded
    this.seq = si; this.at = now; this.idleAt = now + seqDuration(A, si);
  }
  draw(key, now) { this.play('draw', now); this.next = now + seqDuration(this.set.anims, this.seq); this.events.push('deploy'); }
  step() {}
  /** a, b: the mouse buttons; hit(reach, box): what a swing that far meets, or null */
  update(now, a, b, hit) {
    this.t = now;
    if (now >= this.next && (a || b)) {
      const s = a ? SLASH : STAB, met = hit(s.reach, null) || hit(s.reach, BOX), kind = met ? 'hit' : 'miss';
      if (a) { this.side ^= 1; this.play(`light_${kind}${2 - this.side}`, now); } else this.play(`heavy_${kind}1`, now);
      const quick = now < this.next + 0.4; this.next = now + (met ? s.hit : s.miss); if (!met || !met.stand) this.events.push(met ? 'wall' : 'slash'); // a body has its own sound
      if (met) this.struck = { hit: met, damage: s.damage, type: 'bullet', stab: !a, quick };
    }
    if (now > this.idleAt) this.play(Math.random() < 0.75 ? 'idle1' : 'idle2', now); // the weights in the file: 3 to 1
    this.fades = this.fades.filter((f) => now - f.since < FADE);
  }
  /** [model, its skinning matrices] of everything in view */
  pose() {
    const A = this.set.anims, now = this.t; let l = localPose(A, this.seq, now - this.at);
    for (const f of this.fades) { const x = 1 - (now - f.since) / FADE; l = blendPose(l, localPose(A, f.seq, now - f.at), x * x * (3 - 2 * x)); }
    const world = worldPose(A.bones, l), given = (bone) => { const i = this.set.boneAt.get(bone.name); return i === undefined ? null : [world, i * 12]; };
    const rest = (bones) => { const r = new Float32Array(bones.length * 7); bones.forEach((x, i) => { r.set(x.pos, i * 7); r.set(x.quat, i * 7 + 3); }); return r; };
    return { parts: [this.weapon.model, ...this.set.wear].map((m) => [m, skinPose(m.bones, worldPose(m.bones, rest(m.bones), given))]) };
  }
}
