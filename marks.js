// What a melee hit leaves on the thing it met. Which mark, on which material and how large is the public SDK's (baseentity_shared.cpp
// DamageDecal, decals.cpp TranslateDecalForGameMaterial, fx_impact.cpp Impact) with the game's own scripts (decals_subrect.txt,
// surfaceproperties*.txt), read by tools/tf/markpack.mjs into the bundle's marks.json. How the engine lays a decal over several surfaces is
// not public: this follows what the map's own decals do here (bsp.js). Pure JavaScript; app.js draws and plays.
export const MARK_FILE = 'marks.bin.gz'; // in each game's place in the bucket
export const MOST = 200; // mp_decals

export class MarkTable {
  /** t: { letters: { M: 'Impact.Metal' }, marks: { name: [{ world, model }] }, surf: { name: [letter, sound] }, snd: { name: { w, v, pi, l } } } */
  constructor(t) { this.t = t; }
  surf(name) { return this.t.surf[(name || '').toLowerCase()] || this.t.surf.default; }
  /** type: 'club' or 'slash'; see: the entity's rendermode -> one of the pictures { file, w, h, lit }, or null */
  pick(type, surf, see, model, rnd = Math.random) {
    if (type === 'scorch') { const l = this.t.marks.Scorch; return l && see !== 4 ? l[Math.floor(rnd() * l.length) % l.length][model ? 'model' : 'world'] || null : null; } // an explosion's, whatever it is on
    if (type === 'blood') { const l = this.t.marks.Blood; return l && !model && see !== 4 ? l[Math.floor(rnd() * l.length) % l.length].world : null; }
    const letter = this.surf(surf)[0]; let name = 'Impact.Concrete';
    if (see === 4) return null;
    if (see && letter === 'G') name = 'BulletProof'; else if (type === 'slash') name = 'ManhackCut';
    if (name === 'Impact.Concrete' && letter !== 'C') { if (letter === '-') return null; name = this.t.letters[letter] || name; }
    const l = this.t.marks[name]; if (!l) return null;
    return l[Math.floor(rnd() * l.length) % l.length][model ? 'model' : 'world'] || null;
  }
  /** the material's own sound when something strikes it -> { wave, volume, pitch, level }, or null */
  sound(surf, rnd = Math.random) {
    const d = this.t.snd[(this.surf(surf)[1] || '').toLowerCase()]; if (!d) return null;
    const of = ([x, y]) => x + rnd() * (y - x);
    return { wave: d.w[Math.floor(rnd() * d.w.length) % d.w.length], volume: of(d.v), pitch: of(d.pi), level: d.l[0] };
  }
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
/** the picture's right and up on a surface facing n: upright on walls, along the map's x axis on floors and ceilings */
export function axesOf(n) {
  const up = Math.abs(n[2]) > Math.SQRT1_2 ? unit(cross(n, [1, 0, 0])) : unit([-n[2] * n[0], -n[2] * n[1], 1 - n[2] * n[2]]);
  return { up, right: cross(up, n) };
}
// A map's walls are few meshes of very many triangles: the box of every 32 of them, so that a mark need not look at them all. Made once for a mesh
const BLOCK = 96, BOXES = new WeakMap();
export function boxes(P, index) {
  const key = index || P; let B = BOXES.get(key); if (B) return B; const n = index ? index.length : P.length / 3; B = new Float32Array(Math.ceil(n / BLOCK) * 6);
  for (let b = 0, t = 0; t < n; b += 6) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (const end = Math.min(n, t + BLOCK); t < end; t++) { const i = (index ? index[t] : t) * 3, x = P[i], y = P[i + 1], z = P[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    B[b] = x0; B[b + 1] = y0; B[b + 2] = z0; B[b + 3] = x1; B[b + 4] = y1; B[b + 5] = z1;
  }
  BOXES.set(key, B); return B;
}
/** triangles of a mesh near p (in the mesh's own space): calls f([a, b, c], normal), corners as indices. still: its dots never move */
export function near(P, index, p, r, f, still = false) {
  const n = index ? index.length : P.length / 3;
  if (!still || n < BLOCK * 4) { some(P, index, p, r, f, 0, n); return; }
  const B = boxes(P, index);
  for (let b = 0, t = 0; t < n; b += 6, t += BLOCK) if (B[b] <= p[0] + r && B[b + 3] >= p[0] - r && B[b + 1] <= p[1] + r && B[b + 4] >= p[1] - r && B[b + 2] <= p[2] + r && B[b + 5] >= p[2] - r) some(P, index, p, r, f, t, Math.min(n, t + BLOCK));
}
function some(P, index, p, r, f, from, n) {
  const x0 = p[0] - r, x1 = p[0] + r, y0 = p[1] - r, y1 = p[1] + r, z0 = p[2] - r, z1 = p[2] + r;
  for (let t = from; t + 2 < n; t += 3) {
    const a = (index ? index[t] : t) * 3, b = (index ? index[t + 1] : t + 1) * 3, c = (index ? index[t + 2] : t + 2) * 3;
    if ((P[a] < x0 && P[b] < x0 && P[c] < x0) || (P[a] > x1 && P[b] > x1 && P[c] > x1) || (P[a + 1] < y0 && P[b + 1] < y0 && P[c + 1] < y0) || (P[a + 1] > y1 && P[b + 1] > y1 && P[c + 1] > y1)
      || (P[a + 2] < z0 && P[b + 2] < z0 && P[c + 2] < z0) || (P[a + 2] > z1 && P[b + 2] > z1 && P[c + 2] > z1)) continue;
    const at = [a, b, c].map((i) => [P[i], P[i + 1], P[i + 2]]), k = cross(at[1].map((x, i) => x - at[0][i]), at[2].map((x, i) => x - at[0][i]));
    if (Math.hypot(...k) < 1e-6) continue;
    f([a / 3, b / 3, c / 3], unit(k), at);
  }
}
/** how far p is off a triangle it lies over (a little beyond the edge counts), or Infinity */
export function offBy(p, n, at) {
  for (let i = 0; i < 3; i++) { const a = at[i], b = at[(i + 1) % 3]; if (dot(unit(cross(n, b.map((x, k) => x - a[k]))), p.map((x, k) => x - a[k])) < -0.25) return Infinity; }
  return Math.abs(dot(n, p.map((x, k) => x - at[0][k])));
}
/** how far behind p, against n, a triangle (facing tn) is met; from 4 in front of p. Infinity when it is not */
export function through(p, n, tn, at) {
  const d = dot(at[0].map((x, k) => p[k] - x), tn) / dot(n, tn); if (d < -4) return Infinity;
  const q = p.map((x, k) => x - n[k] * d); for (let i = 0; i < 3; i++) if (dot(cross(tn, at[(i + 1) % 3].map((x, k) => x - at[i][k])), q.map((x, k) => x - at[i][k])) < 0) return Infinity;
  return d;
}
/**
 * the picture (w by h, in the middle at p, on a surface facing n) laid over triangles: each { v: three corners, each [x, y, z, ...more] }
 * -> { v: corners cut to the picture, three to a triangle, uv }
 */
export function lay(tris, p, n, w, h) {
  const { up, right } = axesOf(n), v = [], uv = [], deep = Math.max(w, h) / 2;
  const along = (d, size) => (c) => dot(d, [c[0] - p[0], c[1] - p[1], c[2] - p[2]]) / size, s = along(right, w), t = along(up, h), z = along(n, deep * 2);
  const cut = (poly, f) => poly.flatMap((a, i) => { // keeps f >= 0
    const b = poly[(i + 1) % poly.length], x = f(a), y = f(b), r = x >= 0 ? [a] : [];
    if ((x >= 0) !== (y >= 0)) { const k = x / (x - y); r.push(a.map((q, j) => q + (b[j] - q) * k)); }
    return r;
  });
  for (let poly of tris) {
    for (const f of [s, t, z]) { poly = cut(poly, (c) => 0.5 - f(c)); if (poly.length) poly = cut(poly, (c) => 0.5 + f(c)); if (!poly.length) break; }
    for (let k = 1; k + 1 < poly.length; k++) for (const c of [poly[0], poly[k], poly[k + 1]]) { v.push(c); uv.push(0.5 + s(c), 0.5 - t(c)); }
  }
  return { v, uv };
}
