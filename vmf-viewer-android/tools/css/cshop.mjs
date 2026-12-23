// numeric checks of CS:S jumping: speed cut and stamina on ordinary maps, neither on surf_/bhop_/kz_ ones, auto bunny hop
const { playerTick, newPlayer, CLASSES, CS_CLASSES, TICK, clipBoxToBrush } = await import(new URL('../../assets/web/movement.js', import.meta.url));
const floor = { min: [-1e6, -1e6, -64], max: [1e6, 1e6, 0], planes: [] };
const env = (o) => ({ baseVel: [0, 0, 0], inWater: () => false, ...o, trace(a, b, h) {
  const tr = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false };
  clipBoxToBrush(floor, [a[0], a[1], a[2] + h[2]], [b[0], b[1], b[2] + h[2]], h, tr); return tr;
} });
function run(cls, o, input, secs, vx = 0) {
  const P = { ...newPlayer(), cls, onGround: true }, pos = { x: 0, y: 0, z: 0.03125 }, vel = { x: vx, y: 0, z: 0 }, e = env(o);
  const jumps = []; let top = 0, was = true, z0 = 0; // heights from where the jump began: the engine lands up to 2 units above the floor
  for (let i = 0; i * TICK < secs; i++) {
    if (P.onGround) z0 = pos.z;
    playerTick(P, pos, vel, { fwd: 0, side: 0, jump: false, duck: false, yaw: 0, pitch: 0, ...input(i, P) }, e);
    if (was && !P.onGround && vel.z > 0) { jumps.push({ i, v: Math.hypot(vel.x, vel.y) }); if (jumps.length > 1) jumps[jumps.length - 2].top = top; top = 0; }
    top = Math.max(top, pos.z - z0); was = P.onGround;
  }
  if (jumps.length) jumps[jumps.length - 1].top = top;
  return { jumps, P, vel, pos };
}
const cs = CS_CLASSES[0], scout = CLASSES[0], hold = () => ({ jump: true });
let bad = 0; const ok = (n, c, v) => { console.log(c ? 'ok  ' : 'FAIL', n, v); if (!c) bad++; };
let r = run(cs, {}, hold, 3); ok('holding jump, no auto hop: one jump', r.jumps.length === 1, r.jumps.length);
ok('first jump 54.7 units', Math.abs(r.jumps[0].top - 54.7) < 0.15, r.jumps[0].top.toFixed(1));
r = run(cs, { autoHop: true }, hold, 3); ok('second jump at once is lower (0.89 x speed)', r.jumps[1].top > 41 && r.jumps[1].top < 46, r.jumps[1].top.toFixed(1));
r = run(cs, { autoHop: true, free: true }, hold, 3); ok('free: every jump full', r.jumps.length >= 4 && r.jumps.slice(0, 3).every((j) => Math.abs(j.top - 54.7) < 0.2), r.jumps.map((j) => j.top.toFixed(1)).join(' '));
r = run(cs, { autoHop: true }, hold, 1, 600); ok('ordinary map: jump cuts 600 to 275', Math.abs(r.jumps[0].v - 275) < 1, r.jumps[0].v.toFixed(1));
r = run(cs, { autoHop: true, free: true }, hold, 3, 600); ok('free: speed kept over landings', r.jumps[2].v > 595, r.jumps[2].v.toFixed(1));
r = run(cs, { autoHop: true, free: true }, () => ({ jump: true, duck: true }), 3); ok('hops while crouched', r.jumps.length >= 3, r.jumps.length);
const land = (o) => { const q = run(cs, o, (i) => ({ fwd: 1, jump: i === 70 }), 1.05 + 0.8); return Math.hypot(q.vel.x, q.vel.y); };
ok('slower after landing, only on ordinary maps', land({}) < 200 && land({ free: true }) > 245, `${land({}).toFixed(0)} / ${land({ free: true }).toFixed(0)}`);
r = run(scout, { autoHop: true }, hold, 3); ok('scout: hops, no double jump by holding', r.jumps.length >= 3 && r.jumps[0].top < 60, `${r.jumps.length}, ${r.jumps[0].top.toFixed(1)}`);
r = run(scout, {}, hold, 3); ok('TF2 without auto hop unchanged', r.jumps.length === 1, r.jumps.length);
// the rest of the engine's walk, against numbers worked out by hand from the public CGameMovement
const box = (min, max, surf) => ({ min, max, planes: [], surf }), big = 9999, ground = (surf) => box([-big, -big, -64], [big, big, 0], surf);
function go(brushes, ticks, input, start = {}, water) {
  const e = { baseVel: [0, 0, 0], free: true, inWater: (p) => !!water && p.every((x, k) => x > water.min[k] && x < water.max[k]), trace(a, b, h) {
    const t = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false };
    for (const x of brushes) if (!t.allSolid) clipBoxToBrush(x, [a[0], a[1], a[2] + h[2]], [b[0], b[1], b[2] + h[2]], h, t); return t; } };
  const P = { ...newPlayer(), cls: cs, onGround: !start.air }, pos = { x: 0, y: 0, z: 0.03125, ...start.pos }, vel = { x: 0, y: 0, z: 0, ...start.vel }, out = [];
  for (let i = 0; i < ticks; i++) { playerTick(P, pos, vel, { fwd: 0, side: 0, jump: false, duck: false, yaw: 0, pitch: 0, ...input(i) }, e); out.push({ ...pos, vx: vel.x, vy: vel.y, vz: vel.z, g: P.onGround, w: P.water, d: P.ducking }); }
  return out;
}
const near = (n, got, want, tol = 0.01) => ok(`${n}: want ${+want.toFixed(3)}`, Math.abs(got - want) <= tol, +got.toFixed(3));
const strafe = (z) => Math.abs(go([ground()], 2, (i) => ({ side: i }), { air: true, pos: { z: 500 }, vel: { z } })[1].vy);
near('air control falling', strafe(-50), 30); near('rising slower than 140: a quarter', strafe(100), 10 * 250 * TICK / 4); near('rising faster: full', strafe(200), 30);
near('landing at 600: only friction', go([ground()], 2, (i) => ({}), { vel: { x: 600 } })[0].vx, 600 * (1 - 4 * TICK));
near('first step on glass: 0.5 x 1.25', go([ground('glass')], 3, (i) => ({ fwd: i < 2 ? 0 : 1 }))[2].vx, 5 * 250 * TICK * 0.625);
near('gravel is an ordinary floor', go([ground('gravel')], 3, (i) => ({ fwd: i < 2 ? 0 : 1 }))[2].vx, 5 * 250 * TICK);
near('climbs 18', go([ground(), box([100, -big, 0], [big, big, 18])], 80, () => ({ fwd: 1 }))[79].z > 17 ? 1 : 0, 1);
near('not 19', go([ground(), box([100, -big, 0], [big, big, 19])], 80, () => ({ fwd: 1 }))[79].z > 5 ? 1 : 0, 0);
near('walks down 16 without leaving the ground', go([box([-big, -big, -64], [0, big, 0]), box([-big, -big, -200], [big, big, -16])], 60, () => ({ fwd: 1 }), { pos: { x: -20 } }).some((s) => !s.g) ? 1 : 0, 0);
near('stands on a corner', go([box([-100, -100, -64], [-12, -12, 0])], 30, () => ({}))[29].z, 0.03, 0.05);
const pool = { min: [-big, -big, -500], max: [100, big, 0] };
r = go([box([-big, -big, -600], [big, big, -500]), box([100, -big, -500], [big, big, 8])], 500, () => ({ fwd: 1, jump: true, pitch: -20 }), { air: true, pos: { z: -200 } }, pool);
near('climbs out of the water', r.some((s) => s.g && s.x > 100 && s.z > 7) ? 1 : 0, 1);
process.exit(bad ? 1 : 0);
