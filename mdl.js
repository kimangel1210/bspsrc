// Source studio model loader (MDL v44-v49 + VVD + VTX, LOD 0).
// Returns triangle meshes in model (bind pose) space with the material names they use; models with more than
// one bone also get each vertex's bone weights and their skeleton and sequences (see anim.js for posing).
// A model with a single bone that never moves is posed here once: its vertices are moved by that bone (first sequence,
// first frame). One whose bone does move (Halloween's health kits turn on theirs) is animated like the others.
import { poseAt } from './anim.js';

const cstr = (u8, o) => { let e = o; while (e < u8.length && u8[e]) e++; return new TextDecoder('latin1').decode(u8.subarray(o, e)); };

/**
 * @param mdl, vvd, vtx  Uint8Array file contents
 * @returns {{ meshes: {positions: Float32Array, normals: Float32Array, uvs: Float32Array, index: Uint32Array, texture: number}[],
 *             textures: string[], cdtextures: string[], skins: number[][], surfaceprop: string, hullMin: number[], hullMax: number[] }}
 */
export function parseModel(mdl, vvd, vtx, bodygroup = 0, only = null, ani = null) {
  const m = new DataView(mdl.buffer, mdl.byteOffset, mdl.byteLength);
  if (m.getUint32(0, true) !== 0x54534449) throw new Error('not an MDL'); // IDST
  const version = m.getInt32(4, true);
  const i32 = (o) => m.getInt32(o, true);
  const vec3 = (o) => [m.getFloat32(o, true), m.getFloat32(o + 4, true), m.getFloat32(o + 8, true)];
  const hullMin = vec3(104), hullMax = vec3(116), illum = vec3(92); // illumposition: where the game samples the model's light
  const viewMin = vec3(128), viewMax = vec3(140);
  const numTex = i32(204), texIdx = i32(208), numCd = i32(212), cdIdx = i32(216);
  const numSkinRef = i32(220), numSkinFam = i32(224), skinIdx = i32(228);
  const numBodyParts = i32(232), bodyPartIdx = i32(236);
  const surfIdx = i32(308), surfaceprop = surfIdx > 0 && surfIdx < mdl.length ? cstr(mdl, surfIdx).toLowerCase() : '';
  const textures = [];
  for (let i = 0; i < numTex; i++) { const o = texIdx + i * 64; textures.push(cstr(mdl, o + i32(o)).toLowerCase().replace(/\\/g, '/')); }
  const cdtextures = [];
  for (let i = 0; i < numCd; i++) cdtextures.push(cstr(mdl, i32(cdIdx + i * 4)).toLowerCase().replace(/\\/g, '/'));
  const skins = [];
  for (let f = 0; f < numSkinFam; f++) {
    const row = [];
    for (let r = 0; r < numSkinRef; r++) row.push(m.getInt16(skinIdx + (f * numSkinRef + r) * 2, true));
    skins.push(row);
  }

  // ---- VVD vertices (with LOD 0 fixups)
  const v = new DataView(vvd.buffer, vvd.byteOffset, vvd.byteLength);
  if (v.getUint32(0, true) !== 0x56534449) throw new Error('not a VVD'); // IDSV
  const numFixups = v.getInt32(48, true), fixupStart = v.getInt32(52, true), vertStart = v.getInt32(56, true);
  const lod0Count = v.getInt32(16, true);
  let order = null;
  if (numFixups > 0) {
    order = [];
    for (let i = 0; i < numFixups; i++) {
      const o = fixupStart + i * 12;
      const lod = v.getInt32(o, true), src = v.getInt32(o + 4, true), n = v.getInt32(o + 8, true);
      if (lod >= 0) for (let k = 0; k < n; k++) order.push(src + k);
    }
  }
  // CS:GO's models may carry more at the end: u32 count, u32 bytes, then (type, offset, bytes a vertex) each; type 1: a second pair of texture coordinates
  let uv2At = 0;
  { const e = v.getInt32(60, true) + v.getInt32(16, true) * 16; if (version >= 49 && v.getInt32(60, true) > 0 && e + 8 <= vvd.byteLength) { const n = v.getInt32(e, true), size = v.getInt32(e + 4, true); if (n > 0 && n < 9 && e + size <= vvd.byteLength) for (let i = 0; i < n; i++) if (v.getInt32(e + 8 + i * 12, true) === 1 && v.getInt32(e + 16 + i * 12, true) === 8) uv2At = e + v.getInt32(e + 12 + i * 12, true); } }
  const numBones = i32(156);
  const skinned = numBones > 1 || !!only; // only: a model whose bones will follow another's, however few it has
  const totalVerts = order ? order.length : lod0Count;

  // ---- VTX
  const x = new DataView(vtx.buffer, vtx.byteOffset, vtx.byteLength);
  const xi = (o) => x.getInt32(o, true);
  const vtxBodyParts = xi(28), vtxBodyOfs = xi(32);
  // strip group header is 25 bytes in Source 2013 games; 33 bytes in newer ones
  const sgSize = version >= 49 && guessStripGroupSize(x, vtxBodyOfs) === 33 ? 33 : 25;

  const meshes = [];
  let meshBase = 0; // studio meshes of every body part and submodel before this one (the order .vhv files use)
  for (let bp = 0; bp < Math.min(numBodyParts, vtxBodyParts); bp++) {
    const bpo = bodyPartIdx + bp * 16;
    const nModels = i32(bpo + 4), base = Math.max(1, i32(bpo + 8)), modelIdx = bpo + i32(bpo + 12);
    const choose = Math.floor(bodygroup / base) % Math.max(1, nModels);
    let chosenBase = meshBase;
    for (let k = 0; k < nModels; k++) { const n = i32(modelIdx + k * 148 + 72); if (k < choose) chosenBase += n; meshBase += n; }
    const xbp = vtxBodyOfs + bp * 8;
    const xModelOfs = xbp + xi(xbp + 4);
    const mo = modelIdx + choose * 148;
    const nMeshes = i32(mo + 72), meshIdx = mo + i32(mo + 76), vertexIndex = i32(mo + 84) / 48;
    const xmo = xModelOfs + choose * 8;
    if (xi(xmo) < 1) continue;
    const xlod = xmo + xi(xmo + 4); // LOD 0
    const xMeshCount = xi(xlod), xMeshOfs = xlod + xi(xlod + 4);
    for (let mi = 0; mi < Math.min(nMeshes, xMeshCount); mi++) {
      const meo = meshIdx + mi * 116;
      const material = i32(meo), meshVertOfs = i32(meo + 12);
      const xm = xMeshOfs + mi * 9;
      const nSG = xi(xm), sgOfs = xm + xi(xm + 4);
      // counted first and written straight to where they stay: big models (CS:GO's Dust 2) went through a gigabyte of lists here
      let allV = 0, allI = 0;
      for (let g = 0; g < nSG; g++) { const sg = sgOfs + g * sgSize; allV += xi(sg); allI += Math.floor(Math.max(0, xi(sg + 8)) / 3) * 3; }
      if (!allI) continue;
      const pos = new Float32Array(allV * 3), nrm = new Float32Array(allV * 3), uv = new Float32Array(allV * 2), idx = new Uint32Array(allI), uv2 = uv2At ? new Float32Array(allV * 2) : null, bw = skinned && new Float32Array(allV * 3), bi = skinned && new Uint8Array(allV * 3);
      let nv = 0, ni = 0;
      for (let g = 0; g < nSG; g++) {
        const sg = sgOfs + g * sgSize;
        const nV = xi(sg), vOfs = sg + xi(sg + 4), nI = xi(sg + 8), iOfs = sg + xi(sg + 12);
        const baseV = nv;
        for (let k = 0; k < nV; k++, nv++) {
          const orig = x.getUint16(vOfs + k * 9 + 4, true);
          const vi = vertexIndex + meshVertOfs + orig;
          if (vi >= totalVerts) { nrm[nv * 3 + 2] = 1; continue; }
          const o = vertStart + (order ? order[vi] : vi) * 48;
          for (let c = 0; c < 3; c++) { pos[nv * 3 + c] = v.getFloat32(o + 16 + c * 4, true); nrm[nv * 3 + c] = v.getFloat32(o + 28 + c * 4, true); }
          uv[nv * 2] = v.getFloat32(o + 40, true); uv[nv * 2 + 1] = v.getFloat32(o + 44, true);
          if (uv2) { const q = uv2At + (order ? order[vi] : vi) * 8; uv2[nv * 2] = v.getFloat32(q, true); uv2[nv * 2 + 1] = v.getFloat32(q + 4, true); }
          if (skinned) for (let c = 0; c < Math.min(3, v.getUint8(o + 15)); c++) { bw[nv * 3 + c] = v.getFloat32(o + c * 4, true); bi[nv * 3 + c] = v.getUint8(o + 12 + c); }
        }
        for (let k = 0; k + 2 < nI; k += 3) {
          // Source uses clockwise front faces; swap to counter-clockwise for WebGL
          idx[ni++] = baseV + x.getUint16(iOfs + k * 2, true); idx[ni++] = baseV + x.getUint16(iOfs + (k + 2) * 2, true); idx[ni++] = baseV + x.getUint16(iOfs + (k + 1) * 2, true);
        }
      }
      const me = { positions: pos, normals: nrm, uvs: uv, index: idx, texture: material,
        studioMesh: chosenBase + mi };
      if (uv2) me.uv2s = uv2;
      if (skinned) { me.weights = bw; me.bones = bi; }
      me.part = cstr(mdl, bpo + i32(bpo)).toLowerCase(); meshes.push(me);
    }
  }
  const valid = (a) => a.every(Number.isFinite) && (a[0] || a[1] || a[2]);
  let anim = null;
  if (skinned) { try { anim = parseSkeleton(mdl, m, only, ani); } catch (err) { anim = null; } }
  // one bone: the engine still draws every vertex through it. Usually it is identity, but some models (Badwater's
  // pit lid) are built standing and laid flat by their bone
  if (numBones === 1 && !skinned) {
    try {
      const sk = parseSkeleton(mdl, m, null, ani);
      if (boneMoves(sk)) {
        anim = sk;
        for (const me of meshes) { const n = me.positions.length; me.weights = new Float32Array(n); for (let i = 0; i < n; i += 3) me.weights[i] = 1; me.bones = new Uint8Array(n); }
      } else bakeBone(meshes, poseAt(sk, 0, 0));
    } catch (err) { /* keep bind pose */ }
  }
  // the model's key values: "prop_data" says how it behaves as a loose object (pushaway.js)
  let propData = null;
  { const o = m.getInt32(312, true), n = m.getInt32(316, true); if (n > 0 && o > 0 && o + n <= m.byteLength) { const t = /prop_data"?\s*\{([^}]*)\}/i.exec(new TextDecoder('latin1').decode(new Uint8Array(m.buffer, m.byteOffset + o, n))); if (t) propData = Object.fromEntries([...t[1].matchAll(/"([^"]+)"\s+"([^"]*)"/g)].map((x) => [x[1].toLowerCase(), x[2]])); } }
  return { meshes, textures, cdtextures, skins, surfaceprop, propData, hullMin: valid(hullMin) ? hullMin : viewMin, hullMax: valid(hullMax) ? hullMax : viewMax, illum: illum.every(Number.isFinite) ? illum : null, version, anim, checksum: m.getUint32(8, true) };
}

function bakeBone(meshes, M) {
  let off = 0;
  for (let k = 0; k < 12; k++) off = Math.max(off, Math.abs(M[k] - (k % 5 === 0 ? 1 : 0)));
  if (off < 1e-4 || !M.every(Number.isFinite)) return;
  for (const me of meshes) {
    const P = me.positions, N = me.normals;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2], a = N[i], b = N[i + 1], c = N[i + 2];
      for (let r = 0; r < 3; r++) {
        P[i + r] = M[r * 4] * x + M[r * 4 + 1] * y + M[r * 4 + 2] * z + M[r * 4 + 3];
        N[i + r] = M[r * 4] * a + M[r * 4 + 1] * b + M[r * 4 + 2] * c;
      }
      const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
      N[i] /= l; N[i + 1] /= l; N[i + 2] /= l;
    }
  }
}

