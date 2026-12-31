// TF2 player movement, rebuilt from the rules of Source's CGameMovement / CTFGameMovement
// (written from the published formulas, no SDK code copied). Runs at a fixed 66.67 Hz tick.
// The player origin is at the feet, in the middle of the box; the box is 48 x 48 x 82 (ducked 62).

export const TICK = 1 / 66.6666667;
export const HULL = { stand: [24, 24, 41], duck: [24, 24, 31] };
export const DUCK_EYE = 45;
// what differs between games. TF2: CTFGameMovement. CS:S: the base CGameMovement with CS:S's own cvars and box
// (32 x 32 x 72, ducked 54; sv_accelerate 5, sv_stopspeed 75, jump 57 units high, ducked walk 0.34 x speed;
// no TF2 back-pedal limit or air-duck limit; a jump cuts the speed to 1.1 x the top speed (sv_enablebunnyhopping 0)
// and leaves the player tired: stamina, which lowers the next jump and slows walking until it recovers.
// env.free lifts both, as surf, bhop and kz servers do). env.uncapped: TF2's jumps cut nothing either (its own limit is 1.2 x)
export const RULES = {
  tf: { tf: true, hull: HULL, duckEye: DUCK_EYE, accel: 10, stopSpeed: 100, jump: 289, airJump: 268.3281573, bunnyCap: 1.2, backClamp: true, airDucks: 2,
    duckSpeed: 1 / 3, nonJump: 250, duckTime: 0.2, unduckTime: 0.2, waterJumpUp: 300, waterJumpReach: 30, floors: { gravel: 0.4 } },
  // CS:S crouching, measured in its own server (tools/css/movehook.c): slower from the moment the key goes down until one stands again, in the air the feet come up by half
  // of what the body gets shorter (17), let go half way the time spent going down counts for coming up, and one may jump while standing up
  cs: { walk: 0.52, steps: { quiet: 0.52 }, ladders: true, hull: { stand: [16, 16, 36], duck: [16, 16, 27.5] }, duckEye: 47, lift: 8.5, slowAtOnce: true, riseWhole: true, accel: 5, stopSpeed: 75, jump: Math.sqrt(2 * 800 * 57),
    bunnyCap: 1.1, stamina: { max: 100, jump: 25, recover: 19 }, backClamp: false, airDucks: Infinity, duckSpeed: 0.34, nonJump: 140, duckTime: 0.4, unduckTime: 0.2,
    waterJumpUp: 256, waterJumpReach: 24, floors: {} },
  // CS:GO: its cvars, printed by the game itself (2026-12). What is not a cvar is not public: the box, the eye and the 1.1 x speed cut
  // are taken to be CS:S's; crouching is as its own server does it (duckGo; tools/csgo/server/probe.c, duckcompare.mjs); how tiredness is counted (below) is what its cvars suggest, and gives the 185 the game showed after a running jump
  csgo: { ladders: true, hull: { stand: [16, 16, 36], duck: [16, 16, 27] }, duckEye: 46, accel: 5.5, friction: 5.2, stopSpeed: 80, airAccel: 12, jump: 301.993377,
    bunnyCap: 1.1, tired: { max: 80, jump: 0.08, land: 0.05, recover: 60 }, backClamp: false, airDucks: Infinity, duckSpeed: 0.34, nonJump: 140, duckTime: 0.4, unduckTime: 0.2, duckWait: 0.4, lift: 9, duckGo: true,
    ladder: 0.78, waterJumpUp: 256, waterJumpReach: 24, floors: {},
    walk: 0.52, // held Shift, on the ground and standing: Counter-Strike: Source's (its update of August 2010: 0.52 of the running speed), presumed here
    steps: { every: 0.3, quiet: 0.52 } }, // counted in the game: 16 in 5 s with the knife (the SDK's 0.3 s), none when walking (0.52 of the speed) or crouched; that all below the walk is silent is presumed
};
// CS:S maps: one player, knife out (250; guns are 210-250)
export const CS_CLASSES = [{ id: 'cs', name: '칼', speed: 250, eye: 64, rules: RULES.cs }];
export const CSGO_CLASSES = [{ id: 'cs', name: '칼', speed: 250, eye: 64, rules: RULES.csgo }];
export const CLASSES = [
  { id: 'scout', name: '스카웃', speed: 400, eye: 65, doubleJump: true },
  { id: 'soldier', name: '솔저', speed: 240, eye: 68 },
  { id: 'pyro', name: '파이로', speed: 300, eye: 68 },
  { id: 'demoman', name: '데모맨', speed: 280, eye: 68 },
  { id: 'heavy', name: '헤비', speed: 230, eye: 75 },
  { id: 'engineer', name: '엔지니어', speed: 300, eye: 68 },
  { id: 'medic', name: '메딕', speed: 320, eye: 75 },
  { id: 'sniper', name: '스나이퍼', speed: 300, eye: 75 },
  { id: 'spy', name: '스파이', speed: 320, eye: 75 },
];

const GRAVITY = 800, AIR_ACCEL = 10, MAX_VELOCITY = 3500;
const STEP = 18, AIR_SPEED_CAP = 30, WALKABLE = 0.7;
const BACK_SPEED = 0.9, BACK_SPEED_MIN = 100;           // tf_clamp_back_speed(_min): backpedalling is slower
export const INPUT_SPEED = 450;                                 // cl_forwardspeed / cl_sidespeed
const DIST_EPS = 0.03125;
// ducking (TF2): 0.2 s down, 0.2 s up on the ground, instant in the air; 0.3 s before ducking again; 2 air ducks per jump
const DUCK_RETRY = 0.3;
// landing (Source CheckFalling): only falls of 350+ jolt the view (roll = fall speed x 0.013) and make a landing sound
const FALL_PUNCH = 350, MAX_SAFE_FALL = 580, PUNCH_DAMPING = 9, PUNCH_SPRING = 65;
const spline = (x) => x * x * (3 - 2 * x); // SimpleSpline
const WATER_SPEED_SCALE = 0.8, WATER_SINK = 60, SWIM_UP = 100, WATERJUMP_HEIGHT = 8;
// the floor materials more slippery than the usual 0.8 (friction in the games' surfaceproperties;
// both games' snow is not one of them; gravel is in TF2 only)
const FLOORS = { ice: 0.1, slipperymetal: 0.1, slipperyslime: 0.1, metal_bouncy: 0, glass: 0.5, combine_glass: 0.5,
  mud: 0.6, glassbottle: 0.4, pottery: 0.4, popcan: 0.3, paintcan: 0.3, roller: 0.7, slidingrubbertire: 0.2,
  slidingrubbertire_front: 0.2, slidingrubbertire_rear: 0.2, brakingrubbertire: 0.6 };
// ladders (CGameMovement::LadderMove with its Counter-Strike part; TF2 has none): reach, MAX_CLIMB_SPEED, jumping off,
// sv_ladder_dampen and sv_ladder_angle (facing the ladder, sideways movement along it is damped)
const LADDER_REACH = 2, CLIMB_SPEED = 200, LADDER_JUMP = 270, LADDER_DAMPEN = 0.2, LADDER_ANGLE = -0.707;
const RISING_FRICTION = 0.25; // m_surfaceFriction while rising through the air: a quarter of the air control

