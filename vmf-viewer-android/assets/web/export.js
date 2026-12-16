// export.html: makes the hosted content (export-core.js) from the user's own TF2 install, into a folder they pick.
// Progress is kept in <out>/work/state.json, so closing the tab and starting again goes on where it stopped.
import { openVpks, VPK_NAME } from './vpk.js';
import { stepContent, hostedFile, gzip, makeIndex, INDEX_NAME, planPacks, packOrder, packName } from './export-core.js';

const $ = (id) => document.getElementById(id);
const log = (t) => { const d = document.createElement('div'); d.textContent = t; $('log').prepend(d); };
const mb = (n) => (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB';
const gb = (n) => (n / 1073741824).toFixed(2) + ' GB';
const setStep = (t, p) => { $('step').textContent = t; $('bar').style.width = `${Math.round((p || 0) * 100)}%`; };

let game = null, out = null, running = false;

if (!window.showDirectoryPicker) {
  $('unsupported').hidden = false;
  for (const b of document.querySelectorAll('button')) b.disabled = true;
}

const sub = async (dir, name) => { try { return await dir.getDirectoryHandle(name); } catch { return null; } };

// The game folder comes from a plain <input webkitdirectory>, not showDirectoryPicker: Chrome refuses the picker
// anywhere under "Program Files (x86)", which is where Steam puts TF2. Only the files we need are kept.
function scanGame(files) {
  const vpks = [], maps = [];
  let name = '', tf = false, hl2 = false;
  for (const f of files) {
    const parts = (f.webkitRelativePath || f.name).split('/');
    name = parts[0];
    const rel = parts.slice(1).map((x) => x.toLowerCase());
    if (rel[0] === 'tf') tf = true;
    if (rel[0] === 'hl2') hl2 = true;
    if (rel.length === 2 && (rel[0] === 'tf' || rel[0] === 'hl2') && VPK_NAME.test(f.name)) vpks.push({ name: f.name, file: f });
    if (rel.length === 3 && rel[0] === 'tf' && rel[1] === 'maps' && /\.bsp$/i.test(f.name)) maps.push({ name: f.name.replace(/\.bsp$/i, '').toLowerCase(), file: f });
  }
  if (!tf) throw new Error(`"${name}" 안에 tf 폴더가 없습니다. Team Fortress 2 폴더 자체를 고르세요.`);
  maps.sort((a, b) => (a.name < b.name ? -1 : 1));
  if (!maps.length) throw new Error('tf/maps 폴더에 맵(.bsp)이 없습니다.');
  // ?maps=pl_badwater,cp_badlands: only these (a test set to send to Claude instead of every map)
  const only = (new URLSearchParams(location.search).get('maps') || '').toLowerCase().split(',').map((x) => x.trim().replace(/\.bsp$/, '')).filter(Boolean);
  if (only.length) {
    const missing = only.filter((n) => !maps.some((m) => m.name === n));
    if (missing.length) throw new Error('tf/maps에 없는 맵: ' + missing.join(', '));
    maps.splice(0, maps.length, ...maps.filter((m) => only.includes(m.name)));
  }
  if (!vpks.some((v) => /^tf2_textures_dir/i.test(v.name))) throw new Error('tf 폴더에 tf2_textures_dir.vpk가 없습니다.');
  return { name, vpks, maps, hl2 };
}

$('pickGame').onclick = () => { $('gameDir').value = ''; $('gameDir').click(); };
$('gameDir').onchange = () => {
  const files = $('gameDir').files;
  if (!files.length) return;
  try {
    game = scanGame(files);
    const size = game.vpks.reduce((n, v) => n + v.file.size, 0) + game.maps.reduce((n, m) => n + m.file.size, 0);
    $('gameInfo').textContent = `${game.name}: 맵 ${game.maps.length}개${game.maps.length <= 10 ? ' (' + game.maps.map((m) => m.name).join(', ') + ')' : ''}, VPK ${game.vpks.length}개 (${gb(size)})` + (game.hl2 ? '' : ' · hl2 폴더 없음(발소리 일부 빠짐)');
  } catch (err) {
    $('gameInfo').textContent = '오류: ' + err.message;
    game = null;
  }
  ready();
};
$('pickOut').onclick = async () => {
  try {
    out = await window.showDirectoryPicker({ id: 'export', mode: 'readwrite' });
    dirCache.clear();
    const st = await readState();
    $('outInfo').textContent = out.name + (st ? ` · 이전 진행: 맵 ${Object.keys(st.analysis).length}개 분석, 파일 ${Object.keys(st.files).length}개 저장됨` : '');
  } catch (err) {
    if (err.name !== 'AbortError') $('outInfo').textContent = '오류: ' + err.message;
    out = null;
  }
  ready();
};
function ready() { $('start').disabled = running || !game || !out; }

// ---- the output folder
const dirCache = new Map();
async function dirOf(path) {
  const parts = path.split('/'); parts.pop();
  let d = out, key = '';
  for (const p of parts) {
    key += p + '/';
    let h = dirCache.get(key);
    if (!h) { h = await d.getDirectoryHandle(p, { create: true }); dirCache.set(key, h); }
    d = h;
  }
  return d;
}
// a file already in the output folder
async function fileOf(path) { return (await (await dirOf(path)).getFileHandle(path.split('/').pop())).getFile(); }
async function writeFile(path, bytes) {
  const w = await (await (await dirOf(path)).getFileHandle(path.split('/').pop(), { create: true })).createWritable();
  try { await w.write(bytes); await w.close(); } catch (err) { await w.abort().catch(() => {}); throw err; }
}
async function readState() {
  try {
    const f = await (await (await sub(out, 'work')).getFileHandle('state.json')).getFile();
    return JSON.parse(await f.text());
  } catch { return null; }
}
let saving = Promise.resolve();
const saveState = (st) => (saving = saving.then(() => writeFile('work/state.json', new TextEncoder().encode(JSON.stringify(st)))));
const keyOf = (m) => `${m.file.size}:${m.file.lastModified}`;

// ---- analysis: every map loaded in a few workers
function lane(vpks) {
  let w = null, pending = null;
  const start = () => new Promise((resolve, reject) => {
    w = new Worker('./export-worker.js', { type: 'module' });
    w.onmessage = (e) => { if (e.data.type === 'ready') { w.onmessage = (ev) => { const p = pending; pending = null; if (p) p.resolve(ev.data); }; resolve(); } else reject(new Error(e.data.message)); };
    w.onerror = (e) => { const p = pending; pending = null; if (p) p.resolve({ type: 'error', message: e.message || '작업자가 멈췄습니다(메모리 부족일 수 있음)' }); else reject(new Error(e.message)); };
    w.postMessage({ vpks });
  });
  return {
    start,
    async run(m) {
      if (!w) await start();
      const r = await new Promise((resolve) => { pending = { resolve }; w.postMessage({ name: m.name, file: m.file }); });
      if (r.type === 'error') { w.terminate(); w = null; } // a fresh worker for the next map
      return r;
    },
    stop() { if (w) w.terminate(); w = null; },
  };
}

$('start').onclick = async () => {
  running = true; ready();
  $('done').hidden = true;
  let lock = null;
  try { lock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed: fine */ }
  try { await run(); } catch (err) { log('멈춤: ' + err.message); setStep('오류로 멈췄습니다. 다시 시작하면 이어서 합니다.', 0); console.error(err); }
  if (lock) lock.release().catch(() => {});
  running = false; ready();
};

async function run() {
  const st = (await readState()) || { v: 1, analysis: {}, files: {}, maps: {} };
  const t0 = performance.now();

  // 1. which content each map reads
  const todo = game.maps.filter((m) => !st.analysis[m.name] || st.analysis[m.name].key !== keyOf(m));
  const total = game.maps.length;
  let doneCount = total - todo.length, failed = 0;
  const queue = todo.slice();
  const lanes = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1, queue.length));
  setStep(`1/4 맵 분석 ${doneCount}/${total}`, doneCount / total);
  await Promise.all(Array.from({ length: lanes }, async () => {
    const l = lane(game.vpks);
    try {
      while (queue.length) {
        const m = queue.shift();
        const r = await l.run(m);
        if (r.type === 'map') st.analysis[m.name] = { key: keyOf(m), used: r.used, missing: r.missing };
        else { failed++; log(`${m.name}: 분석 실패 (${r.message})`); }
        doneCount++;
        setStep(`1/4 맵 분석 ${doneCount}/${total}: ${m.name}`, doneCount / total);
        if (doneCount % 5 === 0) saveState(st);
      }
    } finally { l.stop(); }
  }));
  await saveState(st);
  if (failed) log(`분석 실패 ${failed}개는 빼고 진행합니다.`);

  // 2. the content files: read from the VPKs, textures shrunk, written to c/<path>
  const fs = await openVpks(game.vpks);
  const steps = await stepContent(fs);
  const want = new Set(steps);
  for (const m of game.maps) if (st.analysis[m.name]) for (const p of st.analysis[m.name].used) want.add(p);
  const files = [...want].filter((p) => !st.files[p]);
  let n = want.size - files.length, k = 0;
  setStep(`2/4 파일 저장 ${n}/${want.size}`, n / want.size);
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (k < files.length) {
      const p = files[k++];
      const e = fs.get(p);
      if (!e) continue;
      const raw = await e.read();
      const h = hostedFile(p, raw);
      await writeFile('c/' + p, h.bytes);
      st.files[p] = h.orig ? { s: h.bytes.length, r: raw.length, o: h.orig } : { s: h.bytes.length, r: raw.length };
      n++;
      if (n % 50 === 0) setStep(`2/4 파일 저장 ${n}/${want.size}`, n / want.size);
      if (n % 500 === 0) saveState(st);
    }
  }));
  await saveState(st);

  // 3. the maps, gzipped
  const maps = game.maps.filter((m) => st.analysis[m.name]);
  let j = 0;
  for (const m of maps) {
    j++;
    setStep(`3/4 맵 압축 ${j}/${maps.length}: ${m.name}`, j / maps.length);
    if (st.maps[m.name] && st.maps[m.name].key === keyOf(m)) continue;
    const z = await gzip(new Uint8Array(await m.file.arrayBuffer()));
    await writeFile(`maps/${m.name}.bsp.gz`, z);
    st.maps[m.name] = { key: keyOf(m), b: m.file.size, z: z.length };
    if (j % 5 === 0) saveState(st);
  }
  await saveState(st);

  // 4. the content files laid end to end into a few packs (what gets uploaded), then the index
  const fileMap = new Map([...want].filter((p) => st.files[p]).map((p) => [p, st.files[p]]));
  const mapMap = new Map(maps.map((m) => [m.name, { b: st.maps[m.name].b, z: st.maps[m.name].z, used: st.analysis[m.name].used }]));
  const plan = planPacks(packOrder(mapMap, steps).filter((p) => fileMap.has(p)), (p) => fileMap.get(p).s);
  for (let i = 0; i < plan.packs.length; i++) {
    setStep(`4/4 묶음 파일 ${i + 1}/${plan.packs.length}`, (i + 1) / plan.packs.length);
    const parts = [];
    for (const p of plan.packs[i]) parts.push(await fileOf('c/' + p));
    await writeFile(packName(i), new Uint8Array(await new Blob(parts).arrayBuffer()));
  }
  // packs left over from a larger run would be uploaded by mistake: remove them
  try { const pd = await sub(out, 'packs'); if (pd) for await (const [n] of pd.entries()) { const k = +(/^p(\d+)\.bin$/.exec(n) || [])[1]; if (k >= plan.packs.length) await pd.removeEntry(n); } } catch {}
  await writeFile(INDEX_NAME, await makeIndex(fileMap, mapMap, steps, plan));

  const sum = (it, f) => [...it].reduce((s, x) => s + f(x), 0);
  const cRaw = sum(fileMap.values(), (f) => f.r || f.s), cHost = sum(fileMap.values(), (f) => f.s);
  const mRaw = sum(mapMap.values(), (m) => m.b), mHost = sum(mapMap.values(), (m) => m.z);
  const per = [...mapMap.values()].map((m) => m.z + sum(m.used, (p) => (st.files[p] ? st.files[p].s : 0))).sort((a, b) => a - b);
  $('summary').textContent = [
    `맵 ${mapMap.size}개: ${gb(mRaw)} → 압축 ${gb(mHost)}`,
    `게임 파일 ${fileMap.size}개: ${gb(cRaw)} → 텍스처 줄여서 ${gb(cHost)}`,
    `올릴 전체 용량: ${gb(mHost + cHost)}`,
    `맵 하나 열 때 받는 양: 보통 ${mb(per[per.length >> 1] || 0)}, 가장 큰 맵 ${mb(per[per.length - 1] || 0)}`,
    `걸린 시간: ${Math.round((performance.now() - t0) / 60000)}분`,
  ].join('\n');
  $('done').hidden = false;
  setStep('끝났습니다', 1);
  log('완료');
}
