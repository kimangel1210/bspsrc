// Posing and skinning of animated studio models (data from mdl.js parseSkeleton). Pure JavaScript.
// A pose is one 3x4 matrix per bone (row-major, 12 floats) taking a bind-pose vertex to where the bone puts it.

/** sequence index by name (case-insensitive), -1 if the model has none */
export function findSeq(anim, name) {
  const n = String(name || '').toLowerCase();
  return anim.seqs.findIndex((s) => s.name === n);
}

/** how long a sequence lasts once, in seconds (0 for single-frame ones) */
export function seqDuration(anim, si) {
  const s = anim.seqs[si];
  return s && s.frames > 1 ? (s.frames - 1) / s.fps : 0;
}

/** every bone's own position + quaternion (7 floats) for sequence si at time t; looping sequences wrap, others hold their last frame */
export function localPose(anim, si, t) {
  const nb = anim.bones.length, s = anim.seqs[si];
  const local = new Float32Array(nb * 7);
  if (s && s.data) {
    let f = 0;
    if (s.frames > 1) {
      const span = s.frames - 1, x = t * s.fps;
      f = s.loop ? ((x % span) + span) % span : Math.min(span, Math.max(0, x));
    }
    const f0 = Math.floor(f), f1 = Math.min(s.frames - 1, f0 + 1), w = f - f0;
    for (let b = 0; b < nb; b++) {
      const a = (f0 * nb + b) * 7, c = (f1 * nb + b) * 7, o = b * 7;
      for (let k = 0; k < 3; k++) local[o + k] = s.data[a + k] * (1 - w) + s.data[c + k] * w;
      // nlerp along the shorter arc
      const dot = s.data[a + 3] * s.data[c + 3] + s.data[a + 4] * s.data[c + 4] + s.data[a + 5] * s.data[c + 5] + s.data[a + 6] * s.data[c + 6];
      const sg = dot < 0 ? -1 : 1;
      let l = 0;
      for (let k = 3; k < 7; k++) { local[o + k] = s.data[a + k] * (1 - w) + sg * s.data[c + k] * w; l += local[o + k] ** 2; }
      l = Math.sqrt(l) || 1;
      for (let k = 3; k < 7; k++) local[o + k] /= l;
    }
  } else {
    for (let b = 0; b < nb; b++) { const bo = anim.bones[b], o = b * 7; local.set(bo.pos, o); local.set(bo.quat, o + 3); }
  }
  return local;
}
/** a towards b by w (0..1): the engine's crossfade between two sequences */
export function blendPose(a, b, w) {
  const out = new Float32Array(a.length);
  for (let o = 0; o < a.length; o += 7) {
    for (let k = 0; k < 3; k++) out[o + k] = a[o + k] * (1 - w) + b[o + k] * w;
    let dot = 0, l = 0;
    for (let k = 3; k < 7; k++) dot += a[o + k] * b[o + k];
    for (let k = 3; k < 7; k++) { out[o + k] = a[o + k] * (1 - w) + (dot < 0 ? -1 : 1) * b[o + k] * w; l += out[o + k] ** 2; }
    l = Math.sqrt(l) || 1;
    for (let k = 3; k < 7; k++) out[o + k] /= l;
  }
  return out;
}
/** local pose to one model-space 3x4 matrix per bone. given(bone) -> [matrices, offset]: where another skeleton already has it */
export function worldPose(bones, local, given = null) {
  const nb = bones.length, world = new Float32Array(nb * 12);
  for (let b = 0; b < nb; b++) {
    const g = given && given(bones[b]);
    if (g) { for (let k = 0; k < 12; k++) world[b * 12 + k] = g[0][g[1] + k]; continue; }
    const o = b * 7, m = quatMatrix(local[o + 3], local[o + 4], local[o + 5], local[o + 6], local[o], local[o + 1], local[o + 2]);
    const p = bones[b].parent;
    if (p >= 0 && p < b) mul34(world, p * 12, m, 0, world, b * 12); else world.set(m, b * 12);
  }
  return world;
}
/** model-space bones to skinning matrices */
export function skinPose(bones, world, out) {
  out = out || new Float32Array(bones.length * 12);
  for (let b = 0; b < bones.length; b++) mul34(world, b * 12, bones[b].poseToBone, 0, out, b * 12);
  return out;
}

/** Skinning matrices for sequence si at time t (seconds since it started). */
export const poseAt = (anim, si, t, out) => skinPose(anim.bones, worldPose(anim.bones, localPose(anim, si, t)), out);

