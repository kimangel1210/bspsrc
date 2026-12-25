// A whole visit on a phone: settings, a map, every touch control, the menu, the title, a second map. Reports page errors, console errors
// (shaders too) and anything that did not do what it should. usage: node mobiletest.cjs <site folder> <screenshot folder> <pixel|iphone|app> [map,map]
// app: the site folder needs app/index.txt (appsite.mjs). R2 through curl, kept in CACHE (default: the screenshot folder) for the next run.
const { chromium, devices } = require('playwright'), fs = require('fs'), path = require('path'), { execFile } = require('child_process');
const [root, out, kind, maps = 'koth_sawmill,cp_badlands'] = process.argv.slice(2), R2 = 'https://pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev/', CACHE = process.env.CACHE || out;
const base = kind === 'app' ? 'https://appassets.androidplatform.net/' : 'https://kimangel1210.github.io/bspsrc/', TYPE = { '.html': 'text/html', '.txt': 'text/html', '.js': 'text/javascript', '.webp': 'image/webp', '.woff2': 'font/woff2', '.m4a': 'audio/mp4' };
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), { defaultBrowserType, ...d } = devices[kind === 'iphone' ? 'iPhone 13 landscape' : 'Pixel 7 landscape'];
  const c = await b.newContext({ ...d, deviceScaleFactor: 0.5, locale: 'ko-KR', serviceWorkers: 'block' }), p = await c.newPage(), errors = [], notes = [], ok = (n, x) => { if (!x) notes.push(n); };
  p.on('pageerror', (e) => errors.push('page: ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' || /THREE|WebGL|shader|ambient|map sound/i.test(m.text()) && !/GPU stall/.test(m.text())) errors.push(m.type() + ': ' + m.text().slice(0, 300)); });
  await c.route('**/*', async (r) => {
    const u = new URL(r.request().url()), h = { 'access-control-allow-origin': '*' };
    if (u.href.startsWith(R2)) {
      const range = r.request().headers().range, f = path.join(CACHE, ('/r2/' + u.pathname.slice(1) + '_' + (range || 'all')).replace(/[^\w.-]/g, '_'));
      if (!fs.existsSync(f)) await new Promise((done) => execFile('curl', ['-sSf', '--retry', '2', ...(range ? ['-r', range.slice(6)] : []), u.href], { encoding: 'buffer', maxBuffer: 1 << 30 }, (e, o) => { if (!e) { fs.writeFileSync(f + '.' + process.pid, o); fs.renameSync(f + '.' + process.pid, f); } done(); }));
      return fs.existsSync(f) ? r.fulfill({ status: range ? 206 : 200, body: fs.readFileSync(f), headers: h }) : r.fulfill({ status: 404, headers: h });
    }
    if (!u.href.startsWith(base)) return r.abort();
    let n = u.pathname.replace('/bspsrc', '').replace(/\/$/, '/index.html'); if (kind === 'app' && n === '/index.html') n = '/app/index.txt';
    const f = path.join(root, n); return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: TYPE[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 200, body: '' });
  });
  await p.addInitScript(() => { if (!localStorage.getItem('vmfviewer.settings')) localStorage.setItem('vmfviewer.settings', JSON.stringify({ quality: 'low', autoFull: false })); });
  const V = (f, a) => p.evaluate(f, a), wait = (t) => p.waitForTimeout(t), pos = () => V(() => { const { S } = window.__viewer; return [S.pos.x, S.pos.y, S.pos.z, S.yaw]; }), cdp = await c.newCDPSession(p);
  const drag = async (x, y, dx, dy, ms) => { const t = (type, X, Y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: X, y: Y }] }); await t('touchStart', x, y); for (let i = 1; i <= 5; i++) await t('touchMove', x + dx * i / 5, y + dy * i / 5); await wait(ms); await t('touchEnd'); };
  const hold = async (id, ms) => { const r = await p.locator(id).boundingBox().catch(() => null); if (!r) { notes.push(id + ' is not there'); return; } await drag(r.x + r.width / 2, r.y + r.height / 2, 0, 0, ms); };
  await p.goto(base); await p.waitForFunction(() => /개/.test(document.getElementById('hostedLine').textContent), null, { timeout: 30000 });
  await V(() => document.querySelector('#tMenu [data-act="settings"]').click()); await p.tap('#settings [data-tab="audio"]'); await p.tap('#mixBtn'); await p.tap('#mixTipBtn'); ok('info box', await p.isVisible('#mixTip')); await p.tap('#mixTipBtn'); await p.tap('#mixOk'); await p.tap('#setOk'); ok('settings shut', !(await p.isVisible('#settings .vg')));
  let k = 0;
  for (const map of maps.split(',')) {
    const t0 = Date.now(); await p.tap('#hostedItem'); await V((m) => document.querySelector(`#mapAll [data-map="${m}"]`).click(), map); await p.locator('#dlGo').tap({ timeout: 1500 }).catch(() => {});
    await p.waitForFunction((m) => window.__viewer.S.map && window.__viewer.S.ents && window.__viewer.S.mapName.startsWith(m) && document.getElementById('hud').style.display !== 'none', map, { timeout: 100000 }); const loaded = Date.now() - t0;
    await wait(500); await V(() => (document.querySelector('#picker [data-cls="soldier"]') || document.querySelector('#picker [data-cls]')).click()); await p.touchscreen.tap(500, 40); await wait(1500);
    let a = await pos(); await drag(150, 250, 0, -60, 1500); let z = await pos(); ok(map + ': joystick', Math.hypot(z[0] - a[0], z[1] - a[1]) > 20);
    a = await pos(); await drag(550, 180, 120, 0, 200); z = await pos(); ok(map + ': look', Math.abs(z[3] - a[3]) > 1);
    const seen = await V(() => [...document.querySelectorAll('#hud button')].filter((x) => x.offsetParent).map((x) => x.id || x.textContent.trim().slice(0, 8)));
    { const r = await p.locator('#upBtn').boundingBox(); let top = 0; const z0 = (await pos())[2]; drag(r.x + r.width / 2, r.y + r.height / 2, 0, 0, 250); for (let i = 0; i < 10; i++) { await wait(60); top = Math.max(top, (await pos())[2] - z0); } ok(map + ': jump', top > 5); }
    for (const id of ['upBtn', 'downBtn', 'useBtn', 'hitBtn'].filter((x) => seen.includes(x))) await hold('#' + id, 400);
    await wait(4000); const snd = await V(() => { const { AMB, S, ARMS, actx } = window.__viewer; return { ctx: actx && actx.state, zone: AMB.scapes && AMB.scapes.playing, playing: AMB.mixer ? [...AMB.mixer.voices.values()].filter((v) => v.node).length : 0, steps: (S.stepLog || []).length, weapon: ARMS.log.slice(-4) }; });
    ok(map + ': ambient sound', snd.playing > 0 || await V(() => (window.__viewer.S.map.game === 'css')));
    await p.screenshot({ path: `${out}/mobile-${kind}-${++k}.png` }); // CS:S maps have no ambient sounds yet
    const menu = 'pauseBtn'; await p.tap('#' + menu); await wait(300); ok(map + ': menu', await V(() => window.__viewer.S.paused));
    await V(() => document.querySelector('#pMenu [data-p="mode"]').click()); ok(map + ': noclip', await V(() => window.__viewer.S.mode === 'fly')); await V(() => document.querySelector('#pMenu [data-p="mode"]').click());
    await V(() => document.querySelector('#pMenu [data-p="spawn"]').click()); ok(map + ': spawn list', await p.isVisible('#spawnPop .vg')); await V(() => document.querySelector('#spawnPop [data-close]').click());
    await V(() => document.querySelector('#pMenu [data-p="settings"]').click()); await p.tap('#settings [data-tab="audio"]'); await V(() => { const n = document.getElementById('set_ambientN'); n.value = 0.3; n.onchange(); }); await p.tap('#setOk'); ok(map + ': volume kept', await V(() => { const v = window.__viewer, g = v.S.map.game; return v.SET[g && g !== 'tf' ? g + '.ambient' : 'ambient'] === 0.3; }));
    if (kind === 'app') ok('app back button', await V(() => window.__appBack() === 1 && !window.__viewer.S.paused)); if (await V(() => !window.__viewer.S.paused)) await p.tap('#' + menu);
    console.log(kind, map, `open ${(loaded / 1000).toFixed(0)}s`, JSON.stringify(snd), 'buttons', seen.join(' ')); await V(() => document.querySelector('#pMenu [data-p="title"]').click()); await wait(500); ok(map + ': title', await V(() => document.getElementById('start').style.display !== 'none'));
    ok(map + ': quiet at the title', await V(() => { const m = window.__viewer.AMB.mixer; return !m || ![...m.voices.values()].some((v) => v.node); }));
  }
  console.log(kind, 'errors', JSON.stringify([...new Set(errors)], null, 1), 'did not work', JSON.stringify(notes)); await b.close();
})();
