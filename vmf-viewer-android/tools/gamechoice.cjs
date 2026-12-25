// Opening map files that two games play: the window, what it remembers, the pause menu's switch.
// usage: node gamechoice.cjs <web folder> <surf map .bsp> <other map .bsp> [screenshot folder]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const [root, surf, other, out] = process.argv.slice(2), types = { '.js': 'text/javascript', '.html': 'text/html' };
const srv = http.createServer((q, r) => fs.readFile(path.join(root, q.url.split('?')[0]), (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(q.url.split('?')[0])] || 'application/octet-stream' }); r.end(d); }));
srv.listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await b.newContext({ viewport: { width: 960, height: 540 }, serviceWorkers: 'block', locale: 'ko-KR' })).newPage(), bad = [];
  let fails = 0; const ok = (n, v, x = '') => { if (!v) fails++; console.log(v ? 'ok  ' : 'BAD ', n, x); };
  p.on('pageerror', (e) => bad.push(e.message));
  await p.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => raf((t) => (f.name === 'frame' ? setTimeout(() => f(performance.now()), 150) : f(t))); if (!localStorage.getItem('vmfviewer.settings')) localStorage.setItem('vmfviewer.settings', JSON.stringify({ quality: 'low', autoFull: false, ambient: 0, fill: false })); });
  await p.goto(`http://127.0.0.1:${srv.address().port}/index.html?hosted=http://127.0.0.1:1/`); await p.waitForTimeout(800);
  const V = (f, a) => p.evaluate(f, a), shown = () => V(() => document.getElementById('gamePop').classList.contains('on')), pick = () => V(() => document.querySelector('#gameSeg .on').dataset.g);
  const inMap = async (cs) => { await p.waitForFunction((cs) => { const S = window.__viewer.S; return S.map && S.picking && (S.map.game === 'css') === cs; }, cs, { timeout: 25000 }); await V(() => document.querySelector('#picker [data-cls]').click()); await p.waitForTimeout(500); };
  await p.setInputFiles('#file', surf); await p.waitForSelector('#gamePop.on'); const first = await pick(); ok('asks for a surf map, the spawns\' game picked', ['tf', 'css'].includes(first), first); if (out) await p.screenshot({ path: out + '/choice.png' });
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); ok('Esc cancels', !(await shown()) && !(await V(() => window.__viewer.S.map)));
  await p.setInputFiles('#file', surf); await p.waitForSelector('#gamePop.on'); await p.click('#gameSeg [data-g="tf"]'); await p.keyboard.press('Enter'); await inMap(false); ok('opens as TF2', true, await V(() => window.__viewer.S.P.cls.id));
  await p.keyboard.press('Escape'); await V(() => { if (!window.__viewer.S.paused) document.getElementById('pauseBtn').click(); }); await p.waitForTimeout(400); ok('menu says so', /팀 포트리스 2/.test(await p.textContent('#pGame')), await p.textContent('#pGameTl')); if (out) await p.screenshot({ path: out + '/menu.png' });
  await p.click('#pGameItem'); await p.waitForSelector('#gamePop.on'); ok('three games: it asks which', (await V(() => document.querySelectorAll('#gameSeg [data-g]').length)) === 3); await p.click('#gameSeg [data-g="css"]'); await p.click('#gameGo'); await inMap(true); ok('menu opens it as CS:S', true, await V(() => window.__viewer.S.P.cls.id));
  await V(() => window.__viewer.S.map = null).catch(() => {}); await p.reload(); await p.waitForTimeout(800); await p.setInputFiles('#file', surf); await p.waitForSelector('#gamePop.on'); ok('remembers the last one', (await pick()) === 'css'); await p.click('#gamePop .vg-foot [data-close]');
  await p.setInputFiles('#file', other); await p.waitForFunction(() => window.__viewer.S.map, null, { timeout: 30000 }); ok('another map opens without asking', !(await shown()));
  ok('no errors', !bad.length, bad.join(' / ').slice(0, 300)); await b.close(); srv.close(); process.exit(fails ? 1 : 0);
});