// ---------------------------------------------------------------- skeleton and sequences
// Bones: parent, rest position/rotation (quaternion and the euler angles animations are relative to), the scales
// of compressed animation values and the bind-pose-to-bone matrix. Sequences: blend 0 only, every frame decoded
// to a local position + quaternion per bone. A long animation may have only its start in the model and the rest in the .ani beside it: without that file the last frame there is stays.
const ANIM_RAWPOS = 0x01, ANIM_RAWROT = 0x02, ANIM_ANIMPOS = 0x04, ANIM_ANIMROT = 0x08, ANIM_DELTA = 0x10, ANIM_RAWROT2 = 0x20;
const MAX_ANIM_FLOATS = 4 << 20; // per model; past this the remaining sequences stay in the rest pose

// one bone: does any frame of any sequence put it elsewhere than the first one does?
function boneMoves(sk) {
  const first = sk.seqs.length && sk.seqs[0].data;
  return !!first && sk.seqs.some((s) => { for (let i = 0; s.data && i < s.data.length; i++) if (Math.abs(s.data[i] - first[i % 7]) > 1e-3) return true; return false; });
}

/** a model file with nothing but bones and sequences (the arms' c_*_animations.mdl); only(name): which to decode */
/** ani: the file beside it that holds the frames, when they are not in the model itself */
export const parseAnimations = (mdl, only = null, ani = null) => parseSkeleton(mdl, new DataView(mdl.buffer, mdl.byteOffset, mdl.byteLength), only, ani);
const EV_SOUND = 5004; // AE_CL_PLAYSOUND

