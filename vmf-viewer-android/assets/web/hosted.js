// Official maps hosted on our own bucket (Cloudflare R2), laid out by export.html (export-core.js):
//   <base>index.json.gz   v2: files [[path, size, origW (0: not shrunk), origH, pack, offset]], packs, maps, steps
//   <base>maps/<name>.bsp.gz
//   <base>packs/pNNN.bin  the game files maps read, end to end (textures shrunk to 512 px; the index keeps the
//                         original size); read with HTTP range requests, neighbouring files in one
//   <base>index3.json.gz  v3 (tools/repack.mjs): the same with every file deflated on its own, [6] its size in the pack (none: as it is)
//   (v1 had each file at <base>c/<path>; still read the same way)
// Shared by the page (list, map download) and the map worker (content). No DOM here.
import { L } from './i18n.js';
import { GAME_LIST, DEFAULT_GAME, gamesOf } from './games.js';

// the bucket's public address; ?hosted=<url> on the page overrides it (for testing a copy elsewhere)
export const HOSTED_DEFAULT = 'https://pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev/'; // bucket spawnpoint (r2.dev: rate-limited, fine for a trial)

// one bundle per game (games.js bucket), each with its own index, maps and packs: TF2 at the top of the bucket, the others under a folder.
// ns keeps their files apart in the browser's store (the same path can be a different file in another game).
export const HOSTED_GAMES = GAME_LIST.map((g) => ({ id: g.id, name: g.title, ...g.bucket }));

