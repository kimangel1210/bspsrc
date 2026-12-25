// random players running, jumping and ducking around real maps (css/<map> for CS:S) from the official bucket: never inside a wall,
// never out of the map, no broken numbers. usage: node tfwalk.mjs [movement.js] map ...   (a proxy may need NODE_USE_ENV_PROXY=1)
const W = new URL('../assets/web/', import.meta.url).href, args = process.argv.slice(2);
const mod = /\.m?js$/.test(args[0]) ? 'file://' + args.shift() : W + 'movement.js';
const h = await import(W + 'hosted.js'), { loadBsp } = await import(W + 'bsp.js');
const { playerTick, newPlayer, CLASSES, CS_CLASSES, clipBoxToBrush } = await import(mod);
const C = 256;
await Promise.all(args.map(async (name) => {
  const css = name.startsWith('css/'), classes = css ? CS_CLASSES : CLASSES;
  const b = await h.fetchMap(h.HOSTED_DEFAULT + (css ? 'css/' : ''), name.replace('css/', ''), 0), m = await loadBsp(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), () => {}, {});
  const { allBrushes } = await import(W + 'terrain.js'), list = [...allBrushes(m)].filter((x) => !x.k || x.k === 'clip' || x.k === 'disp'), grid = new Map();
  list.forEach((x) => { for (let i = Math.floor(x.min[0] / C); i <= Math.floor(x.max[0] / C); i++) for (let j = Math.floor(x.min[1] / C); j <= Math.floor(x.max[1] / C); j++) { const k = i * 1e5 + j; (grid.get(k) || grid.set(k, []).get(k)).push(x); } });
  const near = (mn, mx, f) => { const seen = new Set(); for (let i = Math.floor(mn[0] / C); i <= Math.floor(mx[0] / C); i++) for (let j = Math.floor(mn[1] / C); j <= Math.floor(mx[1] / C); j++) for (const x of grid.get(i * 1e5 + j) || []) if (!seen.has(x)) { seen.add(x); if ([0, 1, 2].every((k) => x.max[k] >= mn[k] && x.min[k] <= mx[k])) f(x); } };
  const water = m.water || [];
  const env = { baseVel: [0, 0, 0], inWater: (p) => water.some((w) => [0, 1, 2].every((k) => p[k] > w.min[k] && p[k] < w.max[k])),
    trace(a, e0, hf) { const s = [a[0], a[1], a[2] + hf[2]], e = [e0[0], e0[1], e0[2] + hf[2]], t = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false };
      near([0, 1, 2].map((k) => Math.min(s[k], e[k]) - hf[k] - 1), [0, 1, 2].map((k) => Math.max(s[k], e[k]) + hf[k] + 1), (x) => { if (!t.allSolid) clipBoxToBrush(x, s, e, hf, t); }); return t; } };
  let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let stuck = 0, out = 0, nan = 0, dist = 0, idle = 0, n = 0; const t0 = Date.now(), floors = {};
  const N = Math.min(24, m.spawns.length);
  for (let q = 0; q < N; q++) {
    const sp = m.spawns[Math.floor(q * m.spawns.length / N)], o = sp.pos || sp.origin || [sp.x, sp.y, sp.z];
    const P = newPlayer(); P.cls = classes[q % classes.length]; P.placed = true;
    const pos = { x: o[0], y: o[1], z: o[2] + 1 }, vel = { x: 0, y: 0, z: 0 }; let inp = {}, yaw = 0;
    for (let i = 0; i < 1500; i++) {
      if (i % 40 === 0) { yaw += (rnd() - 0.5) * (idle ? 300 : 120); inp = { fwd: rnd() < 0.85 ? 1 : -1, side: Math.round(rnd() * 2 - 1), jump: rnd() < 0.35, duck: rnd() < 0.2, pitch: 0 }; }
      const x = pos.x, y = pos.y;
      playerTick(P, pos, vel, { ...inp, yaw }, env); P.events.length = 0; n++;
      if (![pos.x, pos.y, pos.z, vel.x, vel.y, vel.z].every(Number.isFinite)) { nan++; break; }
      const d = Math.hypot(pos.x - x, pos.y - y); dist += d;
      if (P.stuckLast) stuck++;
      if (P.onGround) { const k = P.surf || 'default'; floors[k] = (floors[k] || 0) + 1; }
      if (pos.z < m.bounds.min[2] - 500) { out++; break; }
    }
  }
  console.log(name, JSON.stringify({ ticks: n, stuckTicks: stuck, fellOut: out, nan, distance: Math.round(dist), msPerTick: +((Date.now() - t0) / n).toFixed(3) }), JSON.stringify(Object.fromEntries(Object.entries(floors).sort((a, b) => b[1] - a[1]).slice(0, 6))));
}));
process.exit(0);
