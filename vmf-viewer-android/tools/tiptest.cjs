// The ⓘ in the title of the sound details window: hover, tap, Esc, and that the box stays on the screen. usage: node tiptest.cjs <assets/web> <screenshot folder>
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'); const [root, out] = process.argv.slice(2), types = { '.js': 'text/javascript', '.html': 'text/html' };
const srv = http.createServer((q, r) => fs.readFile(path.join(root, q.url.split('?')[0]), (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(q.url.split('?')[0])] || 'application/octet-stream' }); r.end(d); }));
srv.listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await Promise.all([['pc', { viewport: { width: 900, height: 620 }, deviceScaleFactor: 2 }, 'ko-KR'], ['pc-en', { viewport: { width: 900, height: 620 } }, 'en-US'], ['phone', devices['Pixel 7 landscape'], 'ko-KR'], ['tall', devices['Pixel 7'], 'ko-KR'], ['iphone', devices['iPhone SE'], 'en-US']].map(async ([n, d, locale]) => {
    const { defaultBrowserType, ...dev } = d, p = await (await b.newContext({ ...dev, locale, serviceWorkers: 'block' })).newPage(), bad = []; p.on('pageerror', (e) => bad.push(e.message));
    await p.goto(`http://127.0.0.1:${srv.address().port}/index.html`); await p.waitForTimeout(1200); await p.evaluate(() => { document.querySelector('#tMenu [data-act="settings"]').click(); document.querySelector('#settings [data-tab="audio"]').click(); document.getElementById('mixBtn').click(); });
    const touch = !!d.hasTouch, open = () => p.evaluate(() => { const t = document.getElementById('mixTip'), r = t.getBoundingClientRect(); return !t.classList.contains('on') ? 'shut' : r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.right <= document.querySelector('#mixPop .vg').getBoundingClientRect().right ? 'on screen' : 'cut off'; }), r = [await open()];
    if (touch) await p.tap('#mixTipBtn'); else await p.hover('#mixTipBtn'); r.push(await open()); await p.screenshot({ path: `${out}/info-${n}.png` });
    if (touch) await p.tap('#mixPop .vg-foot .grow'); else await p.mouse.move(5, 5); r.push(await open());
    if (touch) { await p.tap('#mixTipBtn'); r.push(await open()); await p.tap('#mixTipBtn'); r.push(await open()); } else { await p.focus('#mixTipBtn'); await p.keyboard.press('Enter'); r.push(await open()); await p.keyboard.press('Escape'); r.push(await open(), await p.isVisible('#mixPop .vg')); }
    console.log(n, JSON.stringify(r), JSON.stringify(bad));
  }));
  await b.close(); srv.close();
});
