// TF2 movement against numbers worked out by hand from the public game code (CTFGameMovement, sv_wallbug 0).
// Every line must say ok. usage: node tfcheck.mjs
const { playerTick, newPlayer, CLASSES, TICK, clipBoxToBrush } = await import(new URL('../assets/web/movement.js', import.meta.url));
const box = (min, max, surf) => ({ min, max, planes: [], surf });
const env = (brushes, water) => ({ baseVel: [0, 0, 0], inWater: (p) => !!water && p.every((x, k) => x > water.min[k] && x < water.max[k]),
  trace(a, b, h) { const s = [a[0], a[1], a[2] + h[2]], e = [b[0], b[1], b[2] + h[2]], t = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false };
    for (const x of brushes) if (!t.allSolid) clipBoxToBrush(x, s, e, h, t); return t; } });
const floor = (surf) => box([-9999, -9999, -64], [9999, 9999, 0], surf);
function run(E, id, ticks, input, start = {}) {
  const P = newPlayer(); P.cls = CLASSES.find((c) => c.id === id);
  const pos = { x: 0, y: 0, z: 0.03125, ...start.pos }, vel = { x: 0, y: 0, z: 0, ...start.vel }; P.onGround = !start.air;
  const out = [];
  for (let i = 0; i < ticks; i++) { playerTick(P, pos, vel, { fwd: 0, side: 0, jump: false, duck: false, yaw: 0, pitch: 0, ...input(i) }, E); out.push({ ...pos, vx: vel.x, vy: vel.y, vz: vel.z, g: P.onGround, d: P.ducking, w: P.water }); }
  return out;
}
let bad = 0;
const check = (name, got, want, tol) => { const ok = Math.abs(got - want) <= tol; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name, +got.toFixed(3), 'want', +want.toFixed(3)); };
const top = (r) => Math.max(...r.map((s) => s.z)) - 0.03125;
// height of a launch: each tick moves by the speed left, and every tick takes 12 off it
const rise = (v) => { let z = 0; for (; v > 0; v -= 12) z += v * TICK; return z; };
const E = env([floor()]);
check('jump', top(run(E, 'soldier', 80, (i) => ({ jump: i < 2 }))), rise(277), 0.05);
check('duck + jump together: sets the speed, legs up 20', top(run(E, 'soldier', 80, (i) => ({ jump: i < 2, duck: true }))), rise(283) + 20, 0.05);
// air dash on tick 25: the speed is set after half the gravity, so it moves at 268.33 first, then 12 less each tick
{ const r = run(E, 'scout', 120, (i) => ({ jump: i < 2 || i === 25 })); check('scout air jump', top(r) - (r[24].z - 0.03125), rise(268.3281573), 0.05); }
{ const r = run(E, 'scout', 60, (i) => ({ jump: i < 2 || i === 25, fwd: i >= 25 ? -1 : 1 })); check('scout air jump turns at full speed', r[25].vx, -400, 0.01); }
// jump cut to 1.2 x top speed, upward half tick included
{ const r = run(E, 'soldier', 1, () => ({ jump: true }), { vel: { x: 600 } }); check('jump speed cut', r[0].vx, 288, 0.1); }
// air control: accel 10 x wish speed x tick, a quarter of it while rising slower than 250
{ const a = 10 * 240 * TICK, go = (z) => run(E, 'soldier', 2, () => ({ side: 1 }), { air: true, pos: { z: 500 }, vel: { z } });
  let r = go(-50); check('air control falling', Math.abs(r[1].vy), 30, 0.01);
  r = run(E, 'soldier', 2, (i) => ({ side: i }), { air: true, pos: { z: 500 }, vel: { z: 100 } }); check('air control rising, one tick', Math.abs(r[1].vy), a / 4, 0.01);
  r = run(E, 'soldier', 2, (i) => ({ side: i }), { air: true, pos: { z: 500 }, vel: { z: 400 } }); check('air control rising fast, one tick', Math.abs(r[1].vy), 30, 0.01); }
// first tick from rest: accel 10 x 240 x tick x floor friction
for (const [s, f] of [[undefined, 1], ['snow', 1], ['gravel', 0.5], ['ice', 0.125]]) {
  const r = run(env([floor(s)]), 'soldier', 3, (i) => ({ fwd: i < 2 ? 0 : 1 })); check('first step on ' + (s || 'default'), r[2].vx, 10 * 240 * TICK * f, 0.01); }
// stopping: 4 x friction x speed per second
{ const r = run(env([floor('ice')]), 'soldier', 3, () => ({}), { vel: { x: 200 } }); check('sliding on ice', r[2].vx / r[1].vx, 1 - 4 * 0.125 * TICK, 1e-4); }
check('top speed', run(E, 'soldier', 100, () => ({ fwd: 1 }))[99].vx, 240, 0.01);
check('back speed', -run(E, 'soldier', 100, () => ({ fwd: -1 }))[99].vx, 216, 0.01);
check('crouched speed', run(E, 'soldier', 100, () => ({ fwd: 1, duck: true }))[99].vx, 80, 0.01);
// steps: 18 is climbed, 19 is not; down 18 stays on the ground, 21 falls
for (const [h, up] of [[18, 1], [19, 0]]) check('step up ' + h, run(env([floor(), box([100, -999, 0], [999, 999, h])]), 'soldier', 60, () => ({ fwd: 1 }))[59].z > 5 ? 1 : 0, up, 0);
for (const [h, air] of [[18, 0], [21, 1]]) check('step down ' + h, run(env([box([-999, -999, -64], [0, 999, 0]), box([-999, -999, -200], [999, 999, -h])]), 'soldier', 60, () => ({ fwd: 1 }), { pos: { x: -20 } }).some((s) => !s.g) ? 1 : 0, air, 0);
// a ledge only a corner of the box reaches still holds the player
check('standing on a corner', run(env([box([-100, -100, -64], [-20, -20, 0])]), 'soldier', 30, () => ({}))[29].z, 0.03125, 0.05);
// run into a wall and slide along it: Source lets a player hugging a wall reach full speed along it
{ const r = run(env([floor(), box([60, -9999, 0], [99, 9999, 500])]), 'soldier', 200, () => ({ fwd: 1, yaw: 45 })); check('sliding along a wall', r[199].vy, 240, 3); check('not into the wall', r[199].x, 60 - 24 - 0.03, 0.1); }
// water: 3 levels by eyes (68) and waist (53); swimming 0.8 x speed; out over a ledge at the edge
{ const lvl = (z) => run(env([floor()], { min: [-99, -99, 0], max: [99, 99, z] }), 'soldier', 2, () => ({}))[1].w;
  check('water at 50', lvl(50), 1, 0); check('water at 60', lvl(60), 2, 0); check('water at 70', lvl(70), 3, 0);
  const pool = env([box([-999, -999, -600], [999, 999, -500]), box([100, -999, -500], [999, 999, 20])], { min: [-999, -999, -500], max: [100, 999, 0] });
  const r = run(pool, 'soldier', 500, () => ({ fwd: 1, jump: true, pitch: -20 }), { air: true, pos: { z: -200 } });
  check('climbs out of the water', r.some((q) => q.g && q.x > 100 && q.z > 19) ? 1 : 0, 1, 0);
  const s = run(env([], { min: [-99999, -999, -999], max: [99999, 999, 999] }), 'soldier', 200, () => ({ fwd: 1 }), { air: true }); check('swimming speed', s[199].vx, 192, 1); }
console.log(bad ? bad + ' FAIL' : 'all ok'); process.exit(bad ? 1 : 0);
