import { buildMap } from './vmf.js';

self.onmessage = (e) => {
  try {
    const map = buildMap(e.data.text, (p) => self.postMessage({ type: 'progress', p }));
    const bufs = [];
    for (const k of ['opaque', 'translucent']) for (const a of ['positions', 'normals', 'colors', 'uvs']) bufs.push(map[k][a].buffer);
    self.postMessage({ type: 'done', map }, bufs);
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.stack || err) });
  }
};
