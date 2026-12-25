// CS:GO's movement on a flat floor, as numbers to compare with the game (cl_showpos 1). usage: node gomove.mjs
const { playerTick, newPlayer, CSGO_CLASSES, CS_CLASSES, TICK, clipBoxToBrush } = await import(new URL('../../assets/web/movement.js', import.meta.url));
const floor = { min: [-1e6, -1e6, -64], max: [1e6, 1e6, 0], planes: [] }, env = { baseVel: [0, 0, 0], inWater: () => false, trace(a, b, h) { const tr = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false }; clipBoxToBrush(floor, [a[0], a[1], a[2] + h[2]], [b[0], b[1], b[2] + h[2]], h, tr); return tr; } };
function run(cls, input, secs) { const P = { ...newPlayer(), cls, onGround: true }, pos = { x: 0, y: 0, z: 0.03125 }, vel = { x: 0, y: 0, z: 0 }, log = []; for (let i = 0; i * TICK < secs; i++) { playerTick(P, pos, vel, { fwd: 0, side: 0, jump: false, duck: false, yaw: 0, pitch: 0, ...input(i * TICK) }, env); log.push({ t: (i + 1) * TICK, v: Math.hypot(vel.x, vel.y), z: pos.z, g: P.onGround }); } return log; }
let bad = 0; const near = (n, x, want, tol) => { const ok = Math.abs(x - want) <= tol; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', n, x.toFixed(2)); };
for (const [name, c] of [['CS:GO', CSGO_CLASSES[0]], ['CS:S', CS_CLASSES[0]]]) {
  const go = run(c, () => ({ fwd: 1 }), 2), stop = run(c, (t) => ({ fwd: t < 1.5 ? 1 : 0 }), 3), jump = run(c, (t) => ({ fwd: 1, jump: t > 1.5 && t < 1.6 }), 4), duck = run(c, () => ({ fwd: 1, duck: true }), 2);
  const land = jump.findIndex((x, i) => x.g && i > 0 && !jump[i - 1].g), after = jump.slice(land);
  console.log(`${name}: to 95% speed ${go.find((x) => x.v > 237).t.toFixed(2)} s, to a stop ${(stop.find((x) => x.t > 1.55 && x.v < 1).t - 1.5).toFixed(2)} s, jump ${Math.max(...jump.map((x) => x.z)).toFixed(1)} high, slowest after landing ${Math.min(...after.map((x) => x.v)).toFixed(0)}, back to 95% ${(after.find((x, i) => i > 3 && x.v > 237).t - after[0].t).toFixed(2)} s, crouched ${duck.at(-1).v.toFixed(0)}`);
  if (name === 'CS:GO') { near('top speed', go.at(-1).v, 250, 0.5); near('crouched', duck.at(-1).v, 85, 0.5); near('slowest after landing (the game showed 185)', Math.min(...after.map((x) => x.v)), 185, 1.5); near('jump height', Math.max(...jump.map((x) => x.z)), 54.7, 0.4); }
}
{ // footsteps on the ground at full speed, and at the speeds that are silent
  const steps = (speed, duck, walk = false, C = CSGO_CLASSES[0]) => { const P = { ...newPlayer(), cls: C, onGround: true }, pos = { x: 0, y: 0, z: 0.03125 }, vel = { x: 0, y: 0, z: 0 }; let n = 0;
    for (let i = 0; i * TICK < 6; i++) { P.events.length = 0; playerTick(P, pos, vel, { fwd: speed, side: 0, jump: false, duck, walk, yaw: 0, pitch: 0 }, env, TICK); if (i * TICK >= 1) n += P.events.filter((e) => e.type === 'step').length; } return n; };
  near('steps in 5 s, running (counted in the game: 16)', steps(1, false), 16, 1); near('steps crouched (none in the game)', steps(1, true), 0, 0);
  near('steps walking with Shift (none in the game)', steps(1, false, true), 0, 0);
  const go = CSGO_CLASSES[0], w = run(go, () => ({ fwd: 1, walk: true }), 2), late = run(go, (t) => ({ fwd: 1, walk: t > 1 }), 3), dw = run(go, () => ({ fwd: 1, walk: true, duck: true }), 2);
  near('walking speed (presumed)', w.at(-1).v, 130, 0.5); near('running, then Shift', late.at(-1).v, 130, 0.5); near('crouched with Shift', dw.at(-1).v, 85, 0.5);
  near('CS:S steps in 5 s, running (as before)', steps(1, false, false, CS_CLASSES[0]), 14, 1); near('CS:S steps, Shift', steps(1, false, true, CS_CLASSES[0]), 0, 0); near('CS:S steps, crouched', steps(1, true, false, CS_CLASSES[0]), 0, 0);
  near('CS:S with Shift', run(CS_CLASSES[0], () => ({ fwd: 1, walk: true }), 2).at(-1).v, 130, 0.5); near('CS:S crouched with Shift', run(CS_CLASSES[0], () => ({ fwd: 1, walk: true, duck: true }), 2).at(-1).v, run(CS_CLASSES[0], () => ({ fwd: 1, duck: true }), 2).at(-1).v, 0.01);
}
process.exit(bad ? 1 : 0);
