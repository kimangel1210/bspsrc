// Sound files packed in a map (WAV, 16 bits) kept as FLAC by tools/slimmap.mjs, which gives every sample back as it was: half the size.
// Only what that needs of the format (RFC 9639): 16 bits, one or two channels. No checksums are looked at: the tool unpacks what it packed and compares.

/** a FLAC file -> its samples, the channels by turns */
export function flacSamples(src) {
  const d = new Uint8Array(src.length + 16); d.set(src); // room to look ahead past the end
  let bp = 32; // where we are, in bits
  const peek = () => { const i = bp >>> 3, s = bp & 7, v = (d[i] << 24) | (d[i + 1] << 16) | (d[i + 2] << 8) | d[i + 3]; return s ? (v << s) | (d[i + 4] >>> (8 - s)) : v; };
  const bits = (n) => { if (!n) return 0; const v = peek() >>> (32 - n); bp += n; return v; };
  const signed = (n) => { if (!n) return 0; const v = peek() >> (32 - n); bp += n; return v; };
  const zeros = () => { let n = 0; for (;;) { const v = peek(); if (v) { const z = Math.clz32(v); bp += z + 1; return n + z; } if (bp >= src.length * 8) throw new Error('FLAC: ends too early'); n += 32; bp += 32; } };
  if (d[0] !== 0x66 || d[1] !== 0x4c || d[2] !== 0x61 || d[3] !== 0x43) throw new Error('not FLAC');
  let C = 0, total = 0;
  for (let last = 0; !last;) {
    last = bits(1); const type = bits(7), n = bits(24), at = bp;
    if (type === 0) { bp += 80 + 20; C = bits(3) + 1; if (bits(5) + 1 !== 16 || C > 2) throw new Error('FLAC: not 16 bits, one or two channels'); total = bits(4) * 2 ** 32 + bits(32); }
    bp = at + n * 8;
  }
  const out = new Int16Array(total * C), ch = [new Int32Array(65536), new Int32Array(65536)], co = new Int32Array(32);
  const residual = (x, n, order) => {
    const wide = bits(2) ? 5 : 4, po = bits(4), per = n >> po;
    for (let p = 0, i = order; p < 1 << po; p++) {
      const k = bits(wide), end = (p + 1) * per;
      if (k === (1 << wide) - 1) { const w = bits(5); for (; i < end; i++) x[i] = signed(w); continue; }
      for (; i < end; i++) { const q = zeros(), v = ((q << k) | bits(k)) >>> 0; x[i] = (v >>> 1) ^ -(v & 1); }
    }
  };
  const sub = (x, n, bps) => {
    bits(1); const type = bits(6), waste = bits(1) ? zeros() + 1 : 0; bps -= waste;
    if (type === 0) x.fill(signed(bps), 0, n);
    else if (type === 1) for (let i = 0; i < n; i++) x[i] = signed(bps);
    else if (type >= 8 && type <= 12) {
      const o = type - 8; for (let i = 0; i < o; i++) x[i] = signed(bps);
      residual(x, n, o);
      if (o === 1) for (let i = 1; i < n; i++) x[i] += x[i - 1];
      else if (o === 2) for (let i = 2; i < n; i++) x[i] += 2 * x[i - 1] - x[i - 2];
      else if (o === 3) for (let i = 3; i < n; i++) x[i] += 3 * (x[i - 1] - x[i - 2]) + x[i - 3];
      else if (o === 4) for (let i = 4; i < n; i++) x[i] += 4 * (x[i - 1] + x[i - 3]) - 6 * x[i - 2] - x[i - 4];
    } else if (type >= 32) {
      const o = type - 31; for (let i = 0; i < o; i++) x[i] = signed(bps);
      const prec = bits(4) + 1, down = 2 ** signed(5); for (let i = 0; i < o; i++) co[i] = signed(prec);
      residual(x, n, o);
      for (let i = o; i < n; i++) { let s = 0; for (let k = 0; k < o; k++) s += co[k] * x[i - 1 - k]; x[i] += Math.floor(s / down); }
    } else throw new Error('FLAC: unknown part ' + type);
    if (waste) for (let i = 0; i < n; i++) x[i] <<= waste;
  };
  for (let at = 0; at < total;) {
    if (bits(15) !== 0x7ffc) throw new Error('FLAC: out of step');
    bits(1); const bc = bits(4), rc = bits(4), as = bits(4); bits(4);
    const lead = Math.clz32(~(bits(8) << 24)); bp += lead > 1 ? (lead - 1) * 8 : 0; // the frame's number
    const n = bc === 1 ? 192 : bc < 6 ? 576 << (bc - 2) : bc === 6 ? bits(8) + 1 : bc === 7 ? bits(16) + 1 : 256 << (bc - 8);
    bp += rc === 12 ? 8 : rc > 12 ? 16 : 0; bp += 8;
    const [a, b] = ch; sub(a, n, as === 9 ? 17 : 16); if (C > 1) sub(b, n, as === 8 || as === 10 ? 17 : 16);
    let o = at * C;
    if (C === 1) for (let i = 0; i < n; i++) out[o++] = a[i];
    else if (as === 8) for (let i = 0; i < n; i++) { out[o++] = a[i]; out[o++] = a[i] - b[i]; }
    else if (as === 9) for (let i = 0; i < n; i++) { out[o++] = a[i] + b[i]; out[o++] = b[i]; }
    else if (as === 10) for (let i = 0; i < n; i++) { const s = b[i], m = a[i] * 2 + (s & 1); out[o++] = (m + s) >> 1; out[o++] = (m - s) >> 1; }
    else for (let i = 0; i < n; i++) { out[o++] = a[i]; out[o++] = b[i]; }
    at += n; bp = ((bp + 7) & ~7) + 16;
  }
  return out;
}

/** Ours: u32 bytes before the samples, u32 bytes after them, those bytes, then the FLAC file -> the WAV file as it was, size bytes */
export function wavBack(d, size) {
  const v = new DataView(d.buffer, d.byteOffset), a = v.getUint32(0, true), z = v.getUint32(4, true), out = new Uint8Array(size), s = flacSamples(d.subarray(8 + a + z));
  if (a + s.byteLength + z !== size) throw new Error('FLAC: wrong length');
  out.set(d.subarray(8, 8 + a)); out.set(new Uint8Array(s.buffer), a); out.set(d.subarray(8 + a, 8 + a + z), size - z); return out;
}
