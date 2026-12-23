// Pack the health kits and ammo boxes for the bucket: one new pack and a new index.json.gz that names it (ix.items: what
// every TF2 map gets beside its own list; the sounds go with the footsteps, ix.steps). Nothing already there changes.
// usage: node itempack.mjs <index.json, unpacked> <folder with models/, materials/, sound/> <out folder> <pack name, e.g. packs/items-1.bin>
// The folder: tfserver.mjs (models, .vmt) and tf2_items.zip from itemsounds.html (sounds, textures) over each other.
// Then: node ../r2upload.mjs <out folder> <account> spawnpoint (the index goes up last)
import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const [index, src, out, pack] = process.argv.slice(2), ix = JSON.parse(fs.readFileSync(index, 'utf8'));
if (ix.items) throw new Error('this index has items already: start from the one before');
const has = (p) => fs.existsSync(path.join(src, p)), at = new Map(ix.files.map((f, i) => [f[0], i]));
const MODELS = [...['small', 'medium', 'large'].flatMap((s) => [[`models/items/medkit_${s}`, 'models/items/medkit'], [`models/items/ammopack_${s}`, s === 'large' ? 'models/items/ammo_box1' : 'models/items/ammo_box2']]),
  ['models/items/ammopack_small_bday', 'models/items/ammopack_bow', 'models/items/ammo_box2'], ['models/items/ammopack_medium_bday', 'models/items/ammopack_bow', 'models/items/ammo_box2'],
  ['models/props_halloween/halloween_medkit_small', 'models/props_halloween/medkit_sml'], ['models/props_halloween/halloween_medkit_medium', 'models/props_halloween/medkit_med'], ['models/props_halloween/halloween_medkit_large', 'models/props_halloween/medkit_full'],
  ['models/props_medieval/medieval_meat', 'models/props_medieval/meat'], ['models/items/crystal_ball_pickup', 'models/items/crystal_ball_wood', 'models/items/crystal_ball_glass']];
const items = [], steps = [], parts = [], n = ix.packs.length; let ofs = 0;
const add = (p) => {
  if (at.has(p)) return at.get(p);
  const b = fs.readFileSync(path.join(src, p)); at.set(p, ix.files.length); ix.files.push([p, b.length, 0, 0, n, ofs]); parts.push(b); ofs += b.length;
  return at.get(p);
};
for (const [model, ...mats] of MODELS) {
  const need = mats.flatMap((m) => [`materials/${m}.vmt`, `materials/${m}.vtf`]), files = ['.mdl', '.vvd', '.dx90.vtx'].map((x) => model + x), miss = [...need, ...files].filter((p) => !at.has(p) && !has(p));
  if (miss.length) { console.log('left out:', model, 'without', miss.join(' ')); continue; } // the map's box then takes its usual shape
  items.push(...[...need, ...files].map(add));
}
for (const f of ['smallmedkit1', 'gunpickup2', 'spawn_item']) steps.push(add(`sound/items/${f}.wav`));
ix.items = [...new Set(items)]; ix.steps = [...new Set(ix.steps.concat(steps))]; ix.packs.push(pack);
fs.mkdirSync(path.dirname(path.join(out, pack)), { recursive: true }); fs.writeFileSync(path.join(out, pack), Buffer.concat(parts));
fs.writeFileSync(path.join(out, 'index.json.gz'), zlib.gzipSync(JSON.stringify(ix), { level: 9 }));
console.log('items', ix.items.length, 'new files', parts.length, (ofs / 1024).toFixed(0) + ' KB');
