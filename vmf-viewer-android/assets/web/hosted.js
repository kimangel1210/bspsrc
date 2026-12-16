// Official maps hosted on our own bucket (Cloudflare R2), laid out by export.html (export-core.js):
//   <base>index.json.gz   files [[path, size, origW?, origH?]], maps {name: {b, z, f: [file numbers]}}, steps
//   <base>maps/<name>.bsp.gz
//   <base>c/<path>        the game files maps read (textures shrunk to 512 px; the index keeps the original size)
// Shared by the page (list, map download) and the map worker (content). No DOM here.

// the bucket's public address; ?hosted=<url> on the page overrides it (for testing a copy elsewhere)
export const HOSTED_DEFAULT = '';

const isGzip = (u8) => u8.length > 2 && u8[0] === 0x1f && u8[1] === 0x8b;
// gzip bytes -> bytes (a host that already sent them decoded, with Content-Encoding, passes them through)
export async function gunzipBytes(u8) {
  if (!isGzip(u8)) return u8;
  const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export async function fetchIndex(base, signal) {
  const r = await fetch(base + 'index.json.gz', { signal });
  if (!r.ok) throw new Error(`목록을 받지 못했습니다 (HTTP ${r.status})`);
  const j = JSON.parse(new TextDecoder().decode(await gunzipBytes(new Uint8Array(await r.arrayBuffer()))));
  if (j.v !== 1) throw new Error('목록 형식이 맞지 않습니다');
  return j;
}

/** the files a map reads, as [path, size, origW?, origH?] */
export const mapFiles = (ix, name) => (ix.maps[name] ? ix.maps[name].f.map((i) => ix.files[i]) : []);
export const stepFiles = (ix) => (ix.steps || []).map((i) => ix.files[i]);

const fileUrl = (base, path) => base + 'c/' + path.split('/').map(encodeURIComponent).join('/');

/** the map itself, with download progress (done, total bytes) */
export async function fetchMap(base, name, total, onProgress, signal) {
  const r = await fetch(base + 'maps/' + encodeURIComponent(name) + '.bsp.gz', { signal });
  if (!r.ok) throw new Error(`맵을 받지 못했습니다 (HTTP ${r.status})`);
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
  return gunzipBytes(all);
}

/**
 * The game files of one map as the loader's file system ({ get(path) -> {size, orig, read()} }). All of them start
 * downloading at once, a few at a time, since the loader asks for them one after another: waiting for each in turn
 * would take minutes. onNet(n, bytes) after each file.
 */
export function hostedFs(base, list, onNet, lanes = 16) {
  const meta = new Map(list.map(([p, s, w, h]) => [p, { s, orig: w ? [w, h] : undefined }]));
  const got = new Map();
  let n = 0, bytes = 0;
  const fetchOne = (p) => {
    let pr = got.get(p);
    if (!pr) {
      pr = (async () => {
        for (let attempt = 0; ; attempt++) {
          try {
            const r = await fetch(fileUrl(base, p));
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const u8 = new Uint8Array(await r.arrayBuffer());
            n++; bytes += u8.length; if (onNet) onNet(n, bytes);
            return u8;
          } catch (err) {
            if (attempt >= 2) throw new Error(`${p}: ${err.message}`);
            await new Promise((res) => setTimeout(res, 500 * (attempt + 1)));
          }
        }
      })();
      got.set(p, pr);
    }
    return pr;
  };
  // fill the lanes in index order; the loader's own requests jump the queue through fetchOne
  const queue = [...meta.keys()];
  const lane = async () => { while (queue.length) { const p = queue.shift(); if (!got.has(p)) await fetchOne(p).catch(() => {}); } };
  for (let i = 0; i < lanes; i++) lane();
  return {
    sets: 'hosted',
    get(path) {
      const p = path.toLowerCase().replace(/\\/g, '/');
      const m = meta.get(p);
      return m ? { size: m.s, orig: m.orig, read: () => fetchOne(p) } : null;
    },
  };
}
