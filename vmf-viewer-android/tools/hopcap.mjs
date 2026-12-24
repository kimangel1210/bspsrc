// TF2 jump speed limit (movement.js bunnyCap) with and without env.uncapped, on a flat floor. usage: node hopcap.mjs
import assert from 'assert'; const M = await import('../assets/web/movement.js');
const floor = { k: 'solid', min: [-1e6, -1e6, -64], max: [1e6, 1e6, 0], planes: [[1, 0, 0, 1e6], [-1, 0, 0, 1e6], [0, 1, 0, 1e6], [0, -1, 0, 1e6], [0, 0, 1, 0], [0, 0, -1, 64]].map((p) => ({ n: p.slice(0, 3), d: p[3] })) };
const run = (cls, uncapped, autoHop = true) => { const P = M.newPlayer(); P.cls = M.CLASSES.find((c) => c.id === cls); P.airDashed = true; /* the test starts in the air */ const p = { x: 0, y: 0, z: 1 }, v = { x: 1500, y: 0, z: 0 }; let jumps = 0, was = true;
  const env = { inWater: () => false, airAccel: 150, autoHop, uncapped, trace(a, b, h) { const t = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false }; M.clipBoxToBrush(floor, [a[0], a[1], a[2] + h[2]], [b[0], b[1], b[2] + h[2]], h, t); return t; } };
  for (let i = 0; i < 300; i++) { M.playerTick(P, p, v, { fwd: 0, side: 0, jump: true, duck: false, yaw: 0, pitch: 0 }, env); if (v.z > 200 && was) jumps++; was = v.z <= 200; } return [Math.round(Math.hypot(v.x, v.y)), jumps]; };
for (const [cls, cap] of [['medic', 384], ['scout', 480], ['soldier', 288]]) { const a = run(cls, false), b = run(cls, true); console.log(cls, 'limited', a, 'not limited', b); assert(a[0] <= cap && a[0] > cap - 60 && b[0] > 1490 && b[1] > 3); }
console.log('ok');
