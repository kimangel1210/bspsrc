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
  if (P.placed === undefined) P.placed = true; // set down like a spawn (an exact floor touch counts as stuck in the engine)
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
// 13. TF2 duck on the ground: the eye glides 0.2 s (smooth spline), the hull and the 1/3 speed only after that
{
  const env = envOf([floor]); const P = newPlayer(); P.cls = cls('soldier'); P.onGround = true;
  const pos = V(), vel = V();
  const r = []; let i = 0;
  sim(env, P, pos, vel, () => { const s = { eye: +P.eye.toFixed(1), ducked: P.ducking }; r.push(s); i++; return { fwd: 0, side: 0, jump: false, duck: true, yaw: 0, pitch: 0 }; }, 0.4);
  r.push({ eye: +P.eye.toFixed(1), ducked: P.ducking });
  const firstDucked = r.findIndex((s) => s.ducked);
  res.duckDown = { eyeAt50ms: r[4].eye, eyeAt100ms: r[7].eye, hullAfterTicks: firstDucked - 1, eyeEnd: r[r.length - 1].eye };
  // standing up again also takes 0.2 s
  const u = [];
  sim(env, P, pos, vel, () => { u.push({ eye: +P.eye.toFixed(1), ducked: P.ducking }); return { fwd: 0, side: 0, jump: false, duck: false, yaw: 0, pitch: 0 }; }, 0.4);
  u.push({ eye: +P.eye.toFixed(1), ducked: P.ducking });
  res.duckUp = { eyeAt100ms: u[7].eye, standAfterTicks: u.findIndex((s) => !s.ducked) - 1, eyeEnd: u[u.length - 1].eye };
}
// 14. duck + jump pressed on the same tick is a crouch jump (the duck is still in its transition, so the jump goes)
{
  const env = envOf([floor]); const P = newPlayer(); P.cls = cls('soldier'); P.onGround = true;
  const pos = V(), vel = V();
  const r = sim(env, P, pos, vel, () => ({ fwd: 0, side: 0, jump: true, duck: true, yaw: 0, pitch: 0 }), 1.5);
  res.duckJumpSameTick = +Math.max(...r.map((s) => s.z)).toFixed(2);
}
// 15. duck spam: after standing up there is a 0.3 s wait before the next duck on the ground
{
  const env = envOf([floor]); const P = newPlayer(); P.cls = cls('soldier'); P.onGround = true;
  const pos = V(), vel = V();
  const seq = (t) => (t < 0.3 ? true : t < 0.32 ? false : true);
  let firstReduck = null;
  sim(env, P, pos, vel, (i, t) => { if (t > 0.32 && firstReduck === null && P.inTrans && P.oldDuck) firstReduck = +t.toFixed(3); return { fwd: 0, side: 0, jump: false, duck: seq(t), yaw: 0, pitch: 0 }; }, 1);
  res.reduckAt = firstReduck; // released at 0.30, so not before ~0.60
}
// 16. two air ducks per jump: the third press in the air does nothing
{
  const env = envOf([floor]); const P = newPlayer(); P.cls = cls('soldier'); P.onGround = true;
  const pos = V(), vel = V();
  const pat = (i) => i < 2 || (i >= 10 && i < 14) || (i >= 18 && i < 22) || (i >= 26 && i < 30);
  const r = sim(env, P, pos, vel, (i) => ({ fwd: 0, side: 0, jump: i < 2, duck: i >= 10 && pat(i), yaw: 0, pitch: 0 }), 0.6);
  let ducks = 0; let prev = false;
  for (let i = 0; i < r.length; i++) { const d = r[i].z - (i ? r[i - 1].z : 0) > 10; if (d && !prev) ducks++; prev = d; }
  res.airDucks = ducks; // feet jump up 20 on each air duck: 2, not 3
}
// 17. landing: a normal jump does nothing; a fall of ~200 units jolts the view (roll = speed x 0.013) with a landing sound
for (const [name, z0] of [['landJump', 0], ['land200', 200]]) {
  const env = envOf([floor]); const P = newPlayer(); P.cls = cls('soldier'); P.onGround = !z0;
  const pos = V(0, 0, z0), vel = V();
  let maxRoll = 0;
  sim(env, P, pos, vel, (i) => { maxRoll = Math.max(maxRoll, P.punch); return { fwd: 0, side: 0, jump: !z0 && i < 2, duck: false, yaw: 0, pitch: 0 }; }, 1.5);
  res[name] = { maxRoll: +maxRoll.toFixed(2), landSounds: P.events.filter((e) => e.type === 'land').length, rollAfter: +P.punch.toFixed(3) };
}
// 18. footsteps: soldier running (240 >= 0.8 x 240 counts as running) steps every 0.368 s
{
  const env = envOf([floor]); const P = newPlayer(); P.cls = cls('soldier'); P.onGround = true;
  const pos = V(), vel = V();
  const times = [];
  sim(env, P, pos, vel, (i, t) => { while (P.events.length) { const e = P.events.shift(); if (e.type === 'step') times.push(+t.toFixed(3)); } return { fwd: 1, side: 0, jump: false, duck: false, yaw: 0, pitch: 0 }; }, 2);
  res.steps = { count: times.length, gap: times.length > 2 ? +(times[2] - times[1]).toFixed(3) : null };
}
// 19. crouch tap (ctap): duck, let go before the 0.2 s is over, jump while standing back up -> the body drops 20 in the air
{
  for (const [name, duckTicks, jumpAt] of [['ctap', 5, 7], ['ctapLate', 5, 30]]) {
    const env = envOf([floor]); const P = newPlayer(); P.cls = cls('soldier'); P.onGround = true;
    const pos = V(), vel = V();
    let minEye = 99, ducked = false;
    const r = sim(env, P, pos, vel, (i) => {
      if (i > jumpAt) { minEye = Math.min(minEye, P.eye); ducked = ducked || P.ducking; }
      return { fwd: 0, side: 0, jump: i >= jumpAt && i < jumpAt + 2, duck: i < duckTicks, yaw: 0, pitch: 0 };
    }, 2);
    res[name] = { apex: +Math.max(...r.map((s) => s.z)).toFixed(2), crouchedInAir: ducked, lowestEye: +minEye.toFixed(1) };
  }
}
console.log(JSON.stringify(res, null, 1));
