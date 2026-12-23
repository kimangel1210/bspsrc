// CS:S hosted bundle: same layout as export.html's (index v2, packs, maps/*.bsp.gz) from the CS:S server depot copy
const W = new URL('../../assets/web/', import.meta.url).href;
const core = await import(W + 'export-core.js');
const { openVpks } = await import(W + 'vpk.js');
import fs from 'fs'; import path from 'path';
const D = process.env.CSS_DATA || 'css-data', OUT = process.env.CSS_OUT || 'css-export';
const list = [];
for (const sub of ['cstrike', 'hl2', 'platform']) for (const n of fs.readdirSync(path.join(D, sub))) if (n.endsWith('.vpk')) list.push({ name: n, file: await fs.openAsBlob(path.join(D, sub, n)) });
const vfs = await openVpks(list);
// files that are listed but cannot be read (hl2_textures data is not in the server depot) count as absent
const fsx = { get(p) { const e = vfs.get(p); if (!e) return e; return { size: e.size, read: () => e.read() }; } };
const files = new Map(), maps = new Map(), unread = new Set();
async function keep(p) {
  if (files.has(p) || unread.has(p)) return files.has(p);
  let bytes; try { bytes = await vfs.get(p).read(); } catch { unread.add(p); return false; }
  const h = core.hostedFile(p, bytes);
  const dst = path.join(OUT, 'c', p); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.writeFileSync(dst, h.bytes);
  files.set(p, { s: h.bytes.length, ...(h.orig ? { o: h.orig } : {}) });
  return true;
}
const steps = [];
for (const p of await core.stepContent(fsx)) if (await keep(p)) steps.push(p);
fs.mkdirSync(path.join(OUT, 'maps'), { recursive: true });
for (const f of fs.readdirSync(path.join(D, 'cstrike/maps')).filter((n) => /^(?!test_).*\.bsp$/.test(n)).sort()) {
  const name = f.replace(/\.bsp$/, ''), b = fs.readFileSync(path.join(D, 'cstrike/maps', f));
  const t = Date.now();
  const { used, missing } = await core.mapContent(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), fsx);
  const ok = []; for (const p of used) if (await keep(p)) ok.push(p);
  const z = await core.gzip(new Uint8Array(b)); fs.writeFileSync(path.join(OUT, 'maps', name + '.bsp.gz'), z);
  maps.set(name, { b: b.length, z: z.length, used: ok });
  console.log(name, 'files', ok.length, 'unreadable so far', unread.size, 'missing', missing, Date.now() - t, 'ms');
}
const set = core.packSet();
const plan = core.planPacks(core.packOrder(maps, steps).filter((p) => files.has(p)), (p) => files.get(p).s);
fs.mkdirSync(path.join(OUT, 'packs', set), { recursive: true });
plan.packs.forEach((l, i) => fs.writeFileSync(path.join(OUT, core.packName(i, set)), Buffer.concat(l.map((p) => fs.readFileSync(path.join(OUT, 'c', p))))));
fs.writeFileSync(path.join(OUT, core.INDEX_NAME), await core.makeIndex(files, maps, steps, plan, set));
fs.writeFileSync(path.join(OUT, 'unreadable.txt'), [...unread].sort().join('\n'));
console.log('steps', steps.length, 'files', files.size, 'packs', plan.packs.length, 'unreadable (hl2_textures)', unread.size);
process.exit(0);
