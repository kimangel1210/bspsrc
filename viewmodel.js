// The first-person knife on CS:S maps: its files (one bundle in the bucket, tools/css/knifepack.mjs), when it swings,
// how it moves with the player (bob and sway after the public Source SDK) and the light where the player stands.
// Pure JavaScript; app.js draws it and plays its sounds.
import { parseModel } from './mdl.js';
import { decodeVtf, pointLeaf } from './bsp.js';
import { findSeq, seqDuration } from './anim.js';
import { MASK } from './envmap.js';

export const KNIFE_FILE = 'knife.bin.gz'; // in the bucket's css/
export const KNIFE_FOV = 74; // horizontal on a 4:3 screen, whatever the player's own FOV is
const M = 'models/weapons/v_knife_t', T = 'materials/models/weapons/v_models/', W = 'sound/weapons/knife/';
export const KNIFE_PATHS = [M + '.mdl', M + '.vvd', M + '.dx90.vtx', T + 'knife_t/knife_t.vtf', T + 'hands/v_hands.vtf', T + 'knife_t/knife_t_ref.vtf', T + 'hands/v_hands_normal.vtf',
  ...['knife_deploy1', 'knife_slash1', 'knife_slash2', 'knife_hitwall1'].map((n) => W + n + '.wav')];
// the sound script's waves and pitches (game_sounds_weapons.txt)
export const KNIFE_SOUNDS = { deploy: { waves: [W + 'knife_deploy1.wav'], pitch: [95, 105] },
  slash: { waves: [W + 'knife_slash1.wav', W + 'knife_slash2.wav'], pitch: [100, 100] },
  wall: { waves: [W + 'knife_hitwall1.wav'], pitch: [95, 105] } };

// bundle: u32 header length, header JSON [[path, size], ...], then the files one after another
export function packBundle(files) {
  const head = new TextEncoder().encode(JSON.stringify(files.map(([p, u8]) => [p, u8.length])));
  const out = new Uint8Array(4 + head.length + files.reduce((n, f) => n + f[1].length, 0));
  new DataView(out.buffer).setUint32(0, head.length, true); out.set(head, 4);
  let o = 4 + head.length;
  for (const [, u8] of files) { out.set(u8, o); o += u8.length; }
  return out;
}
export function readBundle(u8) {
  const n = new DataView(u8.buffer, u8.byteOffset).getUint32(0, true), files = new Map();
  let o = 4 + n;
  for (const [p, s] of JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + n)))) { files.set(p, u8.slice(o, o + s)); o += s; }
  return files;
}
/** files (path -> bytes) to a model like the map loader's, its decoded textures and the sounds */
export function buildKnife(files) {
  const m = parseModel(files.get(M + '.mdl'), files.get(M + '.vvd'), files.get(M + '.dx90.vtx'));
  if (!m.anim || findSeq(m.anim, 'idle') < 0) throw new Error('knife model without its animations');
  const textures = [T + 'knife_t/knife_t.vtf', T + 'hands/v_hands.vtf'].map((p) => decodeVtf(files.get(p), 512));
  // what they mirror (knife_t.vmt: $envmapmask, v_hands.vmt: $normalmapalphaenvmapmask), when the pictures are there
  const more = ['knife_t/knife_t_ref.vtf', 'hands/v_hands_normal.vtf'].map((p) => { const t = files.get(T + p) && decodeVtf(files.get(T + p), 512); return t ? textures.push(t) - 1 : -1; });
  const env = more.map((i, hand) => (i < 0 ? null : { near: true, cube: -1, bump: hand, normal: hand ? i : -1, normal2: -1, picture: hand ? -1 : i, mask: hand ? MASK.NORMAL : MASK.PICTURE, tint: [1, 1, 1], contrast: 0, saturation: 1, fresnel: 1, ranges: null }));
  const materials = m.textures.map((n) => ({ color: [0.4, 0.4, 0.4], tex: /hands/.test(n) ? 1 : 0, env: env[/hands/.test(n) ? 1 : 0] || undefined }));
  return { model: { name: 'v_knife_t', meshes: m.meshes, skins: m.skins, materials, surf: 'metal', anim: m.anim }, textures, files };
}

