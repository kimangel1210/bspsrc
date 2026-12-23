// The extra CS:S list (css/more/): the game's own map content that no official map reads but a community map may.
// Same layout as the main bundle (index v2, packs), with no maps. Leaves out what a map does not show (weapons, players,
// characters, interface, editor and test files) and textures only used in ways the viewer does not draw (bump, masks).
// env: CSS_DATA, HL2_DATA as for cssexport.mjs, CSS_MAIN = the main bundle's folder (its index), CSS_OUT
const W = new URL('../../assets/web/', import.meta.url).href;
const core = await import(W + 'export-core.js');
const { openVpks, parseVpkDir } = await import(W + 'vpk.js');
const { parseKeyValues } = await import(W + 'vmf.js');
import fs from 'fs'; import path from 'path';
const D = process.env.CSS_DATA, H = process.env.HL2_DATA, OUT = process.env.CSS_OUT, MAIN = process.env.CSS_MAIN;
const open = async (dir, re) => openVpks(await Promise.all(fs.readdirSync(dir).filter((n) => re.test(n)).map(async (n) => ({ name: n, file: await fs.openAsBlob(path.join(dir, n)) }))));
const own = await open(path.join(D, 'cstrike'), /^cstrike_pak_\w+\.vpk$/), misc = await open(path.join(D, 'hl2'), /^hl2_misc_\w+\.vpk$/), tex = await open(H, /^hl2_textures_\w+\.vpk$/);
const get = (p) => own.get(p) || misc.get(p) || tex.get(p);
const all = new Set();
for (const f of [path.join(D, 'cstrike/cstrike_pak_dir.vpk'), path.join(D, 'hl2/hl2_misc_dir.vpk'), path.join(H, 'hl2_textures_dir.vpk')])
  for (const [p] of parseVpkDir(new Uint8Array(fs.readFileSync(f)).buffer)) all.add(p);

const CHARS = 'weapons|player|characters|hostages|humans|zombie\\w*|headcrab\\w*|antlion\\w*|alyx|barney|breen|eli|gman\\w*|kleiner|monk|mossman|odessa|vortigaunt|dog|police|charple|stalker|hevsuit|soldier_stripped|combine_(soldier|strider|scanner|advisor|dropship|helicopter)|gunship|ichthyosaur|leech|barnacle|manhack|shield_scanner|mortarsynth|synth|boxrocket_chell_head|items|shells|healthvial|blackout';
const TESTS = 'shadertest|perftest|ihvtest\\w*|worldcraft|editor|tools|error|matsys_regressiontest';
const SKIP_MAT = new RegExp(`^materials/(vgui|hud|console|overviews|editor|hlmv|vr|voice|debug|engine|scripted|customcubemaps|test_speakers|maps|${TESTS.replace('|tools|error', '')}|models/(${CHARS}|${TESTS}))/`);
const SKIP_MDL = new RegExp(`^models/(${CHARS}|${TESTS})/`);
const ROOT_MDL = /^models\/(crow|pigeon|seagull|airboat|buggy|roller|props?_\w+|error)\./; // the rest of models/*.mdl is characters
const wanted = (p) => p.startsWith('materials/') ? /\.(vmt|vtf)$/.test(p) && !SKIP_MAT.test(p) && !/_hdr(rt|lf|ft|bk|up|dn)?\.|\.hdr\.|\/skybox\/.*_hdr/.test(p) && !/^materials\/skybox\/.*hdr/.test(p)
  : p.startsWith('models/') && /\.(mdl|vvd|vtx|phy)$/.test(p) && !SKIP_MDL.test(p) && (p.split('/').length > 2 || ROOT_MDL.test(p));

