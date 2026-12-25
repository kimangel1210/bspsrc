// link the CS:S folder through the real UI, open a map from the list, pick T, screenshot
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../../assets/web'), game = process.env.CSS_ROOT; // CSS_ROOT: a folder named like "Counter-Strike Source" with cstrike/ hl2/ inside (hard links: Playwright does not follow a symlinked folder)
const map = process.argv[2] || 'de_dust2', out = process.argv[3] || 'ui.png';
const srv = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream');
  fs.createReadStream(f).pipe(r);
}).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, locale: 'ko-KR' });
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html?lang=ko`);
  const t0 = Date.now();
  await pg.screenshot({ path: out.replace('.png', '_title.png') });
  await pg.setInputFiles('#vpkDir', game);
  console.log('linked in', Date.now() - t0, 'ms');
  await pg.waitForTimeout(500);
  const res = {};
  res.gameStatus = await pg.textContent('#gameStatus');
  res.gameLine = await pg.textContent('#gameLine');
  res.maps = await pg.evaluate(() => [...document.querySelectorAll('#mapAll [data-map]')].map((x) => x.dataset.map).join(' '));
  await pg.evaluate((m) => document.querySelector(`#mapAll [data-map="${m}.bsp"]`).click(), map);
  await pg.waitForFunction('window.__viewer && window.__viewer.S.map', null, { timeout: 300000 });
  await pg.waitForTimeout(1500);
  res.teams = await pg.evaluate(() => [...document.querySelectorAll('#picker [data-team]')].map((x) => x.textContent + (x.classList.contains('on') ? '*' : '')).join(' '));
  res.classes = await pg.evaluate(() => [...document.querySelectorAll('#picker [data-cls]')].map((x) => x.textContent).join(' | '));
  res.docTitle = await pg.title();
  await pg.screenshot({ path: out.replace('.png', '_pick.png') });
  await pg.evaluate(() => document.querySelector('#picker [data-team="2"]').click());
  await pg.keyboard.press('Enter');
  await pg.waitForTimeout(2500);
  const V = await pg.evaluate(() => { const S = window.__viewer.S, m = S.map; return { missing: m.missing, vpk: m.stats.vpk, spawns: m.spawns.length, csTeams: (m.game === 'css'), pos: S.P && S.P.pos && S.P.pos.toArray ? S.P.pos.toArray().map(Math.round) : null, spawnLabel: document.getElementById('pSpawn').textContent, cls: S.P.cls.id, eye: S.P.eye, team: S.team, idx: S.spawnIdx, spTeam: m.spawns[S.spawnIdx] && m.spawns[S.spawnIdx].team, picker: document.getElementById('picker').style.display, groups: (S.spawnGroups||[]).map(g=>g.team+':'+g.shown+':'+g.idx.length).join(' | ') }; });
  Object.assign(res, V);
  const p0 = await pg.evaluate(() => window.__viewer.S.pos.toArray().map(Math.round));
  await pg.mouse.click(640, 360); await pg.keyboard.down('KeyW'); await pg.waitForTimeout(800);
  res.dbg = await pg.evaluate(() => { const S = window.__viewer.S; const o = [S.pos.x, S.pos.y, S.pos.z]; return { keys: [...(S.keys || [])], picking: S.picking, paused: S.paused, stuck: S.P.stuckLast, ground: S.P.onGround, hits: (() => { const h = S.P.ducking ? [16,16,27] : [16,16,36]; const out = []; for (const dz of [0, 8, 16, 32, 64]) { const c = [o[0], o[1], o[2] + dz + h[2]]; out.push(dz + ':' + (S.world.boxHits(c, h) ? 'W' : '-') + (S.ents.boxHits(c, h, -1) ? 'E' : '-')); } return out.join(' '); })(), sp: S.map.spawns[S.spawnIdx].origin, pause: document.getElementById('pause') && document.getElementById('pause').style.display }; });
  await pg.waitForTimeout(700); await pg.keyboard.up('KeyW');
  const p1 = await pg.evaluate(() => { const S = window.__viewer.S; return { pos: S.pos.toArray().map(Math.round), mode: S.mode, vel: Math.round(Math.hypot(S.vel.x, S.vel.y)) }; });
  res.walk = { from: p0, to: p1 }; console.log('DBG', JSON.stringify(res.dbg), JSON.stringify(res.walk));
  await pg.screenshot({ path: out });
  if (process.env.PT) res.hit = await pg.evaluate(async ([x, y]) => {
    const THREE = await import('./three.module.min.js'); const V = window.__viewer, rc = new THREE.Raycaster(); rc.layers.enableAll();
    rc.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1), V.camera);
    return rc.intersectObjects(V.scene.children, true).filter((h) => h.object.visible).slice(0, 3).map((h) => { const o = h.object, m = o.material, U = m.uniforms || {}; return `${h.distance.toFixed(0)} ro${o.renderOrder} name=${o.name} mat=${m.name} ud=${JSON.stringify(o.userData).slice(0, 200)} map=${U.map && U.map.value && U.map.value.image ? U.map.value.image.width : '-'} pt=${h.point.toArray().map((v) => v.toFixed(0))} face=${h.faceIndex}`; });
  }, process.env.PT.split(',').map(Number));
  res.errors = errors.slice(0, 10);
  console.log(JSON.stringify(res, null, 1));
  await b.close(); srv.close();
});
