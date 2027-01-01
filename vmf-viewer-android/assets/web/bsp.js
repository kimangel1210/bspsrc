// Source engine BSP (v19-v21) loader: faces with lightmaps and embedded textures,
// displacements, collision brushes and entities. Pure JavaScript, runs in a worker or Node.
import { parseKeyValues, makeEntity, registerPointEntity, propFromEntity, fadeRange, bodyKind, isSolidEntity, RENDER_SKIP_CLASS } from './vmf.js';
import { parseModel, modelMaterials } from './mdl.js';
import { parsePhy } from './phy.js';
import { lightTextures } from './lights.js';
import { mapAmbient } from './ambient.js';
import { wavBack } from './flac.js';
import { arrangedBack, lightBack, LIGHT_MARK } from './arrange.js';
import { ccPaths } from './colorcorrect.js';
import { propMode } from './pushaway.js';
import { Terrain } from './terrain.js';
import { envKeys, envOf, nearestCube, halfFace, MASK } from './envmap.js';
import { lzmaDecode, isValveLzma, decodeValveLzma } from './lzma.js';

const L = { ENT: 0, PLANES: 1, TEXDATA: 2, VERTS: 3, VIS: 4, NODES: 5, TEXINFO: 6, FACES: 7, LIGHT: 8, LEAFS: 10, AREAS: 20, AREAPORTALS: 21,
  EDGES: 12, SURFEDGES: 13, MODELS: 14, LEAFBRUSH: 17, BRUSHES: 18, BRUSHSIDES: 19, DISPINFO: 26,
  DISPVERTS: 33, PAK: 40, OVERLAYS: 45, LEAFFACES: 16, TEXSTRDATA: 43, TEXSTRTAB: 44, LIGHT_HDR: 53, FACES_HDR: 58 };
const SURF_SKIP = 0x4 | 0x2 | 0x80 | 0x40 | 0x100 | 0x200; // sky, sky2d, nodraw, trigger, hint, skip
const MASK_PLAYERSOLID = 0x1 | 0x2 | 0x8 | 0x4000 | 0x10000 | 0x2000000;

export function isBsp(buf) {
  const u = new Uint8Array(buf, 0, 4);
  return u[0] === 0x56 && u[1] === 0x42 && u[2] === 0x53 && u[3] === 0x50; // VBSP
}

const TOOLS_BLACK = /^tools\/toolsblack/;
const nums = (s) => (String(s || '').match(/-?[\d.]+(?:e[-+]?\d+)?/gi) || []).map(Number);

// area of the leaf a point is in (0 = solid or outside the map: no culling there)
export function pointArea(A, p) {
  let n = A.head;
  for (let guard = 0; n >= 0 && guard < 4096; guard++) {
    const pl = A.nodes[n * 3] * 4;
    const d = A.planes[pl] * p[0] + A.planes[pl + 1] * p[1] + A.planes[pl + 2] * p[2] - A.planes[pl + 3];
    n = A.nodes[n * 3 + (d >= 0 ? 1 : 2)];
  }
  return n < 0 ? A.leafArea[-1 - n] : 0;
}

// leaf a point is in (-1: none), by the same tree walk
export function pointLeaf(T, p) {
  let n = T.head;
  for (let guard = 0; n >= 0 && guard < 4096; guard++) {
    const pl = T.nodes[n * 3] * 4;
    const d = T.planes[pl] * p[0] + T.planes[pl + 1] * p[1] + T.planes[pl + 2] * p[2] - T.planes[pl + 3];
    n = T.nodes[n * 3 + (d >= 0 ? 1 : 2)];
  }
  return n < 0 ? -1 - n : -1;
}
/** PVS row of a cluster: Uint8Array bitset of the clusters it may see (run-length coded zeros in the lump). */
export function pvsRow(vis, c) {
  const row = new Uint8Array((vis.n + 7) >> 3), d = vis.data;
  let i = vis.ofs[c], k = 0;
  while (k < row.length && i < d.length) {
    if (d[i]) row[k++] = d[i++];
    else { k += d[i + 1]; i += 2; }
  }
  return row;
}