// ---------------------------------------------------------------- swept box against convex brushes
// trace = { fraction, normal, startSolid, allSolid }
// ray: a sweep of no size needs only the brush's own sides, and those of its bounds to turn it away early
function brushPlanes(b, ray) {
  if (b._tp) return b._tp;
  if (ray && b._rp) return b._rp;
  const tp = [];
  // its bounding box sides (a plain box brush is only its bounds), then the bevels
  for (const p of b.planes) tp.push([p.n[0], p.n[1], p.n[2], p.d]);
  tp.push([1, 0, 0, b.max[0]], [-1, 0, 0, -b.min[0]], [0, 1, 0, b.max[1]], [0, -1, 0, -b.min[1]], [0, 0, 1, b.max[2]], [0, 0, -1, -b.min[2]]);
  if (ray) { b._rp = tp; return tp; }
  addBevels(tp);
  b._tp = tp;
  return tp;
}
/**
 * Add the bevel planes a box sweep needs (like the map compiler does for world brushes): the box sides at the
 * brush's bounds, and along every slanted edge the planes made from the edge and each axis. Without them the
 * pushed-out sides meet in sharp corners that stick out past the real shape, and a box sliding over a seam
 * catches on them.
 */
const CROSS_AT = new Float64Array(4096);
export function addBevels(tp) {
  const E = 0.01, n0 = tp.length;
  if (n0 > CROSS_AT.length) return;
  // the brush's edges: the line two sides meet in, cut by all the others; its corners are their ends. (Trying every three
  // sides against all of them took up to half a second for one prop's hull, in the middle of a frame.)
  const verts = [], edges = [], order = Array.from({ length: n0 }, (_, i) => i);
  const corner = (x, y, z) => { for (const w of verts) if (Math.abs(w[0] - x) + Math.abs(w[1] - y) + Math.abs(w[2] - z) < E) return w; const v = [x, y, z]; verts.push(v); return v; };
  for (let i = 0; i < n0; i++) for (let j = i + 1; j < n0; j++) {
    const a = tp[i], b = tp[j], dx = a[1] * b[2] - a[2] * b[1], dy = a[2] * b[0] - a[0] * b[2], dz = a[0] * b[1] - a[1] * b[0], l2 = dx * dx + dy * dy + dz * dz;
    if (l2 < 1e-12) continue;
    // the point of the line nearest the origin
    const ox = (a[3] * (b[1] * dz - b[2] * dy) + b[3] * (dy * a[2] - dz * a[1])) / l2, oy = (a[3] * (b[2] * dx - b[0] * dz) + b[3] * (dz * a[0] - dx * a[2])) / l2, oz = (a[3] * (b[0] * dy - b[1] * dx) + b[3] * (dx * a[1] - dy * a[0])) / l2;
    // how far along it every side is kept to, within E. Most pairs are no edge: the sides that showed it for the last ones are tried first
    let lo = -Infinity, hi = Infinity, atLo = 0, atHi = 0;
    const l = Math.sqrt(l2), ts = CROSS_AT;
    for (let q = 0; q < n0; q++) {
      const k = order[q];
      if (k === i || k === j) continue;
      const c = tp[k], run = (c[0] * dx + c[1] * dy + c[2] * dz) / l, over = c[0] * ox + c[1] * oy + c[2] * oz - c[3];
      if (Math.abs(run) < 1e-9) { if (over > E) { hi = -Infinity; atLo = atHi = q; break; } continue; }
      const t = (E - over) / run;
      if (run > 0) { if (t < hi) { hi = t; atHi = q; } } else if (t > lo) { lo = t; atLo = q; }
      if (hi < lo) break;
    }
    if (!(hi >= lo)) { for (const q of atLo < atHi ? [atLo, atHi] : [atHi, atLo]) if (q > 1) { const k = order[q], to = q >> 1; order[q] = order[to]; order[to] = k; } continue; }
    // the crossings in that stretch are corners
    for (let k = 0; k < n0; k++) { const c = tp[k], run = (c[0] * dx + c[1] * dy + c[2] * dz) / l; ts[k] = k === i || k === j || Math.abs(run) < 1e-9 ? NaN : (c[3] - c[0] * ox - c[1] * oy - c[2] * oz) / run; }
    let p = null, two = false;
    for (let k = 0; k < n0; k++) if (ts[k] >= lo && ts[k] <= hi) { const v = corner(ox + dx / l * ts[k], oy + dy / l * ts[k], oz + dz / l * ts[k]); if (!p) p = v; else if (v !== p) two = true; }
    if (two) edges.push([i, j, p]);
  }
  if (verts.length < 4) return;
  const has = (n, d) => tp.some((p) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2] > 1 - 1e-5 && Math.abs(p[3] - d) < E);
  const support = (n) => { let m = -Infinity; for (const v of verts) m = Math.max(m, n[0] * v[0] + n[1] * v[1] + n[2] * v[2]); return m; };
  for (let k = 0; k < 3; k++) for (const s of [1, -1]) {
    const n = [0, 0, 0]; n[k] = s;
    const d = support(n);
    if (!has(n, d)) tp.push([n[0], n[1], n[2], d]);
  }
  for (const [i, j, p] of edges) {
    let e = cross(tp[i], tp[j]); const el = Math.hypot(e[0], e[1], e[2]);
    if (el < 1e-6) continue;
    e = [e[0] / el, e[1] / el, e[2] / el];
    for (let k = 0; k < 3; k++) {
      const ax = [0, 0, 0]; ax[k] = 1;
      let n = cross(e, ax); const nl = Math.hypot(n[0], n[1], n[2]);
      if (nl < 1e-3) continue; // edge runs along this axis: the axial bevels cover it
      n = [n[0] / nl, n[1] / nl, n[2] / nl];
      for (const s of [1, -1]) {
        const m = [n[0] * s, n[1] * s, n[2] * s];
        const d = m[0] * p[0] + m[1] * p[1] + m[2] * p[2];
        if (support(m) > d + E) continue; // the plane through this edge would cut the brush
        if (!has(m, d)) tp.push([m[0], m[1], m[2], d]);
      }
    }
  }
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The floor material (surfaceproperties name) a trace hit, or null for the default. A bevel plane counts as the
 *  brush side facing the most like it. */
export function surfaceOf(tr) {
  const b = tr.brush;
  if (!b) return null;
  if (!b.surfs) return b.surf || null;
  if (tr.side >= 0 && tr.side < b.surfs.length) return b.surfs[tr.side];
  let best = -2, s = null;
  b.planes.forEach((p, i) => { const d = p.n[0] * tr.normal[0] + p.n[1] * tr.normal[1] + p.n[2] * tr.normal[2]; if (d > best) { best = d; s = b.surfs[i]; } });
  return s;
}
/** the sides a player's sweep needs, worked out ahead of the first touch */
export const readyBrush = (b) => { brushPlanes(b); };
export const sidesOf = (b) => brushPlanes(b);
/** how far a box reaches along a plane's normal; rot: how the brush is turned (s and e are in its own space, the box is not turned) */
export function boxReach(p, h, rot) {
  if (!rot) return Math.abs(p[0]) * h[0] + Math.abs(p[1]) * h[1] + Math.abs(p[2]) * h[2];
  return Math.abs(rot[0] * p[0] + rot[1] * p[1] + rot[2] * p[2]) * h[0] + Math.abs(rot[3] * p[0] + rot[4] * p[1] + rot[5] * p[2]) * h[1] + Math.abs(rot[6] * p[0] + rot[7] * p[1] + rot[8] * p[2]) * h[2];
}
export function clipBoxToBrush(b, s, e, h, tr, rot = null) {
  let enter = -1, leave = 1, clip = null, clipI = -1, startOut = false, getOut = false;
  const tp = brushPlanes(b, h[0] === 0 && h[1] === 0 && h[2] === 0);
  for (let i = 0; i < tp.length; i++) {
    const p = tp[i];
    const dist = p[3] + boxReach(p, h, rot);
    const d1 = p[0] * s[0] + p[1] * s[1] + p[2] * s[2] - dist;
    const d2 = p[0] * e[0] + p[1] * e[1] + p[2] * e[2] - dist;
    if (d2 > 0) getOut = true;
    if (d1 > 0) startOut = true;
    if (d1 > 0 && (d2 >= DIST_EPS || d2 >= d1)) return false; // completely in front of this side
    if (d1 <= 0 && d2 <= 0) continue;
    if (d1 > d2) { const f = (d1 - DIST_EPS) / (d1 - d2); if (f > enter) { enter = f; clip = p; clipI = i; } }
    else { const f = (d1 + DIST_EPS) / (d1 - d2); if (f < leave) leave = f; }
  }
  if (!startOut) {
    tr.startSolid = true; tr.land = false;
    if (!getOut) { tr.allSolid = true; tr.fraction = 0; }
    return true;
  }
  if (enter < leave && enter > -1 && enter < tr.fraction) {
    tr.fraction = Math.max(0, enter);
    tr.normal = [clip[0], clip[1], clip[2]];
    tr.brush = b; tr.side = clipI;
    return true;
  }
  return false;
}

