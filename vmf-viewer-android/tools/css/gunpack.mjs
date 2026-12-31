// CS:S's guns (assets/web/csguns.js) out of the game's files into the one bundle the page downloads.
// usage: node gunpack.mjs <unpacked cstrike files> <out> [TF2's shots.bin.gz: the scorch marks, Half-Life 2's in both]   then node ../r2upload.mjs <out> <account> <bucket> --prefix css/
import fs from 'fs'; import path from 'path'; import { gzipSync, gunzipSync } from 'zlib';
const at = (n) => import(new URL('../../assets/web/' + n, import.meta.url)), C = await at('csguns.js'), { packBundle, readBundle } = await at('viewmodel.js');
const [src, out, tf] = process.argv.slice(2), read = (p) => { const f = path.join(src, p.toLowerCase()); return fs.existsSync(f) ? new Uint8Array(fs.readFileSync(f)) : null; };
const sizes = []; let set = null;
for (const id of ['guns', ...Object.keys(C.GUNS).filter((x) => !C.FIRST.includes(x)), C.EXTRA]) {
  const files = await C.collect('cs', id, read); if (id === C.EXTRA && tf) for (const [k, b] of readBundle(new Uint8Array(gunzipSync(fs.readFileSync(tf))))) if (/^scorch/.test(k)) files.set(k, b);
  const pack = packBundle([...files]), z = gzipSync(pack, { level: 9 }), f = path.join(out, id === 'guns' ? C.bundleFile() : C.gunFile(id)); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, z); sizes.push(`${id} ${(z.length / 1e6).toFixed(2)}`);
  if (id === 'guns') set = C.build('cs', id, readBundle(pack)); else if (id === C.EXTRA) C.addNades(set, readBundle(pack)); else C.addGun(set, id, readBundle(pack)); // must read back
}
console.log(sizes.join(', '), 'MB;', set.textures.length, 'textures');
for (const [id, m] of Object.entries(set.models)) { const lost = Object.values((C.GUNS[id] || C.NADES[id]).seq).flat().filter((n) => !m.anim.seqs.some((q) => q.name === n || q.name === n + '_unsil')), bad = m.materials.filter((x) => x.tex < 0).map((x) => x.name), at = !C.NADES[id] && m.spots.some((s) => !s.muzzle || !s.brass); if (lost.length || bad.length || at) console.log(id, 'no motion', lost.join(), 'no picture', bad.join(), at ? 'no muzzle' : ''); }
// the pictures of the guns on the floor against their bodies: a quarter turn between them (app.js drawFloor)
{ const { parsePhy } = await at('phy.js'), box = (l) => [0, 1, 2].flatMap((k) => [Math.min(...l.map((q) => q[k])), Math.max(...l.map((q) => q[k]))]);
  for (const id in C.GUNS) { const m = 'models/weapons/' + C.GUNS[id].world, o = C.buildModel(m, set.files, C.texturePath({ files: set.files, textures: [], texAt: new Map() }), false), v = o.meshes.flatMap((me) => Array.from({ length: me.positions.length / 3 }, (_, i) => [-me.positions[i * 3 + 1], me.positions[i * 3], me.positions[i * 3 + 2]])), a = box(v), b = box(parsePhy(set.files.get(m + '.phy')).hulls.flatMap((h) => h.points)), d = Math.max(...a.map((x, i) => Math.abs(x - b[i]))); if (d > 4) console.log(id, 'picture and body differ by', d.toFixed(1)); } }
