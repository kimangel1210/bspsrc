// Valve VPK (v1/v2) reader for game content the user picks on their own device
// (e.g. tf2_textures_dir.vpk + tf2_textures_000.vpk ...). Only reads the parts it needs:
// the *_dir.vpk tree is read whole, archive files are sliced per entry.
import { L } from './i18n.js';
import { GAME_LIST, DEFAULT_GAME } from './games.js';

// the games' own VPKs (games.js paks) and the hl2 ones every Source 2013 game mounts after them
const HL2_PAKS = ['hl2_misc', 'hl2_textures', 'hl2_sound_misc'], PAKS = [...HL2_PAKS, ...GAME_LIST.flatMap((g) => g.paks)];
export const VPK_NAME = new RegExp(`^(${PAKS.join('|')})_(dir|\\d{3})\\.vpk$`, 'i');
const pakOf = (name) => (/^(.*)_[^_]*$/.exec(name.toLowerCase()) || [])[1];
/** Which game a set of VPK names belongs to (its id, or null when only hl2 ones are there). */
export function vpkGame(names) {
  const paks = new Set(names.map(pakOf)), are = GAME_LIST.filter((g) => g.paks.some((p) => paks.has(p))).map((g) => g.id);
  return are.find((g) => g !== DEFAULT_GAME) || are[0] || null;
}
/** whether a VPK may hold sounds' scripts and floor materials: the misc ones, and a game's only one */
export const isMiscVpk = (name) => /_misc_/i.test(name) || GAME_LIST.some((g) => g.paks.length === 1 && g.paks[0] === pakOf(name));

/** Parse a *_dir.vpk tree. Returns Map(path -> {crc, archive, offset, length, preload}) */
export function parseVpkDir(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  if (dv.getUint32(0, true) !== 0x55aa1234) throw new Error(L('VPK 파일이 아닙니다', 'Not a VPK file'));
  const version = dv.getUint32(4, true), treeSize = dv.getUint32(8, true);
  const header = version === 2 ? 28 : version === 1 ? 12 : -1;
  if (header < 0) throw new Error(L('지원하지 않는 VPK 버전 ', 'Unsupported VPK version ') + version);
  const dataBase = header + treeSize;
  const dec = new TextDecoder('latin1');
  let p = header;
  const str = () => { const s = p; while (u8[p]) p++; return dec.decode(u8.subarray(s, p++)); };
  const files = new Map();
  for (;;) {
    const ext = str(); if (!ext) break;
    for (;;) {
      const dir = str(); if (!dir) break;
      for (;;) {
        const name = str(); if (!name) break;
        const preloadLen = dv.getUint16(p + 4, true), archive = dv.getUint16(p + 6, true);
        const offset = dv.getUint32(p + 8, true), length = dv.getUint32(p + 12, true);
        p += 18; // crc, preload size, archive, offset, length, 0xffff terminator
        const preload = preloadLen ? u8.slice(p, p + preloadLen) : null;
        p += preloadLen;
        const path = ((dir === ' ' ? '' : dir + '/') + name + (ext === ' ' ? '' : '.' + ext)).toLowerCase();
        files.set(path, { archive, offset: archive === 0x7fff ? dataBase + offset : offset, length, preload });
      }
    }
  }
  return files;
}

/** Where a loose file lives, from its path inside the picked folder (null: not game content we read). */
const LOOSE_EXT = /\.(mdl|vvd|vtx|phy|vmt|vtf|raw)$/;
const LOOSE_SOUND = /^sound\/player\/footsteps\/[^/]+\.wav$/; // the only sounds the viewer plays so far
export function loosePath(relPath) {
  const parts = relPath.toLowerCase().replace(/\\/g, '/').split('/');
  // CS:S keeps the base floor materials (footsteps) here, not in a VPK
  if (/(^|\/)hl2\/scripts\/surfaceproperties\.txt$/.test(parts.join('/'))) return { path: 'scripts/surfaceproperties.txt', prio: 'tf' };
  const i = parts.findIndex((p) => p === 'models' || p === 'materials' || p === 'sound');
  if (i < 0) return null;
  const rest = parts.slice(i).join('/');
  if (parts[i] === 'sound' ? !LOOSE_SOUND.test(rest) : !LOOSE_EXT.test(parts[parts.length - 1])) return null;
  const pre = parts.slice(0, i);
  return { path: parts.slice(i).join('/'), prio: pre.includes('download') ? 'download' : pre.includes('custom') ? 'custom' : 'tf' };
}

