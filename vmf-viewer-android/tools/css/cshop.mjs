// numeric checks of CS:S jumping: speed cut and stamina on ordinary maps, neither on surf_/bhop_/kz_ ones, auto bunny hop
const { playerTick, newPlayer, CLASSES, CS_CLASSES, TICK, clipBoxToBrush } = await import(new URL('../../assets/web/movement.js', import.meta.url));
const floor = { min: [-1e6, -1e6, -64], max: [1e6, 1e6, 0], planes: [] };
const env = (o) => ({ baseVel: [0, 0, 0], inWater: () => false, ...o, trace(a, b, h) {
  const tr = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false };
  clipBoxToBrush(floor, [a[0], a[1], a[2] + h[2]], [b[0], b[1], b[2] + h[2]], h, tr); return tr;
} });
function run(cls, o, input, secs, vx = 0) {
  const P = { ...newPlayer(), cls, placed: true, onGround: true }, pos = { x: 0, y: 0, z: 0 }, vel = { x: vx, y: 0, z: 0 }, e = env(o);
  const jumps = []; let top = 0, was = true, air = 0;
  for (let i = 0; i * TICK < secs; i++) {
    playerTick(P, pos, vel, { fwd: 0, side: 0, jump: false, duck: false, yaw: 0, pitch: 0, ...input(i, P) }, e);
    if (was && !P.onGround && vel.z > 0) { jumps.push({ i, v: Math.hypot(vel.x, vel.y) }); if (jumps.length > 1) jumps[jumps.length - 2].top = top; top = 0; }
    top = Math.max(top, pos.z); was = P.onGround;
  }
  if (jumps.length) jumps[jumps.length - 1].top = top;
  return { jumps, P, vel, pos };
}
const cs = CS_CLASSES[0], scout = CLASSES[0], hold = () => ({ jump: true });
let bad = 0; const ok = (n, c, v) => { console.log(c ? 'ok  ' : 'FAIL', n, v); if (!c) bad++; };
let r = run(cs, {}, hold, 3); ok('holding jump, no auto hop: one jump', r.jumps.length === 1, r.jumps.length);
ok('first jump 54.7 units (+1 set down)', Math.abs(r.jumps[0].top - 55.7) < 0.3, r.jumps[0].top.toFixed(1));
r = run(cs, { autoHop: true }, hold, 3); ok('second jump at once is lower (0.89 x speed)', r.jumps[1].top > 41 && r.jumps[1].top < 46, r.jumps[1].top.toFixed(1));
r = run(cs, { autoHop: true, free: true }, hold, 3); ok('free: every jump full', r.jumps.length >= 4 && r.jumps.slice(0, 3).every((j) => Math.abs(j.top - 55.2) < 0.8), r.jumps.map((j) => j.top.toFixed(1)).join(' '));
r = run(cs, { autoHop: true }, hold, 1, 600); ok('ordinary map: jump cuts 600 to 275', Math.abs(r.jumps[0].v - 275) < 1, r.jumps[0].v.toFixed(1));
r = run(cs, { autoHop: true, free: true }, hold, 3, 600); ok('free: speed kept over landings', r.jumps[2].v > 595, r.jumps[2].v.toFixed(1));
r = run(cs, { autoHop: true, free: true }, () => ({ jump: true, duck: true }), 3); ok('hops while crouched', r.jumps.length >= 3, r.jumps.length);
const land = (o) => { const q = run(cs, o, (i) => ({ fwd: 1, jump: i === 70 }), 1.05 + 0.8); return Math.hypot(q.vel.x, q.vel.y); };
ok('slower after landing, only on ordinary maps', land({}) < 200 && land({ free: true }) > 245, `${land({}).toFixed(0)} / ${land({ free: true }).toFixed(0)}`);
r = run(scout, { autoHop: true }, hold, 3); ok('scout: hops, no double jump by holding', r.jumps.length >= 3 && r.jumps[0].top < 60, `${r.jumps.length}, ${r.jumps[0].top.toFixed(1)}`);
r = run(scout, {}, hold, 3); ok('TF2 without auto hop unchanged', r.jumps.length === 1, r.jumps.length);
process.exit(bad ? 1 : 0);
