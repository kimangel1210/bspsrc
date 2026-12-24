// Pack the $selfillummask pictures (tf2_glow.zip from glowmasks.html) for the bucket: one new pack and a new index.json.gz in
// which each map that has a material naming a picture lists that picture too. The other files of the zip (models and materials
// community maps want) only join ix.files, where maps opened from a file or from community/ find them.
// usage: node glowpack.mjs <index.json, unpacked> <vmt texts: [[path, [text, ...]], ...]> <unpacked zip> <out folder> <pack name>
// Then: node ../r2upload.mjs <out folder> <account> spawnpoint (the index goes up last)
import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const [index, vmts, src, out, pack] = process.argv.slice(2), ix = JSON.parse(fs.readFileSync(index, 'utf8'));
if (ix.packs.includes(pack)) throw new Error('this index has that pack already: take another name');
const at = new Map(ix.files.map((f, i) => [f[0].toLowerCase(), i])), parts = [], n = ix.packs.length; let ofs = 0, had = 0;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const f of walk(src).sort()) {
  const p = path.relative(src, f).replace(/\\/g, '/').toLowerCase(); if (at.has(p)) { had++; continue; }
  const b = fs.readFileSync(f); at.set(p, ix.files.length); ix.files.push([p, b.length, 0, 0, n, ofs]); parts.push(b); ofs += b.length;
}
const maskOf = new Map(); // index of a material -> index of its picture
for (const [p, [t]] of JSON.parse(fs.readFileSync(vmts, 'utf8'))) {
  const m = /\$selfillummask"?\s+"?([^"\s]+)/i.exec(t); if (!m || !/\$selfillum"?\s+"?1/i.test(t)) continue;
  const v = at.get(`materials/${m[1].toLowerCase().replace(/\\/g, '/').replace(/\.vtf$/, '')}.vtf`), i = at.get(p.toLowerCase());
  if (v !== undefined && i !== undefined) maskOf.set(i, v); else console.log('no picture for', p);
}
let maps = 0, more = [];
for (const m of Object.values(ix.maps)) { const f = new Set(m.f), was = f.size; let b = 0; for (const i of m.f) { const v = maskOf.get(i); if (v !== undefined && !f.has(v)) { f.add(v); b += ix.files[v][1]; } } if (f.size > was) { m.f = [...f]; maps++; more.push(b); } }
ix.packs.push(pack);
fs.mkdirSync(path.dirname(path.join(out, pack)), { recursive: true }); fs.writeFileSync(path.join(out, pack), Buffer.concat(parts));
fs.writeFileSync(path.join(out, 'index.json.gz'), zlib.gzipSync(JSON.stringify(ix), { level: 9 }));
more.sort((a, b) => a - b); console.log(`new files ${parts.length} (${(ofs / 1024).toFixed(0)} KB), already there ${had}, maps with pictures ${maps}, more to load per map: usual ${(more[more.length >> 1] / 1024).toFixed(0)} KB, most ${(more.at(-1) / 1024).toFixed(0)} KB`);