export async function loadBsp(buffer, onProgress = () => {}, opts = {}) {
  const maxTex = opts.maxTex || 1024;
  buffer = unpackLumps(buffer, opts.oldLzma, !!opts.hdr);
  const dv = new DataView(buffer);
  const version = dv.getInt32(4, true);
  const lump = (i) => ({ ofs: dv.getInt32(8 + i * 16, true), len: dv.getInt32(12 + i * 16, true), ver: dv.getInt32(16 + i * 16, true) });
  const f32 = (i) => { const l = lump(i); return new Float32Array(buffer.slice(l.ofs, l.ofs + l.len)); };

  // ---- basic lumps
  const planesL = lump(L.PLANES);
  const planeN = (i) => { const o = planesL.ofs + i * 20; return [dv.getFloat32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true)]; };
  const planeD = (i) => dv.getFloat32(planesL.ofs + i * 20 + 12, true);
  const verts = f32(L.VERTS);
  const edgesL = lump(L.EDGES), surfL = lump(L.SURFEDGES);
  const edgeV = (e, k) => dv.getUint16(edgesL.ofs + e * 4 + k * 2, true);
  const surfedge = (i) => dv.getInt32(surfL.ofs + i * 4, true);
  const tiL = lump(L.TEXINFO);
  const texinfo = (i) => {
    const o = tiL.ofs + i * 72;
    const r = (k) => dv.getFloat32(o + k * 4, true);
    return { tv: [[r(0), r(1), r(2), r(3)], [r(4), r(5), r(6), r(7)]], lv: [[r(8), r(9), r(10), r(11)], [r(12), r(13), r(14), r(15)]],
      flags: dv.getInt32(o + 64, true), td: dv.getInt32(o + 68, true) };
  };
  const tdL = lump(L.TEXDATA);
  const strTab = lump(L.TEXSTRTAB), strData = lump(L.TEXSTRDATA);
  const u8 = new Uint8Array(buffer);
  const cstr = (o) => { let e = o; while (u8[e]) e++; return new TextDecoder('latin1').decode(u8.subarray(o, e)); };
  const texdata = (i) => {
    const o = tdL.ofs + i * 32;
    const sid = dv.getInt32(o + 12, true);
    const name = cstr(strData.ofs + dv.getInt32(strTab.ofs + sid * 4, true)).toLowerCase().replace(/\\/g, '/');
    return { refl: [dv.getFloat32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true)], name,
      w: dv.getInt32(o + 16, true), h: dv.getInt32(o + 20, true) };
  };

  // LDR when present, otherwise HDR
  let facesL = lump(L.FACES), lightL = lump(L.LIGHT);
  // opts.hdr: the light of the high range instead, as the game draws with it on (a map without it: the plain one)
  const hdr = !!opts.hdr && version !== 21 && lump(L.LIGHT_HDR).len > 0;
  if ((hdr || !lightL.len) && lump(L.LIGHT_HDR).len) { lightL = lump(L.LIGHT_HDR); if (lump(L.FACES_HDR).len) facesL = lump(L.FACES_HDR); }
  { const k = lightL.len ? [L.LIGHT, L.LIGHT_HDR].find((i) => lump(i).ofs === lightL.ofs) : 0; if (k && dv.getInt32(8 + k * 16 + 12, true) === LIGHT_MARK) { lightBack(new Uint8Array(buffer), dv, facesL, lightL, version === 21, tiL); dv.setInt32(8 + k * 16 + 12, 0, true); } } // laid out by tools/slimmap.mjs
  const face = (i) => {
    const o = facesL.ofs + i * 56;
    return { pl: dv.getUint16(o, true), side: u8[o + 2], fe: dv.getInt32(o + 4, true), ne: dv.getInt16(o + 8, true), ti: dv.getInt16(o + 10, true), disp: dv.getInt16(o + 12, true),
      style0: u8[o + 16], styles: u8[o + 17] === 255 ? 1 : u8[o + 18] === 255 ? 2 : u8[o + 19] === 255 ? 3 : 4, lofs: dv.getInt32(o + 20, true), lmin: [dv.getInt32(o + 28, true), dv.getInt32(o + 32, true)],
      lsize: [dv.getInt32(o + 36, true), dv.getInt32(o + 40, true)] };
  };
  const modelsL = lump(L.MODELS);
  const nModels = modelsL.len / 48;
  const model = (i) => { const o = modelsL.ofs + i * 48; return { head: dv.getInt32(o + 36, true), ff: dv.getInt32(o + 40, true), nf: dv.getInt32(o + 44, true) }; };

  // ---- entities
  const entL = lump(L.ENT);
  const entText = new TextDecoder('latin1').decode(u8.subarray(entL.ofs, entL.ofs + entL.len)).replace(/\0+$/, '');
  const out = {
    kind: 'bsp', version, hdr, groups: [], textures: [], lightmap: null, brushes: [], bodies: [], entities: [], props: [], models: [],
    spawns: [], destinations: {}, sun: null,
    stats: { faces: 0, displacements: 0, entities: 0, textures: 0, brushes: 0, props: 0, models: 0, missingModels: 0, extTextures: 0, phyHulls: 0, nodrawFaces: 0, overlays: 0, decals: 0, warnings: [] },
    missing: { models: [], materials: [], textures: [] }, sky: null, skyFaces: null, water: [], waterTex: [], cubes: [],
  };
  const modelEnt = new Map();
  for (const node of parseKeyValues(entText).children) {
    const e = makeEntity(out.entities.length, node.kv, node.pairs);
    out.entities.push(e);
    registerPointEntity(out, e);
    const prop = propFromEntity(e);
    if (prop) { e.prop = out.props.length; out.props.push(prop); }
    const kv = e.kv;
    if (kv.model && kv.model[0] === '*') {
      const kind = bodyKind(e.cls, kv);
      if (kind) {
        e.body = out.bodies.length;
        out.bodies.push({ ent: e.id, kind, solid: isSolidEntity(e.cls, kv) && kind !== 'trigger', groups: [], brushes: [] });
      }
      modelEnt.set(Number(kv.model.slice(1)), e);
      if (/^func_(brush|button|illusionary|wall|wall_toggle|breakable|breakable_surf|lod)$/.test(e.cls) && kv.angles && String(kv.angles).split(/\s+/).some((x) => Math.abs(Number(x)) > 1e-3)) e.turn = angleMatrix(String(kv.angles).trim().split(/\s+/).map(Number)); // its shape is stored as it was before it was turned
    }
  }
  out.stats.entities = out.entities.length;
  // a prop's "lightingorigin" names an entity: the game lights the model as if it stood there
  const byName = new Map(out.entities.filter((e) => e.name).map((e) => [e.name, e]));
  for (const e of out.entities) {
    const lo = e.prop >= 0 && e.kv.lightingorigin && byName.get(e.kv.lightingorigin.toLowerCase());
    if (lo) out.props[e.prop].lightingOrigin = lo.origin;
  }
  placeTrains(out.entities, out.props);
  onProgress(0.05);

  // ---- pakfile + materials
  const pak = readZip(buffer, lump(L.PAK));
  if (opts.pakSeen) for (const [k, e] of pak) for (const f of ['raw', 'view']) { const was = e[f]; e[f] = function () { opts.pakSeen.add(k); return was.call(this); }; } // for tools/slimmap.mjs: what is ever read
  // embedded files first, then the game content the user linked (VPKs)
  const ext = opts.fs || null;
  const extTex = opts.maxExtTex || maxTex;
  const get = (name) => pak.get(name) || (ext ? ext.get(name) : undefined);
  const pakText = async (name) => { const e = get(name); return e ? new TextDecoder('latin1').decode(await e.read()) : null; };
  // Game files over the network (a map opened from a file): ask for whole batches ahead, since the code below reads them
  // one after another. Only a head start: what is missed here is fetched when it is read. The textures are not waited for.
  const texKeys = ['$basetexture', '$basetexture2', '$detail'], waterKeys = ['$normalmap', '$bumpmap'];
  const warmed = new Set();
  async function warmMaterials(names) {
    if (!ext || !ext.prefetch) return;
    let cur = names.map((n) => norm(n).replace(/\.vmt$/, ''));
    for (let depth = 0; depth < 5 && cur.length; depth++) {
      cur = [...new Set(cur)].filter((n) => !warmed.has(n));
      for (const n of cur) warmed.add(n);
      await ext.prefetch(cur.filter((n) => !pak.has(`materials/${n}.vmt`)).map((n) => `materials/${n}.vmt`));
      const next = [], tex = [];
      await Promise.all(cur.map(async (n) => {
        const txt = await pakText(`materials/${n}.vmt`).catch(() => null);
        if (!txt) return;
        let root = null; try { root = parseKeyValues(txt).children[0]; } catch { return; }
        if (!root) return;
        for (const kv of [root.kv, ...root.children.map((c) => c.kv)]) {
          if (kv.include) next.push(norm(kv.include).replace(/\.vmt$/, ''));
          if (kv.$bottommaterial) next.push(norm(kv.$bottommaterial).replace(/\.vmt$/, ''));
          for (const k of root.name === 'water' ? texKeys.concat(waterKeys) : root.name === 'refract' ? ['$normalmap', '$refracttinttexture'] : texKeys) if (kv[k]) tex.push(`materials/${norm(kv[k])}.vtf`);
          if (kv.$envmap && root.name !== 'water') for (const k of ['$envmapmask', '$bumpmap', '$bumpmap2']) if (kv[k]) tex.push(`materials/${norm(kv[k])}.vtf`);
        }
      }));
      ext.prefetch(tex.filter((p) => !pak.has(p)));
      cur = next;
    }
  }
  const modelBase = (name) => name.replace(/^(\.\/)+/, '').replace(/\.mdl$/, ''); // some CS:S maps name models ./models/...
  async function warmModels(names) {
    if (!ext || !ext.prefetch) return;
    const bases = names.map(modelBase);
    await ext.prefetch(bases.flatMap((b) => ['.mdl', '.vvd', '.dx90.vtx', '.vtx', '.phy', '.ani'].map((x) => b + x)).filter((p) => !pak.has(p)));
    const mats = [];
    await Promise.all(bases.map(async (b) => {
      try { const e = get(b + '.mdl'); if (e) mats.push(...modelMaterials(await e.read())); } catch { /* told when it is loaded */ }
    }));
    await warmMaterials(mats);
  }
  const matCache = new Map();
  async function resolveMaterial(name, depth = 0) {
    if (depth > 5) return null;
    name = name.replace(/\.vmt$/, ''); // some maps name their textures with the extension
    const txt = await pakText(`materials/${name}.vmt`);
    if (!txt) return null;
    const root = parseKeyValues(txt).children[0];
    if (!root) return null;
    const shader = root.name;
    const kv = root.kv;
    if (version === 21) for (const k of Object.keys(kv)) { // "GPU>=2?$key": for the better cards, which these are; and keys with a space at the end
      const m = /^(?:gpu(<|>=?)(\d)\?)?(.*?)\s*$/.exec(k); if (m[3] === k) continue;
      if (!m[1] || (m[1] === '<' ? 3 < +m[2] : m[1] === '>' ? 3 > +m[2] : 3 >= +m[2])) kv[m[3]] = kv[k]; delete kv[k];
    }
    // what a DirectX 9 card gets, which is every one the game still runs on. Its picture without alpha is the same one: only if it is here
    for (const c of root.children) if (/^>=?dx[89]\d$/.test(c.name)) for (const [k, v] of Object.entries(c.kv)) { if (k !== '$basetexture' || pak.get(`materials/${norm(v)}.vtf`) || get(`materials/${norm(v)}.vtf`)) kv[k] = v; }
    if (shader === 'patch') {
      let inc = (kv.include || '').toLowerCase().replace(/\\/g, '/').replace(/^materials\//, '').replace(/\.vmt$/, '');
      const base = inc ? await resolveMaterial(inc, depth + 1) : null;
      const ins = Object.assign({}, ...root.children.filter((c) => c.name === 'insert' || c.name === 'replace').map((c) => c.kv));
      // a water patch (cubemap baked in by vbsp) whose base material is not here: still water, with plain settings
      if (!base && /(^|\/)water/.test(inc)) return { ...layers({}, true), base: null, translucent: true, alphatest: false, water: { ...waterParams({}), envmap: ins.$envmap ? norm(ins.$envmap) : null }, shader: 'water' };
      if (base && base.water && ins.$envmap) base.water = { ...base.water, envmap: norm(ins.$envmap) };
      if (!base) return ins.$basetexture ? { ...layers(ins, true), base: norm(ins.$basetexture), translucent: ins.$translucent === '1', alphatest: ins.$alphatest === '1', additive: ins.$additive === '1', nocull: ins.$nocull === '1', water: false } : null;
      if (ins.$basetexture) base.base = norm(ins.$basetexture);
      Object.assign(base, Object.fromEntries(Object.entries(layers(ins)).filter(([, v]) => v !== undefined)));
      if (ins.$additive !== undefined) base.additive = ins.$additive === '1';
      if (ins.$translucent !== undefined) base.translucent = ins.$translucent === '1';
      if (ins.$nocull !== undefined) base.nocull = ins.$nocull === '1';
      if (isFinite(parseFloat(ins.$decalscale))) base.decalScale = parseFloat(ins.$decalscale);
      if (isFinite(parseFloat(ins.$alpha))) base.alpha = parseFloat(ins.$alpha);
      if (tintOf(ins.$color)) base.color1 = tintOf(ins.$color);
      if (tintOf(ins.$color2)) base.color2 = tintOf(ins.$color2);
      if (ins.$selfillum !== undefined || ins.$selfillumtint || ins.$selfillummask) { const on = ins.$selfillum === undefined ? !!base.glow : Number(ins.$selfillum) > 0, g = base.glow || { tint: [1, 1, 1], mask: null }; base.glow = on ? { tint: tintOf(ins.$selfillumtint) || g.tint, mask: ins.$selfillummask ? norm(ins.$selfillummask) : g.mask } : null; }
      if (ins.$nofog !== undefined) base.nofog = ins.$nofog === '1';
      base.env = { ...base.env, ...envKeys(ins) };
      return base;
    }
    return { ...layers(kv, true), base: kv.$basetexture ? norm(kv.$basetexture) : null, hdrSky: kv.$hdrcompressedtexture ? { base: norm(kv.$hdrcompressedtexture), color: (String(kv.$color || '').match(/[\d.]+/g) || [1, 1, 1]).map(Number) } : null, translucent: kv.$translucent === '1' || shader === 'water',
      alphatest: kv.$alphatest === '1', water: shader === 'water' ? waterParams(kv) : false, shader,
      nocull: kv.$nocull === '1', // models: both sides drawn (else only the front, as the game culls back faces)
      decalScale: isFinite(parseFloat(kv.$decalscale)) ? parseFloat(kv.$decalscale) : 1, // infodecal size: texture × this
      alpha: isFinite(parseFloat(kv.$alpha)) ? parseFloat(kv.$alpha) : 1,
      // light shafts, glows, sprites: added on top of what is behind, never solid black
      additive: kv.$additive === '1', unlit: /^(unlitgeneric|sprite|spritecard|unlittwotexture)$/.test(shader), mod2x: shader === 'decalmodulate', over: version === 21 && kv.$decaltexture && kv.$decalblendmode !== undefined ? { tex: norm(kv.$decaltexture), mode: Number(kv.$decalblendmode) || 0 } : null, second: version === 21 && shader === 'unlittwotexture' && kv.$texture2 ? { tex: norm(kv.$texture2), scroll: scrollOf(root, /^\$texture2transform$/i) } : null,
      refract: shader === 'refract' ? refractParams(kv) : false, scroll: scrollOf(root), ...tints(kv, root), nofog: kv.$nofog === '1', notint: Number(kv.$notint) > 0 || kv.$allowdiffusemodulation === '0', env: envKeys(kv),
      // $selfillum: the texture's alpha, or a picture of its own, says where it shines without any light
      glow: Number(kv.$selfillum) > 0 ? { tint: tintOf(kv.$selfillumtint) || [1, 1, 1], mask: kv.$selfillummask ? norm(kv.$selfillummask) : null } : null };
  }
  // the colours a material is multiplied by ($color, $color2): "{r g b}" 0-255, "[r g b]" 0-1 or more, or one number
  function tintOf(v) {
    const n = String(v ?? '').replace(/[{}[\]]/g, ' ').trim().split(/[\s,]+/).map(Number);
    if (!Number.isFinite(n[0]) || v === undefined || v === '') return null;
    const c = n.length < 3 ? [n[0], n[0], n[0]] : n.slice(0, 3);
    return c.every(Number.isFinite) ? c.map((x) => (/\{/.test(v) ? x / 255 : x)) : null;
  }
  // an item nobody painted: its proxies set $color2 to $colortint_base. $blendtintbybasealpha: only where the texture's alpha says so
  function tints(kv, root) {
    const px = root.children.find((c) => c.name === 'proxies'), own = px && px.children.some((c) => c.name === 'selectfirstifnonzero' && /^\$color2$/i.test(c.kv.resultvar || '') && /^\$colortint_base$/i.test(c.kv.srcvar2 || ''));
    return { color1: tintOf(kv.$color), color2: (own && tintOf(kv.$colortint_base)) || tintOf(kv.$color2), tintMask: Number(kv.$blendtintbybasealpha) > 0 ? Math.min(1, Math.max(0, Number(kv.$blendtintcoloroverbase) || 0)) : -1 };
  }
  // Refract shader: no colour of its own, it shows what lies behind it bent by a normal map (waterfalls, ice, some glass)
  function refractParams(kv) {
    const w = waterParams(kv);
    return { normal: w.normal, tintTex: kv.$refracttinttexture ? norm(kv.$refracttinttexture) : null, amount: isFinite(+kv.$refractamount) && kv.$refractamount !== undefined ? +kv.$refractamount : 2,
      tint: w.refractTint, blur: kv.$bluramount !== undefined ? +kv.$bluramount || 0 : 1, fade: kv.$fadeoutonsilhouette !== '0' };
  }
  // the TextureScroll proxy: how fast the texture runs over the surface, [u, v] a second
  function scrollOf(root, of = /^\$(basetexturetransform|bumptransform)$/i) {
    const px = root.children.find((c) => c.name === 'proxies'), t = px && px.children.find((c) => c.name === 'texturescroll'), n = (k, d) => (t && isFinite(parseFloat(t.kv[k])) ? parseFloat(t.kv[k]) : d);
    if (!t || !of.test(t.kv.texturescrollvar || '')) return null;
    const rate = n('texturescrollrate', 1), a = n('texturescrollangle', 0) * Math.PI / 180;
    return rate ? [rate * Math.cos(a), rate * Math.sin(a)] : null;
  }
  // Water shader settings. Colours are "{r g b}" (0-255) or "[r g b]" (0-1).
  function waterParams(kv) {
    const col = (v, d) => {
      if (!v) return d;
      const n = String(v).replace(/[{}[\]]/g, ' ').trim().split(/\s+/).map(Number);
      if (n.length < 3 || n.some((x) => !isFinite(x))) return d;
      return /\{/.test(v) ? n.slice(0, 3).map((x) => x / 255) : n.slice(0, 3);
    };
    const num = (k, d) => (kv[k] !== undefined && isFinite(+kv[k]) ? +kv[k] : d);
    return {
      fogColor: col(kv.$fogcolor, [0.2, 0.17, 0.06]), fogStart: num('$fogstart', 0), fogEnd: num('$fogend', 400),
      refract: num('$refractamount', 0.3), refractTint: col(kv.$refracttint, [1, 1, 1]),
      reflect: num('$reflectamount', 0.5), reflectTint: col(kv.$reflecttint, [1, 1, 1]),
      normal: kv.$normalmap ? norm(kv.$normalmap) : kv.$bumpmap ? norm(kv.$bumpmap) : null,
      bottom: kv.$bottommaterial ? norm(kv.$bottommaterial).replace(/\.vmt$/, '') : null,
      envmap: kv.$envmap && !/^env_cubemap$/i.test(kv.$envmap) ? norm(kv.$envmap) : null,
      scroll: kv.$bumptransform ? null : undefined,
    };
  }
  // the extra texture layers of a vmt: $detail and the second texture of WorldVertexTransition.
  // full: fill in Source's defaults; otherwise only what the keys set (for patch materials)
  // "4" or "[4 2]" (CS:GO: across and down; the older shaders take the first)
  const scaleOf = (v) => { const n = String(v ?? '').replace(/[[\]{}"]/g, ' ').trim().split(/[\s,]+/).map(Number); return v === undefined || !n.length || !n.every(Number.isFinite) ? undefined : version === 21 && n.length > 1 ? n.slice(0, 2) : n[0]; };
  function layers(kv, full) {
    const num = (k, d) => (kv[k] !== undefined && isFinite(+kv[k]) ? +kv[k] : full ? d : undefined);
    return { detail: kv.$detail ? norm(kv.$detail) : full ? null : undefined, detailScale: scaleOf(kv.$detailscale) ?? (full ? 4 : undefined),
      detailMode: num('$detailblendmode', 0), detailFactor: num('$detailblendfactor', 1),
      base2: kv.$basetexture2 ? norm(kv.$basetexture2) : full ? null : undefined };
  }
  function norm(t) { return t.toLowerCase().replace(/\\/g, '/').replace(/^\/+/, '').replace(/^materials\//, '').replace(/\.vtf$/, ''); }
  const texIndex = new Map();
  const missing = { models: new Set(), materials: new Set(), textures: new Set() };
  // a texture by material path, decoded once: {idx (-1 when missing or unreadable), w, h}
  async function loadTexture(path) {
    if (texIndex.has(path)) return texIndex.get(path);
    const inPak = pak.get(`materials/${path}.vtf`);
    const e = inPak || get(`materials/${path}.vtf`);
    const t = { idx: -1, w: 0, h: 0, cutout: false };
    if (e) {
      try {
        const bytes = await e.read();
        const most = inPak ? maxTex : extTex, img = (opts.packed && packedVtf(bytes, most)) || decodeVtf(bytes, most);
        if (img && !inPak) out.stats.extTextures++;
        // the size the map's texture coordinates were made for: hosted copies are shrunk and carry it in e.orig
        if (img) { t.idx = out.textures.length; out.textures.push(img); [t.w, t.h] = e.orig || slimmed(bytes) || [bytes[16] | (bytes[17] << 8), bytes[18] | (bytes[19] << 8)]; t.cutout = img.alpha && (img.mips ? img.cutout : cutoutAlpha(img)); }
      } catch (err) { /* unsupported format: fall back to colour */ }
    } else missing.textures.add(path);
    texIndex.set(path, t);
    return t;
  }
  // Water: the animated normal map as frames (every second one, at most 256 px), the map's baked cube map as six
  // faces for reflection, and the fog of the material seen from below ($bottommaterial).
  const waterTexCache = new Map();
  async function waterFrames(path) {
    if (waterTexCache.has(path)) return waterTexCache.get(path);
    let r = -1;
    const e = get(`materials/${path}.vtf`);
    if (e) {
      try {
        const bytes = await e.read();
        const first = decodeVtf(bytes, 256, 0);
        if (first) {
          const step = first.frames > 32 ? 2 : 1, n = Math.ceil(first.frames / step);
          const data = new Uint8Array(first.w * first.h * 4 * n);
          for (let f = 0; f < n; f++) { const img = f ? decodeVtf(bytes, 256, f * step) : first; if (img) data.set(img.data, f * first.w * first.h * 4); }
          r = out.waterTex.length; out.waterTex.push({ kind: 'frames', w: first.w, h: first.h, n, data });
        }
      } catch (err) { r = -1; }
    } else missing.textures.add(path);
    waterTexCache.set(path, r);
    return r;
  }
  async function cubeFaces(path) {
    if (waterTexCache.has('cube:' + path)) return waterTexCache.get('cube:' + path);
    let r = -1;
    const e = get(`materials/${path}.vtf`) || get(`materials/${path}.hdr.vtf`);
    if (e) {
      try {
        const bytes = await e.read();
        const faces = [];
        for (let f = 0; f < 6; f++) { const img = decodeVtf(bytes, 64, 0, f); if (img && img.faces >= 6) faces.push(img); }
        if (faces.length === 6) { r = out.waterTex.length; out.waterTex.push({ kind: 'cube', w: faces[0].w, h: faces[0].h, faces: faces.map((f) => f.data) }); }
      } catch (err) { r = -1; }
    }
    waterTexCache.set('cube:' + path, r);
    return r;
  }
  // the baked pictures of the surroundings, those of the high range first as the game takes them, in linear half floats
  const cubeCache = new Map(), has = (t) => t && (pak.get(`materials/${t}.vtf`) || get(`materials/${t}.vtf`));
  async function cubeTex(path) {
    path = path.replace(/\.hdr$/, '');
    if (cubeCache.has(path)) return cubeCache.get(path);
    let r = -1;
    for (const e of [has(path + '.hdr'), has(path)]) if (e && r < 0) {
      try {
        const levels = cubeLevels(await e.read());
        if (levels.length) { r = out.cubes.length; out.cubes.push(levels); }
      } catch (err) { /* the other one, or none */ }
    }
    cubeCache.set(path, r);
    return r;
  }
  // where the map's cube maps stand; the default one is for maps (or models) without any
  const cubeSpots = [], cubeAt = /^materials\/(maps\/.+\/c(-?\d+)_(-?\d+)_(-?\d+))(\.hdr)?\.vtf$/;
  let cubeDefault = null;
  for (const k of pak.keys()) {
    const m = cubeAt.exec(k), d = /^materials\/(maps\/.+\/cubemapdefault)(\.hdr)?\.vtf$/.exec(k);
    if (d) cubeDefault = d[1]; else if (m && !cubeSpots.some((c) => c.path === m[1])) cubeSpots.push({ path: m[1], at: [Number(m[2]), Number(m[3]), Number(m[4])] });
  }
  // a material's reflection with its pictures loaded; without one that says where it shines it stays dull
  async function envMaterial(r) {
    const e = r.env && envOf(r.env, r.shader, norm, version === 21); if (!e) return null;
    const near = e.cube === 'env_cubemap', cube = near ? -1 : await cubeTex(e.cube);
    if (near ? !cubeSpots.length && !cubeDefault : cube < 0) return null;
    const pic = async (t) => (has(t) ? (await loadTexture(t)).idx : -1), bump = e.bump ? await pic(e.bump) : -1, picture = e.picture ? await pic(e.picture) : -1, bump2 = e.bump2 && bump >= 0 ? await pic(e.bump2) : -1;
    if ((e.picture && picture < 0) || (bump < 0 && (e.mask === MASK.NORMAL || e.mask === MASK.NORMAL_INV))) return null;
    return { near, cube, bump: bump < 0 ? 0 : e.ss ? 2 : 1, normal: bump, normal2: bump2, mixes: e.mixes, picture, mask: e.mask, tint: e.tint, contrast: e.contrast, saturation: e.saturation, fresnel: e.fresnel, ranges: e.ranges, light: e.light, edge: e.edge, curve: e.curve };
  }
  async function waterMaterial(w) {
    const out2 = { ...w, normalTex: w.normal ? await waterFrames(w.normal) : -1, envTex: w.envmap ? await cubeFaces(w.envmap) : -1, under: null };
    if (w.bottom) {
      try { const b = await resolveMaterial(w.bottom); if (b && b.water) out2.under = { fogColor: b.water.fogColor, fogStart: b.water.fogStart, fogEnd: b.water.fogEnd, refractTint: b.water.refractTint }; } catch {}
    }
    delete out2.normal; delete out2.envmap; delete out2.bottom; delete out2.scroll;
    return out2;
  }
  async function materialFor(name, refl) {
    if (matCache.has(name)) return matCache.get(name);
    if (TOOLS_BLACK.test(name)) { const m = { color: [0, 0, 0], tex: -1, translucent: false, alphatest: false, kind: 0 }; matCache.set(name, m); return m; }
    let m = { color: refl.map((v) => Math.min(1, Math.max(0, v))), tex: -1, translucent: false, alphatest: false };
    try {
      let r = await resolveMaterial(name);
      if (!r && !name.startsWith('tools/') && !name.startsWith('maps/')) missing.materials.add(name);
      // without the game's files, water materials (water/…) still draw as water, with the shader's defaults
      if (!r && /(^|\/)water(\/|_)/.test(name.replace(/\.vmt$/, ''))) r = { ...layers({}, true), base: null, translucent: true, alphatest: false, water: waterParams({}), shader: 'water' };
      if (r) {
        m.translucent = r.translucent; m.alphatest = r.alphatest; m.additive = !!r.additive; m.unlit = !!r.unlit; m.nocull = !!r.nocull; m.nofog = !!r.nofog;
        // On brushes both colours count, taken as they are by the lightmapped shaders and as gamma ones by the others. On models
        // $color is the entity's render colour instead, so only $color2 is the material's (app.js modelTint).
        const both = [0, 1, 2].map((k) => (r.color1 ? r.color1[k] : 1) * (r.color2 ? r.color2[k] : 1));
        if (both.some((x) => x !== 1)) m.tint = both.map((x) => (/^(lightmapped|worldvertex|worldtwotexture)/.test(r.shader) || x > 1 ? x : Math.max(0, x) ** 2.2));
        if (r.color2) m.color2 = r.color2;
        if (r.tintMask >= 0 && (r.color2 || version === 21)) m.tintMask = r.tintMask;
        if (version === 21 && r.notint) m.notint = true;
        m.decalScale = r.decalScale ?? 1; if (r.alpha !== undefined && r.alpha < 1) { m.alpha = r.alpha; m.translucent = true; }
        if (r.water) { m.color = [0.16, 0.32, 0.42]; m.translucent = true; m.water = await waterMaterial(r.water); }
        if (r.scroll) m.scroll = r.scroll;
        if (r.refract) {
          const f = r.refract, has = (t) => t && (pak.get(`materials/${t}.vtf`) || get(`materials/${t}.vtf`));
          const nt = has(f.normal) ? await loadTexture(f.normal) : null, tt = has(f.tintTex) ? await loadTexture(f.tintTex) : null;
          // its tint picture is not here: a plain surface instead, or an ice floor would not be there at all
          if (tt || !f.tintTex) { m.refract = { amount: f.amount, tint: f.tint, blur: f.blur, fade: f.fade, normalTex: nt ? nt.idx : -1, tintTex: tt ? tt.idx : -1 }; m.translucent = true; }
        }
        if (r.base) {
          const t = await loadTexture(r.base);
          m.tex = t.idx; if (t.w) { m.tw = t.w; m.th = t.h; }
          // $translucent leaves, wheat, fences whose alpha is really on/off (or that are $alphatest too): drawn as
          // cut-outs that write depth. Blended faces are drawn a whole mesh at a time, not sorted face by face like
          // the game, so these showed what lies behind them (water through wheat, far leaves over near ones).
          const e = r.env && !r.water ? envOf(r.env, r.shader, norm, version === 21) : null;
          if (e && (e.mask === MASK.BASE_INV || e.mask === MASK.BASE_CURVE) && !e.phong) { m.opaque = true; if (!(m.alpha < 1)) m.translucent = false; } // its alpha says where it shines, not where it can be seen through
          if (m.translucent && !r.water && !(m.alpha < 1) && (m.alphatest || t.cutout)) { m.translucent = false; m.alphatest = true; }
        }
        if (m.tex >= 0 && r.glow && !m.unlit && !r.water) {
          const has = r.glow.mask && (pak.get(`materials/${r.glow.mask}.vtf`) || get(`materials/${r.glow.mask}.vtf`)), t = has ? await loadTexture(r.glow.mask) : null;
          if (!r.glow.mask || (t && t.idx >= 0)) { m.glow = { tint: r.glow.tint, mask: t ? t.idx : -1 }; m.translucent = false; } // its alpha is no opacity then
          else missing.textures.add(r.glow.mask);
        }
        if (m.tex >= 0 && r.mod2x) { m.mod2x = true; m.translucent = true; m.unlit = true; m.alphatest = false; }
        if (m.tex >= 0 && r.over && r.over.mode <= 1) { const t = await loadTexture(r.over.tex); if (t.idx >= 0) { m.over = t.idx; m.overMode = r.over.mode; } }
        if (m.tex >= 0 && m.additive && version === 21) { m.glare = { scroll: r.scroll, notint: !!r.notint }; if (r.second) { const t = await loadTexture(r.second.tex); if (t.idx >= 0) Object.assign(m.glare, { tex2: t.idx, scroll2: r.second.scroll }); } }
        if (m.tex >= 0 && !r.water && !m.additive) { const e = await envMaterial(r); if (e) m.env = e; }
        // extra layers draw only on top of a real base texture
        if (m.tex >= 0 && r.detail && r.detailMode <= 2 && r.detailFactor > 0) {
          const t = await loadTexture(r.detail);
          if (t.idx >= 0) Object.assign(m, { detail: t.idx, detailScale: r.detailScale, detailMode: r.detailMode, detailFactor: r.detailFactor, detailLinear: version === 21 });
        }
        if (m.tex >= 0 && r.base2 && r.shader === 'worldvertextransition') {
          const t = await loadTexture(r.base2);
          if (t.idx >= 0) m.tex2 = t.idx;
        }
      }
    } catch (err) { /* broken vmt: keep colour */ }
    if (m.tex < 0 && !m.water && !m.refract) {
      // no texture: what it is made of, for a drawn pattern in its place ($surfaceprop, then the texture's name)
      let sp = null; try { sp = await surfOfMaterial(name.replace(/\.vmt$/, '')); } catch {}
      m.kind = surfaceKind(((sp && sp.s1) || '') + ' ' + name, 0);
      if (!m.kind) { m.kind = 4; m.kindGuess = true; } // nothing to go by: plain concrete-like stains
    }
    matCache.set(name, m);
    return m;
  }

  // pattern kinds for untextured surfaces: 0 none, 1 wood, 2 brick, 3 metal, 4 concrete, 5 rock, 6 dirt, 7 grass, 8 tile
  function surfaceKind(s, fallback = 4) {
    s = s.toLowerCase();
    if (/^(tools|dev)\//.test(s.split(' ').pop()) || /nodraw|skybox|toolsblack/.test(s)) return 0;
    const K = [[1, /wood|plank|crate|lumber|barn|log/], [2, /brick/], [8, /tile|ceramic/], [7, /grass|foliage|moss/],
      [5, /rock|stone|cliff|boulder|cobble/], [6, /dirt|sand|gravel|mud|ground|soil|snow/],
      [3, /metal|steel|iron|chain|grate|pipe|vent|tin|rust|duct|roof/], [4, /concrete|plaster|cement|stucco|wall|floor/]];
    for (const [k, re] of K) if (re.test(s)) return k;
    return fallback;
  }
  // a material's $surfaceprop and $surfaceprop2 (patch materials inherit them from what they include)
  const surfCache = new Map();
  async function surfOfMaterial(name, depth = 0) {
    if (!name || depth > 5) return null;
    if (surfCache.has(name)) return surfCache.get(name);
    let r = null;
    try {
      const txt = await pakText(`materials/${name}.vmt`);
      const root = txt && parseKeyValues(txt).children[0];
      if (root) {
        const low = (v) => (v ? String(v).toLowerCase() : null);
        if (root.name === 'patch') {
          const inc = (root.kv.include || '').toLowerCase().replace(/\\/g, '/').replace(/^materials\//, '').replace(/\.vmt$/, '');
          const base = inc ? await surfOfMaterial(inc, depth + 1) : null;
          const ins = Object.assign({}, ...root.children.filter((c) => c.name === 'insert' || c.name === 'replace').map((c) => c.kv));
          r = { s1: low(ins.$surfaceprop) || (base && base.s1), s2: low(ins.$surfaceprop2) || (base && base.s2) };
        } else r = { s1: low(root.kv.$surfaceprop), s2: low(root.kv.$surfaceprop2) };
      }
    } catch (err) { r = null; }
    surfCache.set(name, r);
    return r;
  }
  async function assignSurfaces() {
    const all = out.brushes.concat(...out.bodies.map((b) => b.brushes));
    for (const b of all) {
      if (b.sideMats) {
        const surfs = [];
        for (const n of b.sideMats) { const r = await surfOfMaterial(n); surfs.push((r && r.s1) || null); }
        if (surfs.some((x) => x)) b.surfs = surfs;
        delete b.sideMats;
      }
    }
    if (out.terrain) {
      for (const [n, second] of out.terrain.mats) { const r = await surfOfMaterial(n); out.terrain.names.push((r && (second ? r.s2 || r.s1 : r.s1)) || null); }
      delete out.terrain.mats;
    }
    for (const w of out.water) delete w.sideMats;
  }

  {
    const names = [];
    for (let i = 0; i < tdL.len / 32; i++) names.push(texdata(i).name);
    for (const e of out.entities) if (e.cls === 'infodecal' && e.kv.texture) names.push(e.kv.texture);
    const ws = out.entities.find((e) => e.cls === 'worldspawn');
    if (ws && ws.kv.skyname) for (const sfx of ['rt', 'bk', 'lf', 'ft', 'up', 'dn']) names.push(`skybox/${ws.kv.skyname}${sfx}`);
    await warmMaterials(names);
  }

  // ---- collect visible faces
  const items = [], itemOfFace = new Map(), skyTris = [];
  // faces the leaves still list get drawn by the engine even when their material is nodraw (yellow)
  const lfL = lump(L.LEAFFACES), leafFaces = new Set();
  for (let k = 0; k < lfL.len / 2; k++) leafFaces.add(dv.getUint16(lfL.ofs + k * 2, true));
  // ---- areas: the engine only draws the area the camera is in and areas joined to it by areaportals
  // (jump maps seal each stage into its own area, so one stage never shows another)
  const aLeafs = lump(L.LEAFS), aLeafSize = aLeafs.ver === 0 ? 56 : 32, nLeafs = aLeafs.len / aLeafSize;
  const leafArea = new Int16Array(nLeafs);
  for (let i = 0; i < nLeafs; i++) leafArea[i] = dv.getInt16(aLeafs.ofs + i * aLeafSize + 6, true) & 0x1ff;
  const faceArea = new Int16Array(facesL.len / 56).fill(-1);
  for (let i = 0; i < nLeafs; i++) {
    const lo = aLeafs.ofs + i * aLeafSize, first = dv.getUint16(lo + 20, true), num = dv.getUint16(lo + 22, true);
    for (let k = first; k < first + num && k < lfL.len / 2; k++) {
      const fi = dv.getUint16(lfL.ofs + k * 2, true), a = leafArea[i];
      faceArea[fi] = faceArea[fi] === -1 || faceArea[fi] === a ? a : 0; // 0: in several areas, always drawn
    }
  }
  const areasL = lump(L.AREAS), apL = lump(L.AREAPORTALS), nAreas = areasL.len / 8;
  if (nAreas > 2) {
    const links = [];
    for (let a = 0; a < nAreas; a++) {
      const n = dv.getInt32(areasL.ofs + a * 8, true), first = dv.getInt32(areasL.ofs + a * 8 + 4, true), l = [];
      for (let k = first; k < first + n && k < apL.len / 12; k++) l.push(dv.getUint16(apL.ofs + k * 12 + 2, true));
      links.push(l);
    }
    const nodesA = lump(L.NODES), nn = nodesA.len / 32, nodes = new Int32Array(nn * 3);
    for (let i = 0; i < nn; i++) for (let k = 0; k < 3; k++) nodes[i * 3 + k] = dv.getInt32(nodesA.ofs + i * 32 + k * 4, true);
    const np = planesL.len / 20, planes = new Float32Array(np * 4);
    for (let i = 0; i < np; i++) for (let k = 0; k < 4; k++) planes[i * 4 + k] = dv.getFloat32(planesL.ofs + i * 20 + k * 4, true);
    out.areas = { links, nodes, planes, leafArea, head: model(0).head };
  }
  // ---- PVS: each leaf is in a cluster; the vis lump lists, per cluster, the clusters that may be seen from it.
  // Faces list the clusters of the leaves that hold them; a "signature" is one such list (triangles with the same
  // list are kept together, so the viewer shows them by ranges). Signature -1: always drawn.
  const leafCluster = new Int16Array(nLeafs);
  for (let i = 0; i < nLeafs; i++) leafCluster[i] = dv.getInt16(aLeafs.ofs + i * aLeafSize + 4, true);
  const visL = lump(L.VIS), sigOf = new Map(), sigList = [];
  const sigFor = (clusters) => {
    const u = [...new Set(clusters)].filter((c) => c >= 0).sort((a, b) => a - b);
    if (!u.length || !out.vis) return -1;
    const k = u.join(',');
    let id = sigOf.get(k);
    if (id === undefined) { id = sigList.length; sigOf.set(k, id); sigList.push(Int32Array.from(u)); }
    return id;
  };
  const faceClusters = new Map();
  if (visL.len >= 8) {
    const n = dv.getInt32(visL.ofs, true), ofs = new Int32Array(n);
    for (let c = 0; c < n; c++) ofs[c] = dv.getInt32(visL.ofs + 4 + c * 8, true);
    const nodesV = lump(L.NODES), nn = nodesV.len / 32, nodes = new Int32Array(nn * 3);
    for (let i = 0; i < nn; i++) for (let k = 0; k < 3; k++) nodes[i * 3 + k] = dv.getInt32(nodesV.ofs + i * 32 + k * 4, true);
    const np = planesL.len / 20, planes = new Float32Array(np * 4);
    for (let i = 0; i < np; i++) for (let k = 0; k < 4; k++) planes[i * 4 + k] = dv.getFloat32(planesL.ofs + i * 20 + k * 4, true);
    const leafBox = new Int16Array(nLeafs * 6);
    for (let i = 0; i < nLeafs; i++) for (let k = 0; k < 6; k++) leafBox[i * 6 + k] = dv.getInt16(aLeafs.ofs + i * aLeafSize + 8 + k * 2, true);
    out.vis = { n, ofs, data: u8.slice(visL.ofs, visL.ofs + visL.len), leafCluster, leafBox, tree: { nodes, planes, head: model(0).head }, sigs: sigList };
    for (let i = 0; i < nLeafs; i++) {
      const lo = aLeafs.ofs + i * aLeafSize, first = dv.getUint16(lo + 20, true), num = dv.getUint16(lo + 22, true);
      if (leafCluster[i] < 0) continue;
      for (let k = first; k < first + num && k < lfL.len / 2; k++) {
        const fi = dv.getUint16(lfL.ofs + k * 2, true);
        let l = faceClusters.get(fi);
        if (!l) faceClusters.set(fi, l = []);
        l.push(leafCluster[i]);
      }
    }
  }
  // clusters of the leaves a box touches (displacements are not in the leaf face lists; props without leaf lists)
  function boxClusters(mn, mx) {
    const V = out.vis, cl = [];
    for (let i = 0; i < nLeafs; i++) {
      if (V.leafCluster[i] < 0) continue;
      const b = i * 6;
      if (V.leafBox[b] > mx[0] + 1 || V.leafBox[b + 3] < mn[0] - 1 || V.leafBox[b + 1] > mx[1] + 1 || V.leafBox[b + 4] < mn[1] - 1 ||
        V.leafBox[b + 2] > mx[2] + 1 || V.leafBox[b + 5] < mn[2] - 1) continue;
      cl.push(V.leafCluster[i]);
    }
    return cl;
  }
  // area at a point, nudged a little to the front of a surface so walls and floors do not read as solid
  function areaAt(p, n) {
    if (!out.areas) return 0;
    const l = n ? Math.hypot(n[0], n[1], n[2]) : 0;
    if (l > 1e-6) for (const sg of [2, -2]) { const a = pointArea(out.areas, [0, 1, 2].map((k) => p[k] + n[k] / l * sg)); if (a) return a; }
    return pointArea(out.areas, p);
  }
  const NODRAW_MAT = { color: [1, 0.85, 0.1], tex: -1, translucent: false, alphatest: false, nodraw: true };
  for (let mi = 0; mi < nModels; mi++) {
    const ent = mi === 0 ? { cls: 'worldspawn', kv: {}, origin: [0, 0, 0], body: -1 } : modelEnt.get(mi);
    if (!ent || RENDER_SKIP_CLASS.test(ent.cls) || ent.kv.rendermode === '10') continue;
    const m = model(mi);
    for (let fi = m.ff; fi < m.ff + m.nf; fi++) {
      const f = face(fi);
      if (f.ti < 0) continue;
      const ti = texinfo(f.ti);
      const td = texdata(ti.td);
      const nodraw = mi === 0 && f.disp < 0 && leafFaces.has(fi) && ((ti.flags & 0x80) || td.name === 'tools/toolsnodraw') && !(ti.flags & 0x6);
      if (mi === 0 && f.disp < 0 && (ti.flags & 0x6)) {
        // sky faces show the skybox and hide everything behind them (jump maps box each stage in sky)
        const p0 = [], ring = [];
        for (let k = f.fe; k < f.fe + f.ne; k++) {
          const se = surfedge(k), vi = se >= 0 ? edgeV(se, 0) : edgeV(-se, 1);
          ring.push(verts[vi * 3], verts[vi * 3 + 1], verts[vi * 3 + 2]);
        }
        // wind each triangle to face the open side (the face's plane normal), so the walls only block from inside
        const fo = facesL.ofs + fi * 56, pn = planeN(dv.getUint16(fo, true)), sg = u8[fo + 2] ? -1 : 1;
        const P = (k) => ring.slice(k * 3, k * 3 + 3);
        for (let k = 1; k + 1 < ring.length / 3; k++) {
          const a = P(0), b = P(k), c = P(k + 1);
          const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
          const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
          p0.push(...(sg * (cr[0] * pn[0] + cr[1] * pn[1] + cr[2] * pn[2]) >= 0 ? [...a, ...b, ...c] : [...a, ...c, ...b]));
        }
        skyTris.push(...p0);
        continue;
      }
      if (!nodraw && (ti.flags & SURF_SKIP)) continue;
      // tool textures are not drawn, except toolsblack: the game paints it plain black (dark doorways, void walls)
      if (!nodraw && td.name.startsWith('tools/') && !TOOLS_BLACK.test(td.name)) continue;
      const poly = [];
      for (let k = f.fe; k < f.fe + f.ne; k++) {
        const se = surfedge(k);
        const vi = se >= 0 ? edgeV(se, 0) : edgeV(-se, 1);
        poly.push([verts[vi * 3], verts[vi * 3 + 1], verts[vi * 3 + 2]]);
      }
      let own = ti; if (mi && ent.turn) { const T = (q) => turned(ent.turn, q); poly.forEach((q, k) => { poly[k] = T(q); }); own = { ...ti }; for (const k of ['tv', 'lv']) own[k] = ti[k].map((v) => [...T(v), v[3]]); }
      if (!nodraw) itemOfFace.set(fi, items.length);
      let area = 0;
      if (out.areas) {
        if (mi === 0 && f.disp >= 0) { // displacements are not in the leaf face lists either: the area over the base face's middle
          const c = [0, 1, 2].map((k) => poly.reduce((a, q) => a + q[k], 0) / poly.length);
          area = areaAt(c, cross3(sub3(poly[1], poly[0]), sub3(poly[2], poly[0])));
        } else if (mi === 0) area = Math.max(0, faceArea[fi]);
        else { // brush entities are not in the leaf lists: use the area just in front of the face's middle
          const c = [0, 1, 2].map((k) => poly.reduce((a, q) => a + q[k], 0) / poly.length + ent.origin[k]);
          area = areaAt(c, cross3(sub3(poly[1], poly[0]), sub3(poly[2], poly[0])));
        }
      }
      // world faces: the clusters of their leaves (displacements: worked out from their box once built)
      const sig = mi === 0 && out.vis && f.disp < 0 ? sigFor(faceClusters.get(fi) || []) : -1;
      items.push({ f, ti: own, td, poly, origin: ent.origin, body: ent.body, nodraw, area, sig, world: mi === 0 });
    }
  }
  if (skyTris.length) out.skyFaces = new Float32Array(skyTris);
  onProgress(0.15);

  // ---- lightmap atlas (shelf packing with a 1 luxel border)
  const lit = (f) => f.lofs >= 0 && f.style0 !== 255 && lightL.len > 0;
  let ATW = 2048;
  const pack = (W) => {
    let x = 0, y = 0, rowh = 0;
    const pos = items.map((it) => {
      if (!lit(it.f)) return null;
      const bw = it.f.lsize[0] + 3, bh = it.f.lsize[1] + 3;
      if (x + bw > W) { x = 0; y += rowh; rowh = 0; }
      const p = [x, y]; x += bw; rowh = Math.max(rowh, bh);
      return p;
    });
    return { pos, h: y + rowh + 8 };
  };
  let packed = pack(ATW);
  if (packed.h > 4096) { ATW = 4096; packed = pack(ATW); }
  const ATH = Math.min(8192, 1 << Math.ceil(Math.log2(Math.max(packed.h, 8))));
  const atlas = new Uint8Array(ATW * ATH * 4);
  const enc = new Uint8Array(4096);
  // encode linear light L as (L/4)^(1/2.2); decode in the shader
  const lightToByte = (v) => Math.round(Math.pow(Math.min(1, v / 4), 1 / 2.2) * 255);
  const fullbright = lightToByte(1);
  for (let y = ATH - 6; y < ATH; y++) for (let x = ATW - 6; x < ATW; x++) atlas.set([fullbright, fullbright, fullbright, 255], (y * ATW + x) * 4);
  const lofs0 = lightL.ofs;
  const exps = new Float32Array(256);
  for (let i = 0; i < 256; i++) exps[i] = Math.pow(2, (i << 24 >> 24)) / 255;
  // CS:GO's maps made for drawn shadows (map flags, lump 59): after a face's light four bytes a dot, the first how much sun is in it (sunshadow.js)
  // The flags are not in our smaller copies of the maps, so it is read off how far the faces' light lies apart.
  let sunny = false;
  if (version === 21) {
    const F = items.filter((it) => it.ti && it.f.lofs >= 0 && it.f.style0 !== 255 && it.f.lsize[0] >= 0).map((it) => [it.f.lofs, (it.f.lsize[0] + 1) * (it.f.lsize[1] + 1), it.ti.flags & 0x800 ? 4 : 1, it.f.styles]).sort((a, b) => a[0] - b[0]);
    let yes = 0, all = 0; for (let i = 1; i < F.length && all < 400; i++) { const [o, n, k, s] = F[i - 1], gap = F[i][0] - o; if (gap <= 0) continue; all++; if (gap === (n * k * 4 + 4) * s + n * 4 * s) yes++; }
    sunny = yes > all * 0.6;
  }
  out.sunny = sunny;
  // How much sun the map's light really has, against what its light_environment says (0.85 to 1 of it), and how light the shade is: read off
  // dots of one face three apart, one in full sun and one in none. A few per cent wrong, and taking the sun out leaves the shade without its red.
  if (sunny && sunOf(out.sun)) {
    const c = sunOf(out.sun), y = out.sun.yaw * Math.PI / 180, q = out.sun.pitch * Math.PI / 180, to = out.sunTo = [-Math.cos(y) * Math.cos(q), -Math.sin(y) * Math.cos(q), -Math.sin(q)], K = [[], [], []], D = [[], [], []], pls = lump(L.PLANES);
    for (const it of items) {
      const f = it.f; if (!it.ti || f.disp >= 0 || f.lofs < 0 || f.styles !== 1 || f.style0 !== 0) continue;
      const w = f.lsize[0] + 1, h = f.lsize[1] + 1, po = pls.ofs + f.pl * 20, d = Math.abs([0, 1, 2].reduce((s, k) => s + dv.getFloat32(po + k * 4, true) * to[k], 0)); if (d < 0.3 || w < 4 || w * h < 30) continue;
      const lo = lightL.ofs + f.lofs, so = lo + w * h * 4 * (it.ti.flags & 0x800 ? 4 : 1), full = d * (1 + d) / 2 * 255, val = (k, ch) => u8[lo + k * 4 + ch] * Math.pow(2, u8[lo + k * 4 + 3] << 24 >> 24) / 255;
      for (let yy = 0; yy < h; yy++) for (let xx = 0; xx + 3 < w; xx++) {
        const k = yy * w + xx, a = u8[so + k * 4] / full, z = u8[so + (k + 3) * 4] / full; if (Math.abs(a - z) < 0.9) continue;
        const hi = a > z ? k : k + 3, dark = a > z ? k + 3 : k; for (let ch = 0; ch < 3; ch++) { const v = val(dark, ch); K[ch].push((val(hi, ch) - v) / (c[ch] * d * Math.abs(a - z))); D[ch].push(v); }
      }
      if (K[0].length > 4000) break;
    }
    const mid = (l) => l.sort((a, b) => a - b)[l.length >> 1], n = K[0].length; out.sunCol = c.map((x, ch) => x * (n >= 100 ? Math.min(1.15, Math.max(0.75, mid(K[ch]))) : 0.93)); out.sunDark = n >= 100 ? D.map((l) => mid(l) * 0.7) : [0.08, 0.09, 0.11];
  }
  items.forEach((it, i) => {
    const p = packed.pos[i];
    if (!p) return;
    const w = it.f.lsize[0] + 1, h = it.f.lsize[1] + 1, sunAt = sunny && it.ti ? lofs0 + it.f.lofs + w * h * 4 * (it.ti.flags & 0x800 ? 4 : 1) * it.f.styles : -1;
    for (let yy = -1; yy <= h; yy++) for (let xx = -1; xx <= w; xx++) {
      const sx = Math.min(w - 1, Math.max(0, xx)), sy = Math.min(h - 1, Math.max(0, yy));
      const o = lofs0 + it.f.lofs + (sy * w + sx) * 4;
      if (o + 4 > lofs0 + lightL.len) continue;
      const e = exps[u8[o + 3]];
      const a = ((p[1] + 1 + yy) * ATW + (p[0] + 1 + xx)) * 4;
      atlas[a] = lightToByte(u8[o] * e); atlas[a + 1] = lightToByte(u8[o + 1] * e); atlas[a + 2] = lightToByte(u8[o + 2] * e); atlas[a + 3] = sunAt < 0 ? 255 : Math.min(254, u8[sunAt + (sy * w + sx) * 4]); // 255: not known
    }
  });
  out.lightmap = { w: ATW, h: ATH, data: atlas };
  onProgress(0.3);

  // ---- displacement data
  const diL = lump(L.DISPINFO), dvL = lump(L.DISPVERTS);
  const dispInfo = (i) => {
    const o = diL.ofs + i * 176;
    return { start: [dv.getFloat32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true)], vstart: dv.getInt32(o + 12, true), power: dv.getInt32(o + 20, true), flags: dv.getInt32(o + 24, true) < 0 ? dv.getInt32(o + 24, true) & 0xe : 0 }; // minTess, or with its top bit what does not collide with it: 2 loose things, 4 players, 8 rays
  };
  // [dir x, y, z, distance, alpha 0..255 (the second texture's share in WorldVertexTransition)]
  const dispVert = (i) => { const o = dvL.ofs + i * 20; return [dv.getFloat32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true), dv.getFloat32(o + 12, true), dv.getFloat32(o + 16, true)]; };

  // ---- build per-material geometry
  const groups = new Map();
  const dispColl = [], dispMat = [], dispFlags = []; // dispMat: per collision triangle [material, second-texture side]
  const bmin = [Infinity, Infinity, Infinity], bmax = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < items.length; i++) {
    if (i % 400 === 0) onProgress(0.3 + 0.6 * i / items.length);
    const it = items[i];
    const { f, ti, td, poly, origin } = it;
    const mat = it.nodraw ? NODRAW_MAT : await materialFor(td.name, td.refl);
    if (it.nodraw) out.stats.nodrawFaces++;
    const gkey = it.body + '|' + it.area + '|' + (it.nodraw ? '#nodraw' : td.name);
    let g = groups.get(gkey);
    if (!g) { g = { name: it.nodraw ? 'NODRAW' : td.name, body: it.body, area: it.area, mat, pos: [], uv: [], uv2: [], nrm: [], bl: [], sig: [] }; groups.set(gkey, g); }
    let sig = it.sig;
    const tw = Math.max(td.w, 1), th = Math.max(td.h, 1);
    const p = packed.pos[i];
    const uvs = (q) => [(dot3(q, ti.tv[0]) + ti.tv[0][3]) / tw, (dot3(q, ti.tv[1]) + ti.tv[1][3]) / th];
    // lm: luxel coords given directly (displacements), else projected from the flat position q
    const lmuv = (q, lm) => {
      if (!p) return [(ATW - 3) / ATW, (ATH - 3) / ATH];
      const s = lm ? lm[0] : dot3(q, ti.lv[0]) + ti.lv[0][3] - f.lmin[0];
      const t = lm ? lm[1] : dot3(q, ti.lv[1]) + ti.lv[1][3] - f.lmin[1];
      return [(p[0] + 1 + Math.min(Math.max(s, 0), f.lsize[0]) + 0.5) / ATW, (p[1] + 1 + Math.min(Math.max(t, 0), f.lsize[1]) + 0.5) / ATH];
    };
    const emit = (a, b, c, fa, fb, fc, la, lb, lc, ba = 0, bb = 0, bc = 0) => { // a,b,c world positions; fa.. flat positions used for texture/lightmap coords
      const n = cross3(sub3(b, a), sub3(c, a));
      const l = Math.hypot(n[0], n[1], n[2]);
      if (l < 1e-6) return;
      if (g.mat.tex2 !== undefined) g.bl.push(ba, bb, bc);
      g.sig.push(sig);
      for (const [q, fq, lq] of [[a, fa, la], [b, fb, lb], [c, fc, lc]]) {
        const w = [q[0] + origin[0], q[1] + origin[1], q[2] + origin[2]];
        g.pos.push(w[0], w[1], w[2]); g.nrm.push(n[0] / l, n[1] / l, n[2] / l);
        const t = uvs(fq), lm = lmuv(fq, lq);
        g.uv.push(t[0], t[1]); g.uv2.push(lm[0], lm[1]);
        for (let k = 0; k < 3; k++) { if (w[k] < bmin[k]) bmin[k] = w[k]; if (w[k] > bmax[k]) bmax[k] = w[k]; }
      }
    };
    if (f.disp >= 0 && diL.len && poly.length === 4) {
      out.stats.displacements++;
      const di = dispInfo(f.disp);
      const size = (1 << di.power) + 1;
      let best = 0, bd = Infinity;
      poly.forEach((q, k) => { const d = Math.hypot(...sub3(q, di.start)); if (d < bd) { bd = d; best = k; } });
      const c = [0, 1, 2, 3].map((k) => poly[(best + k) % 4]);
      // the lightmap of a displacement is laid on its grid, not projected: the start corner is
      // luxel (0,0), the start->next-corner edge runs along t and the start->previous-corner edge along s
      const flat = [], pts = [], lms = [], bls = [];
      for (let r = 0; r < size; r++) {
        const t = r / (size - 1);
        const left = lerp3(c[0], c[1], t), right = lerp3(c[3], c[2], t);
        for (let col = 0; col < size; col++) {
          const q = lerp3(left, right, col / (size - 1));
          const v = dispVert(di.vstart + r * size + col);
          flat.push(q); bls.push(Math.min(1, Math.max(0, v[4] / 255))); lms.push([col / (size - 1) * f.lsize[0], t * f.lsize[1]]);
          pts.push([q[0] + v[0] * v[3], q[1] + v[1] * v[3], q[2] + v[2] * v[3]]);
        }
      }
      it.disp = { c, size, pts }; // overlays find their luxels and height on this grid
      if (it.world && out.vis) {
        const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
        for (const q of pts) for (let k = 0; k < 3; k++) { if (q[k] < mn[k]) mn[k] = q[k]; if (q[k] > mx[k]) mx[k] = q[k]; }
        sig = sigFor(boxClusters(mn, mx));
      }
      const fn = cross3(sub3(c[1], c[0]), sub3(c[2], c[0]));
      const faceN = cross3(sub3(poly[1], poly[0]), sub3(poly[2], poly[0]));
      const flip = dot3(fn, faceN) < 0;
      for (let r = 0; r < size - 1; r++) for (let col = 0; col < size - 1; col++) {
        const A = r * size + col, B = (r + 1) * size + col, C = (r + 1) * size + col + 1, D = r * size + col + 1;
        const tris = (r + col) % 2 === 0 ? [[A, C, B], [A, D, C]] : [[A, D, B], [B, D, C]];
        for (const [x, y, z] of tris) {
          const [p1, p2] = flip ? [y, z] : [z, y];
          emit(pts[x], pts[p2], pts[p1], flat[x], flat[p2], flat[p1], lms[x], lms[p2], lms[p1], bls[x], bls[p2], bls[p1]);
          // displacements collide by their own surface (the brush under them does not follow the terrain)
          if (it.body < 0 && !(ti.flags & 0x80)) {
            for (const q of [pts[x], pts[p2], pts[p1]]) dispColl.push(q[0] + origin[0], q[1] + origin[1], q[2] + origin[2]);
            // its floor material: $surfaceprop2 where the second texture is blended in more than halfway (like the game)
            dispFlags.push(di.flags);
            dispMat.push([td.name, bls[x] + bls[p2] + bls[p1] > 1.5]);
          }
        }
      }
    } else {
      out.stats.faces++;
      // Source windings are clockwise from the front; emit counter-clockwise triangles
      for (let k = 1; k < poly.length - 1; k++) emit(poly[0], poly[k + 1], poly[k], poly[0], poly[k + 1], poly[k]);
    }
  }
  try { await buildDecals(); } catch (err) { out.stats.warnings.push('overlays: ' + err.message); }
  try { await loadSky(); } catch (err) { out.stats.warnings.push('sky: ' + err.message); }
  for (const g of groups.values()) {
    if (g.decal) faceNormals(g);
    // overlays and decals: the clusters each triangle touches, so PVS hides them with the faces they lie on
    if (g.decal && out.vis) {
      g.sig = [];
      for (let i = 0; i < g.pos.length; i += 9) {
        const mn = [0, 1, 2].map((k) => Math.min(g.pos[i + k], g.pos[i + 3 + k], g.pos[i + 6 + k]) - 2);
        const mx = [0, 1, 2].map((k) => Math.max(g.pos[i + k], g.pos[i + 3 + k], g.pos[i + 6 + k]) + 2);
        g.sig.push(sigFor(boxClusters(mn, mx)));
      }
    }
    const done = { name: g.name, mat: g.mat, positions: new Float32Array(g.pos), normals: new Float32Array(g.nrm),
      uvs: new Float32Array(g.uv), uv2s: new Float32Array(g.uv2), blends: g.mat.tex2 !== undefined ? new Float32Array(g.bl) : null, decal: !!g.decal, over: g.over || 0, area: g.area || 0,
      sigs: g.sig && g.sig.length === g.pos.length / 9 && g.sig.some((x) => x >= 0) ? Int32Array.from(g.sig) : null }; // per triangle
    (g.body >= 0 ? out.bodies[g.body].groups : out.groups).push(done);
  }
  out.stats.textures = out.textures.length;
  // 3D skybox: the room around sky_camera, drawn scaled up behind the map (as seen from the camera's place in it)
  const sc = out.entities.find((e) => e.cls === 'sky_camera');
  if (sc && out.areas) {
    const area = pointArea(out.areas, sc.origin);
    if (area > 0) out.skyCamera = { origin: sc.origin, scale: Number(sc.kv.scale) || 16, area };
  }
  out.bounds = { min: bmin, max: bmax };
  onProgress(0.92);

  // ---- collision brushes per model (walk the BSP tree to find each model's leaves)
  const nodesL = lump(L.NODES), leafsL = lump(L.LEAFS), lbL = lump(L.LEAFBRUSH), brL = lump(L.BRUSHES), bsL = lump(L.BRUSHSIDES);
  const leafSize = leafsL.ver === 0 ? 56 : 32;
  const brushesOfModel = (head) => {
    const set = new Set();
    const stack = [head];
    while (stack.length) {
      const n = stack.pop();
      if (n < 0) {
        const lo = leafsL.ofs + (-1 - n) * leafSize;
        const first = dv.getUint16(lo + 24, true), num = dv.getUint16(lo + 26, true);
        for (let k = 0; k < num; k++) set.add(dv.getUint16(lbL.ofs + (first + k) * 2, true));
      } else {
        const o = nodesL.ofs + n * 32;
        stack.push(dv.getInt32(o + 4, true), dv.getInt32(o + 8, true));
      }
    }
    return set;
  };
  const brushPlanes = (bi, origin, turn = null) => {
    if (turn) { const b = brushPlanes(bi, [0, 0, 0]); if (!b) return null; b.planes = b.planes.map(({ n, d }) => { const w = turned(turn, n); return { n: w, d: d + dot3(w, origin) }; }); const c = []; for (let i = 0; i < 8; i++) c.push(turned(turn, [0, 1, 2].map((k) => (i >> k & 1 ? b.max[k] : b.min[k]))).map((x, k) => x + origin[k])); b.min = [0, 1, 2].map((k) => Math.min(...c.map((q) => q[k]))); b.max = [0, 1, 2].map((k) => Math.max(...c.map((q) => q[k]))); return b; }
    const o = brL.ofs + bi * 12;
    const first = dv.getInt32(o, true), num = dv.getInt32(o + 4, true);
    const planes = [], sideMats = [];
    const mn = [-Infinity, -Infinity, -Infinity], mx = [Infinity, Infinity, Infinity];
    for (let k = 0; k < num; k++) {
      const pn = dv.getUint16(bsL.ofs + (first + k) * 8, true), sti = dv.getInt16(bsL.ofs + (first + k) * 8 + 2, true);
      const n = planeN(pn), d = planeD(pn) + dot3(n, origin);
      planes.push({ n, d });
      sideMats.push(sti >= 0 ? texdata(texinfo(sti).td).name : '');
      for (let a = 0; a < 3; a++) {
        if (n[a] === 1 && n[(a + 1) % 3] === 0 && n[(a + 2) % 3] === 0) mx[a] = Math.min(mx[a], d);
        if (n[a] === -1 && n[(a + 1) % 3] === 0 && n[(a + 2) % 3] === 0) mn[a] = Math.max(mn[a], -d);
      }
    }
    if (!isFinite(mn[0] + mn[1] + mn[2] + mx[0] + mx[1] + mx[2])) return null;
    return { planes, min: mn, max: mx, sideMats };
  };
  const contents = (bi) => dv.getInt32(brL.ofs + bi * 12 + 8, true);
  if (brL.len && nodesL.len) {
    for (let mi = 0; mi < nModels; mi++) {
      const ent = mi === 0 ? { cls: 'worldspawn', kv: {}, origin: [0, 0, 0], body: -1 } : modelEnt.get(mi);
      if (!ent) continue;
      const body = ent.body >= 0 ? out.bodies[ent.body] : null;
      const trigger = body && (body.kind === 'trigger' || body.kind === 'teamwall'); // keep every brush, whatever its contents
      if (!body && !isSolidEntity(ent.cls, ent.kv)) continue;
      for (const bi of brushesOfModel(model(mi).head)) {
        if (mi === 0 && (contents(bi) & 0x30)) { const wb = brushPlanes(bi, ent.origin); if (wb) out.water.push(wb); } // water / slime
        if (!trigger && !(contents(bi) & MASK_PLAYERSOLID)) continue;
        const b = brushPlanes(bi, ent.origin, ent.turn);
        if (!b) continue;
        // terrain needs no exception: vbsp leaves the brush a displacement was made on out of the file, so every brush
        // here collides in the game too (up to v1.15.4 those touching terrain were dropped, floors among them)
        const cb = contents(bi);
        if (!(cb & 0x1) && (cb & 0x10000)) b.k = 'clip'; // player clip: blocks players, never drawn
        if (cb & 0x20000000) b.ladder = true; // CONTENTS_LADDER
        if (b.sideMats.some((m) => /toolsskybox/i.test(m))) b.sky = true;
        if (!(cb & 0x1) && (cb & 0xa)) b.clear = true; // window, grate: seen through
        (body ? body.brushes : out.brushes).push(b);
      }
    }
  }
  if (dispMat.length) { // the ground: numbers only (terrain.js); mats: the materials, names comes from them (assignSurfaces)
    const mats = new Map(), surf = new Uint16Array(dispMat.length);
    dispMat.forEach((m, i) => { const k = m[0] + '|' + m[1]; if (!mats.has(k)) mats.set(k, [mats.size, m]); surf[i] = mats.get(k)[0]; });
    out.terrain = { tris: new Float32Array(dispColl), flags: Uint8Array.from(dispFlags), surf, names: [], at: out.brushes.length, mats: [...mats.values()].map((x) => x[1]) };
  }
  for (const b of out.bodies) {
    b.min = [Infinity, Infinity, Infinity]; b.max = [-Infinity, -Infinity, -Infinity];
    for (const br of b.brushes) for (let k = 0; k < 3; k++) { b.min[k] = Math.min(b.min[k], br.min[k]); b.max[k] = Math.max(b.max[k], br.max[k]); }
    if (!b.brushes.length) { b.min = [0, 0, 0]; b.max = [0, 0, 0]; }
  }
  out.stats.brushes = out.brushes.length + (out.terrain ? out.terrain.surf.length : 0);

  // ---- static props (game lump "sprp")
  const gl = lump(35);
  if (gl.len >= 4) {
    const n = dv.getInt32(gl.ofs, true);
    for (let k = 0; k < n; k++) {
      const o = gl.ofs + 4 + k * 16;
      if (dv.getInt32(o, true) !== 0x73707270) continue; // 'sprp'
      const flags = dv.getUint16(o + 4, true), ver = dv.getUint16(o + 6, true), fofs = dv.getInt32(o + 8, true), flen = dv.getInt32(o + 12, true);
      try {
        if ((flags & 1) || isValveLzma(u8, fofs)) {
          const data = decodeValveLzma(u8, fofs); // compressed game lump: flen is the unpacked size
          readStaticProps(new DataView(data.buffer, data.byteOffset, data.byteLength), data, 0, data.byteLength, ver, out);
        } else readStaticProps(dv, u8, fofs, flen, ver, out);
      } catch (err) { out.props = out.props.filter((p) => !p.isStatic); out.stats.warnings.push('static props: ' + err.message); }
    }
  }

  // ---- models from the pakfile
  const modelCache = new Map(), phyOf = new Map(), massOf = new Map(), noPhy = new Set(); // model index → convex hulls of its .phy (collision only, stays in the worker)
  // read the files of the next few models while one is parsed (content read over the network arrives in parallel)
  // an item's own model is taken only when all of it is there, like the game does
  for (const p of out.props) if (p.item && p.model !== p.fallback) { const b = modelBase(p.model); if (!get(b + '.mdl') || !get(b + '.vvd') || !get(b + '.dx90.vtx')) p.model = p.fallback; }
  const modelNames = [...new Set(out.props.map((p) => p.model))];
  await warmModels(modelNames);
  const ahead = new Map();
  const modelFiles = (name) => {
    const base = modelBase(name);
    const es = [get(base + '.mdl'), get(base + '.vvd'), get(base + '.dx90.vtx') || get(base + '.vtx') || get(base + '.dx80.vtx'), get(base + '.phy'), get(base + '.ani')];
    if (!es[0] || !es[1] || !es[2]) return Promise.resolve(null);
    return Promise.all(es.map((e) => (e ? (e.view ? e.view() : e.read()).catch(() => null) : null)));
  };
  const readModel = (name) => {
    const i = modelNames.indexOf(name);
    for (let k = i; k < Math.min(modelNames.length, i + 16); k++) if (!ahead.has(modelNames[k])) ahead.set(modelNames[k], modelFiles(modelNames[k]));
    const r = ahead.get(name); ahead.delete(name);
    return r;
  };
  for (const p of out.props) {
    if (!modelCache.has(p.model)) {
      let idx = -1;
      const files = await readModel(p.model);
      if (files && files[0] && files[1] && files[2]) {
        try {
          const m = parseModel(files[0], files[1], files[2], 0, null, files[4] || null);
          const materials = [];
          for (const t of m.textures) {
            let mat = null;
            for (const cd of m.cdtextures.length ? m.cdtextures : ['']) {
              const name = (cd + t).replace(/^\/+/, '');
              if (get(`materials/${name}.vmt`)) { mat = await materialFor(name, [0.5, 0.5, 0.5]); break; }
            }
            materials.push(mat || { color: [0.35, 0.35, 0.35], tex: -1, translucent: false, alphatest: false });
          }
          if (!materials.some((q) => q.over !== undefined)) for (const me of m.meshes) delete me.uv2s;
          idx = out.models.length;
          if (files[3]) { try { const ph = parsePhy(files[3]); if (ph) { phyOf.set(idx, ph.hulls); massOf.set(idx, ph.mass); } } catch (err) { /* box fallback */ } }
          else noPhy.add(idx); // the game gives such a prop no collision at all (rails, decorations)
          out.models.push({ name: p.model, meshes: m.meshes, skins: m.skins, materials, surf: m.surfaceprop, surfKind: surfaceKind(String(m.surfaceprop || '') + ' ' + p.model, 0), hullMin: m.hullMin, hullMax: m.hullMax, propData: m.propData, illum: m.illum, anim: m.anim, checksum: m.checksum });
        } catch (err) { idx = -1; }
      }
      modelCache.set(p.model, idx);
    }
    p.modelIndex = modelCache.get(p.model);
    if (p.modelIndex < 0) { out.stats.missingModels++; missing.models.add(p.model); }
  }
  // baked per-vertex lighting of static props (sp_<index>.vhv in the pakfile, written by vrad): used instead of
  // the ambient cube when it matches the model (checksum) and its meshes
  const sun = out.sunCol || (version === 21 ? sunOf(out.sun) : null);
  const own = sun && ext && ext.get(`sun/${(opts.name || '').toLowerCase().replace(/\.bsp$/, '')}.bin`), suns = own ? await own.read().then(sunFile).catch(() => null) : null;
  for (const p of out.props) {
    if (!p.isStatic || p.modelIndex < 0) continue;
    const e = (hdr && pak.get(`sp_hdr_${p.spIndex}.vhv`)) || pak.get(`sp_${p.spIndex}.vhv`) || pak.get(`sp_hdr_${p.spIndex}.vhv`); // CS:GO only has the HDR one
    if (!e) continue;
    try { p.vlight = vertexLighting(await e.view(), out.models[p.modelIndex], sun, suns && suns.get(p.spIndex)); } catch (err) { p.vlight = null; }
    if (p.vlight && p.vlight[0] && p.vlight[0].sun) { p.vsun = p.vlight.map((c) => { const q = c.sun; delete c.sun; return q; }); if (!suns && !p.vsun.some((q) => q.some((x) => x))) delete p.vsun; }
    if (p.vlight) out.stats.bakedProps = (out.stats.bakedProps || 0) + 1;
  }
  // solid static props block the player with their (rotated) hull box
  for (const p of out.props) {
    if (!p.isStatic || !p.solid || p.modelIndex < 0) continue;
    const m = out.models[p.modelIndex];
    const size = p.scale || 1, R = angleMatrix(p.angles), RS = R.map((x) => x * size); // a scaled prop's hulls: taken to grow with it (not in public code)
    if (p.solid === 6 && noPhy.has(p.modelIndex)) continue;
    const hulls = p.solid === 6 && phyOf.get(p.modelIndex);
    if (hulls) {
      // the model's own collision hulls, like the game (a doorframe stays open in the middle)
      const xf = (q) => [0, 1, 2].map((k) => RS[k * 3] * q[0] + RS[k * 3 + 1] * q[1] + RS[k * 3 + 2] * q[2] + p.origin[k]);
      for (const h of hulls) {
        const pts = h.points.map(xf);
        const min = [0, 1, 2].map((k) => Math.min(...pts.map((q) => q[k]))), max = [0, 1, 2].map((k) => Math.max(...pts.map((q) => q[k])));
        const planes = h.planes.map(({ n, d }) => {
          const nn = [0, 1, 2].map((k) => R[k * 3] * n[0] + R[k * 3 + 1] * n[1] + R[k * 3 + 2] * n[2]);
          return { n: nn, d: d * size + nn[0] * p.origin[0] + nn[1] * p.origin[1] + nn[2] * p.origin[2] };
        });
        // axial bevels keep the box test tight on rotated hulls
        for (let k = 0; k < 3; k++) {
          const a = [0, 0, 0]; a[k] = 1; planes.push({ n: a, d: max[k] });
          const b = [0, 0, 0]; b[k] = -1; planes.push({ n: b, d: -min[k] });
        }
        out.brushes.push({ min, max, planes, prop: p.model, surf: m.surf || null });
        out.stats.phyHulls++;
      }
      continue;
    }
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < 8; i++) {
      const q = [i & 1 ? m.hullMax[0] : m.hullMin[0], i & 2 ? m.hullMax[1] : m.hullMin[1], i & 4 ? m.hullMax[2] : m.hullMin[2]];
      for (let k = 0; k < 3; k++) {
        const w = RS[k * 3] * q[0] + RS[k * 3 + 1] * q[1] + RS[k * 3 + 2] * q[2] + p.origin[k];
        mn[k] = Math.min(mn[k], w); mx[k] = Math.max(mx[k], w);
      }
    }
    if (mx[0] - mn[0] < 4 || mx[1] - mn[1] < 4 || mx[2] - mn[2] < 4) continue;
    // a box is only a fair stand-in for small, solid props; big architectural models (bridge covers,
    // building shells) are hollow, and maps clip them with their own brushes anyway
    if (Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) > 256) continue;
    out.brushes.push({ prop: p.model, surf: m.surf || null, min: mn, max: mx, planes: [
      { n: [1, 0, 0], d: mx[0] }, { n: [-1, 0, 0], d: -mn[0] }, { n: [0, 1, 0], d: mx[1] },
      { n: [0, -1, 0], d: -mn[1] }, { n: [0, 0, 1], d: mx[2] }, { n: [0, 0, -1], d: -mn[2] }] });
  }
  // prop_door_rotating: the model's hulls, as placed (shut), are a body of their own that the entity turns
  for (const e of out.entities) {
    const p = e.cls === 'prop_door_rotating' && e.prop >= 0 ? out.props[e.prop] : null; if (!p || p.modelIndex < 0 || e.body >= 0) continue;
    const m = out.models[p.modelIndex], R = angleMatrix(p.angles), turn = (n) => [0, 1, 2].map((k) => R[k * 3] * n[0] + R[k * 3 + 1] * n[1] + R[k * 3 + 2] * n[2]), brushes = [];
    const box = () => { const a = m.hullMin, b = m.hullMax; return [{ points: Array.from({ length: 8 }, (_, i) => [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]]), planes: [0, 1, 2].flatMap((k) => [1, -1].map((s) => { const n = [0, 0, 0]; n[k] = s; return { n, d: s > 0 ? b[k] : -a[k] }; })) }]; };
    for (const h of phyOf.get(p.modelIndex) || box()) {
      const pts = h.points.map((q) => turn(q).map((x, k) => x + p.origin[k])), min = [0, 1, 2].map((k) => Math.min(...pts.map((q) => q[k]))), max = [0, 1, 2].map((k) => Math.max(...pts.map((q) => q[k])));
      brushes.push({ min, max, planes: h.planes.map(({ n, d }) => { const w = turn(n); return { n: w, d: d + dot3(w, p.origin) }; }), surf: m.surf || null });
    }
    if (!brushes.length) continue;
    e.body = out.bodies.length;
    out.bodies.push({ ent: e.id, kind: 'mover', solid: true, groups: [], brushes, min: [0, 1, 2].map((k) => Math.min(...brushes.map((b) => b.min[k]))), max: [0, 1, 2].map((k) => Math.max(...brushes.map((b) => b.max[k]))) });
  }
  try { out.stats.settled = settleProps(out, phyOf); } catch (err) { out.stats.warnings.push('settle props: ' + err.message); }
  out.loose = looseProps(out, phyOf, massOf);
  if (out.areas) for (const p of out.props) p.area = areaAt(p.origin, [0, 0, 1]);
  // static props: clusters of the leaves the lump lists for them
  if (out.vis) for (const p of out.props) if (p.leaves) { p.sig = sigFor(p.leaves.map((l) => out.vis.leafCluster[l] ?? -1)); delete p.leaves; }
  out.stats.props = out.props.length;
  // what the map's light beams and glows are drawn with (lights.js): name -> { tex, w, h, linear }, those that are there
  out.lightTex = {};
  for (const name of lightTextures(out.entities)) {
    try {
      const r = get(`materials/${name}.vmt`) || pak.get(`materials/${name}.vmt`) ? await resolveMaterial(name) : null, base = (r && r.base) || name.replace(/_(add|noz|nofog)(?=_|$)/g, '');
      if (!get(`materials/${base}.vtf`) && !pak.get(`materials/${base}.vtf`)) continue;
      const t = await loadTexture(base);
      if (t.idx >= 0) out.lightTex[name] = { tex: t.idx, w: t.w, h: t.h, linear: !!r && r.shader !== 'sprite' };
    } catch (err) { /* drawn with a plain round glow */ }
  }
  out.stats.models = out.models.length;
  out.stats.textures = out.textures.length;
  out.missing = { models: [...missing.models].sort(), materials: [...missing.materials].sort(), textures: [...missing.textures].sort() };

  // ---- floor materials (surfaceproperties names) of the collision sides, for footsteps
  try { await assignSurfaces(); } catch (err) { out.stats.warnings.push('surfaces: ' + err.message); }

  // ---- prop lighting from the leaf ambient cubes
  try { lightProps(); } catch (err) { out.stats.warnings.push('prop lighting: ' + err.message); }
  // the cube map nearest to each model that mirrors its surroundings (from where it takes its light)
  for (const p of out.props) {
    const m = p.modelIndex >= 0 ? out.models[p.modelIndex] : null;
    if (m && m.materials.some((x) => x.env && x.env.near)) { const c = cubeSpots[nearestCube(cubeSpots, p.lit || p.origin)]; p.cube = c || cubeDefault ? await cubeTex(c ? c.path : cubeDefault) : -1; }
    delete p.lit;
  }
  // all of them for what is in the player's hands: those no surface uses still packed (app.js unpacks the one that is near)
  out.cubeSpots = (cubeSpots.length ? cubeSpots : cubeDefault ? [{ path: cubeDefault, at: [0, 0, 0] }] : []).map((c) => {
    const cube = cubeCache.get(c.path) ?? -1, e = pak.get(`materials/${c.path}.hdr.vtf`) || pak.get(`materials/${c.path}.vtf`);
    return { at: c.at, cube, raw: cube < 0 && e ? e.raw() : null };
  });
  onProgress(1);
  // colour correction tables: 32 x 32 x 32 RGB, red fastest. Those of the game itself come from the page (colorTable)
  out.cc = {};
  for (const e of out.entities) if (e.cls === 'color_correction') for (const p of ccPaths(e.kv.filename)) {
    const f = get(p); if (!f) continue;
    try { const u = await f.read(); if (u.length === 98304) { out.cc[e.kv.filename.trim().toLowerCase()] = u; break; } } catch (err) { console.warn('colour table', p, err); }
  }
  // the sound scripts and ambient sounds the map brings itself
  out.ambient = await mapAmbient(pak, out.entities, (opts.name || '').toLowerCase().replace(/\.bsp$/, '')).catch((err) => { console.warn('map sounds', err); return null; });
  return out;

  // grid coords (s along start->previous corner, t along start->next) of world point q on a displacement
  // (plain numbers: with a list for every step this alone went through six gigabytes in CS:GO's Dust 2)
  function bilinear(it, s, t, to) {
    const [c0, c1, c2, c3] = it.disp.c, o = it.origin;
    for (let k = 0; k < 3; k++) { const l = c0[k] + (c1[k] - c0[k]) * t, r = c3[k] + (c2[k] - c3[k]) * t; to[k] = l + (r - l) * s + o[k]; }
  }
  function dispST(it, q) {
    const e = 1e-3; let s = 0.5, t = 0.5;
    for (let n = 0; n < 8; n++) { // Gauss-Newton on the bilinear base quad
      bilinear(it, s, t, ST0); bilinear(it, s + e, t, ST1); bilinear(it, s, t + e, ST2);
      const r0 = ST0[0] - q[0], r1 = ST0[1] - q[1], r2 = ST0[2] - q[2];
      const s0 = (ST1[0] - ST0[0]) / e, s1 = (ST1[1] - ST0[1]) / e, s2 = (ST1[2] - ST0[2]) / e, t0 = (ST2[0] - ST0[0]) / e, t1 = (ST2[1] - ST0[1]) / e, t2 = (ST2[2] - ST0[2]) / e;
      const a = s0 * s0 + s1 * s1 + s2 * s2, b = s0 * t0 + s1 * t1 + s2 * t2, d = t0 * t0 + t1 * t1 + t2 * t2, det = a * d - b * b;
      if (Math.abs(det) < 1e-9) break;
      const gs = s0 * r0 + s1 * r1 + s2 * r2, gt = t0 * r0 + t1 * r1 + t2 * r2;
      s -= (d * gs - b * gt) / det; t -= (a * gt - b * gs) / det;
    }
    return [s, t];
  }
  // does world point q project inside face item i (with a little slack)?
  function faceHas(i, q) {
    const it = items[i];
    if (it.disp) { const [s, t] = dispST(it, q); return s > -0.01 && s < 1.01 && t > -0.01 && t < 1.01; }
    const P = it.poly.map((v) => v.map((x, k) => x + it.origin[k])), nn = cross3(sub3(P[1], P[0]), sub3(P[2], P[0]));
    const l = Math.hypot(...nn); if (l < 1e-6) return false;
    for (let k = 0; k < P.length; k++) { const a = P[k], b = P[(k + 1) % P.length]; if (dot3(cross3(sub3(b, a), sub3(q, a)), nn) / l < -0.5) return false; }
    return true;
  }
  // lightmap coords of a point on face item i (clamped to the face), or the fullbright corner
  function lightmapAt(i, q) {
    const it = items[i], p = i >= 0 ? packed.pos[i] : null;
    if (!p) return [(ATW - 3) / ATW, (ATH - 3) / ATH];
    const { f, ti } = it;
    let s, t;
    if (it.disp) { const g = dispST(it, q); s = g[0] * f.lsize[0]; t = g[1] * f.lsize[1]; }
    else { s = dot3(q, ti.lv[0]) + ti.lv[0][3] - f.lmin[0]; t = dot3(q, ti.lv[1]) + ti.lv[1][3] - f.lmin[1]; }
    return [(p[0] + 1 + Math.min(Math.max(s, 0), f.lsize[0]) + 0.5) / ATW, (p[1] + 1 + Math.min(Math.max(t, 0), f.lsize[1]) + 0.5) / ATH];
  }
  // a point on the displaced surface over grid coords (s,t)
  function dispPoint(it, s, t) {
    const { size, pts } = it.disp, n = size - 1;
    s = Math.min(Math.max(s, 0), 1) * n; t = Math.min(Math.max(t, 0), 1) * n;
    const c = Math.min(Math.floor(s), n - 1), r = Math.min(Math.floor(t), n - 1), fs = s - c, ft = t - r;
    const P = (rr, cc) => pts[rr * size + cc];
    // on the two triangles the cell is drawn as (the diagonal alternates like the mesh above), not a smooth patch:
    // on bumpy ground the two differ by several units, and an overlay would float or sink
    const add = (o, u, a, v, b) => o.map((x, k) => x + (u[k] - o[k]) * a + (v[k] - o[k]) * b);
    const A = P(r, c), B = P(r + 1, c), C = P(r + 1, c + 1), D = P(r, c + 1);
    let q;
    if ((r + c) % 2 === 0) q = fs >= ft ? add(A, D, fs - ft, C, ft) : add(A, B, ft - fs, C, fs);
    else q = fs + ft <= 1 ? add(A, D, fs, B, ft) : add(C, B, 1 - fs, D, 1 - ft);
    return q.map((x, k) => x + it.origin[k]);
  }
  // an overlay quad, cut into a grid so it follows displacements and picks each point's own face
  function pushOverlay(g, P, UV, n, faceItems) {
    // flat faces: like the engine, the overlay is cut to each face it was compiled onto, pressed onto that face and
    // lit by it; whatever hangs past its faces is not drawn. (Lighting one quad from two faces made it read the
    // lightmap atlas between them: black.)
    const flat = faceItems.filter((i) => !items[i].disp), disp = faceItems.filter((i) => items[i].disp);
    for (const fi of flat) overlayOnFace(g, P, UV, n, fi);
    if (!disp.length && faceItems.length) return;
    // displacements: a grid over the quad, each cell draped on the displacement under its middle and lit by that
    // one displacement (cells over the flat faces were drawn above; cells over nothing are left out)
    const span = Math.max(Math.hypot(...sub3(P[1], P[0])), Math.hypot(...sub3(P[3], P[0])));
    const N = disp.length ? Math.min(64, Math.max(1, Math.ceil(span / 32))) : 1; // about one cell per 32 units, as fine as displacement grids usually are
    const lerp2 = (a, b, x) => [a[0] + (b[0] - a[0]) * x, a[1] + (b[1] - a[1]) * x];
    const at = (a, b) => ({ q: lerp3(lerp3(P[0], P[1], a), lerp3(P[3], P[2], a), b), uv: lerp2(lerp2(UV[0], UV[1], a), lerp2(UV[3], UV[2], a), b) });
    const push = (v, fi) => {
      let q = v.q;
      if (fi >= 0) { const [s, t] = dispST(items[fi], q); q = dispPoint(items[fi], s, t); }
      const lm = lightmapAt(fi, v.q);
      g.pos.push(q[0] + n[0] * 0.15, q[1] + n[1] * 0.15, q[2] + n[2] * 0.15); g.nrm.push(n[0], n[1], n[2]);
      g.uv.push(v.uv[0], v.uv[1]); g.uv2.push(lm[0], lm[1]);
    };
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
      let fi = -1;
      if (disp.length) {
        const mid = at((a + 0.5) / N, (b + 0.5) / N).q;
        fi = disp.find((i) => faceHas(i, mid));
        if (fi === undefined) continue;
      }
      const A = at(a / N, b / N), B = at((a + 1) / N, b / N), C = at((a + 1) / N, (b + 1) / N), D = at(a / N, (b + 1) / N);
      for (const v of [A, B, C, A, C, D]) push(v, fi);
    }
  }
  // the part of overlay quad P (texture coords UV) that lies on flat face item fi, lit by that face
  function overlayOnFace(g, P, UV, n, fi) {
    const it = items[fi], F = it.poly.map((v) => v.map((x, k) => x + it.origin[k]));
    // the face's normal from all its corners (Newell): faces often start with three corners in a line
    const fn = [0, 0, 0];
    for (let k = 0; k < F.length; k++) { const a = F[k], b = F[(k + 1) % F.length]; fn[0] += (a[1] - b[1]) * (a[2] + b[2]); fn[1] += (a[2] - b[2]) * (a[0] + b[0]); fn[2] += (a[0] - b[0]) * (a[1] + b[1]); }
    const fl = Math.hypot(...fn);
    if (fl < 1e-6) return;
    const mid = [0, 1, 2].map((k) => F.reduce((a, q) => a + q[k], 0) / F.length);
    // the face's own normal, on the overlay's side: a ramp under an overlay laid out on the floor next to it
    let un = fn.map((x) => x / fl);
    if (dot3(un, n) < 0) un = un.map((x) => -x);
    const along = dot3(un, n);
    if (along < 0.05) return; // the face is edge-on to the overlay
    // the quad is pressed onto the face's plane along the overlay's normal, as the engine lays each piece on its
    // face (otherwise a piece on a slope hangs in the air at the height of the overlay's own plane)
    const onFace = (q) => { const t = dot3(un, sub3(F[0], q)) / along; return q.map((x, k) => x + n[k] * t); };
    let poly = P.map((q, k) => ({ q: onFace(q), uv: UV[k] }));
    for (let k = 0; k < F.length && poly.length >= 3; k++) {
      const a = F[k], b = F[(k + 1) % F.length];
      let en = cross3(fn, sub3(b, a));
      const el = Math.hypot(...en); if (el < 1e-9) continue;
      if (dot3(en, sub3(mid, a)) < 0) en = en.map((x) => -x);
      en = en.map((x) => x / el);
      const d = (v) => dot3(en, sub3(v.q, a)) + 0.01; // inside the face's edge (a hair of slack)
      const outp = [];
      for (let j = 0; j < poly.length; j++) {
        const A = poly[j], B = poly[(j + 1) % poly.length], da = d(A), db = d(B);
        if (da >= 0) outp.push(A);
        if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); outp.push({ q: lerp3(A.q, B.q, t), uv: [A.uv[0] + (B.uv[0] - A.uv[0]) * t, A.uv[1] + (B.uv[1] - A.uv[1]) * t] }); }
      }
      poly = outp;
    }
    if (poly.length < 3) return;
    const vert = (v) => {
      g.pos.push(v.q[0] + un[0] * 0.15, v.q[1] + un[1] * 0.15, v.q[2] + un[2] * 0.15); g.nrm.push(un[0], un[1], un[2]);
      g.uv.push(v.uv[0], v.uv[1]); const lm = lightmapAt(fi, v.q); g.uv2.push(lm[0], lm[1]);
    };
    for (let k = 1; k + 1 < poly.length; k++) { vert(poly[0]); vert(poly[k]); vert(poly[k + 1]); }
  }
  // level: 0 to 3, an overlay's own (its "render order"), 4 for decals, which come after them; nth: which of the map's it is. What lies over what is fixed by them, not by where one looks from
  function decalGroup(name, mat, area, level, nth) {
    const key = 'decal|' + area + '|' + level + '|' + name;
    let g = groups.get(key);
    if (!g) { g = { name, body: -1, area, mat: { ...mat, translucent: true, tex2: undefined }, pos: [], uv: [], uv2: [], nrm: [], decal: true, over: level * 65536 + Math.min(65535, nth) }; groups.set(key, g); }
    return g;
  }
  function pushQuad(g, P, UV, n, faceItem) {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const q = P[k];
      g.pos.push(q[0] + n[0] * 0.15, q[1] + n[1] * 0.15, q[2] + n[2] * 0.15); g.nrm.push(n[0], n[1], n[2]);
      g.uv.push(UV[k][0], UV[k][1]);
      const lm = lightmapAt(faceItem, q); g.uv2.push(lm[0], lm[1]);
    }
  }
  async function buildDecals() {
    // info_overlay: compiled into the overlay lump (quad in its own basis, projected onto faces)
    const ovL = lump(L.OVERLAYS);
    for (let i = 0; i < Math.floor(ovL.len / 352); i++) {
      const o = ovL.ofs + i * 352;
      const tiIdx = dv.getInt16(o + 4, true), nFaces = dv.getUint16(o + 6, true) & 0x3fff;
      if (tiIdx < 0) continue;
      const faceItems = [];
      for (let k = 0; k < Math.min(nFaces, 64); k++) { const fi = dv.getInt32(o + 8 + k * 4, true); if (itemOfFace.has(fi)) faceItems.push(itemOfFace.get(fi)); }
      // no faces: the compiler could not lay it on anything, and the engine draws nothing (pl_badwater has one in front
      // of a BLU door, which used to show as a bright square lit by the atlas's default luxel)
      if (!faceItems.length) continue;
      const faceItem = faceItems[0];
      const r = (b) => dv.getFloat32(b, true);
      const U = [r(o + 264), r(o + 268)], V = [r(o + 272), r(o + 276)];
      const uvp = [0, 1, 2, 3].map((k) => [r(o + 280 + k * 12), r(o + 284 + k * 12), r(o + 288 + k * 12)]);
      const org = [r(o + 328), r(o + 332), r(o + 336)], n = [r(o + 340), r(o + 344), r(o + 348)];
      let bu = [uvp[0][2], uvp[1][2], uvp[2][2]];
      const lu = Math.hypot(...bu); if (lu < 1e-6) continue;
      bu = bu.map((x) => x / lu);
      let bv = cross3(n, bu);
      if (uvp[3][2] === 1) bv = bv.map((x) => -x);
      const P = uvp.map((q) => [0, 1, 2].map((k) => org[k] + bu[k] * q[0] + bv[k] * q[1]));
      const UV = [[U[0], V[0]], [U[0], V[1]], [U[1], V[1]], [U[1], V[0]]];
      const td = texdata(texinfo(tiIdx).td);
      const mat = await materialFor(td.name, td.refl);
      pushOverlay(decalGroup(td.name, mat, faceItem >= 0 ? items[faceItem].area : areaAt(org, n), dv.getUint16(o + 6, true) >> 14, i), P, UV, n, faceItems);
      out.stats.overlays++;
    }
    // infodecal: stamped by the engine at load on the surfaces around it. The surface it sits on (displacements too)
    // gives the orientation: the decal is laid along that surface's texture axes, like the texture under it. It is
    // $decalscale times its texture's size, and cut to every surface it covers that faces the same way.
    let stamped = 0; for (const e of out.entities) {
      if (e.cls !== 'infodecal' || !e.kv.texture) continue;
      const name = e.kv.texture.toLowerCase().replace(/\\/g, '/');
      const o = e.origin;
      const mat = await materialFor(name, [0.5, 0.5, 0.5]);
      if (mat.tex < 0) continue;
      const w = (mat.tw || 64) * (mat.decalScale || 1), h = (mat.th || 64) * (mat.decalScale || 1);
      const reach = Math.hypot(w, h) / 2 + 16;
      // triangles of the drawn world surfaces near it: [item, a, b, c, unit normal]
      const tris = [];
      items.forEach((it, i) => {
        if (it.body >= 0 || it.nodraw) return;
        const cm = matCache.get(it.td.name);
        if (cm && (cm.translucent || cm.water || cm.additive)) return;
        // the face's front: Source winds faces clockwise seen from the front
        const F = it.poly, fr = cross3(sub3(F[2], F[0]), sub3(F[1], F[0]));
        const add = (a, b, c) => {
          const nr = cross3(sub3(b, a), sub3(c, a)), l = Math.hypot(...nr);
          if (l < 1e-6) return;
          // wound counter-clockwise about the front normal (inside points are on the left of every edge)
          if (dot3(nr, fr) < 0) tris.push([i, a, c, b, nr.map((x) => -x / l)]); else tris.push([i, a, b, c, nr.map((x) => x / l)]);
        };
        const near = (q) => Math.abs(q[0] - o[0]) < reach && Math.abs(q[1] - o[1]) < reach && Math.abs(q[2] - o[2]) < reach;
        if (it.disp) {
          const { size, pts } = it.disp, P = (r, c) => pts[r * size + c].map((x, k) => x + it.origin[k]);
          for (let r = 0; r + 1 < size; r++) for (let c = 0; c + 1 < size; c++) {
            const A = P(r, c), B = P(r, c + 1), C = P(r + 1, c + 1), D = P(r + 1, c);
            if (![A, B, C, D].some(near)) continue;
            add(A, B, C); add(A, C, D);
          }
        } else {
          const P = it.poly.map((v) => v.map((x, k) => x + it.origin[k]));
          let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
          for (const q of P) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], q[k]); mx[k] = Math.max(mx[k], q[k]); }
          if ([0, 1, 2].some((k) => mn[k] > o[k] + reach || mx[k] < o[k] - reach)) return;
          for (let k = 1; k + 1 < P.length; k++) add(P[0], P[k], P[k + 1]);
        }
      });
      // the surface it sits on: the closest triangle that the point projects into (within a few units of its
      // edges: infodecals are often placed on the seam between two faces). Like the engine, surfaces as far as half
      // the decal's size count, so one floating a little above uneven ground still lands on it.
      const maxD = Math.max(w, h) / 2;
      let best = null, bd = maxD;
      for (const t of tris) {
        const n = t[4], d = dot3(n, sub3(o, t[1]));
        if (Math.abs(d) >= bd) continue;
        const q = sub3(o, n.map((x) => x * d));
        let inside = true;
        for (let k = 1; k <= 3 && inside; k++) { const a = t[k], b = t[k % 3 + 1], e = sub3(b, a); if (dot3(cross3(e, sub3(q, a)), n) / Math.hypot(...e) < -4) inside = false; }
        if (inside) { bd = Math.abs(d); best = t; }
      }
      if (!best) { out.stats.warnings.push(`infodecal ${name}: no surface at ${o.map(Math.round).join(' ')}`); continue; }
      const it0 = items[best[0]], tv = it0.ti.tv, n0 = best[4];
      // decal axes: the surface texture's t axis (down) in the plane, s at right angles so that the picture is never mirrored.
      // Of two walls that face each other, one has its texture mirrored in the maps; text put on it still reads right
      const proj = (v) => { const d = dot3(v, n0); const r = v.map((x, k) => x - n0[k] * d), l = Math.hypot(...r); return l > 1e-6 ? r.map((x) => x / l) : null; };
      const sv = proj(tv[1].slice(0, 3)) || proj(Math.abs(n0[2]) > 0.7 ? [0, -1, 0] : [0, 0, -1]), su = cross3(n0, sv);
      const d0 = dot3(n0, sub3(o, best[1]));
      const c = o.map((x, k) => x - n0[k] * d0);
      const g = decalGroup(name, mat, it0.area || areaAt(o, n0), 4, stamped++);
      let pieces = 0;
      for (const t of tris) {
        if (dot3(t[4], n0) < 0.3) continue; // only surfaces facing the same way (no back faces, no sharp corners)
        // into decal space: x along su, y along sv, z off the plane
        const V = [t[1], t[2], t[3]].map((q) => { const r = sub3(q, c); return { q, x: dot3(r, su), y: dot3(r, sv), z: dot3(r, n0) }; });
        if (V.every((v) => Math.abs(v.z) > maxD)) continue;
        let poly = V;
        for (const [ax, lim, sgn] of [['x', w / 2, 1], ['x', -w / 2, -1], ['y', h / 2, 1], ['y', -h / 2, -1]]) {
          const outp = [], inside = (v) => sgn * v[ax] <= sgn * lim;
          for (let k = 0; k < poly.length; k++) {
            const A = poly[k], B = poly[(k + 1) % poly.length];
            if (inside(A)) outp.push(A);
            if (inside(A) !== inside(B)) {
              const f = (lim - A[ax]) / (B[ax] - A[ax]);
              outp.push({ q: lerp3(A.q, B.q, f), x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f, z: A.z + (B.z - A.z) * f });
            }
          }
          poly = outp;
          if (poly.length < 3) break;
        }
        if (poly.length < 3) continue;
        const tn = t[4];
        const vert = (v) => {
          g.pos.push(v.q[0] + tn[0] * 0.15, v.q[1] + tn[1] * 0.15, v.q[2] + tn[2] * 0.15); g.nrm.push(tn[0], tn[1], tn[2]);
          g.uv.push(v.x / w + 0.5, v.y / h + 0.5);
          const lm = lightmapAt(t[0], v.q); g.uv2.push(lm[0], lm[1]);
        };
        for (let k = 1; k + 1 < poly.length; k++) { vert(poly[0]); vert(poly[k]); vert(poly[k + 1]); }
        pieces++;
      }
      if (pieces) out.stats.decals++;
    }
  }
  // turn each decal triangle to face its own normal: only the front of a face is drawn
  function faceNormals(g) {
    const p = g.pos, n = g.nrm, swap = (arr, w, i, j) => { for (let k = 0; k < w; k++) { const t = arr[i * w + k]; arr[i * w + k] = arr[j * w + k]; arr[j * w + k] = t; } };
    for (let v = 0; v + 2 < p.length / 3; v += 3) {
      const e1 = [0, 1, 2].map((k) => p[(v + 1) * 3 + k] - p[v * 3 + k]), e2 = [0, 1, 2].map((k) => p[(v + 2) * 3 + k] - p[v * 3 + k]);
      if (dot3(cross3(e1, e2), [n[v * 3], n[v * 3 + 1], n[v * 3 + 2]]) >= 0) continue;
      swap(p, 3, v + 1, v + 2); swap(n, 3, v + 1, v + 2); swap(g.uv, 2, v + 1, v + 2); swap(g.uv2, 2, v + 1, v + 2);
    }
  }
  async function loadSky() {
    const ws = out.entities.find((e) => e.cls === 'worldspawn');
    const name = ws && ws.kv.skyname;
    if (!name) return;
    const faces = [];
    for (const sfx of ['rt', 'bk', 'lf', 'ft', 'up', 'dn']) {
      const r = await resolveMaterial(`skybox/${name.toLowerCase()}${sfx}`);
      let e = r && r.base ? get(`materials/${r.base}.vtf`) : null; const hdr = !e && r && r.hdrSky; if (hdr) e = get(`materials/${hdr.base}.vtf`);
      if (!e) return;
      const img = decodeVtf(await e.read(), extTex);
      if (!img) return;
      if (hdr) { // only the HDR picture (CS:GO): linear light is 8 x $color x rgb x alpha (sky_hdr_dx9.cpp, sky_hdr_compressed_rgbs_ps2x.fxc)
        const d = img.data; for (let i = 0; i < d.length; i += 4) { for (let c = 0; c < 3; c++) d[i + c] = Math.round(255 * Math.pow(Math.min(1, 8 * (hdr.color[c] ?? 1) * d[i + c] * d[i + 3] / 65025), 1 / 2.2)); d[i + 3] = 255; }
      }
      faces.push(out.textures.length); out.textures.push(img);
    }
    out.sky = { name, faces };
  }

  function lightProps() {
  // CS:GO has only HDR light, and a list of the other kind with nothing but zeros in it
  const ldr = !(hdr && lump(51).len && lump(55).len) && lump(52).len && !(lump(55).len && blank(u8, lump(56))), ambIdx = lump(ldr ? 52 : 51), ambLight = lump(ldr ? 56 : 55);
  const headNode = nModels ? model(0).head : 0;
  const findLeaf = (p) => {
    let n = headNode;
    for (let guard = 0; guard < 4096 && n >= 0; guard++) {
      const o = nodesL.ofs + n * 32;
      const pl = dv.getInt32(o, true);
      const side = dot3(planeN(pl), p) - planeD(pl) >= 0 ? 0 : 1;
      n = dv.getInt32(o + 4 + side * 4, true);
    }
    return -1 - n;
  };
  // The game lights a model at its illumposition (the model's centre unless the modeller moved it), turned
  // with the model: a door turned 270 degrees samples inside its frame, not out in the sun beside it.
  const lightAt = (p) => {
    if (p.lightingOrigin) return p.lightingOrigin;
    const mdl = p.modelIndex >= 0 ? out.models[p.modelIndex] : null;
    const c = !mdl ? [0, 0, 8] : mdl.illum || [0, 1, 2].map((a) => (mdl.hullMin[a] + mdl.hullMax[a]) / 2);
    const R = angleMatrix(p.angles || [0, 0, 0]).map((x) => x * (p.scale || 1));
    const w = [0, 1, 2].map((r) => R[r * 3] * c[0] + R[r * 3 + 1] * c[1] + R[r * 3 + 2] * c[2]);
    return [p.origin[0] + w[0], p.origin[1] + w[1], p.origin[2] + Math.max(w[2], 4)];
  };
  // ambient cubes are stored on a 0..1 scale (no /255 like lightmaps)
  const rgbe = (o) => { const e = Math.pow(2, (u8[o + 3] << 24 >> 24)); return [u8[o] * e, u8[o + 1] * e, u8[o + 2] * e]; };
  for (const p of out.props) {
    p.light = null;
    if (!ambIdx.len || !ambLight.len || !nodesL.len) continue;
    const at = p.lit = lightAt(p);
    const leaf = findLeaf(at);
    if (leaf < 0 || (leaf + 1) * 4 > ambIdx.len) continue;
    const cnt = dv.getUint16(ambIdx.ofs + leaf * 4, true), first = dv.getUint16(ambIdx.ofs + leaf * 4 + 2, true);
    if (!cnt) continue;
    const lo = leafsL.ofs + leaf * leafSize;
    const lmin = [dv.getInt16(lo + 8, true), dv.getInt16(lo + 10, true), dv.getInt16(lo + 12, true)];
    const lmax = [dv.getInt16(lo + 14, true), dv.getInt16(lo + 16, true), dv.getInt16(lo + 18, true)];
    let best = -1, bd = Infinity;
    for (let k = 0; k < cnt; k++) {
      const so = ambLight.ofs + (first + k) * 28;
      const sp = [0, 1, 2].map((a) => lmin[a] + (u8[so + 24 + a] / 255) * (lmax[a] - lmin[a]));
      const d = (sp[0] - at[0]) ** 2 + (sp[1] - at[1]) ** 2 + (sp[2] - at[2]) ** 2;
      if (d < bd) { bd = d; best = so; }
    }
    if (best >= 0) p.light = [0, 1, 2, 3, 4, 5].flatMap((f) => rgbe(best + f * 4));
  }
  // ---- direct light for models without baked vertex light. The game adds the strongest few world lights
  // (seen from the model) on top of the leaf ambient cube; the rest it folds into the cube.
  const wlL = lump(15).len && !(hdr && lump(54).len) ? lump(15) : lump(54);
  const wlSize = wlL.ver >= 1 ? 100 : 88, lights = [];
  for (let i = 0; i < Math.floor(wlL.len / wlSize); i++) {
    const o = wlL.ofs + i * wlSize, sh = wlSize === 100 ? 12 : 0;
    const v3 = (b) => [dv.getFloat32(b, true), dv.getFloat32(b + 4, true), dv.getFloat32(b + 8, true)];
    const L = { origin: v3(o), color: v3(o + 12), normal: v3(o + 24), type: dv.getInt32(o + 40 + sh, true),
      stopdot: dv.getFloat32(o + 48 + sh, true), stopdot2: dv.getFloat32(o + 52 + sh, true), exponent: dv.getFloat32(o + 56 + sh, true),
      radius: dv.getFloat32(o + 60 + sh, true), c: dv.getFloat32(o + 64 + sh, true), l: dv.getFloat32(o + 68 + sh, true),
      q: dv.getFloat32(o + 72 + sh, true), flags: dv.getInt32(o + 76 + sh, true) };
    // 0 surface, 1 point, 2 spot, 3 sky (sun); skip sky ambient (5), quake lights (4) and lights already in the cube
    if (L.type <= 3 && !(L.flags & 1)) lights.push(L);
  }
  out.stats.worldLights = lights.length;
  // the same data for the knife in the player's hand, lit wherever they stand (viewmodel.js eyeLight)
  try {
    const n = Math.floor(ambIdx.len / 4), index = new Uint16Array(n * 2), box = new Int16Array(n * 6);
    for (let i = 0; i < n; i++) {
      index[i * 2] = dv.getUint16(ambIdx.ofs + i * 4, true); index[i * 2 + 1] = dv.getUint16(ambIdx.ofs + i * 4 + 2, true);
      for (let k = 0; k < 6; k++) box[i * 6 + k] = dv.getInt16(leafsL.ofs + i * leafSize + 8 + k * 2, true);
    }
    if (n) out.eyeLight = { index, box, samples: u8.slice(ambLight.ofs, ambLight.ofs + ambLight.len), lights };
    else if (leafSize === 56) { // older maps (version 19): one cube inside each leaf
      const m = Math.floor(leafsL.len / 56), E = { index: new Uint16Array(m * 2), box: new Int16Array(m * 6), samples: new Uint8Array(m * 28).fill(128), lights };
      for (let i = 0; i < m; i++) {
        const o = leafsL.ofs + i * 56;
        E.index[i * 2] = dv.getInt32(o, true) & 1 ? 0 : 1; E.index[i * 2 + 1] = i;
        for (let k = 0; k < 6; k++) E.box[i * 6 + k] = dv.getInt16(o + 8 + k * 2, true);
        E.samples.set(u8.subarray(o + 30, o + 54), i * 28);
      }
      if (m && m < 65536) out.eyeLight = E;
    }
  } catch (err) { out.stats.warnings.push('eye light: ' + err.message); }
  if (!lights.length) return;
  const solidAt = (q) => { const l = findLeaf(q); return l < 0 || (dv.getInt32(leafsL.ofs + l * leafSize, true) & 1) !== 0; };
  const clearPath = (a, b) => {
    const n = Math.ceil(Math.hypot(...sub3(b, a)) / 8);
    for (let i = 1; i < n; i++) if (solidAt(lerp3(a, b, i / n))) return false;
    return !occluded(a, b);
  };
  const sky = out.skyFaces || [];
  const hitsSky = (a, b) => { // does segment a-b cross a sky triangle?
    const d = sub3(b, a);
    for (let i = 0; i + 8 < sky.length; i += 9) {
      const v0 = [sky[i], sky[i + 1], sky[i + 2]], e1 = [sky[i + 3] - v0[0], sky[i + 4] - v0[1], sky[i + 5] - v0[2]], e2 = [sky[i + 6] - v0[0], sky[i + 7] - v0[1], sky[i + 8] - v0[2]];
      const pv = cross3(d, e2), det = dot3(e1, pv);
      if (Math.abs(det) < 1e-9) continue;
      const tv = sub3(a, v0), u = dot3(tv, pv) / det;
      if (u < 0 || u > 1) continue;
      const qv = cross3(tv, e1), v = dot3(d, qv) / det;
      if (v < 0 || u + v > 1) continue;
      const t = dot3(e2, qv) / det;
      if (t >= -0.01 && t <= 1.01) return true;
    }
    return false;
  };
  // Detail brushes and light blockers (toolsblocklight) leave their leaves open, so the leaf walk passes
  // through them, but they stop light: the game's sun test is a world trace against opaque contents.
  // pl_badwater shades a whole street with a blocklight brush up on the cliff.
  const occluders = [];
  if (brL.len && nodesL.len) for (const bi of brushesOfModel(model(0).head)) {
    const cb = contents(bi);
    if (!(cb & 0x81) || ((cb & 0x1) && !(cb & 0x8000000))) continue; // structural solids are in the leaf walk
    const b = brushPlanes(bi, [0, 0, 0]);
    if (b) occluders.push(b);
  }
  const occluded = (a, b) => {
    const d = sub3(b, a);
    for (const br of occluders) {
      if ([0, 1, 2].some((k) => Math.max(a[k], b[k]) < br.min[k] || Math.min(a[k], b[k]) > br.max[k])) continue;
      let t0 = 0, t1 = 1;
      for (const pl of br.planes) {
        const dn = dot3(pl.n, d), an = dot3(pl.n, a) - pl.d;
        if (Math.abs(dn) < 1e-9) { if (an > 0) { t1 = -1; break; } continue; }
        const t = -an / dn;
        if (dn < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
        if (t0 >= t1) break;
      }
      if (t0 < t1) return true;
    }
    return false;
  };
  out.stats.occluders = occluders.length;
  const seesSky = (q, dir) => { // walk toward the sun until something solid; it must be the sky
    let prev = q;
    for (let k = 1; k <= 1024; k++) {
      const cur = [q[0] + dir[0] * k * 16, q[1] + dir[1] * k * 16, q[2] + dir[2] * k * 16];
      if (solidAt(cur)) return hitsSky(prev, cur) && !occluded(q, prev);
      prev = cur;
    }
    return false;
  };
  for (const p of out.props) {
    if (!p.light || p.vlight || p.modelIndex < 0) continue;
    const at = lightAt(p);
    const cand = [];
    for (const L of lights) {
      let dir, col;
      if (L.type === 3) { dir = L.normal.map((x) => -x); col = L.color; }
      else {
        const d = sub3(L.origin, at), dist = Math.hypot(...d);
        if (dist < 1 || (L.radius > 0 && dist > L.radius)) continue;
        dir = d.map((x) => x / dist);
        // surface lights (and lights given no falloff) fall off with the square of the distance
        const att = L.type === 0 || (!L.c && !L.l && !L.q) ? dist * dist : L.c + L.l * dist + L.q * dist * dist;
        let s = 1 / Math.max(1, att);
        const dot = -dot3(dir, L.normal); // how far the point is inside the light's cone or hemisphere
        if (L.type === 0) s *= Math.max(0, dot);
        else if (L.type === 2) {
          if (dot <= L.stopdot2) continue;
          if (dot < L.stopdot) { let f = (dot - L.stopdot2) / (L.stopdot - L.stopdot2); if (L.exponent > 0 && L.exponent !== 1) f = Math.pow(f, L.exponent); s *= f; }
        }
        col = L.color.map((x) => x * s);
      }
      const mag = col[0] + col[1] + col[2];
      if (mag > 0.003) cand.push({ L, dir, col, mag });
    }
    cand.sort((a, b) => b.mag - a.mag);
    const chosen = [];
    for (const k of cand) {
      if (chosen.length >= 4) { // the rest go into the cube, by how much each face looks at them
        const ax = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
        if (k.mag < 0.02) break;
        if (k.L.type === 3 ? !seesSky(at, k.dir) : !clearPath(at, k.L.origin)) continue;
        ax.forEach((n, f) => { const w = Math.max(0, dot3(n, k.dir)); for (let j = 0; j < 3; j++) p.light[f * 3 + j] += k.col[j] * w; });
        continue;
      }
      if (k.L.type === 3 ? !seesSky(at, k.dir) : !clearPath(at, k.L.origin)) continue;
      chosen.push(k);
    }
    if (chosen.length) p.dlights = chosen.flatMap((k) => [...k.dir, ...k.col]);
  }
  }
}