/**
 * The player's box against a piece of ground, as the engine has it (dispcoll_common.cpp, SweepAABBTriIntersect): the bare triangle, no slab, which
 * would stick out behind thin plates. It stops only what comes at its front, and not what is across it already: that moves on out of it.
 * And nothing at all where the mapper let players through (SURF_NOHULL_COLL). Standing still (s = e) asks whether the box is across it.
 */
export function clipBoxToGround(b, s, e, h, tr) {
  if (b.flags & 4) return false;
  const n = b.planes[0].n, x = e[0] - s[0], y = e[1] - s[1], z = e[2] - s[2];
  if (!x && !y && !z) { // tr.land: across the ground and nothing else
    const t = { fraction: 1, startSolid: false, allSolid: false }; clipBoxToBrush(b.sheet, s, e, h, t); if (!t.startSolid) return false;
    tr.land = !tr.startSolid || !!tr.land; tr.startSolid = true; return true;
  }
  if (n[0] * x + n[1] * y + n[2] * z > DIST_EPS) return false;
  const t = { fraction: tr.fraction, normal: tr.normal, startSolid: false, allSolid: false };
  if (!clipBoxToBrush(b.sheet, s, e, h, t) || t.startSolid) return false;
  tr.fraction = t.fraction; tr.normal = t.normal; tr.brush = t.brush; tr.side = t.side; return true;
}

// ---------------------------------------------------------------- the player
// gamemovement.cpp CreateStuckTable: the 54 nudges CheckStuck tries, one at a time
const STUCK_TABLE = (() => {
  const t = [];
  for (let z = -0.125; z <= 0.125; z += 0.125) t.push([0, 0, z]);
  for (let y = -0.125; y <= 0.125; y += 0.125) t.push([0, y, 0]);
  for (let x = -0.125; x <= 0.125; x += 0.125) t.push([x, 0, 0]);
  for (let x = -0.125; x <= 0.125; x += 0.25) for (let y = -0.125; y <= 0.125; y += 0.25) for (let z = -0.125; z <= 0.125; z += 0.25) t.push([x, y, z]);
  const zi = [0, 1, 6];
  for (const z of zi) t.push([0, 0, z]);
  for (let y = -2; y <= 2; y += 2) t.push([0, y, 0]);
  for (let x = -2; x <= 2; x += 2) t.push([x, 0, 0]);
  for (const z of zi) for (let x = -2; x <= 2; x += 2) for (let y = -2; y <= 2; y += 2) t.push([x, y, z]);
  while (t.length < 54) t.push([0, 0, 0]); // the game's table is 54 long; the rest stays zero
  return t;
})();

export function newPlayer() {
  return {
    onGround: false, ducking: false, oldJump: false, airDashed: false, water: 0, waterJump: 0, eye: 68, cls: CLASSES[1],
    // ducking: hull ducked (FL_DUCKING), in a transition (m_bDucking), seconds since the transition began, eye fraction
    duckAmt: 0, duckRate: 8, // CS:GO: how far down one is, and how fast one gets there (every press and release of the key takes 2 off)
    inTrans: false, duckT: 1, duckFrac: 0, oldDuck: false, duckTimer: 0, airDucks: 0,
    stamina: 0, fallVel: 0, punch: 0, punchVel: 0, stepTime: 0, swimTime: 0, stepSide: 0, events: [], surf: null,
    ladder: null, // normal of the ladder being climbed (MOVETYPE_LADDER)
    base: [0, 0, 0], pushed: false, // m_vecBaseVelocity and FL_BASEVELOCITY (trigger_push)
    gravity: 1, fric: 1, wjVel: [0, 0], // m_surfaceFriction, and the push while leaping out of water
  };
}
const rulesOf = (P) => (P.cls && P.cls.rules) || RULES.tf;
/** The player's box (half sizes) as it stands now. */
export const hullOf = (P) => (P.ducking ? rulesOf(P).hull.duck : rulesOf(P).hull.stand);

/** Before each tick (CheckMovingGround): out of the pushing trigger, what it pushed with becomes the player's own speed. */
export function baseVelocityTick(P, vel, dt = TICK) {
  if (!P.pushed) { const k = 1 + dt * 0.5; vel.x += P.base[0] * k; vel.y += P.base[1] * k; vel.z += P.base[2] * k; P.base = [0, 0, 0]; }
  P.pushed = false;
}
/** After each tick (CTriggerPush::Touch): push = EntitySystem.pushes(). */
/** CheckMovingGround: a conveyor belt under the feet (its velocity, or null) carries like a push. Before baseVelocityTick */
export function rideBelt(P, belt) {
  if (!belt) return;
  P.base = P.pushed ? P.base.map((x, k) => x + belt[k]) : belt; P.pushed = true;
}
export function setPush(P, pos, push) {
  if (P.water < 2) P.base[2] = 0; // StartGravity has used the upward part
  if (!push) return;
  if (push[2] > 0 && P.onGround) { P.onGround = false; pos.z += 1; }
  P.base = push; P.pushed = true;
}

/**
 * One movement tick.
 * P    player state (see newPlayer), pos {x,y,z} and vel {x,y,z} are THREE.Vector3-like
 * inp  { fwd: -1..1, side: -1..1 (right +), jump: bool, duck: bool, walk: bool (Shift, where the game has it), yaw, pitch (deg, + looks down) }
 * env  { trace(fromFeet, toFeet, half, skip, noClip: through player clips) -> {fraction, normal, startSolid, allSolid}, inWater(p) -> bool, baseVel: [x,y,z],
 *        airAccel (sv_airaccelerate, default 10), autoHop (holding jump jumps again on every landing),
 *        free (CS:S: no speed cut and no stamina) }
 * Returns the height change to smooth for the eye (stairs).
 */
