// title-screen map list: link a TF2-like folder, search, open, then reload and open again from the browser's copy
// usage: node maplisttest.js <assets/web> <folder that looks like "Team Fortress 2" (tf/maps/*.bsp, tf/download/maps/*.bsp)>
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2]), tf2 = path.resolve(process.argv[3]);
const srv = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(f)] || 'application/octet-stream');
  fs.createReadStream(f).pipe(r);
}).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', (e) => errors.push(e.message));
  const url = `http://127.0.0.1:${srv.address().port}/index.html`;
  await pg.goto(url);
  const res = {};
  res.hiddenBefore = await pg.evaluate(() => getComputedStyle(document.getElementById('maps')).display === 'none');
  await pg.setInputFiles('#vpkDir', tf2);
  await pg.waitForTimeout(300);
  // with game content in the folder, the viewer asks at once whether to keep it for the next visit
  res.asksToRemember = await pg.evaluate(() => getComputedStyle(document.getElementById('rememberAsk')).display !== 'none');
  await pg.click('#rememberYes'); // maps are kept only with storing on (v1.6.6)
  const names = () => pg.evaluate(() => [...document.querySelectorAll('#mapAll [data-map]')].map((b) => b.textContent + (b.classList.contains('off') ? ' (off)' : '')));
  res.listed = await names();
  await pg.fill('#mapSearch', 'gam');
  res.search = await names();
  await pg.fill('#mapSearch', '');
  await pg.screenshot({ path: path.join(process.env.OUT || '.', 'maplist.png') });
  await pg.click('#mapAll [data-map="alpha.bsp"]');
  await pg.waitForFunction('window.__viewer && window.__viewer.S.map', null, { timeout: 300000 });
  res.opened = await pg.evaluate(() => window.__viewer.S.mapName);
  await pg.waitForTimeout(1500); // the copy into the browser finishes in the background
  // next visit: the folder is gone, the copied map still opens
  await pg.reload();
  await pg.waitForTimeout(800);
  res.afterReload = await names();
  res.recent = await pg.evaluate(() => [...document.querySelectorAll('#mapRecent [data-map]')].map((b) => b.textContent));
  res.note = await pg.textContent('#mapNote');
  await pg.screenshot({ path: path.join(process.env.OUT || '.', 'maplist_reload.png') });
  await pg.click('#mapAll [data-map="beta.bsp"]');
  await pg.waitForTimeout(300);
  res.notStored = await pg.textContent('#status');
  await pg.click('#mapRecent [data-map="alpha.bsp"]');
  await pg.waitForFunction('window.__viewer && window.__viewer.S.map', null, { timeout: 300000 });
  res.reopened = await pg.evaluate(() => window.__viewer.S.mapName);
  res.errors = errors;
  console.log(JSON.stringify(res, null, 1));
  await b.close(); srv.close();
});
