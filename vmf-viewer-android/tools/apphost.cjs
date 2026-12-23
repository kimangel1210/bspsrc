// the APK's WebView origin (https://appassets.androidplatform.net), official maps from the real R2 bucket
const { chromium, devices } = require('playwright'); const https = require('https'), fs = require('fs'), path = require('path');
const root = process.env.ROOT || '/home/user/bspsrc/vmf-viewer-android/assets/web', T = process.env.TLS || 'tls';
const BASE = 'https://pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev/';
const map = process.argv[2] || 'pl_badwater';
const types = { '.js': 'text/javascript', '.html': 'text/html', '.webp': 'image/webp', '.woff2': 'font/woff2', '.m4a': 'audio/mp4' };
const srv = https.createServer({ key: fs.readFileSync(T + '/key.pem'), cert: fs.readFileSync(T + '/cert.pem') }, (q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); } });
}).listen(443, async () => {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const b = await chromium.launch({ args: ['--host-resolver-rules=MAP appassets.androidplatform.net 127.0.0.1:443', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], proxy: { server: proxy, bypass: 'appassets.androidplatform.net' } });
  const ctx = await b.newContext({ ...devices['Pixel 7 landscape'], ignoreHTTPSErrors: true, serviceWorkers: 'block', locale: 'ko-KR' });
  const pg = await ctx.newPage(); const errors = []; let r2 = 0, steam = 0;
  pg.on('pageerror', (e) => errors.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  pg.on('request', (rq) => { if (rq.url().startsWith(BASE)) r2++; if (/steam/.test(rq.url())) { steam++; console.log('STEAM', rq.url()); } });
  await pg.goto('https://appassets.androidplatform.net/index.html');
  await pg.waitForFunction(() => /개|못/.test(document.getElementById('hostedLine').textContent), null, { timeout: 60000 });
  await pg.waitForTimeout(1000);
  const res = await pg.evaluate(() => ({ app: location.host, line: document.getElementById('hostedLine').textContent, menu: [...document.querySelectorAll('#tMenu .ti')].filter((e) => e.offsetParent).map((e) => e.querySelector('.k').textContent) }));
  await pg.click('#hostedItem');
  const t0 = Date.now();
  await pg.click(`#mapAll [data-map="${map}"]`); await pg.locator('#dlGo').click({ timeout: 2000 }).catch(() => {});
  await pg.waitForFunction('window.__viewer && window.__viewer.S.map', null, { timeout: 600000 });
  res.seconds = ((Date.now() - t0) / 1000).toFixed(1);
  await pg.waitForTimeout(500);
  await pg.evaluate(() => { const c = document.querySelector('#picker [data-cls="soldier"]'); if (c && window.__viewer.S.picking) c.click(); });
  await pg.waitForTimeout(2500);
  res.stats = await pg.evaluate(() => { const st = window.__viewer.S.map.stats, mi = window.__viewer.S.map.missing; return { textures: st.textures, missingMaterials: mi.materials.length, missingTextures: mi.textures.length, missingModels: mi.models.length }; });
  res.r2requests = r2; res.steamRequests = steam;
  await pg.screenshot({ path: `./app_${map}.png` });
  // an old Steam-era recent card must now open through R2
  await pg.evaluate(() => { const l = JSON.parse(localStorage.getItem('spawnpoint.recent') || '[]'); l.push({ key: 'ctf_2fort.bsp', label: 'ctf_2fort', src: 'official' }); localStorage.setItem('spawnpoint.recent', JSON.stringify(l)); });
  await pg.reload(); await pg.waitForFunction(() => /개|못/.test(document.getElementById('hostedLine').textContent), null, { timeout: 60000 });
  await pg.waitForTimeout(500);
  res.recent = await pg.evaluate(() => [...document.querySelectorAll('#tRecent .rc')].map((e) => e.dataset.key + (e.classList.contains('off') ? ':off' : '')));
  const r0 = r2;
  await pg.click('#tRecent .rc[data-key="ctf_2fort.bsp"]');
  await pg.waitForFunction('window.__viewer && window.__viewer.S.map', null, { timeout: 600000 });
  await pg.waitForTimeout(1000);
  res.recentOpen = await pg.evaluate(() => { const mi = window.__viewer.S.map.missing; return { textures: window.__viewer.S.map.stats.textures, missingTextures: mi.textures.length, missingMaterials: mi.materials.length }; });
  res.recentR2 = r2 - r0;
  res.errors = errors;
  console.log(JSON.stringify(res));
  await b.close(); srv.close();
});