/** Unpack LZMA-compressed lumps (and drop lumps that point outside the file) into a new buffer. */
// The lumps loadBsp reads. Of what a map has twice, for the plain and the high range light, it takes one: [read, instead of]
/** nothing but zeros in a part of the file? */
export const blank = (u8, l) => { for (let i = l.ofs, e = l.ofs + l.len; i < e; i++) if (u8[i]) return false; return true; };
export const READ_LUMPS = new Set([...Object.values(L), 15, 35, 51, 52, 54, 55, 56]);
export const INSTEAD = [[L.LIGHT, L.LIGHT_HDR], [L.LIGHT, L.FACES_HDR], [52, 51], [56, 55], [15, 54]];
function unpackLumps(buffer, old = null, hdr = false) { // old: everything, by the older decoder (?old)
  const size = buffer.byteLength, u8 = new Uint8Array(buffer), dv = new DataView(buffer);
  const extra = [];
  let bad = false, end = (size + 3) & ~3;
  // packed lumps nothing reads are left out (as if empty): the second set of light alone took a second
  const has = (i) => { const o = dv.getInt32(8 + i * 16, true), n = dv.getInt32(12 + i * 16, true); return o >= 0 && n > 0 && o + n <= size; };
  const unread = new Set(hdr && has(L.LIGHT_HDR) ? [L.LIGHT, L.FACES, 52, 56, 15].filter((i) => has({ [L.LIGHT]: L.LIGHT_HDR, [L.FACES]: L.FACES_HDR, 52: 51, 56: 55, 15: 54 }[i])) : INSTEAD.filter(([a]) => has(a)).map(([, b]) => b));
  for (let i = 0; i < 64; i++) {
    const h = 8 + i * 16, ofs = dv.getInt32(h, true); let len = dv.getInt32(h + 4, true);
    // a file a few bytes short (tr_walkway_rc2: the zero that ends its entity list): what is there still counts
    if (ofs >= 0 && ofs < size && ofs + len > size && ofs + len - size <= 4) { len = size - ofs; extra.push({ h, len }); }
    if (ofs < 0 || len < 0 || ofs + len > size) { bad = true; extra.push({ h, data: null }); continue; }
    if (i !== 40 && len > 17 && isValveLzma(u8, ofs)) {
      if (!old && (unread.has(i) || !READ_LUMPS.has(i))) { extra.push({ h, data: null }); continue; }
      const data = (old || decodeValveLzma)(u8, ofs);
      extra.push({ h, data, at: end });
      end += (data.length + 3) & ~3;
    }
  }
  if (!extra.length && !bad) return buffer;
  const nb = new Uint8Array(end);
  nb.set(u8);
  const ndv = new DataView(nb.buffer);
  for (const e of extra) {
    if (e.len) { ndv.setInt32(e.h + 4, e.len, true); continue; }
    if (!e.data) { ndv.setInt32(e.h, 0, true); ndv.setInt32(e.h + 4, 0, true); continue; }
    nb.set(e.data, e.at);
    ndv.setInt32(e.h, e.at, true); ndv.setInt32(e.h + 4, e.data.length, true); ndv.setInt32(e.h + 12, 0, true);
  }
  return nb.buffer;
}

