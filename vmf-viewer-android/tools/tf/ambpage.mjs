// Builds ambsounds.html (one file the user opens on the PC with TF2) from ambsounds.src.html, the MP3 encoder and the list of sounds.
// usage: npm i wasm-media-encoders@0.7.0; node ambpage.mjs <src.html> <node_modules/wasm-media-encoders> <list.txt> <out.html>
import fs from 'fs';
const [src, pkg, list, out] = process.argv.slice(2), put = { ENCODER: fs.readFileSync(pkg + '/dist/umd/WasmMediaEncoder.min.js', 'utf8').replace(/\/\/# sourceMapping.*/, ''),
  WASM: fs.readFileSync(pkg + '/wasm/mp3.wasm').toString('base64'), LIST: fs.readFileSync(list, 'utf8').trim() };
let t = fs.readFileSync(src, 'utf8'); for (const k in put) t = t.replace(`/*${k}*/`, () => put[k]);
fs.writeFileSync(out, t);
