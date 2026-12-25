// surf the 60 longest ramps of a real surf map in both directions, holding strafe into the ramp (sv_airaccelerate 150).
// usage: node surftest.mjs surf_xxx.bsp [movement.js]   Prints runs, speed bumps (>3% lost in a tick), dead stops.
const { loadBsp } = await import(new URL('../assets/web/bsp.js', import.meta.url));
import fs from 'fs';
const buf = fs.readFileSync(process.argv[2]);
const out = await loadBsp(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), () => {}, {});
const { allBrushes } = await import(new URL('../assets/web/terrain.js', import.meta.url)), brushes = [...allBrushes(out)].filter((b) => !b.k || b.k === 'clip' || b.k === 'disp');
// broadphase grid
const C = 256, grid = new Map();
brushes.forEach((b, i) => { for (let x = Math.floor(b.min[0] / C); x <= Math.floor(b.max[0] / C); x++) for (let y = Math.floor(b.min[1] / C); y <= Math.floor(b.max[1] / C); y++) { const k = x * 100000 + y; (grid.get(k) || grid.set(k, []).get(k)).push(i); } });
for (const file of [process.argv[3] ? new URL(process.argv[3], 'file://' + process.cwd() + '/').href : new URL('../assets/web/movement.js', import.meta.url).href]) {
  const { playerTick, newPlayer, clipBoxToBrush, CLASSES } = await import(file);
  for (const b of brushes) delete b._tp;
  const env = { airAccel: 150, inWater: () => false, trace(a, e0, h) {
    const s = [a[0], a[1], a[2] + h[2]], e = [e0[0], e0[1], e0[2] + h[2]];
    const tr = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false };
    const mn = [0, 1, 2].map((k) => Math.min(s[k], e[k]) - h[k] - 1), mx = [0, 1, 2].map((k) => Math.max(s[k], e[k]) + h[k] + 1);
    const seen = new Set();
    for (let x = Math.floor(mn[0] / C); x <= Math.floor(mx[0] / C); x++) for (let y = Math.floor(mn[1] / C); y <= Math.floor(mx[1] / C); y++) for (const i of grid.get(x * 100000 + y) || []) {
      if (seen.has(i)) continue; seen.add(i); const br = brushes[i];
      if (br.max[0] < mn[0] || br.min[0] > mx[0] || br.max[1] < mn[1] || br.min[1] > mx[1] || br.max[2] < mn[2] || br.min[2] > mx[2]) continue;
      if (!tr.allSolid) clipBoxToBrush(br, s, e, h, tr);
    }
    return tr; } };
  // ramps: brushes with one surf-slope side, longest first
  const ramps = [];
  for (const b of brushes) { if (b.k) continue; const p = b.planes.find((p) => p.n[2] > 0.05 && p.n[2] < 0.7); if (!p) continue;
    const L = [-p.n[1], p.n[0], 0], ll = Math.hypot(L[0], L[1]); if (ll < 1e-3) continue;
    const len = Math.abs((b.max[0] - b.min[0]) * L[0] / ll) + Math.abs((b.max[1] - b.min[1]) * L[1] / ll);
    ramps.push({ b, p, L: [L[0] / ll, L[1] / ll, 0], len }); }
  ramps.sort((a, b) => b.len - a.len);
  let bumps = 0, ticks = 0, dist = 0, runs = 0, stops = 0;
  for (const r of ramps.slice(0, 60)) for (const dir of [1, -1]) {
    const { b, p } = r, L = r.L.map((x) => x * dir);
    const c = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2);
    // start at the middle of the slope, shifted back along the ramp so there is room ahead
    const back = Math.min(r.len / 2 - 100, 1500);
    if (back < 0) continue;
    const c2 = [c[0] - L[0] * back, c[1] - L[1] * back, c[2]];
    const off = p.d - (p.n[0] * c2[0] + p.n[1] * c2[1] + p.n[2] * c2[2]);
    const sup = Math.abs(p.n[0]) * 24 + Math.abs(p.n[1]) * 24 + Math.abs(p.n[2]) * 41 + 1;
    const ctr = [0, 1, 2].map((k) => c2[k] + p.n[k] * (off + sup));
    const pos = { x: ctr[0], y: ctr[1], z: ctr[2] - 41 };
    if (env.trace([pos.x, pos.y, pos.z], [pos.x, pos.y, pos.z], [24, 24, 41]).startSolid) continue;
    const P = newPlayer(); P.cls = CLASSES[1];
    const vel = { x: L[0] * 1200, y: L[1] * 1200, z: 0 };
    const yaw = Math.atan2(L[1], L[0]) * 180 / Math.PI;
    const right = [Math.sin(yaw * Math.PI / 180), -Math.cos(yaw * Math.PI / 180)];
    const side = right[0] * -p.n[0] + right[1] * -p.n[1] > 0 ? 1 : -1;
    runs++; let prev = null, off2 = 0;
    for (let i = 0; i < 200; i++) {
      const before = [pos.x, pos.y];
      playerTick(P, pos, vel, { yaw, pitch: 0, fwd: 0, side, jump: false, duck: false }, env); ticks++;
      dist += Math.hypot(pos.x - before[0], pos.y - before[1]);
      // still on the ramp plane?
      const dd = p.n[0] * pos.x + p.n[1] * pos.y + p.n[2] * (pos.z + 41) - p.d - (sup - 1);
      if (Math.abs(dd) > 4) { if (++off2 > 5) break; } else off2 = 0;
      const sp = Math.hypot(vel.x, vel.y, vel.z);
      if (prev && i > 3 && (prev - sp) / prev > 0.03) { bumps++; if (sp < 50) { stops++; break; } }
      prev = sp;
    }
  }
  console.log('runs', runs, 'ticks', ticks, 'bumps', bumps, 'dead stops', stops, 'distance', dist.toFixed(0));
}