/**
 * func_tracktrain spawns at its first path_track (keyvalue "target"), "height" units above it; what is
 * parented to the train or held to it by a phys_constraint (the payload cart prop) moves with it.
 */
function placeTrains(ents, props) {
  const byName = new Map();
  for (const e of ents) if (e.name) byName.set(e.name.toLowerCase(), e);
  for (const t of ents) {
    if (t.cls !== 'func_tracktrain' || !t.kv.target || !t.name) continue;
    const path = byName.get(t.kv.target.toLowerCase());
    if (!path) continue;
    const h = Number(t.kv.height) || 0;
    const d = [path.origin[0] - t.origin[0], path.origin[1] - t.origin[1], path.origin[2] + h - t.origin[2]];
    if (!d[0] && !d[1] && !d[2]) continue;
    const name = t.name.toLowerCase(), riders = new Set([t]);
    for (const e of ents) {
      if ((e.kv.parentname || '').toLowerCase().split(',')[0] === name) riders.add(e);
      if (e.cls === 'phys_constraint' || e.cls === 'phys_lengthconstraint' || e.cls === 'phys_ballsocket') {
        const a1 = (e.kv.attach1 || '').toLowerCase(), a2 = (e.kv.attach2 || '').toLowerCase();
        const other = a1 === name ? a2 : a2 === name ? a1 : '';
        if (other && byName.has(other)) riders.add(byName.get(other));
      }
    }
    for (const e of riders) {
      e.origin = [e.origin[0] + d[0], e.origin[1] + d[1], e.origin[2] + d[2]];
      const p = e.prop >= 0 ? props[e.prop] : null;
      if (p && p.origin !== e.origin) p.origin = [p.origin[0] + d[0], p.origin[1] + d[1], p.origin[2] + d[2]];
    }
  }
}

