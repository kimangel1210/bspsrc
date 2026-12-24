// TF2's weapons in hand on an official map: every weapon of the given classes, drawn, switched and swung.
// usage: [WEAPONS=<folder with weapons/>] node weapontest.cjs <map> <out prefix> <class,class...> [red|blu] [phone]   (LIVE=1: the live site)
const { chromium, devices } = require('playwright'), fs = require('fs'), path = require('path');
const [map, out, classes, team = 'red', dev] = process.argv.slice(2), ROOT = path.resolve(__dirname, '../../assets/web') + '/';
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined });
  const c = await b.newContext({ serviceWorkers: 'block', locale: 'ko-KR', ...(dev ? { ...devices['Pixel 7 landscape'], deviceScaleFactor: 1 } : { viewport: { width: 800, height: 450 } }) });
  if (!process.env.LIVE) await c.route('https://kimangel1210.github.io/bspsrc/**', (r) => {
    const f = ROOT + (decodeURIComponent(new URL(r.request().url()).pathname.replace('/bspsrc/', '')) || 'index.html');
    return fs.existsSync(f) ? r.fulfill({ path: f, contentType: /js$/.test(f) ? 'text/javascript' : /html$/.test(f) ? 'text/html' : 'application/octet-stream' }) : r.fulfill({ status: 404 });
  });
  if (process.env.WEAPONS) await c.route('**/weapons/*.bin.gz', (r) => r.fulfill({ path: process.env.WEAPONS + '/weapons/' + r.request().url().split('/').pop(), headers: { 'access-control-allow-origin': '*' } }));
  const p = await c.newPage(), err = [];
  p.on('pageerror', (e) => err.push(e.message)); p.on('console', (m) => /error|warning/.test(m.type()) && !/GPU|GL Driver|AudioContext|Service Worker/.test(m.text()) && err.push(m.text().slice(0, 400)));
  await p.goto('https://kimangel1210.github.io/bspsrc/');
  await p.waitForFunction(() => /\d+개/.test(document.getElementById('hostedLine').textContent), null, { timeout: 30000 });
  await p.click('#hostedItem'); await p.click(`#mapAll [data-map="${map}"]`); await p.locator('#dlGo').click({ timeout: 2000 }).catch(() => {});
  await p.waitForFunction(() => window.__viewer && __viewer.S.map && document.querySelector('#picker [data-cls]'), null, { timeout: 60000 });
  for (const cls of classes.split(',')) {
    if (!await p.evaluate(() => __viewer.S.picking)) { await p.keyboard.press('Comma'); await p.waitForTimeout(100); }
    await p.evaluate(([t, c]) => { const q = (x) => document.querySelector('#picker ' + x); (q(`[data-team="${t}"]`) || { click() {} }).click(); q(`[data-cls="${c}"]`).click(); }, [team === 'blu' ? 3 : 2, cls]);
    await p.waitForFunction((cls) => __viewer.ARMS.state && __viewer.ARMS.set.cls === cls, cls, { timeout: 20000 });
    const start = await p.evaluate(() => __viewer.ARMS.state.key), keys = await p.evaluate(() => __viewer.ARMS.set.slots.map((x) => x.key)), seen = [];
    // the state stands still at a chosen moment while the page draws it
    const shot = async (name, seq, t) => {
      await p.evaluate(([seq, t]) => { const h = __viewer.ARMS.state; h.update = () => { h.fades = []; h.seq = h.find(seq.map((n) => h.weapon.pre + n)); h.rate = 1; h.at = h.t - t; }; }, [seq, t]);
      await p.waitForTimeout(450); await p.screenshot({ path: `${out}_${cls}_${name}.png` });
      await p.evaluate(() => { delete __viewer.ARMS.state.update; });
    };
    for (const k of dev ? [start] : keys) {
      if (!dev) await p.keyboard.press('Digit' + k); await p.waitForTimeout(150);
      seen.push(await p.evaluate(() => __viewer.ARMS.state.key)); await shot(k, ['idle', 'idle_tap'], 0.5);
    }
    let swings = '', none = '';
    if (!dev) {
      await p.keyboard.press('Digit3'); await p.evaluate(() => { __viewer.S.pitch = 89; });
      const hold = (btn, sec) => p.evaluate(([btn, sec]) => new Promise((ok) => { const k = __viewer.ARMS; k.state.next = k.t; k.log.length = 0; const t = k.t; __viewer.KNIFE.btn = btn; const f = () => (k.t - t < sec ? setTimeout(f, 5) : (__viewer.KNIFE.btn = 0, ok(k.log.filter((x) => /miss|hitworld/.test(x)).join(' ')))); f(); }), [btn, sec]);
      await p.waitForTimeout(300); swings = await hold(1, 1.75); none = await hold(2, 0.5); await p.evaluate(() => { __viewer.S.pitch = 0; });
      await shot('swing', ['swing_a', 'stab_a', 'swing_left'], 0.17);
      if (cls === classes.split(',')[0]) { await p.keyboard.press('KeyF'); await p.waitForTimeout(200); const hid = await p.evaluate(() => !__viewer.ARMS.state); await p.keyboard.press('KeyF'); await p.waitForTimeout(300); console.log('noclip hides', hid, 'and gives back', await p.evaluate(() => __viewer.ARMS.state && __viewer.ARMS.state.key)); }
    }
    console.log(cls, team, 'starts with', start, 'keys', seen.join(''), '| hold left:', swings, '| right:', none || '-');
  }
  console.log('errors', JSON.stringify(err)); await b.close();
})();
