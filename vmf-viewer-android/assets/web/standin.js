// A stand-in: a player's model in the pose of the one who set it up, to shoot at. How motions are laid over each other, blended by where one aims and how
// hands and feet are held in place follows the public bone_setup.cpp; which motions a player stands in, the game's names for them. Pure JavaScript.
import { parseAnimations, decodeFrame, trackValue, eulerQuat } from './mdl.js';
import { worldPose, blendPose } from './anim.js';
const DELTA = 4, POST = 0x10, AL_LOCAL = 0x1000;
const cstr = (u, o) => { let e = o; while (u[e]) e++; return new TextDecoder('latin1').decode(u.subarray(o, e)); };
const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const norm = (q) => { const l = Math.hypot(...q) || 1; return q.map((x) => x / l); };
const part = (q, s) => { if (s >= 1) return q; const w = Math.min(1, Math.max(-1, q[3])), a = Math.acos(Math.abs(w)), n = Math.hypot(q[0], q[1], q[2]); if (n < 1e-6) return [0, 0, 0, 1]; const k = Math.sin(a * s) / n * (w < 0 ? -1 : 1); return [q[0] * k, q[1] * k, q[2] * k, Math.cos(a * s)]; }; // so much of a turn
const sub = (a, b) => a.map((x, k) => x - b[k]), add = (a, b, s = 1) => a.map((x, k) => x + b[k] * s), dot = (a, b) => a.reduce((n, x, k) => n + x * b[k], 0), len = (a) => Math.hypot(...a), unit = (a) => { const l = len(a) || 1; return a.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const col = (W, b, c) => [W[b * 12 + c], W[b * 12 + 4 + c], W[b * 12 + 8 + c]], setCol = (W, b, c, v) => { for (let k = 0; k < 3; k++) W[b * 12 + k * 4 + c] = v[k]; };
const turnOf = (W, b) => { // a matrix's turn as a quaternion
  const m = (r, c) => W[b * 12 + r * 4 + c], t = m(0, 0) + m(1, 1) + m(2, 2); if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(m(2, 1) - m(1, 2)) / s, (m(0, 2) - m(2, 0)) / s, (m(1, 0) - m(0, 1)) / s, s / 4]; }
  const i = m(0, 0) > m(1, 1) && m(0, 0) > m(2, 2) ? 0 : m(1, 1) > m(2, 2) ? 1 : 2, j = (i + 1) % 3, k = (i + 2) % 3, s = Math.sqrt(1 + m(i, i) - m(j, j) - m(k, k)) * 2, q = [0, 0, 0, 0]; q[i] = s / 4; q[j] = (m(j, i) + m(i, j)) / s; q[k] = (m(k, i) + m(i, k)) / s; q[3] = (m(k, j) - m(j, k)) / s; return q;
};
const setTurn = (W, b, [x, y, z, w]) => { setCol(W, b, 0, [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)]); setCol(W, b, 1, [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)]); setCol(W, b, 2, [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]); };
const turn = (q, v) => { const u = [q[0], q[1], q[2]], t = cross(u, v).map((x) => x * 2); return add(add(v, t, q[3]), cross(u, t)); };
/** a player's skeleton and motions: the model's own file and those it names (mdl.js cannot blend) */
export class Rig {
  constructor(main, others) {
    this.bones = parseAnimations(main, () => false).bones; this.at = new Map(this.bones.map((b, i) => [b.name, i])); this.seqs = new Map();
    for (const u of [main, ...others]) this._read(u); this.boxes = this._boxes(main);
  }
  _read(u) {
    const m = new DataView(u.buffer, u.byteOffset, u.byteLength), i32 = (o) => m.getInt32(o, true), f32 = (o) => m.getFloat32(o, true), i16 = (o) => m.getInt16(o, true), bones = parseAnimations(u, () => false).bones, map = bones.map((b) => this.at.get(b.name) ?? -1), at = i32(192), n = i32(188), vec = (o) => [f32(o), f32(o + 4), f32(o + 8)];
    const poses = Array.from({ length: i32(300) }, (_, k) => { const o = i32(304) + k * 20; return cstr(u, o + i32(o)).toLowerCase(); }), name = (k) => cstr(u, at + k * 212 + i32(at + k * 212 + 4)).toLowerCase();
    const F = { m, u, i32, bones, map, chains: Array.from({ length: i32(284) }, (_, k) => { const o = i32(288) + k * 16, l = o + i32(o + 12); return { name: cstr(u, o + i32(o)).toLowerCase(), links: [0, 1, 2].map((j) => map[i32(l + j * 28)]), knee: vec(l + 4) }; }) };
    for (let k = 0; k < n; k++) {
      const o = at + k * 212, W = o + i32(o + 156), g = [i32(o + 68), i32(o + 72)], S = { F, name: name(k), flags: i32(o + 12), size: g, anims: Array.from({ length: g[0] * g[1] }, (_, j) => i32(184) + i16(o + i32(o + 60) + j * 2) * 100), by: [0, 1].map((j) => ({ pose: poses[i32(o + 76 + j * 4)], from: f32(o + 84 + j * 4), to: f32(o + 92 + j * 4) })), weights: bones.map((_, j) => f32(W + j * 4)) };
      S.layers = Array.from({ length: i32(o + 148) }, (_, j) => { const p = o + i32(o + 152) + j * 24; return { name: name(i16(p)), flags: i32(p + 4) }; }); S.locks = Array.from({ length: i32(o + 164) }, (_, j) => { const p = o + i32(o + 168) + j * 32; return { chain: F.chains[i32(p)], pos: f32(p + 4), turn: f32(p + 8) }; });
      if (!this.seqs.has(S.name)) this.seqs.set(S.name, S);
    }
  }
  /** what a shot can meet: boxes that hang on bones, by group: 1 head, 2 chest, 3 stomach, 4 and 5 arms, 6 and 7 legs */
  _boxes(u) {
    const m = new DataView(u.buffer, u.byteOffset, u.byteLength), i32 = (o) => m.getInt32(o, true), f32 = (o) => m.getFloat32(o, true), s = i32(176);
    return Array.from({ length: i32(s + 4) }, (_, k) => { const o = s + i32(s + 8) + k * 68, v = (p) => [f32(p), f32(p + 4), f32(p + 8)]; return { bone: i32(o), group: i32(o + 4), min: v(o + 8), max: v(o + 20) }; });
  }
  // one motion's bones at a point of it, as this skeleton has them (CalcAnimation)
  _frame(S, a, cycle) {
    const { m, u, i32, bones } = S.F, still = !!(i32(a + 12) & DELTA), frames = Math.max(1, i32(a + 16)), fr = Math.round(cycle * (frames - 1)), sec = i32(a + 84), si = i32(a + 80); let base = a + i32(a + 56), local = fr;
    if (sec > 0 && si) { const k = Math.floor(fr / sec); base = a + i32(a + si + k * 8 + 4); local = fr - k * sec; }
    const d = new Float32Array(bones.length * 7); decodeFrame(m, u, base, local, bones, d, 0, still); return d;
  }
  // blended between up to four of them by the poses (CalcPoseSingle, Studio_LocalPoseParameter)
  _single(S, cycle, poses) {
    const w = S.by.map((b, j) => { const n = S.size[j]; if (n < 2 || !b.pose) return [0, 0]; const x = Math.min(1, Math.max(0, ((poses[b.pose] || 0) - b.from) / (b.to - b.from))) * (n - 1), i = Math.min(n - 2, Math.floor(x)); return [i, x - i]; });
    const at = (i, j) => this._frame(S, S.anims[Math.min(i, S.size[0] - 1) + Math.min(j, S.size[1] - 1) * S.size[0]], cycle), row = (j) => (w[0][1] > 0 ? blendPose(at(w[0][0], j), at(w[0][0] + 1, j), w[0][1]) : at(w[0][0], j));
    return w[1][1] > 0 ? blendPose(row(w[1][0]), row(w[1][0] + 1), w[1][1]) : row(w[1][0]);
  }
  // SlerpBones, AddSequenceLayers, and the feet kept where they were (AddSequenceLocks). L: position and turn of every bone in its parent
  _lay(L, name, cycle, poses, rules) {
    const S = this.seqs.get(name); if (!S) return false; const held = S.locks.filter((l) => l.chain.links.every((b) => b >= 0) && l.chain.name !== 'ikclip').map((l) => { const W = worldPose(this.bones, L), f = l.chain.links[2]; return { l, pos: col(W, f, 3), q: turnOf(W, f), knee: this._knee(l.chain, W) }; });
    const d = this._single(S, cycle, poses);
    S.F.map.forEach((b, j) => {
      const w = S.weights[j]; if (b < 0 || w <= 0) return; const o = b * 7, p = j * 7, q1 = [...L.subarray(o + 3, o + 7)], q2 = [...d.subarray(p + 3, p + 7)];
      if (S.flags & DELTA) { L.set(norm(S.flags & POST ? mul(q1, part(q2, w)) : mul(part(q2, w), q1)), o + 3); for (let k = 0; k < 3; k++) L[o + k] += d[p + k] * w; } else L.set(blendPose(L.slice(o, o + 7), d.subarray(p, p + 7), w), o);
    });
    this._rules(S, cycle, rules); for (const l of S.layers) if (!(l.flags & AL_LOCAL)) this._lay(L, l.name, cycle, poses, rules);
    for (const h of held) { const W = worldPose(this.bones, L), f = h.l.chain.links[2]; this._reach(W, h.l.chain, h.pos, h.knee); setTurn(W, f, h.q); this._back(W, L, h.l.chain); }
    return true;
  }
  // hands that belong on the gun (IK_SELF), and what calls that off (IK_RELEASE): the last word on a limb counts
  _rules(S, cycle, rules) {
    const { m, i32, map, chains } = S.F, a = S.anims[0]; for (let k = 0; k < i32(a + 60); k++) {
      const r = a + i32(a + 64) + k * 152, c = chains[i32(r + 8)], type = i32(r + 4); if (type === 4) { rules.delete(c.name); continue; } if (type !== 1 || c.name === 'ikclip') continue;
      const e = r + i32(r + 60), v = [0, 1, 2, 3, 4, 5].map((j) => { const o = m.getInt16(e + 24 + j * 2, true); return o ? trackValue(m, e + o, Math.round(cycle * (Math.max(1, i32(a + 16)) - 1)) - i32(r + 68)) * m.getFloat32(e + j * 4, true) : 0; }), q = [0, 0, 0, 1]; eulerQuat(v.slice(3), q, 0); rules.set(c.name, { c, bone: map[i32(r + 12)], pos: v.slice(0, 3), q });
    }
  }
  _knee(c, W) { if (!len(c.knee)) return null; const b = c.links[0]; return { dir: [0, 1, 2].map((k) => dot([W[b * 12 + k * 4], W[b * 12 + k * 4 + 1], W[b * 12 + k * 4 + 2]], c.knee)), at: col(W, c.links[1], 3) }; }
  // Studio_SolveIK: two links to a point, the knee towards where it was
  _reach(W, c, to, knee) {
    const [a, b, e] = c.links, A = col(W, a, 3), K = col(W, b, 3), E = col(W, e, 3), l1 = len(sub(K, A)), l2 = len(sub(E, K)), l3 = len(sub(E, A)); knee = knee || this._knee(c, W);
    if (!knee) { if (l3 > (l1 + l2) * 0.9998) return false; knee = { at: K, dir: unit(sub(sub(K, A), sub(E, A).map((x) => x * l1 / l3))) }; }
    let f = sub(to, A); const toKnee = add(sub(knee.at, A), knee.dir, Math.max(l1 + l2, len(f) - Math.min(l1, l2)) * 100), most = (l1 + l2) * 0.9998, least = Math.max(Math.abs(l1 - l2) * 1.15, Math.min(l1, l2) * 0.15);
    if (len(f) > most) f = unit(f).map((x) => x * most); if (len(f) < least) f = unit(sub(E, A)).map((x) => x * least);
    const X = unit(f), Y = unit(add(toKnee, X, -dot(toKnee, X))), r = len(f), d = (r + (l1 * l1 - l2 * l2) / r) / 2; if (!(d > r - l2 && d < l1)) return false; const k = X.map((x, i) => x * d + Y[i] * Math.sqrt(l1 * l1 - d * d));
    const aim = (n, v) => { const x = unit(v), y = unit(cross(col(W, n, 2), x)); setCol(W, n, 0, x); setCol(W, n, 1, y); setCol(W, n, 2, cross(x, y)); }; aim(a, k); aim(b, sub(f, k)); setCol(W, b, 3, add(k, A)); setCol(W, e, 3, add(f, A)); return true;
  }
  _back(W, L, c) { for (const b of [...c.links].reverse()) { const p = this.bones[b].parent, q = p < 0 ? [0, 0, 0, 1] : turnOf(W, p), i = [-q[0], -q[1], -q[2], q[3]]; L.set(turn(i, sub(col(W, b, 3), p < 0 ? [0, 0, 0] : col(W, p, 3))), b * 7); L.set(norm(mul(i, turnOf(W, b))), b * 7 + 3); } }
  /** every bone's matrix in the model's space. legs, arms: names of motions; cycles: how far into them; poses: { body_pitch, body_yaw } in degrees */
  pose(legs, arms, poses, cycle = 0) {
    const L = new Float32Array(this.bones.length * 7), rules = new Map(); this.bones.forEach((b, i) => { L.set(b.pos, i * 7); L.set(b.quat, i * 7 + 3); });
    this._lay(L, legs, cycle, poses, rules); this._lay(L, arms, 0, poses, rules);
    for (const r of rules.values()) { const W = worldPose(this.bones, L), q = turnOf(W, r.bone), to = add(turn(q, r.pos), col(W, r.bone, 3)); if (this._reach(W, r.c, to)) { setTurn(W, r.c.links[2], norm(mul(q, r.q))); this._back(W, L, r.c); } }
    return worldPose(this.bones, L);
  }
}
// ---------------------------------------------------------------- Counter-Strike: Source
const P = 'models/player/';
/** the models of the two sides (the game lets one pick out of four each; the user's choice, 2026-12-31) and the motions they share */
export const CS = { file: 'standins.bin.gz', models: { 2: P + 't_phoenix', 3: P + 'ct_urban' }, shared: P + 'cs_player_shared.mdl', extra: { 2: P + 'ak_anims_t.mdl', 3: P + 'ak_anims_ct.mdl' }, bone: 'valvebiped.weapon_bone',
  held: { 'knife:2': 'w_knife_t', 'knife:3': 'w_knife_ct', hegrenade: 'w_eq_fraggrenade', flashbang: 'w_eq_flashbang', smokegrenade: 'w_eq_smokegrenade' } }; // held: what the guns' own bundle does not have
