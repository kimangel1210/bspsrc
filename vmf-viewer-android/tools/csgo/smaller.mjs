// Gives maps in the live list their smaller file (.s.zst of ../slimmap.mjs), where it saves enough to be worth a second file: older pages go on with .bsp.zst.
// usage: node smaller.mjs <live index3.json.gz> <folder with the .s.zst> <out>     then ../r2upload.mjs <out> ... --prefix csgo/ (maps first, the list last)
import fs from 'fs'; import path from 'path'; import zlib from 'zlib';
const [live, from, out] = process.argv.slice(2), ix = JSON.parse(zlib.gunzipSync(fs.readFileSync(live))); let was = 0, now = 0, up = 0, n = 0; fs.mkdirSync(path.join(out, 'maps'), { recursive: true });
for (const [name, m] of Object.entries(ix.maps)) {
  const f = path.join(from, name + '.s.zst'), s = fs.existsSync(f) ? fs.statSync(f).size : Infinity; was += m.q; delete m.s;
  if (m.q - s < Math.max(1e6, m.q * 0.05)) { now += m.q; continue; }
  m.s = s; now += s; up += s; n++; fs.copyFileSync(f, path.join(out, 'maps', name + '.s.zst')); console.log(name.padEnd(16), (m.q / 1e6).toFixed(1), '->', (s / 1e6).toFixed(1), 'MB');
}
fs.writeFileSync(path.join(out, 'index3.json.gz'), zlib.gzipSync(JSON.stringify({ ...ix, made: new Date().toISOString() }), { level: 9 }));
console.log(n, 'maps smaller; all', (was / 1e6).toFixed(0), '->', (now / 1e6).toFixed(0), 'MB; to upload', (up / 1e6).toFixed(0), 'MB');
