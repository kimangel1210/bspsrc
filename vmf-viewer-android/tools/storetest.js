// "기억하기" v1.6.6: only what opened maps read is kept (maps-cache/ + content/), the old whole-VPK copy goes away
// usage: node storetest.js <assets/web> <fake "Team Fortress 2" folder: tf/maps/*.bsp, tf/tf2_misc_dir.vpk with the
//        map's materials, tf/tf2_sound_misc_dir.vpk with sound/player/footsteps/dirt1-4.wav>
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2]), tf2 = path.resolve(process.argv[3]);
const srv = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(f)] || 'application/octet-stream');
  fs.createReadStream(f).pipe(r);
}).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const pg = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errors = [];
  pg.on('pageerror', (e) => errors.push(e.message));
  const url = `http://127.0.0.1:${srv.address().port}/index.html`;
  const opfs = () => pg.evaluate(async () => {
    const root = await navigator.storage.getDirectory(), out = {};
    for await (const [n, h] of root.entries()) {
      if (h.kind !== 'directory') continue;
      let c = 0, s = 0;
      for await (const [, f] of h.entries()) if (f.kind === 'file') { c++; s += (await f.getFile()).size; }
      out[n] = { files: c, bytes: s };
    }
    return out;
  });
  const openMap = async (sel) => {
    await pg.evaluate(() => { window.__viewer.S.map = null; });
    await pg.click(sel);
    await pg.waitForFunction('window.__viewer && window.__viewer.S.map', null, { timeout: 300000 });
    await pg.waitForTimeout(300); await pg.keyboard.press('Enter'); // class picker: start with the default
    return pg.evaluate(() => window.__viewer.S.map.stats.textures);
  };
  const res = {};
  await pg.goto(url);
  // a v1.6.5 copy cut off halfway: files, no manifest
  await pg.evaluate(async () => {
    const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('tf2-content', { create: true });
    const w = await (await d.getFileHandle('tf2_textures_000.vpk', { create: true })).createWritable(); await w.write(new Uint8Array(1 << 20)); await w.close();
  });
  await pg.reload(); await pg.waitForTimeout(800);
  res.oldCopyGone = !(await opfs())['tf2-content'];
  res.oldCopyNote = await pg.textContent('#gameStatus');

  await pg.setInputFiles('#vpkDir', tf2); await pg.waitForTimeout(300);
  res.asks = await pg.evaluate(() => getComputedStyle(document.getElementById('rememberAsk')).display !== 'none');
  // 이번만: nothing kept, asked again on the next link
  await pg.click('#rememberNo');
  res.texturesFolder = await openMap('#mapAll [data-map="gamma.bsp"]');
  await pg.waitForTimeout(800);
  res.afterOnce = await opfs();
  await pg.goto(url); await pg.waitForTimeout(500);
  await pg.setInputFiles('#vpkDir', tf2); await pg.waitForTimeout(300);
  res.asksAgain = await pg.evaluate(() => getComputedStyle(document.getElementById('rememberAsk')).display !== 'none');
  await pg.click('#rememberYes');
  res.pref = await pg.evaluate(() => localStorage.getItem('vmfviewer.store'));
  await openMap('#mapAll [data-map="alpha.bsp"]');
  await pg.waitForTimeout(2000);
  res.kept = await opfs();

  // next visit, no folder: alpha opens with its textures, gamma (never kept) does not
  await pg.goto(url); await pg.waitForTimeout(1000);
  res.noAsk = await pg.evaluate(() => getComputedStyle(document.getElementById('rememberAsk')).display === 'none');
  res.storedStatus = await pg.textContent('#gameStatus');
  res.texturesStored = await openMap('#mapAll [data-map="alpha.bsp"]');
  await pg.screenshot({ path: path.join(process.env.OUT || '.', 'store_reload.png') });

  // settings → 저장 tab: usage, then clear
  await pg.evaluate(() => document.getElementById('settingsBtn').click());
  await pg.evaluate(() => document.querySelector('#settings [data-tab="store"]').click());
  res.usageBefore = await pg.textContent('#storeUse');
  res.checked = await pg.isChecked('#storeOn');
  await pg.screenshot({ path: path.join(process.env.OUT || '.', 'store_settings.png') });
  await pg.evaluate(() => document.getElementById('storeClear').click());
  await pg.waitForFunction(() => /지웠습니다/.test(document.getElementById('storeUse').textContent), null, { timeout: 10000 }).catch(() => {});
  res.usageAfter = await pg.textContent('#storeUse');
  res.afterClear = await opfs();
  res.errors = errors;
  console.log(JSON.stringify(res, null, 1));
  await b.close(); srv.close();
});
