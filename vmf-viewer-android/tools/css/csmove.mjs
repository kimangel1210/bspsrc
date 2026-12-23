const { playerTick, newPlayer, CS_CLASSES, TICK, clipBoxToBrush } = await import(new URL('../../assets/web/', import.meta.url).href + 'movement.js');
const floor = { min: [-1e5, -1e5, -64], max: [1e5, 1e5, 0], planes: [] };
const env = { trace(a, b, h) { const s = [a[0], a[1], a[2] + h[2]], e = [b[0], b[1], b[2] + h[2]]; const tr = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false }; clipBoxToBrush(floor, s, e, h, tr); return tr; }, inWater: () => false, baseVel: [0, 0, 0] };
const run = (inp, secs, P = Object.assign(newPlayer(), { cls: CS_CLASSES[0], onGround: true, placed: true }), pos = { x: 0, y: 0, z: 0 }, vel = { x: 0, y: 0, z: 0 }) => { let apex = 0, t250 = null; for (let t = 0; t < secs; t += TICK) { playerTick(P, pos, vel, inp(t), env); apex = Math.max(apex, pos.z); if (t250 === null && vel.x >= 249.9) t250 = t; } return { P, pos, vel, apex, t250 }; };
const walk = run(() => ({ fwd: 1, side: 0, jump: false, duck: false, yaw: 0, pitch: 0 }), 2);
const jump = run((t) => ({ fwd: 0, side: 0, jump: t > 0.1 && t < 0.15, duck: false, yaw: 0, pitch: 0 }), 1.5);
const duck = run(() => ({ fwd: 1, side: 0, jump: false, duck: true, yaw: 0, pitch: 0 }), 2);
console.log(JSON.stringify({ topSpeed: +walk.vel.x.toFixed(1), timeTo250: walk.t250 && +walk.t250.toFixed(3), jumpApex: +jump.apex.toFixed(1), duckSpeed: +duck.vel.x.toFixed(1), duckEye: duck.P.eye, standEye: walk.P.eye }));
