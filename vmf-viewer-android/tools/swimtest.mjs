// When the water sounds play (movement.js), by the TF2 and CS:S rules. usage: node swimtest.mjs
import assert from 'assert'; import * as M from '../assets/web/movement.js';
const box = (min, max) => ({ min, max, planes: [1, 0, 0, max[0], -1, 0, 0, -min[0], 0, 1, 0, max[1], 0, -1, 0, -min[1], 0, 0, 1, max[2], 0, 0, -1, -min[2]] });
const env = (floor, top) => ({
  trace(a, b, h) { let n = 1; if (b[2] < floor && a[2] >= floor - 0.03) n = Math.max(0, (a[2] - floor - 0.03) / (a[2] - b[2])); return { fraction: a[2] < floor - 0.03 ? 0 : n, normal: [0, 0, 1], startSolid: a[2] < floor - 0.03, allSolid: a[2] < floor - 0.03 }; },
  inWater: (p) => p[2] < top && p[2] > floor, baseVel: [0, 0, 0] });
function run(cls, z, floor, top, ticks, jump = () => false, vz = 0) {
  const P = M.newPlayer(); P.cls = cls; const pos = { x: 0, y: 0, z }, vel = { x: 0, y: 0, z: vz }, out = [];
  for (let i = 0; i < ticks; i++) { M.playerTick(P, pos, vel, { fwd: 0, side: 0, yaw: 0, pitch: 0, jump: jump(i), duck: false }, env(floor, top)); for (const e of P.events.splice(0)) if (/swim|splash/.test(e.type)) out.push([i, e.type]); }
  return out;
}
const TF = M.CLASSES[1], CS = M.CS_CLASSES[0], kinds = (r) => r.map((x) => x[1]).join(' ');
assert.equal(kinds(run(TF, 300, -400, 0, 200)), 'splash');                     // a fall into deep water
assert.equal(kinds(run(TF, 12, 0, 10, 100)), '');                               // a small hop into a puddle
assert.equal(kinds(run(TF, 300, 0, 10, 200)), 'splash');                        // hard into a puddle
const up = run(TF, -350, -400, 0, 200, () => true).filter((x) => x[1] === 'swim'); // held jump: once a second
assert(up.length >= 2 && up.every((x, i) => !i || Math.abs(x[0] - up[i - 1][0] - 67) <= 2), JSON.stringify(up));
assert.equal(kinds(run(CS, 300, -400, 0, 200)), 'swim');                        // the shared rules: swim on the way in
console.log('water sounds ok', JSON.stringify(up));
