// The sound details window (소리 세부 설정) and ducking. usage: node mixtest.cjs <assets/web> <screenshot folder> [map: hosted, only the ducking on it; WHY=1: where the page is busy]
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), { execFile } = require('child_process');
const [root, out, map] = process.argv.slice(2), R2 = 'https://pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev/', types = { '.js': 'text/javascript', '.html': 'text/html', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; if (u.startsWith('/r2/')) return void execFile('curl', ['-sS', '-w', '%{stderr}%{http_code}', ...(q.headers.range ? ['-r', q.headers.range.slice(6)] : []), R2 + u.slice(4)], { encoding: 'buffer', maxBuffer: 1 << 30 }, (e, o, x) => { r.writeHead(+String(x).slice(-3) || 502); r.end(o); });
  fs.readFile(path.join(root, u), (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(u)] || 'application/octet-stream' }); r.end(d); }); });
srv.listen(0, async () => {
  const at = `http://127.0.0.1:${srv.address().port}/index.html?hosted=http://127.0.0.1:${srv.address().port}/r2/`, b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  if (!process.env.WHY && !map) await Promise.all([['pc', { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 }], ['phone', devices['Pixel 7 landscape']], ['tall', devices['Pixel 7']]].map(async ([n, d]) => {
    const c = await b.newContext({ ...d, locale: n === 'tall' ? 'en-US' : 'ko-KR', serviceWorkers: 'block' }), p = await c.newPage(), bad = []; p.on('pageerror', (e) => bad.push(e.message));
    await p.goto(at); await p.waitForTimeout(1500); await p.evaluate(() => { document.querySelector('#tMenu [data-act="settings"]').click(); document.querySelector('#settings [data-tab="audio"]').click(); });
    await p.waitForTimeout(300); await p.screenshot({ path: `${out}/mix-${n}-1.png` });
    await p.locator('#mixBtn').click(); await p.waitForTimeout(200); await p.screenshot({ path: `${out}/mix-${n}-2.png` });
    const r = await p.evaluate(() => { const S = window.__viewer.SET, $ = (i) => document.getElementById(i), set = (k, v) => { $(`set_${k}N`).value = v; $(`set_${k}N`).onchange(); }, r = [];
      set('mixHit', 0.5); set('mixZone', 5); r.push(S.mixHit, S.mixZone); $('mixReset').click(); r.push(S.mixHit, S.mixZone); set('mixMap', 0.3); $('mixOk').click(); r.push($('mixPop').className === '' && $('settings').style.display); $('setCancel').click(); r.push('after cancel', S.mixMap); return r; });
    console.log(n, JSON.stringify(r), 'errors', JSON.stringify(bad)); await c.close();
  }));
  if (map) {
    const c = await b.newContext({ viewport: { width: 640, height: 360 }, serviceWorkers: 'block', locale: 'ko-KR' }), p = await c.newPage(); await p.addInitScript(() => localStorage.setItem('vmfviewer.settings', JSON.stringify({ quality: 'low', askDl: false, autoFull: false })));
    await p.goto(at); await p.waitForFunction(() => /개/.test(document.getElementById('hostedLine').textContent), null, { timeout: 30000 }); await p.click('#hostedItem'); await p.evaluate((m) => document.querySelector(`#mapAll [data-map="${m}"]`).click(), map);
    await p.waitForFunction('window.__viewer.S.map && window.__viewer.S.ents', null, { timeout: 90000 }); await p.evaluate(() => document.querySelector('#picker [data-cls="soldier"]').click()); p.keyboard.press('KeyX').catch(() => {}); if (process.env.WHY) { // where the page is busy
      const cdp = await c.newCDPSession(p); await cdp.send('Debugger.enable'); const n = {};
      for (let i = 0; i < 12; i++) { await new Promise((r) => setTimeout(r, 1200)); const got = new Promise((r) => cdp.once('Debugger.paused', r)); cdp.send('Debugger.pause').catch(() => {}); const e = await Promise.race([got, new Promise((r) => setTimeout(() => r(null), 1500))]); const k = e ? e.callFrames.slice(0, 6).map((f) => f.functionName + ':' + (f.location.lineNumber + 1)).join(' < ') : 'not in script'; n[k] = (n[k] || 0) + 1; if (e) { const v = await cdp.send('Debugger.evaluateOnCallFrame', { callFrameId: e.callFrames[0].callFrameId, expression: "(() => { const { AMB, S, SET, actx } = window.__viewer; return JSON.stringify({ t: Math.round(performance.now()), gameTime: +S.ents.time.toFixed(2), ctx: actx && actx.state, at: actx && +actx.currentTime.toFixed(1), picking: S.picking, map: AMB.map === S.map, data: !!AMB.data, mixer: !!AMB.mixer, voices: AMB.mixer && AMB.mixer.voices.size }); })()", returnByValue: true }); console.log(v.result.value); await cdp.send('Debugger.resume'); } }
      console.log(JSON.stringify(n, null, 1)); await b.close(); process.exit(0); }
    await p.setViewportSize({ width: 240, height: 136 });
    await p.waitForFunction('!!window.__viewer.AMB.mixer && window.__viewer.AMB.mixer.voices.size > 0', null, { timeout: 15000 }); await p.waitForTimeout(4500);
    console.log('ducking', JSON.stringify(await p.evaluate(async () => { const { AMB, SET, ARMS } = window.__viewer, M = AMB.mixer, w = (t) => new Promise((r) => setTimeout(r, t)), show = () => [...M.voices.values()].filter((v) => v.node).map((v) => v.wave.split('/').pop() + ' ' + v.g.toFixed(2)).join(', '); const r = [show()]; M.duck(50, 1); await w(900); r.push(show()); await w(3500); r.push(show()); SET.mixZone = 0; await w(500); r.push('zone 0: ' + show()); SET.mixZone = 1; return r; }), null, 1));
  }
  await b.close(); srv.close();
});
