// A map as small as it goes for the same picture: what the viewer never reads is left out, files of a kind lie together, and it is packed with
// zstd. The result is still a .bsp for this viewer (not for the game). The map is opened before and after and what comes out is compared.
// usage: node slimmap.mjs <map.bsp> <out.bsp.zst> <folder with the game files: '-' leaves every file in and compares nothing> [zstd level: 19]
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; const c = zlib.constants;
const W = new URL('../assets/web/', import.meta.url), { loadBsp, READ_LUMPS, INSTEAD, blank, DXT_APART, blocksTogether } = await import(new URL('bsp.js', W)), { decompress } = await import(new URL('fzstd.js', W));
const [src, out, dir, level = '19'] = process.argv.slice(2), b = fs.readFileSync(src), log = {};
const at = (i) => [b.readInt32LE(8 + i * 16), b.readInt32LE(12 + i * 16)];
if (b.readInt32LE(8 + 40 * 16) > 0) { const [o, n] = at(0); if (b.toString('latin1', o, o + 4) === 'LZMA') throw new Error('its parts are packed already (TF2): not for this tool'); }
// ---- opened as it was first: what is read of the files packed in it (the others are left out), and what comes out, to compare with
const fsx = dir && dir !== '-' ? { get(p) { const f = path.join(dir, p); return fs.existsSync(f) ? { size: fs.statSync(f).size, read: async () => new Uint8Array(fs.readFileSync(f)) } : undefined; } } : null;
const open = (u, pakSeen) => loadBsp(u.buffer.slice(u.byteOffset, u.byteOffset + u.length), () => {}, { maxTex: 1024, maxExtTex: 512, packed: true, pakSeen, fs: fsx, name: path.basename(src) });
const seen0 = fsx ? new Set() : null, before = fsx ? await open(b, seen0) : null;
// ---- the files packed in it
const LIN = Float32Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.2));
const { guessStripGroupSize } = await import(new URL('mdl.js', W));
const MOST = 1024; // px: the viewer takes no more of a texture packed in a map, at any quality (app.js texLimits)
const texSize = (f, w, h) => (f === 13 || f === 20 ? Math.max(1, (w + 3) >> 2) * Math.max(1, (h + 3) >> 2) * 8 : f === 14 || f === 15 ? Math.max(1, (w + 3) >> 2) * Math.max(1, (h + 3) >> 2) * 16 : [0, 1, 11, 12, 16].includes(f) ? w * h * 4 : [2, 3, 9, 10].includes(f) ? w * h * 3 : -1);
/** a texture without its levels over MOST: they lie last, so the end goes */
function smaller(d) {
  if (d.length < 80 || d.readUInt32LE(0) !== 0x00465456) return d;
  const minor = d.readUInt32LE(8), W0 = d.readUInt16LE(16), H0 = d.readUInt16LE(18), flags = d.readUInt32LE(20), frames = Math.max(1, d.readUInt16LE(24)), f = d.readInt32LE(52), n = d[56]; let k = 0, size = 0;
  while (k < n - 1 && Math.max(W0 >> k, H0 >> k) > MOST) k++;
  if (!k || (flags & 0x4000) || (minor >= 2 && d.readUInt16LE(63) > 1) || W0 % (1 << k) || H0 % (1 << k) || texSize(f, 4, 4) < 0) return d;
  for (let l = 0; l < k; l++) size += texSize(f, W0 >> l, H0 >> l) * frames;
  let all = 0; for (let l = 0; l < n; l++) all += texSize(f, Math.max(1, W0 >> l), Math.max(1, H0 >> l)) * frames;
  let start = -1; if (minor >= 3) for (let i = 0; i < d.readUInt32LE(68); i++) if (d[80 + i * 8] === 0x30 && !d[81 + i * 8] && !d[82 + i * 8]) start = d.readUInt32LE(84 + i * 8);
  if (start < 0) { const lf = d.readInt32LE(57); start = d.readUInt32LE(12) + (lf >= 0 && d[61] ? texSize(lf, d[61], d[62]) : 0); }
  if (start + all !== d.length) return d; // something lies after the picture
  const r = Buffer.from(d.subarray(0, d.length - size)); r.write('SLIM', 44, 'latin1'); r.writeUInt16LE(W0, 28); r.writeUInt16LE(H0, 30); r.writeUInt16LE(W0 >> k, 16); r.writeUInt16LE(H0 >> k, 18); r[56] = n - k; return r;
}
/** its DXT blocks taken apart (bsp.js blocksTogether), or null */
function apart(d) {
  if (d.length < 200 || d.readUInt32LE(0) !== 0x00465456) return null; const f = d.readInt32LE(52); if (![13, 14, 15, 20].includes(f)) return null;
  const wide = f === 14 || f === 15, bs = wide ? 16 : 8, n = Math.floor((d.length - 80) / bs), st = d.length - n * bs, p = (4 + st + 3) & ~3, r = Buffer.alloc(p + n * bs);
  r.writeUInt32LE(st + (wide ? 0x80000000 : 0), 0); d.copy(r, 4, 0, st); let q = p;
  for (const [a, l] of wide ? [[0, 2], [2, 6], [8, 4], [12, 4]] : [[0, 4], [4, 4]]) for (let i = 0; i < n; i++, q += l) d.copy(r, q, st + i * bs + a, st + i * bs + a + l);
  if (Buffer.compare(Buffer.from(blocksTogether(new Uint8Array(r), d.length)), d)) throw new Error('blocks do not come back'); return r;
}
/** the triangles of a model for far away, which the viewer never draws, made zero (what the near ones use too stays) */
function nearOnly(d) {
  const x = new DataView(d.buffer, d.byteOffset, d.length), i32 = (o) => x.getInt32(o, true), parts = i32(28), at = i32(32), sg = guessStripGroupSize(x, at), keep = new Uint8Array(d.length), far = [];
  for (let b = 0; b < parts; b++) { const bo = at + b * 8; for (let m = 0; m < i32(bo); m++) { const mo = bo + i32(bo + 4) + m * 8; for (let l = 0; l < i32(mo); l++) { const lo = mo + i32(mo + 4) + l * 12; for (let k = 0; k < i32(lo); k++) { const me = lo + i32(lo + 4) + k * 9;
    for (let g = 0; g < i32(me); g++) { const go = me + i32(me + 4) + g * sg; for (const [o, n] of [[go + i32(go + 4), i32(go) * 9], [go + i32(go + 12), i32(go + 8) * 2]]) { if (o < 0 || n < 0 || o + n > d.length) return d; if (l) far.push([o, n]); else keep.fill(1, o, o + n); } } } } } }
  if (!far.length) return d; const r = Buffer.from(d); for (const [o, n] of far) for (let i = o; i < o + n; i++) if (!keep[i]) r[i] = 0; return r;
}
function slim(name, d) {
  if (name.endsWith('.vtf')) return smaller(d);
  if (name.endsWith('.vtx') && d.length > 36 && d.readInt32LE(0) === 7) return nearOnly(d);
  if (name.endsWith('.vvd') && d.readUInt32LE(0) === 0x56534449) { const t = d.readInt32LE(60); return t > 64 && t < d.length && d.readInt32LE(56) < t ? d.subarray(0, t) : d; } // the tangents at the end
  if (name.endsWith('.vhv') && d.readInt32LE(0) === 2 && d.readUInt32LE(12) === 12) { // three colours a vertex: the mean the viewer takes of them (bsp.js vertexLighting)
    const nMesh = d.readInt32LE(20), heads = []; let first = 40 + nMesh * 28;
    for (let k = 0; k < nMesh; k++) { const o = 40 + k * 28; if (d.readUInt32LE(o) === 0) heads.push([o, d.readUInt32LE(o + 4), d.readUInt32LE(o + 8)]); }
    if (heads.some(([, n, o]) => o + n * 12 > d.length || o < first)) return d;
    const r = Buffer.alloc(first + heads.reduce((n, h) => n + h[1] * 3, 0)); d.copy(r, 0, 0, first); r.writeUInt32LE(3, 12); let p = first;
    for (const [o, n, from] of heads) { r.writeUInt32LE(p, o + 8); for (let i = 0; i < n; i++, p += 3) for (let k = 0; k < 3; k++) { const q = from + i * 12 + 2 - k; r[p + 2 - k] = Math.round(255 * Math.pow((LIN[d[q]] + LIN[d[q + 4]] + LIN[d[q + 8]]) / 3, 1 / 2.2)); } }
    return r;
  }
  return d;
}
function repack([o, n]) {
  const z = b.subarray(o, o + n); let e = n - 22; while (e >= 0 && z.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) return z;
  const files = []; let p = z.readUInt32LE(e + 16);
  for (let k = z.readUInt16LE(e + 10); k > 0; k--) {
    const m = z.readUInt16LE(p + 10), cs = z.readUInt32LE(p + 20), us = z.readUInt32LE(p + 24), nl = z.readUInt16LE(p + 28), skip = nl + z.readUInt16LE(p + 30) + z.readUInt16LE(p + 32), lo = z.readUInt32LE(p + 42), name = z.subarray(p + 46, p + 46 + nl); p += 46 + skip;
    const s = lo + 30 + z.readUInt16LE(lo + 26) + z.readUInt16LE(lo + 28), low = name.toString('latin1').toLowerCase(), d = z.subarray(s, s + cs), x = path.extname(low);
    if (seen0 && !seen0.has(low.replace(/\\/g, '/'))) { (log['files not read'] ??= [0, 0, 0]); log['files not read'][0]++; log['files not read'][1] += cs; continue; }
    let r = m === 0 ? slim(low, d) : d, how = m; const us0 = r.length, a = m === 0 && x === '.vtf' ? apart(r) : null; if (a) { r = a; how = DXT_APART; }
    (log[x] ??= [0, 0, 0]); log[x][0]++; log[x][1] += cs; log[x][2] += r.length; files.push({ name, m: how, us: m === 0 ? us0 : us, d: r, x });
  }
  files.sort((u, v) => (u.x < v.x ? -1 : u.x > v.x ? 1 : 0)); // the order within a kind stays
  const parts = [], dirs = []; let q = 0;
  for (const f of files) {
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(10, 4); l.writeUInt16LE(f.m, 8); l.writeUInt32LE(f.d.length, 18); l.writeUInt32LE(f.us, 22); l.writeUInt16LE(f.name.length, 26);
    const h = Buffer.alloc(46); h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE(10, 4); h.writeUInt16LE(10, 6); h.writeUInt16LE(f.m, 10); h.writeUInt32LE(f.d.length, 20); h.writeUInt32LE(f.us, 24); h.writeUInt16LE(f.name.length, 28); h.writeUInt32LE(q, 42);
    parts.push(l, f.name, f.d); dirs.push(h, f.name); q += 30 + f.name.length + f.d.length;
  }
  const cd = Buffer.concat(dirs), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(q, 16); return Buffer.concat([...parts, cd, end]);
}
// ---- the map with only the lumps that are read
const has = (i) => at(i)[1] > 0, unread = new Set(INSTEAD.filter(([x]) => has(x)).map(([, y]) => y)), empty = has(56) && has(55) && blank(b, { ofs: at(56)[0], len: at(56)[1] }), head = Buffer.from(b.subarray(0, 1036)), body = []; let end = 1036; const [glo, gln] = at(35);
if (empty) { for (const i of [51, 55]) unread.delete(i); for (const i of [52, 56]) unread.add(i); } // CS:GO: the light around is only in the HDR one
for (const i of [...Array(64).keys()].sort((x, y) => at(x)[0] - at(y)[0])) {
  const [o, n] = at(i); if (!n) continue; let d = b.subarray(o, o + n);
  if (!READ_LUMPS.has(i) || unread.has(i)) { log['lumps not read'] ??= [0, 0, 0]; log['lumps not read'][0]++; log['lumps not read'][1] += n; head.writeInt32LE(0, 8 + i * 16); head.writeInt32LE(0, 12 + i * 16); continue; }
  if (i === 40) d = repack([o, n]);
  if (i === 35) { d = Buffer.from(d); for (let k = 0; k < d.readInt32LE(0); k++) { const x = 4 + k * 16 + 8; d.writeInt32LE(d.readInt32LE(x) - glo + end, x); } } // the game lump's own parts are placed from the start of the file
  head.writeInt32LE(end, 8 + i * 16); head.writeInt32LE(d.length, 12 + i * 16); body.push(d); end += d.length; const pad = -end & 3; if (pad) { body.push(Buffer.alloc(pad)); end += pad; }
}
const r = Buffer.concat([head, ...body]), z = zlib.zstdCompressSync(r, { params: { [c.ZSTD_c_compressionLevel]: Number(level), [c.ZSTD_c_windowLog]: 25 } });
const t0 = performance.now(), back = decompress(new Uint8Array(z)), ms = performance.now() - t0; if (Buffer.compare(Buffer.from(back.buffer, back.byteOffset, back.length), r)) throw new Error('does not come back the same');
// ---- both opened: everything the viewer gets must be equal
let seen = 0; const diffs = []; function same(x, y, p) {
  if (diffs.length > 9 || Object.is(x, y)) return; seen++;
  if (ArrayBuffer.isView(x) && ArrayBuffer.isView(y)) { if (x.byteLength !== y.byteLength || Buffer.compare(Buffer.from(x.buffer, x.byteOffset, x.byteLength), Buffer.from(y.buffer, y.byteOffset, y.byteLength))) diffs.push(p + ' (numbers)'); return; }
  if (x instanceof Map && y instanceof Map) return same([...x], [...y], p); if (x instanceof Set && y instanceof Set) return same([...x], [...y], p);
  if (!x || !y || typeof x !== 'object' || typeof y !== 'object') { if (typeof x !== 'function') diffs.push(`${p}: ${String(x).slice(0, 40)} / ${String(y).slice(0, 40)}`); return; }
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (!/^(ms|time|took)$/.test(k)) same(x[k], y[k], `${p}.${k}`);
}
if (before) same(before, await open(r), 'map');
for (const [k, v] of Object.entries(log)) if (v[1] > 5e5) console.log(k, v[0], (v[1] / 1e6).toFixed(1), '->', (v[2] / 1e6).toFixed(1), 'MB');
console.log(path.basename(src), 'raw', (b.length / 1e6).toFixed(1), '->', (r.length / 1e6).toFixed(1), 'MB; packed', (z.length / 1e6).toFixed(1), 'MB; unpacked here in', (ms / 1000).toFixed(1), 's;', diffs.length ? 'DIFFERENT: ' + diffs.join(' | ') : `the same map (${seen} parts compared)`);
if (diffs.length) process.exit(1); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, z);
