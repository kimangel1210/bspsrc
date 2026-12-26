import { buildMap } from './vmf.js';
import { loadBsp } from './bsp.js';
import { openVpks } from './vpk.js';
import { appNet, idbStore, workerVpks } from './steamfs.js';

self.onmessage = async (e) => {
  if (e.data.touch) { // mark an opened official map's files as the newest and trim the oldest (app.js touchHosted)
    try { const { hostedStore } = await import('./hosted.js'); await hostedStore().touch(e.data.touch, e.data.max); self.postMessage({ type: 'touched' }); }
    catch (err) { self.postMessage({ type: 'warn', message: 'hosted trim: ' + err.message }); }
    return;
  }
  if (e.data.ready) { // the sides a player's sweep needs, for many brushes (app.js readyBeside): the biggest first, as they come last in the list
    const { sidesOf } = await import('./movement.js'), l = e.data.ready;
    for (let to = l.length; to > 0; to -= 24) { const from = Math.max(0, to - 24), sides = l.slice(from, to).map((b) => Float64Array.from(sidesOf(b).flat())); self.postMessage({ from, sides, left: from }, sides.map((x) => x.buffer)); }
    self.postMessage({}); return;
  }
  const progress = (p) => self.postMessage({ type: 'progress', p });
  try {
    const bufs = [], used = new Set(), touched = new Set(), filled = new Set(); // touched: Steam chunks the map read; filled: files from our bucket
    let map;
    if (e.data.buffer) {
      // a map that came packed with zstd (hosted.js fetchMap)
      if (new DataView(e.data.buffer).getUint32(0, true) === 0xfd2fb528) { const { decompress } = await import('./fzstd.js'), u8 = decompress(new Uint8Array(e.data.buffer)), all = new Uint8Array(u8.buffer), n = u8.length;
        // what comes out lies 12 bytes into its buffer: moved to the start of it, as a copy more of Dust 2 is 219 MB (a few zeros after the map's end do no harm)
        if (u8.byteOffset) all.copyWithin(0, u8.byteOffset, u8.byteOffset + n); all.fill(0, n); e.data.buffer = u8.buffer; }
      let fs = null;
      if (e.data.steam) {
        // official map from Steam (Android app): content is read chunk by chunk, downloading what is missing
        const net = appNet(), http = net.http;
        let n = 0, bytes = 0;
        net.http = async (url) => { const u8 = await http(url); n++; bytes += u8.length; self.postMessage({ type: 'net', n, bytes }); return u8; };
        try { fs = await openVpks(await workerVpks(e.data.steam, net, idbStore(), touched)); } catch (err) { fs = null; self.postMessage({ type: 'warn', message: 'Steam: ' + err.message }); }
      } else if (e.data.hosted) {
        // official map from our bucket: its game files come from there, fetched ahead of the loader
        const { hostedFs, hostedStore } = await import('./hosted.js');
        const h = e.data.hosted, total = h.files.length;
        const store = h.have.length || h.save ? hostedStore(h.ns) : null;
        fs = hostedFs(h.base, h.files, h.packs, (n, bytes) => self.postMessage({ type: 'net', n, bytes, total: total - h.have.length }), 6, store, h.have, h.save);
      } else if (e.data.vpks && e.data.vpks.length) {
        try { fs = await openVpks(e.data.vpks); } catch (err) { fs = null; self.postMessage({ type: 'warn', message: 'VPK: ' + err.message }); }
      }
      // note every linked-content file the map reads: the page keeps just those for the next visit
      if (fs && !e.data.hosted) {
        const get = fs.get;
        fs.get = (path) => {
          const hit = get(path);
          if (!hit) return hit;
          return { size: hit.size, read() { used.add(path); return hit.read(); } };
        };
      }
      if (e.data.fill) {
        // a map opened from a file: what the linked folder has not (all of it, with none linked) comes from our bucket.
        // A folder of another game is searched last: the same path can be a different file there
        const { hostedFs, hostedStore, layeredFs } = await import('./hosted.js');
        const f = e.data.fill, store = f.save ? hostedStore(f.ns) : null;
        const have = store ? await store.have(f.files).catch(() => []) : [];
        const net = hostedFs(f.base, f.files, f.packs, (n, bytes, total) => self.postMessage({ type: 'net', n, bytes, total }), 6, store, have, f.save, true);
        const get = net.get;
        net.get = (path) => {
          const hit = get(path);
          return hit && { ...hit, read() { filled.add(path); return hit.read(); } };
        };
        fs = !fs ? net : f.folderLast ? layeredFs(net, fs, net) : layeredFs(fs, net, net);
      }
      map = await loadBsp(e.data.buffer, progress, { maxTex: e.data.maxTex, maxExtTex: e.data.maxExtTex, packed: e.data.packed, hdr: e.data.hdr, oldLzma: e.data.old ? (await import('./lzma-old.js')).decodeValveLzma : null, fs, name: e.data.name });
      if (fs) map.stats.vpk = fs.sets;
      if (fs && fs.flush) await fs.flush(); // the downloaded files are kept before this worker goes
      const groups = map.groups.concat(...map.bodies.map((b) => b.groups));
      for (const g of groups) { bufs.push(g.positions.buffer, g.normals.buffer, g.uvs.buffer, g.uv2s.buffer); if (g.blends) bufs.push(g.blends.buffer); if (g.lsteps) bufs.push(g.lsteps.buffer); }
      for (const m of map.models) for (const me of m.meshes) {
        bufs.push(me.positions.buffer, me.normals.buffer, me.uvs.buffer, me.index.buffer);
        if (me.uv2s) bufs.push(me.uv2s.buffer);
        if (me.weights) bufs.push(me.weights.buffer, me.bones.buffer);
      }
      for (const t of map.textures) bufs.push((t.mips ? t.mips[0].data : t.data).buffer);
      for (const p of map.props) { if (p.vlight) for (const c of p.vlight) bufs.push(c.buffer); if (p.vsun) for (const c of p.vsun) bufs.push(c.buffer); }
      bufs.push(map.lightmap.data.buffer); if (map.terrain) bufs.push(map.terrain.tris.buffer, map.terrain.surf.buffer);
      if (map.ambient) for (const u of Object.values(map.ambient.files)) if (!bufs.includes(u.buffer)) bufs.push(u.buffer);
      if (map.cc) for (const u of Object.values(map.cc)) if (!bufs.includes(u.buffer)) bufs.push(u.buffer);
      if (map.skyFaces) bufs.push(map.skyFaces.buffer);
      if (map.eyeLight) for (const k of ['index', 'box', 'samples']) bufs.push(map.eyeLight[k].buffer);
      for (const c of map.cubes) for (const l of c) for (const f of l.faces) bufs.push(f.buffer);
      for (const c of map.cubeSpots) if (c.raw) bufs.push(c.raw.data.buffer);
      for (const w of map.waterTex) for (const d of w.kind === 'cube' ? w.faces : [w.data]) bufs.push(d.buffer);
    } else {
      map = buildMap(e.data.text, progress);
      const sets = [map, ...map.bodies.filter((b) => b.render).map((b) => b.render)];
      for (const r of sets) for (const k of ['opaque', 'translucent']) for (const a of ['positions', 'normals', 'colors', 'uvs']) bufs.push(r[k][a].buffer);
    }
    self.postMessage({ type: 'done', map, used: e.data.steam || e.data.hosted ? [] : [...used], steamChunks: [...touched], filled: [...filled] }, bufs);
  } catch (err) {
    const where = String(err && err.stack || '').split('\n').find((l) => /\.js:\d/.test(l)) || '';
    self.postMessage({ type: 'error', message: String(err && err.message || err) + (where ? ' (' + where.replace(/^.*\//, '').replace(/^\s*at\s*/, '') + ')' : '') });
  }
};
