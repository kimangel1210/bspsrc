// CS:S hosted bundle: same layout as export.html's (index v2, packs, maps/*.bsp.gz) from the CS:S server depot copy
const W = new URL('../../assets/web/', import.meta.url).href;
const core = await import(W + 'export-core.js');
const { openVpks } = await import(W + 'vpk.js');
const { fetchIndex, HOSTED_DEFAULT } = await import(W + 'hosted.js');
import fs from 'fs'; import path from 'path';
const D = process.env.CSS_DATA || 'css-data', OUT = process.env.CSS_OUT || 'css-export';
const list = [];
for (const sub of ['cstrike', 'hl2', 'platform']) for (const n of fs.readdirSync(path.join(D, sub))) if (n.endsWith('.vpk')) list.push({ name: n, file: await fs.openAsBlob(path.join(D, sub, n)) });
list.push({ name: 'surfaceproperties.txt', path: 'scripts/surfaceproperties.txt', prio: 'tf', file: await fs.openAsBlob(path.join(D, 'hl2/scripts/surfaceproperties.txt')) }); // loose in CS:S
const vfs = await openVpks(list);
// hl2_textures and hl2_sound_misc are only listed in the server depot, without their data: those files are read from an
// installed game's hl2 folder (HL2_DATA; TF2's has the same files), kept apart since its VPKs are split differently
const H = process.env.HL2_DATA, hl2 = H ? await openVpks(await Promise.all(fs.readdirSync(H).filter((n) => /^hl2_(textures|sound_misc)_\w+\.vpk$/.test(n)).map(async (n) => ({ name: n, file: await fs.openAsBlob(path.join(H, n)) })))) : null;
const fromHl2 = new Set();
const fsx = { get(p) {
  const e = vfs.get(p); if (!e) return e;
  return { size: e.size, async read() { try { return await e.read(); } catch (err) { const h = hl2 && hl2.get(p); if (!h) throw err; const b = await h.read(); fromHl2.add(p); return b; } } };
} };
const files = new Map(), maps = new Map(), unread = new Set();
// some of those hl2 textures are in the TF2 bundle already online (same path, shrunk the same way): taken from there
const tf = await fetchIndex(HOSTED_DEFAULT), tfFiles = new Map(tf.files.map((f) => [f[0], f])), filled = [];
async function fromTf2(p) {
  const f = tfFiles.get(p); if (!f) return null;
  const [, size, w, h, k, at] = f;
  for (let a = 0; ; a++) {
    try {
      const r = await fetch(HOSTED_DEFAULT + tf.packs[k], { headers: { Range: `bytes=${at}-${at + size - 1}` } });
      if (r.status !== 206) throw new Error(`HTTP ${r.status}`);
      const bytes = new Uint8Array(await r.arrayBuffer());
      if (bytes.length !== size) throw new Error(`${bytes.length} of ${size} bytes`);
      filled.push(p);
      return { bytes, ...(w ? { orig: [w, h] } : {}) };
    } catch (err) { if (a >= 3) throw new Error(`${p} from the TF2 bundle: ${err.message}`); await new Promise((r) => setTimeout(r, 500 * (a + 1))); }
  }
}
async function keep(p) {
  if (files.has(p) || unread.has(p)) return files.has(p);
  let h; try { h = core.hostedFile(p, await fsx.get(p).read()); } catch { h = await fromTf2(p); if (!h) { unread.add(p); return false; } }
  const dst = path.join(OUT, 'work/c', p); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.writeFileSync(dst, h.bytes);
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
plan.packs.forEach((l, i) => fs.writeFileSync(path.join(OUT, core.packName(i, set)), Buffer.concat(l.map((p) => fs.readFileSync(path.join(OUT, 'work/c', p))))));
fs.writeFileSync(path.join(OUT, core.INDEX_NAME), await core.makeIndex(files, maps, steps, plan, set));
// not for upload (work/): what is still missing
fs.mkdirSync(path.join(OUT, 'work'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'work/unreadable.txt'), [...unread].sort().join('\n'));
console.log('steps', steps.length, 'files', files.size, 'packs', plan.packs.length, 'from HL2_DATA', fromHl2.size, 'from the TF2 bundle', filled.length, 'unreadable (hl2_textures)', unread.size);
process.exit(0);
