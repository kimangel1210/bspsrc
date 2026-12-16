// Turn an export result folder with loose files (index v1: c/<path>) into the uploadable v2 layout: packs/pNNN.bin
// and a v2 index.json.gz (written next to the old one, which is kept as index.v1.json.gz). Same packing as
// export.html's last step.
// usage: node packexport.mjs <export folder>
import fs from 'fs'; import path from 'path';
const core = await import(new URL('../assets/web/export-core.js', import.meta.url));
const dir = path.resolve(process.argv[2]);
const ix = await core.readIndex(new Uint8Array(fs.readFileSync(path.join(dir, 'index.json.gz'))));
if (ix.v !== 1) { console.log('already v' + ix.v); process.exit(0); }
const maps = new Map([...ix.maps].map(([n, m]) => [n, { b: m.b, z: m.z, used: m.f }]));
const plan = core.planPacks(core.packOrder(maps, ix.steps).filter((p) => ix.files.has(p)), (p) => ix.files.get(p).s);
fs.mkdirSync(path.join(dir, 'packs'), { recursive: true });
const set = core.packSet(); fs.mkdirSync(path.join(dir, 'packs', set), { recursive: true });
plan.packs.forEach((list, i) => fs.writeFileSync(path.join(dir, core.packName(i, set)), Buffer.concat(list.map((p) => fs.readFileSync(path.join(dir, 'c', p))))));
fs.renameSync(path.join(dir, 'index.json.gz'), path.join(dir, 'index.v1.json.gz'));
fs.writeFileSync(path.join(dir, 'index.json.gz'), await core.makeIndex(ix.files, maps, ix.steps, plan, set));
console.log(`${plan.packs.length} packs: ${plan.packs.map((l, i) => `${core.packName(i, set)} ${l.length} files ${(fs.statSync(path.join(dir, core.packName(i, set))).size / 1048576).toFixed(0)} MB`).join(', ')}`);
