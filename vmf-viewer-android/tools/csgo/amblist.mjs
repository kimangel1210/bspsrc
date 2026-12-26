// The ambient sounds CS:GO maps need, copied out of the unpacked csgo_*.zip for tools/css/ambencode.mjs, and what is not there.
// usage: node amblist.mjs <unpacked> <out folder> <map.bsp ...>
import fs from 'fs'; import path from 'path'; const at = (n) => import(new URL('../../assets/web/' + n, import.meta.url)); const { parseSoundscapes, parseSounds, ambientFiles } = await at('ambient.js');
const [D, out, ...maps] = process.argv.slice(2), scr = path.join(D, 'scripts'), scapes = {}, sounds = {}, text = (f) => { const b = fs.readFileSync(path.join(scr, f)); return b.toString(b[0] === 0xff && b[1] === 0xfe ? 'utf16le' : 'latin1'); };
for (const f of fs.readdirSync(scr)) { if (/^soundscapes.*\.(vsc|txt)$/.test(f) && !/manifest/.test(f)) Object.assign(scapes, parseSoundscapes(text(f))); else if (/^game_sounds.*\.txt$/.test(f) && !/manifest/.test(f)) for (const [k, v] of Object.entries(parseSounds(text(f)))) if (!(k in sounds)) sounds[k] = v; }
const want = new Set(), none = new Set(); for (const m of maps) {
  const b = fs.readFileSync(m), t = b.toString('latin1', b.readInt32LE(8), b.readInt32LE(8) + b.readInt32LE(12)), ents = t.split(/\}\s*\{/).map((x) => ({ kv: Object.fromEntries([...x.matchAll(/"([^"]*)" "([^"]*)"/g)].map((q) => [q[1].toLowerCase(), q[2]])) })); for (const e of ents) e.cls = (e.kv.classname || '').toLowerCase();
  const l = ambientFiles(ents, scapes, sounds); for (const f of l) want.add(f); for (const e of ents) if (/^env_soundscape$/.test(e.cls) && !scapes[(e.kv.soundscape || '').toLowerCase()]) none.add(e.kv.soundscape); console.log(path.basename(m), l.length, 'sounds');
}
let n = 0, bytes = 0; const lost = []; for (const w of want) { const f = path.join(D, w); if (!fs.existsSync(f)) { lost.push(w); continue; } const o = path.join(out, w); fs.mkdirSync(path.dirname(o), { recursive: true }); fs.copyFileSync(f, o); n++; bytes += fs.statSync(f).size; }
console.log('in all', n, (bytes / 1e6).toFixed(1) + ' MB; not there:', lost.join(' ') || 'none', '; zones without a script:', [...none].join(' ') || 'none');
