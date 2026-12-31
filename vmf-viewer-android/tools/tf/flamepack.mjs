// The flamethrower's bundle for the bucket (weapons.js FLAME_FILE): its particles, the pictures the other guns' bundle does not have, its sounds.
// usage: node flamepack.mjs <tf2_flame.zip of flamefiles.html, unpacked> <files of tfserver.mjs: particles/flamethrower.pcf, materials/...vmt> <shots.bin.gz of the bucket> <out>
// Then: node ../r2upload.mjs <out> <account> <bucket>
import fs from 'fs'; import path from 'path'; import { gzipSync, gunzipSync } from 'zlib';
const at = (n) => import(new URL('../../assets/web/' + n, import.meta.url)), { SOUNDS, FLAME_FILE, FLAME_PCF, FLAME_FX, readMaterial } = await at('weapons.js'), { packBundle, readBundle } = await at('viewmodel.js'), { parsePcf } = await at('pcf.js');
const [zip, dep, shots, out] = process.argv.slice(2), have = readBundle(new Uint8Array(gunzipSync(fs.readFileSync(shots)))), files = new Map(), gone = [];
const read = (p) => { const f = ['tf2_sound_misc', 'tf2_textures', 'hl2_textures'].map((a) => path.join(zip, a, p)).concat(path.join(dep, p)).find((x) => fs.existsSync(x)); return f && new Uint8Array(fs.readFileSync(f)); };
const take = (p) => { if (have.has(p)) return have.get(p); if (!files.has(p)) { const b = read(p); if (b) files.set(p, b); else gone.push(p); } return files.get(p); };
const defs = parsePcf(take(FLAME_PCF)), done = new Set(), fx = (n) => { n = n.toLowerCase(); if (done.has(n)) return; done.add(n); const d = defs.get(n); if (d.renderers.length) { const v = take('materials/' + d.material), kv = v && readMaterial(v), t = kv && (kv.$refractamount ? kv.$normalmap : kv.$basetexture); if (t) take(`materials/${t.toLowerCase().replace(/\\/g, '/').replace(/\.vtf$/, '')}.vtf`); } d.children.forEach((c) => fx(c.name)); };
Object.values(FLAME_FX).forEach(fx); for (const [n, s] of Object.entries(SOUNDS)) if (/^weapon_flamethrower\.(?!draw)/.test(n)) s.waves.forEach(take);
if (gone.length) { console.error('missing', gone); if (!process.env.FORCE) process.exit(1); }
const z = gzipSync(packBundle([...files]), { level: 9 }), f = path.join(out, FLAME_FILE); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, z); console.log([...files.keys()].join('\n'), (z.length / 1e6).toFixed(2), 'MB');
