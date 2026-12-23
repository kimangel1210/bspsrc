const W = new URL('../../assets/web/', import.meta.url).href;
const { openVpks } = await import(W + 'vpk.js');
const { loadBsp } = await import(W + 'bsp.js');
import fs from 'fs'; import path from 'path';
const D = process.env.CSS_DATA || 'css-data';
const list = [];
for (const sub of ['cstrike', 'hl2', 'platform']) for (const n of fs.readdirSync(path.join(D, sub))) if (n.endsWith('.vpk')) list.push({ name: n, file: await fs.openAsBlob(path.join(D, sub, n)) });
const vfs = await openVpks(list);
console.log('sets', vfs.sets, vfs.files);
const failed = new Set(); const g0 = vfs.get.bind(vfs); vfs.get = (p) => { const e = g0(p); if (!e) return e; return { size: e.size, read: () => e.read().catch((err) => { failed.add(p); throw err; }) }; };
globalThis.FAILED = failed;
for (const m of process.argv.slice(2)) {
  const b = fs.readFileSync(path.join(D, 'cstrike/maps', m + '.bsp'));
  const t = Date.now();
  try {
    const out = await loadBsp(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), () => {}, { fs: vfs });
    const cls = {}; for (const e of out.entities) cls[e.cls] = (cls[e.cls] || 0) + 1;
    console.log(m, 'v' + out.version, Date.now() - t + 'ms', 'tex', out.textures.length, 'missing', JSON.stringify(out.missing).slice(0,400), 'props', out.props.length, 'models', out.models.length, 'spawns', out.spawns.length, 'sky', out.sky && out.sky.name, 'skyCam', !!out.skyCamera);
    console.log('  ents', Object.entries(cls).sort((a,b)=>b[1]-a[1]).slice(0, 30).map(([k,v])=>k+':'+v).join(' '));
  } catch (e) { console.log(m, 'ERR', e.stack.split('\n').slice(0,3).join(' | ')); }
}
console.log('read failures (hl2_textures data not in the server depot):', failed.size, [...failed].slice(0, 12).join(' '));
process.exit(0);
