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
  const P = mesh.positions, N = mesh.normals, W = mesh.weights, B = mesh.bones, n = P.length / 3;
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
    let px = 0, py = 0, pz = 0, qx = 0, qy = 0, qz = 0, tw = 0;
    for (let k = 0; k < 3; k++) {
      const w = W[i * 3 + k];
      if (!w) continue;
      const m = B[i * 3 + k] * 12;
      px += w * (pose[m] * x + pose[m + 1] * y + pose[m + 2] * z + pose[m + 3]);
      py += w * (pose[m + 4] * x + pose[m + 5] * y + pose[m + 6] * z + pose[m + 7]);
      pz += w * (pose[m + 8] * x + pose[m + 9] * y + pose[m + 10] * z + pose[m + 11]);
      qx += w * (pose[m] * nx + pose[m + 1] * ny + pose[m + 2] * nz);
      qy += w * (pose[m + 4] * nx + pose[m + 5] * ny + pose[m + 6] * nz);
      qz += w * (pose[m + 8] * nx + pose[m + 9] * ny + pose[m + 10] * nz);
      tw += w;
    }
    if (!tw) { px = x; py = y; pz = z; qx = nx; qy = ny; qz = nz; tw = 1; }
    outPos[i * 3] = px / tw; outPos[i * 3 + 1] = py / tw; outPos[i * 3 + 2] = pz / tw;
    const l = Math.hypot(qx, qy, qz) || 1;
    outNrm[i * 3] = qx / l; outNrm[i * 3 + 1] = qy / l; outNrm[i * 3 + 2] = qz / l;
  }
}

function quatMatrix(x, y, z, w, tx, ty, tz) {
  return [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), tx,
    2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), ty,
    2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y), tz];
}
// out[o] = a[ao] * b[bo] for 3x4 matrices (an implied 0 0 0 1 bottom row)
function mul34(a, ao, b, bo, out, o) {
  const r = new Array(12);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 4; j++) {
      r[i * 4 + j] = a[ao + i * 4] * b[bo + j] + a[ao + i * 4 + 1] * b[bo + 4 + j] + a[ao + i * 4 + 2] * b[bo + 8 + j] + (j === 3 ? a[ao + i * 4 + 3] : 0);
    }
  }
  for (let k = 0; k < 12; k++) out[o + k] = r[k];
}
