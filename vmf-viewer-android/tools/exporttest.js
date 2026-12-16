// export.html end to end: the fake TF2 folder (exportfixture.mjs) is given to the game folder input (a copy named
// "Team Fortress 2"), the output folder picker is stubbed to hand out a folder in the browser's private storage, then:
// export, read index.json.gz back, run again (resumes).
// usage: node exporttest.js <assets/web> <fake TF2 folder>
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const os = require('os');
const root = path.resolve(process.argv[2]), fake = path.resolve(process.argv[3]);
const gameDir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'exporttest-')), 'Team Fortress 2');
fs.cpSync(fake, gameDir, { recursive: true });
const list = (d, pre = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? list(path.join(d, e.name), pre + e.name + '/') : [pre + e.name]));
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/fxlist') return r.end(JSON.stringify(list(fake)));
  const base = u.startsWith('/fx/') ? fake : root, f = path.join(base, u.replace(/^\/fx\//, '/'));
  if (!f.startsWith(base) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(f)] || 'application/octet-stream');
  fs.createReadStream(f).pipe(r);
}).listen(0, async () => {
  const b = await chromium.launch();
  const pg = await (await b.newContext()).newPage();
  const errors = [];
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await pg.goto(`http://127.0.0.1:${srv.address().port}/export.html${process.env.MAPS ? '?maps=' + process.env.MAPS : ''}`);
  await pg.evaluate(async () => {
    const opfs = await navigator.storage.getDirectory();
    for await (const [n] of opfs.entries()) await opfs.removeEntry(n, { recursive: true });
    const out = await opfs.getDirectoryHandle('export-out', { create: true });
    window.showDirectoryPicker = async () => out;
  });
  const runOnce = async () => {
    await pg.setInputFiles('#gameDir', gameDir); await pg.waitForFunction(() => /맵|오류/.test(document.getElementById('gameInfo').textContent));
    if (/오류/.test(await pg.textContent('#gameInfo'))) throw new Error(await pg.textContent('#gameInfo'));
    await pg.click('#pickOut'); await pg.waitForFunction(() => !document.getElementById('start').disabled);
    const t = Date.now();
    await pg.click('#start');
    await pg.waitForFunction(() => !document.getElementById('done').hidden || /멈춤/.test(document.getElementById('log').textContent), null, { timeout: 120000 });
    return Date.now() - t;
  };
  const ms1 = await runOnce();
  const info = { gameInfo: await pg.textContent('#gameInfo'), summary: await pg.textContent('#summary'), log: await pg.textContent('#log') };
  const index = await pg.evaluate(async () => {
    const { readIndex } = await import('./export-core.js');
    const out = await (await navigator.storage.getDirectory()).getDirectoryHandle('export-out');
    const ix = await readIndex(new Uint8Array(await (await (await out.getFileHandle('index.json.gz')).getFile()).arrayBuffer()));
    const sizeOf = async (p) => { let d = out; const s = p.split('/'); for (const x of s.slice(0, -1)) d = await d.getDirectoryHandle(x); return (await (await d.getFileHandle(s.at(-1))).getFile()).size; };
    const files = [];
    for (const [p, f] of ix.files) files.push([p, f.s, await sizeOf('c/' + p), f.o ? f.o.join('x') : '']);
    const maps = [];
    for (const [n, m] of ix.maps) maps.push([n, m.b, m.z, await sizeOf(`maps/${n}.bsp.gz`), m.f.length]);
    // every file, cut out of its pack at its offset, is the same bytes as its loose copy
    let packOk = ix.packs.length > 0;
    for (const [p, f] of ix.files) {
      const read = async (q) => { let d = out; const s = q.split('/'); for (const x of s.slice(0, -1)) d = await d.getDirectoryHandle(x); return new Uint8Array(await (await (await d.getFileHandle(s.at(-1))).getFile()).arrayBuffer()); };
      const loose = await read('c/' + p), pack = (await read(ix.packs[f.k])).subarray(f.at, f.at + f.s);
      if (loose.length !== pack.length || loose.some((x, i) => x !== pack[i])) packOk = false;
    }
    return { files, maps, steps: ix.steps, v: ix.v, packs: ix.packs, packOk };
  });
  const ms2 = await runOnce(); // everything is done already: only the index is written again
  console.log(JSON.stringify(info, null, 1));
  console.log('files', index.files.map((f) => f.join(' ')).join('\n      '));
  console.log('maps', index.maps.map((m) => m.join(' ')));
  console.log('steps', index.steps);
  console.log('index v' + index.v, 'packs', index.packs, 'pack bytes match loose files:', index.packOk);
  console.log('first run', ms1, 'ms, second run', ms2, 'ms');
  const ok = index.packOk && index.files.every((f) => f[1] === f[2]) && index.maps.every((m) => m[2] === m[3]) &&
    !index.files.some((f) => /never/.test(f[0])) && index.files.some((f) => f[3] === '1024x1024') && index.files.some((f) => f[3] === '2048x1024');
  console.log(ok ? 'OK' : 'FAIL', 'errors', errors.length, errors.slice(0, 5));
  await b.close(); srv.close();
  process.exit(ok && !errors.length ? 0 : 1);
});
