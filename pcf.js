// Source's particle files (.pcf): DMX, binary 2, and CS:GO's 5 (more words in its list, and names and texts are out of the list too). And the sheet of pictures inside a particle's texture (.vtf resource 0x10). Pure JavaScript.
// CS:GO's files leave out whatever is as usual. What is usual was read off TF2's, which say everything (the value most of them have)
const ZERO = [0, 0, 0], WHITE = [255, 255, 255, 255], USUAL = {
  'position within sphere random': { distance_min: 0, distance_max: 0, distance_bias: [1, 1, 1], control_point_number: 0, speed_min: 0, speed_max: 0, speed_random_exponent: 1, speed_in_local_coordinate_system_min: ZERO, speed_in_local_coordinate_system_max: ZERO },
  'position within box random': { min: ZERO, max: ZERO }, 'position modify offset random': { 'offset min': ZERO, 'offset max': ZERO }, 'rotation random': { rotation_initial: 0, rotation_offset_min: 0, rotation_offset_max: 360, rotation_random_exponent: 1 },
  'rotation speed random': { rotation_speed_constant: 0, rotation_speed_random_min: 0, rotation_speed_random_max: 360, rotation_speed_random_exponent: 1, randomly_flip_direction: true }, 'lifetime random': { lifetime_min: 0, lifetime_max: 0, lifetime_random_exponent: 1 },
  'alpha random': { alpha_min: 255, alpha_max: 255, alpha_random_exponent: 1 }, 'radius random': { radius_min: 1, radius_max: 1, radius_random_exponent: 1 }, 'color random': { color1: WHITE, color2: WHITE }, 'sequence random': { sequence_min: 0, sequence_max: 0 }, 'trail length random': { length_min: 0.1, length_max: 0.1, length_random_exponent: 1 },
  'rotation yaw flip random': { 'Flip Percentage': 0.5 }, 'remap noise to scalar': { 'output field': 3, 'output minimum': 0, 'output maximum': 1 }, 'position modify warp random': { 'warp min': [1, 1, 1], 'warp max': [1, 1, 1] }, 'velocity noise': { 'output minimum': ZERO, 'output maximum': [1, 1, 1] },
  'remap initial scalar': { 'input field': 8, 'input minimum': 0, 'input maximum': 1, 'output field': 3, 'output minimum': 0, 'output maximum': 1, 'emitter lifetime start time (seconds)': -1, 'emitter lifetime end time (seconds)': -1 }, 'remap scalar to vector': { 'input field': 8, 'input minimum': 0, 'input maximum': 1, 'output field': 0, 'output minimum': ZERO, 'output maximum': ZERO, 'use local system': true, 'emitter lifetime start time (seconds)': -1, 'emitter lifetime end time (seconds)': -1 },
  'remap initial distance to control point to scalar': { 'distance minimum': 0, 'distance maximum': 128, 'output field': 3, 'output minimum': 0, 'output maximum': 1 }, 'position along path sequential': { 'particles to map from start to end': 100, 'end control point number': 0 },
  'movement basic': { drag: 0, gravity: ZERO }, 'alpha fade out random': { 'fade out time min': 0.25, 'fade out time max': 0.25, 'proportional 0/1': true }, 'alpha fade in random': { 'fade in time min': 0.25, 'fade in time max': 0.25, 'proportional 0/1': true }, 'radius scale': { start_time: 0, end_time: 1, radius_start_scale: 1, radius_end_scale: 1, scale_bias: 0.5 },
  'color fade': { color_fade: WHITE, fade_start_time: 0, fade_end_time: 1, ease_in_and_out: true }, 'movement lock to control point': { control_point_number: 0, start_fadeout_min: 1, start_fadeout_max: 1, end_fadeout_min: 1, end_fadeout_max: 1 }, 'set control point positions': { 'First Control Point Number': 1, 'First Control Point Location': ZERO }, 'random force': { 'min force': ZERO, 'max force': ZERO },
  emit_instantaneously: { emission_start_time: 0, num_to_emit: 100, 'maximum emission per frame': -1 }, emit_continuously: { emission_start_time: 0, emission_rate: 100, emission_duration: 0 }, render_animated_sprites: { 'animation rate': 0.1, orientation_type: 0 }, render_sprite_trail: { 'animation rate': 0.1, 'length fade in time': 0, 'max length': 2000, 'min length': 0 },
};
/** -> Map of a system's name in small letters: { name, material, ...its numbers, renderers, operators, initializers, emitters, forces, constraints: [{ fn, ... }], children: [{ name, delay }] } */
export function parsePcf(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), dec = new TextDecoder('latin1'); let p = 0;
  const cs = () => { let e = p; while (u8[e]) e++; const s = dec.decode(u8.subarray(p, e)); p = e + 1; return s; }, i32 = () => (p += 4, dv.getInt32(p - 4, true)), u16 = () => (p += 2, dv.getUint16(p - 2, true)), f32 = () => (p += 4, dv.getFloat32(p - 4, true)), fs = (n) => Array.from({ length: n }, f32);
  const v = /^<!-- dmx encoding binary (2|5) format pcf (1|2) -->/.exec(cs()); if (!v) throw new Error('not a pcf that is known'); const late = v[1] === '5', at = late ? i32 : u16;
  const words = Array.from({ length: at() }, cs), els = Array.from({ length: i32() }, () => { const e = { type: words[at()], name: late ? words[i32()] : cs(), a: {} }; p += 16; return e; });
  const val = (t, list) => { switch (t) {
    case 1: case 2: return i32(); case 3: return f32(); case 4: return !!u8[p++]; case 5: return late && !list ? words[i32()] : cs(); case 6: { const n = i32(); p += n; return null; } case 7: return i32() / 1e4;
    case 8: p += 4; return [u8[p - 4], u8[p - 3], u8[p - 2], u8[p - 1]]; case 9: return fs(2); case 10: case 12: return fs(3); case 11: case 13: return fs(4); case 14: return fs(16); default: throw new Error('pcf: kind ' + t); } };
  for (const e of els) for (let n = i32(); n > 0; n--) { const k = words[at()], t = u8[p++]; e.a[k] = t > 14 ? Array.from({ length: i32() }, () => val(t - 14, true)) : val(t); }
  const out = new Map(), LISTS = ['renderers', 'operators', 'initializers', 'emitters', 'forces', 'constraints'];
  for (const e of els) if (e.type === 'DmeParticleSystemDefinition') {
    const s = { ...e.a, name: e.name, material: String(e.a.material || '').toLowerCase().replace(/\\/g, '/').replace(/(\.vmt)?$/, late ? '.vmt' : '$1') };
    for (const l of LISTS) s[l] = (e.a[l] || []).map((i) => { const fn = String(els[i].a.functionName); return { ...(late ? USUAL[fn.toLowerCase()] : null), ...els[i].a, fn }; });
    s.children = (e.a.children || []).map((i) => ({ name: els[els[i].a.child].name.toLowerCase(), delay: els[i].a.delay || 0 })); out.set(e.name.toLowerCase(), s);
  }
  return out;
}
/** the sequences of a sheet: [{ clamp, total, frames: [{ time, uv: [left, top, right, bottom] }] }] by number, or null */
export function parseSheet(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); if (dv.getUint32(8, true) < 3) return null;
  for (let i = 0, n = dv.getUint32(68, true); i < n; i++) {
    if ((dv.getUint32(80 + i * 8, true) & 0xffffff) !== 0x10) continue;
    let p = dv.getUint32(84 + i * 8, true) + 4; const sets = dv.getUint32(p, true) ? 4 : 1, out = []; let c = dv.getUint32(p + 4, true); p += 8;
    for (; c > 0; c--) { const id = dv.getUint32(p, true), s = { clamp: !!dv.getUint32(p + 4, true), total: dv.getFloat32(p + 12, true), frames: [] }; let k = dv.getUint32(p + 8, true); p += 16; for (; k > 0; k--) { s.frames.push({ time: dv.getFloat32(p, true), uv: [0, 1, 2, 3].map((j) => dv.getFloat32(p + 4 + j * 4, true)) }); p += 4 + sets * 16; } out[id] = s; }
    return out;
  }
  return null;
}
/** what is shown of a sequence at a time in its own seconds: [uv, next uv, how much of the next] */
export function sheetAt(s, t) {
  const F = s.frames, n = F.length; if (n === 1) return [F[0].uv, F[0].uv, 0];
  t = s.clamp ? Math.min(t, s.total) : t % s.total; let i = 0; while (i < n - 1 && t >= F[i].time) t -= F[i++].time;
  return [F[i].uv, F[i + 1 < n ? i + 1 : s.clamp ? i : 0].uv, Math.min(1, t / (F[i].time || 1))];
}
