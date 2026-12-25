// Minimal LZMA (LZMA1) decoder, after the public-domain LzmaSpec reference.
// Used for compressed BSP lumps ("LZMA" header) and LZMA entries (method 14) in the pakfile.
// A TF2 map has tens of megabytes of it, a bit at a time, so the one step that reads a bit is written out at each of its places
// (the lines with `bound`) instead of being a function: its numbers then stay in the processor's registers, twice as fast.

/**
 * Decode a raw LZMA stream.
 * @param {Uint8Array} src  bytes; the range coder starts at `pos`
 * @param {number} pos      offset of the stream in src
 * @param {number} propByte lc/lp/pb packed as (pb * 5 + lp) * 9 + lc
 * @param {number} outSize  number of bytes to produce (decoding also stops at an end marker)
 */
export function lzmaDecode(src, pos, propByte, outSize) {
  if (propByte >= 9 * 5 * 5) throw new Error('bad LZMA properties');
  const lc = propByte % 9, lp = ((propByte / 9) | 0) % 5, pb = (propByte / 45) | 0, lcShift = 8 - lc, pbMask = (1 << pb) - 1, lpMask = (1 << lp) - 1;
  const out = new Uint8Array(outSize);
  // every probability in one table: where each kind starts
  const REP = 192, G0 = 204, G1 = 216, G2 = 228, LONG = 240, SLOT = 432, DIST = 688, ALIGN = 803, LEN = 819, REPLEN = 1333, LIT = 1847;
  const P = new Uint16Array(LIT + (0x300 << (lc + lp))).fill(1024);
  // the range decoder: both are unsigned 32-bit numbers kept as signed ones
  let range = -1, code = 0, bound = 0, i = 0, v = 0, b = 0;
  pos++; // first byte is always 0
  for (let k = 0; k < 4; k++) code = (code << 8) | src[pos++];
  let at = 0, state = 0, rep0 = 0, rep1 = 0, rep2 = 0, rep3 = 0;
  while (at < outSize) {
    const ps = at & pbMask;
    i = (state << 4) + ps; v = P[i]; bound = Math.imul(range >>> 11, v); if ((code >>> 0) < (bound >>> 0)) { range = bound; P[i] = v + ((2048 - v) >> 5); b = 0; } else { range = (range - bound) | 0; code = (code - bound) | 0; P[i] = v - (v >> 5); b = 1; } if ((range & 0xFF000000) === 0) { range <<= 8; code = (code << 8) | src[pos++]; }
    if (b === 0) { // one byte
      const base = LIT + 0x300 * (((at & lpMask) << lc) + ((at > 0 ? out[at - 1] : 0) >> lcShift));
      let sym = 1;
      if (state >= 7) {
        let mb = out[at - rep0 - 1];
        do {
          const m = (mb >> 7) & 1; mb <<= 1;
          i = base + ((1 + m) << 8) + sym; v = P[i]; bound = Math.imul(range >>> 11, v); if ((code >>> 0) < (bound >>> 0)) { range = bound; P[i] = v + ((2048 - v) >> 5); b = 0; } else { range = (range - bound) | 0; code = (code - bound) | 0; P[i] = v - (v >> 5); b = 1; } if ((range & 0xFF000000) === 0) { range <<= 8; code = (code << 8) | src[pos++]; }
          sym = (sym << 1) | b;
          if (m !== b) break;
        } while (sym < 0x100);
      }
      while (sym < 0x100) { i = base + sym; v = P[i]; bound = Math.imul(range >>> 11, v); if ((code >>> 0) < (bound >>> 0)) { range = bound; P[i] = v + ((2048 - v) >> 5); b = 0; } else { range = (range - bound) | 0; code = (code - bound) | 0; P[i] = v - (v >> 5); b = 1; } if ((range & 0xFF000000) === 0) { range <<= 8; code = (code << 8) | src[pos++]; } sym = (sym << 1) | b; }
      out[at++] = sym;
      state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
      continue;
    }
    i = REP + state; v = P[i]; bound = Math.imul(range >>> 11, v); if ((code >>> 0) < (bound >>> 0)) { range = bound; P[i] = v + ((2048 - v) >> 5); b = 0; } else { range = (range - bound) | 0; code = (code - bound) | 0; P[i] = v - (v >> 5); b = 1; } if ((range & 0xFF000000) === 0) { range <<= 8; code = (code << 8) | src[pos++]; }
    const again = b === 1; // a distance used before
    if (again) {
      if (at === 0) throw new Error('corrupt LZMA data');
      i = G0 + state; v = P[i]; bound = Math.imul(range >>> 11, v); if ((code >>> 0) < (bound >>> 0)) { range = bound; P[i] = v + ((2048 - v) >> 5); b = 0; } else { range = (range - bound) | 0; code = (code - bound) | 0; P[i] = v - (v >> 5); b = 1; } if ((range & 0xFF000000) === 0) { range <<= 8; code = (code << 8) | src[pos++]; }
      if (b === 0) {
        i = LONG + (state << 4) + ps; v = P[i]; bound = Math.imul(range >>> 11, v); if ((code >>> 0) < (bound >>> 0)) { range = bound; P[i] = v + ((2048 - v) >> 5); b = 0; } else { range = (range - bound) | 0; code = (code - bound) | 0; P[i] = v - (v >> 5); b = 1; } if ((range & 0xFF000000) === 0) { range <<= 8; code = (code << 8) | src[pos++]; }
        if (b === 0) { state = state < 7 ? 9 : 11; out[at] = out[at - rep0 - 1]; at++; continue; }
      } else {
        let dist = rep1;
        i = G1 + state; v = P[i]; bound = Math.imul(range >>> 11, v); if ((code >>> 0) < (bound >>> 0)) { range = bound; P[i] = v + ((2048 - v) >> 5); b = 0; } else { range = (range - bound) | 0; code = (code - bound) | 0; P[i] = v - (v >> 5); b = 1; } if ((range & 0xFF000000) === 0) { range <<= 8; code = (code << 8) | src[pos++]; }
        if (b === 1) { i = G2 + state; v = P[i]; bound = Math.imul(range >>> 11, v); if ((code >>> 0) < (bound >>> 0)) { range = bound; P[i] = v + ((2048 - v) >> 5); b = 0; } else { range = (range - bound) | 0; code = (code - bound) | 0; P[i] = v - (v >> 5); b = 1; } if ((range & 0xFF000000) === 0) { range <<= 8; code = (code << 8) | src[pos++]; } if (b === 0) dist = rep2; else { dist = rep3; rep3 = rep2; } rep2 = rep1; }
        rep1 = rep0; rep0 = dist;
      }
    } else { rep3 = rep2; rep2 = rep1; rep1 = rep0; }
    // the length: choice, choice2, low[16][8], mid[16][8], high[256]
    const L = again ? REPLEN : LEN;
    let base = L + 2 + ps * 8, bits = 3, len = 0, m = 1;
    i = L; v = P[i]; bound = Math.imul(range >>> 11, v); if ((code >>> 0) < (bound >>> 0)) { range = bound; P[i] = v + ((2048 - v) >> 5); b = 0; } else { range = (range - bound) | 0; code = (code - bound) | 0; P[i] = v - (v >> 5); b = 1; } if ((range & 0xFF000000) === 0) { range <<= 8; code = (code << 8) | src[pos++]; }
    if (b === 1) { i = L + 1; v = P[i]; bound = Math.imul(range >>> 11, v); if ((code >>> 0) < (bound >>> 0)) { range = bound; P[i] = v + ((2048 - v) >> 5); b = 0; } else { range = (range - bound) | 0; code = (code - bound) | 0; P[i] = v - (v >> 5); b = 1; } if ((range & 0xFF000000) === 0) { range <<= 8; code = (code << 8) | src[pos++]; } if (b === 0) { base = L + 130 + ps * 8; len = 8; } else { base = L + 258; bits = 8; len = 16; } }
    for (let n = bits; n > 0; n--) { i = base + m; v = P[i]; bound = Math.imul(range >>> 11, v); if ((code >>> 0) < (bound >>> 0)) { range = bound; P[i] = v + ((2048 - v) >> 5); b = 0; } else { range = (range - bound) | 0; code = (code - bound) | 0; P[i] = v - (v >> 5); b = 1; } if ((range & 0xFF000000) === 0) { range <<= 8; code = (code << 8) | src[pos++]; } m = (m << 1) | b; }
    len += m - (1 << bits);
    if (again) state = state < 7 ? 8 : 11;
    else {
      state = state < 7 ? 7 : 10;
      base = SLOT + ((len < 3 ? len : 3) << 6); m = 1;
      for (let n = 0; n < 6; n++) { i = base + m; v = P[i]; bound = Math.imul(range >>> 11, v); if ((code >>> 0) < (bound >>> 0)) { range = bound; P[i] = v + ((2048 - v) >> 5); b = 0; } else { range = (range - bound) | 0; code = (code - bound) | 0; P[i] = v - (v >> 5); b = 1; } if ((range & 0xFF000000) === 0) { range <<= 8; code = (code << 8) | src[pos++]; } m = (m << 1) | b; }
      const slot = m - 64;
      if (slot < 4) rep0 = slot;
      else {
        const nd = (slot >> 1) - 1;
        let dist = (2 | (slot & 1)) * 2 ** nd, rest = nd, low = 0;
        if (slot < 14) base = DIST + dist - slot;
        else {
          let top = 0; // bits of even odds
          for (let n = nd - 4; n > 0; n--) {
            range >>>= 1;
            if ((code >>> 0) >= (range >>> 0)) { code = (code - range) | 0; top = top * 2 + 1; } else top *= 2;
            if ((range & 0xFF000000) === 0) { range <<= 8; code = (code << 8) | src[pos++]; }
          }
          dist += top * 16; base = ALIGN; rest = 4;
        }
        m = 1;
        for (let n = 0; n < rest; n++) { i = base + m; v = P[i]; bound = Math.imul(range >>> 11, v); if ((code >>> 0) < (bound >>> 0)) { range = bound; P[i] = v + ((2048 - v) >> 5); b = 0; } else { range = (range - bound) | 0; code = (code - bound) | 0; P[i] = v - (v >> 5); b = 1; } if ((range & 0xFF000000) === 0) { range <<= 8; code = (code << 8) | src[pos++]; } m = (m << 1) | b; low |= b << n; }
        dist += low;
        if (dist === 0xFFFFFFFF) break; // end marker
        rep0 = dist;
      }
      if (rep0 >= at) throw new Error('corrupt LZMA data');
    }
    len += 2; if (len > outSize - at) len = outSize - at;
    for (let from = at - rep0 - 1; len > 0; len--) out[at++] = out[from++];
  }
  return at === outSize ? out : out.subarray(0, at);
}

/** Valve's lump header: "LZMA", actualSize, lzmaSize, 5 property bytes, then the stream. */
export function isValveLzma(u8, ofs) {
  return u8[ofs] === 0x4C && u8[ofs + 1] === 0x5A && u8[ofs + 2] === 0x4D && u8[ofs + 3] === 0x41;
}
export function decodeValveLzma(u8, ofs) {
  const dv = new DataView(u8.buffer, u8.byteOffset);
  const actual = dv.getUint32(ofs + 4, true);
  return lzmaDecode(u8, ofs + 17, u8[ofs + 12], actual);
}
