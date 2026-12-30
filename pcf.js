// Source's particle files (.pcf): DMX, binary 2. And the sheet of pictures inside a particle's texture (.vtf resource 0x10). Pure JavaScript.
/** -> Map of a system's name in small letters: { name, material, ...its numbers, renderers, operators, initializers, emitters, forces, constraints: [{ fn, ... }], children: [{ name, delay }] } */
export function parsePcf(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), dec = new TextDecoder('latin1'); let p = 0;
  const cs = () => { let e = p; while (u8[e]) e++; const s = dec.decode(u8.subarray(p, e)); p = e + 1; return s; }, i32 = () => (p += 4, dv.getInt32(p - 4, true)), u16 = () => (p += 2, dv.getUint16(p - 2, true)), f32 = () => (p += 4, dv.getFloat32(p - 4, true)), fs = (n) => Array.from({ length: n }, f32);
  if (!/^<!-- dmx encoding binary 2 format pcf 1 -->/.test(cs())) throw new Error('not a pcf of version 1');
  const words = Array.from({ length: u16() }, cs), els = Array.from({ length: i32() }, () => { const e = { type: words[u16()], name: cs(), a: {} }; p += 16; return e; });
  const val = (t) => { switch (t) {
    case 1: case 2: return i32(); case 3: return f32(); case 4: return !!u8[p++]; case 5: return cs(); case 6: { const n = i32(); p += n; return null; } case 7: return i32() / 1e4;
    case 8: p += 4; return [u8[p - 4], u8[p - 3], u8[p - 2], u8[p - 1]]; case 9: return fs(2); case 10: case 12: return fs(3); case 11: case 13: return fs(4); case 14: return fs(16); default: throw new Error('pcf: kind ' + t); } };
  for (const e of els) for (let n = i32(); n > 0; n--) { const k = words[u16()], t = u8[p++]; e.a[k] = t > 14 ? Array.from({ length: i32() }, () => val(t - 14)) : val(t); }
  const out = new Map(), LISTS = ['renderers', 'operators', 'initializers', 'emitters', 'forces', 'constraints'];
  for (const e of els) if (e.type === 'DmeParticleSystemDefinition') {
    const s = { ...e.a, name: e.name, material: String(e.a.material || '').toLowerCase().replace(/\\/g, '/') };
    for (const l of LISTS) s[l] = (e.a[l] || []).map((i) => ({ ...els[i].a, fn: String(els[i].a.functionName) }));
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
