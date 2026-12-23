// Settings on phones (browser and app): opens from the title and in a map, every tab, OK, Cancel, no page errors.
// usage: node phonesettings.cjs <assets/web> [screenshot folder]   (reaches the real map list; no map is downloaded)
const { chromium, devices } = require('playwright'), fs = require('fs'), path = require('path'), root = path.resolve(process.argv[2]), out = process.argv[3];
const TYPE = { '.html': 'text/html', '.js': 'text/javascript' };
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}) });
  let bad = 0;
  await Promise.all([['Pixel 7 landscape', 0], ['Pixel 7', 0], ['iPhone 13 landscape', 0], ['Pixel 7 landscape', 1]].map(async ([name, app]) => {
    const d = { ...devices[name] }, tag = name + (app ? ' (app)' : ''), base = app ? 'https://appassets.androidplatform.net/' : 'https://kimangel1210.github.io/bspsrc/'; delete d.defaultBrowserType;
    const c = await b.newContext({ ...d, locale: 'ko-KR', serviceWorkers: 'block' }), p = await c.newPage(), errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await c.route(base + '**', (r) => { const f = path.join(root, new URL(r.request().url()).pathname.replace('/bspsrc', '').replace(/\/$/, '/index.html')); fs.existsSync(f) ? r.fulfill({ path: f, contentType: TYPE[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
    await p.goto(base); await p.waitForTimeout(3500);
    const shown = () => p.isVisible('#settings .vg'), tabs = [];
    await p.tap('#tMenu [data-act="settings"]'); const opened = await shown();
    if (opened) {
      for (const t of await p.$$eval('.vg-tabs button', (l) => l.filter((x) => x.offsetParent).map((x) => x.dataset.tab))) { await p.tap(`.vg-tabs [data-tab="${t}"]`); if (await p.isVisible(`.vg-page[data-page="${t}"]`)) tabs.push(t); }
      if (out) await p.screenshot({ path: path.join(out, `settings-${tag}.png`) });
      await p.tap('#setOk');
    }
    const closed = !(await shown()); await p.tap('#tMenu [data-act="settings"]').catch(() => {}); const again = await shown(); await p.tap('#setCancel').catch(() => {});
    if (!opened || !closed || !again || errors.length) bad++;
    console.log(tag, JSON.stringify({ opened, tabs, closed, again, errors }));
    await c.close();
  }));
  await b.close(); console.log(bad ? 'FAIL' : 'ok'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.message.slice(0, 400)); process.exit(1); });
