// Rocket and sticky jumps on a flat floor, held to what is known of the game: a perfect c-tap straight up, with a launcher that fires from the middle, is 691 units.
// usage: node jumptest.mjs
import * as M from '../../assets/web/movement.js'; import { Projectiles, blastPush } from '../../assets/web/projectiles.js';
const tr = (a, b, h) => { const p = a[2], q = b[2]; const f = p < 0 ? 0 : q < 0 ? Math.max(0, (p - 0.03125) / (p - q)) : 1; return { fraction: f, normal: [0, 0, 1], startSolid: p < 0, allSolid: p < 0 && q < 0, brush: {} }; };
const env = { baseVel: [0, 0, 0], airAccel: 10, inWater: () => false, trace: tr }, box = (a, b, h) => tr([a[0], a[1], a[2] - h[2]], [b[0], b[1], b[2] - h[2]], h);
/** jump at tick 20; ducked from da to db and from dc on; shot at 20 + delay */
export function go({ cls = 'soldier', jump = true, da = 999, db = 999, dc = 999, delay = 0, pitch = 89, side = 1 }) {
  const P = M.newPlayer(); P.game = 'tf'; P.cls = M.CLASSES.find((c) => c.id === cls); P.eye = P.cls.eye; const pos = { x: 0, y: 0, z: 0.03125 }, vel = { x: 0, y: 0, z: 0 }; let top = 0, b = null, shot = false; const a = pitch * Math.PI / 180;
  const F = new Projectiles({ trace: box, surf: () => 'concrete', sound() {}, gone() {}, stick() {}, explode(x) { b = blastPush(x.kind, x.at, { pos: [pos.x, pos.y, pos.z], half: M.hullOf(P), ducking: P.ducking, onGround: P.onGround, wet: false, soldier: cls === 'soldier' }); if (b) { vel.x += b.push[0]; vel.y += b.push[1]; vel.z += b.push[2]; } } });
  for (let i = 1; i <= 230; i++) {
    M.playerTick(P, pos, vel, { fwd: 0, side: 0, jump: jump && i >= 20, duck: (i >= da && i < db) || (i >= dc && i < 170), yaw: 0, pitch }, env); F.tick(i * 0.015); top = Math.max(top, pos.z);
    if (!shot && i >= 20 + delay) { shot = true; if (cls === 'soldier') F.start(F.fire('rocket', { eye: [pos.x, pos.y, pos.z + P.eye], f: [Math.cos(a), 0, -Math.sin(a)], r: [0, -side, 0], u: [Math.sin(a), 0, Math.cos(a)], ducked: P.ducking }, 90)); else F.env.explode({ kind: 'sticky', at: [0, 0, 1] }); }
  }
  return Math.round(top);
}
let best = 0; for (let da = 2; da < 19; da++) for (let db = da + 1; db < 22; db++) for (const gap of [1, 3, 5]) for (let delay = -1; delay < 3; delay++) best = Math.max(best, go({ da, db, dc: db + gap, delay, pitch: 87, side: 0 }));
let bad = 0; const ok = (n, v, a, b) => { const c = v >= a && v <= b; console.log(c ? 'ok  ' : 'FAIL', n, v); if (!c) bad++; };
ok('perfect c-tap, launcher from the middle: 691', best, 681, 701); ok('from the ground', go({ jump: false }), 90, 125); ok('jumping', go({}), 330, 400); ok('jumping, then ducked', go({ da: 21, delay: 2 }), 460, 540); ok('sticky, jumping', go({ cls: 'demoman', delay: 3 }), 600, 690);
process.exit(bad ? 1 : 0);
