// Pack textures that materials name but the bucket has not (tf2_cross.zip from crossfiles.html: names that start with a slash, which
// the export left out): shrunk to 512 like the rest, and listed for each map that has a material naming them.
// The pictures of shiny materials (envmasks.html: normal maps, masks, cube maps of their own) go the same way.
// usage: node texpack.mjs <index.json, unpacked> <vmt texts: [[path, [text, ...]], ...]> <unpacked zip> <out folder> <pack name>
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { shrinkVtf } from '../../assets/web/bsp.js'; import { parseKeyValues } from '../../assets/web/vmf.js'; import { envKeys, envOf } from '../../assets/web/envmap.js';
const [index, vmts, src, out, pack] = process.argv.slice(2), ix = JSON.parse(fs.readFileSync(index, 'utf8'));
if (ix.packs.includes(pack)) throw new Error('this index has that pack already: take another name');
const at = new Map(ix.files.map((f, i) => [f[0].toLowerCase(), i])), parts = [], fresh = new Set(), n = ix.packs.length; let ofs = 0;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const f of walk(src).sort()) {
  const p = path.relative(src, f).replace(/\\/g, '/').toLowerCase(); if (at.has(p) || p === 'materials/sprites/crosshairs.vtf') continue;
  const full = new Uint8Array(fs.readFileSync(f)), w = full[16] | (full[17] << 8), h = full[18] | (full[19] << 8), small = shrinkVtf(full, 512), b = Buffer.from(small || full), cut = b.length !== full.length;
  fresh.add(ix.files.length); at.set(p, ix.files.length); ix.files.push([p, b.length, cut ? w : 0, cut ? h : 0, n, ofs]); parts.push(b); ofs += b.length;
}
const names = new Map(); // a material -> the new textures it names
for (const [p, [t]] of JSON.parse(fs.readFileSync(vmts, 'utf8'))) {
  const i = at.get(p.toLowerCase()); if (i === undefined) continue;
  for (const m of t.matchAll(/"?\$(?:basetexture2?|detail)"?\s+"([^"]+)"/gi)) { const v = at.get(`materials/${m[1].trim().toLowerCase().replace(/\\/g, '/').replace(/^\/+/, '').replace(/^materials\//, '').replace(/\.vtf$/, '')}.vtf`); if (fresh.has(v)) names.set(i, [...(names.get(i) || []), v]); }
}
const norm = (t) => t.toLowerCase().replace(/\\/g, '/').replace(/^\/+/, '').replace(/^materials\//, '').replace(/\.vtf$/, '');
for (const [p, [t]] of JSON.parse(fs.readFileSync(vmts, 'utf8'))) { // what a reflection needs (envmap.js)
  const i = at.get(p.toLowerCase()), r = parseKeyValues(t).children[0]; if (i === undefined || !r) continue;
  const kv = { ...r.kv }; for (const c of r.children) if (/^>=?dx[89]\d$/.test(c.name)) Object.assign(kv, c.kv);
  const k = envKeys(kv); if (/^env_cubemap$/i.test(k.$envmap || '') && /^(lightmapped|worldvertex)/.test(r.name)) k.$envmap = 'maps/x/c'; // patched by the map
  const e = envOf(k, r.name, norm); if (!e) continue;
  for (const x of [e.bump, e.bump2, e.picture, e.cube, e.cube.replace(/\.hdr$/, '') + '.hdr']) { const v = x && at.get(`materials/${x}.vtf`); if (fresh.has(v)) names.set(i, [...(names.get(i) || []), v]); }
}
let maps = 0, more = []; const used = new Set();
for (const m of Object.values(ix.maps)) { const f = new Set(m.f), was = f.size; let b = 0; for (const i of m.f) for (const v of names.get(i) || []) if (!f.has(v)) { f.add(v); used.add(v); b += ix.files[v][1]; } if (f.size > was) { m.f = [...f]; maps++; more.push(b); } }
ix.packs.push(pack); fs.mkdirSync(path.dirname(path.join(out, pack)), { recursive: true }); fs.writeFileSync(path.join(out, pack), Buffer.concat(parts));
fs.writeFileSync(path.join(out, 'index.json.gz'), zlib.gzipSync(JSON.stringify(ix), { level: 9 })); more.sort((a, b) => a - b);
console.log(`new files ${parts.length} (${(ofs / 1024).toFixed(0)} KB), used by maps ${used.size}, maps ${maps}, more to load: usual ${(more[more.length >> 1] / 1024).toFixed(0)} KB, most ${(more.at(-1) / 1024).toFixed(0)} KB`);