const isGzip = (u8) => u8.length > 2 && u8[0] === 0x1f && u8[1] === 0x8b;
// a deflated file of n bytes, for name in what goes wrong. Written and read by hand: twice as fast as through a Blob and a Response,
// with two thousand small files a map
async function inflated(b, n, name) {
  const d = new DecompressionStream('deflate'), w = d.writable.getWriter(), rd = d.readable.getReader(), out = new Uint8Array(n); let at = 0;
  w.write(b).catch(() => {}); w.close().catch(() => {}); // what is wrong with it the reader says too
  for (;;) { const { done, value } = await rd.read(); if (done) break; if (at + value.length > n) throw new Error(`${name}: longer than ${n} bytes`); out.set(value, at); at += value.length; }
  if (at !== n) throw new Error(`${name}: ${at} of ${n} bytes`);
  return out;
}
// gzip bytes -> bytes (a host that already sent them decoded, with Content-Encoding, passes them through)
export async function gunzipBytes(u8) {
  if (!isGzip(u8)) return u8;
  const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** plain: a list that only comes in the older form (the ambient sounds) */
export async function fetchIndex(base, signal, plain = false) {
  // the list of the deflated packs; without one (another bucket, a copy for tests) the older list
  let r = plain ? null : await fetch(base + 'index3.json.gz', { signal });
  if (!r || r.status === 404) r = await fetch(base + 'index.json.gz', { signal });
  if (!r.ok) throw new Error(L('목록을 받지 못했습니다', 'Could not get the list') + ` (HTTP ${r.status})`);
  const j = JSON.parse(new TextDecoder().decode(await gunzipBytes(new Uint8Array(await r.arrayBuffer()))));
  if (![1, 2, 3].includes(j.v)) throw new Error(L('목록 형식이 맞지 않습니다', 'The list is in an unknown format'));
  // a map with q is there as .bsp.zst too, that many bytes (tools/slimmap.mjs); z is the .gz, which older apps go on reading
  // was: the sizes of its earlier files, as one kept on the device is still the same map (getMap)
  // s: smaller still, with textures laid out in a way older apps do not know, as .s.zst
  for (const m of Object.values(j.maps || {})) if (m.s || m.q) { m.was = [m.z, m.q]; m.z = m.s || m.q; m.zst = m.s ? 's' : true; }
  return j;
}

/** the files a map reads, as [path, size, origW, origH, pack?, offset?, deflated size?] */
// ix.items: the health kits and ammo boxes, which any map may have
export const mapFiles = (ix, name) => (ix.maps[name] ? [...new Set(ix.maps[name].f.concat(ix.items || []))].map((i) => ix.files[i]) : []);
export const stepFiles = (ix) => (ix.steps || []).map((i) => ix.files[i]);

const fileUrl = (base, path) => base + 'c/' + path.split('/').map(encodeURIComponent).join('/');

/** the map itself, with download progress (done, total bytes); onRaw gets it as it came, to keep. One packed with zstd is handed on packed:
 *  the worker unpacks it (worker.js), as that would hold up the page */
export async function fetchMap(base, name, total, onProgress, signal, onRaw, zst = false) {
  const r = await fetch(base + 'maps/' + encodeURIComponent(name) + (zst === 's' ? '.s.zst' : zst ? '.bsp.zst' : '.bsp.gz'), { signal });
  if (!r.ok) throw new Error(L('맵을 받지 못했습니다', 'Could not download the map') + ` (HTTP ${r.status})`);
  const parts = [];
  let done = 0;
  if (r.body) {
    const rd = r.body.getReader();
    for (;;) {
      const { done: end, value } = await rd.read();
      if (end) break;
      parts.push(value); done += value.length;
      if (onProgress) onProgress(done, total || done);
    }
  } else { const u8 = new Uint8Array(await r.arrayBuffer()); parts.push(u8); done = u8.length; }
  const all = new Uint8Array(done);
  let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  if (onRaw) onRaw(all);
  return gunzipBytes(all);
}

/**
 * The game files of one map as the loader's file system ({ get(path) -> {size, orig, read()} }). All of them start
 * downloading at once, a few requests at a time, since the loader asks for them one after another: waiting for each
 * in turn would take minutes. With packs (index v2), files that sit close together in a pack come in one range
 * request. onNet(n files, bytes) as they arrive.
 */
/** how much of the network a file takes */
export const netSize = (f) => f[6] || f[1];
export const RANGE_GAP = 64 * 1024, RANGE_MAX = 8 * 1048576;
export function planRanges(list) {
  const ranges = [];
  const sorted = list.filter((f) => f[4] !== undefined).slice().sort((a, b) => a[4] - b[4] || a[5] - b[5]);
  let r = null;
  for (const f of sorted) {
    const [p, , , , k, at] = f, s = netSize(f);
    if (!r || r.k !== k || at - r.end > RANGE_GAP || at + s - r.start > RANGE_MAX) { r = { k, start: at, end: at + s, files: [] }; ranges.push(r); }
    r.files.push(p); r.end = Math.max(r.end, at + s);
  }
  return ranges;
}
async function retry(what, fn, tries = () => 3) {
  for (let attempt = 0; ; attempt++) {
    try { return await fn(); } catch (err) {
      if (attempt >= tries() - 1) throw new Error(`${what}: ${err.message}`);
      await new Promise((res) => setTimeout(res, 500 * (attempt + 1)));
    }
  }
}
// store (optional, hostedStore()): files in `have` are read from it instead of the network, and what comes from the
// network is written to it when `save` is set. flush() waits for those writes.
// lazy: nothing is fetched until asked for: a map opened from a file has no list of what it reads, so the loader names
// what it needs in batches (prefetch) and only those come down; onNet then also gets how many were named so far.
// Once the network is found down, the rest fails at once instead of trying file by file (the map opens without them);
// a short break is waited out: longer once something has come down, and down is only down for 5 s.
export function hostedFs(base, list, packs, onNet, lanes = 6, store = null, have = [], save = false, lazy = false) {
  const meta = new Map(list.map(([p, s, w, h, k, at, c]) => [p, { s, orig: w ? [w, h] : undefined, k, at, c }]));
  const haveSet = new Set(store ? have : []);
  let n = 0, bytes = 0, named = 0, downAt = -Infinity, okAt = -Infinity;
  const count = (files, b) => { n += files; bytes += b; if (onNet) onNet(n, bytes, named); };
  const got = new Map(); // path -> Promise<Uint8Array>
  const writes = [];
  const keep = (entries) => { if (store && save) writes.push(store.putFiles(entries).catch((err) => console.warn('hosted store', err))); };
  // a stored file: from the store; gone meanwhile (cleared, trimmed): from the network after all
  const fromStore = (p, net) => store.getFile(p, meta.get(p).s).then((u8) => u8 || net()).catch(() => net());
  // a file out of the bytes of its range
  const cut = async (u8, r, p) => {
    const m = meta.get(p), b = u8.slice(m.at - r.start, m.at - r.start + (m.c || m.s)); if (!m.c) return b;
    return inflated(b, m.s, p);
  };
  let queue, fetchOne, prefetch = async () => {};
  if (packs && packs.length && list.some((f) => f[4] !== undefined)) {
    const ranges = lazy ? [] : planRanges(list.filter((f) => !haveSet.has(f[0]))), rangeOf = new Map();
    for (const r of ranges) for (const p of r.files) rangeOf.set(p, r);
    const load = (r) => {
      if (!r.pr && performance.now() - downAt < 5000) r.pr = Promise.reject(new Error('offline'));
      else if (!r.pr) {
        r.pr = retry(packs[r.k], async () => {
          const res = await fetch(base + packs[r.k], { headers: { Range: `bytes=${r.start}-${r.end - 1}` } });
          if (res.status !== 206 && res.status !== 200) throw new Error(`HTTP ${res.status}`);
          let u8 = new Uint8Array(await res.arrayBuffer());
          okAt = performance.now();
          if (res.status === 200) u8 = u8.subarray(r.start, r.end); // a host that ignored the range: whole pack
          count(r.files.length, u8.length);
          // the store gets copies of its own: a reader may hand the bytes it was given on to someone else.
          // slice, not subarray: IndexedDB stores a view's whole buffer, so every file would take the whole range
          // with it (a range of hundreds of small files then grew too big to write, and those files were never kept)
          // as it came, still deflated: half the room on the device
          keep(r.files.map((p) => { const m = meta.get(p); return [p, u8.slice(m.at - r.start, m.at - r.start + (m.c || m.s)), m.c ? m.s : 0]; }));
          return u8;
        }, () => (lazy && okAt > 0 ? 6 : 3));
        if (lazy) r.pr.catch((err) => { if (!/HTTP \d/.test(err.message) && performance.now() - okAt > 5000) downAt = performance.now(); }); // no answer at all, and nothing else came in the last 5 s
      }
      if (!r.shared) { // its files are unpacked as soon as it is in, side by side; then its own bytes can go
        r.shared = true;
        for (const p of r.files) if (!got.has(p)) { got.set(p, r.pr.then((u8) => cut(u8, r, p))); got.get(p).catch(() => {}); }
        r.pr.then(() => Promise.all(r.files.map((p) => got.get(p)))).then(() => { r.pr = Promise.resolve(null); }).catch(() => {});
      }
      return r.pr;
    };
    const rangeFor = (p) => { let r = rangeOf.get(p); if (!r) { const m = meta.get(p); r = { k: m.k, start: m.at, end: m.at + (m.c || m.s), files: [p] }; rangeOf.set(p, r); } return r; };
    const net = (p) => { load(rangeFor(p)); return got.get(p); };
    fetchOne = (p) => {
      if (!got.has(p)) { if (haveSet.has(p)) got.set(p, fromStore(p, () => { got.delete(p); return net(p); })); else net(p); }
      return got.get(p);
    };
    queue = ranges.slice();
    let running = 0;
    const lane = async () => { running++; while (queue.length) { const r = queue.shift(); if (!r.pr) await load(r).catch(() => {}); } running--; };
    for (let i = 0; i < lanes; i++) lane();
    // the files named here start downloading together (neighbours in one request); resolves when they are in or failed
    prefetch = (paths) => {
      const want = [...new Set(paths)].filter((p) => meta.has(p) && !haveSet.has(p) && !got.has(p) && !rangeOf.has(p));
      if (!want.length) return Promise.resolve();
      const plan = planRanges(want.map((p) => { const m = meta.get(p); return [p, m.s, 0, 0, m.k, m.at, m.c]; }));
      for (const r of plan) for (const p of r.files) rangeOf.set(p, r);
      named += want.length; queue.push(...plan);
      while (running < lanes && queue.length) lane();
      return Promise.all(plan.map(async (r) => { while (!r.pr) await new Promise((res) => setTimeout(res, 10)); return r.pr.catch(() => {}); }));
    };
  } else {
    const net = (p) => retry(p, async () => {
      const res = await fetch(fileUrl(base, p));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const u8 = new Uint8Array(await res.arrayBuffer());
      count(1, u8.length); keep([[p, u8]]);
      return u8;
    });
    fetchOne = (p) => {
      if (!got.has(p)) got.set(p, haveSet.has(p) ? fromStore(p, () => net(p)) : net(p));
      return got.get(p);
    };
    queue = [...meta.keys()].filter((p) => !haveSet.has(p));
    const lane = async () => { while (queue.length) { const p = queue.shift(); if (!got.has(p)) await fetchOne(p).catch(() => {}); } };
    for (let i = 0; i < 16; i++) lane();
  }
  return {
    sets: 'hosted',
    prefetch,
    flush: () => Promise.all(writes),
    get(path) {
      const p = path.toLowerCase().replace(/\\/g, '/');
      const m = meta.get(p);
      return m ? { size: m.s, orig: m.orig, read: () => fetchOne(p) } : null;
    },
  };
}

/** Which game a map file was made for, by its spawns; DEFAULT_GAME when they do not say. */
export const gameOfBsp = (buffer) => gamesOfBsp(buffer).game;
/** The same, and whether the file has spawns of more than one game (then it is not the default one's). */
export function gamesOfBsp(buffer) {
  const dv = new DataView(buffer), ofs = dv.getInt32(8, true); let len = dv.getInt32(12, true); // lump 0: entities
  if (ofs >= 0 && ofs + len > buffer.byteLength && ofs + len - buffer.byteLength <= 4) len = buffer.byteLength - ofs; // a file a few bytes short (bsp.js unpackLumps)
  if (ofs < 0 || len < 0 || ofs + len > buffer.byteLength) return { game: DEFAULT_GAME, both: false };
  const t = new TextDecoder('latin1').decode(new Uint8Array(buffer, ofs, len)), are = gamesOf(t, dv.getInt32(4, true));
  return { game: are.find((g) => g !== DEFAULT_GAME) || DEFAULT_GAME, both: are.length > 1 };
}
/** One list out of a game's index and its extra one (HOSTED_GAMES more: files no official map reads), pack numbers joined. */
export function allFiles(ix, more, dir) {
  if (!more) return { files: ix.files, packs: ix.packs || [] };
  const n = (ix.packs || []).length;
  return { files: ix.files.concat(more.files.map((f) => [f[0], f[1], f[2], f[3], f[4] + n, f[5], f[6]])), packs: (ix.packs || []).concat(more.packs.map((p) => dir + p)) };
}
/** Two file systems as one: the first that has a file gives it. prefetch asks the hosted one for what comes from it. */
export function layeredFs(first, second, hosted) {
  const other = hosted === first ? null : first; // searched before the hosted one
  return {
    sets: hosted.sets,
    flush: hosted.flush,
    get: (p) => first.get(p) || second.get(p),
    prefetch: (paths) => hosted.prefetch(other ? paths.filter((p) => !other.get(p)) : paths),
  };
}

// ---------------------------------------------------------------- keeping downloaded maps (Android app)
// IndexedDB "hosted" (page and worker): data holds the bytes ('m:<map>' the map, 'f:<ns><path>' a game file,
// '#index<ns>' the list for offline use; ns: HOSTED_GAMES, '' for TF2), meta holds {s: bytes kept, n: size when unpacked (if deflated), t: last used, z: the map's download size} per key, small enough
// to read whole for the size total and trimming (least recently used first).
export const HOSTED_KEEP_MAX = 3 * 1024 ** 3;
const PART = 96 * 1048576, partKey = (k, i) => `${k}#${i}`; // a big map's parts, beside where it would lie whole
const dropData = (d, k) => { d.delete(k); if (k.startsWith('m:')) for (let i = 0; i < 6; i++) d.delete(partKey(k, i)); };
export function hostedStore(ns = '') {
  const fk = (p) => 'f:' + ns + p;
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open('hosted', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('data'); r.result.createObjectStore('meta'); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
  const tx = async (names, mode, fn) => {
    const d = await db();
    return new Promise((resolve, reject) => {
      const t = d.transaction(names, mode), out = fn(...names.map((n) => t.objectStore(n)));
      t.oncomplete = () => resolve(out && 'result' in out ? out.result : out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  };
  const get = (store, k) => tx([store], 'readonly', (s) => s.get(k));
  return {
    // maps are kept packed as they came (earlier ones unpacked: gunzipBytes passes those through, and zstd ones)
    async getMap(name, z, was = []) {
      const m = await get('meta', 'm:' + name); if (!m || (m.z !== z && !was.includes(m.z))) return null;
      if (!m.parts) { const u8 = await get('data', 'm:' + name); return u8 ? gunzipBytes(u8) : null; }
      const all = new Uint8Array(m.s); for (let i = 0; i < m.parts; i++) { const u = await get('data', partKey('m:' + name, i)); if (!u) return null; all.set(u, i * PART); } return gunzipBytes(all);
    },
    // the bytes are copied when this is called, so the caller may hand the buffer on right after
    // one too big for a browser to take at once (127 MB in Chrome; CS:GO's Cache) is kept in parts
    putMap: (name, z, u8) => tx(['data', 'meta'], 'readwrite', (d, m) => {
      const k = 'm:' + name, parts = u8.length > PART ? Math.ceil(u8.length / PART) : 0; dropData(d, k);
      if (parts) for (let i = 0; i < parts; i++) d.put(u8.slice(i * PART, (i + 1) * PART), partKey(k, i)); else d.put(u8, k);
      m.put({ s: u8.length, t: Date.now(), z, ...(parts ? { parts } : {}) }, k);
    }),
    // a file is kept as { z: deflated bytes, n: size }, or as its bytes when it came so (and before v1.16.11)
    async getFile(p, size) { const v = await get('data', fk(p)); return !v ? null : v.z ? (v.n === size ? inflated(v.z, v.n, p) : null) : v.length === size ? v : null; },
    putFiles: (entries) => tx(['data', 'meta'], 'readwrite', (d, m) => {
      const t = Date.now();
      for (const [p, u8, n] of entries) { d.put(n ? { z: u8, n } : u8, fk(p)); m.put(n ? { s: u8.length, n, t } : { s: u8.length, t }, fk(p)); }
    }),
    // which of a map's files are kept at the right size
    async have(files) {
      const all = await this.allMeta();
      return files.filter(([p, s]) => { const m = all.get(fk(p)); return m && (m.n || m.s) === s; }).map((f) => f[0]);
    },
    // read whole in two requests: a cursor takes an event per file, which a busy page (slow drawing) stretched to
    // half a minute for one map, holding up the footsteps
    async allMeta() {
      const [k, v] = await tx(['meta'], 'readonly', (m) => [m.getAllKeys(), m.getAll()]);
      return new Map(k.result.map((key, i) => [key, v.result[i]]));
    },
    fileKey: fk,
    // a map was opened: it and its files are the newest; then drop the oldest over max (never these)
    async touch(keys, max) {
      // files marked within the hour (all of them, when just downloaded) are left as they are: over a thousand small
      // writes took half a minute on a slow device, and everything reading the store waited for them
      const now = Date.now(), meta = await this.allMeta(), mine = new Set(keys);
      const old = keys.filter((k) => meta.has(k) && now - meta.get(k).t > 3600e3);
      if (old.length) await tx(['meta'], 'readwrite', (m) => { for (const k of old) { const v = meta.get(k); v.t = now; m.put(v, k); } });
      const all = [...meta].sort((a, b) => a[1].t - b[1].t);
      let total = all.reduce((a, [, v]) => a + v.s, 0);
      const drop = [];
      for (const [k, v] of all) { if (total <= max) break; if (mine.has(k)) continue; drop.push(k); total -= v.s; }
      if (drop.length) await tx(['data', 'meta'], 'readwrite', (d, m) => { for (const k of drop) { dropData(d, k); m.delete(k); } });
    },
    async usage() {
      let bytes = 0; const maps = [];
      for (const [k, v] of await this.allMeta()) { bytes += v.s; if (k.startsWith('m:')) maps.push(k.slice(2)); }
      return { bytes, maps };
    },
    // a file on its own, like the knife's bundle: the browser's cache serves it online, this copy offline
    getKept: (k) => get('data', k + ns),
    putKept: (k, u8) => tx(['data'], 'readwrite', (d) => { d.put(u8, k + ns); }),
    getIndex: () => get('data', '#index' + ns),
    putIndex: (ix) => tx(['data'], 'readwrite', (d) => { d.put(ix, '#index' + ns); }),
    // every game's maps and files; the lists stay
    clear: () => tx(['data', 'meta'], 'readwrite', (d, m) => {
      m.clear();
      const c = d.openKeyCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { if (!String(cur.key).startsWith('#')) d.delete(cur.key); cur.continue(); } };
    }),
  };
}
