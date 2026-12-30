// The bundle of TF2's guns for the bucket (weapons.js SHOTS_FILE): their sounds, the pictures and letters of the ammo count and the scope.
// And what flies: its models with their materials, and the marks explosions leave.
// usage: node gunpack.mjs <tf2_guns.zip of gunfiles.html and tf2_shots.zip of shotfiles.html, unpacked into one folder> <files of tfserver.mjs (tf/resource/*.ttf)> <out>
// Then: node ../r2upload.mjs <out> <account> <bucket>
import fs from 'fs'; import path from 'path'; import { gzipSync } from 'zlib';
const at = (n) => import(new URL('../../assets/web/' + n, import.meta.url)), { SOUNDS, SHOTS_FILE, FLYERS, FX_FILES, FX_USED, FX_MORE, SPLASH, DOT_FILES, TEX_KEYS, readMaterial } = await at('weapons.js'), { packBundle } = await at('viewmodel.js'), { HUD_FILES } = await at('gunhud.js'), { IMPACT_MATS, BLINK } = await at('impacts.js');
const [zip, dep, out] = process.argv.slice(2), read = (p) => { const f = ['tf2_sound_misc', 'hl2_sound_misc', 'tf2_textures', 'hl2_textures'].map((a) => path.join(zip, a, p)).concat(path.join(dep, p)).find((x) => fs.existsSync(x)); return f && new Uint8Array(fs.readFileSync(f)); };
const list = [...new Set(Object.entries(SOUNDS).flatMap(([, s]) => s.waves))].map((w) => [w, read(w)]).filter(([, b]) => b), pics = HUD_FILES.map((p) => [p, read(p)]), lost = pics.filter(([, b]) => !b).map(([p]) => p);
if (lost.length) { console.error('missing', lost); process.exit(1); }
// models, the materials they name, the textures those name
const { modelMaterials } = await at('mdl.js'), { decodeVtf } = await at('bsp.js'), { parseKeyValues } = await at('vmf.js'), more = new Map(), gone = [], take = (p) => { if (!more.has(p)) { const b = read(p); if (b) more.set(p, b); else gone.push(p); } return more.get(p); };
for (const m of Object.values(FLYERS)) {
  for (const e of ['.mdl', '.vvd', '.dx90.vtx']) take(m + e);
  for (const n of modelMaterials(more.get(m + '.mdl'))) { const v = read(`materials/${n.toLowerCase()}.vmt`); if (!v) continue; more.set(`materials/${n.toLowerCase()}.vmt`, v); const kv = readMaterial(v); for (const k of TEX_KEYS) if (kv[k] && /[\\/]/.test(kv[k])) take(`materials/${String(kv[k]).toLowerCase().replace(/\\/g, '/').replace(/\.vtf$/, '')}.vtf`); }
}
DOT_FILES.forEach(take);
// particles: the files, and what the systems in use are drawn with
const { parsePcf } = await at('pcf.js'), defs = new Map(); for (const f of FX_FILES) { take(f); for (const [k, v] of parsePcf(more.get(f))) defs.set(k, v); }
const done = new Set(), fx = (n) => { n = n.toLowerCase(); if (done.has(n)) return; done.add(n); const d = defs.get(n); if (!d) { gone.push(n); return; }
  if (d.renderers.length) { const v = take('materials/' + d.material), kv = v && readMaterial(v); if (kv && kv.$basetexture) take(`materials/${String(kv.$basetexture).toLowerCase().replace(/\\/g, '/').replace(/\.vtf$/, '')}.vtf`); } d.children.forEach((c) => fx(c.name)); };
FX_USED.forEach(fx);
if (take(FX_MORE)) { for (const [k, v] of parsePcf(more.get(FX_MORE))) if (!defs.has(k)) defs.set(k, v); SPLASH.forEach(fx); }
// walls' dust and sparks (impacts.js)
for (const m of [...IMPACT_MATS, BLINK]) { const v = take('materials/' + m); if (v) take(`materials/${String(readMaterial(v).$basetexture).toLowerCase().replace(/\\/g, '/')}.vtf`); }
// scorches: cut out of the game's sheet, as markpack.mjs does with bullet marks
const txt = (p) => { const b = read(p); return b && parseKeyValues(new TextDecoder().decode(b)).children[0].kv, b ? Object.fromEntries(Object.entries(parseKeyValues(new TextDecoder().decode(b)).children[0].kv).map(([k, v]) => [k.toLowerCase(), v])) : null; }, scorch = [];
const pic = (name, t, x, y, w, h, k) => { const d = new Uint8Array(w * h * 4); for (let j = 0; j < h; j++) d.set(t.data.subarray(((y + j) * t.w + x) * 4, ((y + j) * t.w + x + w) * 4), j * w * 4); more.set('scorch/' + name, d); return { file: 'scorch/' + name, pw: w, ph: h, w: w * k, h: h * k, lit: 0 }; };
for (const n of ['scorch1_subrect', 'scorch2_subrect']) {
  const m = txt(`materials/decals/${n}.vmt`), on = m && txt(`materials/${m.$material.toLowerCase()}.vmt`), b = on && read(`materials/${on.$basetexture.toLowerCase().replace(/\\/g, '/')}.vtf`); if (!b) { gone.push(n); continue; }
  const [x, y] = m.$pos.split(/\s+/).map(Number), [w, h] = m.$size.split(/\s+/).map(Number), r = { world: pic(n, decodeVtf(b, 4096), x, y, w, h, Number(m.$decalscale) || 1) };
  const o = m.$modelmaterial && txt(`materials/${m.$modelmaterial.toLowerCase()}.vmt`), c = o && read(`materials/${o.$basetexture.toLowerCase().replace(/\\/g, '/')}.vtf`), t = c && decodeVtf(c, 4096); if (t) r.model = pic(n + '_model', t, 0, 0, t.w, t.h, Number(o.$decalscale) || 1); scorch.push(r);
}
if (scorch.length) more.set('scorch.json', new TextEncoder().encode(JSON.stringify(scorch)));
if (gone.length) console.log('not there:', gone.join(' '));
const z = gzipSync(packBundle([...list, ...pics, ...more]), { level: 9 }), f = path.join(out, SHOTS_FILE); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, z);
console.log(list.length, 'sounds,', pics.length, 'pictures and letters,', (z.length / 1e6).toFixed(2), 'MB');
