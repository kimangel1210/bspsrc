// export.html: loads maps the way the viewer does and reports which game files each one read (export-core.js)
import { openVpks } from './vpk.js';
import { mapContent } from './export-core.js';

let fs = null;
self.onmessage = async (e) => {
  const d = e.data;
  try {
    if (d.vpks) { fs = await openVpks(d.vpks); self.postMessage({ type: 'ready', sets: fs.sets }); return; }
    const { used, missing } = await mapContent(await d.file.arrayBuffer(), fs);
    self.postMessage({ type: 'map', name: d.name, used, missing });
  } catch (err) {
    self.postMessage({ type: 'error', name: d.name, message: String(err && err.message || err) });
  }
};
