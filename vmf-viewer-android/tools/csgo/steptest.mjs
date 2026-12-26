// CS:GO's footsteps from its own scripts: every floor has a step for each side and a landing, and the files are there.
// usage: node steptest.mjs <folder with scripts/ and sound/> [folder with another game's scripts/ to check nothing changed there]
import fs from 'fs'; import path from 'path';
const { loadStepTable } = await import(new URL('../../assets/web/footsteps.js', import.meta.url)); const dir = process.argv[2];
const t = await loadStepTable(async (p) => { try { return fs.readFileSync(path.join(dir, p), 'latin1'); } catch { return null; } });
let bad = t.scripted && t.sided ? 0 : 1; const own = new Set(), lost = new Set(), name = (e) => e && e.waves[0].split('/').pop();
const floors = [...new Set(fs.readdirSync(path.join(dir, 'scripts')).filter((f) => /^surfaceproperties_cs/.test(f)).flatMap((f) => [...fs.readFileSync(path.join(dir, 'scripts', f), 'latin1').matchAll(/^"([^"]+)"\s*$/gm)].map((m) => m[1].toLowerCase())))];
for (const f of floors) for (const who of ['ct_', 't_', 'land_']) for (const side of [0, 1]) { const e = t.sound(f, side, who); if (!e) { bad++; console.log('FAIL no sound', who, f); continue; } own.add(e); for (const w of e.waves) if (!fs.existsSync(path.join(dir, w))) lost.add(w); }
for (const f of ['concrete', 'wood', 'carpet', 'metalvent', 'tile', 'wade', 'ladder']) console.log(f.padEnd(10), ['ct_', 't_', 'land_'].map((w) => name(t.sound(f, 1, w))).join('  '), '| right', name(t.sound(f, 0, 'ct_')));
for (const w of ['ct_', 't_', 'land_']) console.log('loudness', w, ['concrete', 'wood', 'metalvent'].map((f) => f + ' ' + t.sound(f, 1, w).gain.map((x) => x.toFixed(3)).join('-')).join(', '));
console.log(bad ? 'FAIL' : 'ok  ', floors.length, 'floors,', own.size, 'sounds; files not there:', [...lost].join(' ') || 'none'); process.exit(bad ? 1 : 0);
