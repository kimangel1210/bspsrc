// packedVtf says the same about a picture's alpha as decoding it does, and its levels have the right sizes.
// usage: node packedtest.mjs <folder with .vtf files> [<folder> ...]
import fs from 'fs'; import path from 'path'; import { packedVtf, decodeVtf } from '../assets/web/bsp.js';
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.vtf$/.test(e.name) ? [path.join(d, e.name)] : []));
let n = 0, packed = 0, bad = 0, a = 0, b = 0; const cut = (d) => { let m = 0; for (let i = 3; i < d.length; i += 4) if (d[i] >= 16 && d[i] < 240) m++; return m < d.length / 4 * 0.05; };
for (const f of process.argv.slice(2).flatMap(walk)) for (const most of [512, 128]) {
  const u = new Uint8Array(fs.readFileSync(f)), d = decodeVtf(u, most), p = packedVtf(u, most); if (!d) continue; n++; a += d.data.length * 4 / 3; if (!p) { b += d.data.length * 4 / 3; continue; } packed++; b += p.mips.reduce((s, m) => s + m.data.length, 0);
  const one = p.fmt === 'dxt1', want = p.mips.every((m, i) => m.width === Math.max(1, p.w >> i) && m.height === Math.max(1, p.h >> i) && m.data.length === Math.max(1, m.width + 3 >> 2) * Math.max(1, m.height + 3 >> 2) * (one ? 8 : 16));
  const c = d.alpha && cut(d.data); if (d.w !== p.w || d.h !== p.h || d.alpha !== p.alpha || c !== p.cutout || !want) { bad++; if (bad < 6) console.log('BAD', f, most, d.w, p.w, d.alpha, p.alpha, c, p.cutout, want); }
}
console.log(`pictures ${n}, packed ${packed}, wrong ${bad}, ${(a / 1e6).toFixed(0)} MB -> ${(b / 1e6).toFixed(0)} MB`); process.exit(bad ? 1 : 0);