/** skin one mesh: bind-pose positions/normals + weights → posed positions/normals */
export function skinMesh(mesh, pose, outPos, outNrm) {
  const P = mesh.positions, N = mesh.normals, W = mesh.weights, B = mesh.bones, n = P.length;
  for (let i = 0; i < n; i += 3) {
    const u = W[i], v = W[i + 1], w = W[i + 2], tw = u + v + w, x = P[i], y = P[i + 1], z = P[i + 2], nx = N[i], ny = N[i + 1], nz = N[i + 2];
    if (!tw) { const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); outPos[i] = x; outPos[i + 1] = y; outPos[i + 2] = z; outNrm[i] = nx * l; outNrm[i + 1] = ny * l; outNrm[i + 2] = nz * l; continue; }
    // the three bones' matrices as one, by their weights
    const a = B[i] * 12, k = u / tw;
    let m0 = k * pose[a], m1 = k * pose[a + 1], m2 = k * pose[a + 2], m3 = k * pose[a + 3], m4 = k * pose[a + 4], m5 = k * pose[a + 5], m6 = k * pose[a + 6], m7 = k * pose[a + 7], m8 = k * pose[a + 8], m9 = k * pose[a + 9], mA = k * pose[a + 10], mB = k * pose[a + 11];
    if (v) { const b = B[i + 1] * 12, q = v / tw; m0 += q * pose[b]; m1 += q * pose[b + 1]; m2 += q * pose[b + 2]; m3 += q * pose[b + 3]; m4 += q * pose[b + 4]; m5 += q * pose[b + 5]; m6 += q * pose[b + 6]; m7 += q * pose[b + 7]; m8 += q * pose[b + 8]; m9 += q * pose[b + 9]; mA += q * pose[b + 10]; mB += q * pose[b + 11]; }
    if (w) { const b = B[i + 2] * 12, q = w / tw; m0 += q * pose[b]; m1 += q * pose[b + 1]; m2 += q * pose[b + 2]; m3 += q * pose[b + 3]; m4 += q * pose[b + 4]; m5 += q * pose[b + 5]; m6 += q * pose[b + 6]; m7 += q * pose[b + 7]; m8 += q * pose[b + 8]; m9 += q * pose[b + 9]; mA += q * pose[b + 10]; mB += q * pose[b + 11]; }
    outPos[i] = m0 * x + m1 * y + m2 * z + m3; outPos[i + 1] = m4 * x + m5 * y + m6 * z + m7; outPos[i + 2] = m8 * x + m9 * y + mA * z + mB;
    const qx = m0 * nx + m1 * ny + m2 * nz, qy = m4 * nx + m5 * ny + m6 * nz, qz = m8 * nx + m9 * ny + mA * nz, l = 1 / (Math.sqrt(qx * qx + qy * qy + qz * qz) || 1);
    outNrm[i] = qx * l; outNrm[i + 1] = qy * l; outNrm[i + 2] = qz * l;
  }
}

/** the ball round what hangs on each bone, in its place of rest: [[bone, x, y, z, radius], ...] */
export function boneBalls({ positions: P, weights: W, bones: B }) {
  const box = new Map(), each = (f) => { for (let i = 0; i < P.length; i += 3) { const none = !(W[i] + W[i + 1] + W[i + 2]); for (let k = 0; k < 3; k++) if (none ? !k : W[i + k]) f(none ? -1 : B[i + k], i); } }; // -1: on no bone, stays where it is
  each((b, i) => { let q = box.get(b); if (!q) box.set(b, q = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity, 0]); for (let k = 0; k < 3; k++) { q[k] = Math.min(q[k], P[i + k]); q[k + 3] = Math.max(q[k + 3], P[i + k]); } });
  const mid = (q, k) => (q[k] + q[k + 3]) / 2; each((b, i) => { const q = box.get(b); q[6] = Math.max(q[6], Math.hypot(P[i] - mid(q, 0), P[i + 1] - mid(q, 1), P[i + 2] - mid(q, 2))); });
  return [...box].map(([b, q]) => [b, mid(q, 0), mid(q, 1), mid(q, 2), q[6]]);
}
/** a box round all of it in a pose -> [x0, y0, z0, x1, y1, z1] */
export function ballsBox(balls, M) {
  const o = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const [b, x, y, z, r] of balls) for (let k = 0, a = b * 12; k < 3; k++, a += 4) {
    const c = b < 0 ? [x, y, z][k] : M[a] * x + M[a + 1] * y + M[a + 2] * z + M[a + 3], h = b < 0 ? r : r * Math.hypot(M[a], M[a + 1], M[a + 2]); if (c - h < o[k]) o[k] = c - h; if (c + h > o[k + 3]) o[k + 3] = c + h;
  }
  return o;
}
function quatMatrix(x, y, z, w, tx, ty, tz) {
  return [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), tx,
    2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), ty,
    2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y), tz];
}
// out[o] = a[ao] * b[bo] for 3x4 matrices (an implied 0 0 0 1 bottom row)
function mul34(a, ao, b, bo, out, o) {
  // a row of the result needs only that row of a, so out may be another place in a
  const b0 = b[bo], b1 = b[bo + 1], b2 = b[bo + 2], b3 = b[bo + 3], b4 = b[bo + 4], b5 = b[bo + 5], b6 = b[bo + 6], b7 = b[bo + 7], b8 = b[bo + 8], b9 = b[bo + 9], bA = b[bo + 10], bB = b[bo + 11];
  for (let i = 0; i < 12; i += 4) {
    const x = a[ao + i], y = a[ao + i + 1], z = a[ao + i + 2], t = a[ao + i + 3];
    out[o + i] = x * b0 + y * b4 + z * b8; out[o + i + 1] = x * b1 + y * b5 + z * b9; out[o + i + 2] = x * b2 + y * b6 + z * bA; out[o + i + 3] = x * b3 + y * b7 + z * bB + t;
  }
}
