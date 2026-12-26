// Source .phy collision models (IVP compact surfaces) → convex pieces in model space.
// Layout: phyheader { size, id, solidCount, checksum } then per solid: int size, then either a
// "VPHY" header (28 bytes) followed by an IVP_Compact_Surface, or a legacy IVP_Compact_Surface.
// Each leaf of the surface's ledge tree is one convex hull ("ledge") with its own points.

const METERS_TO_UNITS = 1 / 0.0254;

/**
 * @param {ArrayBuffer|Uint8Array} data
 * @returns {{ hulls: { points: number[][], planes: { n: number[], d: number }[] }[] } | null}
 */
export function parsePhy(data) {
  const buf = data instanceof Uint8Array ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data;
  const dv = new DataView(buf);
  if (buf.byteLength < 16) return null;
  const headerSize = dv.getInt32(0, true), solidCount = dv.getInt32(8, true);
  if (headerSize !== 16 || solidCount < 1 || solidCount > 128) return null;
  const hulls = [];
  let p = 16;
  for (let s = 0; s < solidCount && p + 4 <= buf.byteLength; s++) {
    const size = dv.getInt32(p, true);
    const start = p + 4;
    if (size <= 0 || start + size > buf.byteLength) break;
    const isVphy = dv.getUint32(start, true) === 0x59485056; // "VPHY"
    const surf = isVphy ? start + 28 : start;
    readSurface(dv, surf, start + size, hulls);
    p = start + size;
  }
  const mass = Number((/"mass"\s+"([^"]+)"/i.exec(new TextDecoder('latin1').decode(new Uint8Array(buf, p))) || [])[1]) || 0; // the text after the solids
  return hulls.length ? { hulls, mass } : null;
}

function readSurface(dv, surf, end, hulls) {
  const rootOfs = dv.getInt32(surf + 32, true);
  const root = surf + rootOfs;
  if (rootOfs <= 0 || root >= end) return;
  const stack = [root];
  let guard = 0;
  while (stack.length && guard++ < 10000) {
    const node = stack.pop();
    if (node < surf || node + 28 > end) continue;
    const right = dv.getInt32(node, true), ledgeOfs = dv.getInt32(node + 4, true);
    if (right === 0) { if (ledgeOfs) readLedge(dv, node + ledgeOfs, end, hulls); continue; }
    stack.push(node + 28, node + right);
  }
}

function readLedge(dv, ledge, end, hulls) {
  if (ledge < 0 || ledge + 16 > end) return;
  const pointOfs = dv.getInt32(ledge, true);
  const nTri = dv.getInt16(ledge + 12, true);
  if (nTri < 4 || nTri > 4096) return;
  const pointBase = ledge + pointOfs;
  const idx = new Map();
  const tris = [];
  for (let t = 0; t < nTri; t++) {
    const o = ledge + 16 + t * 16;
    if (o + 16 > end) return;
    const tri = [];
    for (let e = 0; e < 3; e++) tri.push(dv.getUint32(o + 4 + e * 4, true) & 0xffff);
    tris.push(tri);
  }
  const pt = (i) => {
    if (!idx.has(i)) {
      const o = pointBase + i * 16;
      if (o < 0 || o + 12 > dv.byteLength) return null;
      const x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true);
      // IVP axes → Source axes
      idx.set(i, [x * METERS_TO_UNITS, z * METERS_TO_UNITS, -y * METERS_TO_UNITS]);
    }
    return idx.get(i);
  };
  const triPts = [];
  for (const t of tris) {
    const q = t.map(pt);
    if (q.some((v) => !v || !v.every(Number.isFinite))) return;
    triPts.push(q);
  }
  const points = [...idx.values()];
  const c = [0, 1, 2].map((k) => points.reduce((s, v) => s + v[k], 0) / points.length);
  const planes = [];
  for (const [a, b, d] of triPts) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-6) continue;
    n = [n[0] / l, n[1] / l, n[2] / l];
    let dd = n[0] * a[0] + n[1] * a[1] + n[2] * a[2];
    if (n[0] * c[0] + n[1] * c[1] + n[2] * c[2] > dd) { n = [-n[0], -n[1], -n[2]]; dd = -dd; } // outward
    if (planes.some((q) => q.n[0] * n[0] + q.n[1] * n[1] + q.n[2] * n[2] > 0.9999 && Math.abs(q.d - dd) < 0.05)) continue;
    planes.push({ n, d: dd });
  }
  if (planes.length >= 4) hulls.push({ points, planes });
}
