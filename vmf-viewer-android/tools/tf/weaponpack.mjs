// The TF2 weapon bundles the viewer downloads (assets/web/weapons.js), out of loose game files (sound/, materials/, models/).
// usage: node weaponpack.mjs <out> <folder>...   the folders are searched in order; then node ../r2upload.mjs <out> <account> <bucket>
import fs from 'fs'; import path from 'path'; import { gzipSync } from 'zlib';
const W = new URL('../../assets/web/', import.meta.url), at = (n) => import(new URL(n, W));
const { HANDS, BREAKS, BREAK_FILE, bundleFile, collect, build, Hands } = await at('weapons.js'), { packBundle, readBundle } = await at('viewmodel.js'), { shrinkVtf } = await at('bsp.js');
const [out, ...dirs] = process.argv.slice(2), lost = new Set();
const read = (p) => { for (const d of dirs) { const f = path.join(d, p); if (fs.existsSync(f)) return new Uint8Array(fs.readFileSync(f)); } if (/\.(vtf|wav)$/.test(p)) lost.add(p); return null; };
fs.mkdirSync(path.join(out, 'weapons'), { recursive: true });
let total = 0;
for (const cls in HANDS) {
  let set = null; const size = [];
  for (const part of ['melee', 'guns']) {
    const files = await collect(cls, part, async (p) => read(p));
    const pack = packBundle([...files].map(([p, b]) => [p, /\.vtf$/.test(p) ? shrinkVtf(b, /_exp\.vtf$|_normal\.vtf$/.test(p) ? 512 : 1024) || b : b]));
    const gz = gzipSync(pack, { level: 9 }); fs.writeFileSync(path.join(out, bundleFile(cls, part)), gz); size.push((gz.length / 1e6).toFixed(1)); total += gz.length;
    set = build(cls, part, readBundle(new Uint8Array(pack)), set); // must read back
  }
  const h = new Hands(set, 1), bad = [];
  for (const w of set.slots) { h.draw(w.key, h.t); const n = h.anims.seqs[h.seq]?.name; let i = 0; for (let t = h.t; i < 240; i++, t += 1 / 60) h.update(t, i > 60 && i < 200, false, () => true); const p = h.pose(); if (!n || [...(p.arms || []), ...(p.weapon || [])].some((x) => !Number.isFinite(x))) bad.push(w.key); }
  console.log(cls, size.join(' + '), 'MB, slots', set.slots.map((x) => x.key).join(''), 'textures', set.textures.length, bad.length ? 'BAD ' + bad : 'ok', [...new Set(h.events)].join(' '));
}
const gz = gzipSync(packBundle([...new Set(Object.values(BREAKS).flat())].map((p) => [p, read(p)]).filter((x) => x[1])), { level: 9 });
fs.writeFileSync(path.join(out, BREAK_FILE), gz); total += gz.length;
console.log('total', (total / 1e6).toFixed(1), 'MB'); if (lost.size) console.log('not found:', lost.size, [...lost].slice(0, 5).join(' '), '…');