/**
 * Loose props (prop_physics*) fall when the map starts; there is no object physics here, so they are put straight down onto what is
 * below them: the map, solid props, others that fell before. Not those that start asleep (spawnflag 1: they hang where they are until
 * touched), cannot move (8, or only after damage or force), or are held (parent, constraint). Unlike the game they do not tip or roll.
 */
function settleProps(out, phyOf) {
  const held = new Set(), low = (v) => (v || '').toLowerCase();
  for (const e of out.entities) if (/^phys_/.test(e.cls)) for (const k of ['attach1', 'attach2']) if (e.kv[k]) held.add(low(e.kv[k]));
  const loose = [];
  for (const p of out.props) {
    const e = p.ent >= 0 ? out.entities[p.ent] : null;
    if (!e || !/^prop_physics/.test(e.cls) || p.hidden || p.modelIndex < 0) continue;
    const kv = e.kv, hulls = phyOf.get(p.modelIndex);
    if (!hulls || (Number(kv.spawnflags) & 9) || kv.parentname || Number(kv.damagetoenablemotion) > 0 || Number(kv.forcetoenablemotion) > 0 || (e.name && held.has(low(e.name)))) continue;
    const R = angleMatrix(p.angles), at = (q) => [0, 1, 2].map((k) => R[k * 3] * q[0] + R[k * 3 + 1] * q[1] + R[k * 3 + 2] * q[2] + p.origin[k]);
    const shape = hulls.map((h) => {
      const pts = h.points.map(at), min = [0, 1, 2].map((k) => Math.min(...pts.map((q) => q[k]))), max = [0, 1, 2].map((k) => Math.max(...pts.map((q) => q[k])));
      return { pts, min, max, planes: h.planes.map(({ n, d }) => { const m = [0, 1, 2].map((k) => R[k * 3] * n[0] + R[k * 3 + 1] * n[1] + R[k * 3 + 2] * n[2]); return { n: m, d: d + dot3(m, p.origin) }; }) };
    });
    loose.push({ p, e, shape, bottom: Math.min(...shape.map((h) => h.min[2])) });
  }
  loose.sort((a, b) => a.bottom - b.bottom);
  // how far a box can go straight down before it meets a convex solid: 0 when already in it, Infinity when it passes
  const down = (br, c, h) => {
    let enter = -Infinity, leave = Infinity;
    for (const { n, d } of br.planes) {
      const o = dot3(n, c) - d - Math.abs(n[0]) * h[0] - Math.abs(n[1]) * h[1] - Math.abs(n[2]) * h[2];
      if (Math.abs(n[2]) < 1e-6) { if (o > -0.05) return Infinity; continue; }
      if (n[2] > 0) enter = Math.max(enter, o / n[2]); else leave = Math.min(leave, o / n[2]);
    }
    return enter < leave && leave > 0 ? Math.max(0, enter) : Infinity;
  };
  const solid = [...out.brushes.filter((b) => b.k !== 'clip'), ...out.bodies.filter((b) => b.solid).flatMap((b) => b.brushes)], ground = out.terrain && new Terrain(out.terrain), MOST = 1024; let n = 0;
  for (const l of loose) {
    const mn = [0, 1].map((k) => Math.min(...l.shape.map((h) => h.min[k]))), mx = [0, 1].map((k) => Math.max(...l.shape.map((h) => h.max[k]))), top = Math.max(...l.shape.map((h) => h.max[2]));
    const under = (b) => b.min[0] < mx[0] && b.max[0] > mn[0] && b.min[1] < mx[1] && b.max[1] > mn[1] && b.min[2] < top && b.max[2] > l.bottom - MOST;
    const near = solid.filter(under); let d = Infinity;
    if (ground) for (let i = 0; i < ground.count; i++) if (ground.box(i) && under(ground)) near.push(ground.get(i));
    for (const h of l.shape) {
      // its corners, and a slimmer box for what is too narrow for them to meet
      const c = [0, 1].map((k) => (h.min[k] + h.max[k]) / 2), half = [0, 1].map((k) => (h.max[k] - h.min[k]) * 0.35), t = Math.min(1, (h.max[2] - h.min[2]) / 2);
      for (const b of near) { for (const q of h.pts) d = Math.min(d, down(b, q, [0, 0, 0])); d = Math.min(d, down(b, [c[0], c[1], h.min[2] + t], [half[0], half[1], t])); if (!d) break; }
      if (!d) break;
    }
    if (d > 1 && d < MOST && !(out.water || []).some((w) => under(w) && w.max[2] > l.bottom - d)) {
      n++; l.e.origin = [l.e.origin[0], l.e.origin[1], l.e.origin[2] - d]; l.p.origin = [l.p.origin[0], l.p.origin[1], l.p.origin[2] - d]; l.p.fell = d;
      for (const h of l.shape) { h.min[2] -= d; h.max[2] -= d; for (const q of h.pts) q[2] -= d; for (const q of h.planes) q.d -= q.n[2] * d; }
    }
    solid.push(...l.shape); // the next ones may land on it
  }
  return n;
}

