// CS:GO maps as a bundle for the bucket's csgo/ (same layout as tools/css/cssexport.mjs), out of what csgofiles.html took from an installed game.
// usage: node goexport.mjs <folder with the unpacked csgo_*.zip> <out> <map.bsp ...>     then ../repack.mjs for index3, then ../r2upload.mjs --prefix csgo/
import fs from 'fs'; import path from 'path';
const W = new URL('../../assets/web/', import.meta.url).href, core = await import(W + 'export-core.js');
const [D, OUT, ...bsps] = process.argv.slice(2);
const at = (p) => [path.join(D, p), path.join(D, 'loose', p)].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
const fsx = { get(p) { const f = at(p); return f ? { size: fs.statSync(f).size, read: async () => new Uint8Array(fs.readFileSync(f)) } : undefined; } };
const files = new Map(), maps = new Map(), bad = new Set(), steps = [];
async function keep(p) {
  if (files.has(p) || bad.has(p)) return files.has(p);
  let h; try { h = core.hostedFile(p, await fsx.get(p).read()); } catch { bad.add(p); return false; }
  const dst = path.join(OUT, 'work/c', p); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.writeFileSync(dst, h.bytes); files.set(p, { s: h.bytes.length, ...(h.orig ? { o: h.orig } : {}) }); return true;
}
for (const p of await core.stepContent(fsx)) if (await keep(p)) steps.push(p);
fs.mkdirSync(path.join(OUT, 'maps'), { recursive: true });
for (const f of bsps) {
  const name = path.basename(f, '.bsp').toLowerCase(), b = fs.readFileSync(f), { used, missing } = await core.mapContent(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), fsx);
  const ok = []; for (const p of used) if (await keep(p)) ok.push(p);
  const z = await core.gzip(new Uint8Array(b)); fs.writeFileSync(path.join(OUT, 'maps', name + '.bsp.gz'), z); maps.set(name, { b: b.length, z: z.length, used: ok });
  console.log(name, 'map', (z.length / 1e6).toFixed(1), 'MB, files', ok.length, (ok.reduce((n, p) => n + files.get(p).s, 0) / 1e6).toFixed(1), 'MB, missing', JSON.stringify(missing).slice(0, 300));
}
const set = core.packSet(), plan = core.planPacks(core.packOrder(maps, steps).filter((p) => files.has(p)), (p) => files.get(p).s);
fs.mkdirSync(path.join(OUT, 'packs', set), { recursive: true });
plan.packs.forEach((l, i) => fs.writeFileSync(path.join(OUT, core.packName(i, set)), Buffer.concat(l.map((p) => fs.readFileSync(path.join(OUT, 'work/c', p))))));
fs.writeFileSync(path.join(OUT, core.INDEX_NAME), await core.makeIndex(files, maps, steps, plan, set));
console.log('steps', steps.length, 'files', files.size, 'packs', plan.packs.length, 'unreadable', [...bad].join(' ') || 'none'); process.exit(0);