// ---------------------------------------------------------------- swings
// Primary slashes, secondary stabs; both go on while the button is held. A swing that meets something is a little
// slower to follow up. Times in seconds, reach in units.
const SLASH = { reach: 48, miss: 0.4, hit: 0.5, damage: 20 }, STAB = { reach: 32, miss: 1.0, hit: 1.1, damage: 65 };
const SWING_BOX = [16, 16, 18];
export class Knife {
  constructor(anim) { this.anim = anim; this.side = 0; this.seq = -1; this.at = 0; this.next = 0; this.events = []; this.deploy(0); }
  play(name, now) { this.seq = findSeq(this.anim, name); this.at = now; }
  deploy(now) { this.play('draw', now); this.next = now + seqDuration(this.anim, this.seq); this.events.push('deploy'); }
  /** hit(reach, box): what a swing that far meets, or null (box: with this half size instead of a line) */
  update(now, slash, stab, hit) {
    if (now >= this.next && (slash || stab)) {
      const s = slash ? SLASH : STAB, met = hit(s.reach, null) || hit(s.reach, SWING_BOX);
      if (slash) { this.play(this.side ? 'midslash2' : 'midslash1', now); this.side ^= 1; } else this.play(met ? 'stab' : 'stab_miss', now);
      const quick = now < this.next + 0.4; this.next = now + (met ? s.hit : s.miss);
      if (!met || !met.stand) this.events.push(met ? 'wall' : 'slash');
      if (met) this.struck = { hit: met, damage: s.damage, type: 'bullet', stab: !slash, quick }; // what app.js hurts
    }
    // back to idle once the motion is over, and idle again after idle
    if (now - this.at >= seqDuration(this.anim, this.seq)) this.play('idle', now);
  }
}

// ---------------------------------------------------------------- bob and sway
const BOB_CYCLE = 0.45, BOB_UP = 0.5;
const wave = (t, len) => { const c = (t % len) / len; return c < BOB_UP ? Math.PI * c / BOB_UP : Math.PI + Math.PI * (c - BOB_UP) / (1 - BOB_UP); };
const clampBob = (x) => Math.max(-7, Math.min(4, x));
export class Sway {
  constructor() { this.t = 0; this.speed = 0; this.face = null; }
  /** speed: horizontal; f: view direction. Returns { v, l } (vertical and lateral bob) and drag (world offset). */
  update(dt, speed, f) {
    const d = dt * 320; // the bob follows a sudden change of speed at this rate
    this.speed = Math.max(-320, Math.min(320, Math.max(this.speed - d, Math.min(this.speed + d, speed))));
    this.t += dt * this.speed / 320;
    const k = this.speed * 0.005;
    const v = clampBob(k * 0.3 + k * 0.7 * Math.sin(wave(this.t, BOB_CYCLE))), l = clampBob(k * 0.3 + k * 0.7 * Math.sin(wave(this.t, BOB_CYCLE * 2)));
    // the hand trails behind a turning view
    if (!this.face) this.face = f.slice();
    const dif = f.map((x, i) => x - this.face[i]), len = Math.hypot(...dif), rate = 5 * (len > 1.5 ? len / 1.5 : 1);
    const a = Math.min(1, rate * dt);
    this.face = this.face.map((x, i) => x + dif[i] * a);
    const n = Math.hypot(...this.face) || 1; this.face = this.face.map((x) => x / n);
    return { v, l, drag: dif.map((x) => -5 * x) };
  }
}

