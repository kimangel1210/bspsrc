// Valve VPK (v1/v2) reader for game content the user picks on their own device
// (e.g. tf2_textures_dir.vpk + tf2_textures_000.vpk ...). Only reads the parts it needs:
// the *_dir.vpk tree is read whole, archive files are sliced per entry.

export const VPK_NAME = /^((?:tf2|hl2)_(?:textures|misc))_(dir|\d{3})\.vpk$/i;

/** Parse a *_dir.vpk tree. Returns Map(path -> {crc, archive, offset, length, preload}) */
export function parseVpkDir(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  if (dv.getUint32(0, true) !== 0x55aa1234) throw new Error('VPK 파일이 아닙니다');
  const version = dv.getUint32(4, true), treeSize = dv.getUint32(8, true);
  const header = version === 2 ? 28 : version === 1 ? 12 : -1;
  if (header < 0) throw new Error('지원하지 않는 VPK 버전 ' + version);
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

/**
 * A read-only file system over several VPK sets.
 * @param {{name: string, file: Blob}[]} list  the picked files (any order); unrelated files are ignored
 */
export async function openVpks(list) {
  const sets = new Map(); // "tf2_textures" -> {dir: Blob, archives: Map(index -> Blob)}
  for (const { name, file } of list) {
    const m = VPK_NAME.exec(name.split('/').pop());
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (!sets.has(key)) sets.set(key, { dir: null, archives: new Map() });
    if (m[2].toLowerCase() === 'dir') sets.get(key).dir = file; else sets.get(key).archives.set(Number(m[2]), file);
  }
  // later entries win: tf2 content over hl2 content, like the game's search paths
  const order = ['hl2_misc', 'hl2_textures', 'tf2_misc', 'tf2_textures'];
  const index = new Map();
  const loaded = [];
  for (const key of order) {
    const s = sets.get(key);
    if (!s || !s.dir) continue;
    const dirBlob = s.dir;
    const tree = parseVpkDir(await dirBlob.arrayBuffer());
    for (const [path, e] of tree) index.set(path, { e, s, dirBlob });
    loaded.push(key);
  }
  return {
    sets: loaded,
    files: index.size,
    get(path) {
      const hit = index.get(path);
      if (!hit) return undefined;
      const { e, s, dirBlob } = hit;
      return {
        size: (e.preload ? e.preload.length : 0) + e.length,
        async read() {
          let body = new Uint8Array(0);
          if (e.length) {
            const blob = e.archive === 0x7fff ? dirBlob : s.archives.get(e.archive);
            if (!blob) throw new Error(`VPK 조각 파일 _${String(e.archive).padStart(3, '0')}.vpk 이 없습니다`);
            body = new Uint8Array(await blob.slice(e.offset, e.offset + e.length).arrayBuffer());
          }
          if (!e.preload) return body;
          const out = new Uint8Array(e.preload.length + body.length);
          out.set(e.preload); out.set(body, e.preload.length);
          return out;
        },
      };
    },
  };
}
