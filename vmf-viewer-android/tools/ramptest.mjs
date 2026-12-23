// ramp bug check on synthetic geometry (no game data): fly into ramps of 20-70 degrees at many speeds and angles and
// count the runs where the player stops dead in mid-slide. Expect 0 and 0.
const { playerTick, newPlayer, clipBoxToBrush, CLASSES } = await import(new URL(process.argv[2] || '../assets/web/movement.js', import.meta.url));
function run(deg, v0, yawOff) {
  const r = deg * Math.PI / 180, t = Math.tan(r), n = [-Math.sin(r), 0, Math.cos(r)];
  const brushes = [{ min: [-5000, -5000, -64], max: [5000, 5000, 0], planes: [] },
    { min: [200, -4000, 0], max: [5200, 4000, 5000 * t], planes: [{ n, d: n[0] * 200 }, { n: [0, 0, -1], d: 0 }, { n: [1, 0, 0], d: 5200 }, { n: [0, 1, 0], d: 4000 }, { n: [0, -1, 0], d: 4000 }] }];
  const env = { inWater: () => false, trace(a, b, h) {
    const s = [a[0], a[1], a[2] + h[2]], e = [b[0], b[1], b[2] + h[2]];
    const tr = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false };
    for (const br of brushes) if (!tr.allSolid) clipBoxToBrush(br, s, e, h, tr);
    return tr; } };
  const P = newPlayer(); P.cls = CLASSES[0];
  const y = yawOff * Math.PI / 180, pos = { x: 0, y: 0, z: 30 }, vel = { x: v0 * Math.cos(y), y: v0 * Math.sin(y), z: 0 };
  let prev = Math.hypot(vel.x, vel.y), contact = 0;
  for (let i = 0; i < 200; i++) {
    playerTick(P, pos, vel, { yaw: yawOff, pitch: 0, fwd: 0, side: 0, jump: false, duck: false }, env);
    const sp = Math.hypot(vel.x, vel.y, vel.z);
    if (pos.x > 200 && pos.z > 1) contact++;
    // a dead stop: lost half the speed in one tick while sliding on the ramp, above the floor
    if (contact > 3 && pos.z > 1 && !P.onGround && prev > 100 && sp < prev * 0.5) return true;
    if (P.onGround && deg < 45) return false; // walkable ramp: landing on it ends the slide (TF2 behaviour)
    prev = sp;
  }
  return false;
}
const res = { walkable: 0, surf: 0, runs: 0 };
for (let deg = 20; deg <= 70; deg += 2) for (let v0 = 500; v0 <= 2500; v0 += 200) for (const yawOff of [0, 15, 30]) {
  res.runs++; if (run(deg, v0, yawOff)) res[deg < 45 ? 'walkable' : 'surf']++;
}
console.log(JSON.stringify(res));
process.exit(res.walkable || res.surf ? 1 : 0);
