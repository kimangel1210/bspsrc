// CS:S's guns (assets/web/csguns.js) out of the game's files into the one bundle the page downloads.
// usage: node gunpack.mjs <unpacked cstrike files> <out>   then node ../r2upload.mjs <out> <account> <bucket> --prefix css/
import fs from 'fs'; import path from 'path'; import { gzipSync } from 'zlib';
const at = (n) => import(new URL('../../assets/web/' + n, import.meta.url)), C = await at('csguns.js'), { packBundle, readBundle } = await at('viewmodel.js');
const [src, out] = process.argv.slice(2), read = (p) => { const f = path.join(src, p.toLowerCase()); return fs.existsSync(f) ? new Uint8Array(fs.readFileSync(f)) : null; };
const sizes = []; let set = null;
for (const id of ['guns', ...Object.keys(C.GUNS).filter((x) => !C.FIRST.includes(x))]) {
  const files = await C.collect('cs', id, read), pack = packBundle([...files]), z = gzipSync(pack, { level: 9 }), f = path.join(out, id === 'guns' ? C.bundleFile() : C.gunFile(id)); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, z); sizes.push(`${id} ${(z.length / 1e6).toFixed(2)}`);
  if (id === 'guns') set = C.build('cs', id, readBundle(pack)); else C.addGun(set, id, readBundle(pack)); // must read back
}
console.log(sizes.join(', '), 'MB;', set.textures.length, 'textures');
for (const [id, m] of Object.entries(set.models)) { const lost = Object.values(C.GUNS[id].seq).flat().filter((n) => !m.anim.seqs.some((q) => q.name === n || q.name === n + '_unsil')), bad = m.materials.filter((x) => x.tex < 0).map((x) => x.name), at = m.spots.some((s) => !s.muzzle || !s.brass); if (lost.length || bad.length || at) console.log(id, 'no motion', lost.join(), 'no picture', bad.join(), at ? 'no muzzle' : ''); }
