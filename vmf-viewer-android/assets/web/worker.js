import { buildMap } from './vmf.js';
import { loadBsp } from './bsp.js';

self.onmessage = async (e) => {
  const progress = (p) => self.postMessage({ type: 'progress', p });
  try {
    const bufs = [];
    let map;
    if (e.data.buffer) {
      map = await loadBsp(e.data.buffer, progress);
      for (const g of map.groups) bufs.push(g.positions.buffer, g.normals.buffer, g.uvs.buffer, g.uv2s.buffer);
      for (const t of map.textures) bufs.push(t.data.buffer);
      bufs.push(map.lightmap.data.buffer);
    } else {
      map = buildMap(e.data.text, progress);
      for (const k of ['opaque', 'translucent']) for (const a of ['positions', 'normals', 'colors', 'uvs']) bufs.push(map[k][a].buffer);
    }
    self.postMessage({ type: 'done', map }, bufs);
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.stack || err) });
  }
};
