// The bundle of The Original, the soldier's other launcher (weapons.js part 'original'): its model, texture and sounds. Its motions are in the class's own bundle.
// usage: node originalpack.mjs <out> <folder>...   folders: tfserver.mjs's files, and the archives of originalfiles.html's zip (and shotfiles', for the lightwarp). Then r2upload.mjs
import fs from 'fs'; import path from 'path'; import { gzipSync } from 'zlib';
const at = (n) => import(new URL('../../assets/web/' + n, import.meta.url)), { bundleFile, collect } = await at('weapons.js'), { packBundle } = await at('viewmodel.js'), { shrinkVtf } = await at('bsp.js');
const [out, ...dirs] = process.argv.slice(2), read = (p) => { const f = dirs.map((d) => path.join(d, p)).find((x) => fs.existsSync(x)); if (!f) console.log('not found', p); return f ? new Uint8Array(fs.readFileSync(f)) : null; };
const files = await collect('soldier', 'original', async (p) => read(p)), gz = gzipSync(packBundle([...files].map(([p, b]) => [p, /\.vtf$/.test(p) ? shrinkVtf(b, 1024) || b : b])), { level: 9 }), f = path.join(out, bundleFile('soldier', 'original'));
fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, gz); console.log([...files.keys()].join('\n'), (gz.length / 1e6).toFixed(2), 'MB');