const HOLD = { ak47: 'ak', m4a1: 'm4', g3sg1: 'g3', m3: 'm3s90', mp5navy: 'mp5', elite: 'elites', knife: 'knife', hegrenade: 'gren', flashbang: 'gren', smokegrenade: 'gren' };
/** which way of holding is a weapon's: the ending of the motions' names */
export const holdOf = (rig, id) => [HOLD[id], id, 'pistol'].find((x) => x && rig.seqs.has('idle_upper_' + x));
/** how: { duck, air (seconds since the jump) or null, pitch: degrees, down positive } */
export function csPose(rig, id, { duck, air, pitch }) {
  const h = holdOf(rig, id), S = rig.seqs.get('jump'), n = S && S.F.i32(S.anims[0] + 16), fps = S && S.F.m.getFloat32(S.anims[0] + 8, true), up = air !== null && air !== undefined && !duck;
  return rig.pose(duck ? 'crouch_idle_lower' : up ? 'jump' : 'idle_lower', (duck ? 'crouch_idle_upper_' : 'idle_upper_') + h, { body_pitch: Math.max(-90, Math.min(90, pitch)), body_yaw: 0 }, up ? Math.min(1, air * fps / Math.max(1, n - 1)) : 0);
}
/** ray (from, dir: a unit) against its boxes -> { near, far (out of the last box in a row), group, box } or null. c: { bones, pos, yaw } */
export function hitStand(rig, c, from, dir, reach = Infinity) {
  const y = -c.yaw * Math.PI / 180, cy = Math.cos(y), sy = Math.sin(y), spin = (v) => [v[0] * cy - v[1] * sy, v[0] * sy + v[1] * cy, v[2]], o = spin(sub(from, c.pos)), d = spin(dir); let best = null, far = 0;
  if (len(sub(o, [0, 0, 36])) - 60 > reach) return null;
  for (const b of rig.boxes) {
    const W = c.bones, k = b.bone * 12, t = sub(o, [W[k + 3], W[k + 7], W[k + 11]]), p = [0, 1, 2].map((j) => t[0] * W[k + j] + t[1] * W[k + 4 + j] + t[2] * W[k + 8 + j]), v = [0, 1, 2].map((j) => d[0] * W[k + j] + d[1] * W[k + 4 + j] + d[2] * W[k + 8 + j]); let a = 0, e = Infinity;
    for (let j = 0; j < 3; j++) { if (Math.abs(v[j]) < 1e-9) { if (p[j] < b.min[j] || p[j] > b.max[j]) { a = 1; e = 0; } continue; } const q = (b.min[j] - p[j]) / v[j], r = (b.max[j] - p[j]) / v[j]; a = Math.max(a, Math.min(q, r)); e = Math.min(e, Math.max(q, r)); }
    if (a > e || a > reach) continue; far = Math.max(far, e); if (!best || a < best.near) best = { near: a, group: b.group };
  }
  return best && { ...best, far };
}
// What a hit takes. Counter-Strike: Source's code is not public: these are its long known rules, with the numbers of the game's own scripts (WeaponArmorRatio)
const TIMES = { 1: 4, 2: 1, 3: 1.25, 4: 1, 5: 1, 6: 0.75, 7: 0.75 };
const RATIO = { ak47: 1.55, m4a1: 1.4, awp: 1.95, deagle: 1.5, glock: 1.05, usp: 1, aug: 1.4, elite: 1.05, famas: 1.4, fiveseven: 1.5, g3sg1: 1.65, galil: 1.55, m249: 1.6, m3: 1, mac10: 0.95, mp5navy: 1, p228: 1.25, p90: 1.5, scout: 1.7, sg550: 1.45, sg552: 1.4, tmp: 1, ump45: 1, xm1014: 1, knife: 1.7, hegrenade: 1.475 };
/** c: { hp, armor, helmet } changes. -> { lost, armored (the vest or the helmet took some), dead } */
export function csHurt(c, id, group, damage) {
  let d = damage * (TIMES[group] || 1); const armored = c.armor > 0 && (group === 1 ? c.helmet : !(group >= 6)); // the vest covers all but head and legs
  if (armored) { let left = d * 0.5 * (RATIO[id] || 1), worn = (d - left) * 0.5; if (worn > c.armor) { left = d - c.armor * 2; c.armor = 0; } else c.armor -= Math.max(0, worn); d = left; }
  const lost = Math.trunc(d); c.hp -= lost; return { lost, armored, dead: c.hp <= 0 };
}
const w = (n) => 'sound/' + n + '.wav', n = (p, k) => Array.from({ length: k }, (_, i) => w(p + (i + 1)));
export const SOUNDS = { helmet: [1, w('player/bhit_helmet-1')], head: [1, ...n('player/headshot', 2)], vest: [1, ...n('player/kevlar', 5)], body: [0.7, ...n('physics/flesh/flesh_impact_bullet', 5)], death: [1, ...n('player/death', 6)], slash: [1, ...n('weapons/knife/knife_hit', 4)], stab: [1, w('weapons/knife/knife_stab')] };
/** what is heard when it is hit (CCSPlayer::Pain, DeathSound) */
export const cryOf = (group, armored, dead) => (dead ? (group === 1 ? 'head' : 'death') : group === 1 ? (armored ? 'helmet' : 'head') : armored ? 'vest' : 'body');
export const BLOOD = { pcf: 'particles/blood_impact.pcf', name: 'blood_impact_red_01', marks: [1, 2, 3, 4, 5] };
