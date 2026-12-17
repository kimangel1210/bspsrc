// footsteps: link sound VPKs, walk on the sample map and count the step sounds started
// usage: node footsteptest.js <assets/web> <sound vpk files...>
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2]), vpks = process.argv.slice(3).map((f) => path.resolve(f));
const srv = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(f)] || 'application/octet-stream');
  fs.createReadStream(f).pipe(r);
}).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') errors.push(m.text()); });
  await pg.addInitScript(() => {
    window.__steps = [];
    const orig = AudioContext.prototype.createBufferSource;
    AudioContext.prototype.createBufferSource = function () {
      const src = orig.call(this);
      const start = src.start.bind(src);
      src.start = (...a) => { window.__steps.push({ t: performance.now(), dur: src.buffer && +src.buffer.duration.toFixed(3) }); return start(...a); };
      return src;
    };
  });
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
  await pg.setInputFiles('#vpkFiles', vpks);
  const status = await pg.textContent('#gameStatus');
  await pg.setInputFiles('#file', path.join(__dirname, 'sample.vmfz'));
  await pg.waitForFunction('window.__viewer && window.__viewer.S.map && window.__viewer.S.ents', null, { timeout: 300000 });
  await pg.waitForTimeout(500);
  if (await pg.evaluate(() => window.__viewer.S.picking)) await pg.click('#picker [data-cls="soldier"]');
  await pg.keyboard.press('KeyX'); // a key press unlocks audio and starts loading the sounds
  await pg.waitForTimeout(1500);
  const before = await pg.evaluate(() => window.__steps.length);
  await pg.keyboard.down('KeyW'); await pg.waitForTimeout(4000); await pg.keyboard.up('KeyW');
  const res = await pg.evaluate(() => ({ steps: window.__steps.length, durs: [...new Set(window.__steps.map((s) => s.dur))],
    gaps: window.__steps.slice(1).map((s, i) => Math.round(s.t - window.__steps[i].t)) }));
  res.before = before; res.gameStatus = status; res.errors = errors;
  console.log(JSON.stringify(res, null, 1));
  await b.close(); srv.close();
});
