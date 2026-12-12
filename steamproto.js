// Pieces of the Steam content protocol that need no network: protobuf, AES, chunk and manifest decoding.
// Written from the message definitions (SteamDatabase/Protobufs) and the published CDN formats.

import { lzmaDecode } from './lzma.js';
import { decompress as zstdDecompress } from './fzstd.js';

// ---------------------------------------------------------------- protobuf (just what we use)
/** Decode a message into {field number: [values]}. Varints come back as BigInt, length-delimited as Uint8Array. */
export function pbDecode(u8) {
  const out = {};
  let p = 0;
  const varint = () => {
    let r = 0n, s = 0n;
    for (;;) { const b = u8[p++]; r |= BigInt(b & 0x7f) << s; if (b < 0x80) return r; s += 7n; }
  };
  while (p < u8.length) {
    const key = Number(varint()), f = key >>> 3, wt = key & 7;
    let v;
    if (wt === 0) v = varint();
    else if (wt === 1) { v = new DataView(u8.buffer, u8.byteOffset + p, 8).getBigUint64(0, true); p += 8; }
    else if (wt === 2) { const n = Number(varint()); v = u8.subarray(p, p + n); p += n; }
    else if (wt === 5) { v = new DataView(u8.buffer, u8.byteOffset + p, 4).getUint32(0, true); p += 4; }
    else throw new Error('protobuf: wire type ' + wt);
    (out[f] || (out[f] = [])).push(v);
  }
  return out;
}
const dec = new TextDecoder();
export const pb = {
  num: (m, f, d = 0) => (m[f] ? Number(m[f][0]) : d),
  big: (m, f, d = 0n) => (m[f] ? BigInt(m[f][0]) : d),
  bytes: (m, f) => (m[f] ? m[f][0] : null),
  str: (m, f, d = '') => (m[f] ? dec.decode(m[f][0]) : d),
  msgs: (m, f) => (m[f] || []).map((b) => pbDecode(b)),
  msg: (m, f) => (m[f] ? pbDecode(m[f][0]) : {}),
};
/** Encode [[field, type, value], ...]; type is 'varint' | 'fixed64' | 'bytes' | 'string' | 'bool'. Nested messages go in as bytes. */
export function pbEncode(fields) {
  const parts = [];
  const varint = (v) => { v = BigInt.asUintN(64, BigInt(v)); const b = []; do { let x = Number(v & 0x7fn); v >>= 7n; if (v) x |= 0x80; b.push(x); } while (v); return b; };
  for (const [f, type, value] of fields) {
    if (value === undefined || value === null) continue;
    if (type === 'varint' || type === 'bool') parts.push(...varint((f << 3) | 0), ...varint(type === 'bool' ? (value ? 1 : 0) : value));
    else if (type === 'fixed64') { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(value), true); parts.push(...varint((f << 3) | 1), ...b); }
    else { const b = type === 'string' ? new TextEncoder().encode(value) : value; parts.push(...varint((f << 3) | 2), ...varint(b.length), ...b); }
  }
  return Uint8Array.from(parts);
}

