// CS:GO's knives and hands as bundles for the bucket (assets/web/goweapons.js). usage: node handpack.mjs <csgo_hands_*.zip and csgo_*.zip unpacked, comma separated> <out>
// Then: node ../r2upload.mjs <out> <account> <bucket> --prefix csgo/
import fs from 'fs'; import path from 'path'; import { gzipSync } from 'zlib';
const W = new URL('../../assets/web/', import.meta.url), at = (n) => import(new URL(n, W)); const G = await at('goweapons.js'), { packBundle, readBundle } = await at('viewmodel.js'), { shrinkVtf } = await at('bsp.js');
const [dirs, out] = process.argv.slice(2), read = async (p) => { for (const d of dirs.split(',')) { const f = path.join(d, p); if (fs.existsSync(f)) { const b = new Uint8Array(fs.readFileSync(f)); return p.endsWith('.vtf') ? shrinkVtf(b, 1024) : b; } } return null; };
let all = 0; for (const who of ['ct:gign', 't:phoenix', ...Object.keys(G.WEAR).map((x) => 'x:' + x)]) for (const part of who[0] === 'x' ? ['arms'] : ['knife']) {
  const files = await G.collect(who, part, read), pack = packBundle([...files]); readBundle(pack); const f = path.join(out, G.bundleFile(who, part)); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, gzipSync(pack, { level: 9 }));
  const n = fs.statSync(f).size; all += n; console.log(G.bundleFile(who, part), files.size, 'files', (n / 1e6).toFixed(2) + ' MB');
}
console.log('all', (all / 1e6).toFixed(1) + ' MB');
