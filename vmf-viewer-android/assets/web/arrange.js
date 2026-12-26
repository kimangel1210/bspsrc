// The parts of a map laid out so that they pack smaller, and back again, every byte as it was (tools/slimmap.mjs packs them; bsp.js reads them).
// A file: u32 how many steps, then for each [kind, offset, count, a, b] as u32, then the file as it lies after those steps.
//   1  numbers of 2 bytes, count of them, a bytes apart: each as what it adds to the one before
//   2  bytes: each as what it adds to the one a bytes before; the first a stay as they are
//   3  words of 2 bytes: the same, a words before
//   4  records of 48 bytes (a model's vertices): all weights, then all places, all normals, all texture places
const PARTS = [[0, 4], [4, 3], [7, 3], [10, 2]]; // of a vertex, in words of 4 bytes
const u32 = (d, o) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
/** back to the file: size bytes */
export function arrangedBack(d, size) {
  const n = u32(d, 0), at = 4 + n * 20, out = d.slice(at, at + size); if (out.length !== size) throw new Error('arranged: wrong length');
  for (let k = 0; k < n; k++) { const q = 4 + k * 20; undo(out, u32(d, q), u32(d, q + 4), u32(d, q + 8), u32(d, q + 12)); }
  return out;
}
function undo(u, kind, o, n, a) {
  if (kind === 1) { let v = 0; for (let i = 0, p = o; i < n; i++, p += a) { v = (v + (u[p] | (u[p + 1] << 8))) & 65535; u[p] = v; u[p + 1] = v >> 8; } }
  else if (kind === 2) for (let p = o + a, e = o + n; p < e; p++) u[p] += u[p - a];
  else if (kind === 3) for (let p = o + a * 2, e = o + n * 2, b = a * 2; p < e; p += 2) { const v = (u[p] | (u[p + 1] << 8)) + (u[p - b] | (u[p - b + 1] << 8)); u[p] = v; u[p + 1] = v >> 8; }
  else if (kind === 4) {
    const from = new Uint32Array(u.slice(o, o + n * 48).buffer), to = new Uint32Array(n * 12); let p = 0;
    for (const [w, l] of PARTS) for (let i = 0, q = w; i < n; i++, q += 12) for (let k = 0; k < l; k++) to[q + k] = from[p++];
    u.set(new Uint8Array(to.buffer), o);
  } else throw new Error('arranged: unknown kind ' + kind);
}
/** the other way, for the tools: steps [[kind, offset, count, a], ...], which may not overlap */
export function arranged(d, steps) {
  const h = new Uint8Array(4 + steps.length * 20), v = new DataView(h.buffer), u = d.slice(); v.setUint32(0, steps.length, true);
  steps.forEach(([kind, o, n, a = 0], k) => {
    [kind, o, n, a, 0].forEach((x, i) => v.setUint32(4 + k * 20 + i * 4, x, true));
    if (kind === 1) { let was = 0; for (let i = 0, p = o; i < n; i++, p += a) { const x = d[p] | (d[p + 1] << 8), s = x - was; u[p] = s; u[p + 1] = s >> 8; was = x; } }
    else if (kind === 2) for (let p = o + a; p < o + n; p++) u[p] = d[p] - d[p - a];
    else if (kind === 3) for (let p = o + a * 2, b = a * 2; p < o + n * 2; p += 2) { const s = (d[p] | (d[p + 1] << 8)) - (d[p - b] | (d[p - b + 1] << 8)); u[p] = s; u[p + 1] = s >> 8; }
    else if (kind === 4) { let p = o; for (const [w, l] of PARTS) for (let i = 0; i < n; i++, p += l * 4) u.set(d.subarray(o + i * 48 + w * 4, o + i * 48 + (w + l) * 4), p); }
  });
  const r = new Uint8Array(h.length + u.length); r.set(h); r.set(u, h.length); return r;
}

// The light on the walls: every dot as what it adds to the one above (in the first row: to the one before it). Which dots there are is in the list of faces.
export const LIGHT_MARK = 0x4c505453; // in the lump's fourth number
/** the faces' pictures of light that are read, [offset, width, height], each once; sun: also CS:GO's four bytes a dot after them */
export function lightPictures(dv, faces, light, sun, infos) {
  const out = [], had = new Set();
  const add = (o, w, h) => { if (o >= 0 && w > 0 && h > 0 && o + w * h * 4 <= light.len && !had.has(o)) { had.add(o); out.push([o, w, h]); } };
  for (let f = faces.ofs; f + 56 <= faces.ofs + faces.len; f += 56) {
    const o = dv.getInt32(f + 20, true), w = dv.getInt32(f + 36, true) + 1, h = dv.getInt32(f + 40, true) + 1; if (o < 0 || dv.getUint8(f + 16) === 255 || w > 4096 || h > 4096) continue;
    add(o, w, h); if (!sun) continue;
    const styles = [1, 2, 3].findIndex((k) => dv.getUint8(f + 16 + k) === 255) + 1 || 4, flags = dv.getInt32(infos.ofs + dv.getInt16(f + 10, true) * 72 + 64, true);
    add(o + w * h * 4 * (flags & 0x800 ? 4 : 1) * styles, w, h);
  }
  return out;
}
export function lightBack(u, dv, faces, light, sun, infos) {
  for (const [o, w, h] of lightPictures(dv, faces, light, sun, infos)) {
    const a = light.ofs + o, row = w * 4; let p = a + 4;
    for (const e = a + row; p < e; p++) u[p] += u[p - 4];
    for (const e = a + row * h; p < e; p++) u[p] += u[p - row];
  }
}
export function lightApart(u, dv, faces, light, sun, infos) { // u is changed
  for (const [o, w, h] of lightPictures(dv, faces, light, sun, infos)) {
    const a = light.ofs + o, row = w * 4;
    for (let p = a + row * h - 1; p >= a + row; p--) u[p] -= u[p - row];
    for (let p = a + row - 1; p >= a + 4; p--) u[p] -= u[p - 4];
  }
}