const main = await core.readIndex(new Uint8Array(fs.readFileSync(path.join(MAIN, core.INDEX_NAME))));
const cand = [...all].filter((p) => wanted(p) && get(p)).sort();
// textures: which keys of any material name them
const norm = (t) => t.toLowerCase().replace(/\\/g, '/').replace(/^materials\//, '').replace(/\.vtf$/, '');
const drawn = new Set(), other = new Set();
for (const p of all) {
  if (!p.endsWith('.vmt')) continue;
  let root; try { root = parseKeyValues(new TextDecoder('latin1').decode(await get(p).read())).children[0]; } catch { continue; }
  if (!root) continue;
  for (const kv of [root.kv, ...root.children.map((c) => c.kv)]) for (const [k, v] of Object.entries(kv)) {
    if (!k.startsWith('$') || typeof v !== 'string') continue;
    const used = /^\$(basetexture2?|detail)$/.test(k) || (root.name === 'water' && /^\$(normalmap|bumpmap)$/.test(k));
    (used ? drawn : other).add(norm(v));
  }
}
const setOk = (p) => { const b = p.replace(/\.(mdl|vvd|phy|(dx80\.|dx90\.|sw\.)?vtx)$/, ''); return get(b + '.mdl') && get(b + '.vvd') && (get(b + '.dx90.vtx') || get(b + '.vtx') || get(b + '.dx80.vtx')); };
const pick = cand.filter((p) => {
  if (main.files.has(p)) return false;
  if (p.endsWith('.vtf')) { const n = norm(p); return drawn.has(n) || !other.has(n); }
  if (p.endsWith('.vtx')) return p.endsWith('.dx90.vtx') && setOk(p) || (p.endsWith('.vtx') && !/\.(dx80|dx90|sw)\.vtx$/.test(p) && setOk(p));
  return p.endsWith('.vmt') || setOk(p);
});
const files = new Map(), bad = [];
fs.mkdirSync(path.join(OUT, 'work/c'), { recursive: true });
const hold = new Map();
let i = 0; const raw = { vmt: 0, vtf: 0, mdl: 0 }, kept = { vmt: 0, vtf: 0, mdl: 0 }, num = { vmt: 0, vtf: 0, mdl: 0 };
for (const p of pick) {
  try {
    const b = await get(p).read(), h = core.hostedFile(p, b), k = /\.vmt$/.test(p) ? 'vmt' : /\.vtf$/.test(p) ? 'vtf' : 'mdl';
    if (!h.bytes.length) { bad.push(p + ' (empty)'); continue; }
    hold.set(p, h.bytes); files.set(p, { s: h.bytes.length, ...(h.orig ? { o: h.orig } : {}) });
    raw[k] += b.length; kept[k] += h.bytes.length; num[k]++;
  } catch (err) { bad.push(p + ' ' + err.message); }
}
// a map asks for its materials first, then models, then textures: each kind lies together, folder by folder
const kind = (p) => (p.endsWith('.vmt') ? 0 : p.endsWith('.vtf') ? 2 : 1);
const order = [...files.keys()].sort((a, b) => kind(a) - kind(b) || (a < b ? -1 : 1));
const set = core.packSet(), plan = core.planPacks(order, (p) => files.get(p).s);
fs.mkdirSync(path.join(OUT, 'packs', set), { recursive: true });
plan.packs.forEach((l, k) => fs.writeFileSync(path.join(OUT, core.packName(k, set)), Buffer.concat(l.map((p) => hold.get(p)))));
fs.writeFileSync(path.join(OUT, core.INDEX_NAME), await core.makeIndex(files, new Map(), [], plan, set));
fs.writeFileSync(path.join(OUT, 'work/unreadable.txt'), bad.join('\n'));
const mb = (o) => Object.entries(o).map(([k, v]) => `${k} ${(v / 1048576).toFixed(1)}`).join(', ');
console.log('candidates', cand.length, 'picked', pick.length, 'kept', JSON.stringify(num), '\nMB original:', mb(raw), '\nMB hosted:', mb(kept), '\npacks', plan.packs.length, 'index', fs.statSync(path.join(OUT, core.INDEX_NAME)).size, 'unreadable', bad.length, bad.slice(0, 5));
process.exit(0);
