// settings window (Esc), sensitivity math, FOV slider and speedometer, on the bundled sample map
// usage: node settingstest.js <assets/web> <screenshot dir>
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3] || '.');
const srv = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(f)] || 'application/octet-stream');
  fs.createReadStream(f).pipe(r);
}).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  pg.on('pageerror', (e) => errors.push(e.message));
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
  await pg.setInputFiles('#file', path.join(__dirname, 'sample.vmfz'));
  await pg.waitForFunction('window.__viewer && window.__viewer.S.map && window.__viewer.S.ents', null, { timeout: 300000 });
  await pg.waitForTimeout(500);
  if (await pg.evaluate(() => window.__viewer.S.picking)) await pg.click('#picker [data-cls="soldier"]');
  await pg.waitForTimeout(500);
  const res = {};
  // Esc opens the settings window, Esc closes it
  await pg.keyboard.press('Escape');
  res.escOpens = await pg.evaluate(() => getComputedStyle(document.getElementById('settings')).display === 'flex');
  await pg.screenshot({ path: path.join(OUT, 'settings.png') });
  // FOV on the 화면 tab: 75 -> camera vertical fov matches 2*atan(tan(75/2)*3/4)
  await pg.click('#settings [data-tab="video"]');
  await pg.fill('#set_fovN', '75'); await pg.dispatchEvent('#set_fovN', 'change');
  res.fov75 = await pg.evaluate(() => +window.__viewer.camera.fov.toFixed(2));
  res.fov75expected = +(2 * Math.atan(Math.tan(37.5 * Math.PI / 180) * 0.75) * 180 / Math.PI).toFixed(2);
  await pg.screenshot({ path: path.join(OUT, 'settings_video.png') });
  await pg.click('#settings [data-tab="mouse"]');
  await pg.fill('#set_sensN', '3'); await pg.dispatchEvent('#set_sensN', 'change');
  await pg.click('#setApply');                     // 적용: saved, window stays
  res.applyKeepsOpen = await pg.evaluate(() => getComputedStyle(document.getElementById('settings')).display === 'flex');
  // unsaved change then Esc (= 취소): put back
  await pg.click('#settings [data-tab="video"]');
  await pg.fill('#set_fovN', '60'); await pg.dispatchEvent('#set_fovN', 'change');
  await pg.keyboard.press('Escape');
  res.escCloses = await pg.evaluate(() => getComputedStyle(document.getElementById('settings')).display === 'none');
  res.cancelRestoresFov = await pg.evaluate(() => +window.__viewer.camera.fov.toFixed(2)) === res.fov75;
  // the top bar stays clickable above the settings window, and a button there closes it
  await pg.keyboard.press('Escape');
  await pg.click('#collBtn');
  res.topButtonCloses = await pg.evaluate(() => getComputedStyle(document.getElementById('settings')).display === 'none');
  await pg.click('#collBtn');
  // reload: settings persist
  res.saved = await pg.evaluate(() => JSON.parse(localStorage.getItem('vmfviewer.settings')));
  // speedometer: P toggles, shows horizontal speed while walking
  await pg.keyboard.press('KeyP');
  await pg.evaluate(() => { const S = window.__viewer.S; S.mode = 'walk'; S.vel.set(180, 240, 50); S.picking = true; });
  await pg.waitForTimeout(200);
  res.speedo = await pg.evaluate(() => document.getElementById('speedo').textContent);
  res.speedoVisible = await pg.evaluate(() => getComputedStyle(document.getElementById('speedo')).display !== 'none');
  // cl_showpos style readout: pos is the eye, 68 above the feet for the soldier
  res.showpos = await pg.evaluate(() => document.getElementById('info').textContent);
  res.eyeMinusFeet = await pg.evaluate(() => +(window.__viewer.camera.position.z - window.__viewer.S.pos.z).toFixed(2));
  await pg.evaluate(() => { window.__viewer.S.picking = false; });
  await pg.screenshot({ path: path.join(OUT, 'speedo.png') });
  await pg.keyboard.press('KeyP');
  res.speedoOff = await pg.evaluate(() => getComputedStyle(document.getElementById('speedo')).display === 'none');
  res.errors = errors;
  console.log(JSON.stringify(res, null, 1));
  await b.close(); srv.close();
});
