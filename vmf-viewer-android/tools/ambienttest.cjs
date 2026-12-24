// Ambient sounds in the real page on hosted maps: the site from a folder, the bucket through this server (ambient/ from a local folder
// when given, so a new pack can be tried before it is uploaded). Prints what sounds at a few spots, how loud the mix is, and errors.
// usage: node ambienttest.cjs <assets/web> <local bucket folder or -> <map,map> [phone]
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const [root, local, maps, phone] = process.argv.slice(2), R2 = 'https://pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev/';
const { execFile } = require('child_process');
const types = { '.js': 'text/javascript', '.html': 'text/html', '.webp': 'image/webp', '.woff2': 'font/woff2', '.m4a': 'audio/mp4' };
let ambientBytes = 0;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]), m = /^bytes=(\d+)-(\d+)$/.exec(q.headers.range || '');
  if (u.startsWith('/r2/')) {
    const k = u.slice(4), f = local !== '-' && path.join(local, k);
    if (k.startsWith('ambient/') && m) ambientBytes += m[2] - m[1] + 1;
    if (f && fs.existsSync(f)) {
      const size = fs.statSync(f).size; if (!m) { r.writeHead(200); return fs.createReadStream(f).pipe(r); }
      r.writeHead(206, { 'content-range': `bytes ${m[1]}-${m[2]}/${size}` }); return fs.createReadStream(f, { start: +m[1], end: Math.min(+m[2], size - 1) }).pipe(r);
    }
    return void execFile('curl', ['-sS', '-w', '%{stderr}%{http_code}', ...(m ? ['-r', `${m[1]}-${m[2]}`] : []), R2 + k], { encoding: 'buffer', maxBuffer: 1 << 30 }, (e, out, err) => { r.writeHead(+String(err).slice(-3) || 502); r.end(out); });
  }
  fs.readFile(path.join(root, u), (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(u)] || 'application/octet-stream' }); r.end(d); });
});
srv.listen(0, async () => {
  const at = `http://127.0.0.1:${srv.address().port}`, b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  for (const map of maps.split(',')) {
    const ctx = await b.newContext({ ...(phone ? { ...devices['Pixel 7 landscape'], deviceScaleFactor: 0.4 } : { viewport: { width: 640, height: 360 } }), locale: 'ko-KR', serviceWorkers: 'block' }), pg = await ctx.newPage(), bad = [];
    pg.on('pageerror', (e) => bad.push(e.message)); pg.on('console', (m) => { if (/ambient|map sound/.test(m.text()) || m.type() === 'error') bad.push(m.text().slice(0, 200)); });
    await pg.addInitScript(() => localStorage.setItem('vmfviewer.settings', JSON.stringify({ quality: 'low', askDl: false, autoFull: false, ambient: 0.5 })));
    await pg.goto(`${at}/index.html?hosted=${at}/r2/`); await pg.waitForFunction(() => /개/.test(document.getElementById('hostedLine').textContent), null, { timeout: 60000 });
    ambientBytes = 0; await pg.click(map.includes(':') ? '#communityItem' : '#hostedItem'); await pg.evaluate((m) => { const [n, g] = m.split(':'); document.querySelector(`#mapAll [data-map="${n}"]${g ? `[data-game="${g}"]` : ''}`).click(); }, map); // name:tf, a community map await pg.locator('#dlGo').click({ timeout: 1000 }).catch(() => {});
    await pg.waitForFunction('window.__viewer && window.__viewer.S.map && window.__viewer.S.ents', null, { timeout: 300000 });
    if (await pg.evaluate(() => window.__viewer.S.picking)) await pg.evaluate(() => document.querySelector('#picker [data-cls="soldier"]').click());
    if (phone) await pg.touchscreen.tap(500, 60); else await pg.keyboard.press('KeyX');
    if (!phone) await pg.setViewportSize({ width: 240, height: 136 }); // drawn in software: small is quick
    await pg.waitForFunction('!!window.__viewer.AMB.mixer', null, { timeout: 40000 }).catch(async () => { console.log(map, 'no sound:', await pg.evaluate(() => { const { AMB, S, SET, actx } = window.__viewer; return JSON.stringify({ map: AMB.map === S.map, data: !!AMB.data, vol: SET.ambient, ctx: actx && actx.state, hud: document.getElementById('hud').style.display, picking: S.picking }); }), bad.join(' | ')); process.exit(1); });
    const look = () => pg.evaluate(async () => {
      const { AMB, S } = window.__viewer, M = AMB.mixer, an = M.ctx.createAnalyser(); an.fftSize = 32768; M.after.connect(an); await new Promise((r) => setTimeout(r, 900)); const d = new Float32Array(32768); an.getFloatTimeDomainData(d); M.after.disconnect(an);
      let p = 0, q = 0; for (const x of d) { p = Math.max(p, Math.abs(x)); q += x * x; }
      return { zone: AMB.scapes.playing, on: [...M.voices.values()].filter((v) => v.node).map((v) => `${v.wave.slice(6)} ${v.g.toFixed(2)}`), waiting: [...M.bufs.values()].filter((x) => x.buf === undefined).length, peak: +p.toFixed(3), rms: +Math.sqrt(q / d.length).toFixed(4), decodedMB: +(M.size / 1e6).toFixed(0) };
    });
    await pg.waitForTimeout(6000); console.log(map, 'spawn', JSON.stringify(await look()));
    if (process.env.AT) { const p = process.env.AT.split(',').map(Number); await pg.evaluate((p) => { const { S } = window.__viewer; S.mode = 'fly'; S.pos.set(...p); }, p); await pg.waitForTimeout(4500); console.log(map, 'at', process.env.AT, JSON.stringify(await look())); } // AT=x,y,z: a spot someone reported
    // fly to a few looping map sounds and zones
    const spots = await pg.evaluate(() => { const { S, AMB } = window.__viewer, a = [...S.ents.sounds.live].map((s) => S.ents.whereIs(s.src)), z = AMB.scapes.zones.map((x) => x.pos); return [a[0], z[Math.floor(z.length / 2)], z[z.length - 1]].filter(Boolean); });
    for (const p of spots) { await pg.evaluate((p) => { const { S } = window.__viewer; S.mode = 'fly'; S.pos.set(p[0] + 30, p[1], p[2] - 60); }, p); await pg.waitForTimeout(3500); console.log(map, p.map(Math.round).join(' '), JSON.stringify(await look())); }
    // a sound the map plays on a signal, heard at its place; and what a frame of all this costs
    const shot = await pg.evaluate(async () => {
      const { S, AMB } = window.__viewer, M = S.ents.sounds, c = [...M.of.values()].find((s) => !s.loops && !/vo[/]|announcer|halloween/.test(s.msg) && (s.wave || AMB.sounds[s.msg])); if (!c) return null;
      const p = S.ents.whereIs(c.src); S.pos.set(p[0] + 60, p[1], p[2] - 60); const r = []; S.ents.input(c.e, 'playsound', '', null, null);
      for (let i = 0; i < 8; i++) { await new Promise((q) => setTimeout(q, 250)); const v = AMB.mixer.voices.get(c); r.push(v ? (v.node ? 'plays ' + v.g.toFixed(2) : v.done ? 'done' : 'waits') : 'none'); }
      return [c.msg, r.join(',')];
    });
    const cost = await pg.evaluate(() => { const { AMB, S, camera } = window.__viewer, e = camera.position.toArray(), t = performance.now(); for (let i = 0; i < 60; i++) { AMB.scapes.update(1 / 60, e, [0, 1, 0], [1, 0, 0], () => false, { c: e, h: [1, 1, 1] }); AMB.mixer.update([...AMB.scapes.list(), ...S.ents.sounds.list(AMB.sounds, S.ents)], e, [0, 1, 0]); } return ((performance.now() - t) / 60).toFixed(2) + ' ms'; });
    console.log(map, 'on a signal:', JSON.stringify(shot), 'a frame:', cost);
    // another tab in front, then back; what is stored; the title
    const away = await pg.evaluate(async () => {
      const { AMB, S } = window.__viewer, w = (t) => new Promise((r) => setTimeout(r, t)), hide = (h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, on = () => AMB.mixer.ctx.state + ' ' + [...AMB.mixer.voices.values()].filter((v) => v.node).length;
      const r = [on()]; hide(true); await w(400); r.push(on()); hide(false); await w(400); r.push(on());
      const ix = await (await import('./hosted.js')).fetchIndex(new URLSearchParams(location.search).get('hosted') + 'ambient/'); r.push('kept ' + (await (await import('./hosted.js')).hostedStore('ambient/').have(ix.files)).length);
      document.querySelector('#pMenu [data-p="title"]').click(); await w(500); r.push(on());
      return r;
    });
    console.log(map, 'here, away, back, files kept, title:', JSON.stringify(away));
    const off = await pg.evaluate(async () => { const { AMB, SET } = window.__viewer; const o = AMB.mixer; document.getElementById('set_ambientN').value = 0; document.getElementById('set_ambientN').onchange(); await new Promise((r) => setTimeout(r, 500)); return [SET.ambient, o.voices.size]; });
    console.log(map, 'volume 0:', JSON.stringify(off), 'downloaded', (ambientBytes / 1e6).toFixed(1) + ' MB', 'errors', JSON.stringify(bad)); await ctx.close();
  }
  await b.close(); srv.close();
});
