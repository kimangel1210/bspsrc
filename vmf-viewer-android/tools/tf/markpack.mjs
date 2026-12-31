// The marks melee weapons leave (assets/web/marks.js) as one bundle for the bucket: marks.json, the pictures cut out of the game's sheets, and for
// TF2 and CS:S the sound of each material when struck (as MP3).
// csgo: everything is in the one folder, out of its server's files (tools/csgo/server).
// usage: node markpack.mjs <tf|css|csgo> <scripts and materials of tfserver.mjs> <tf2_marks.zip of marks.html, unpacked> <node_modules/wasm-media-encoders> <out>
// Then: node r2upload.mjs <out> <account> <bucket> [--prefix css/]
import fs from 'fs'; import path from 'path'; import vm from 'vm'; import { gzipSync } from 'zlib';
const W = new URL('../../assets/web/', import.meta.url), at = (n) => import(new URL(n, W)); const { parseKeyValues } = await at('vmf.js'), { parseSounds } = await at('ambient.js'), { packBundle, readBundle } = await at('viewmodel.js'), { MARK_FILE } = await at('marks.js'), { decodeVtf } = await at('bsp.js');
const [game, dir, zip, pkg, out] = process.argv.slice(2), css = game !== 'tf', hl2 = game === 'css' ? 'hl2/' : '', find = (l) => l.find((f) => fs.existsSync(f)), text = (p) => { const f = path.join(dir, p); return fs.existsSync(f) ? fs.readFileSync(f, 'latin1') : ''; };
// a game's own picture comes before the hl2 one of the same path
const vtf = (p) => { const f = find([path.join(dir, 'materials', p + '.vtf'), ...(css ? ['hl2_textures'] : ['tf2_textures', 'hl2_textures']).map((a) => path.join(zip, a, 'materials', p + '.vtf'))]); return f && new Uint8Array(fs.readFileSync(f)); };
const vmt = (p) => { const t = text(`materials/${p.toLowerCase()}.vmt`); if (!t) return null; const n = parseKeyValues(t).children[0]; return { shader: n.name.toLowerCase(), kv: Object.fromEntries(Object.entries(n.kv).map(([k, v]) => [k.toLowerCase(), v])) }; };
const low = (s) => String(s).toLowerCase().replace(/\\/g, '/'), nums = (s) => String(s).trim().split(/\s+/).map(Number), files = new Map(), sheets = new Map(), lost = [];
const sheet = (p) => { if (!sheets.has(p)) { const u = vtf(p); sheets.set(p, u ? decodeVtf(u, 4096) : null); if (!u) lost.push(p); } return sheets.get(p); };
const mat = (m) => (m.shader === 'decalmodulate' ? 0 : 1);
function cut(name, s, x, y, w, h) { const d = new Uint8Array(w * h * 4); for (let j = 0; j < h; j++) d.set(s.data.subarray(((y + j) * s.w + x) * 4, ((y + j) * s.w + x + w) * 4), j * w * 4); files.set(name, d); return { file: name, pw: w, ph: h }; }
function mark(name) { // decals/x_subrect -> { world, model }
  const m = vmt(name); if (!m || m.shader !== 'subrect') { lost.push(name); return null; }
  const on = vmt(low(m.kv.$material)), s = sheet(low(on.kv.$basetexture)), [x, y] = nums(m.kv.$pos), [w, h] = nums(m.kv.$size), k = Number(m.kv.$decalscale) || 1; if (!s) return null;
  const r = { world: { ...cut(low(name), s, x, y, w, h), w: w * k, h: h * k, lit: mat(on) } }, own = m.kv.$modelmaterial && vmt(low(m.kv.$modelmaterial));
  if (own) { const t = sheet(low(own.kv.$basetexture)), q = Number(own.kv.$decalscale) || 1; if (t) r.model = { ...cut(low(m.kv.$modelmaterial), t, 0, 0, t.w, t.h), w: t.w * q, h: t.h * q, lit: mat(own) }; }
  return r;
}
const list = parseKeyValues(text(css ? hl2 + 'scripts/decals_subrect.txt' : 'scripts/decals_subrect.txt')).children, letters = Object.fromEntries(Object.entries(list.find((n) => n.name.toLowerCase() === 'translationdata').kv).filter(([, v]) => v).map(([k, v]) => [k.toUpperCase(), v]));
const shoots = true, use = game === 'csgo' ? ['ManhackCut', ...new Set(Object.values(letters))].filter((n) => n !== 'Impact.Flesh' && list.some((x) => x.name.toLowerCase() === n.toLowerCase())) : [...(css ? ['ManhackCut'] : []), 'Impact.Concrete', 'Impact.Metal', 'Impact.Wood', 'Impact.Glass', 'Impact.Dirt', 'Impact.Sand', 'BulletProof'].filter((n) => list.some((x) => x.name.toLowerCase() === n.toLowerCase())), marks = {};
for (const n of use) marks[n] = Object.keys(list.find((x) => x.name.toLowerCase() === n.toLowerCase()).kv).map(mark).filter(Boolean);
// later files add to and override earlier ones, key by key; "base" gives what is not said
const raw = {}; for (const f of css ? [hl2 + 'scripts/surfaceproperties.txt', hl2 + 'scripts/surfaceproperties_hl2.txt', 'scripts/surfaceproperties_cs.txt'] : ['scripts/surfaceproperties.txt', 'scripts/surfaceproperties_hl2.txt', 'scripts/surfaceproperties_tf.txt']) for (const n of parseKeyValues(text(f)).children) Object.assign(raw[n.name.toLowerCase()] ??= {}, n.kv);
const get = (n, k, d = 0) => { const x = raw[(n || '').toLowerCase()]; return !x || d > 9 ? undefined : x[k] !== undefined ? x[k] : x.base ? get(x.base, k, d + 1) : n === 'default' ? undefined : get('default', k, d + 1); };
const surf = Object.fromEntries(Object.keys(raw).map((n) => [n, [String(get(n, 'gamematerial') || 'C').toUpperCase(), shoots ? get(n, 'bulletimpact') || '' : '', ...(game === 'csgo' ? [Number(get(n, 'penetrationmodifier') ?? 1)] : [])]])), snd = {}, waves = [], miss = [], none = new Set();
if (shoots) {
  const all = Object.fromEntries(Object.entries(parseSounds((text(hl2 + 'scripts/game_sounds_physics.txt') + (css ? '\n' + text('scripts/game_sounds_physics.txt') : '')).replace(/"CompatibilityAttenuation"/gi, '"attenuation"'))).map(([k, v]) => [k.toLowerCase(), v]));
  for (const [, n] of Object.values(surf)) if (n) { const d = all[n.toLowerCase()]; if (d) snd[n.toLowerCase()] = d; else none.add(n); }
  const Enc = (() => { const m = { exports: {} }; vm.runInThisContext('(function (module, exports) {' + fs.readFileSync(path.join(pkg, 'dist/umd/WasmMediaEncoder.min.js'), 'utf8') + '\n})')(m, m.exports); return m.exports; })();
  const page = fs.readFileSync(new URL('ambsounds.src.html', import.meta.url), 'utf8'), code = page.slice(page.indexOf('// WAV (PCM'), page.indexOf('const T = Array.from(')), convert = new Function('WasmMediaEncoder', 'WASM', code + '\nreturn convert;')(Enc, fs.readFileSync(path.join(pkg, 'wasm/mp3.wasm')).toString('base64'));
  for (const w of new Set(Object.values(snd).flatMap((d) => d.w))) { const f = find([...['tf2_sound_misc', 'hl2_sound_misc'].map((a) => path.join(zip, a, w)), ...(game === 'csgo' ? [path.join(dir, w)] : [])]); if (f) waves.push([w, (await convert(new Uint8Array(fs.readFileSync(f)))).mp3]); else miss.push(w); }
  for (const k of Object.keys(snd)) { snd[k].w = snd[k].w.filter((w) => !miss.includes(w)); if (!snd[k].w.length) delete snd[k]; }
}
const pack = packBundle([['marks.json', new TextEncoder().encode(JSON.stringify({ letters, marks, surf, snd }))], ...files, ...waves]); readBundle(pack); fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, MARK_FILE), gzipSync(pack, { level: 9 }));
console.log(`${game}: ${Object.entries(marks).map(([k, l]) => `${k} ${l.length} (on models ${l.filter((x) => x.model).length})`).join(', ')}; materials ${Object.keys(surf).length}, sounds ${Object.keys(snd).length} of ${waves.length} waves; bundle ${(fs.statSync(path.join(out, MARK_FILE)).size / 1e3).toFixed(0)} KB; not found: ${[...lost, ...miss].join() || 'none'}; no script: ${[...none].join() || 'none'}`);
