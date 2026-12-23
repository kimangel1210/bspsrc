// Ropes (전선): move_rope / keyframe_rope hang from their own place to the entity their NextKey names. The shape is the
// one the game lets them settle into: ten points joined by springs, 5 s of falling at 50 steps a second (public SDK:
// rope.cpp, c_rope.cpp, rope_physics.cpp, simple_physics.cpp), worked out once when the map opens. No wind.
// No DOM, no three.js.
const num = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const NODES = { 0: 10, 1: 4, 2: 2 }; // by Type: rope, half stiff, stiff
const STEP = 1 / 50, FALL = -1500 * STEP * STEP * 0.5, DAMP = 0.98;

/** where n points between a and b come to rest; b null: hangs free from a */
export function hang(a, b, length, n) {
  const end = b || a, pos = [], prev = [], link = Math.max(0, length) / (n - 1);
  for (let i = 0; i < n; i++) { const t = i / (n - 1), p = [0, 1, 2].map((k) => a[k] + (end[k] - a[k]) * t); pos.push(p); prev.push(p.slice()); }
  for (let step = 0; step < 250; step++) {
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      const x = pos[i][k];
      pos[i][k] = x + (x - prev[i][k]) * DAMP + (k === 2 ? FALL : 0);
      prev[i][k] = x;
    }
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < n - 1; i++) {
        const p = pos[i], q = pos[i + 1], d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        if (d <= link) continue; // it only pulls
        const f = 0.5 * (1 - link / d);
        for (let k = 0; k < 3; k++) { const v = (p[k] - q[k]) * f; p[k] -= v; q[k] += v; }
      }
      pos[0] = a.slice();
      if (b) pos[n - 1] = b.slice();
    }
  }
  return pos;
}
// a smooth line through the points, `extra` more between each two (Catmull-Rom)
export function smooth(pts, extra) {
  const out = [], n = pts.length, P = (i) => pts[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i++) for (let j = 0; j <= extra; j++) {
    const t = j / (extra + 1), t2 = t * t, t3 = t2 * t, [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    out.push([0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3)));
  }
  out.push(pts[n - 1]);
  return out;
}
/** every rope of the map: { points, width, material } */
export function mapRopes(ents) {
  const at = new Map(), out = [];
  for (const e of ents) if (e.name && !at.has(e.name)) at.set(e.name, e);
  for (const e of ents) {
    if (e.cls !== 'move_rope' && e.cls !== 'keyframe_rope') continue;
    const kv = e.kv, to = kv.nextkey && at.get(kv.nextkey.toLowerCase()), loose = num(kv.dangling, 0) !== 0;
    if (!to && !loose) continue; // the last point of a chain
    const a = e.origin, b = to ? to.origin : a, dist = Math.floor(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
    if (to && dist < 1) continue;
    const slack = Math.trunc(num(kv.slack, 0)), n = NODES[Math.trunc(num(kv.type, 0))] || (kv.type ? 2 : 10);
    let pts;
    if (loose) {
      pts = hang(a, null, dist + slack - 100, n);
      if (!(dist + slack - 100 > 0)) continue;
    } else pts = hang(a, b, dist + slack - 100, n);
    out.push({ points: smooth(pts, Math.max(0, Math.min(8, Math.trunc(num(kv.subdiv, 2))))), width: num(kv.width, 2), material: String(kv.ropematerial || 'cable/cable').toLowerCase().replace(/\\/g, '/').replace(/\.vmt$/, '') });
  }
  return out;
}
