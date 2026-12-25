// The LZMA decoder against another copy of it: the same bytes from every packed lump and file of some maps, and how long each takes.
// usage: node lzmatest.mjs <other lzma.js or .mjs> <map.bsp> [...]
import fs from 'fs'; import path from 'path'; import { pathToFileURL } from 'url'; import * as now from '../assets/web/lzma.js';
const [other, ...maps] = process.argv.slice(2), old = await import(pathToFileURL(path.resolve(other))); let bad = 0;
for (const f of maps) {
  const u = new Uint8Array(fs.readFileSync(f)), dv = new DataView(u.buffer), jobs = [];
  for (let i = 0; i < 64; i++) { const o = dv.getInt32(8 + i * 16, true), l = dv.getInt32(12 + i * 16, true); if (l > 17 && now.isValveLzma(u, o)) jobs.push([u.subarray(o), 17, u[o + 12], dv.getUint32(o + 4, true)]); }
  const po = dv.getInt32(648, true), pl = dv.getInt32(652, true); // the files packed in the map: local headers
  for (let o = po; o + 30 < po + pl && dv.getUint32(o, true) === 0x04034b50;) { const m = dv.getUint16(o + 8, true), c = dv.getUint32(o + 18, true), n = dv.getUint32(o + 22, true), a = o + 30 + dv.getUint16(o + 26, true) + dv.getUint16(o + 28, true); if (m === 14) jobs.push([u.slice(a, a + c), 9, u[a + 4], n]); o = a + c; }
  const t = [0, 0]; let bytes = 0;
  for (const j of jobs) { let t0 = performance.now(); const a = old.lzmaDecode(...j); t[0] += performance.now() - t0; t0 = performance.now(); const b = now.lzmaDecode(...j); t[1] += performance.now() - t0; bytes += b.length; if (Buffer.compare(a, b)) bad++; }
  console.log(`${path.basename(f)}: ${jobs.length} pieces, ${(bytes / 1e6).toFixed(0)} MB, ${t[0].toFixed(0)} -> ${t[1].toFixed(0)} ms, different ${bad}`);
}
process.exit(bad ? 1 : 0);
