// usage: node laddertest.mjs <css map name>...   climbs every CONTENTS_LADDER brush of the hosted maps with real
// movement ticks: from its foot, looking straight at it and holding W; then stops, looks down and climbs down; then jumps off
const W = new URL('../../assets/web/', import.meta.url).href;
const h = await import(W + 'hosted.js'), { loadBsp } = await import(W + 'bsp.js'), { EntitySystem } = await import(W + 'entities.js');
const { playerTick, newPlayer, CS_CLASSES, clipBoxToBrush, hullOf } = await import(W + 'movement.js');
for (const name of process.argv.slice(2)) {
  const b = await h.fetchMap(h.HOSTED_DEFAULT + 'css/', name, 0), m = await loadBsp(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), () => {}, {});
  const es = new EntitySystem(m, new Proxy({}, { get: () => () => {} }));
  for (const L of m.brushes.filter((x) => x.ladder)) {
    const c = [0, 1].map((k) => (L.min[k] + L.max[k]) / 2), near = m.brushes.filter((x) => [0, 1].every((k) => x.max[k] > c[k] - 300 && x.min[k] < c[k] + 300));
    const env = { inWater: () => false, trace(a, e0, H, skip, noClip) {
      const s = [a[0], a[1], a[2] + H[2]], e = [e0[0], e0[1], e0[2] + H[2]], t = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false };
      for (const x of near) if (!t.allSolid && !(noClip && x.k === 'clip')) clipBoxToBrush(x, s, e, H, t);
      if (!t.allSolid) es.traceBodies(s, e, H, t);
      return t; } };
    let best = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let up = 1; up < 60; up += 6) {
      const P = newPlayer(); P.cls = CS_CLASSES[0];
      const p = { x: dx ? (dx > 0 ? L.max[0] + 17 : L.min[0] - 17) : c[0], y: dy ? (dy > 0 ? L.max[1] + 17 : L.min[1] - 17) : c[1], z: L.min[2] + up }, v = { x: 0, y: 0, z: 0 };
      if (env.trace([p.x, p.y, p.z], [p.x, p.y, p.z], hullOf(P)).startSolid) continue;
      const yaw = Math.atan2(-dy, -dx) * 180 / Math.PI, z0 = p.z, go = (n, i) => { for (let k = 0; k < n; k++) playerTick(P, p, v, { fwd: 0, side: 0, jump: false, duck: false, yaw, pitch: 0, ...i }, env); };
      let on = 0, top = z0, spd = 0;
      for (let k = 0; k < 330; k++) { go(1, { fwd: 1 }); if (P.ladder) { on++; spd = Math.max(spd, v.z); } top = Math.max(top, p.z); }
      if (best && top <= best.top) continue;
      // again: half way up, hold still, then down, then jump off
      const Q = newPlayer(); Object.assign(P, Q, { cls: CS_CLASSES[0] }); Object.assign(p, { x: dx ? (dx > 0 ? L.max[0] + 17 : L.min[0] - 17) : c[0], y: dy ? (dy > 0 ? L.max[1] + 17 : L.min[1] - 17) : c[1], z: z0 }); v.x = v.y = v.z = 0;
      go(Math.round((L.max[2] - z0) / 2 / 3), { fwd: 1 }); const a = p.z; go(60, {}); const still = p.z - a; go(10, { fwd: -1 }); const down = v.z; go(1, { jump: true }); const jump = Math.hypot(v.x, v.y);
      // crouched: up at 0.34 of the speed, without a sound
      Object.assign(P, newPlayer(), { cls: CS_CLASSES[0] }); Object.assign(p, { x: dx ? (dx > 0 ? L.max[0] + 17 : L.min[0] - 17) : c[0], y: dy ? (dy > 0 ? L.max[1] + 17 : L.min[1] - 17) : c[1], z: z0 }); v.x = v.y = v.z = 0;
      for (let k = 0; k < 60 && !P.ducking; k++) go(1, { fwd: k < 3 ? 1 : 0, duck: true }); P.events.length = 0; go(12, { fwd: 1, duck: true }); const slow = v.z, heard = P.events.length;
      best = { top, on, spd, still, down, jump, slow, heard, over: top >= L.max[2] - 1 };
    }
    console.log(name, L.min.map(Math.round) + '', 'h', Math.round(L.max[2] - L.min[2]), best ? `top ${best.over ? 'reached' : 'NOT reached, ' + Math.round(L.max[2] - best.top) + ' short'} speed ${best.spd.toFixed(0)} still ${best.still.toFixed(1)} back ${best.down.toFixed(0)} jump ${best.jump.toFixed(0)} crouched ${best.slow.toFixed(0)} sounds ${best.heard}` : 'no room at its foot');
  }
}
process.exit(0);
