// Linked folder and bucket together (setGame with real files from disk): the folder's own files are used first, the
// rest comes down. usage: BUCKET=<bucket> CSS=<folder with cstrike_pak_*.vpk> node foldermix.cjs <map.bsp>
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../../assets/web'), bucket = path.resolve(process.env.BUCKET); let sent = 0;
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]).slice(1), f = u.startsWith('r2/') ? path.join(bucket, u.slice(3)) : path.join(root, u || 'index.html');
  if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  const m = /^bytes=(\d+)-(\d+)$/.exec(q.headers.range || ''), size = fs.statSync(f).size;
  if (m) { const z = Math.min(+m[2], size - 1); sent += z - m[1] + 1; r.writeHead(206, {}); return fs.createReadStream(f, { start: +m[1], end: z }).pipe(r); }
  r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r);
}).listen(0, async () => { const here = `http://127.0.0.1:${srv.address().port}/`, b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const pg = await (await b.newContext({ viewport: { width: 640, height: 360 }, locale: 'ko-KR', serviceWorkers: 'block' })).newPage(), errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  for (const link of [true, false]) {
    await pg.goto(`${here}index.html?hosted=${here}r2/`); await pg.waitForFunction(() => /\d+개/.test(document.getElementById('hostedLine').textContent));
    await pg.evaluate(async () => { const h = await import('./hosted.js'); await h.hostedStore().clear(); });
    if (link) { await pg.setInputFiles('#vpkFiles', fs.readdirSync(process.env.CSS).filter((n) => /^cstrike_pak_/.test(n)).map((n) => path.join(process.env.CSS, n))); await pg.waitForTimeout(500); }
    else { await pg.click('#tMenu [data-act=settings]'); await pg.click('#settings [data-tab=others]'); if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT }); await pg.click('label:has(#setFill)'); await pg.click('#setOk'); }
    const n = sent; await pg.setInputFiles('#file', process.argv[2]); await pg.waitForFunction('window.__viewer && window.__viewer.S.map', null, { timeout: 60000 });
    console.log(link ? 'folder + bucket' : 'filling turned off', JSON.stringify({ line: await pg.textContent('#gameStatus'), MB: ((sent - n) / 1048576).toFixed(1), ...(await pg.evaluate(() => { const m = window.__viewer.S.map; return { textures: m.stats.textures, ext: m.stats.extTextures, big: Math.max(...m.textures.map((t) => t.width || t.w || 0)), missing: Object.values(m.missing).map((x) => x.length) }; })) }));
    if (link) await pg.evaluate(async () => { const r = await navigator.storage.getDirectory(); for (const d of ['content', 'maps-cache']) await r.removeEntry(d, { recursive: true }).catch(() => {}); });
  }
  console.log('errors', errs); await b.close(); srv.close(); });
