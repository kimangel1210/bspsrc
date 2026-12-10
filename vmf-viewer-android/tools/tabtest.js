const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const [root, out, bsp] = process.argv.slice(2);
const srv = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(f)] || 'application/octet-stream');
  fs.createReadStream(f).pipe(r);
}).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
  pg.on('pageerror', e => console.log('pageerror:', e.message));
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
  // start screen: Tab still moves focus
  await pg.keyboard.press('Tab');
  console.log('start focus:', await pg.evaluate(() => document.activeElement.id || document.activeElement.tagName));
  await pg.setInputFiles('#file', bsp);
  await pg.waitForFunction('window.__viewer && window.__viewer.S.map && window.__viewer.S.ents', null, { timeout: 300000 }); await pg.evaluate(() => { const S = window.__viewer.S; if (S.pickDone) S.pickDone(); });
  await pg.click('#spawnBtn');
  console.log('after click focus:', await pg.evaluate(() => document.activeElement.id || document.activeElement.tagName));
  const idx0 = await pg.evaluate(() => window.__viewer.S.spawnIdx);
  await pg.keyboard.press('Space'); await pg.keyboard.press('Enter');
  await pg.waitForTimeout(300);
  console.log('spawnIdx unchanged by Space/Enter:', idx0 === await pg.evaluate(() => window.__viewer.S.spawnIdx));
  await pg.keyboard.down('Tab');
  await pg.waitForTimeout(500);
  console.log('focus after Tab:', await pg.evaluate(() => document.activeElement.id || document.activeElement.tagName));
  console.log('score shown:', await pg.evaluate(() => getComputedStyle(document.getElementById('score')).display));
  console.log(await pg.evaluate(() => document.getElementById('score').innerText));
  await pg.screenshot({ path: out });
  await pg.keyboard.up('Tab');
  console.log('score after release:', await pg.evaluate(() => getComputedStyle(document.getElementById('score')).display));
  await b.close(); srv.close();
});