/** the props nothing holds: what propphysics.js moves, and of those the ones that push players out of themselves (pushaway.js) */
function looseProps(out, phyOf, massOf) {
  const held = new Set(), low = (v) => (v || '').toLowerCase(), list = [];
  for (const e of out.entities) if (/^phys_/.test(e.cls)) for (const k of ['attach1', 'attach2']) if (e.kv[k]) held.add(low(e.kv[k]));
  out.props.forEach((p, i) => {
    const e = p.ent >= 0 ? out.entities[p.ent] : null, hulls = phyOf.get(p.modelIndex);
    if (!e || !/^prop_physics/.test(e.cls) || !hulls || p.hidden || e.kv.parentname || (e.name && held.has(low(e.name)))) return;
    const pts = hulls.flatMap((h) => h.points), min = [0, 1, 2].map((k) => Math.min(...pts.map((q) => q[k]))), max = [0, 1, 2].map((k) => Math.max(...pts.map((q) => q[k])));
    const { mass, push, hit, debris } = propMode(out.models[p.modelIndex].propData, massOf.get(p.modelIndex) || 0, { ...e.kv, classname: e.cls }, max.map((x, k) => x - min[k]));
    const fixed = !!(Number(e.kv.spawnflags) & 8) || Number(e.kv.damagetoenablemotion) > 0 || Number(e.kv.forcetoenablemotion) > 0; // motion off until something breaks it loose
    list.push({ prop: i, R: angleMatrix(p.angles), o: p.origin, min, max, mass: Math.max(0.1, mass), push, hit, debris, fixed, hulls: hulls.map((h) => ({ points: h.points, planes: h.planes })), surf: out.models[p.modelIndex].surf || '' });
  });
  return list;
}

