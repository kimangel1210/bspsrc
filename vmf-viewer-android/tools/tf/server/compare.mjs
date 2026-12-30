// The viewer's rocket jumps against the real TF2 server's, tick by tick, on the same map with the same keys.
// usage: node compare.mjs gen > <server>/tf/scripts/vscripts/cases.nut ; node compare.mjs <map.bsp> <server log> [case to print]
import fs from 'fs'; const { CASES, SPOT, PUSH } = await import(new URL(process.env.CASES || './cases.mjs', import.meta.url).href);
const NUM = { scout: 1, sniper: 2, soldier: 3, demoman: 4, medic: 5, heavy: 6, pyro: 7, spy: 8, engineer: 9 };
if (process.argv[2] === 'gen') {
  console.log('::CASES <- [\n' + CASES.map((c) => ` { cls = ${NUM[c.cls]}, ${c.item ? `give = ["tf_weapon_rocketlauncher", ${c.item}], ` : c.cls === 'soldier' && !c.own ? 'give = ["tf_weapon_rocketlauncher", 18], ' : ''}pos = [${(c.pos || SPOT).join(', ')}], yaw = ${c.yaw}, pitch = ${c.pitch}, len = ${c.len}, keys = [${c.keys.map((k) => `[${k.join(', ')}]`).join(', ')}]${c.slot ? `, slot = ${c.slot}` : ''}${c.walk ? `, walk = [${c.walk.map((k) => `[${k.join(', ')}]`).join(', ')}]` : ''}${c.turn ? `, turn = [${c.turn.join(', ')}]` : ''}${c.vz ? `, vz = ${c.vz}` : ''}${c.vel ? `, vel = [${c.vel.join(', ')}]` : ''} },`).join('\n') + '\n];' + (PUSH ? `\n::PUSH <- [${[...PUSH.at, ...PUSH.half, ...PUSH.dir, PUSH.speed].join(', ')}];` : '')); process.exit(0);
}
const W = new URL('../../../assets/web/', import.meta.url).href, M = await import(W + 'movement.js'), { Projectiles, blastPush } = await import(W + 'projectiles.js'), { CollisionWorld } = await import(W + 'vmf.js'), { loadBsp } = await import(W + 'bsp.js');
const u = new Uint8Array(fs.readFileSync(process.argv[2])), m = await loadBsp(u.buffer.slice(u.byteOffset, u.byteOffset + u.length)), w = new CollisionWorld(m.brushes, m.terrain);
const { EntitySystem } = await import(W + 'entities.js'), ents = new EntitySystem(m, new Proxy({}, { get: () => () => {} })); ents.playerTeam = 2; // for the map's own pushes
const box = (s, e, h) => { const t = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false }; w.query([0, 1, 2].map((k) => Math.min(s[k], e[k]) - h[k] - 1), [0, 1, 2].map((k) => Math.max(s[k], e[k]) + h[k] + 1), (b) => { if (!t.allSolid) (b.sheet && h[2] > 0 ? M.clipBoxToGround : M.clipBoxToBrush)(b, s, e, h, t); }); return t; };
const env = { baseVel: [0, 0, 0], airAccel: 10, inWater: () => false, trace: (a, b, h) => box([a[0], a[1], a[2] + h[2]], [b[0], b[1], b[2] + h[2]], h) };
const EARLY = process.env.EARLY === '1'; // the rocket goes in the tick it leaves, as the "bot" command's puppet's does, and one in five of a real player's
export function ours(c, from) {
  const P = M.newPlayer(); P.game = 'tf'; P.cls = M.CLASSES.find((x) => x.id === c.cls); P.eye = P.cls.eye; P.onGround = !c.pos; const pos = { x: from[0], y: from[1], z: from[2] }, vel = { x: 0, y: 0, z: 0 }, out = []; let next = 0, clip = 4, booms = [];
  const F = new Projectiles({ trace: box, surf: () => 'concrete', sound() {}, gone() {}, stick() {}, explode(x) { booms.push(x.at); const b = blastPush(x.kind, x.at, { pos: [pos.x, pos.y, pos.z], half: M.hullOf(P), ducking: P.ducking, onGround: P.onGround, wet: false, soldier: c.cls === 'soldier' }); if (!b) return; vel.x += b.push[0]; vel.y += b.push[1]; vel.z += b.push[2]; P.airDucks = 0; if (b.punch) { P.punchUp = b.punch; } } });
  for (let t = 1; t <= c.len; t++) {
    if (c.vel && c.vel[0] === t - 1) { vel.x = c.vel[1] * Math.cos(c.yaw * Math.PI / 180); vel.y = c.vel[1] * Math.sin(c.yaw * Math.PI / 180); if (c.vz) vel.z = c.vz; }
    const b = c.keys.reduce((a, k) => a | (t - 1 >= k[0] && t - 1 < k[1] ? k[2] : 0), 0);
    const yaw = c.yaw + (c.turn ? c.turn[2] * Math.max(0, Math.min(t - 1, c.turn[1]) - c.turn[0]) : 0), go = (k) => (c.walk || []).reduce((a, x) => (t - 1 >= x[0] && t - 1 < x[1] ? x[2 + k] : a), 0);
    M.baseVelocityTick(P, vel); env.baseVel = P.base; const who = { center: () => [pos.x, pos.y, pos.z + M.hullOf(P)[2]], half: () => M.hullOf(P), feet: () => [pos.x, pos.y, pos.z] };
    M.playerTick(P, pos, vel, { fwd: go(0), side: go(1), jump: !!(b & 2), duck: !!(b & 4), yaw, pitch: c.pitch }, env);
    M.setPush(P, pos, PUSH ? (who.center().every((x, k) => Math.abs(x - PUSH.at[k]) < PUSH.half[k] + who.half()[k]) ? PUSH.dir.map((x) => x * PUSH.speed) : null) : ents.pushes(who));
    out[t] = { punch: -(P.punchUp || 0), p: [pos.x, pos.y, pos.z], v: [vel.x, vel.y, vel.z], eye: P.eye, duck: P.ducking, ground: P.onGround, clip };
    if (c.cls === 'demoman') { // the sticky lies where the server's did
      if (b & 2048 && c.stick) { const h = c.stick; c.stick = null; F.env.explode({ kind: 'sticky', at: h }); }
    } else if (b & 1 && t >= next && clip) {
      next = t + 54; clip--; out[t].clip = clip; const a = (c.pitch - (P.punchUp || 0)) * Math.PI / 180, y = yaw * Math.PI / 180, cy = Math.cos(y), sy = Math.sin(y), n = F.list.length;
      F.fire('rocket', { eye: [pos.x, pos.y, pos.z + P.eye], f: [Math.cos(a) * cy, Math.cos(a) * sy, -Math.sin(a)], r: [sy, -cy, 0], u: [Math.sin(a) * cy, Math.sin(a) * sy, Math.cos(a)], ducked: P.ducking, middle: c.item === 513 }, 90);
      if (EARLY) F.list[n].hold = false;
    }
    F.tick(t * 0.015); out[t].booms = booms.slice();
  }
  return out;
}
const real = CASES.map(() => []);
for (const l of fs.readFileSync(process.argv[3], 'latin1').split('\n')) { if (!l.startsWith('P ')) continue; const q = l.trim().split(' ').map(Number); real[q[1]][q[2]] = real[q[1]][q[2]] || { p: q.slice(3, 6), v: q.slice(6, 9), f: q[9], eye: q[10], punch: q[11], hp: q[12], clip: q[13], r: l.split(' R ').slice(1) }; }
const f1 = (x) => x.map((y) => y.toFixed(1)).join(' ');
CASES.forEach((c, i) => {
  const R = real[i]; if (!R.length) { console.log('no log', c.n); return; } if (c.cls === 'demoman') { const s = R.filter((x) => x && x.r.length).at(-1); c.stick = s ? s.r[0].split(' ').slice(1, 4).map(Number) : null; } const O = ours(c, R[0].p), z0 = R[0].p[2], top = (l) => Math.max(...l.filter(Boolean).map((x) => x.p[2])) - z0;
  let worst = 0, first = null, dv = 0; for (let t = 1; t < R.length && t < O.length; t++) { if (!R[t] || !O[t]) continue; const d = Math.hypot(...[0, 1, 2].map((k) => R[t].p[k] - O[t].p[k])); if (d > 0.1 && first === null) first = t; worst = Math.max(worst, d); }
  const peak = (l) => l.filter(Boolean).reduce((a, x) => Math.max(a, x.v[2]), 0), far = (l) => { const e = l.filter(Boolean).at(-1); return Math.hypot(e.p[0] - R[0].p[0], e.p[1] - R[0].p[1]); }, n = R.length - 1;
  console.log(`${String(i).padStart(2)} ${c.n.padEnd(34)} height ${top(R).toFixed(1).padStart(6)} ours ${top(O).toFixed(1).padStart(6)} | speed up ${peak(R).toFixed(0).padStart(5)} ours ${peak(O).toFixed(0).padStart(5)} | far ${far(R).toFixed(0).padStart(5)} ours ${far(O).toFixed(0).padStart(5)} | apart from tick ${first ?? '-'} by up to ${worst.toFixed(1)}${c.stick === undefined ? '' : ' sticky'}`);
  if (process.argv[4] !== undefined && Number(process.argv[4]) === i) for (let t = 0; t < Math.min(n, Number(process.argv[5] || 40)); t++) if (R[t] && O[t]) console.log(t, '|', f1(R[t].p), '|', f1(R[t].v), 'f' + R[t].f, R[t].eye.toFixed(1), R[t].punch.toFixed(2) + '/' + O[t].punch.toFixed(2), 'c' + R[t].clip, R[t].r.map((x) => f1(x.split(' ').slice(1, 4).map(Number))).join('/'), '|| ours', f1(O[t].p), '|', f1(O[t].v), O[t].ground ? 'G' : '', O[t].duck ? 'D' : '', O[t].eye.toFixed(1), 'c' + O[t].clip, O[t].booms.map(f1).join('/'));
});
