// App keeping (hosted.js): files from a pack are kept in IndexedDB and read back with the network cut. Local, no R2.
// V3=1: each file deflated, as in index3. usage: [N=3000] [V3=1] node keeptest.cjs <assets/web>
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const root = process.argv[2];
// synthetic pack: N files, sizes 2..60 KB, next to each other
const N = +(process.env.N || 400); const files = []; let at = 0; const parts = [];
for (let i = 0; i < N; i++) { const s = 2048 + ((i * 7919) % 58000); const b = Buffer.alloc(s, i & 255); b.writeUInt32LE(i, 0); const z = process.env.V3 && i % 5 ? require('zlib').deflateSync(b, { level: 9 }) : b; parts.push(z); files.push([`materials/x/f${i}.vtf`, s, 0, 0, 0, at, ...(z === b ? [] : [z.length])]); at += z.length; }
const pack = Buffer.concat(parts);
let reqs = 0, cut = false;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u.startsWith('/r2/')) {
    if (cut) { r.destroy(); return; } reqs++;
    const m = /^bytes=(\d+)-(\d+)$/.exec(q.headers.range || ''); const a = +m[1], z = +m[2];
    r.writeHead(206, { 'content-range': `bytes ${a}-${z}/${pack.length}`, 'access-control-allow-origin': '*' }); return r.end(pack.subarray(a, z + 1));
  }
  const f = path.join(root, u); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }); r.end(d); } });
}).listen(8124, async () => {
  const b = await chromium.launch(); const pg = await (await b.newContext()).newPage();
  await pg.goto('http://127.0.0.1:8124/index.html?nothing'); 
  const run = (have, save) => pg.evaluate(async ({ files, have, save }) => {
    const mod = await import('./hosted.js'); const st = mod.hostedStore();
    const h = have ? await st.have(files) : [];
    const fs = mod.hostedFs('/r2/', files, ['packs/p.bin'], null, 6, st, h, save);
    let bad = 0, fail = 0;
    await Promise.all(files.map(async ([p, s], i) => { try { const u8 = await fs.get(p).read(); if (u8.length !== s || new DataView(u8.buffer, u8.byteOffset).getUint32(0, true) !== i) bad++; } catch { fail++; } }));
    await fs.flush(); await new Promise((r) => setTimeout(r, 300));
    // how big is each stored record really (a view keeps its whole buffer)
    const db = await new Promise((r) => { const o = indexedDB.open('hosted', 1); o.onsuccess = () => r(o.result); });
    const rec = await new Promise((r) => { const g = db.transaction('data').objectStore('data').get('f:' + files[1][0]); g.onsuccess = () => r(g.result); });
    const est = await navigator.storage.estimate();
    return { have: h.length, bad, fail, unpacked: rec && (rec.n || rec.length), recLen: rec && (rec.z || rec).length, recBuf: rec && (rec.z || rec).buffer.byteLength, usageMB: (est.usage / 1048576).toFixed(1) };
  }, { files, have, save });
  console.log('pack MB', (pack.length / 1048576).toFixed(1));
  console.log('first', JSON.stringify(await run(false, true)), 'requests', reqs);
  reqs = 0; cut = true;
  console.log('offline', JSON.stringify(await run(true, true)), 'requests', reqs);
  await b.close(); srv.close();
});