const ST0 = [0, 0, 0], ST1 = [0, 0, 0], ST2 = [0, 0, 0]; // loadBsp's dispST works in these
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------------------------------------------------------------- zip (pakfile)
/** a file as it lies in the zip ({ method, size, data }) -> its bytes */
export async function unpackZip({ method, size, data }) {
  if (method === 0) return data;
  if (method === 14) return lzmaDecode(data, 9, data[4], size); // LZMA: version(2) propSize(2) props(5) stream
  if (method === 8) return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  if (method === DXT_APART) return blocksTogether(data, size);
  if (method === WAV_FLAC) return wavBack(data, size);
  if (method === ARRANGED) return arrangedBack(data, size);
  throw new Error('unsupported zip method ' + method);
}
/** a texture tools/slimmap.mjs took its biggest levels from: its first size, kept in bytes the format does not use ('SLIM' at 44) */
const slimmed = (b) => (b[44] === 83 && b[45] === 76 && b[46] === 73 && b[47] === 77 ? [b[28] | (b[29] << 8), b[30] | (b[31] << 8)] : null);
/** Ours (tools/slimmap.mjs): a DXT texture with the colours of all its blocks in a row, then their patterns, which packs a tenth smaller.
 *  u32 bytes before the blocks (+ 2^31: blocks of 16 bytes), those bytes, up to a multiple of 4, then the rows */
export const DXT_APART = 0x5350, WAV_FLAC = 0x5351, ARRANGED = 0x5352; // the others: a sound kept as FLAC (flac.js), a file laid out to pack smaller (arrange.js)
export function blocksTogether(d, size) {
  if (d.byteOffset & 3) d = d.slice();
  const h = new DataView(d.buffer, d.byteOffset).getUint32(0, true), wide = h >= 0x80000000, st = h & 0x7fffffff, bs = wide ? 16 : 8, n = (size - st) / bs;
  const out = new Uint8Array(size), w = new Uint32Array(n * bs / 4), row = (at) => new Uint32Array(d.buffer, d.byteOffset + at, n);
  out.set(d.subarray(4, 4 + st)); let p = (4 + st + 3) & ~3;
  if (wide) {
    const v = new Uint16Array(w.buffer), a = new Uint16Array(d.buffer, d.byteOffset + p, n * 4), c = row(p + n * 8), i = row(p + n * 12); // alpha ends, alpha pattern, colours, pattern
    for (let k = 0, q = n; k < n; k++, q += 3) { const o = k * 8; v[o] = a[k]; v[o + 1] = a[q]; v[o + 2] = a[q + 1]; v[o + 3] = a[q + 2]; w[k * 4 + 2] = c[k]; w[k * 4 + 3] = i[k]; }
  } else { const c = row(p), i = row(p + n * 4); for (let k = 0; k < n; k++) { w[k * 2] = c[k]; w[k * 2 + 1] = i[k]; } }
  out.set(new Uint8Array(w.buffer), st); return out;
}
/** a cube map's file -> [{ size, faces: 6 of linear half floats }, ...], every size down to one pixel (bumps mirror through the small ones, or they glitter) */
export function cubeLevels(bytes) {
  const levels = [];
  for (let max = 128; max >= 1; max = levels.length ? levels.at(-1).size >> 1 : 0) {
    const faces = [];
    for (let f = 0; f < 6; f++) { const img = decodeVtf(bytes, max, 0, f); if (img && img.faces >= 6 && img.w === img.h) faces.push(img); }
    if (faces.length < 6 || (levels.length && faces[0].w !== max)) break;
    levels.push({ size: faces[0].w, faces: faces.map((f) => (f.half ? f.data : halfFace(f.data))) });
  }
  return levels;
}
function readZip(buffer, l) {
  const files = new Map();
  if (!l.len) return files;
  const dv = new DataView(buffer, l.ofs, l.len);
  const u8 = new Uint8Array(buffer, l.ofs, l.len);
  // end of central directory
  let eocd = -1;
  for (let i = l.len - 22; i >= Math.max(0, l.len - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return files;
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder('latin1');
  for (let k = 0; k < count && p + 46 <= l.len; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen)).toLowerCase().replace(/\\/g, '/');
    p += 46 + nlen + xlen + clen;
    files.set(name, {
      size: usize,
      raw() {
        const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
        return { method, size: usize, data: u8.slice(start, start + csize) };
      },
      read() { return unpackZip(this.raw()); },
      // to read through at once and not keep: the map's own bytes when they lie there unpacked
      async view() { if (method) return this.read(); const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true); return u8.subarray(start, start + csize); },
    });
  }
  return files;
}

// ---------------------------------------------------------------- VTF
const FMT = { RGBA8888: 0, ABGR8888: 1, RGB888: 2, BGR888: 3, I8: 5, IA88: 6, A8: 8, ARGB8888: 11, BGRA8888: 12, DXT1: 13, DXT3: 14, DXT5: 15, BGRX8888: 16, DXT1A: 20 };
function imageSize(fmt, w, h) {
  const bw = Math.max(1, (w + 3) >> 2), bh = Math.max(1, (h + 3) >> 2);
  switch (fmt) {
    case FMT.DXT1: case FMT.DXT1A: return bw * bh * 8;
    case FMT.DXT3: case FMT.DXT5: return bw * bh * 16;
    case FMT.RGBA8888: case FMT.ABGR8888: case FMT.ARGB8888: case FMT.BGRA8888: case FMT.BGRX8888: return w * h * 4;
    case FMT.RGB888: case FMT.BGR888: case 9: case 10: return w * h * 3;
    case FMT.I8: case FMT.A8: return w * h;
    case FMT.IA88: case 4: case 17: case 18: case 19: case 21: case 22: return w * h * 2;
    case 24: case 25: return w * h * 8;
    default: return -1;
  }
}

// alpha that is on or off (cut-out art): almost no texel in between
function cutoutAlpha(img) {
  const d = img.data, n = d.length / 4;
  let mid = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] >= 16 && d[i] < 240) mid++;
  return mid < n * 0.05;
}
// cube maps before version 7.5 carry a seventh face, a sphere map, unless the first frame says they do not
const facesOf = (dv, minor, flags) => (!(flags & 0x4000) ? 1 : minor < 5 && dv.getUint16(26, true) !== 0xffff ? 7 : 6);
/**
 * A picture the graphics card can take as it lies in the file (DXT1, 3, 5): its levels up to maxSize, still compressed, a quarter to an
 * eighth of the size. { w, h, fmt, mips: [{ data, width, height }], alpha, cutout } or null when it has to be decoded: another format,
 * no smaller levels in the file, or a size the card does not take compressed.
 */
