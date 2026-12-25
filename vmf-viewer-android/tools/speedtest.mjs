// The same player on two versions of the page, tick by tick, at the speeds of surf maps: along the ramps, flung at the engine's top speed, and
// put somewhere else again and again (teleports). Place and speed must be the same to the last digit; also how long a tick takes.
// usage: node speedtest.mjs <older assets/web> <map .bsp/.gz/.zst> [cs|csgo|tf] [folder with the game files]
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { pathToFileURL } from 'url';
const [old, f, game = 'cs', dir] = process.argv.slice(2), raw = fs.readFileSync(f), u = f.endsWith('.zst') ? zlib.zstdDecompressSync(raw, { params: { [zlib.constants.ZSTD_d_windowLogMax]: 27 } }) : f.endsWith('.gz') ? zlib.gunzipSync(raw) : raw;
const fsx = dir ? { get(p) { const q = path.join(dir, p); return fs.existsSync(q) ? { size: fs.statSync(q).size, read: async () => new Uint8Array(fs.readFileSync(q)) } : undefined; } } : null;
const open = async (w) => { const M = await import(w + 'movement.js'), { CollisionWorld } = await import(w + 'vmf.js'), m = await (await import(w + 'bsp.js')).loadBsp(u.buffer.slice(u.byteOffset, u.byteOffset + u.length), () => {}, { fs: fsx, name: 'x' }), world = m.terrain ? new CollisionWorld(m.brushes, m.terrain) : new CollisionWorld(m.brushes), water = m.water && m.water.length ? new CollisionWorld(m.water) : null; let most = 0;
  const env = { baseVel: [0, 0, 0], airAccel: 150, inWater: (p) => !!water && water.boxHits(p, [0.05, 0.05, 0.05]), trace(a, b, h) { const s = [a[0], a[1], a[2] + h[2]], e = [b[0], b[1], b[2] + h[2]], tr = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false };
    world.query([0, 1, 2].map((k) => Math.min(s[k], e[k]) - h[k] - 1), [0, 1, 2].map((k) => Math.max(s[k], e[k]) + h[k] + 1), (br) => { if (!tr.allSolid) M.clipBoxToBrush(br, s, e, h, tr); }); return tr; } };
  return { M, m, env, world, ms: [], get most() { return most; } }; };
const A = await open(pathToFileURL(path.resolve(old) + '/').href), B = await open(new URL('../assets/web/', import.meta.url).href), sides = [A, B];
let seed = 11; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, cls = (M) => ({ cs: M.CS_CLASSES[0], csgo: M.CSGO_CLASSES[0], tf: M.CLASSES[1] })[game], [hx, , hz] = cls(B.M).rules ? cls(B.M).rules.hull.stand : [24, 24, 41];
const ramps = A.m.brushes.filter((b) => !b.k || b.k === 'disp').map((b) => ({ b, p: b.planes.find((p) => p.n[2] > 0.05 && p.n[2] < 0.7) })).filter((r) => r.p).map((r) => { const l = Math.hypot(r.p.n[0], r.p.n[1]) || 1, L = [-r.p.n[1] / l, r.p.n[0] / l]; return { ...r, L, len: Math.abs((r.b.max[0] - r.b.min[0]) * L[0]) + Math.abs((r.b.max[1] - r.b.min[1]) * L[1]) }; }).sort((x, y) => y.len - x.len).slice(0, 80);
const spots = A.m.spawns.map((s) => s.origin), { min, max } = A.m.bounds;
let bad = 0; const start = (kind, k) => {
  if (kind === 'surf') { const r = ramps[k % ramps.length], d = k % 2 ? 1 : -1, { p, b } = r, c = [0, 1, 2].map((q) => (b.min[q] + b.max[q]) / 2), up = Math.abs(p.n[0]) * hx + Math.abs(p.n[1]) * hx + Math.abs(p.n[2]) * hz + 1, back = Math.min(Math.max(r.len / 2 - 100, 0), 1500) * d, c2 = [c[0] - r.L[0] * back, c[1] - r.L[1] * back, c[2]], off = p.d - (p.n[0] * c2[0] + p.n[1] * c2[1] + p.n[2] * c2[2]) + up, v = 1000 + 2400 * rnd(), yaw = Math.atan2(r.L[1] * d, r.L[0] * d) * 180 / Math.PI, right = [Math.sin(yaw * Math.PI / 180), -Math.cos(yaw * Math.PI / 180)];
    return { pos: [c2[0] + p.n[0] * off, c2[1] + p.n[1] * off, c2[2] + p.n[2] * off - hz], vel: [r.L[0] * d * v, r.L[1] * d * v, 0], yaw, side: right[0] * -p.n[0] + right[1] * -p.n[1] > 0 ? 1 : -1 }; }
  const o = kind === 'spawns' ? spots[k % spots.length] : [0, 1, 2].map((q) => min[q] + rnd() * (max[q] - min[q])), a = rnd() * 6.283; return { pos: [o[0], o[1], o[2] + 4], vel: [Math.cos(a) * 3500, Math.sin(a) * 3500, (rnd() - 0.3) * 2000], yaw: a * 180 / Math.PI, side: rnd() < 0.5 ? 1 : -1 }; };