// ---------------------------------------------------------------- AES-256 decryption (FIPS-197)
const SBOX = new Uint8Array(256), INV = new Uint8Array(256);
(() => {
  // multiplicative inverse in GF(2^8), then the affine transform
  let p = 1, q = 1;
  do {
    p = p ^ ((p << 1) & 0xff) ^ (p & 0x80 ? 0x1b : 0);
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xff; if (q & 0x80) q ^= 0x09;
    const x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4));
    SBOX[p] = (x ^ 0x63) & 0xff;
  } while (p !== 1);
  SBOX[0] = 0x63;
  for (let i = 0; i < 256; i++) INV[SBOX[i]] = i;
})();
const xt = (a) => ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff;
const mul = (a, b) => { let r = 0; while (b) { if (b & 1) r ^= a; a = xt(a); b >>= 1; } return r; };
function expandKey(key) {
  const nk = key.length / 4, nr = nk + 6, w = new Uint8Array(16 * (nr + 1));
  w.set(key);
  let rcon = 1;
  for (let i = nk; i < 4 * (nr + 1); i++) {
    let t = w.slice((i - 1) * 4, i * 4);
    if (i % nk === 0) { t = Uint8Array.of(SBOX[t[1]] ^ rcon, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]); rcon = xt(rcon); }
    else if (nk > 6 && i % nk === 4) t = t.map((x) => SBOX[x]);
    for (let k = 0; k < 4; k++) w[i * 4 + k] = w[(i - nk) * 4 + k] ^ t[k];
  }
  return { w, nr };
}
function decryptBlock(ks, inp, out) {
  const { w, nr } = ks, s = new Uint8Array(16);
  for (let i = 0; i < 16; i++) s[i] = inp[i] ^ w[nr * 16 + i];
  for (let r = nr - 1; r >= 0; r--) {
    // inverse shift rows + inverse sub bytes
    const t = new Uint8Array(16);
    for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) t[((c + row) % 4) * 4 + row] = INV[s[c * 4 + row]];
    for (let i = 0; i < 16; i++) t[i] ^= w[r * 16 + i];
    if (r > 0) for (let c = 0; c < 4; c++) {
      const a0 = t[c * 4], a1 = t[c * 4 + 1], a2 = t[c * 4 + 2], a3 = t[c * 4 + 3];
      s[c * 4] = mul(a0, 14) ^ mul(a1, 11) ^ mul(a2, 13) ^ mul(a3, 9);
      s[c * 4 + 1] = mul(a0, 9) ^ mul(a1, 14) ^ mul(a2, 11) ^ mul(a3, 13);
      s[c * 4 + 2] = mul(a0, 13) ^ mul(a1, 9) ^ mul(a2, 14) ^ mul(a3, 11);
      s[c * 4 + 3] = mul(a0, 11) ^ mul(a1, 13) ^ mul(a2, 9) ^ mul(a3, 14);
    } else s.set(t);
  }
  out.set(s);
}
// the column mix above is slow per byte; chunk payloads are ~1 MB, so use lookup tables for the hot loop
const M9 = new Uint8Array(256), M11 = new Uint8Array(256), M13 = new Uint8Array(256), M14 = new Uint8Array(256);
for (let i = 0; i < 256; i++) { M9[i] = mul(i, 9); M11[i] = mul(i, 11); M13[i] = mul(i, 13); M14[i] = mul(i, 14); }
function decryptBlockFast(ks, src, so, dst, d0, s, t) {
  const { w, nr } = ks;
  for (let i = 0; i < 16; i++) s[i] = src[so + i] ^ w[nr * 16 + i];
  for (let r = nr - 1; r >= 0; r--) {
    for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) t[((c + row) & 3) * 4 + row] = INV[s[c * 4 + row]];
    const o = r * 16;
    for (let i = 0; i < 16; i++) t[i] ^= w[o + i];
    if (r > 0) for (let c = 0; c < 16; c += 4) {
      const a0 = t[c], a1 = t[c + 1], a2 = t[c + 2], a3 = t[c + 3];
      s[c] = M14[a0] ^ M11[a1] ^ M13[a2] ^ M9[a3];
      s[c + 1] = M9[a0] ^ M14[a1] ^ M11[a2] ^ M13[a3];
      s[c + 2] = M13[a0] ^ M9[a1] ^ M14[a2] ^ M11[a3];
      s[c + 3] = M11[a0] ^ M13[a1] ^ M9[a2] ^ M14[a3];
    } else for (let i = 0; i < 16; i++) dst[d0 + i] = t[i];
  }
}
/** Steam's symmetric encryption: a 16-byte IV encrypted with AES-ECB, then AES-CBC with PKCS#7 padding. */
export function steamDecrypt(data, key) {
  const ks = expandKey(key);
  const iv = new Uint8Array(16);
  decryptBlock(ks, data.subarray(0, 16), iv);
  const n = data.length - 16;
  if (n <= 0 || n % 16) throw new Error('암호 블록 길이가 맞지 않습니다');
  const out = new Uint8Array(n), s = new Uint8Array(16), t = new Uint8Array(16);
  let prev = iv;
  for (let o = 0; o < n; o += 16) {
    decryptBlockFast(ks, data, 16 + o, out, o, s, t);
    for (let i = 0; i < 16; i++) out[o + i] ^= prev[i];
    prev = data.subarray(16 + o, 32 + o);
  }
  const pad = out[n - 1];
  if (pad < 1 || pad > 16) throw new Error('복호화 실패 (키가 맞지 않음)');
  return out.subarray(0, n - pad);
}

