// The bundle of TF2's guns for the bucket (weapons.js SHOTS_FILE): their sounds, the pictures and letters of the ammo count and the scope.
// usage: node gunpack.mjs <tf2_guns.zip of gunfiles.html, unpacked> <files of tfserver.mjs (tf/resource/*.ttf)> <out>
// Then: node ../r2upload.mjs <out> <account> <bucket>
import fs from 'fs'; import path from 'path'; import { gzipSync } from 'zlib';
const at = (n) => import(new URL('../../assets/web/' + n, import.meta.url)), { SOUNDS, SHOTS_FILE } = await at('weapons.js'), { packBundle } = await at('viewmodel.js'), { HUD_FILES } = await at('gunhud.js');
const [zip, dep, out] = process.argv.slice(2), read = (p) => { const f = ['tf2_sound_misc', 'hl2_sound_misc', 'tf2_textures', 'hl2_textures'].map((a) => path.join(zip, a, p)).concat(path.join(dep, p)).find((x) => fs.existsSync(x)); return f && new Uint8Array(fs.readFileSync(f)); };
const list = [...new Set(Object.entries(SOUNDS).flatMap(([, s]) => s.waves))].map((w) => [w, read(w)]).filter(([, b]) => b), pics = HUD_FILES.map((p) => [p, read(p)]), lost = pics.filter(([, b]) => !b).map(([p]) => p);
if (lost.length) { console.error('missing', lost); process.exit(1); }
const z = gzipSync(packBundle([...list, ...pics]), { level: 9 }), f = path.join(out, SHOTS_FILE); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, z);
console.log(list.length, 'sounds,', pics.length, 'pictures and letters,', (z.length / 1e6).toFixed(2), 'MB');
