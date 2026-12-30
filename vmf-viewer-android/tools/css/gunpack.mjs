// CS:S's guns (assets/web/csguns.js) out of the game's files into the one bundle the page downloads.
// usage: node gunpack.mjs <unpacked cstrike files> <out>   then node ../r2upload.mjs <out> <account> <bucket> --prefix css/
import fs from 'fs'; import path from 'path'; import { gzipSync } from 'zlib';
const at = (n) => import(new URL('../../assets/web/' + n, import.meta.url)), C = await at('csguns.js'), { packBundle, readBundle } = await at('viewmodel.js');
const [src, out] = process.argv.slice(2), read = (p) => { const f = path.join(src, p.toLowerCase()); return fs.existsSync(f) ? new Uint8Array(fs.readFileSync(f)) : null; };
const files = await C.collect('cs', 'guns', read), z = gzipSync(packBundle([...files]), { level: 9 }), f = path.join(out, C.bundleFile()); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, z);
const set = C.build('cs', 'guns', readBundle(packBundle([...files]))); // must read back
console.log(files.size, 'files,', (z.length / 1e6).toFixed(2), 'MB', set.textures.length, 'textures');
for (const [id, m] of Object.entries(set.models)) console.log(id, 'muzzle', !!m.muzzle, 'meshes', m.meshes.length, 'bones', m.bones.length, m.materials.map((x) => `${x.name}:${x.tex}${x.env ? '*' : ''}`).join(' '));