/**
 * A read-only file system over several VPK sets and loose files, searched like the game's gameinfo:
 * custom, the game's VPKs (games.js paks), loose files in the game folder, hl2 VPKs, download.
 * @param {{name: string, file: Blob, path?: string, prio?: string}[]} list  picked files; unrelated ones are ignored
 */
export async function openVpks(list) {
  const sets = new Map(); // "tf2_textures" -> {dir: Blob, archives: Map(index -> Blob)}
  const loose = { custom: new Map(), tf: new Map(), download: new Map() };
  for (const { name, file, path, prio } of list) {
    if (path) { if (loose[prio] && !loose[prio].has(path)) loose[prio].set(path, file); continue; }
    const m = VPK_NAME.exec(name.split('/').pop());
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (!sets.has(key)) sets.set(key, { dir: null, archives: new Map() });
    if (m[2].toLowerCase() === 'dir') sets.get(key).dir = file; else sets.get(key).archives.set(Number(m[2]), file);
  }
  const tfIndex = new Map(), hl2Index = new Map();
  const loaded = [];
  // within a group later sets win (textures over misc is irrelevant: paths differ)
  for (const key of PAKS) {
    const s = sets.get(key);
    if (!s || !s.dir) continue;
    const dirBlob = s.dir;
    const tree = parseVpkDir(await dirBlob.arrayBuffer());
    const index = key.startsWith('hl2') ? hl2Index : tfIndex; // tfIndex: the game's own VPKs, whichever game
    for (const [path, e] of tree) index.set(path, { e, s, dirBlob });
    loaded.push(key);
  }
  const looseCount = loose.custom.size + loose.tf.size + loose.download.size;
  if (looseCount) loaded.push(L(`낱개 파일 ${looseCount}`, `${looseCount} loose files`));
  const blobEntry = (blob) => ({ size: blob.size, async read() { return new Uint8Array(await blob.arrayBuffer()); } });
  const vpkEntry = ({ e, s, dirBlob }) => ({
    size: (e.preload ? e.preload.length : 0) + e.length,
    async read() {
      let body = new Uint8Array(0);
      if (e.length) {
        const blob = e.archive === 0x7fff ? dirBlob : s.archives.get(e.archive);
        if (!blob) throw new Error(L(`VPK 조각 파일 _${String(e.archive).padStart(3, '0')}.vpk 이 없습니다`, `VPK part file _${String(e.archive).padStart(3, '0')}.vpk is missing`));
        body = new Uint8Array(await blob.slice(e.offset, e.offset + e.length).arrayBuffer());
      }
      if (!e.preload) return body;
      const out = new Uint8Array(e.preload.length + body.length);
      out.set(e.preload); out.set(body, e.preload.length);
      return out;
    },
  });
  return {
    sets: loaded,
    files: tfIndex.size + hl2Index.size + looseCount,
    get(path) {
      let hit;
      if ((hit = loose.custom.get(path))) return blobEntry(hit);
      if ((hit = tfIndex.get(path))) return vpkEntry(hit);
      if ((hit = loose.tf.get(path))) return blobEntry(hit);
      if ((hit = hl2Index.get(path))) return vpkEntry(hit);
      if ((hit = loose.download.get(path))) return blobEntry(hit);
      return undefined;
    },
  };
}
