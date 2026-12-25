// Strikes what is around the spawn (or a loose prop, by part of its model's name) with the melee weapon and prints the marks and sounds; pictures of each.
// OVER=<folder with marks.bin.gz, css/marks.bin.gz> uses bundles that are not in the bucket yet.
// usage: CACHE=<folder> node marktest.cjs <web folder> <map> <picture folder> [prop name part]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), { execFile } = require('child_process');
const [root, map, out, prop] = process.argv.slice(2), R2 = 'https://pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev/', C = (process.env.CACHE || '/tmp') + '/', types = { '.js': 'text/javascript', '.html': 'text/html' };
const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0], cf = C + (u + '_' + (q.headers.range || 'all')).replace(/[^\w.-]/g, '_');
  if (u.startsWith('/r2/')) {
    const ov = process.env.OVER && path.join(process.env.OVER, u.slice(4)); if (ov && !q.headers.range && fs.existsSync(ov)) { r.writeHead(200); return void r.end(fs.readFileSync(ov)); }
    const send = () => { r.writeHead(q.headers.range ? 206 : 200); r.end(fs.readFileSync(cf)); }; if (fs.existsSync(cf)) return send();
    return void execFile('curl', ['-sSf', ...(q.headers.range ? ['-r', q.headers.range.slice(6)] : []), R2 + u.slice(4)], { encoding: 'buffer', maxBuffer: 1 << 30 }, (e, o) => { if (!e) { fs.writeFileSync(cf, o); send(); } else { r.writeHead(404); r.end(); } });
  }
  fs.readFile(path.join(root, u), (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(u)] || 'application/octet-stream' }); r.end(d); });
});
srv.listen(0, async () => {
  const at = `http://127.0.0.1:${srv.address().port}/`, b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await b.newContext({ viewport: { width: 720, height: 405 }, serviceWorkers: 'block', locale: 'ko-KR' })).newPage(), bad = [];
  p.on('pageerror', (e) => bad.push(e.stack || e.message)); p.on('console', (m) => { if (/warn|error/.test(m.type()) && !/GPU stall|AudioContext/.test(m.text())) bad.push(m.text().slice(0, 800)); });
  await p.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => raf((t) => (f.name === 'frame' ? setTimeout(() => f(performance.now()), 60) : f(t))); localStorage.setItem('vmfviewer.settings', JSON.stringify({ quality: 'mid', autoFull: false, askDl: false, ambient: 0, keys: false })); });
  await p.goto(at + 'index.html?hosted=' + at + 'r2/'); await p.waitForFunction(() => /개/.test(document.getElementById('hostedLine').textContent), null, { timeout: 30000 }); await p.click('#hostedItem'); await p.evaluate((m) => document.querySelector(`#mapAll [data-map="${m}"]`).click(), map);
  await p.waitForFunction('window.__viewer.S.map && window.__viewer.S.ents', null, { timeout: 60000 }); await p.evaluate(() => (document.querySelector('#picker [data-cls="soldier"]') || document.querySelector('#picker [data-cls]')).click());
  await p.waitForFunction(() => { const v = window.__viewer; return Object.keys(v.MARKS.data).length && (v.KNIFE.state || v.ARMS.state); }, null, { timeout: 20000 }).catch(() => bad.push('no marks bundle or no hands'));
  await p.keyboard.press('3'); await p.waitForTimeout(1200);
  // places to strike: walls all round the spawn, the floor, or the props asked for
  const spots = await p.evaluate((prop) => {
    const v = window.__viewer, { S } = v, l = [], from = [S.pos.x, S.pos.y, S.pos.z + 4], h = [16, 16, 36];
    if (prop && prop[0] === '@') { // brush entities by class: @func_breakable
      for (const [i, b] of S.map.bodies.entries()) { const e = S.map.entities[b.ent], w = S.ents.bodies[i]; if (!e.cls.startsWith(prop.slice(1)) || !w || l.length > 3) continue; const c = [0, 1, 2].map((k) => (w.wmin[k] + w.wmax[k]) / 2), t = w.wmax[0] - w.wmin[0] < w.wmax[1] - w.wmin[1] ? 0 : 1;
        for (const g of [-1, 1]) { const q = [...c]; q[t] = g < 0 ? w.wmin[t] - 20 : w.wmax[t] + 20; q[2] = Math.max(c[2] - 60, w.wmin[2] - 40); const x = v.moveEnv.trace(q, q, h); if (!x.startSolid) { l.push({ pos: q, yaw: 0, look: c, body: i }); break; } } }
      return l;
    }
    if (prop) { for (const it of (S.phys ? S.phys.items : []).filter((x) => S.map.props[x.prop].model.includes(prop)).slice(0, 3)) for (const a of [0, 90, 180, 270]) { const d = [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)], q = [it.c[0] - d[0] * 40, it.c[1] - d[1] * 40, it.wmin[2] + 3]; const t = v.moveEnv.trace(q, q, h); if (!t.startSolid) { l.push({ pos: q, yaw: a, look: it.c, prop: it.prop }); break; } } return l; }
    for (let a = 0; a < 360; a += 60) { const d = [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)], to = [from[0] + d[0] * 1500, from[1] + d[1] * 1500, from[2]], t = v.moveEnv.trace(from, to, h); if (t.fraction < 1) l.push({ pos: [0, 1, 2].map((k) => from[k] + (to[k] - from[k]) * Math.max(0, t.fraction - 0.002)), yaw: a, pitch: 5 }); }
    l.push({ pos: from, yaw: 0, pitch: 89 }); return l;
  }, prop);
  for (const [i, s] of spots.entries()) {
    const r = await p.evaluate(async (s) => {
      const v = window.__viewer, { S, MARKS } = v; S.mode = 'walk'; S.pos.set(...s.pos); S.prevPos.copy(S.pos); S.vel.set(0, 0, 0); S.yaw = s.yaw; S.pitch = s.pitch ?? 0; await new Promise((q) => setTimeout(q, 350));
      if (s.look) { const c = v.camera.position; S.yaw = Math.atan2(s.look[1] - c.y, s.look[0] - c.x) * 180 / Math.PI; S.pitch = -Math.atan2(s.look[2] - c.z, Math.hypot(s.look[0] - c.x, s.look[1] - c.y)) * 180 / Math.PI; await new Promise((q) => setTimeout(q, 200)); }
      const it = s.prop !== undefined && S.phys.items.find((x) => x.prop === s.prop), was = it && [...it.c]; S.marks = S.marks || []; const n = S.marks.length; MARKS.log.length = 0;
      Math.random = () => 0; MARKS.last = null; const H = () => v.KNIFE.state || v.ARMS.state, next = H().next; v.KNIFE.btn = 1; for (let k = 0; k < 60 && H().next === next; k++) await new Promise((q) => setTimeout(q, 25)); v.KNIFE.btn = 0; const swung = H().next !== next; for (let k = 0; k < 80 && (k < 12 || H().smack); k++) await new Promise((q) => setTimeout(q, 50));
      const m = S.marks.slice(n).map((x) => ({ file: x.userData.mark.file, tris: x.geometry.attributes.position.count / 3, on: x.parent === S.group ? 'map' : 'object', culled: x.layers.mask !== 1 }));
      return { swung, marks: m, ms: MARKS.ms, broken: s.body !== undefined ? !!(S.ents.ents.find((x) => x.body === s.body) || { st: {} }).st.glass || !S.ents.bodies[s.body].visible : undefined, all: S.marks.length, heard: MARKS.log.join(), last: MARKS.last, moved: it ? +Math.hypot(...it.c.map((c, k) => c - was[k])).toFixed(1) : undefined };
    }, s);
    console.log(map, i, JSON.stringify(r)); await p.screenshot({ path: `${out}/${map}-${i}.png` });
  }
  console.log('errors', JSON.stringify([...new Set(bad)].slice(0, 5))); await b.close(); srv.close();
});
