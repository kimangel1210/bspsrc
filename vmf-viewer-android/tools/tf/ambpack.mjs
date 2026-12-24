// Pack the ambient sounds for the bucket: ambient/pack-1.bin and ambient/index.json.gz (files, loops, soundscapes, sound scripts), apart
// from the maps' own index. usage: node ambpack.mjs <the tf2_ambient zips, unpacked together> <folder of the game's scripts/*.txt> <out folder> [pack name]
// The scripts: tfserver.mjs '^scripts/(soundscape|game_sounds)' (or the survey in vpkindex). Then: node ../r2upload.mjs <out> <account> spawnpoint
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { parseSoundscapes, parseSounds } from '../../assets/web/ambient.js';
const [src, scr, out, pack = 'ambient/pack-1.bin', shared] = process.argv.slice(2);
const text = (f) => { const b = fs.readFileSync(path.join(scr, path.basename(f))); return b.toString(b[0] === 0xff && b[1] === 0xfe ? 'utf16le' : 'latin1'); };
const listed = (m) => [...text(m).replace(/\/\/.*/g, '').matchAll(/"(?:file|precache_file|preload_file)"\s+"([^"]+)"/gi)].map((x) => x[1]).filter((f) => fs.existsSync(path.join(scr, path.basename(f))));
// an entry with a brace too many or too few hides the ones after it: each is read on its own too
const all = (parse, t) => { const r = parse(t), at = [...t.matchAll(/^"?[^\s"{}/][^"{}\n]*"?[ \t]*(\/\/.*)?\r?\n\s*\{/gm)].map((m) => m.index).concat(t.length); for (let i = 0; i + 1 < at.length; i++) for (const [k, v] of Object.entries(parse(t.slice(at[i], at[i + 1]))).slice(0, 1)) if (!(k in r)) r[k] = v; return r; };
const scapes = {}, snd = {};
for (const f of listed('soundscapes_manifest.txt')) Object.assign(scapes, all(parseSoundscapes, text(f))); // the last one of a name counts
for (const f of fs.readdirSync(scr).filter((x) => /^soundscapes_(?!manifest)/.test(x))) for (const [k, v] of Object.entries(all(parseSoundscapes, text(f)))) if (!(k in scapes)) scapes[k] = v; // one map's own (soundscapes_<map>.txt)
for (const f of listed('game_sounds_manifest.txt')) for (const [k, v] of Object.entries(all(parseSounds, text(f)))) if (!(k in snd)) snd[k] = v; // the first one
const info = Object.assign({}, ...fs.readdirSync(src).filter((f) => /^info\d+\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(src, f), 'utf8'))));
const walk = (d) => fs.readdirSync(path.join(src, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]));
const files = [], loop = {}, parts = []; let at = 0;
for (const f of walk('sound').sort()) {
  const p = f.replace(/\.wav\.mp3$/, '.wav'), b = fs.readFileSync(path.join(src, f)), i = info[p];
  files.push([p, b.length, 0, 0, 0, at]); parts.push(b); at += b.length;
  if (i && i.lap) loop[p] = [i.rate, i.n, i.cue ?? i.smpl[0], i.lap];
}
// CS:S: also what TF2's pack has of the sounds they share (hl2/): [its index, the list of paths, where that pack is from this one's base]
const packs = [pack];
if (shared) {
  const [ixf, list, dir] = shared.split(','), o = JSON.parse(zlib.gunzipSync(fs.readFileSync(ixf))), ok = new Set(fs.readFileSync(list, 'utf8').split('\n').map((l) => l.split('\t')[0].toLowerCase())), had = new Set(files.map((f) => f[0]));
  for (const q of o.packs) packs.push(dir + q);
  for (const f of o.files) if (ok.has(f[0]) && !had.has(f[0])) { files.push([f[0], f[1], 0, 0, 1 + f[4], f[5]]); if (o.loop[f[0]]) loop[f[0]] = o.loop[f[0]]; }
}
const have = new Set(files.map((f) => f[0])), sounds = Object.fromEntries(Object.entries(snd).filter(([, v]) => v.w.some((w) => have.has(w))));
fs.mkdirSync(path.join(out, 'ambient'), { recursive: true }); fs.writeFileSync(path.join(out, pack), Buffer.concat(parts));
const ix = zlib.gzipSync(JSON.stringify({ v: 2, packs, files, loop, scapes, sounds }), { level: 9 }); fs.writeFileSync(path.join(out, 'ambient/index.json.gz'), ix);
console.log('files', files.length, (at / 1e6).toFixed(1) + ' MB', 'loops', Object.keys(loop).length, 'soundscapes', Object.keys(scapes).length, 'sounds', Object.keys(sounds).length, 'of', Object.keys(snd).length, 'index', (ix.length / 1024).toFixed(0) + ' KB');