export function packedVtf(bytes, maxSize = 1024) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 64 || dv.getUint32(0, true) !== 0x00465456) return null;
  const minor = dv.getUint32(8, true), W = dv.getUint16(16, true), H = dv.getUint16(18, true), flags = dv.getUint32(20, true), frames = Math.max(1, dv.getUint16(24, true)), fmt = dv.getInt32(52, true), count = bytes[56];
  if (![FMT.DXT1, FMT.DXT1A, FMT.DXT3, FMT.DXT5].includes(fmt) || facesOf(dv, minor, flags) > 1 || (minor >= 2 && dv.getUint16(63, true) > 1)) return null;
  const lowFmt = dv.getInt32(57, true), lowW = bytes[61], lowH = bytes[62]; let start = -1;
  if (minor >= 3) for (let i = 0, n = dv.getUint32(68, true); i < n; i++) { const o = 80 + i * 8; if (bytes[o] === 0x30 && !bytes[o + 1] && !bytes[o + 2]) start = dv.getUint32(o + 4, true); }
  if (start < 0) start = dv.getUint32(12, true) + (lowFmt >= 0 && lowW ? imageSize(lowFmt, lowW, lowH) : 0);
  const dim = (l) => [Math.max(1, W >> l), Math.max(1, H >> l)];
  let first = 0; while (first < count - 1 && Math.max(W >> first, H >> first) > maxSize) first++;
  const [w, h] = dim(first); if (w % 4 || h % 4 || (count - first < 2 && Math.max(w, h) > 4)) return null;
  // smallest level first in the file; within a level its frames, of which the first is drawn
  const at = []; let o = start; for (let l = count - 1; l >= first; l--) { const n = imageSize(fmt, ...dim(l)); at[l] = [o, n]; o += n * frames; }
  if (o - (frames - 1) * at[first][1] > bytes.byteLength) return null;
  const all = new Uint8Array(at.slice(first).reduce((s, x) => s + x[1], 0)), mips = []; let q = 0;
  for (let l = first; l < count; l++) { const [a, n] = at[l], [width, height] = dim(l); all.set(bytes.subarray(a, a + n), q); mips.push({ data: all.subarray(q, q + n), width, height }); q += n; }
  return { w, h, fmt: fmt === FMT.DXT5 ? 'dxt5' : fmt === FMT.DXT3 ? 'dxt3' : 'dxt1', mips, ...packedAlpha(mips[0].data, w, h, fmt), frames };
}
/** the same answers as decodeDxt and cutoutAlpha give, from the alpha parts of the blocks alone */
function packedAlpha(src, w, h, fmt) {
  const one = fmt === FMT.DXT1 || fmt === FMT.DXT1A, size = one ? 8 : 16, n = src.length / size, a = new Uint8Array(8); let low = false, mid = 0;
  for (let b = 0; b < n; b++) {
    const o = b * size;
    if (one) { // see-through texels only in blocks of the three-colour kind
      if ((src[o] | src[o + 1] << 8) > (src[o + 2] | src[o + 3] << 8)) continue;
      if (!low) for (let i = 4; i < 8 && !low; i++) for (let k = 0; k < 8; k += 2) if ((src[o + i] >> k & 3) === 3) { low = true; break; }
      if (low) break;
    } else if (fmt === FMT.DXT3) for (let i = 0; i < 8; i++) for (const v of [(src[o + i] & 15) * 17, (src[o + i] >> 4) * 17]) { if (v < 250) low = true; if (v >= 16 && v < 240) mid++; }
    else {
      const x = src[o], y = src[o + 1]; if (x === 255 && y === 255) continue;
      a[0] = x; a[1] = y;
      if (x > y) for (let i = 1; i < 7; i++) a[i + 1] = ((7 - i) * x + i * y) / 7 | 0; else { for (let i = 1; i < 5; i++) a[i + 1] = ((5 - i) * x + i * y) / 5 | 0; a[6] = 0; a[7] = 255; }
      for (let t = 0; t < 2; t++) { let bits = src[o + 2 + t * 3] | src[o + 3 + t * 3] << 8 | src[o + 4 + t * 3] << 16; for (let i = 0; i < 8; i++, bits >>= 3) { const v = a[bits & 7]; if (v < 250) low = true; if (v >= 16 && v < 240) mid++; } }
    }
  }
  return { alpha: low, cutout: low && mid < w * h * 0.05 };
}
/** Decode the largest mip level not bigger than maxSize. Returns {w, h, data: RGBA Uint8Array, alpha} or null. */
export function decodeVtf(bytes, maxSize = 1024, frame = 0, face = 0) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== 0x00465456) return null; // "VTF\0"
  const minor = dv.getUint32(8, true);
  const headerSize = dv.getUint32(12, true);
  const W = dv.getUint16(16, true), H = dv.getUint16(18, true);
  const flags = dv.getUint32(20, true);
  const frames = Math.max(1, dv.getUint16(24, true));
  const fmt = dv.getInt32(52, true);
  const mips = bytes[56];
  const lowFmt = dv.getInt32(57, true), lowW = bytes[61], lowH = bytes[62];
  const depth = minor >= 2 ? Math.max(1, dv.getUint16(63, true)) : 1;
  const faces = facesOf(dv, minor, flags);
  let dataStart = -1;
  if (minor >= 3) {
    const n = dv.getUint32(68, true);
    for (let i = 0; i < n; i++) {
      const o = 80 + i * 8;
      if (bytes[o] === 0x30 && bytes[o + 1] === 0 && bytes[o + 2] === 0) dataStart = dv.getUint32(o + 4, true);
    }
  }
  if (dataStart < 0) dataStart = headerSize + (lowFmt >= 0 && lowW ? imageSize(lowFmt, lowW, lowH) : 0);
  if (imageSize(fmt, 4, 4) < 0) return null;
  // mip levels are stored smallest first
  let level = 0;
  while (level < mips - 1 && Math.max(W >> level, H >> level) > maxSize) level++;
  let off = dataStart;
  for (let m = mips - 1; m > level; m--) off += imageSize(fmt, Math.max(1, W >> m), Math.max(1, H >> m)) * frames * faces * Math.max(1, depth >> m);
  const w = Math.max(1, W >> level), h = Math.max(1, H >> level);
  const size = imageSize(fmt, w, h);
  // within a mip level: frames, each with its faces (cube maps), each with its depth slices
  off += (Math.min(frame, frames - 1) * faces + Math.min(face, faces - 1)) * size * Math.max(1, depth >> level);
  if (off + size > bytes.byteLength) return null;
  const src = bytes.subarray(off, off + size);
  if (fmt === 24) return { w, h, data: new Uint16Array(src.slice().buffer), alpha: false, frames, faces, half: true }; // RGBA16161616F: linear half floats, only cube maps
  const rgba = new Uint8Array(w * h * 4);
  let alpha = false;
  const px = (i, r, g, b, a) => { rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b; rgba[i + 3] = a; if (a < 250) alpha = true; };
  switch (fmt) {
    case FMT.DXT1: case FMT.DXT1A: case FMT.DXT3: case FMT.DXT5: alpha = decodeDxt(src, w, h, fmt, rgba); break;
    case FMT.RGBA8888: for (let i = 0; i < w * h; i++) px(i * 4, src[i * 4], src[i * 4 + 1], src[i * 4 + 2], src[i * 4 + 3]); break;
    case FMT.ABGR8888: for (let i = 0; i < w * h; i++) px(i * 4, src[i * 4 + 3], src[i * 4 + 2], src[i * 4 + 1], src[i * 4]); break;
    case FMT.ARGB8888: for (let i = 0; i < w * h; i++) px(i * 4, src[i * 4 + 1], src[i * 4 + 2], src[i * 4 + 3], src[i * 4]); break;
    case FMT.BGRA8888: for (let i = 0; i < w * h; i++) px(i * 4, src[i * 4 + 2], src[i * 4 + 1], src[i * 4], src[i * 4 + 3]); break;
    case FMT.BGRX8888: for (let i = 0; i < w * h; i++) px(i * 4, src[i * 4 + 2], src[i * 4 + 1], src[i * 4], 255); break;
    case FMT.RGB888: case 9: for (let i = 0; i < w * h; i++) px(i * 4, src[i * 3], src[i * 3 + 1], src[i * 3 + 2], 255); break;
    case FMT.BGR888: case 10: for (let i = 0; i < w * h; i++) px(i * 4, src[i * 3 + 2], src[i * 3 + 1], src[i * 3], 255); break;
    case FMT.I8: for (let i = 0; i < w * h; i++) px(i * 4, src[i], src[i], src[i], 255); break;
    case FMT.IA88: for (let i = 0; i < w * h; i++) px(i * 4, src[i * 2], src[i * 2], src[i * 2], src[i * 2 + 1]); break;
    case FMT.A8: for (let i = 0; i < w * h; i++) px(i * 4, 255, 255, 255, src[i]); break;
    default: return null;
  }
  return { w, h, data: rgba, alpha, frames, faces };
}

/**
 * The same VTF without its mip levels larger than maxSize (they are stored last, so the file is cut short and the
 * header gets the new size and mip count). Returns the input unchanged when nothing is cut or the layout is unusual.
 * Used for hosted content: the viewer never decodes game textures above 512 px.
 */
export function shrinkVtf(bytes, maxSize = 512) {
  if (bytes.byteLength < 64) return bytes;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== 0x00465456) return bytes;
  const minor = dv.getUint32(8, true), headerSize = dv.getUint32(12, true);
  const W = dv.getUint16(16, true), H = dv.getUint16(18, true), flags = dv.getUint32(20, true);
  const frames = Math.max(1, dv.getUint16(24, true)), fmt = dv.getInt32(52, true), mips = bytes[56];
  const lowFmt = dv.getInt32(57, true), lowW = bytes[61], lowH = bytes[62];
  const depth = minor >= 2 ? Math.max(1, dv.getUint16(63, true)) : 1, faces = facesOf(dv, minor, flags);
  if (imageSize(fmt, 4, 4) < 0 || mips < 2) return bytes;
  let dataStart = -1;
  if (minor >= 3) {
    const n = dv.getUint32(68, true);
    for (let i = 0; i < n; i++) {
      const o = 80 + i * 8;
      if (bytes[o] === 0x30 && bytes[o + 1] === 0 && bytes[o + 2] === 0) dataStart = dv.getUint32(o + 4, true);
    }
    // another resource stored after the image data would be cut off: keep the file whole
    for (let i = 0; i < n; i++) {
      const o = 80 + i * 8;
      if (!(bytes[o + 3] & 2) && dv.getUint32(o + 4, true) > dataStart && dataStart >= 0) return bytes;
    }
  }
  if (dataStart < 0) dataStart = headerSize + (lowFmt >= 0 && lowW ? imageSize(lowFmt, lowW, lowH) : 0);
  let level = 0;
  while (level < mips - 1 && Math.max(W >> level, H >> level) > maxSize) level++;
  if (!level) return bytes;
  let end = dataStart;
  for (let m = mips - 1; m >= level; m--) end += imageSize(fmt, Math.max(1, W >> m), Math.max(1, H >> m)) * frames * faces * Math.max(1, depth >> m);
  if (end > bytes.byteLength) return bytes;
  const out = bytes.slice(0, end), odv = new DataView(out.buffer);
  odv.setUint16(16, Math.max(1, W >> level), true);
  odv.setUint16(18, Math.max(1, H >> level), true);
  out[56] = mips - level;
  if (minor >= 2) odv.setUint16(63, Math.max(1, depth >> level), true);
  return out;
}

function decodeDxt(src, w, h, fmt, out) {
  const bw = Math.max(1, (w + 3) >> 2), bh = Math.max(1, (h + 3) >> 2);
  const blockSize = fmt === FMT.DXT1 || fmt === FMT.DXT1A ? 8 : 16;
  const col = new Uint8Array(16), alpha = new Uint8Array(16);
  let hasAlpha = false;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    const o = (by * bw + bx) * blockSize;
    let co = o;
    alpha.fill(255);
    if (fmt === FMT.DXT3) {
      for (let i = 0; i < 8; i++) { const b = src[o + i]; alpha[i * 2] = (b & 15) * 17; alpha[i * 2 + 1] = (b >> 4) * 17; }
      co = o + 8;
    } else if (fmt === FMT.DXT5) {
      const a0 = src[o], a1 = src[o + 1];
      const pal = [a0, a1];
      if (a0 > a1) for (let i = 1; i < 7; i++) pal.push(((7 - i) * a0 + i * a1) / 7 | 0);
      else { for (let i = 1; i < 5; i++) pal.push(((5 - i) * a0 + i * a1) / 5 | 0); pal.push(0, 255); }
      let bits = 0, nb = 0, bi = o + 2;
      for (let i = 0; i < 16; i++) {
        while (nb < 3) { bits |= src[bi++] << nb; nb += 8; }
        alpha[i] = pal[bits & 7]; bits >>= 3; nb -= 3;
      }
      co = o + 8;
    }
    const c0 = src[co] | (src[co + 1] << 8), c1 = src[co + 2] | (src[co + 3] << 8);
    const r0 = (c0 >> 11) * 255 / 31, g0 = ((c0 >> 5) & 63) * 255 / 63, b0 = (c0 & 31) * 255 / 31;
    const r1 = (c1 >> 11) * 255 / 31, g1 = ((c1 >> 5) & 63) * 255 / 63, b1 = (c1 & 31) * 255 / 31;
    const pal = [[r0, g0, b0, 255], [r1, g1, b1, 255]];
    if (c0 > c1 || blockSize === 16) {
      pal.push([(2 * r0 + r1) / 3, (2 * g0 + g1) / 3, (2 * b0 + b1) / 3, 255], [(r0 + 2 * r1) / 3, (g0 + 2 * g1) / 3, (b0 + 2 * b1) / 3, 255]);
    } else {
      pal.push([(r0 + r1) / 2, (g0 + g1) / 2, (b0 + b1) / 2, 255], [0, 0, 0, 0]);
    }
    const idx = src[co + 4] | (src[co + 5] << 8) | (src[co + 6] << 16) | (src[co + 7] << 24);
    for (let i = 0; i < 16; i++) {
      const x = bx * 4 + (i & 3), y = by * 4 + (i >> 2);
      if (x >= w || y >= h) continue;
      const c = pal[(idx >>> (i * 2)) & 3];
      const a = Math.min(c[3], alpha[i]);
      if (a < 250) hasAlpha = true;
      const t = (y * w + x) * 4;
      out[t] = c[0]; out[t + 1] = c[1]; out[t + 2] = c[2]; out[t + 3] = a;
    }
  }
  return hasAlpha;
}

function readStaticProps(dv, u8, ofs, len, ver, out) {
  const go = out.version === 21; // CS:GO: a colour and (version 11) a size for each
  let o = ofs;
  const nDict = dv.getInt32(o, true); o += 4;
  const names = [];
  for (let i = 0; i < nDict; i++) {
    let e = o; while (e < o + 128 && u8[e]) e++;
    names.push(new TextDecoder('latin1').decode(u8.subarray(o, e)).toLowerCase().replace(/\\/g, '/'));
    o += 128;
  }
  const nLeaf = dv.getInt32(o, true); o += 4;
  const leafList = new Uint16Array(nLeaf);
  for (let k = 0; k < nLeaf; k++) leafList[k] = dv.getUint16(o + k * 2, true);
  o += nLeaf * 2;
  const n = dv.getInt32(o, true); o += 4;
  if (!n) return;
  const size = Math.floor((ofs + len - o) / n);
  const f = (k) => dv.getFloat32(k, true);
  for (let i = 0; i < n; i++, o += size) {
    const origin = [f(o), f(o + 4), f(o + 8)], angles = [f(o + 12), f(o + 16), f(o + 20)];
    const type = dv.getUint16(o + 24, true);
    const solid = u8[o + 30], flags = u8[o + 31];
    const skin = dv.getInt32(o + 32, true);
    const lightingOrigin = flags & 2 ? [f(o + 44), f(o + 48), f(o + 52)] : null; // STATIC_PROP_USE_LIGHTING_ORIGIN
    if (!names[type]) continue;
    // fade distances (lump version 4 and later): the prop is not drawn beyond the end, like the game
    const fade = ver >= 4 && size >= 44 ? fadeRange(f(o + 36), f(o + 40)) : null;
    const first = dv.getUint16(o + 26, true), cnt = dv.getUint16(o + 28, true);
    const leaves = first + cnt <= nLeaf && cnt ? Array.from(leafList.subarray(first, first + cnt)) : null;
    out.props.push({ model: names[type], origin, angles, skin, solid, ent: -1, hidden: false, color: go && size >= 68 ? [u8[o + 64], u8[o + 65], u8[o + 66]] : [255, 255, 255], ...(go && size >= 68 && u8[o + 67] < 255 ? { clear: u8[o + 67] / 255 } : {}), lightingOrigin, isStatic: true, spIndex: i, fade, leaves });
    if (go && size >= 76 && dv.getUint32(o + 72, true) & 1) out.props.at(-1).noShadow = true; // (flag 0x10 is for the older shadows: Nuke's wires have it and throw one)
    if (go && ver >= 11 && size >= 80) { const s = f(o + 76); if (s > 0 && Math.abs(s - 1) > 1e-4) out.props.at(-1).scale = s; } // "uniformscale"
  }
}

/** Source QAngle (pitch, yaw, roll in degrees) -> row-major 3x3 rotation (Rz(yaw) * Ry(pitch) * Rx(roll)) */
/**
 * A .vhv file: header (version, model checksum, flags, vertex size, vertex count, mesh count), then per mesh
 * (lod, vertex count, offset). Colours are BGRA bytes per LOD 0 vertex. Returns one RGB Uint8Array per
 * mesh of the loaded model (in its vertex order), or null if the file does not fit the model.
 */
const LIN = Float32Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.2));
// CS:GO: the light baked for props is without the sun, which the game draws as it goes; how much of it reaches a vertex is the fourth byte:
// 85 times d * (1 + d) / 2 for a vertex turned by d (cosine) to the sun, the same on every map (sunshadow.js; lightmaps have three times as much)
const SUN_SHARE = Float32Array.from({ length: 256 }, (_, v) => Math.min(1, (Math.sqrt(1 + 8 * v / 85) - 1) / 2));
/** the sun's light on a surface that faces it, linear, as the lightmaps have it */
const sunOf = (s) => { const c = s && (s.colorHDR && s.colorHDR[0] >= 0 && s.colorHDR.length > 3 ? s.colorHDR : s.color); return c && c.length > 3 ? [0, 1, 2].map((k) => (c[k] / 255) ** 2.2 * c[3] / 255 * (c === s.colorHDR ? s.scaleHDR : 1)) : null; };
/** tools/csgo/sunpack.mjs: the fourth bytes, which the maps in the bucket are without: static prop -> a byte a vertex */
function sunFile(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), n = dv.getUint32(4, true), m = new Map(); if (dv.getUint32(0, true) !== 0x314e5553) return null;
  for (let k = 0, at = 8 + n * 8; k < n; k++) { const len = dv.getUint32(12 + k * 8, true); m.set(dv.getUint32(8 + k * 8, true), u8.subarray(at, at + len)); at += len; }
  return m;
}
function vertexLighting(bytes, model, sun = null, sunBytes = null) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = dv.getInt32(0, true), checksum = dv.getUint32(4, true), vsize = dv.getUint32(12, true), nMesh = dv.getInt32(20, true);
  if (version !== 2 || vsize < 3 || (model.checksum !== undefined && checksum !== model.checksum)) return null;
  const lod0 = []; let first = 0;
  for (let k = 0; k < nMesh; k++) {
    const o = 40 + k * 28;
    if (dv.getUint32(o, true) === 0) { const count = dv.getUint32(o + 4, true); lod0.push({ count, offset: dv.getUint32(o + 8, true), first }); first += count; }
  }
  if (sunBytes && sunBytes.length !== first) sunBytes = null;
  const out = [];
  for (const me of model.meshes) {
    // vrad lights LOD 0 vertex by vertex in strip group order, the same order the mesh was built in
    const h = lod0[me.studioMesh], n = me.positions.length / 3;
    if (!h || h.count !== n || h.offset + n * vsize > bytes.length) return null;
    const rgb = new Uint8Array(n * 3);
    for (let i = 0; i < n; i++) {
      const o = h.offset + i * vsize;
      if (vsize < 12) { rgb[i * 3] = bytes[o + 2]; rgb[i * 3 + 1] = bytes[o + 1]; rgb[i * 3 + 2] = bytes[o]; continue; }
      // CS:GO: three colours, the light from the three directions of a bump map's basis. Their mean is the light on the plain surface
      for (let c = 0; c < 3; c++) rgb[i * 3 + c] = Math.round(255 * Math.pow((LIN[bytes[o + 2 - c]] + LIN[bytes[o + 6 - c]] + LIN[bytes[o + 10 - c]]) / 3, 1 / 2.2));
    }
    if (sun) rgb.sun = new Uint8Array(n);
    if (sun && (vsize === 12 || sunBytes)) for (let i = 0; i < n; i++) {
      const v = vsize === 12 ? bytes[h.offset + i * 12 + 3] : sunBytes[h.first + i], s = SUN_SHARE[v]; if (!s) continue; rgb.sun[i] = Math.min(254, v * 3);
      for (let c = 0; c < 3; c++) { const q = i * 3 + c; rgb[q] = Math.min(255, Math.round(127.5 * (LIN[rgb[q]] * 2 ** 2.2 + sun[c] * s) ** (1 / 2.2))); } // a byte is the light's root, 127.5 for 1
    }
    out.push(rgb);
  }
  return out;
}

const turned = (R, q) => [0, 1, 2].map((k) => R[k * 3] * q[0] + R[k * 3 + 1] * q[1] + R[k * 3 + 2] * q[2]);
export function angleMatrix(a) {
  const D = Math.PI / 180;
  const sp = Math.sin(a[0] * D), cp = Math.cos(a[0] * D), sy = Math.sin(a[1] * D), cy = Math.cos(a[1] * D);
  const sr = Math.sin((a[2] || 0) * D), cr = Math.cos((a[2] || 0) * D);
  return [cp * cy, sr * sp * cy - cr * sy, cr * sp * cy + sr * sy,
    cp * sy, sr * sp * sy + cr * cy, cr * sp * sy - sr * cy,
    -sp, sr * cp, cr * cp];
}
