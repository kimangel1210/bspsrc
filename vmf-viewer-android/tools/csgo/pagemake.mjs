// csgofiles.html: takes what CS:GO's maps read out of an installed game, pictures cut to 1024 px, as zips to hand over. usage: node pagemake.mjs [list of files handed over before | -] [out.html] [list of the only files to take]
// The list names game files: a page with it is not for this repository.
import fs from 'fs'; const at = (p) => new URL(p, import.meta.url), bsp = fs.readFileSync(at('../../assets/web/bsp.js'), 'utf8'), from = fs.readFileSync(at('../tf/hitsounds.html'), 'utf8');
const piece = (start, end) => { const i = bsp.indexOf(start); if (i < 0) throw new Error(start); return bsp.slice(i, bsp.indexOf(end, i) + end.length).replace(/^export /, ''); };
const vtf = [piece('const FMT', ';\n'), piece('const facesOf', ';\n'), piece('function imageSize', '\n}\n'), piece('export function shrinkVtf', '\n}\n')].join('');
const dir = from.slice(from.indexOf('// VPK directory'), from.indexOf('async function run('));
const [list, out, ask] = process.argv.slice(2), have = list && list !== '-' ? (await import('zlib')).gzipSync(fs.readFileSync(list), { level: 9 }).toString('base64') : '';
fs.writeFileSync(out || at('csgofiles.html'), fs.readFileSync(at('csgofiles.src.html'), 'utf8').replace('/*VTF*/', () => vtf).replace('/*DIR*/', () => dir).replace('/*HAVE*/', () => have).replace("'/*ASK*/'", () => JSON.stringify(ask ? fs.readFileSync(ask, 'utf8').trim() : '')).replace('/*NEED*/', () => fs.readFileSync(at('need.js'), 'utf8')));
