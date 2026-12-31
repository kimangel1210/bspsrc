// The bundle of CS:S's stand-ins (assets/web/standin.js): the two player models, their pictures and motions.
// usage: node standpack.mjs <unpacked cstrike files (../tf/tfserver.mjs ... 232330 cstrike/cstrike_pak)> <out>   then node ../r2upload.mjs <out> <account> <bucket> --prefix css/
import fs from 'fs'; import path from 'path'; import { gzipSync } from 'zlib';
const at = (n) => import(new URL('../../assets/web/' + n, import.meta.url)), { CS } = await at('standin.js'), { packBundle } = await at('viewmodel.js'), { modelMaterials } = await at('mdl.js'), { readMaterial, TEX_KEYS } = await at('weapons.js');
const [src, out] = process.argv.slice(2), files = new Map(), take = (p, must = true) => { const f = path.join(src, p); if (!files.has(p) && fs.existsSync(f)) files.set(p, new Uint8Array(fs.readFileSync(f))); if (must && !files.has(p)) throw new Error('missing ' + p); return files.get(p); };
take(CS.shared); for (const t of [2, 3]) {
  take(CS.extra[t]); const m = CS.models[t]; for (const e of ['.mdl', '.vvd', '.dx90.vtx', '.phy']) take(m + e);
  for (const n of modelMaterials(files.get(m + '.mdl'))) { const v = take(`materials/${n}.vmt`, false); if (!v) continue; const kv = readMaterial(v); for (const k of TEX_KEYS) if (kv[k] && /[\\/]/.test(kv[k])) take(`materials/${kv[k].toLowerCase().replace(/\\/g, '/').replace(/\.vtf$/, '')}.vtf`); }
}
for (const w of Object.values(CS.held)) { const m = 'models/weapons/' + w; for (const e of ['.mdl', '.vvd', '.dx90.vtx']) take(m + e); for (const n of modelMaterials(files.get(m + '.mdl'))) { const v = take(`materials/${n}.vmt`, false); if (v) for (const k of TEX_KEYS) { const x = readMaterial(v)[k]; if (x && /[\\/]/.test(x)) take(`materials/${x.toLowerCase().replace(/\\/g, '/').replace(/\.vtf$/, '')}.vtf`); } } }
const z = gzipSync(packBundle([...files]), { level: 9 }), f = path.join(out, CS.file); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, z); console.log([...files].map(([p, b]) => `${p} ${b.length}`).join('\n'), '\n', (z.length / 1e6).toFixed(2), 'MB');
