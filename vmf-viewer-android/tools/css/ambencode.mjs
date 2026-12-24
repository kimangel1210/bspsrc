// The sounds of Counter-Strike: Source's public server (tools/tf/tfserver.mjs <out> '^sound/ambient/' 232330 cstrike/cstrike_pak) as MP3, the
// way ambsounds.html makes TF2's: <out>/sound/....wav.mp3 and info1.json. Then ambpack.mjs.
// usage: node ambencode.mjs <folder with sound/> <node_modules/wasm-media-encoders> <out folder>
import fs from 'fs'; import path from 'path'; import vm from 'vm';
const [src, pkg, out] = process.argv.slice(2), WasmMediaEncoder = (() => { const m = { exports: {} }; vm.runInThisContext('(function (module, exports) {' + fs.readFileSync(path.join(pkg, 'dist/umd/WasmMediaEncoder.min.js'), 'utf8') + '\n})')(m, m.exports); return m.exports; })();
const page = fs.readFileSync(new URL('../tf/ambsounds.src.html', import.meta.url), 'utf8'), code = page.slice(page.indexOf('// WAV (PCM'), page.indexOf('const T = Array.from('));
const wasm = fs.readFileSync(path.join(pkg, 'wasm/mp3.wasm')).toString('base64'), convert = new Function('WasmMediaEncoder', 'WASM', code + '\nreturn convert;')(WasmMediaEncoder, wasm);
fs.mkdirSync(out, { recursive: true });
const walk = (d) => fs.readdirSync(path.join(src, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name])), info = {}; let n = 0, bad = 0;
for (const f of walk('sound').filter((x) => x.endsWith('.wav')).sort()) {
  try { const r = await convert(new Uint8Array(fs.readFileSync(path.join(src, f)))), o = path.join(out, f + '.mp3'); fs.mkdirSync(path.dirname(o), { recursive: true }); fs.writeFileSync(o, r.mp3); info[f] = r.info; n++; } catch (err) { bad++; console.log(f, err.message); }
}
fs.writeFileSync(path.join(out, 'info1.json'), JSON.stringify(info)); console.log('sounds', n, 'failed', bad, 'loops', Object.values(info).filter((i) => i.lap).length);