function parseSkeleton(u8, m, only = null, ani = null) {
  const i32 = (o) => m.getInt32(o, true), f32 = (o) => m.getFloat32(o, true);
  const vec3 = (o) => [f32(o), f32(o + 4), f32(o + 8)];
  const nb = i32(156), boneIdx = i32(160);
  const bones = [];
  for (let b = 0; b < nb; b++) {
    const o = boneIdx + b * 216;
    const p2b = [];
    for (let k = 0; k < 12; k++) p2b.push(f32(o + 96 + k * 4));
    bones.push({ name: cstr(u8, o + i32(o)).toLowerCase(), parent: i32(o + 4), pos: vec3(o + 32), quat: [f32(o + 44), f32(o + 48), f32(o + 52), f32(o + 56)],
      rot: vec3(o + 60), posscale: vec3(o + 72), rotscale: vec3(o + 84), poseToBone: p2b });
  }
  const numAnim = i32(180), animIdx = i32(184), numSeq = i32(188), seqIdx = i32(192);
  const decoded = new Map(); // animdesc index -> { fps, frames, data } | null
  let budget = MAX_ANIM_FLOATS;
  const animDesc = (ai) => {
    if (decoded.has(ai)) return decoded.get(ai);
    let r = null; const stay = (data, fr) => { if (fr) data.copyWithin(fr * nb * 7, (fr - 1) * nb * 7, fr * nb * 7); else bones.forEach((b, i) => { data.set(b.pos, i * 7); data.set(b.quat, i * 7 + 3); }); };
    if (ai >= 0 && ai < numAnim) {
      const o = animIdx + ai * 100;
      const fps = f32(o + 8), flags = i32(o + 12), frames = Math.max(1, i32(o + 16));
      const block = i32(o + 52), index = i32(o + 56), sectionFrames = i32(o + 84), sectionIdx = i32(o + 80);
      if (flags & STUDIO_FRAMEANIM && (ani || block === 0) && frames * nb * 7 <= budget) {
        budget -= frames * nb * 7;
        const data = new Float32Array(frames * nb * 7), am = ani && new DataView(ani.buffer, ani.byteOffset, ani.byteLength);
        for (let fr = 0; fr < frames; fr++) {
          let blk = block, at = index, local = fr;
          if (sectionFrames > 0 && sectionIdx) { const sec = Math.floor(fr / sectionFrames), so = o + sectionIdx + sec * 8; blk = i32(so); at = i32(so + 4); local = fr - sec * sectionFrames; }
          if (blk && !ani) { stay(data, fr); continue; }
          if (blk) frameAnim(am, i32(i32(356) + blk * 8) + at, local, bones, data, fr * nb * 7); else frameAnim(m, o + at, local, bones, data, fr * nb * 7);
        }
        r = { fps: fps > 0 ? fps : 30, frames, data, delta: (flags & 0x4) !== 0 };
      } else if ((ani || block === 0) && frames * nb * 7 <= budget) {
        budget -= frames * nb * 7;
        const data = new Float32Array(frames * nb * 7), am = ani && new DataView(ani.buffer, ani.byteOffset, ani.byteLength);
        for (let fr = 0; fr < frames; fr++) {
          // long animations are cut into sections, each with its own bone list starting at its first frame
          let blk = block, at = index, local = fr;
          if (sectionFrames > 0 && sectionIdx) {
            const sec = Math.floor(fr / sectionFrames), so = o + sectionIdx + sec * 8;
            blk = i32(so); at = i32(so + 4); local = fr - sec * sectionFrames;
          }
          if (blk && !ani) { stay(data, fr); continue; }
          if (blk) decodeFrame(am, ani, i32(i32(356) + blk * 8) + at, local, bones, data, fr * nb * 7); else decodeFrame(m, u8, o + at, local, bones, data, fr * nb * 7);
        }
        r = { fps: fps > 0 ? fps : 30, frames, data, delta: (flags & 0x4) !== 0 };
      }
    }
    decoded.set(ai, r);
    return r;
  };
  const seqs = [];
  for (let s = 0; s < numSeq; s++) {
    const o = seqIdx + s * 212;
    const name = cstr(u8, o + i32(o + 4)).toLowerCase(), act = cstr(u8, o + i32(o + 8)).toLowerCase();
    const flags = i32(o + 12), ai = m.getInt16(o + i32(o + 60), true);
    const a = only && !only(name) ? null : animDesc(ai);
    const events = []; // sounds, and 6002: a shell comes out
    for (let e = 0; e < i32(o + 24); e++) { const x = o + i32(o + 28) + e * 80; if (i32(x + 4) === EV_SOUND) events.push([f32(x), cstr(u8, x + 12).toLowerCase()]); else if (i32(x + 4) === 6002) events.push([f32(x), '#brass']); }
    seqs.push({ name, act, loop: (flags & 1) !== 0, fps: a ? a.fps : 30, frames: a ? a.frames : 1, data: a && !a.delta ? a.data : null, snap: (flags & 2) !== 0, fadeIn: f32(o + 104), fadeOut: f32(o + 108), weight: i32(o + 20), events });
  }
  return { bones, seqs };
}

