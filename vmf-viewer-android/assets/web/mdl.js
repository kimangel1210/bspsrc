// Source studio model loader (MDL v44-v49 + VVD + VTX, LOD 0, bind pose).
// Returns triangle meshes in model space with the material names they use.

const cstr = (u8, o) => { let e = o; while (e < u8.length && u8[e]) e++; return new TextDecoder('latin1').decode(u8.subarray(o, e)); };

/**
 * @param mdl, vvd, vtx  Uint8Array file contents
 * @returns {{ meshes: {positions: Float32Array, normals: Float32Array, uvs: Float32Array, index: Uint32Array, texture: number}[],
 *             textures: string[], cdtextures: string[], skins: number[][], hullMin: number[], hullMax: number[] }}
 */
export function parseModel(mdl, vvd, vtx, bodygroup = 0) {
  const m = new DataView(mdl.buffer, mdl.byteOffset, mdl.byteLength);
  if (m.getUint32(0, true) !== 0x54534449) throw new Error('not an MDL'); // IDST
  const version = m.getInt32(4, true);
  const i32 = (o) => m.getInt32(o, true);
  const vec3 = (o) => [m.getFloat32(o, true), m.getFloat32(o + 4, true), m.getFloat32(o + 8, true)];
  const hullMin = vec3(104), hullMax = vec3(116);
  const viewMin = vec3(128), viewMax = vec3(140);
  const numTex = i32(204), texIdx = i32(208), numCd = i32(212), cdIdx = i32(216);
  const numSkinRef = i32(220), numSkinFam = i32(224), skinIdx = i32(228);
  const numBodyParts = i32(232), bodyPartIdx = i32(236);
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
  const vert = (i) => {
    const o = vertStart + (order ? order[i] : i) * 48;
    return [v.getFloat32(o + 16, true), v.getFloat32(o + 20, true), v.getFloat32(o + 24, true),
      v.getFloat32(o + 28, true), v.getFloat32(o + 32, true), v.getFloat32(o + 36, true),
      v.getFloat32(o + 40, true), v.getFloat32(o + 44, true)];
  };
  const totalVerts = order ? order.length : lod0Count;

  // ---- VTX
  const x = new DataView(vtx.buffer, vtx.byteOffset, vtx.byteLength);
  const xi = (o) => x.getInt32(o, true);
  const vtxBodyParts = xi(28), vtxBodyOfs = xi(32);
  // strip group header is 25 bytes in Source 2013 games; 33 bytes in newer ones
  const sgSize = version >= 49 && guessStripGroupSize(x, vtxBodyOfs) === 33 ? 33 : 25;

  const meshes = [];
  for (let bp = 0; bp < Math.min(numBodyParts, vtxBodyParts); bp++) {
    const bpo = bodyPartIdx + bp * 16;
    const nModels = i32(bpo + 4), base = Math.max(1, i32(bpo + 8)), modelIdx = bpo + i32(bpo + 12);
    const choose = Math.floor(bodygroup / base) % Math.max(1, nModels);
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
      const pos = [], nrm = [], uv = [], idx = [];
      for (let g = 0; g < nSG; g++) {
        const sg = sgOfs + g * sgSize;
        const nV = xi(sg), vOfs = sg + xi(sg + 4), nI = xi(sg + 8), iOfs = sg + xi(sg + 12);
        const baseV = pos.length / 3;
        for (let k = 0; k < nV; k++) {
          const orig = x.getUint16(vOfs + k * 9 + 4, true);
          const vi = vertexIndex + meshVertOfs + orig;
          if (vi >= totalVerts) { pos.push(0, 0, 0); nrm.push(0, 0, 1); uv.push(0, 0); continue; }
          const d = vert(vi);
          pos.push(d[0], d[1], d[2]); nrm.push(d[3], d[4], d[5]); uv.push(d[6], d[7]);
        }
        for (let k = 0; k + 2 < nI; k += 3) {
          // Source uses clockwise front faces; swap to counter-clockwise for WebGL
          idx.push(baseV + x.getUint16(iOfs + k * 2, true), baseV + x.getUint16(iOfs + (k + 2) * 2, true), baseV + x.getUint16(iOfs + (k + 1) * 2, true));
        }
      }
      if (idx.length) meshes.push({ positions: new Float32Array(pos), normals: new Float32Array(nrm), uvs: new Float32Array(uv), index: new Uint32Array(idx), texture: material });
    }
  }
  const valid = (a) => a.every(Number.isFinite) && (a[0] || a[1] || a[2]);
  return { meshes, textures, cdtextures, skins, hullMin: valid(hullMin) ? hullMin : viewMin, hullMax: valid(hullMax) ? hullMax : viewMax, version };
}

function guessStripGroupSize(x, bodyOfs) {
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
