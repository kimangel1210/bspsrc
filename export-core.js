// Hosted content export (export.html): from an installed TF2, the official maps and exactly the game files the viewer
// reads for them, laid out for a static file host (Cloudflare R2):
//   maps/<name>.bsp.gz   the map, gzipped
//   packs/<set>/pNNN.bin the content files (vmt, vtf shrunk to EXPORT_MAX_TEX, mdl, vvd, vtx, phy, footstep scripts and
//                        sounds) laid end to end, up to PACK_MAX each, grouped by the first map that reads them, so a
//                        map's files sit together and come in a few HTTP range requests (and a few files to upload:
//                        the R2 dashboard takes only so many at once)
//   index.json.gz        v2: files [[path, size, origW (0: not shrunk), origH, pack, offset]], packs [names],
//                        maps {name: {b, z, f: [file numbers]}}, steps
//   c/<path>             each content file on its own: the export's working copy, not uploaded
// No DOM here: the page, its workers and the node test share this file.
import { loadBsp, shrinkVtf } from './bsp.js';
import { loadStepTable } from './footsteps.js';

export const EXPORT_MAX_TEX = 512; // the viewer decodes game textures at 512 px at most (maxExtTex)
export const INDEX_NAME = 'index.json.gz';
export const PACK_MAX = 96 * 1048576; // well under the dashboard's 300 MB a file

/**
 * Where each content file goes: steps first (every map plays them), then each map's files in map order, a file in the
 * pack of the first map that reads it. Returns { packs: [[path, ...], ...], at: Map(path -> [pack, offset]) }.
 * @param {string[]} order  paths in the order to lay them down
 * @param {(p: string) => number} size
 */
export function planPacks(order, size) {
  const packs = [], at = new Map();
  let cur = null, used = 0;
  for (const p of order) {
    if (at.has(p)) continue;
    const s = size(p);
    if (!cur || (used + s > PACK_MAX && used > 0)) { cur = []; packs.push(cur); used = 0; }
    at.set(p, [packs.length - 1, used]);
    cur.push(p); used += s;
  }
  return { packs, at };
}
// each export lays its packs in a folder of its own (set: when it was made), so uploading a new set never changes the
// bytes an index already online points at; the site switches over when the new index.json.gz goes up last
export const packName = (i, set) => `packs/${set ? set + '/' : ''}p${String(i).padStart(3, '0')}.bin`;
export const packSet = (d = new Date()) => d.toISOString().replace(/[-:T]/g, '').slice(0, 12); // YYYYMMDDhhmm (UTC)
/** paths in pack order: steps, then each map's (sorted by name) */
export const packOrder = (maps, steps) => [...steps, ...[...maps.keys()].sort().flatMap((n) => maps.get(n).used)];

/** The game content files a map reads (sorted paths), found by loading it the way the viewer does. */
export async function mapContent(buffer, fs) {
  const used = new Set();
  const rec = {
    get(p) {
      const e = fs.get(p);
      if (!e) return e;
      return { size: e.size, read() { used.add(p); return e.read(); } };
    },
  };
  const map = await loadBsp(buffer, () => {}, { maxTex: EXPORT_MAX_TEX, maxExtTex: EXPORT_MAX_TEX, fs: rec });
  const miss = map.missing || {};
  const missing = ['models', 'materials', 'textures'].reduce((n, k) => n + (miss[k] ? (miss[k].length ?? miss[k].size ?? 0) : 0), 0);
  return { used: [...used].sort(), missing };
}

/** The footstep scripts and sounds (the same for every map). */
export async function stepContent(fs) {
  const text = async (p) => { const e = fs.get(p); return e ? new TextDecoder('latin1').decode(await e.read()) : null; };
  const table = await loadStepTable(text);
  return [...new Set(table.files)].filter((p) => fs.get(p)).sort();
}

/** The bytes to host for a content file, and the original size of a texture that was shrunk. */
export function hostedFile(path, bytes) {
  if (!/\.vtf$/.test(path)) return { bytes };
  const small = shrinkVtf(bytes, EXPORT_MAX_TEX);
  if (small === bytes) return { bytes };
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { bytes: small, orig: [dv.getUint16(16, true), dv.getUint16(18, true)] };
}

export async function gzip(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
export async function gunzip(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/**
 * index.json.gz bytes.
 * @param {Map<string, {s: number, o?: number[]}>} files  path -> hosted size, original texture size
 * @param {Map<string, {b: number, z: number, used: string[]}>} maps
 * @param {string[]} steps
 */
export async function makeIndex(files, maps, steps, plan, set) {
  const paths = [...files.keys()].sort();
  const num = new Map(paths.map((p, i) => [p, i]));
  const ids = (list) => list.filter((p) => num.has(p)).map((p) => num.get(p));
  const index = {
    v: 2, made: new Date().toISOString(), maxTex: EXPORT_MAX_TEX,
    packs: plan.packs.map((_, i) => packName(i, set)),
    files: paths.map((p) => { const f = files.get(p), [k, o] = plan.at.get(p); return [p, f.s, f.o ? f.o[0] : 0, f.o ? f.o[1] : 0, k, o]; }),
    maps: Object.fromEntries([...maps.keys()].sort().map((n) => { const m = maps.get(n); return [n, { b: m.b, z: m.z, f: ids(m.used) }]; })),
    steps: ids(steps),
  };
  return gzip(new TextEncoder().encode(JSON.stringify(index)));
}

/** index.json.gz bytes -> { files: Map(path -> {s, o?}), maps: Map(name -> {b, z, f: paths}), steps: paths } */
export async function readIndex(bytes) {
  const j = JSON.parse(new TextDecoder().decode(await gunzip(bytes)));
  const files = new Map(), byNum = [];
  for (const [p, s, w, h, k, at] of j.files) { files.set(p, { s, ...(w ? { o: [w, h] } : {}), ...(k !== undefined ? { k, at } : {}) }); byNum.push(p); }
  const maps = new Map(Object.entries(j.maps).map(([n, m]) => [n, { b: m.b, z: m.z, f: m.f.map((i) => byNum[i]) }]));
  return { v: j.v, made: j.made, packs: j.packs || [], files, maps, steps: j.steps.map((i) => byNum[i]) };
}