// CS:GO: a frame after another, each all its bones (worked out from the files: the sizes the flags give are the sizes the headers say). The header:
// where the values that stay are, where the frames begin, how long one is, three unused; then a byte of flags per bone
const STUDIO_FRAMEANIM = 0x40, F_POS = 0x01, F_ROT = 0x02, F_ANIMPOS = 0x04, F_ANIMROT = 0x08, F_FULLPOS = 0x10, F_ROT2 = 0x40, F_ANIMROT2 = 0x80;
function frameAnim(m, at, frame, bones, out, ofs) {
  let c = at + m.getInt32(at, true), f = at + m.getInt32(at + 4, true) + frame * m.getInt32(at + 8, true);
  bones.forEach((bo, b) => {
    const q = ofs + b * 7, fl = m.getUint8(at + 24 + b), pos16 = (p) => { for (let k = 0; k < 3; k++) out[q + k] = half(m.getUint16(p + k * 2, true)); };
    for (let k = 0; k < 3; k++) out[q + k] = bo.pos[k]; for (let k = 0; k < 4; k++) out[q + 3 + k] = bo.quat[k];
    if (fl & F_ROT2) { quat48s(m, c, out, q + 3); c += 6; } else if (fl & F_ROT) { quat48(m, c, out, q + 3); c += 6; }
    if (fl & F_POS) { pos16(c); c += 6; }
    if (fl & F_ANIMROT2) { quat48s(m, f, out, q + 3); f += 6; } else if (fl & F_ANIMROT) { quat48(m, f, out, q + 3); f += 6; }
    if (fl & F_ANIMPOS) { pos16(f); f += 6; } else if (fl & F_FULLPOS) { for (let k = 0; k < 3; k++) out[q + k] = m.getFloat32(f + k * 4, true); f += 12; }
  });
}
// the three smallest of a quaternion's four, 15 bits each; the top bits say which is left out, and its sign
function quat48s(m, o, out, q) {
  const a = m.getUint16(o, true), b = m.getUint16(o + 2, true), c = m.getUint16(o + 4, true), i = (a >> 15) * 2 + (b >> 15), v = [a, b, c].map((x) => ((x & 0x7fff) - 16384) / 23168);
  out[q + i] = v[0]; out[q + (i + 1) % 4] = v[1]; out[q + (i + 2) % 4] = v[2];
  const d = Math.sqrt(Math.max(0, 1 - v[0] * v[0] - v[1] * v[1] - v[2] * v[2])); out[q + (i + 3) % 4] = c & 0x8000 ? -d : d;
}
// the bone's rest pose, overwritten by whatever the animation stores for frame `frame`
/** still: what a bone without values gets is no change at all, as in motions that are laid over others */
export function decodeFrame(m, u8, at, frame, bones, out, ofs, still = false) {
  const nb = bones.length;
  for (let b = 0; b < nb; b++) {
    const bo = bones[b], q = ofs + b * 7;
    out[q] = bo.pos[0]; out[q + 1] = bo.pos[1]; out[q + 2] = bo.pos[2];
    out[q + 3] = bo.quat[0]; out[q + 4] = bo.quat[1]; out[q + 5] = bo.quat[2]; out[q + 6] = bo.quat[3];
    if (still) { out.fill(0, q, q + 6); out[q + 6] = 1; }
  }
  for (let p = at, guard = 0; guard < 4096 && p > 0 && p + 4 <= u8.length; guard++) {
    const bone = u8[p], flags = u8[p + 1], next = m.getInt16(p + 2, true);
    if (bone < nb) {
      const bo = bones[bone], q = ofs + bone * 7, d = p + 4, delta = (flags & ANIM_DELTA) !== 0;
      if (flags & ANIM_RAWROT2) quat64(m, d, out, q + 3);
      else if (flags & ANIM_RAWROT) quat48(m, d, out, q + 3);
      else if (flags & ANIM_ANIMROT) {
        const e = [0, 1, 2].map((k) => animValue(m, d, k, frame) * bo.rotscale[k] + (delta ? 0 : bo.rot[k]));
        eulerQuat(e, out, q + 3);
      }
      const posAt = d + (flags & ANIM_RAWROT2 ? 8 : 0) + (flags & ANIM_RAWROT ? 6 : 0);
      if (flags & ANIM_RAWPOS) { for (let k = 0; k < 3; k++) out[q + k] = half(m.getUint16(posAt + k * 2, true)); }
      else if (flags & ANIM_ANIMPOS) {
        const pv = d + (flags & ANIM_ANIMROT ? 6 : 0);
        for (let k = 0; k < 3; k++) out[q + k] = animValue(m, pv, k, frame) * bo.posscale[k] + (delta ? 0 : bo.pos[k]);
      }
    }
    if (!next) break;
    p += next;
  }
}
// run-length encoded track: blocks of (valid, total) then `valid` values; frames past `valid` repeat the last one
function animValue(m, ptr, k, frame) { const off = m.getInt16(ptr + k * 2, true); return off ? trackValue(m, ptr + off, frame) : 0; }
export function trackValue(m, p, frame) {
  let f = frame;
  for (let guard = 0; guard < 65536; guard++) {
    const valid = m.getUint8(p), total = m.getUint8(p + 1);
    if (!total) return 0;
    if (f < total) return m.getInt16(p + 2 + Math.min(f, valid - 1) * 2, true);
    f -= total; p += 2 + valid * 2;
  }
  return 0;
}
function quat48(m, o, out, q) {
  const a = m.getUint16(o, true), b = m.getUint16(o + 2, true), c = m.getUint16(o + 4, true);
  const x = (a - 32768) / 32768, y = (b - 32768) / 32768, z = ((c & 0x7fff) - 16384) / 16384;
  const w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
  out[q] = x; out[q + 1] = y; out[q + 2] = z; out[q + 3] = c & 0x8000 ? -w : w;
}
function quat64(m, o, out, q) {
  const lo = m.getUint32(o, true), hi = m.getUint32(o + 4, true);
  const xi = lo & 0x1fffff, yi = ((lo >>> 21) | (hi << 11)) & 0x1fffff, zi = (hi >>> 10) & 0x1fffff;
  const x = (xi - 1048576) / 1048576.5, y = (yi - 1048576) / 1048576.5, z = (zi - 1048576) / 1048576.5;
  const w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
  out[q] = x; out[q + 1] = y; out[q + 2] = z; out[q + 3] = hi & 0x80000000 ? -w : w;
}
// radian euler (x, y, z applied in that order) to quaternion
export function eulerQuat(a, out, q) {
  const sr = Math.sin(a[0] / 2), cr = Math.cos(a[0] / 2), sp = Math.sin(a[1] / 2), cp = Math.cos(a[1] / 2), sy = Math.sin(a[2] / 2), cy = Math.cos(a[2] / 2);
  out[q] = sr * cp * cy - cr * sp * sy;
  out[q + 1] = cr * sp * cy + sr * cp * sy;
  out[q + 2] = cr * cp * sy - sr * sp * cy;
  out[q + 3] = cr * cp * cy + sr * sp * sy;
}
function half(h) {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff;
  if (e === 0) return s * f * Math.pow(2, -24);
  if (e === 31) return f ? NaN : s * Infinity;
  return s * (1 + f / 1024) * Math.pow(2, e - 15);
}