export function playerTick(P, pos, vel, inp, env, dt = TICK) {
  const trace = (a, b) => {
    const t = env.trace(a, b, hullOf(P));
    t.end = t.allSolid ? a.slice() : [a[0] + (b[0] - a[0]) * t.fraction, a[1] + (b[1] - a[1]) * t.fraction, a[2] + (b[2] - a[2]) * t.fraction];
    return t;
  };
  let o = [pos.x, pos.y, pos.z], v = [vel.x, vel.y, vel.z];
  const z0 = o[2], wasGround = P.onGround;
  const bv = env.baseVel || [0, 0, 0];
  const yaw = inp.yaw * Math.PI / 180, pitch = inp.pitch * Math.PI / 180;
  const fwd = [Math.cos(yaw), Math.sin(yaw), 0], right = [Math.sin(yaw), -Math.cos(yaw), 0];
  const maxSpeed = P.aimMax ? Math.min(P.cls.speed, P.aimMax) : P.cls.speed; // aiming (guns.js slow)
  const R = rulesOf(P), HULL = R.hull, STOP_SPEED = R.stopSpeed, ACCEL = R.accel, FRICTION = R.friction ?? 4, JUMP_SPEED = R.jump;
  const DUCK_TIME = R.duckTime, UNDUCK_TIME = R.unduckTime, AIR_DUCKS = R.airDucks, NON_JUMP_VELOCITY = R.nonJump;
  const DUCK_LIFT = R.lift ?? HULL.stand[2] * 2 - HULL.duck[2] * 2; // TF2 20: ducking in the air pulls the feet up
  const jumpPressed = inp.jump && (!P.oldJump || (env.autoHop && P.onGround)); // on the ground only: a scout's air jump stays a press
  const tired = R.stamina && !env.free ? R.stamina : null, weary = R.tired && !env.free ? R.tired : null; // CS:S, CS:GO
  P.oldJump = inp.jump;
  const TF = !!R.tf;
  const worn = P.stamina || 0; if (weary) P.stamina = Math.max(0, worn - weary.recover * dt);
  const maxNow = () => (weary ? maxSpeed * (1 - worn / 100) ** 2 : maxSpeed); // in hundredths, as it was before this tick's rest: that is what gives 185 (64 ticks)
  let crop = 1; // ducked on the ground when the tick began: slower (HandleDuckingSpeedCrop, before the duck itself)

  // ---- stuck inside something: just placed at a spawn, a wide search (the viewer's own); otherwise the engine's
  // CheckStuck (a train pushed us into a wall): one small nudge from its table every 0.05 s, and no move while stuck
  P.clock = (P.clock || 0) + dt;
  if (P.placed) { P.placed = false; if (env.trace(o, o, hullOf(P)).startSolid) unstick(); }
  P.ticks = (P.ticks || 0) + 1; // CheckInterval(STUCK): looked at once a second, and every tick while it goes on
  if ((P.stuckLast || P.ticks % Math.floor(1 / dt) === 0) && checkStuck()) { pos.x = o[0]; pos.y = o[1]; pos.z = o[2]; return 0; }
  // ---- timers, view punch, fall speed (Source PlayerMove)
  P.duckT = Math.min(1, P.duckT + dt);
  P.duckTimer = Math.max(0, P.duckTimer - dt);
  P.stepTime = Math.max(0, P.stepTime - dt);
  P.swimTime = Math.max(0, P.swimTime - dt);
  const waterWas = P.water, fallWas = v[2], leaping = P.waterJump > 0;
  if (!weary) P.stamina = tired ? Math.max(0, P.stamina - tired.recover * dt) : 0;
  decayPunch();
  if (v[2] > 250) P.onGround = false;
  if (P.ladder) categorizePosition(); // PlayerMove does this first for anyone not walking
  if (!P.onGround) P.fallVel = -v[2]; else P.jumping = false;
  // ---- ducking (TF2: the eye glides 0.2 s on the ground and the hull changes when it ends; in the air at once)
  if (R.duckGo) duckGo(); else duck();
  // ---- water
  categorizeWater();

  if (R.ladders && !ladderMove()) P.ladder = null;
  if (P.ladder) fullLadderMove(); else fullWalkMove();
  if (!P.ladder) waterSounds(waterWas, fallWas, leaping);
  stepSound();

  P.eye = eyeNow();

  pos.x = o[0]; pos.y = o[1]; pos.z = o[2];
  vel.x = v[0]; vel.y = v[1]; vel.z = v[2];
  // smooth the view over stairs and step-downs while staying on the ground
  return wasGround && P.onGround ? o[2] - z0 : 0;

  // ------------------------------------------------------------ the engine's walk, in its own order (TF: CTFGameMovement, else CGameMovement)
  function eyeNow() { return P.cls.eye + (R.duckEye - P.cls.eye) * P.duckFrac; }
  // LadderMove: true while there is a ladder; P.ladder is its normal while climbing. Sets the velocity outright, no gravity
  function ladderMove() {
    const cp = Math.cos(pitch), f3 = [Math.cos(yaw) * cp, Math.sin(yaw) * cp, -Math.sin(pitch)];
    const mix = (f, s) => [0, 1, 2].map((k) => f3[k] * f + right[k] * s);
    let to;
    if (P.ladder) to = P.ladder.map((x) => -x);
    else {
      if (!inp.fwd && !inp.side) return false;
      to = mix(inp.fwd, inp.side);
      const l = Math.hypot(...to) || 1; to = to.map((x) => x / l);
    }
    // LadderMask: player clips do not count. Official maps put them flush beside the ladder (de_nuke, de_train, cs_militia),
    // where they would be hit first and nobody could get on
    const t = env.trace(o, [0, 1, 2].map((k) => o[k] + to[k] * LADDER_REACH), hullOf(P), null, true);
    if (t.fraction === 1 || !t.brush || !(t.brush.ladder || /^(wood)?ladder$/.test(surfaceOf(t)))) return false; // the contents, or a climbable surface
    const n = t.normal;
    if (n[2] > 0.999) return false; // the top of one, met from above by who looks down: there is no way up it, and they would hang there for good
    P.ladder = n; P.gravity = 1; // SetGravity(0) reads as normal gravity once off it
    if (inp.jump) { P.ladder = null; v = n.map((x) => x * LADDER_JUMP); return true; }
    const below = [o[0], o[1], o[2] - 1], onFloor = P.onGround || env.trace(below, below, [0, 0, 0]).startSolid;
    const climb = CLIMB_SPEED * (R.ladder ?? 1) * (P.ducking ? R.duckSpeed : 1); // crouched: slower, and silent (stepSound)
    const key = (x) => Math.max(-1, Math.min(1, x)), fs = key(inp.fwd) * climb, ss = key(inp.side) * climb; // the keys (a phone's stick by how far it is pushed)
    if (!fs && !ss) { v = [0, 0, 0]; return true; }
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const w = mix(fs, ss), pl = Math.hypot(n[0], n[1]) || 1, perp = [-n[1] / pl, n[0] / pl, 0], up = cross(n, perp);
    const into = dot(w, n), off = n.map((x) => x * into);
    let lat = w.map((x, k) => x - off[k]);
    const side = dot(perp, lat), ang = perp.map((x, k) => x * side + off[k]), al = Math.hypot(...ang) || 1;
    if (dot(ang, n) / al < LADDER_ANGLE) { const u = dot(up, lat); lat = up.map((x, k) => x * u + perp[k] * LADDER_DAMPEN * side); }
    v = lat.map((x, k) => x - into * up[k]); // pushing into the ladder climbs it
    if (onFloor && into > 0) v = v.map((x, k) => x + CLIMB_SPEED * n[k]); // on the floor, walking away from it
    return true;
  }
  // FullLadderMove
  function fullLadderMove() {
    categorizeWater();
    for (let k = 0; k < 3; k++) v[k] += bv[k];
    tryPlayerMove();
    for (let k = 0; k < 3; k++) v[k] -= bv[k];
  }
  // FullWalkMove
  function fullWalkMove() {
    if (P.water < 2) { v[2] += bv[2] * dt - GRAVITY * P.gravity * 0.5 * dt; clampVelocity(); }
    if (P.waterJump > 0) {
      // leaping out of water: straight at the ledge until out of the water
      P.waterJump -= dt;
      if (P.waterJump <= 0 || !P.water) P.waterJump = 0;
      v[0] = P.wjVel[0]; v[1] = P.wjVel[1];
      tryPlayerMove();
      categorizeWater();
      return;
    }
    if (P.water >= 2) {
      if (P.water === 2) checkWaterJump();
      if (v[2] < 0) P.waterJump = 0;
      if (inp.jump && !P.waterJump) {
        P.onGround = false; v[2] = SWIM_UP;
        if (P.swimTime <= 0) { P.swimTime = 1; stepEvent('swim', 0.2); }
      }
      waterMove();
      categorizePosition();
      return;
    }
    if (jumpPressed) checkJump();
    clampVelocity();
    if (P.onGround) { v[2] = 0; friction(); walkMove(); } else airMove();
    categorizePosition();
    if (P.water < 2 && !P.waterJump) { v[2] -= GRAVITY * P.gravity * 0.5 * dt; clampVelocity(); }
    if (P.onGround) v[2] = 0;
    checkFalling();
  }
  // CheckJumpButton and AirDash
  function checkJump() {
    // TF2: not while crouched, but for a scout in the air (a duck still in its 0.2 s transition is not crouched yet:
    // a crouch jump, duck + jump together). The Counter-Strikes jump at any time
    if (TF && P.ducking && (P.inTrans || ( (P.onGround || !P.cls.doubleJump)))) return;
    if (!P.onGround) {
      // scout's air jump: a fresh jump in the direction held, a little weaker, with no gravity taken off it
      if (!P.cls.doubleJump || P.airDashed) return;
      P.airDashed = true; P.airDucks = 0;
      const { w } = wish(false);
      v = [w[0], w[1], R.airJump];
      return;
    }
    const spd = Math.hypot(v[0], v[1], v[2]), cap = R.bunnyCap * maxSpeed;
    if (!(TF ? env.uncapped : env.free) && spd > cap) for (let k = 0; k < 3; k++) v[k] *= cap / spd;
    P.onGround = false;
    // on top of the half tick of gravity already taken (while ducking it is set instead); then the other half:
    // TF2 50 units standing, 52.2 for a crouch jump; CS:S 54.7 standing, not the 57 its formula is named after
    P.jumping = true; // m_bJumping: until one stands again
    v[2] = (P.inTrans || P.ducking ? 0 : v[2]) + JUMP_SPEED * (P.surf === 'slipperyslime' ? 0.7 : 1);
    if (tired) { v[2] *= 1 - P.stamina / tired.max; P.stamina = tired.jump; }
    if (weary) { v[2] *= 1 - P.stamina / 100; P.stamina = Math.min(weary.max, P.stamina + weary.jump * JUMP_SPEED); }
    v[2] -= GRAVITY * P.gravity * 0.5 * dt;
    stepEvent('jump', 1);
  }
  // CategorizePosition: what we stand on (TF2: stepping down up to 18 units with it while walking)
  function categorizePosition() {
    P.fric = 1;
    categorizeWater();
    if (v[2] > NON_JUMP_VELOCITY || (P.ladder && v[2] > 0)) { P.onGround = false; return; }
    const walking = TF && P.onGround && P.water < 3, down = walking ? 2 + STEP : 2;
    let t = trace(o, [o[0], o[1], o[2] - down]);
    const stands = (q) => q.fraction < 1 && !q.allSolid && q.normal[2] >= WALKABLE;
    if (stands(t)) {
      if (walking && !t.startSolid && t.fraction > 0 && Math.abs(o[2] - t.end[2]) > 0.5 * DIST_EPS) o = t.end;
    } else {
      // too steep, or nothing: does any quarter of the box stand on something?
      const h = hullOf(P), q = [h[0] / 2, h[1] / 2, h[2]];
      t = null;
      for (const [x, y] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) {
        const a = [o[0] + x * q[0], o[1] + y * q[1], o[2]];
        const c = env.trace(a, [a[0], a[1], a[2] - down], q);
        if (stands(c)) { t = c; break; }
      }
      if (!t) { P.onGround = false; if (v[2] > 0) P.fric = RISING_FRICTION; return; }
    }
    P.onGround = true; P.ground = t.body ?? -1; // the entity stood on, for conveyor belts
    P.surf = surfaceOf(t);
    P.fric = Math.min(1, (R.floors[P.surf] ?? FLOORS[P.surf] ?? 0.8) * 1.25);
    P.waterJump = 0; P.airDashed = false; P.airDucks = 0;
    v[2] = 0;
  }
  // StepMove. TF2: over the step first; along the floor only if that ends on something steep or gets nowhere.
  // CS:S: both, and the one that went further
  function stepMove() {
    const o0 = o.slice(), v0 = v.slice();
    let low = null;
    const along = () => { o = o0.slice(); v = v0.slice(); tryPlayerMove(); };
    if (!TF) { along(); low = [o, v]; o = o0.slice(); v = v0.slice(); }
    let t = trace(o, [o[0], o[1], o[2] + STEP + DIST_EPS]);
    if (!t.startSolid && !t.allSolid) o = t.end;
    tryPlayerMove();
    t = trace(o, [o[0], o[1], o[2] - STEP - DIST_EPS]);
    if (!t.startSolid && !t.allSolid) o = t.end;
    const steep = t.fraction < 1 && t.normal[2] < WALKABLE;
    if (TF) { if (steep || (o[0] === o0[0] && o[1] === o0[1] && o[2] === o0[2])) along(); return; }
    const far = (p) => (p[0] - o0[0]) ** 2 + (p[1] - o0[1]) ** 2;
    if (steep || t.fraction === 1 || far(low[0]) > far(o)) [o, v] = low; else v[2] = low[1][2];
  }
  // ClipVelocity with sv_wallbug 0 (the public code since 2025): never pulled into the surface, and pushed a hair off it
  function clipVelocity(a, n) {
    const back = Math.max(0, -(a[0] * n[0] + a[1] * n[1] + a[2] * n[2])) + DIST_EPS;
    return [a[0] + n[0] * back, a[1] + n[1] * back, a[2] + n[2] * back];
  }
  // TryPlayerMove with sv_wallbug 0
  function tryPlayerMove() {
    const primal = v.slice(), len = Math.max(1, Math.hypot(...v)), air = !P.onGround;
    let orig = v.slice(), left = dt, all = 0, planes = [];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (let bump = 0; bump < 4; bump++) {
      const speed = Math.hypot(v[0], v[1], v[2]);
      if (!speed) break;
      const end = [0, 1, 2].map((k) => o[k] + v[k] * left + (planes.length === 1 ? planes[0][k] * DIST_EPS : 0));
      const t = trace(o, end);
      let f = t.fraction;
      // touching already: gather the surfaces without moving
      if (all === 0 && f < 1 && speed * left >= DIST_EPS && f * speed * left < DIST_EPS) f = 0;
      all += f;
      if (t.allSolid) { v = [0, 0, 0]; return; }
      if (f * len > DIST_EPS) {
        if (f === 1 && env.trace(t.end, t.end, hullOf(P)).startSolid) { v = [0, 0, 0]; break; }
        o = t.end; orig = v.slice(); planes = [];
      }
      if (f === 1) break;
      left -= left * f;
      if (planes.length >= 5) { v = [0, 0, 0]; break; }
      if (air && v[2] < 0 && t.normal[2] >= WALKABLE && Math.hypot(v[0], v[1]) < 1) { v = [0, 0, 0]; break; }
      planes.push(t.normal);
      if (planes.length === 1 && air) { v = clipVelocity(orig, planes[0]); orig = v.slice(); continue; }
      let i;
      for (i = 0; i < planes.length; i++) {
        v = clipVelocity(orig, planes[i]);
        if (planes.every((n, j) => j === i || dot(v, n) >= 0)) break;
      }
      if (i === planes.length) {
        if (planes.length !== 2) { v = [0, 0, 0]; break; }
        const d = cross(planes[0], planes[1]), l = Math.hypot(...d) || 1, s = dot(d, v) / (l * l);
        v = d.map((x) => x * s);
      }
      if (dot(v, primal) <= 0) { v = [0, 0, 0]; break; }
    }
    if (all === 0 && planes.length) v = [0, 0, 0];
    // slammed into a wall
    const lost = Math.hypot(primal[0], primal[1]) - Math.hypot(v[0], v[1]);
    if (lost > MAX_SAFE_FALL) roughLanding(lost > MAX_SAFE_FALL * 2 ? 1 : 0.85);
  }
  // CheckWaterJump: a wall at the waist, free above the eyes, and somewhere to stand on behind it
  function checkWaterJump() {
    if (P.waterJump || v[2] < -180) return;
    const dir = TF ? wish(false).dir : fwd; // CS:S: where the player looks, keys or not
    const cs = Math.hypot(v[0], v[1]);
    // backing away from it. CS:S has no exception for the jump key, so the 0.03 that clipVelocity leaves off a wall one
    // leans on must not count, or nobody would ever get out (the viewer's own allowance)
    if (cs > (TF ? 0 : 1) && v[0] * dir[0] + v[1] * dir[1] < 0 && !(TF && inp.jump)) return;
    const ahead = (p) => [p[0] + dir[0] * R.waterJumpReach, p[1] + dir[1] * R.waterJumpReach, p[2]];
    const mid = [o[0], o[1], o[2] + hullOf(P)[2]];
    let t = trace(mid, ahead(mid));
    if (t.fraction === 1) return;
    const push = [-50 * t.normal[0], -50 * t.normal[1]];
    const high = [o[0], o[1], o[2] + eyeNow() + WATERJUMP_HEIGHT], over = ahead(high);
    P.wjVel = push;
    if (trace(high, over).fraction < 1) return;
    t = trace(over, [over[0], over[1], over[2] - 1024]);
    if (t.fraction < 1 && t.normal[2] >= WALKABLE) { v[2] = R.waterJumpUp; P.waterJump = 2; }
  }
  // WaterMove
  function waterMove() {
    const { w, f: w1 } = wish(true);
    if (inp.jump) { if (!TF || P.water === 3) w[2] += maxSpeed; } else if (!inp.fwd && !inp.side) w[2] -= WATER_SINK;
    else if (!TF) w[2] += Math.max(0, Math.min(maxSpeed, -2 * Math.sin(pitch) * w1)); // CS:S: looking up swims up faster
    const full = Math.hypot(w[0], w[1], w[2]), ws = Math.min(full, maxSpeed) * WATER_SPEED_SCALE;
    const speed = Math.hypot(v[0], v[1], v[2]);
    let ns = 0;
    if (speed) { ns = speed - dt * speed * FRICTION * P.fric; if (ns < 0.1) ns = 0; for (let k = 0; k < 3; k++) v[k] *= ns / speed; }
    if (ws >= 0.1 && ws > ns) { const a = Math.min(ws - ns, ACCEL * ws * dt * P.fric); for (let k = 0; k < 3; k++) v[k] += a * w[k] / full; }
    for (let k = 0; k < 3; k++) v[k] += bv[k];
    const dest = [o[0] + v[0] * dt, o[1] + v[1] * dt, o[2] + v[2] * dt];
    if (trace(o, dest).fraction === 1) {
      // pressed down from a step above: walks up stairs under water
      const t = trace([dest[0], dest[1], dest[2] + STEP + 1], dest);
      if (!t.startSolid && !t.allSolid) o = t.end; else tryPlayerMove();
    } else if (P.onGround) stepMove(); else tryPlayerMove();
    for (let k = 0; k < 3; k++) v[k] -= bv[k];
  }
  // ------------------------------------------------------------ pieces
  // CGameMovement::CheckStuck (server side, as the game decides): returns true while still stuck
  function checkStuck() {
    const held = env.trace(o, o, hullOf(P)); if (!held.startSolid) { P.stuckLast = 0; return false; }
    // in the world: the whole table at once, as the game's client does it, so that nobody stands still for a second over a hair's breadth of ground
    if (!P.stuckLast) for (const d of STUCK_TABLE) { const p = [o[0] + d[0], o[1] + d[1], o[2] + d[2]]; if (!env.trace(p, p, hullOf(P)).startSolid) { o = p; return false; } }
    // across the ground alone nothing keeps one from walking out of it (clipBoxToGround), so one may: the game would hold one here, but hardly gets one
    // into this. Not as the game's code
    if (held.land) { P.stuckLast = 0; return false; }
    if (P.stuckTime !== undefined && P.stuckTime >= P.clock - 0.05) return true; // CHECKSTUCK_MINTIME
    P.stuckTime = P.clock;
    const i = P.stuckLast || 0; P.stuckLast = i + 1;
    const d = STUCK_TABLE[i % 54];
    const p = [o[0] + d[0], o[1] + d[1], o[2] + d[2]];
    if (!env.trace(p, p, hullOf(P)).startSolid) { P.stuckLast = 0; o = p; return false; }
    return true;
  }
  function unstick() {
    for (let r = 1; r <= 36; r += r < 8 ? 1 : 4) {
      for (const d of [[0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, -1], [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0]]) {
        const p = [o[0] + d[0] * r, o[1] + d[1] * r, o[2] + d[2] * r];
        if (!env.trace(p, p, hullOf(P)).startSolid) { o = p; return; }
      }
    }
  }
  function wish(withPitch) {
    const f = inp.fwd * INPUT_SPEED, s = inp.side * INPUT_SPEED;
    let w;
    if (withPitch) {
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const f3 = [Math.cos(yaw) * cp, Math.sin(yaw) * cp, -sp];
      w = [f3[0] * f + right[0] * s, f3[1] * f + right[1] * s, f3[2] * f];
    } else w = [fwd[0] * f + right[0] * s, fwd[1] * f + right[1] * s, 0];
    let speed = Math.hypot(w[0], w[1], w[2]);
    let cap = P.onGround ? maxNow() : maxSpeed;
    if (inp.walk && R.walk && P.onGround && (R.slowAtOnce || (!P.ducking && !(P.duckAmt > 0)))) cap *= R.walk; // CS:S: both at once, 44 a second with the knife
    w = w.map((x) => x * crop); speed *= crop; cap *= crop;
    const f1 = f * crop * (speed > cap ? cap / speed : 1); // forward part, as CheckParameters leaves it
    const dir = speed > 0 ? [w[0] / speed, w[1] / speed, w[2] / speed] : [0, 0, 0];
    if (speed > cap) { w = w.map((x) => x * cap / speed); speed = cap; }
    return { w, dir, speed, f: f1 };
  }
  function accelerate(dir, wishSpeed, accel) {
    const cur = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2];
    const add = wishSpeed - cur;
    if (add <= 0) return;
    // CS:GO crouched or walking: as with the knife in hand, whatever is carried; else at 73 a second friction would win
    const full = R.duckGo && P.onGround ? P.duckAmt > 0 ? 250 * R.duckSpeed : inp.walk && R.walk ? 250 * R.walk : maxSpeed * Math.min(1, wishSpeed / (maxNow() || 1)) : wishSpeed, a = Math.min(add, accel * dt * full * P.fric);
    for (let k = 0; k < 3; k++) v[k] += a * dir[k];
  }
  function airAccelerate(dir, wishSpeed, accel) {
    const capped = Math.min(wishSpeed, AIR_SPEED_CAP);
    const cur = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2];
    const add = capped - cur;
    if (add <= 0) return;
    const a = Math.min(add, accel * wishSpeed * dt * P.fric);
    for (let k = 0; k < 3; k++) v[k] += a * dir[k];
  }
  function friction() {
    const speed = Math.hypot(v[0], v[1], v[2]);
    if (speed < 0.1) return;
    const control = speed < STOP_SPEED ? STOP_SPEED : speed;
    const ns = Math.max(0, speed - control * FRICTION * P.fric * dt);
    for (let k = 0; k < 3; k++) v[k] *= ns / speed;
  }
  function capSpeed() {
    const sp = Math.hypot(v[0], v[1]);
    if (sp > maxSpeed) { v[0] *= maxSpeed / sp; v[1] *= maxSpeed / sp; }
  }
  function clampVelocity() { for (let k = 0; k < 3; k++) v[k] = Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, v[k])); }
  function stayOnGround() {
    let t = trace(o, [o[0], o[1], o[2] + 2]);
    const start = t.end;
    t = trace(start, [o[0], o[1], o[2] - STEP]);
    if (t.fraction > 0 && t.fraction < 1 && !t.startSolid && t.normal[2] >= WALKABLE && Math.abs(o[2] - t.end[2]) > 0.5 * DIST_EPS) o = t.end;
  }
  function walkMove() {
    const { dir, speed } = wish(false);
    if (tired && P.stamina > 0) { const k = Math.pow(1 - P.stamina / tired.max, dt * 70); v[0] *= k; v[1] *= k; } // CS:S, per 1/70 s
    v[2] = 0;
    // TF2: a wish speed too low to beat friction gets just enough acceleration to creep forward
    let accel = ACCEL;
    if (TF && speed > 0 && speed < 100 * FRICTION * P.fric / ACCEL) {
      const control = Math.max(STOP_SPEED, Math.hypot(v[0], v[1]));
      accel = control * FRICTION * P.fric / speed + 1;
    }
    accelerate(dir, speed, accel);
    v[2] = 0;
    if (TF) capSpeed(); // CS:S only lets friction slow a player who lands fast
    if (weary) { const sp = Math.hypot(v[0], v[1]), top = maxNow() * crop * (inp.walk && R.walk && !(P.duckAmt > 0) && Math.hypot(vel.x, vel.y) < maxSpeed * R.walk + 25 ? R.walk : 1); if (sp > top) { v[0] *= top / sp; v[1] *= top / sp; } } // CS:GO cuts at once: measured, a running jump lands at 185
    // TF2: moving backwards is limited to 90% of max speed (not below 100, so slow classes keep theirs)
    if (R.backClamp && Math.hypot(v[0], v[1]) > BACK_SPEED_MIN) {
      const back = v[0] * fwd[0] + v[1] * fwd[1];
      if (back < 0) {
        const side = v[0] * right[0] + v[1] * right[1];
        const b = Math.max(back, -maxSpeed * BACK_SPEED);
        v[0] = fwd[0] * b + right[0] * side; v[1] = fwd[1] * b + right[1] * side;
        capSpeed();
      }
    }
    v[0] += bv[0]; v[1] += bv[1];
    if (Math.hypot(v[0], v[1]) < 1) { v = TF ? [0, 0, 0] : [-bv[0], -bv[1], 0]; if (R.duckGo) stayOnGround(); return; }
    const dest = [o[0] + v[0] * dt, o[1] + v[1] * dt, o[2]];
    const t = trace(o, dest);
    if (t.fraction === 1) o = t.end; else stepMove();
    v[0] -= bv[0]; v[1] -= bv[1];
    if (!TF) stayOnGround(); // TF2 does it in CategorizePosition
  }
  function airMove() {
    const { dir, speed } = wish(false);
    airAccelerate(dir, speed, env.airAccel || R.airAccel || AIR_ACCEL);
    v[0] += bv[0]; v[1] += bv[1];
    tryPlayerMove();
    v[0] -= bv[0]; v[1] -= bv[1];
  }
  // TF2 CTFGameMovement::Duck: DuckOverrides, then OnDuck / OnUnDuck
  function duck() {
    const ground = P.onGround;
    let want = inp.duck;
    // TF2's DuckOverrides
    if (TF && ((P.water >= 1 && !ground) || P.water >= 3)) want = false; // no ducking in water
    if (TF && P.duckTimer > 0 && ground) want = false;                    // a short wait after standing up
    if (TF && P.ducking && P.inTrans) want = false;                        // no re-duck while standing up
    if (!ground && P.airDucks >= AIR_DUCKS) want = false;            // two air ducks per jump
    const pressed = want && !P.oldDuck, released = !want && P.oldDuck;
    P.oldDuck = want;
    if (R.slowAtOnce ? inp.duck || P.inTrans || P.ducking : P.ducking && ground) crop = R.duckSpeed;
    if (!want && !P.inTrans && !P.ducking) return;
    if (want) {
      if (pressed && !P.ducking) { P.duckT = 0; P.inTrans = true; }
      if (P.inTrans) {
        if (P.duckT > DUCK_TIME || P.ducking || !ground) finishDuck();
        else P.duckFrac = spline(P.duckT / DUCK_TIME);
      }
      return;
    }
    if (released) {
      P.duckTimer = DUCK_RETRY;
      if (!ground) P.airDucks++;
      if (P.ducking) P.duckT = 0;
      else if (P.inTrans && !R.riseWhole) P.duckT = UNDUCK_TIME - (P.duckT / DUCK_TIME) * UNDUCK_TIME; // let go half way: go back up from there
    }
    if (canUnduck()) {
      if (P.duckT > UNDUCK_TIME || !ground) finishUnduck();
      else { P.duckFrac = spline(1 - P.duckT / UNDUCK_TIME); P.inTrans = true; }
    } else if (!R.riseWhole || ground) {
      // under something: stay ducked and stand up once there is room
      P.ducking = true; P.inTrans = false; P.duckT = 0; P.duckFrac = 1;
    }
  }
  // CS:GO: one goes down and up by degrees, at a rate that hammering the key wears out
  function duckGo() {
    const ground = P.onGround; if (P.ducking && P.duckAmt < 0.5) P.duckAmt = 1; // put here crouched (a checkpoint)
    if (inp.duck !== P.oldDuck) P.duckRate = Math.max(0, P.duckRate - 2); P.oldDuck = inp.duck; 
    const want = inp.duck && P.duckRate >= 1.5 && (P.ducking || P.clock - (P.duckAt ?? -9) > R.duckWait - 0.001); // and not again so soon after the last time all the way down (sv_timebetweenducks)
    if (P.duckRate >= 8) P.duckFrom = o; // three times as fast again once one has gone 64 units from where the key was not yet worn, but not while on the way down or up
    P.duckRate = Math.min(8, P.duckRate + (P.duckFrom && !(P.duckAmt > 0 && P.duckAmt < 1) && Math.hypot(o[0] - P.duckFrom[0], o[1] - P.duckFrom[1]) > 64 ? 9 : 3) * dt); if (want && !P.ducking && (!ground || P.duckAmt + 0.8 * P.duckRate * dt >= 1)) P.duckAt = P.clock;
    if (want) { P.duckAmt = ground ? Math.min(1, P.duckAmt + 0.8 * P.duckRate * dt) : 1; if (P.duckAmt >= 1) finishDuck(); }
    else if (P.duckAmt > 0) {
      if (!canUnduck()) { P.duckAmt = 1; P.ducking = true; } // no room: crouched where one is
      else if (!ground) { P.duckAmt = 0; finishUnduck(); }
      else { P.duckAmt = Math.max(0, P.duckAmt - Math.max(1.5, P.duckRate) * dt); if (P.duckAmt <= 0.75) P.ducking = false; }
    }
    P.inTrans = P.duckAmt > 0 && P.duckAmt < 1; P.duckFrac = spline(P.duckAmt); crop = 1 - (1 - R.duckSpeed) * P.duckAmt;
  }
  function finishDuck() {
    P.inTrans = false; P.duckFrac = 1;
    if (P.ducking) return;
    P.ducking = true;
    if (!P.onGround) o = [o[0], o[1], o[2] + DUCK_LIFT]; // in the air the legs come up, the head stays
    // FixPlayerCrouchStuck: in something now? up to 36 units higher, one at a time
    for (let i = 0; i <= 36; i++) { const q = [o[0], o[1], o[2] + i]; if (!env.trace(q, q, HULL.duck).startSolid) { o = q; break; } }
    categorizePosition();
  }
  // like Source, this runs even when the hull never finished ducking (let go half way): in the air it then needs 20
  // units of room below and drops the feet by 20 all the same. That quirk is the crouch tap (ctap): duck, let go,
  // jump while standing back up, and the body sinks and the jump comes out lower.
  function canUnduck() {
    if (P.onGround) return !env.trace(o, o, HULL.stand).startSolid;
    // in the air the feet go back down 20 units: there must be room for that
    const t = env.trace(o, [o[0], o[1], o[2] - DUCK_LIFT], HULL.stand);
    return !t.startSolid && t.fraction === 1;
  }
  function finishUnduck() {
    if (!P.onGround) o = [o[0], o[1], o[2] - DUCK_LIFT];
    P.ducking = false; P.inTrans = false; P.duckT = 0; P.duckFrac = 0;
    categorizePosition();
  }
  // Source CheckFalling + PlayerRoughLandingEffects (TF2: scouts only for falls that would hurt)
  function checkFalling() {
    if (!P.onGround || P.fallVel <= 0) return;
    if (weary) P.stamina = Math.min(weary.max, P.stamina + weary.land * P.fallVel);
    if (P.fallVel >= FALL_PUNCH) {
      let vol = 0.5;
      if (P.water === 0) { if (P.fallVel > MAX_SAFE_FALL) vol = 1; else if (P.fallVel > MAX_SAFE_FALL / 2) vol = 0.85; }
      roughLanding(vol);
      if (TF && P.fallVel > 650) P.punchUp = 2; // it hurts: any damage kicks the view (FlPlayerFallDamage, ApplyPunchImpulseX)
    }
    P.fallVel = 0;
  }
  function roughLanding(vol) {
    if (P.cls.doubleJump && vol < 1) return;
    P.punch = P.fallVel * 0.013;
    P.stepTime = 0.4;
    stepEvent('land', vol);
  }
  // the view punch springs back (Source DecayPunchAngle): roll from a hard landing, pitch from a shotgun
  function decayPunch() {
    const p = P.punchUp || 0, q = P.punchUpVel || 0;
    if (P.punch * P.punch + P.punchVel * P.punchVel + p * p + q * q <= 0.001) { P.punch = P.punchVel = P.punchUp = P.punchUpVel = 0; return; }
    const step = (x, v) => { x += v * dt; v *= Math.max(0, 1 - PUNCH_DAMPING * dt); v -= x * Math.min(2, Math.max(0, PUNCH_SPRING * dt)); return [Math.max(-89, Math.min(89, x)), v]; };
    [P.punch, P.punchVel] = step(P.punch, P.punchVel); [P.punchUp, P.punchUpVel] = step(p, q);
  }
  // footsteps (TF2 CTFPlayer::GetStepSoundVelocities / SetStepSoundTime). Ankle-deep water splashes, knee-deep
  // water wades (Source UpdateStepSound); otherwise the floor's own material
  function stepSound() {
    if (P.stepTime > 0) return;
    if (P.ladder) { if (!P.ducking && Math.hypot(v[0], v[1], v[2]) >= 60) { P.stepTime = 0.45; stepEvent('step', 0.5, 'ladder'); } return; }
    if (!P.onGround || P.water > 1) return;
    const speed = Math.hypot(v[0], v[1], v[2]), ground2 = Math.hypot(v[0], v[1]);
    const walkV = maxSpeed * (P.ducking ? 0.25 : 0.3), runV = maxSpeed * (P.ducking ? 0.3 : 0.8);
    if (speed < walkV || ground2 <= 0.0001) return;
    const walking = speed < runV;
    const own = R.steps; if (own && (P.ducking || speed <= maxSpeed * own.quiet + 1)) return;
    const wet = wetness();
    if (wet === 'wade') { P.stepTime = 0.6; stepEvent('step', 0.65, 'wade'); return; }
    if (wet === 'water') { P.stepTime = walking ? 0.4 : 0.3; stepEvent('step', walking ? 0.2 : 0.5, 'water'); return; }
    P.stepTime = own && own.every ? own.every : (400 - 200 * Math.min(1, Math.max(0, (maxSpeed - 200) / 250))) / 1000 + (own && own.every ? 0 : walking ? 0.1 : 0) + (P.ducking ? 0.1 : 0);
    stepEvent('step', walking ? 0.25 : 0.55);
  }
  function wetness() {
    if (P.water !== 1 || !env.inWater) return null;
    return env.inWater([o[0], o[1], o[2] + hullOf(P)[2] * 2 * 0.2]) ? 'wade' : 'water';
  }
  // one sound from the left or right foot, alternating (Source PlayStepSound)
  function stepEvent(type, vol, surf) {
    P.stepSide ^= 1;
    P.events.push({ type, vol, side: P.stepSide, surf: surf || wetness() || P.surf || null });
  }
  // into or out of the water. TF2 splashes on the way in when falling fast or with water 20 deep below the feet, and
  // says nothing on the way out; the shared code (CS:S) plays the swimming sound both ways
  function waterSounds(was, fall, leaping) {
    if (!was === !P.water) return;
    if (!TF) { if (!leaping) stepEvent('swim', 0.2); return; }
    if (P.water && (fall <= -200 || env.trace(o, [o[0], o[1], o[2] - 20], [0.1, 0.1, 0.1]).fraction >= 1)) stepEvent('splash', 0.9);
  }
  function categorizeWater() {
    P.water = 0;
    if (!env.inWater) return;
    const h = hullOf(P)[2] * 2;
    if (!env.inWater([o[0], o[1], o[2] + 1])) return;
    P.water = 1;
    if (TF) { // the eyes first, then a waist 12 above the middle
      if (env.inWater([o[0], o[1], o[2] + eyeNow()])) P.water = 3;
      else if (env.inWater([o[0], o[1], o[2] + h * 0.5 + 12])) P.water = 2;
      return;
    }
    if (!env.inWater([o[0], o[1], o[2] + h * 0.5])) return;
    P.water = 2;
    if (env.inWater([o[0], o[1], o[2] + P.eye])) P.water = 3;
  }
}