// ---------------------------------------------------------------- light at the eye
// The same light a model standing there gets (bsp.js lightProps): the leaf's nearest ambient cube and the strongest
// world lights that reach the point. map.eyeLight has the data; trace(a, b) -> fraction of the way that is clear.
export function eyeLight(map, tree, p, trace) {
  const E = map.eyeLight, leaf = E && tree ? pointLeaf(tree, p) : -1;
  if (leaf < 0 || (leaf + 1) * 2 > E.index.length) return null;
  const count = E.index[leaf * 2], first = E.index[leaf * 2 + 1];
  if (!count) return null;
  const B = E.box, D = E.samples;
  let best = -1, bd = Infinity;
  for (let k = 0; k < count; k++) {
    const o = (first + k) * 28;
    let d = 0;
    for (let a = 0; a < 3; a++) d += (B[leaf * 6 + a] + (D[o + 24 + a] / 255) * (B[leaf * 6 + 3 + a] - B[leaf * 6 + a]) - p[a]) ** 2;
    if (d < bd) { bd = d; best = o; }
  }
  if (best + 28 > D.length) return null;
  const cube = [];
  for (let f = 0; f < 6; f++) { const o = best + f * 4, e = Math.pow(2, D[o + 3] << 24 >> 24); cube.push(D[o] * e, D[o + 1] * e, D[o + 2] * e); }
  const cand = [];
  for (const L of E.lights) {
    let dir, col = L.color, dist = 0;
    if (L.type === 3) dir = L.normal.map((x) => -x);
    else {
      const d = L.origin.map((x, i) => x - p[i]); dist = Math.hypot(...d);
      if (dist < 1 || (L.radius > 0 && dist > L.radius)) continue;
      dir = d.map((x) => x / dist);
      const att = L.type === 0 || (!L.c && !L.l && !L.q) ? dist * dist : L.c + L.l * dist + L.q * dist * dist;
      const dot = -(dir[0] * L.normal[0] + dir[1] * L.normal[1] + dir[2] * L.normal[2]);
      let s = 1 / Math.max(1, att);
      if (L.type === 0) s *= Math.max(0, dot);
      else if (L.type === 2) {
        if (dot <= L.stopdot2) continue;
        if (dot < L.stopdot) { const f = (dot - L.stopdot2) / (L.stopdot - L.stopdot2); s *= L.exponent > 0 && L.exponent !== 1 ? Math.pow(f, L.exponent) : f; }
      }
      col = col.map((x) => x * s);
    }
    const mag = col[0] + col[1] + col[2];
    if (mag > 0.003) cand.push({ L, dir, col, mag });
  }
  cand.sort((a, b) => b.mag - a.mag);
  const dl = [];
  for (const k of cand.slice(0, 12)) {
    if (dl.length >= 4) break;
    if (k.L.type === 3 ? seesSky(map, p, k.dir, trace) : clear(p, k, trace)) dl.push(k);
  }
  return { cube, dl };
}
// in short pieces: one long slanted trace would look at every brush in the box around it
function clear(p, { L, dir }, trace) {
  // lights sit inside their lamps: the last 10 units, measured along the lamp's axis, do not count
  const into = Math.abs(dir[0] * L.normal[0] + dir[1] * L.normal[1] + dir[2] * L.normal[2]);
  const len = Math.hypot(...L.origin.map((x, i) => x - p[i])) - Math.min(50, 10 / Math.max(0.2, into));
  for (let d = 0; d < len; d += 256) if (trace(p.map((x, k) => x + dir[k] * d), p.map((x, k) => x + dir[k] * Math.min(len, d + 256))) < 1) return false;
  return true;
}
function seesSky(map, p, dir, trace) {
  let a = p;
  for (let i = 0; i < 96; i++) {
    const b = a.map((x, k) => x + dir[k] * 256), f = trace(a, b);
    if (crossesSky(map.skyFaces || [], a, f < 1 ? a.map((x, k) => x + dir[k] * (256 * f + 4)) : b)) return true;
    if (f < 1) return false;
    a = b;
  }
  return false;
}
function crossesSky(sky, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  for (let i = 0; i + 8 < sky.length; i += 9) {
    const ax = sky[i], ay = sky[i + 1], az = sky[i + 2];
    const ex = sky[i + 3] - ax, ey = sky[i + 4] - ay, ez = sky[i + 5] - az, gx = sky[i + 6] - ax, gy = sky[i + 7] - ay, gz = sky[i + 8] - az;
    const px = dy * gz - dz * gy, py = dz * gx - dx * gz, pz = dx * gy - dy * gx, det = ex * px + ey * py + ez * pz;
    if (Math.abs(det) < 1e-9) continue;
    const tx = a[0] - ax, ty = a[1] - ay, tz = a[2] - az, u = (tx * px + ty * py + tz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = ty * ez - tz * ey, qy = tz * ex - tx * ez, qz = tx * ey - ty * ex, v = (dx * qx + dy * qy + dz * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const t = (gx * qx + gy * qy + gz * qz) / det;
    if (t >= 0 && t <= 1) return true;
  }
  return false;
}
