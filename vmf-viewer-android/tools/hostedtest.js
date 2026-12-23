// Official maps from the bucket (hosted.js): the page is pointed (?hosted=) at a local copy of an export.html
// result folder, lists its maps under 공식 맵, opens one and counts what came with it.
// usage: node hostedtest.js <assets/web> <export folder: index.json.gz, maps/, c/> [map] [screenshot.png]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2]), exp = path.resolve(process.argv[3]);
const map = process.argv[4] || 'pl_badwater', shot = process.argv[5];
let requests = 0;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  const base = u.startsWith('/r2/') ? exp : root, f = path.join(base, u.replace(/^\/r2\//, '/'));
  if (u.startsWith('/r2/')) requests++;
  if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(f)] || 'application/octet-stream');
  const m = /^bytes=(\d+)-(\d+)$/.exec(q.headers.range || ''); // packs are read in ranges, as R2 serves them
  if (m) { const size = fs.statSync(f).size, a = +m[1], z = Math.min(+m[2], size - 1); r.statusCode = 206; r.setHeader('content-range', `bytes ${a}-${z}/${size}`); r.setHeader('content-length', z - a + 1); return fs.createReadStream(f, { start: a, end: z }).pipe(r); }
  fs.createReadStream(f).pipe(r);
}).listen(0, async () => {
  const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const pg = await (await b.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' })).newPage();
  const errors = [];
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await pg.goto(`http://127.0.0.1:${port}/index.html?hosted=http://127.0.0.1:${port}/r2/`);
  await pg.waitForFunction(() => /개/.test(document.getElementById('hostedLine').textContent) || /못/.test(document.getElementById('hostedLine').textContent), null, { timeout: 30000 });
  const res = { line: await pg.textContent('#hostedLine') };
  await pg.click('#hostedItem');
  res.list = await pg.$$eval('#mapAll [data-map]', (bs) => bs.map((x) => x.dataset.map));
  const t0 = Date.now();
  await pg.click(`#mapAll [data-map="${map}"]`); await pg.locator('#dlGo').click({ timeout: 2000 }).catch(() => {});
  await pg.waitForFunction('window.__viewer && window.__viewer.S.map', null, { timeout: 300000 });
  res.seconds = ((Date.now() - t0) / 1000).toFixed(1);
  await pg.waitForTimeout(500);
  await pg.evaluate(() => { const c = document.querySelector('#picker [data-cls="soldier"]'); if (c && window.__viewer.S.picking) c.click(); });
  await pg.waitForTimeout(1500);
  res.stats = await pg.evaluate(() => { const st = window.__viewer.S.map.stats, mi = window.__viewer.S.map.missing; return { textures: st.textures, extTextures: st.extTextures, props: st.props, missingModels: mi.models.length, missingMaterials: mi.materials.length, missingTextures: mi.textures.length }; });
  res.requests = requests;
  if (shot) await pg.screenshot({ path: shot });
  // the title's recent card opens it again from the bucket
  res.recent = await pg.evaluate(() => (JSON.parse(localStorage.getItem('spawnpoint.recent')) || [])[0]);
  res.errors = errors;
  console.log(JSON.stringify(res, null, 1));
  await b.close(); srv.close();
});
