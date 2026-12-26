// A map as small as it goes for the same picture: what the viewer never reads is left out, files of a kind lie together, and it is packed with
// zstd. The result is still a .bsp for this viewer (not for the game). The map is opened before and after and what comes out is compared.
// A TF2 map has its parts packed with LZMA inside: they are unpacked first, as zstd over the whole does better and opens faster.
// MOST=512 takes the textures down to that many px (not the same picture any more: only where the user said so).
// usage: node slimmap.mjs <map.bsp, .bsp.gz or .zst> <out.bsp.zst> <game files> [zstd level: 19]
// game files: a folder; or a downloaded index3.json.gz with its packs/ beside it; or '-', which leaves every file in and compares nothing
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { spawnSync } from 'child_process'; const c = zlib.constants;
const W = new URL('../assets/web/', import.meta.url), { loadBsp, READ_LUMPS, INSTEAD, blank, DXT_APART, WAV_FLAC, ARRANGED, blocksTogether, unpackZip } = await import(new URL('bsp.js', W)), { decompress } = await import(new URL('fzstd.js', W));
const { arranged, arrangedBack, lightApart, lightBack, lightPictures, LIGHT_MARK } = await import(new URL('arrange.js', W));
const { wavBack } = await import(new URL('flac.js', W));
const { decodeValveLzma, isValveLzma, lzmaDecode } = await import(new URL('lzma.js', W));
const [src, out, dir, level = '19'] = process.argv.slice(2), log = {}, first = ((x) => (x[0] === 0x1f && x[1] === 0x8b ? zlib.gunzipSync(x) : x.readUInt32LE(0) === 0xfd2fb528 ? zlib.zstdDecompressSync(x) : x))(fs.readFileSync(src)), b = plain(first);
/** the map with its lumps, and the parts of its game lump, as they are without LZMA (the files packed in it: repack) */
function plain(b) {
  const lumps = [...Array(64).keys()].map((i) => { const o = b.readInt32LE(8 + i * 16), n = b.readInt32LE(12 + i * 16); return o >= 0 && n > 0 && o + n <= b.length ? [i, o, n] : null; }).filter(Boolean);
  const un = (o) => Buffer.from(decodeValveLzma(b, o)), game = lumps.find((l) => l[0] === 35), parts = game ? [...Array(b.readInt32LE(game[1])).keys()].map((k) => game[1] + 4 + k * 16) : [];
  if (!lumps.some(([i, o, n]) => i !== 40 && n > 17 && isValveLzma(b, o)) && !parts.some((o) => b.readUInt16LE(o + 4) & 1)) return b;
  const head = Buffer.from(b.subarray(0, 1036)), body = []; let end = 1036;
  for (let i = 0; i < 64; i++) { head.writeInt32LE(0, 8 + i * 16); head.writeInt32LE(0, 12 + i * 16); }
  for (const [i, o, n] of lumps.sort((x, y) => x[1] - y[1])) {
    let d = b.subarray(o, o + n);
    if (i === 35) {
      const dirs = Buffer.from(b.subarray(o, o + 4 + parts.length * 16)), all = [dirs]; let at = end + dirs.length;
      parts.forEach((q, k) => { const from = b.readInt32LE(q + 8), len = b.readInt32LE(q + 12), flags = b.readUInt16LE(q + 4), x = len <= 0 ? Buffer.alloc(0) : isValveLzma(b, from) ? un(from) : b.subarray(from, from + len), w = 4 + k * 16;
        dirs.writeUInt16LE(flags & ~1, w + 4); dirs.writeInt32LE(at, w + 8); dirs.writeInt32LE(x.length, w + 12); all.push(x); at += x.length; });
      d = Buffer.concat(all);
    } else if (i !== 40 && n > 17 && isValveLzma(b, o)) { d = un(o); head.writeInt32LE(0, 8 + i * 16 + 12); }
    head.writeInt32LE(end, 8 + i * 16); head.writeInt32LE(d.length, 12 + i * 16); body.push(d); end += d.length; const pad = -end & 3; if (pad) { body.push(Buffer.alloc(pad)); end += pad; }
  }
  return Buffer.concat([head, ...body]);
}
const at = (i) => [b.readInt32LE(8 + i * 16), b.readInt32LE(12 + i * 16)];
// ---- opened as it was first: what is read of the files packed in it (the others are left out), and what comes out, to compare with
function packed(list) { // the bucket's own files, as the viewer gets them (hosted.js hostedFs)
  const ix = JSON.parse(zlib.gunzipSync(fs.readFileSync(list))), files = new Map(ix.files.map((f) => [f[0], f])), fd = ix.packs.map((p) => fs.openSync(path.join(path.dirname(list), p)));
  return { get(p) { const f = files.get(p.toLowerCase().replace(/\\/g, '/')); return f ? { size: f[1], orig: f[2] ? [f[2], f[3]] : undefined, read: async () => { const u = Buffer.alloc(f[6] || f[1]); fs.readSync(fd[f[4]], u, 0, u.length, f[5]); return new Uint8Array(f[6] ? zlib.inflateSync(u) : u); } } : undefined; } };
}
const fsx = /\.json\.gz$/.test(dir) ? packed(dir) : dir && dir !== '-' ? { get(p) { const f = path.join(dir, p); return fs.existsSync(f) ? { size: fs.statSync(f).size, read: async () => new Uint8Array(fs.readFileSync(f)) } : undefined; } } : null;
const open = (u, pakSeen) => loadBsp(u.buffer.slice(u.byteOffset, u.byteOffset + u.length), () => {}, { maxTex: +process.env.MOST || 1024, maxExtTex: 512, packed: true, hdr: true, pakSeen, fs: fsx, name: path.basename(src).replace(/(\.bsp)?(\.s)?(\.gz|\.zst)?$/, '.bsp') });
const seen0 = fsx ? new Set() : null, before = fsx ? await open(first, seen0) : null;
// ---- the files packed in it
const LIN = Float32Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.2));
const { guessStripGroupSize } = await import(new URL('mdl.js', W));
const MOST = +process.env.MOST || 1024; // px: the viewer takes no more of a texture packed in a map, at any quality (app.js texLimits)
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
  const r = Buffer.from(d.subarray(0, d.length - size)); if (r.toString('latin1', 44, 48) !== 'SLIM') { r.write('SLIM', 44, 'latin1'); r.writeUInt16LE(W0, 28); r.writeUInt16LE(H0, 30); } r.writeUInt16LE(W0 >> k, 16); r.writeUInt16LE(H0 >> k, 18); r[56] = n - k; return r;
}
/** its DXT blocks taken apart (bsp.js blocksTogether), or null */
function apart(d) {
  if (d.length < 200 || d.readUInt32LE(0) !== 0x00465456) return null; const f = d.readInt32LE(52); if (![13, 14, 15, 20].includes(f)) return null;
  const wide = f === 14 || f === 15, bs = wide ? 16 : 8, n = Math.floor((d.length - 80) / bs), st = d.length - n * bs, p = (4 + st + 3) & ~3, r = Buffer.alloc(p + n * bs);
  r.writeUInt32LE(st + (wide ? 0x80000000 : 0), 0); d.copy(r, 4, 0, st); let q = p;
  for (const [a, l] of wide ? [[0, 2], [2, 6], [8, 4], [12, 4]] : [[0, 4], [4, 4]]) for (let i = 0; i < n; i++, q += l) d.copy(r, q, st + i * bs + a, st + i * bs + a + l);
  if (Buffer.compare(Buffer.from(blocksTogether(new Uint8Array(r), d.length)), d)) throw new Error('blocks do not come back'); return r;
}
/** a WAV of 16 bits with its samples as FLAC (flac.js; needs ffmpeg), or null */
function flac(d) {
  if (d.length < 4096 || d.toString('latin1', 0, 4) !== 'RIFF' || d.toString('latin1', 8, 12) !== 'WAVE') return null;
  let f = 0, from = 0, n = 0; for (let o = 12; o + 8 <= d.length && !from;) { const t = d.toString('latin1', o, o + 4), l = d.readUInt32LE(o + 4); if (t === 'fmt ') f = o + 8; if (t === 'data') { from = o + 8; n = Math.min(l, d.length - from); } o += 8 + l + (l & 1); }
  if (!f || !from) return null; const C = d.readUInt16LE(f + 2); if (d.readUInt16LE(f) !== 1 || d.readUInt16LE(f + 14) !== 16 || C < 1 || C > 2) return null;
  n -= n % (2 * C); const r = spawnSync('ffmpeg', ['-v', 'error', '-f', 's16le', '-ar', '44100', '-ac', String(C), '-i', '-', '-compression_level', '12', '-f', 'flac', '-'], { input: d.subarray(from, from + n), maxBuffer: 1 << 30 });
  if (r.error || r.status) throw new Error('ffmpeg: ' + (r.error || r.stderr)); const h = Buffer.alloc(8), end = d.subarray(from + n); h.writeUInt32LE(from, 0); h.writeUInt32LE(end.length, 4);
  // ffmpeg writes the length into the head only of a file it can go back in: set here
  const s = Buffer.from(r.stdout), T = n / 2 / C; s[21] = (s[21] & 0xf0) | Math.floor(T / 2 ** 32); s.writeUInt32BE(T >>> 0, 22);
  const z = Buffer.concat([h, d.subarray(0, from), end, s]); if (z.length > d.length * 0.97) return null;
  if (Buffer.compare(Buffer.from(wavBack(new Uint8Array(z), d.length)), d)) throw new Error('a sound does not come back'); return z;
}
/** what lays a file out to pack smaller (arrange.js), or null */
function layout(x, d) {
  const steps = [];
  if (x === '.vvd' && d.length > 64 && d.readUInt32LE(0) === 0x56534449) { const o = d.readInt32LE(56), n = Math.floor((d.length - o) / 48); if (o >= 64 && n > 0) steps.push([4, o, n]); }
  else if (x === '.vhv' && d.length > 40 && d.readInt32LE(0) === 2 && d.readUInt32LE(12) === 3) { const o = 40 + d.readInt32LE(20) * 28; if (d.length - o > 6) steps.push([2, o, d.length - o, 3]); }
  else if (x === '.vtx' && d.length > 36 && d.readInt32LE(0) === 7) {
    const v = new DataView(d.buffer, d.byteOffset, d.length), i32 = (o) => v.getInt32(o, true), at = i32(32), sg = guessStripGroupSize(v, at), had = new Set(), used = [];
    for (let b = 0; b < i32(28); b++) { const bo = at + b * 8; for (let m = 0; m < i32(bo); m++) { const mo = bo + i32(bo + 4) + m * 8; for (let l = 0; l < i32(mo); l++) { const lo = mo + i32(mo + 4) + l * 12; for (let k = 0; k < i32(lo); k++) { const me = lo + i32(lo + 4) + k * 9;
      for (let g = 0; g < i32(me); g++) { const go = me + i32(me + 4) + g * sg; for (const [o, n, s, plus] of [[go + i32(go + 4), i32(go), 9, 4], [go + i32(go + 12), i32(go + 8), 2, 0]]) { if (n < 2 || had.has(o)) continue; if (o < 0 || o + n * s > d.length) return null; had.add(o); used.push([o, o + n * s]); steps.push([1, o + plus, n, s]); } } } } } }
    used.sort((p, q) => p[0] - q[0]); for (let i = 1; i < used.length; i++) if (used[i][0] < used[i - 1][1]) return null;
  } else if (x === '.vtf') { // pictures not in blocks: each dot from the one before it or above it, whichever is nearer
    if (d.length < 200 || d.readUInt32LE(0) !== 0x00465456) return null; const minor = d.readUInt32LE(8), w = d.readUInt16LE(16), h = d.readUInt16LE(18), f = d.readInt32LE(52), n = d[56], bpp = { 0: 4, 1: 4, 2: 3, 3: 3, 11: 4, 12: 4, 16: 4, 24: 8 }[f]; if (!bpp || (minor >= 2 && d.readUInt16LE(63) > 1)) return null;
    let one = 0; for (let l = 0; l < n; l++) one += Math.max(1, w >> l) * Math.max(1, h >> l) * bpp;
    let o = -1; if (minor >= 3) for (let i = 0; i < d.readUInt32LE(68); i++) if (d[80 + i * 8] === 0x30 && !d[81 + i * 8] && !d[82 + i * 8]) o = d.readUInt32LE(84 + i * 8);
    if (o < 0) { const lf = d.readInt32LE(57); o = d.readUInt32LE(12) + (lf >= 0 && d[61] ? texSize(lf, d[61], d[62]) : 0); }
    const many = (d.length - o) / one; if (many < 1 || many % 1) return null;
    for (let l = n - 1; l >= 0; l--) { const W = Math.max(1, w >> l), H = Math.max(1, h >> l), size = W * H * bpp; for (let k = 0; k < many; k++, o += size) {
      if (size < 256) continue; const far = (a) => { let s = 0; for (let p = o + a, e = o + size, by = bpp === 8 ? 2 : 1; p < e; p += by * 3) s += by === 2 ? Math.min(4096, Math.abs(d.readUInt16LE(p & ~1) - d.readUInt16LE((p & ~1) - a))) : Math.abs(d[p] - d[p - a]); return s; };
      const a = far(bpp) <= far(W * bpp) ? bpp : W * bpp; steps.push(bpp === 8 ? [3, o, size / 2, a / 2] : [2, o, size, a]); } }
  }
  if (!steps.length) return null; const r = Buffer.from(arranged(new Uint8Array(d), steps));
  if (Buffer.compare(Buffer.from(arrangedBack(new Uint8Array(r), d.length)), d)) throw new Error('a file does not come back'); return r;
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
  if (name.endsWith('.vhv') && d.readInt32LE(0) === 2 && (d.readUInt32LE(12) === 12 || d.readUInt32LE(12) === 4)) { // only what is read: the near model's, without alpha; three colours a vertex: the mean the viewer takes of them (bsp.js vertexLighting)
    const S = d.readUInt32LE(12);
    const nMesh = d.readInt32LE(20), heads = []; let first = 40 + nMesh * 28;
    for (let k = 0; k < nMesh; k++) { const o = 40 + k * 28; if (d.readUInt32LE(o) === 0) heads.push([o, d.readUInt32LE(o + 4), d.readUInt32LE(o + 8)]); }
    if (heads.some(([, n, o]) => o + n * S > d.length || o < first)) return d;
    const r = Buffer.alloc(first + heads.reduce((n, h) => n + h[1] * 3, 0)); d.copy(r, 0, 0, first); r.writeUInt32LE(3, 12); let p = first;
    for (const [o, n, from] of heads) { r.writeUInt32LE(p, o + 8); for (let i = 0; i < n; i++, p += 3) for (let k = 0; k < 3; k++) { const q = from + i * S + 2 - k; if (S === 4) { r[p + 2 - k] = d[q]; continue; } r[p + 2 - k] = Math.round(255 * Math.pow((LIN[d[q]] + LIN[d[q + 4]] + LIN[d[q + 8]]) / 3, 1 / 2.2)); } }
    return r;
  }
  return d;
}
function repack([o, n]) {
  const z = b.subarray(o, o + n); let e = n - 22; while (e >= 0 && z.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) return z;
  const files = [], order = new Map(); let p = z.readUInt32LE(e + 16);
  for (let k = z.readUInt16LE(e + 10); k > 0; k--) {
    const m0 = z.readUInt16LE(p + 10), cs = z.readUInt32LE(p + 20), us = z.readUInt32LE(p + 24), nl = z.readUInt16LE(p + 28), skip = nl + z.readUInt16LE(p + 30) + z.readUInt16LE(p + 32), lo = z.readUInt32LE(p + 42), name = z.subarray(p + 46, p + 46 + nl); p += 46 + skip;
    const s = lo + 30 + z.readUInt16LE(lo + 26) + z.readUInt16LE(lo + 28), low = name.toString('latin1').toLowerCase(), x = path.extname(low); let d = z.subarray(s, s + cs), m = m0;
    const id = low.replace(/\.hdr(?=\.vtf$)/, ''); if (!order.has(id)) order.set(id, order.size); const at = order.get(id);
    if (seen0 && !seen0.has(low.replace(/\\/g, '/'))) { (log['files not read'] ??= [0, 0, 0]); log['files not read'][0]++; log['files not read'][1] += cs; continue; }
    if (m === 14) { d = Buffer.from(lzmaDecode(new Uint8Array(d), 9, d[4], us)); m = 0; }
    if (m >= DXT_APART && m <= ARRANGED) { d = Buffer.from({ [DXT_APART]: blocksTogether, [WAV_FLAC]: wavBack, [ARRANGED]: arrangedBack }[m](new Uint8Array(d), us)); m = 0; }
    let r = m === 0 ? slim(low, d) : d, how = m; const us0 = r.length, a = m === 0 && x === '.vtf' ? apart(r) : null; if (a) { r = a; how = DXT_APART; }
    const y = m === 0 && !a ? layout(x, r) : null; if (y) { r = y; how = ARRANGED; }
    const w = m === 0 && x === '.wav' ? flac(d) : null; if (w) { r = w; how = WAV_FLAC; }
    (log[x] ??= [0, 0, 0]); log[x][0]++; log[x][1] += cs; log[x][2] += r.length; files.push({ name, m: how, us: m === 0 ? us0 : us, d: r, x, at });
  }
  // the order within a kind stays; a baked cube map comes where either of its two pictures first was (the viewer lists them in that order)
  files.sort((u, v) => (u.x < v.x ? -1 : u.x > v.x ? 1 : u.at - v.at));
  const parts = [], dirs = []; let q = 0;
  for (const f of files) {
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(10, 4); l.writeUInt16LE(f.m, 8); l.writeUInt32LE(f.d.length, 18); l.writeUInt32LE(f.us, 22); l.writeUInt16LE(f.name.length, 26);
    const h = Buffer.alloc(46); h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE(10, 4); h.writeUInt16LE(10, 6); h.writeUInt16LE(f.m, 10); h.writeUInt32LE(f.d.length, 20); h.writeUInt32LE(f.us, 24); h.writeUInt16LE(f.name.length, 28); h.writeUInt32LE(q, 42);
    parts.push(l, f.name, f.d); dirs.push(h, f.name); q += 30 + f.name.length + f.d.length;
  }
  const cd = Buffer.concat(dirs), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(q, 16); return Buffer.concat([...parts, cd, end]);
}
// ---- the map with only the lumps that are read
const has = (i) => at(i)[1] > 0, high = b.readInt32LE(4) !== 21 && has(53), // the high range light where the map has it: the plain one goes
  unread = new Set(high ? [[8, 53], [7, 58], [52, 51], [56, 55], [15, 54]].filter(([, y]) => has(y)).map(([x]) => x) : INSTEAD.filter(([x]) => has(x)).map(([, y]) => y)), empty = has(56) && has(55) && blank(b, { ofs: at(56)[0], len: at(56)[1] }), head = Buffer.from(b.subarray(0, 1036)), body = []; let end = 1036; const [glo, gln] = at(35);