export function guessStripGroupSize(x, bodyOfs) {
  try {
    const bp = bodyOfs, mo = bp + x.getInt32(bp + 4, true), lod = mo + x.getInt32(mo + 4, true);
    const mesh = lod + x.getInt32(lod + 4, true);
    if (x.getInt32(mesh, true) < 2) return 25;
    const sg = mesh + x.getInt32(mesh + 4, true);
    // with 25-byte headers the second group's counts look sane
    const n25 = x.getInt32(sg + 25, true), n33 = x.getInt32(sg + 33, true);
    return n25 >= 0 && n25 < 65536 ? 25 : n33 >= 0 && n33 < 65536 ? 33 : 25;
  } catch { return 25; }
}

/** The materials a model may use, from its .mdl alone: every texture name in every folder it lists. */
export function modelMaterials(mdl) {
  const m = new DataView(mdl.buffer, mdl.byteOffset, mdl.byteLength), i32 = (o) => m.getInt32(o, true);
  if (m.getUint32(0, true) !== 0x54534449) return [];
  const name = (o) => cstr(mdl, o).toLowerCase().replace(/\\/g, '/'), tex = [], cds = [], out = [];
  for (let i = 0; i < i32(204); i++) { const o = i32(208) + i * 64; tex.push(name(o + i32(o))); }
  for (let i = 0; i < i32(212); i++) cds.push(name(i32(i32(216) + i * 4)));
  for (const cd of cds.length ? cds : ['']) for (const t of tex) out.push((cd + t).replace(/^\/+/, ''));
  return out;
}
