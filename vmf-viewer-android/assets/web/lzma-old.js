// The decoder as it was up to v1.16.10-4, only for ?old (comparing how long maps take to open).
// Minimal LZMA (LZMA1) decoder, after the public-domain LzmaSpec reference.
// Used for compressed BSP lumps ("LZMA" header) and LZMA entries (method 14) in the pakfile.

/**
 * Decode a raw LZMA stream.
 * @param {Uint8Array} src  bytes; the range coder starts at `pos`
 * @param {number} pos      offset of the stream in src
 * @param {number} propByte lc/lp/pb packed as (pb * 5 + lp) * 9 + lc
 * @param {number} outSize  number of bytes to produce (decoding also stops at an end marker)
 */
export function lzmaDecode(src, pos, propByte, outSize) {
  let d = propByte;
  if (d >= 9 * 5 * 5) throw new Error('bad LZMA properties');
  const lc = d % 9; d = (d / 9) | 0;
  const lp = d % 5, pb = (d / 5) | 0;
  const out = new Uint8Array(outSize);
  let outPos = 0;

  // range decoder
  let range = 0xFFFFFFFF, code = 0;
  pos++; // first byte is always 0
  for (let i = 0; i < 4; i++) code = (code * 256 + (src[pos++] | 0)) >>> 0;
  const bit = (p, i) => {
    const v = p[i];
    const bound = (range >>> 11) * v;
    let b;
    if (code < bound) { range = bound; p[i] = v + ((2048 - v) >>> 5); b = 0; }
    else { range -= bound; code -= bound; p[i] = v - (v >>> 5); b = 1; }
    if (range < 0x1000000) { range = (range * 256) >>> 0; code = (code * 256 + (src[pos++] | 0)) >>> 0; }
    return b;
  };
  const direct = (n) => {
    let res = 0;
    for (; n > 0; n--) {
      range >>>= 1;
      let b = 0;
      if (code >= range) { code -= range; b = 1; }
      res = res * 2 + b;
      if (range < 0x1000000) { range = (range * 256) >>> 0; code = (code * 256 + (src[pos++] | 0)) >>> 0; }
    }
    return res;
  };
  const tree = (n, p, base) => { let m = 1; for (let i = 0; i < n; i++) m = (m << 1) + bit(p, base + m); return m - (1 << n); };
  const rtree = (n, p, base) => { let m = 1, s = 0; for (let i = 0; i < n; i++) { const b = bit(p, base + m); m = (m << 1) + b; s |= b << i; } return s; };
  const probs = (n) => new Uint16Array(n).fill(1024);

  const lit = probs(0x300 << (lc + lp));
  const isMatch = probs(12 << 4), isRep = probs(12), isRepG0 = probs(12), isRepG1 = probs(12), isRepG2 = probs(12), isRep0Long = probs(12 << 4);
  const posSlot = probs(4 << 6), posDec = probs(115), align = probs(16);
  const lenDec = probs(514), repLenDec = probs(514); // choice, choice2, low[16][8], mid[16][8], high[256]
  const decLen = (p, ps) => {
    if (!bit(p, 0)) return tree(3, p, 2 + ps * 8);
    if (!bit(p, 1)) return 8 + tree(3, p, 130 + ps * 8);
    return 16 + tree(8, p, 258);
  };

  let state = 0, rep0 = 0, rep1 = 0, rep2 = 0, rep3 = 0;
  const pbMask = (1 << pb) - 1, lpMask = (1 << lp) - 1;
  while (outPos < outSize) {
    const ps = outPos & pbMask;
    if (!bit(isMatch, (state << 4) + ps)) {
      const prev = outPos ? out[outPos - 1] : 0;
      const base = 0x300 * (((outPos & lpMask) << lc) + (prev >> (8 - lc)));
      let sym = 1;
      if (state >= 7) {
        let mb = out[outPos - rep0 - 1];
        do {
          const m = (mb >> 7) & 1; mb <<= 1;
          const b = bit(lit, base + ((1 + m) << 8) + sym);
          sym = (sym << 1) | b;
          if (m !== b) break;
        } while (sym < 0x100);
      }
      while (sym < 0x100) sym = (sym << 1) | bit(lit, base + sym);
      out[outPos++] = sym - 0x100;
      state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
      continue;
    }
    let len;
    if (bit(isRep, state)) {
      if (!outPos) throw new Error('corrupt LZMA data');
      if (!bit(isRepG0, state)) {
        if (!bit(isRep0Long, (state << 4) + ps)) {
          state = state < 7 ? 9 : 11;
          out[outPos] = out[outPos - rep0 - 1]; outPos++;
          continue;
        }
      } else {
        let dist;
        if (!bit(isRepG1, state)) dist = rep1;
        else { if (!bit(isRepG2, state)) dist = rep2; else { dist = rep3; rep3 = rep2; } rep2 = rep1; }
        rep1 = rep0; rep0 = dist;
      }
      len = decLen(repLenDec, ps);
      state = state < 7 ? 8 : 11;
    } else {
      rep3 = rep2; rep2 = rep1; rep1 = rep0;
      len = decLen(lenDec, ps);
      state = state < 7 ? 7 : 10;
      const slot = tree(6, posSlot, Math.min(len, 3) << 6);
      if (slot < 4) rep0 = slot;
      else {
        const nd = (slot >> 1) - 1;
        let dist = (2 | (slot & 1)) * 2 ** nd;
        if (slot < 14) dist += rtree(nd, posDec, dist - slot);
        else dist += direct(nd - 4) * 16 + rtree(4, align, 0);
        if (dist === 0xFFFFFFFF) break; // end marker
        rep0 = dist;
      }
      if (rep0 >= outPos) throw new Error('corrupt LZMA data');
    }
    len += 2;
    for (let src0 = outPos - rep0 - 1; len > 0 && outPos < outSize; len--) out[outPos++] = out[src0++];
  }
  return outPos === outSize ? out : out.subarray(0, outPos);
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