for (const [kind, runs, len] of [['surf', 160, 250], ['spawns', 60, 250], ['teleports', 1500, 6]]) {
  let ticks = 0, off = 0, far = 0, top = 0, hit = 0; const times = [[], []];
  for (let k = 0; k < runs; k++) {
    const s = start(kind, k), P = sides.map((x) => ({ ...x.M.newPlayer(), cls: cls(x.M) })), pos = sides.map(() => ({ x: s.pos[0], y: s.pos[1], z: s.pos[2] })), vel = sides.map(() => ({ x: s.vel[0], y: s.vel[1], z: s.vel[2] }));
    for (let i = 0; i < len; i++) {
      const inp = { fwd: 0, side: kind === 'surf' ? s.side : Math.floor(i / 20) % 2 ? 1 : -1, jump: i % 9 === 0, duck: i % 60 > 50, yaw: s.yaw + (kind === 'surf' ? 0 : i * 1.5), pitch: 0 }, before = [pos[0].x, pos[0].y, pos[0].z], sp = Math.hypot(vel[0].x, vel[0].y, vel[0].z);
      sides.forEach((x, n) => { const t = performance.now(); x.M.playerTick(P[n], pos[n], vel[n], inp, x.env); times[n].push(performance.now() - t); P[n].events.length = 0; });
      ticks++; far = Math.max(far, Math.hypot(pos[0].x - before[0], pos[0].y - before[1], pos[0].z - before[2])); top = Math.max(top, sp); if (Math.abs(Math.hypot(vel[0].x, vel[0].y, vel[0].z) - sp) > 40) hit++;
      if (JSON.stringify([pos[0], vel[0], P[0].onGround, P[0].surf]) !== JSON.stringify([pos[1], vel[1], P[1].onGround, P[1].surf])) { off++; if (off < 4) console.log('  differs', kind, k, 'tick', i, JSON.stringify([pos[0], pos[1]])); break; }
      if (pos[0].z < min[2] - 500) break;
    }
  }
  const q = (a, x) => a.slice().sort((m, n) => m - n)[Math.floor((a.length - 1) * x)], show = (a) => `${q(a, 0.5).toFixed(3)} / ${q(a, 0.99).toFixed(2)} / ${q(a, 1).toFixed(1)}`; if (off) bad++;
  console.log(off ? 'FAIL' : 'ok  ', kind.padEnd(9), ticks, 'ticks,', off, 'runs differ; top speed', Math.round(top), 'up to', Math.round(far), 'units a tick,', hit, 'hard knocks; ms a tick middle/99%/worst: old', show(times[0]), 'new', show(times[1]));
}
console.log(path.basename(f), 'ground triangles', B.m.terrain ? B.m.terrain.surf.length : 0, 'kept at the end', B.world.ground ? B.world.ground.now.size + B.world.ground.old.size : 0); process.exit(bad ? 1 : 0);
