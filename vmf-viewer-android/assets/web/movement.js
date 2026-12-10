// TF2 player movement, rebuilt from the rules of Source's CGameMovement / CTFGameMovement
// (written from the published formulas, no SDK code copied). Runs at a fixed 66.67 Hz tick.
// The player origin is at the feet, in the middle of the box; the box is 48 x 48 x 82 (ducked 62).

export const TICK = 1 / 66.6666667;
export const HULL = { stand: [24, 24, 41], duck: [24, 24, 31] };
export const DUCK_EYE = 45;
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

const GRAVITY = 800, FRICTION = 4, STOP_SPEED = 100, ACCEL = 10, AIR_ACCEL = 10, MAX_VELOCITY = 3500;
const STEP = 18, JUMP_SPEED = 289, AIR_SPEED_CAP = 30, WALKABLE = 0.7, NON_JUMP_VELOCITY = 250; // TF2 uses 250 (HL2 140)
const BACK_SPEED = 0.9, BACK_SPEED_MIN = 100;           // tf_clamp_back_speed(_min): backpedalling is slower
const DUCK_LIFT = HULL.stand[2] * 2 - HULL.duck[2] * 2; // 20: ducking in the air pulls the feet up
const BUNNY_CAP = 1.2;                                   // jumping never leaves you above 1.2 x max speed
const INPUT_SPEED = 450;                                 // cl_forwardspeed / cl_sidespeed
const DIST_EPS = 0.03125;
const WATER_SPEED_SCALE = 0.8, WATER_SINK = 60, SWIM_UP = 100, WATERJUMP_UP = 256;

