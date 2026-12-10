// numeric checks of movement.js against known TF2 behaviour, on synthetic geometry
const { playerTick, newPlayer, CLASSES, TICK, clipBoxToBrush } = await import(new URL('../assets/web/movement.js', import.meta.url));
const box = (mn, mx) => ({ min: mn, max: mx, planes: [] });
// convex brush from planes + bounds
const brush = (planes, mn, mx) => ({ min: mn, max: mx, planes });
function envOf(brushes, water = []) {
  return {
    trace(a, b, h) {
      const s = [a[0], a[1], a[2] + h[2]], e = [b[0], b[1], b[2] + h[2]];
      const tr = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false };
      for (const br of brushes) { clipBoxToBrush(br, s, e, h, tr); if (tr.allSolid) break; }
      return tr;
    },
    inWater: (p) => water.some((w) => p[0] > w.min[0] && p[0] < w.max[0] && p[1] > w.min[1] && p[1] < w.max[1] && p[2] > w.min[2] && p[2] < w.max[2]),
    baseVel: [0, 0, 0],
  };
}
const V = (x = 0, y = 0, z = 0) => ({ x, y, z });
const floor = box([-1e5, -1e5, -64], [1e5, 1e5, 0]);
function sim(env, P, pos, vel, inputFn, secs) {
  const out = [];
  for (let i = 0, t = 0; t < secs; i++, t += TICK) { playerTick(P, pos, vel, inputFn(i, t), env); out.push({ t, z: pos.z, x: pos.x, y: pos.y, vx: vel.x, vy: vel.y, vz: vel.z, g: P.onGround }); }
  return out;
}
const cls = (id) => CLASSES.find((c) => c.id === id);
const res = {};
// 1. acceleration from rest to max speed (soldier 240)
{
  const env = envOf([floor]); const P = newPlayer(); P.cls = cls('soldier'); P.onGround = true;
  const pos = V(0, 0, 0), vel = V();
  const r = sim(env, P, pos, vel, () => ({ fwd: 1, side: 0, jump: false, duck: false, yaw: 0, pitch: 0 }), 2);
  const reach = r.find((s) => s.vx >= 239.9);
  res.accel = { maxSpeed: +r[r.length - 1].vx.toFixed(2), timeTo240: reach ? +reach.t.toFixed(3) : null };
  // stopping from 240
  const r2 = sim(env, P, pos, vel, () => ({ fwd: 0, side: 0, jump: false, duck: false, yaw: 0, pitch: 0 }), 1);
  const stop = r2.find((s) => Math.abs(s.vx) < 0.1);
  res.stop = { timeToStop: stop ? +stop.t.toFixed(3) : null, slide: +(r2[r2.length - 1].x - r[r.length - 1].x).toFixed(1) };
}
// 2. jump height standing (expect ~52.2) and crouch jump (feet ~72 incl. 20 lift)
for (const crouch of [false, true]) {
  const env = envOf([floor]); const P = newPlayer(); P.cls = cls('soldier'); P.onGround = true;
  const pos = V(0, 0, 0), vel = V();
  const r = sim(env, P, pos, vel, (i) => ({ fwd: 0, side: 0, jump: i < 3, duck: crouch && i >= 2, yaw: 0, pitch: 0 }), 1.5);
  res[crouch ? 'crouchJumpApex' : 'jumpApex'] = +Math.max(...r.map((s) => s.z)).toFixed(2);
  res[crouch ? 'crouchAirtime' : 'airtime'] = +(r.filter((s) => !s.g).length * TICK).toFixed(3);
}
// 3. holding jump does not bunny hop (needs release)
{
  const env = envOf([floor]); const P = newPlayer(); P.cls = cls('soldier'); P.onGround = true;
  const pos = V(), vel = V();
  const r = sim(env, P, pos, vel, () => ({ fwd: 0, side: 0, jump: true, duck: false, yaw: 0, pitch: 0 }), 3);
  let jumps = 0; for (let i = 1; i < r.length; i++) if (r[i].vz > 200 && r[i - 1].vz <= 200) jumps++;
  res.holdJumpCount = jumps;
}
// 4. scout double jump apex
{
  const env = envOf([floor]); const P = newPlayer(); P.cls = cls('scout'); P.onGround = true;
  const pos = V(), vel = V();
  const r = sim(env, P, pos, vel, (i) => ({ fwd: 0, side: 0, jump: i < 2 || (i >= 25 && i < 27), duck: false, yaw: 0, pitch: 0 }), 2);
  res.scoutDoubleApex = +Math.max(...r.map((s) => s.z)).toFixed(1);
}
// 5. air strafe gains speed: hold right strafe while turning right
{
  const env = envOf([floor]); const P = newPlayer(); P.cls = cls('soldier');
  const pos = V(0, 0, 500), vel = V(240, 0, 0);
  let yaw = 0;
  const r = sim(env, P, pos, vel, () => { yaw -= 1.2; return { fwd: 0, side: 1, jump: false, duck: false, yaw, pitch: 0 }; }, 0.6);
  const last = r[r.length - 1];
  res.airStrafe = { from: 240, to: +Math.hypot(last.vx, last.vy).toFixed(1) };
}
// 6. 50 degree slope: slide off, cannot stand; 30 degree: stand
for (const deg of [30, 50]) {
  const a = deg * Math.PI / 180, n = [-Math.sin(a), 0, Math.cos(a)];
  const ramp = brush([{ n, d: 0 }, { n: [0, 0, -1], d: 2000 }], [-4000, -4000, -2000], [4000, 4000, 4000]);
  const env = envOf([ramp]); const P = newPlayer(); P.cls = cls('soldier');
  const pos = V(0, 0, 40), vel = V();
  const r = sim(env, P, pos, vel, () => ({ fwd: 0, side: 0, jump: false, duck: false, yaw: 0, pitch: 0 }), 2);
  res['slope' + deg] = { grounded: r[r.length - 1].g, dz: +(r[r.length - 1].z - 40).toFixed(1) };
}
// 7. stairs: 16-unit steps are climbed, 24-unit walls are not
for (const hgt of [16, 24]) {
  const step = box([100, -1e4, -64], [1e4, 1e4, hgt]);
  const env = envOf([floor, step]); const P = newPlayer(); P.cls = cls('soldier'); P.onGround = true;
  const pos = V(), vel = V();
  const r = sim(env, P, pos, vel, () => ({ fwd: 1, side: 0, jump: false, duck: false, yaw: 0, pitch: 0 }), 1.5);
  res['step' + hgt] = { x: +r[r.length - 1].x.toFixed(0), z: +r[r.length - 1].z.toFixed(1) };
}
// 8. crouched speed (soldier 80)
{
  const env = envOf([floor]); const P = newPlayer(); P.cls = cls('soldier'); P.onGround = true;
  const pos = V(), vel = V();
  const r = sim(env, P, pos, vel, () => ({ fwd: 1, side: 0, jump: false, duck: true, yaw: 0, pitch: 0 }), 2);
  res.duckSpeed = +r[r.length - 1].vx.toFixed(1);
}
// 9. swimming: sinks slowly, swims up with jump, does not fall
{
  const water = [{ min: [-1e4, -1e4, -1000], max: [1e4, 1e4, 300] }];
  const env = envOf([box([-1e5, -1e5, -1100], [1e5, 1e5, -1000])], water); const P = newPlayer(); P.cls = cls('soldier');
  const pos = V(0, 0, 0), vel = V();
  const r = sim(env, P, pos, vel, () => ({ fwd: 0, side: 0, jump: false, duck: false, yaw: 0, pitch: 0 }), 2);
  const r2 = sim(env, P, pos, vel, () => ({ fwd: 0, side: 0, jump: true, duck: false, yaw: 0, pitch: 0 }), 2);
  res.water = { sink2s: +(r[r.length - 1].z).toFixed(1), level: P.water, upAfterJump2s: +(r2[r2.length - 1].z - r[r.length - 1].z).toFixed(1) };
}
// 10. backpedalling is capped at 90% of max speed (soldier 216); heavy-slow classes under 100 are untouched
{
  const env = envOf([floor]); const P = newPlayer(); P.cls = cls('soldier'); P.onGround = true;
  const pos = V(), vel = V();
  const r = sim(env, P, pos, vel, () => ({ fwd: -1, side: 0, jump: false, duck: false, yaw: 0, pitch: 0 }), 2);
  const r2 = sim(env, P, pos, vel, () => ({ fwd: -1, side: 1, jump: false, duck: false, yaw: 0, pitch: 0 }), 2);
  const l = r2[r2.length - 1];
  res.backSpeed = { straight: +(-r[r.length - 1].vx).toFixed(1), diagonal: +Math.hypot(l.vx, l.vy).toFixed(1) };
}
// 11. a tiny wish speed (stick barely pushed) still creeps forward instead of being eaten by friction
{
  const env = envOf([floor]); const P = newPlayer(); P.cls = cls('soldier'); P.onGround = true;
  const pos = V(), vel = V();
  const r = sim(env, P, pos, vel, () => ({ fwd: 20 / 450, side: 0, jump: false, duck: false, yaw: 0, pitch: 0 }), 2);
  res.slowWish20 = { speed: +r[r.length - 1].vx.toFixed(1), moved: +r[r.length - 1].x.toFixed(1) };
}
// 12. landing faster than max speed (after an air strafe) drops to max speed at once, like TF2's WalkMove clamp
{
  const env = envOf([floor]); const P = newPlayer(); P.cls = cls('soldier');
  const pos = V(0, 0, 10), vel = V(300, 0, 0);
  const r = sim(env, P, pos, vel, () => ({ fwd: 1, side: 0, jump: false, duck: false, yaw: 0, pitch: 0 }), 0.5);
  const land = r.findIndex((s) => s.g);
  res.landFast = { landTick: land, speedAfter: +r[Math.min(r.length - 1, land + 1)].vx.toFixed(1) };
}
console.log(JSON.stringify(res, null, 1));