// ---------------------------------------------------------------- compression
async function streamDecompress(u8, format) {
  const ds = new DecompressionStream(format);
  const buf = await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer();
  return new Uint8Array(buf);
}
export const gunzip = (u8) => streamDecompress(u8, 'gzip');
/** The first file in a zip archive (Steam ships manifests and some chunks this way). */
export async function unzipFirst(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== 0x04034b50) throw new Error('zip 헤더가 아닙니다');
  const method = dv.getUint16(8, true), nameLen = dv.getUint16(26, true), extraLen = dv.getUint16(28, true);
  let csize = dv.getUint32(18, true);
  const start = 30 + nameLen + extraLen;
  if (!csize) { // sizes only in the central directory
    const end = u8.length - 22, cd = dv.getUint32(end + 16, true);
    csize = dv.getUint32(cd + 20, true);
  }
  const body = u8.subarray(start, start + csize);
  if (method === 0) return body;
  if (method === 8) return streamDecompress(body, 'deflate-raw');
  throw new Error('zip 압축 방식 ' + method);
}
const str4 = (u8) => String.fromCharCode(u8[0], u8[1], u8[2], u8[3]);
/** A decrypted CDN chunk: Valve LZMA ("VZa"), Valve zstd ("VSZa") or zip. */
export async function decompressChunk(u8) {
  const head = str4(u8), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), n = u8.length;
  if (head.startsWith('VZa')) {
    // VZa, 4-byte stamp, 5 bytes of LZMA properties, data, crc32, size, "zv"
    const size = dv.getUint32(n - 6, true);
    return lzmaDecode(u8.subarray(0, n - 10), 12, u8[7], size);
  }
  if (head === 'VSZa') {
    // VSZa, crc32, zstd frame, crc32, size, 4 zero bytes, "zsv"
    const size = dv.getUint32(n - 11, true);
    const out = zstdDecompress(u8.subarray(8, n - 15), new Uint8Array(size));
    return out.length === size ? out : out.subarray(0, size);
  }
  if (head === 'PK\u0003\u0004') return unzipFirst(u8);
  throw new Error('알 수 없는 청크 형식 ' + JSON.stringify(head));
}

// ---------------------------------------------------------------- depot manifest
const MAGIC_PAYLOAD = 0x71f617d0, MAGIC_METADATA = 0x1f4812be, MAGIC_SIGNATURE = 0x1b81b817, MAGIC_END = 0x32c415ab;
const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');
/**
 * Parse a manifest (already unzipped). Returns {depot, gid, files: Map(path -> {size, flags, chunks:[{sha, offset, size, csize}]})}.
 * Paths are lower case with forward slashes. Encrypted file names are decrypted with depotKey.
 */
export function parseManifest(u8, depotKey) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let p = 0, payload = null, meta = null;
  while (p + 8 <= u8.length) {
    const magic = dv.getUint32(p, true);
    if (magic === MAGIC_END) break;
    const len = dv.getUint32(p + 4, true), body = u8.subarray(p + 8, p + 8 + len);
    if (magic === MAGIC_PAYLOAD) payload = pbDecode(body);
    else if (magic === MAGIC_METADATA) meta = pbDecode(body);
    else if (magic !== MAGIC_SIGNATURE) throw new Error('매니페스트 형식을 모릅니다');
    p += 8 + len;
  }
  if (!payload || !meta) throw new Error('매니페스트가 비어 있습니다');
  const encrypted = !!pb.num(meta, 4);
  const files = new Map();
  for (const m of pb.msgs(payload, 1)) {
    let name = pb.str(m, 1);
    if (encrypted) {
      const b64 = name.replace(/\s+/g, '');
      const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      name = dec.decode(steamDecrypt(raw, depotKey)).replace(/\0+$/, '');
    }
    name = name.replace(/\\/g, '/').toLowerCase();
    const chunks = pb.msgs(m, 6).map((c) => ({ sha: hex(pb.bytes(c, 1)), offset: Number(pb.big(c, 3)), size: pb.num(c, 4), csize: pb.num(c, 5) }));
    chunks.sort((a, b) => a.offset - b.offset);
    files.set(name, { size: Number(pb.big(m, 2)), flags: pb.num(m, 3), chunks });
  }
  return { depot: pb.num(meta, 1), gid: String(pb.big(meta, 2)), files };
}
