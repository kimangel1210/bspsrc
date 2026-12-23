// The knife in hand on an official CS:S map: how it looks and when it swings. This checkout's web files, game files from the
// real bucket. usage: [KNIFE=<folder with knife.bin.gz>] node knifetest.cjs <map> <out prefix> [phone]   (LIVE=1: the live site)
const { chromium, devices } = require('playwright'), fs = require('fs'), path = require('path');
const [map, out, dev] = process.argv.slice(2), ROOT = path.resolve(__dirname, '../../assets/web') + '/';
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined });
  const c = await b.newContext({ serviceWorkers: 'block', locale: 'ko-KR', ...(dev ? { ...devices['Pixel 7 landscape'], deviceScaleFactor: 1 } : { viewport: { width: 800, height: 450 } }) });
  if (!process.env.LIVE) await c.route('https://kimangel1210.github.io/bspsrc/**', (r) => {
    const f = ROOT + (decodeURIComponent(new URL(r.request().url()).pathname.replace('/bspsrc/', '')) || 'index.html');
    return fs.existsSync(f) ? r.fulfill({ path: f, contentType: /js$/.test(f) ? 'text/javascript' : /html$/.test(f) ? 'text/html' : 'application/octet-stream' }) : r.fulfill({ status: 404 });
  });
  if (process.env.KNIFE) await c.route('**/css/knife.bin.gz', (r) => r.fulfill({ path: process.env.KNIFE + '/knife.bin.gz', headers: { 'access-control-allow-origin': '*' } }));
  const p = await c.newPage(), err = [], res = {};
  p.on('pageerror', (e) => err.push(e.message)); p.on('console', (m) => /error|warning/.test(m.type()) && !/GPU|GL |AudioContext|Service Worker/.test(m.text()) && err.push(m.text().slice(0, 200)));
  await p.goto('https://kimangel1210.github.io/bspsrc/');
  await p.waitForFunction(() => /\d+개/.test(document.getElementById('hostedLine').textContent), null, { timeout: 30000 });
  await p.click('#hostedItem'); await p.click(`#mapAll [data-map="${map}"]`); await p.locator('#dlGo').click({ timeout: 2000 }).catch(() => {});
  await p.waitForFunction('window.__viewer && __viewer.S.map && __viewer.S.pickDone', null, { timeout: 60000 });
  res.hiddenInPicker = await p.evaluate(() => !__viewer.KNIFE.state);
  await p.evaluate(() => __viewer.S.pickDone());
  await p.waitForFunction('__viewer.KNIFE.state', null, { timeout: 20000 });
  const K = () => p.evaluate(() => { const k = __viewer.KNIFE, a = k.data.model.anim; return { seq: a.seqs[k.state.seq].name, t: +(k.t - k.state.at).toFixed(2), log: k.log.length, light: k.light && k.light.dl.length, cube: k.light && k.light.cube.slice(12, 15).map((x) => +x.toFixed(3)) }; });
  // pose at a chosen moment, drawn by the page's own loop
  const shot = async (name, seq, t) => {
    await p.evaluate(([seq, t]) => { const k = __viewer.KNIFE, s = k.state; k.hold = s.update; s.update = () => { if (seq) { s.seq = k.data.model.anim.seqs.findIndex((x) => x.name === seq); s.at = k.t - t; } }; }, [seq, t]);
    await p.waitForTimeout(350); await p.screenshot({ path: `${out}_${name}.png` });
    await p.evaluate(() => { delete __viewer.KNIFE.state.update; });
  };
  await p.waitForTimeout(400); res.start = await K();
  await shot('draw', 'draw', 0.3); await shot('idle', 'idle', 1); await shot('slash', 'midslash1', 0.1); await shot('slash2', 'midslash2', 0.12); await shot('stab', 'stab_miss', 0.25);
  res.after = await K();
  // rate of held buttons, in game time
  const hold = (btn, sec) => p.evaluate(([btn, sec]) => new Promise((ok) => { const k = __viewer.KNIFE; k.state.next = k.t; k.log.length = 0; const t = k.t; k.btn = btn; const f = () => (k.t - t < sec ? setTimeout(f, 5) : (k.btn = 0, ok(k.log.join(' ')))); f(); }), [btn, sec]);
  await p.evaluate(() => { __viewer.S.pitch = -60; }); res.slashAir = await hold(1, 1.9); res.stabAir = await hold(2, 1.9);
  await p.evaluate(() => { __viewer.S.pitch = 89; }); res.slashFloor = await hold(1, 1.9); // the eye is 64 up, a slash reaches 48 (+16 box)
  await p.evaluate(() => { __viewer.S.pitch = 0; __viewer.S.keys.add('KeyW'); }); await p.waitForTimeout(900); await p.screenshot({ path: `${out}_walk.png` });
  res.walk = await p.evaluate(() => { __viewer.S.keys.clear(); return +__viewer.KNIFE.sway.speed.toFixed(0); });
  if (!dev) { await p.keyboard.press('KeyF'); await p.waitForTimeout(300); res.noclipHides = await p.evaluate(() => !__viewer.KNIFE.state); await p.screenshot({ path: `${out}_fly.png` }); }
  res.errors = err; console.log(map, dev || '', JSON.stringify(res)); await b.close();
})();
