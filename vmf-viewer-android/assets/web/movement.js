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
// env.free lifts both, as surf, bhop and kz servers do)
export const RULES = {
  tf: { tf: true, hull: HULL, duckEye: DUCK_EYE, accel: 10, stopSpeed: 100, jump: 289, airJump: 268.3281573, bunnyCap: 1.2, backClamp: true, airDucks: 2,
    duckSpeed: 1 / 3, nonJump: 250, duckTime: 0.2, unduckTime: 0.2 },
  cs: { hull: { stand: [16, 16, 36], duck: [16, 16, 27] }, duckEye: 46, accel: 5, stopSpeed: 75, jump: Math.sqrt(2 * 800 * 57),
    bunnyCap: 1.1, stamina: { max: 100, jump: 25, recover: 19 }, backClamp: false, airDucks: Infinity, duckSpeed: 0.34, nonJump: 140, duckTime: 0.4, unduckTime: 0.2 },
};
// CS:S maps: one player, knife out (250; guns are 210-250)
export const CS_CLASSES = [{ id: 'cs', name: '칼', speed: 250, eye: 64, rules: RULES.cs }];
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

const GRAVITY = 800, FRICTION = 4, AIR_ACCEL = 10, MAX_VELOCITY = 3500;
const STEP = 18, AIR_SPEED_CAP = 30, WALKABLE = 0.7;
const BACK_SPEED = 0.9, BACK_SPEED_MIN = 100;           // tf_clamp_back_speed(_min): backpedalling is slower
const INPUT_SPEED = 450;                                 // cl_forwardspeed / cl_sidespeed
const DIST_EPS = 0.03125;
// ducking (TF2): 0.2 s down, 0.2 s up on the ground, instant in the air; 0.3 s before ducking again; 2 air ducks per jump
const DUCK_RETRY = 0.3;
// landing (Source CheckFalling): only falls of 350+ jolt the view (roll = fall speed x 0.013) and make a landing sound
const FALL_PUNCH = 350, MAX_SAFE_FALL = 580, PUNCH_DAMPING = 9, PUNCH_SPRING = 65;
const spline = (x) => x * x * (3 - 2 * x); // SimpleSpline
const WATER_SPEED_SCALE = 0.8, WATER_SINK = 60, SWIM_UP = 100, WATERJUMP_UP = 256;
const TF_WATERJUMP_UP = 300, TF_WATERJUMP_FORWARD = 30, WATERJUMP_HEIGHT = 8;
// the floor materials more slippery than the usual 0.8 (friction in TF2's surfaceproperties; its snow is not one of them)
const TF_FLOORS = { ice: 0.1, slipperymetal: 0.1, slipperyslime: 0.1, metal_bouncy: 0, gravel: 0.4, glass: 0.5, combine_glass: 0.5,
  mud: 0.6, glassbottle: 0.4, pottery: 0.4, popcan: 0.3, paintcan: 0.3, roller: 0.7, slidingrubbertire: 0.2,
  slidingrubbertire_front: 0.2, slidingrubbertire_rear: 0.2, brakingrubbertire: 0.6 };
const RISING_FRICTION = 0.25; // m_surfaceFriction while rising through the air: a quarter of the air control