// ---------------------------------------------------------------- swept box against convex brushes
// trace = { fraction, normal, startSolid, allSolid }
function brushPlanes(b) {
  if (b._tp) return b._tp;
  // the brush's own sides plus its bounding box sides (axial bevels: a box never slips past a corner)
  const tp = b.planes.map((p) => [p.n[0], p.n[1], p.n[2], p.d]);
  tp.push([1, 0, 0, b.max[0]], [-1, 0, 0, -b.min[0]], [0, 1, 0, b.max[1]], [0, -1, 0, -b.min[1]], [0, 0, 1, b.max[2]], [0, 0, -1, -b.min[2]]);
  b._tp = tp;
  return tp;
}
export function clipBoxToBrush(b, s, e, h, tr) {
  let enter = -1, leave = 1, clip = null, startOut = false, getOut = false;
  for (const p of brushPlanes(b)) {
    const dist = p[3] + Math.abs(p[0]) * h[0] + Math.abs(p[1]) * h[1] + Math.abs(p[2]) * h[2];
    const d1 = p[0] * s[0] + p[1] * s[1] + p[2] * s[2] - dist;
    const d2 = p[0] * e[0] + p[1] * e[1] + p[2] * e[2] - dist;
    if (d2 > 0) getOut = true;
    if (d1 > 0) startOut = true;
    if (d1 > 0 && (d2 >= DIST_EPS || d2 >= d1)) return false; // completely in front of this side
    if (d1 <= 0 && d2 <= 0) continue;
    if (d1 > d2) { const f = (d1 - DIST_EPS) / (d1 - d2); if (f > enter) { enter = f; clip = p; } }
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
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- the player
export function newPlayer() {
  return { onGround: false, ducking: false, oldJump: false, airDashed: false, water: 0, waterJump: 0, eye: 68, cls: CLASSES[1] };
}
const hullOf = (P) => (P.ducking ? HULL.duck : HULL.stand);

/**
 * One movement tick.
 * P    player state (see newPlayer), pos {x,y,z} and vel {x,y,z} are THREE.Vector3-like
 * inp  { fwd: -1..1, side: -1..1 (right +), jump: bool, duck: bool, yaw, pitch (deg, + looks down) }
 * env  { trace(fromFeet, toFeet, half) -> {fraction, normal, startSolid, allSolid}, inWater(p) -> bool, baseVel: [x,y,z] }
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
  const jumpPressed = inp.jump && !P.oldJump;
  P.oldJump = inp.jump;

  // ---- stuck inside something (spawned or pushed into a wall): nudge out, like the engine's CheckStuck
  if (env.trace(o, o, hullOf(P)).startSolid) unstick();
  // ---- ducking (the hull changes at once; the eye glides)
  duck();
  // ---- water
  categorizeWater();

  if (P.waterJump > 0) {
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
  if (P.onGround) P.airDashed = false;

  // eye height glides to the ducked/standing height (~0.2 s)
  const eyeTarget = P.ducking ? DUCK_EYE : P.cls.eye;
  P.eye += (eyeTarget - P.eye) * Math.min(1, dt / 0.06);

  pos.x = o[0]; pos.y = o[1]; pos.z = o[2];
  vel.x = v[0]; vel.y = v[1]; vel.z = v[2];
  // smooth the view over stairs and step-downs while staying on the ground
  return wasGround && P.onGround ? o[2] - z0 : 0;

  // ------------------------------------------------------------ pieces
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
    if (P.ducking && P.onGround) cap = maxSpeed / 3;
    const dir = speed > 0 ? [w[0] / speed, w[1] / speed, w[2] / speed] : [0, 0, 0];
    if (speed > cap) { w = w.map((x) => x * cap / speed); speed = cap; }
    return { w, dir, speed };
  }
  function accelerate(dir, wishSpeed, accel) {
    const cur = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2];
    const add = wishSpeed - cur;
    if (add <= 0) return;
    const a = Math.min(add, accel * dt * wishSpeed);
    for (let k = 0; k < 3; k++) v[k] += a * dir[k];
  }
  function airAccelerate(dir, wishSpeed, accel) {
    const capped = Math.min(wishSpeed, AIR_SPEED_CAP);
    const cur = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2];
    const add = capped - cur;
    if (add <= 0) return;
    const a = Math.min(add, accel * wishSpeed * dt);
    for (let k = 0; k < 3; k++) v[k] += a * dir[k];
  }
  function friction() {
    const speed = Math.hypot(v[0], v[1], v[2]);
    if (speed < 0.1) return;
    const control = speed < STOP_SPEED ? STOP_SPEED : speed;
    const ns = Math.max(0, speed - control * FRICTION * dt);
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
  function tryPlayerMove() {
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
    v[2] = 0;
    // TF2: a wish speed too low to beat friction gets just enough acceleration to creep forward
    let accel = ACCEL;
    if (speed > 0 && speed < 100 * FRICTION / ACCEL) {
      const control = Math.max(STOP_SPEED, Math.hypot(v[0], v[1]));
      accel = control * FRICTION / speed + 1;
    }
    accelerate(dir, speed, accel);
    v[2] = 0;
    capSpeed();
    // TF2: moving backwards is limited to 90% of max speed (not below 100, so slow classes keep theirs)
    if (Math.hypot(v[0], v[1]) > BACK_SPEED_MIN) {
      const back = v[0] * fwd[0] + v[1] * fwd[1];
      if (back < 0) {
        const side = v[0] * right[0] + v[1] * right[1];
        const b = Math.max(back, -maxSpeed * BACK_SPEED);
        v[0] = fwd[0] * b + right[0] * side; v[1] = fwd[1] * b + right[1] * side;
        capSpeed();
      }
    }
    v[0] += bv[0]; v[1] += bv[1];
    if (Math.hypot(v[0], v[1]) < 1) { v[0] -= bv[0]; v[1] -= bv[1]; if (Math.hypot(v[0], v[1]) < 1) v = [0, 0, 0]; return; }
    const dest = [o[0] + v[0] * dt, o[1] + v[1] * dt, o[2]];
    const t = trace(o, dest);
    if (t.fraction === 1) o = t.end; else stepMove();
    v[0] -= bv[0]; v[1] -= bv[1];
    stayOnGround();
  }
  function airMove() {
    const { dir, speed } = wish(false);
    airAccelerate(dir, speed, AIR_ACCEL);
    v[0] += bv[0]; v[1] += bv[1];
    tryPlayerMove();
    v[0] -= bv[0]; v[1] -= bv[1];
  }
  function categorizePosition() {
    if (P.water >= 2 || v[2] > NON_JUMP_VELOCITY) { P.onGround = false; return; }
    const t = trace(o, [o[0], o[1], o[2] - 2]);
    P.onGround = t.fraction < 1 && !t.allSolid && t.normal[2] >= WALKABLE;
    if (P.onGround && t.fraction > 0) o = t.end;
  }
  function checkJump() {
    if (P.water >= 2) return;
    if (!P.onGround) {
      // scout's air jump: a fresh jump in the direction held
      if (P.cls.doubleJump && !P.airDashed) {
        P.airDashed = true;
        const { w } = wish(false);
        v[0] = w[0]; v[1] = w[1]; v[2] = JUMP_SPEED;
      }
      return;
    }
    if (P.ducking) return; // TF2: no jumping while crouched on the ground
    const spd = Math.hypot(v[0], v[1], v[2]), capSpd = BUNNY_CAP * maxSpeed;
    if (spd > capSpd) for (let k = 0; k < 3; k++) v[k] *= capSpd / spd;
    P.onGround = false;
    v[2] = JUMP_SPEED;
  }
  function duck() {
    if (inp.duck && !P.ducking) {
      if (P.onGround) P.ducking = true;
      else {
        // in the air the legs come up: the head stays where it was
        P.ducking = true;
        const up = [o[0], o[1], o[2] + DUCK_LIFT];
        const t = trace(o, up);
        o = t.end;
      }
    } else if (!inp.duck && P.ducking) {
      const stand = (at) => { const t = env.trace(at, at, HULL.stand); return !t.startSolid; };
      if (P.onGround || P.water >= 2) { if (stand(o)) P.ducking = false; }
      else {
        const down = [o[0], o[1], o[2] - DUCK_LIFT];
        const t = env.trace(o, down, HULL.duck);
        const land = [o[0], o[1], o[2] - DUCK_LIFT * t.fraction];
        if (stand(land)) { o = land; P.ducking = false; } else if (stand(o)) P.ducking = false;
      }
    }
  }
  function categorizeWater() {
    P.water = 0;
    if (!env.inWater) return;
    const h = hullOf(P)[2] * 2;
    if (!env.inWater([o[0], o[1], o[2] + 1])) return;
    P.water = 1;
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
