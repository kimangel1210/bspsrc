// The same jumps for the real server (probe.nut) and for the viewer's own code (compare.mjs). keys: [from tick, to tick, button]; 1 fire, 2 jump, 4 crouch, 2048 right button
export const SPOT = globalThis.process?.env.SPOT ? process.env.SPOT.split(',').map(Number) : [0, 0, 0];
const J = 2, C = 4, F = 1, OR = 513, at = (o) => ({ cls: 'soldier', yaw: 30, pitch: 89, len: 230, ...o });
// REPEAT=40: one jump over and over with the same launcher, to count how often the rocket is moved after the player and how often before
const ALL = globalThis.process?.env.REPEAT ? Array.from({ length: Number(process.env.REPEAT) }, () => at({ n: 'crouch jump and shot', own: true, len: 45, keys: [[5, 8, J], [6, 120, C], [6, 9, F]] })) : [
  at({ n: 'stand, crouch, stand', len: 60, keys: [[5, 30, C]] }),
  at({ n: 'jump alone', len: 60, keys: [[5, 8, J]] }),
  at({ n: 'crouch jump alone', len: 70, keys: [[5, 8, J], [6, 60, C]] }),
  at({ n: 'shot at the ground, standing', keys: [[5, 8, F]] }),
  at({ n: 'jump and shot', keys: [[5, 8, J], [5, 8, F]] }),
  at({ n: 'jump, shot 3 later', keys: [[5, 8, J], [8, 11, F]] }),
  at({ n: 'crouch jump and shot', keys: [[5, 8, J], [6, 120, C], [6, 9, F]] }),
  at({ n: 'jump, crouch and shot 3 later', keys: [[5, 8, J], [8, 120, C], [8, 11, F]] }),
  ...[[3, 9], [4, 10], [6, 12], [8, 14], [2, 16]].map(([a, b]) => at({ n: `c-tap ${a}-${b}`, item: OR, keys: [[a, b, C], [b, b + 3, J], [b + 1, 120, C], [b, b + 3, F]] })),
  at({ n: 'forward jump, 60 down', pitch: 60, keys: [[5, 8, J], [7, 120, C], [6, 9, F]] }),
  at({ n: 'forward jump, 45 down', pitch: 45, keys: [[5, 8, J], [7, 120, C], [6, 9, F]] }),
  at({ n: 'The Original, 60 down', item: OR, pitch: 60, keys: [[5, 8, J], [7, 120, C], [6, 9, F]] }),
  at({ n: 'jump of a runner (240)', pitch: 70, vel: [4, 240], keys: [[5, 8, J], [7, 120, C], [6, 9, F]] }),
  at({ n: 'runner alone', len: 120, vel: [4, 240], keys: [[5, 8, J]] }),
  at({ n: 'two rockets', pitch: 80, len: 260, keys: [[5, 8, J], [7, 160, C], [6, 120, F]] }),
  at({ n: 'running jump with W, shot behind', yaw: 180, pitch: 75, walk: [[2, 230, 1, 0]], keys: [[25, 28, J], [27, 140, C], [26, 29, F]] }),
  at({ n: 'jump, strafe right turning', pitch: 60, walk: [[12, 80, 0, 1]], turn: [12, 80, -1.2], keys: [[5, 8, J], [7, 100, C], [6, 9, F]] }),
  at({ n: 'jump, W held against the way', pitch: 60, walk: [[12, 120, 1, 0]], keys: [[5, 8, J], [7, 100, C], [6, 9, F]] }),
  at({ n: 'sticky, crouch jump', cls: 'demoman', slot: 1, pitch: 89, len: 330, keys: [[3, 6, F], [80, 83, J], [82, 200, C], [83, 86, 2048]] }),
  at({ n: 'sticky, jump', cls: 'demoman', slot: 1, pitch: 80, len: 330, keys: [[3, 6, F], [80, 83, J], [84, 87, 2048]] }),
  at({ n: 'running jump with W, looking up after', yaw: 200, pitch: 50, len: 260, walk: [[2, 40, 1, 0]], keys: [[25, 28, J], [27, 140, C], [27, 30, F]] }),
  at({ n: 'speed shot: fired running, jump on the blast', yaw: 180, pitch: 60, len: 260, walk: [[2, 26, 1, 0]], keys: [[25, 28, F], [28, 31, J], [28, 150, C]] }),
  at({ n: 'crouched on the ground', keys: [[1, 120, C], [40, 43, F]] }),
];
// ONLY=19,20: those alone
export const CASES = globalThis.process?.env.ONLY ? process.env.ONLY.split(',').map((i) => ALL[i]) : ALL;