// ---------------------------------------------------------------- swept box against convex brushes
// trace = { fraction, normal, startSolid, allSolid }
function brushPlanes(b) {
  if (b._tp) return b._tp;
  const tp = b.planes.map((p) => [p.n[0], p.n[1], p.n[2], p.d]);
  // its bounding box sides (a plain box brush is only its bounds), then the bevels
  tp.push([1, 0, 0, b.max[0]], [-1, 0, 0, -b.min[0]], [0, 1, 0, b.max[1]], [0, -1, 0, -b.min[1]], [0, 0, 1, b.max[2]], [0, 0, -1, -b.min[2]]);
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
function addBevels(tp) {
  const E = 0.01, n0 = tp.length;
  const verts = [];
  for (let i = 0; i < n0; i++) for (let j = i + 1; j < n0; j++) for (let k = j + 1; k < n0; k++) {
    const a = tp[i], b = tp[j], c = tp[k];
    const bc = cross(b, c), det = a[0] * bc[0] + a[1] * bc[1] + a[2] * bc[2];
    if (Math.abs(det) < 1e-9) continue;
    const ca = cross(c, a), ab = cross(a, b);
    const v = [0, 1, 2].map((q) => (a[3] * bc[q] + b[3] * ca[q] + c[3] * ab[q]) / det);
    if (tp.every((p) => p[0] * v[0] + p[1] * v[1] + p[2] * v[2] <= p[3] + E) &&
        !verts.some((w) => Math.abs(w[0] - v[0]) + Math.abs(w[1] - v[1]) + Math.abs(w[2] - v[2]) < E)) verts.push(v);
  }
  if (verts.length < 4) return;
  const has = (n, d) => tp.some((p) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2] > 1 - 1e-5 && Math.abs(p[3] - d) < E);
  const support = (n) => { let m = -Infinity; for (const v of verts) m = Math.max(m, n[0] * v[0] + n[1] * v[1] + n[2] * v[2]); return m; };
  for (let k = 0; k < 3; k++) for (const s of [1, -1]) {
    const n = [0, 0, 0]; n[k] = s;
    const d = support(n);
    if (!has(n, d)) tp.push([n[0], n[1], n[2], d]);
  }
  for (let i = 0; i < n0; i++) for (let j = i + 1; j < n0; j++) {
    const on = verts.filter((v) => Math.abs(tp[i][0] * v[0] + tp[i][1] * v[1] + tp[i][2] * v[2] - tp[i][3]) < E &&
                                   Math.abs(tp[j][0] * v[0] + tp[j][1] * v[1] + tp[j][2] * v[2] - tp[j][3]) < E);
    if (on.length < 2) continue; // the two sides only meet at a corner, not along an edge
    let e = cross(tp[i], tp[j]); const el = Math.hypot(e[0], e[1], e[2]);
    if (el < 1e-6) continue;
    e = [e[0] / el, e[1] / el, e[2] / el];
    for (let k = 0; k < 3; k++) {
      const ax = [0, 0, 0]; ax[k] = 1;
      let n = cross(e, ax); const nl = Math.hypot(n[0], n[1], n[2]);
      if (nl < 1e-3) continue; // edge runs along this axis: the axial bevels cover it
      n = [n[0] / nl, n[1] / nl, n[2] / nl];
      for (const s of [1, -1]) {
        const m = [n[0] * s, n[1] * s, n[2] * s], p = on[0];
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
export function clipBoxToBrush(b, s, e, h, tr) {
  let enter = -1, leave = 1, clip = null, clipI = -1, startOut = false, getOut = false;
  const tp = brushPlanes(b);
  for (let i = 0; i < tp.length; i++) {
    const p = tp[i];
    const dist = p[3] + Math.abs(p[0]) * h[0] + Math.abs(p[1]) * h[1] + Math.abs(p[2]) * h[2];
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
    tr.startSolid = true;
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
    inTrans: false, duckT: 1, duckFrac: 0, oldDuck: false, duckTimer: 0, airDucks: 0,
    stamina: 0, fallVel: 0, punch: 0, punchVel: 0, stepTime: 0, stepSide: 0, events: [], surf: null,
    fric: 1, wjVel: [0, 0], // TF2: m_surfaceFriction, and the push while leaping out of water
  };
}
const rulesOf = (P) => (P.cls && P.cls.rules) || RULES.tf;
/** The player's box (half sizes) as it stands now. */
export const hullOf = (P) => (P.ducking ? rulesOf(P).hull.duck : rulesOf(P).hull.stand);

/**
 * One movement tick.
 * P    player state (see newPlayer), pos {x,y,z} and vel {x,y,z} are THREE.Vector3-like
 * inp  { fwd: -1..1, side: -1..1 (right +), jump: bool, duck: bool, yaw, pitch (deg, + looks down) }
 * env  { trace(fromFeet, toFeet, half) -> {fraction, normal, startSolid, allSolid}, inWater(p) -> bool, baseVel: [x,y,z],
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
  const maxSpeed = P.cls.speed;
  const R = rulesOf(P), HULL = R.hull, STOP_SPEED = R.stopSpeed, ACCEL = R.accel, JUMP_SPEED = R.jump;
  const DUCK_TIME = R.duckTime, UNDUCK_TIME = R.unduckTime, AIR_DUCKS = R.airDucks, NON_JUMP_VELOCITY = R.nonJump;
  const DUCK_LIFT = HULL.stand[2] * 2 - HULL.duck[2] * 2; // TF2 20, CS:S 18: ducking in the air pulls the feet up
  const jumpPressed = inp.jump && (!P.oldJump || (env.autoHop && P.onGround)); // on the ground only: a scout's air jump stays a press
  const tired = R.stamina && !env.free ? R.stamina : null;
  P.oldJump = inp.jump;
  const TF = !!R.tf, tryPlayerMove = TF ? tfPlayerMove : basePlayerMove;
  let crop = 1; // ducked on the ground when the tick began: slower (HandleDuckingSpeedCrop, before the duck itself)

  // ---- stuck inside something: just placed at a spawn, a wide search (the viewer's own); otherwise the engine's
  // CheckStuck (a train pushed us into a wall): one small nudge from its table every 0.05 s, and no move while stuck
  P.clock = (P.clock || 0) + dt;
  if (P.placed) { P.placed = false; if (env.trace(o, o, hullOf(P)).startSolid) unstick(); }
  if (checkStuck()) { pos.x = o[0]; pos.y = o[1]; pos.z = o[2]; return 0; }
  // ---- timers, view punch, fall speed (Source PlayerMove)
  P.duckT = Math.min(1, P.duckT + dt);
  P.duckTimer = Math.max(0, P.duckTimer - dt);
  P.stepTime = Math.max(0, P.stepTime - dt);
  P.stamina = tired ? Math.max(0, P.stamina - tired.recover * dt) : 0;
  decayPunch();
  if (TF && v[2] > NON_JUMP_VELOCITY) P.onGround = false;
  if (!P.onGround) P.fallVel = -v[2];
  // ---- ducking (TF2: the eye glides 0.2 s on the ground and the hull changes when it ends; in the air at once)
  duck();
  // ---- water
  categorizeWater();

  if (TF) tfWalk();
  else if (P.waterJump > 0) {
    // jumping out of water: keep the launch, just fall
    P.waterJump -= dt;
    v[2] -= GRAVITY * dt;
    if (v[2] < 0 || P.waterJump <= 0) P.waterJump = 0;
    tryPlayerMove();
  } else if (P.water >= 2) {
    if (inp.jump) { P.onGround = false; v[2] = SWIM_UP; }
    checkWaterJump();
    waterMove();
    categorizePosition();
  } else {
    // gravity in two halves around the move, like the engine (exact for constant gravity)
    v[2] -= GRAVITY * 0.5 * dt;
    v[2] += bv[2] * dt;
    if (jumpPressed) checkJump();
    if (P.onGround) { v[2] = 0; friction(); }
    clampVelocity();
    if (P.onGround) walkMove(); else airMove();
    categorizePosition();
    clampVelocity();
    v[2] -= GRAVITY * 0.5 * dt;
    if (P.onGround) v[2] = 0;
  }
  if (!TF) checkFalling();
  if (P.onGround) { P.airDashed = false; P.airDucks = 0; }
  stepSound();

  P.eye = eyeNow();

  pos.x = o[0]; pos.y = o[1]; pos.z = o[2];
  vel.x = v[0]; vel.y = v[1]; vel.z = v[2];
  // smooth the view over stairs and step-downs while staying on the ground
  return wasGround && P.onGround ? o[2] - z0 : 0;

  // ------------------------------------------------------------ TF2 (the order and the numbers of CTFGameMovement)
  function eyeNow() { return P.cls.eye + (R.duckEye - P.cls.eye) * P.duckFrac; }
  // FullWalkMove
  function tfWalk() {
    if (P.water < 2) { v[2] += bv[2] * dt - GRAVITY * 0.5 * dt; clampVelocity(); }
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
      if (P.water === 2) tfWaterJump();
      if (v[2] < 0) P.waterJump = 0;
      if (inp.jump && !P.waterJump) { P.onGround = false; v[2] = SWIM_UP; }
      tfWaterMove();
      tfCategorize();
      return;
    }
    if (jumpPressed) tfJump();
    clampVelocity();
    if (P.onGround) { v[2] = 0; friction(); walkMove(); } else airMove();
    tfCategorize();
    if (P.water < 2 && !P.waterJump) { v[2] -= GRAVITY * 0.5 * dt; clampVelocity(); }
    if (P.onGround) v[2] = 0;
    checkFalling();
  }
  // CheckJumpButton and AirDash
  function tfJump() {
    if (P.ducking && (P.inTrans || P.onGround || !P.cls.doubleJump)) return; // not while crouched, but for a scout in the air
    // (a duck still in its 0.2 s transition is not crouched yet: a crouch jump, duck + jump together)
    if (!P.onGround) {
      // scout's air jump: a fresh jump in the direction held, a little weaker, with no gravity taken off it
      if (!P.cls.doubleJump || P.airDashed) return;
      P.airDashed = true; P.airDucks = 0;
      const { w } = wish(false);
      v = [w[0], w[1], R.airJump];
      return;
    }
    const spd = Math.hypot(v[0], v[1], v[2]), cap = R.bunnyCap * maxSpeed;
    if (spd > cap) for (let k = 0; k < 3; k++) v[k] *= cap / spd;
    P.onGround = false;
    // on top of the half tick of gravity already taken (while ducking it is set instead); then the other half:
    // 50 units standing, 52.2 for a crouch jump
    const up = JUMP_SPEED * (P.surf === 'slipperyslime' ? 0.7 : 1);
    v[2] = (P.inTrans ? 0 : v[2]) + up - GRAVITY * 0.5 * dt;
    stepEvent('jump', 1);
  }
  // CategorizePosition: what we stand on, stepping down up to 18 units with it while walking
  function tfCategorize() {
    P.fric = 1;
    categorizeWater();
    if (v[2] > NON_JUMP_VELOCITY) { P.onGround = false; return; }
    const walking = P.onGround && P.water < 3, down = walking ? 2 + STEP : 2;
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
    P.onGround = true;
    P.surf = surfaceOf(t);
    P.fric = Math.min(1, (TF_FLOORS[P.surf] ?? 0.8) * 1.25);
    P.waterJump = 0; P.airDashed = false; P.airDucks = 0;
    v[2] = 0;
  }
  // StepMove: over the step first; along the floor only if that ends on something steep or gets nowhere
  function tfStepMove() {
    const o0 = o.slice(), v0 = v.slice();
    let t = trace(o, [o[0], o[1], o[2] + STEP + DIST_EPS]);
    if (!t.startSolid && !t.allSolid) o = t.end;
    tryPlayerMove();
    t = trace(o, [o[0], o[1], o[2] - STEP - DIST_EPS]);
    if (!t.startSolid && !t.allSolid) o = t.end;
    if ((t.fraction < 1 && t.normal[2] < WALKABLE) || (o[0] === o0[0] && o[1] === o0[1] && o[2] === o0[2])) {
      o = o0; v = v0;
      tryPlayerMove();
    }
  }
  // ClipVelocity with sv_wallbug 0 (TF2 since 2025): never pulled into the surface, and pushed a hair off it
  function tfClip(a, n) {
    const back = Math.max(0, -(a[0] * n[0] + a[1] * n[1] + a[2] * n[2])) + DIST_EPS;
    return [a[0] + n[0] * back, a[1] + n[1] * back, a[2] + n[2] * back];
  }
  // TryPlayerMove with sv_wallbug 0
  function tfPlayerMove() {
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
      if (planes.length === 1 && air) { v = tfClip(orig, planes[0]); orig = v.slice(); continue; }
      let i;
      for (i = 0; i < planes.length; i++) {
        v = tfClip(orig, planes[i]);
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
  function tfWaterJump() {
    if (P.waterJump || v[2] < -180) return;
    const { dir } = wish(false);
    const cs = Math.hypot(v[0], v[1]);
    if (cs && v[0] * dir[0] + v[1] * dir[1] < 0 && !inp.jump) return;
    const ahead = (p) => [p[0] + dir[0] * TF_WATERJUMP_FORWARD, p[1] + dir[1] * TF_WATERJUMP_FORWARD, p[2]];
    const mid = [o[0], o[1], o[2] + hullOf(P)[2]];
    let t = trace(mid, ahead(mid));
    if (t.fraction === 1) return;
    const push = [-50 * t.normal[0], -50 * t.normal[1]];
    const high = [o[0], o[1], o[2] + eyeNow() + WATERJUMP_HEIGHT], over = ahead(high);
    P.wjVel = push;
    if (trace(high, over).fraction < 1) return;
    t = trace(over, [over[0], over[1], over[2] - 1024]);
    if (t.fraction < 1 && t.normal[2] >= WALKABLE) { v[2] = TF_WATERJUMP_UP; P.waterJump = 2; }
  }
  // WaterMove
  function tfWaterMove() {
    const { w } = wish(true);
    if (inp.jump) { if (P.water === 3) w[2] += maxSpeed; } else if (!inp.fwd && !inp.side) w[2] -= WATER_SINK;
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
    } else if (P.onGround) tfStepMove(); else tryPlayerMove();
    for (let k = 0; k < 3; k++) v[k] -= bv[k];
  }
  // ------------------------------------------------------------ pieces
  // CGameMovement::CheckStuck (server side, as the game decides): returns true while still stuck
  function checkStuck() {
    if (!env.trace(o, o, hullOf(P)).startSolid) { P.stuckLast = 0; return false; }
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
    let cap = maxSpeed;
    if (TF) { w = w.map((x) => x * crop); speed *= crop; cap *= crop; } else if (P.ducking && P.onGround) cap = maxSpeed * R.duckSpeed;
    const dir = speed > 0 ? [w[0] / speed, w[1] / speed, w[2] / speed] : [0, 0, 0];
    if (speed > cap) { w = w.map((x) => x * cap / speed); speed = cap; }
    return { w, dir, speed };
  }
  function accelerate(dir, wishSpeed, accel) {
    const cur = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2];
    const add = wishSpeed - cur;
    if (add <= 0) return;
    const a = Math.min(add, accel * dt * wishSpeed * P.fric);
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
  function clipVelocity(inv, n) {
    const back = inv[0] * n[0] + inv[1] * n[1] + inv[2] * n[2];
    const out = [inv[0] - n[0] * back, inv[1] - n[1] * back, inv[2] - n[2] * back];
    const adjust = out[0] * n[0] + out[1] * n[1] + out[2] * n[2];
    if (adjust < 0) for (let k = 0; k < 3; k++) out[k] -= n[k] * adjust;
    return out;
  }
  // slide along everything hit, up to 4 bumps
  function basePlayerMove() {
    const primal = v.slice();
    let orig = v.slice(), timeLeft = dt, allFraction = 0;
    const planes = [];
    for (let bump = 0; bump < 4; bump++) {
      if (!v[0] && !v[1] && !v[2]) break;
      const end = [o[0] + v[0] * timeLeft, o[1] + v[1] * timeLeft, o[2] + v[2] * timeLeft];
      const t = trace(o, end);
      allFraction += t.fraction;
      if (t.allSolid) { v = [0, 0, 0]; return 4; }
      if (t.fraction > 0) { o = t.end; orig = v.slice(); planes.length = 0; }
      if (t.fraction === 1) break;
      timeLeft -= timeLeft * t.fraction;
      if (planes.length >= 5) { v = [0, 0, 0]; break; }
      // the same plane again (rounding left us touching it): nudge off it rather than call it a crease, which
      // would stop us dead (the engine's own "ramp bug")
      if (planes.some((q) => q[0] * t.normal[0] + q[1] * t.normal[1] + q[2] * t.normal[2] > 0.99)) {
        for (let k = 0; k < 3; k++) v[k] += t.normal[k] * 0.01;
        continue;
      }
      planes.push(t.normal);
      if (planes.length === 1 && !P.onGround) {
        v = clipVelocity(orig, planes[0]); orig = v.slice();
      } else {
        let i;
        for (i = 0; i < planes.length; i++) {
          v = clipVelocity(orig, planes[i]);
          let j;
          for (j = 0; j < planes.length; j++) if (j !== i && v[0] * planes[j][0] + v[1] * planes[j][1] + v[2] * planes[j][2] < 0) break;
          if (j === planes.length) break;
        }
        if (i === planes.length) {
          if (planes.length !== 2) { v = [0, 0, 0]; break; }
          const a = planes[0], b = planes[1];
          let d = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
          const l = Math.hypot(...d) || 1; d = d.map((x) => x / l);
          const s = d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
          v = d.map((x) => x * s);
        }
        if (v[0] * primal[0] + v[1] * primal[1] + v[2] * primal[2] <= 0) { v = [0, 0, 0]; break; }
      }
    }
    if (allFraction === 0) v = [0, 0, 0];
  }
  // try the move flat, and again stepped up 18 units; keep whichever went further
  function stepMove() {
    const startO = o.slice(), startV = v.slice();
    tryPlayerMove();
    const downO = o, downV = v;
    o = startO.slice(); v = startV.slice();
    let t = trace(o, [o[0], o[1], o[2] + STEP + DIST_EPS]);
    if (!t.startSolid && !t.allSolid) o = t.end;
    tryPlayerMove();
    t = trace(o, [o[0], o[1], o[2] - STEP - DIST_EPS]);
    if (!t.startSolid && !t.allSolid) o = t.end;
    if (t.fraction < 1 && t.normal[2] < WALKABLE) { o = downO; v = downV; return; }
    const dd = (downO[0] - startO[0]) ** 2 + (downO[1] - startO[1]) ** 2;
    const ud = (o[0] - startO[0]) ** 2 + (o[1] - startO[1]) ** 2;
    if (dd > ud) { o = downO; v = downV; } else v[2] = downV[2];
  }
  function stayOnGround() {
    let t = trace(o, [o[0], o[1], o[2] + 2]);
    const start = t.end;
    t = trace(start, [o[0], o[1], o[2] - STEP]);
    if (t.fraction > 0 && t.fraction < 1 && !t.startSolid && t.normal[2] >= WALKABLE && Math.abs(o[2] - t.end[2]) > 0.5 * DIST_EPS) o = t.end;
  }
  function walkMove() {
    const { dir, speed } = wish(false);
    if (P.stamina > 0) { const k = Math.pow(1 - P.stamina / tired.max, dt * 70); v[0] *= k; v[1] *= k; } // CS:S, per 1/70 s
    v[2] = 0;
    // TF2: a wish speed too low to beat friction gets just enough acceleration to creep forward
    let accel = ACCEL;
    if (speed > 0 && speed < 100 * FRICTION * P.fric / ACCEL) {
      const control = Math.max(STOP_SPEED, Math.hypot(v[0], v[1]));
      accel = control * FRICTION * P.fric / speed + 1;
    }
    accelerate(dir, speed, accel);
    v[2] = 0;
    capSpeed();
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
    if (TF && Math.hypot(v[0], v[1]) < 1) { v = [0, 0, 0]; return; }
    if (Math.hypot(v[0], v[1]) < 1) { v[0] -= bv[0]; v[1] -= bv[1]; if (Math.hypot(v[0], v[1]) < 1) v = [0, 0, 0]; return; }
    const dest = [o[0] + v[0] * dt, o[1] + v[1] * dt, o[2]];
    const t = trace(o, dest);
    if (t.fraction === 1) o = t.end; else if (TF) tfStepMove(); else stepMove();
    v[0] -= bv[0]; v[1] -= bv[1];
    if (!TF) stayOnGround(); // TF2 does it in CategorizePosition
  }
  function airMove() {
    const { dir, speed } = wish(false);
    airAccelerate(dir, speed, env.airAccel || AIR_ACCEL);
    v[0] += bv[0]; v[1] += bv[1];
    tryPlayerMove();
    v[0] -= bv[0]; v[1] -= bv[1];
  }
  function categorizePosition() {
    if (TF) { tfCategorize(); return; }
    if (P.water >= 2 || v[2] > NON_JUMP_VELOCITY) { P.onGround = false; return; }
    const t = trace(o, [o[0], o[1], o[2] - 2]);
    P.onGround = t.fraction < 1 && !t.allSolid && t.normal[2] >= WALKABLE;
    if (P.onGround) P.surf = surfaceOf(t);
    if (P.onGround && t.fraction > 0) o = t.end;
  }
  function checkJump() {
    if (TF) { tfJump(); return; }
    if (P.water >= 2) return;
    if (!P.onGround || (P.ducking && P.inTrans)) return; // CS:S jumps crouched too, only not while standing up
    const spd = Math.hypot(v[0], v[1], v[2]), capSpd = R.bunnyCap * maxSpeed;
    if (!env.free && spd > capSpd) for (let k = 0; k < 3; k++) v[k] *= capSpd / spd;
    P.onGround = false;
    v[2] = JUMP_SPEED;
    // the engine adds the jump on top of the half tick of gravity already taken (crouched, it sets it), and takes
    // the other half at once: 54.7 units standing, not the 57 its formula is named after
    if (!P.ducking) v[2] -= GRAVITY * 0.5 * dt;
    if (tired) { v[2] *= 1 - P.stamina / tired.max; P.stamina = tired.jump; }
    v[2] -= GRAVITY * 0.5 * dt;
    stepEvent('jump', 1);
  }
  // TF2 CTFGameMovement::Duck: DuckOverrides, then OnDuck / OnUnDuck
  function duck() {
    const ground = P.onGround;
    let want = inp.duck;
    if ((P.water >= 1 && !ground) || P.water >= 3) want = false;   // no ducking in water
    if (P.duckTimer > 0 && ground) want = false;                    // a short wait after standing up
    if (P.ducking && P.inTrans) want = false;                        // no re-duck while standing up
    if (!ground && P.airDucks >= AIR_DUCKS) want = false;            // two air ducks per jump
    const pressed = want && !P.oldDuck, released = !want && P.oldDuck;
    P.oldDuck = want;
    if (P.ducking && ground) crop = R.duckSpeed;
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
      else if (P.inTrans) P.duckT = UNDUCK_TIME - (P.duckT / DUCK_TIME) * UNDUCK_TIME; // let go half way: go back up from there
    }
    if (canUnduck()) {
      if (P.duckT > UNDUCK_TIME || !ground) finishUnduck();
      else { P.duckFrac = spline(1 - P.duckT / UNDUCK_TIME); P.inTrans = true; }
    } else {
      // under something: stay ducked and stand up once there is room
      P.ducking = true; P.inTrans = false; P.duckT = 0; P.duckFrac = 1;
    }
  }
  function finishDuck() {
    P.inTrans = false; P.duckFrac = 1;
    if (P.ducking) return;
    P.ducking = true;
    if (TF) {
      if (!P.onGround) o = [o[0], o[1], o[2] + DUCK_LIFT];
      // FixPlayerCrouchStuck: in something now? up to 36 units higher, one at a time
      for (let i = 0; i <= 36; i++) { const q = [o[0], o[1], o[2] + i]; if (!env.trace(q, q, HULL.duck).startSolid) { o = q; break; } }
      tfCategorize();
      return;
    }
    if (!P.onGround) o = trace(o, [o[0], o[1], o[2] + DUCK_LIFT]).end; // in the air the legs come up, the head stays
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
    if (TF) tfCategorize();
  }
  // Source CheckFalling + PlayerRoughLandingEffects (TF2: scouts only for falls that would hurt)
  function checkFalling() {
    if (!P.onGround || P.fallVel <= 0) return;
    if (P.fallVel >= FALL_PUNCH) {
      let vol = 0.5;
      if (P.water === 0) { if (P.fallVel > MAX_SAFE_FALL) vol = 1; else if (P.fallVel > MAX_SAFE_FALL / 2) vol = 0.85; }
      roughLanding(vol);
    }
    P.fallVel = 0;
  }
  function roughLanding(vol) {
    if (P.cls.doubleJump && vol < 1) return;
    P.punch = P.fallVel * 0.013;
    P.stepTime = 0.4;
    stepEvent('land', vol);
  }
  // the view punch springs back (Source DecayPunchAngle, roll only)
  function decayPunch() {
    if (P.punch * P.punch + P.punchVel * P.punchVel <= 0.001) { P.punch = P.punchVel = 0; return; }
    P.punch += P.punchVel * dt;
    P.punchVel *= Math.max(0, 1 - PUNCH_DAMPING * dt);
    P.punchVel -= P.punch * Math.min(2, Math.max(0, PUNCH_SPRING * dt));
    P.punch = Math.max(-89, Math.min(89, P.punch));
  }
  // footsteps (TF2 CTFPlayer::GetStepSoundVelocities / SetStepSoundTime). Ankle-deep water splashes, knee-deep
  // water wades (Source UpdateStepSound); otherwise the floor's own material
  function stepSound() {
    if (P.stepTime > 0 || !P.onGround || P.water > 1) return;
    const speed = Math.hypot(v[0], v[1], v[2]), ground2 = Math.hypot(v[0], v[1]);
    const walkV = maxSpeed * (P.ducking ? 0.25 : 0.3), runV = maxSpeed * (P.ducking ? 0.3 : 0.8);
    if (speed < walkV || ground2 <= 0.0001) return;
    const walking = speed < runV;
    const wet = wetness();
    if (wet === 'wade') { P.stepTime = 0.6; stepEvent('step', 0.65, 'wade'); return; }
    if (wet === 'water') { P.stepTime = walking ? 0.4 : 0.3; stepEvent('step', walking ? 0.2 : 0.5, 'water'); return; }
    P.stepTime = (400 - 200 * Math.min(1, Math.max(0, (maxSpeed - 200) / 250))) / 1000 + (walking ? 0.1 : 0) + (P.ducking ? 0.1 : 0);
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
  function checkWaterJump() {
    if (P.water !== 2 || inp.fwd <= 0) return;
    const flat = fwd;
    const mid = [o[0], o[1], o[2] + hullOf(P)[2]];
    let t = env.trace(mid, [mid[0] + flat[0] * 24, mid[1] + flat[1] * 24, mid[2]], HULL.duck.map((x, k) => (k < 2 ? x : 1)));
    if (t.fraction === 1 || Math.abs(t.normal[2]) > 0.1) return;
    const high = [o[0], o[1], o[2] + P.eye + 8];
    t = env.trace(high, [high[0] + flat[0] * 24, high[1] + flat[1] * 24, high[2]], HULL.duck.map((x, k) => (k < 2 ? x : 1)));
    if (t.fraction < 1) return;
    v[0] = flat[0] * 50; v[1] = flat[1] * 50; v[2] = WATERJUMP_UP;
    P.waterJump = 2;
  }
  function waterMove() {
    const { w } = wish(true);
    if (!inp.fwd && !inp.side && !inp.jump) w[2] -= WATER_SINK;
    else if (inp.jump) w[2] += maxSpeed;
    let ws = Math.hypot(w[0], w[1], w[2]);
    const dir = ws > 0 ? w.map((x) => x / ws) : [0, 0, 0];
    if (ws > maxSpeed) ws = maxSpeed;
    ws *= WATER_SPEED_SCALE;
    // water friction
    const speed = Math.hypot(v[0], v[1], v[2]);
    let ns = 0;
    if (speed) { ns = Math.max(0, speed - dt * speed * FRICTION); for (let k = 0; k < 3; k++) v[k] *= ns / speed; }
    if (ws >= 0.1) {
      const add = ws - ns;
      if (add > 0) { const a = Math.min(add, ACCEL * ws * dt); for (let k = 0; k < 3; k++) v[k] += a * dir[k]; }
    }
    v[0] += bv[0]; v[1] += bv[1]; v[2] += bv[2];
    const dest = [o[0] + v[0] * dt, o[1] + v[1] * dt, o[2] + v[2] * dt];
    const t = trace(o, dest);
    if (t.fraction === 1) o = t.end; else tryPlayerMove();
    v[0] -= bv[0]; v[1] -= bv[1]; v[2] -= bv[2];
  }
}