if (empty) { for (const i of [51, 55]) unread.delete(i); for (const i of [52, 56]) unread.add(i); } // CS:GO: the light around is only in the HDR one
for (const i of [...Array(64).keys()].sort((x, y) => at(x)[0] - at(y)[0])) {
  const [o, n] = at(i); if (!n) continue; let d = b.subarray(o, o + n);
  if (!READ_LUMPS.has(i) || unread.has(i)) { log['lumps not read'] ??= [0, 0, 0]; log['lumps not read'][0]++; log['lumps not read'][1] += n; head.writeInt32LE(0, 8 + i * 16); head.writeInt32LE(0, 12 + i * 16); continue; }
  if (i === 40) d = repack([o, n]);
  if (i === 35) { d = Buffer.from(d); for (let k = 0; k < d.readInt32LE(0); k++) { const x = 4 + k * 16 + 8; d.writeInt32LE(d.readInt32LE(x) - glo + end, x); } } // the game lump's own parts are placed from the start of the file
  head.writeInt32LE(end, 8 + i * 16); head.writeInt32LE(d.length, 12 + i * 16); body.push(d); end += d.length; const pad = -end & 3; if (pad) { body.push(Buffer.alloc(pad)); end += pad; }
}
const r = Buffer.concat([head, ...body]);
{ // the light on the walls: only the pictures of it that are read (not the three for bumps, nor the styles that can be switched on), laid out by arrange.js
  const l = (i) => ({ ofs: r.readInt32LE(8 + i * 16), len: r.readInt32LE(12 + i * 16) }), k = l(8).len ? 8 : 53, light = l(k), faces = k === 53 && l(58).len ? l(58) : l(7), go = r.readInt32LE(4) === 21, dv = new DataView(r.buffer, r.byteOffset, r.length), kept = Buffer.alloc(light.len);
  if (light.len) {
    for (const [o, w, h] of lightPictures(dv, faces, light, go, l(6))) r.copy(kept, o, light.ofs + o, light.ofs + o + w * h * 4);
    kept.copy(r, light.ofs); lightApart(r, dv, faces, light, go, l(6)); r.writeInt32LE(LIGHT_MARK, 8 + k * 16 + 12);
    const t = Buffer.from(r); lightBack(t, new DataView(t.buffer, t.byteOffset, t.length), faces, light, go, l(6)); if (Buffer.compare(t.subarray(light.ofs, light.ofs + light.len), kept)) { kept.copy(r, light.ofs); r.writeInt32LE(0, 8 + k * 16 + 12); console.log('light: laid out as it was'); }
  }
}
const z = zlib.zstdCompressSync(r, { params: { [c.ZSTD_c_compressionLevel]: Number(level), [c.ZSTD_c_windowLog]: 25 } });
const t0 = performance.now(), back = decompress(new Uint8Array(z)), ms = performance.now() - t0; if (Buffer.compare(Buffer.from(back.buffer, back.byteOffset, back.length), r)) throw new Error('does not come back the same');
// ---- both opened: everything the viewer gets must be equal
let seen = 0; const diffs = []; function same(x, y, p) {
  if (diffs.length > 9 || Object.is(x, y)) return; seen++;
  if (ArrayBuffer.isView(x) && ArrayBuffer.isView(y)) { if (x.byteLength !== y.byteLength || Buffer.compare(Buffer.from(x.buffer, x.byteOffset, x.byteLength), Buffer.from(y.buffer, y.byteOffset, y.byteLength))) diffs.push(p + ' (numbers)'); return; }
  if (x instanceof Map && y instanceof Map) return same([...x], [...y], p); if (x instanceof Set && y instanceof Set) return same([...x], [...y], p);
  if (!x || !y || typeof x !== 'object' || typeof y !== 'object') { if (typeof x !== 'function') diffs.push(`${p}: ${String(x).slice(0, 40)} / ${String(y).slice(0, 40)}`); return; }
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (!/^(ms|time|took)$/.test(k)) same(x[k], y[k], `${p}.${k}`);
}
const bare = async (m) => { for (const c of m.cubeSpots || []) if (c.raw) c.raw = await unpackZip(c.raw); return m; }; // files handed on as they lie in the zip: what is in them counts
if (before) same(await bare(before), await bare(await open(r)), 'map');
if (before) console.log('game files read', before.stats.extTextures, 'missing', Object.entries(before.missing).map(([k, v]) => k + ' ' + (v.size ?? v.length)).join(', '));
for (const [k, v] of Object.entries(log)) if (v[1] > 5e5) console.log(k, v[0], (v[1] / 1e6).toFixed(1), '->', (v[2] / 1e6).toFixed(1), 'MB');
console.log(path.basename(src), 'raw', (first.length / 1e6).toFixed(1), '->', (r.length / 1e6).toFixed(1), 'MB; packed', (z.length / 1e6).toFixed(1), 'MB; unpacked here in', (ms / 1000).toFixed(1), 's;', diffs.length ? 'DIFFERENT: ' + diffs.join(' | ') : `the same map (${seen} parts compared)`);
if (diffs.length) process.exit(1); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, z);
