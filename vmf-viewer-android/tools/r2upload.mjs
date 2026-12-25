// Upload an export.html result folder (index.json.gz, maps/, c/; work/ is left out) to a Cloudflare R2 bucket through
// the Cloudflare REST API (PUT /accounts/{account}/r2/buckets/{bucket}/objects/{key}, Bearer API token with
// Workers R2 Storage: Edit). The token comes from CF_API_TOKEN; in a cloud session the network proxy injects it
// instead, so any placeholder will do there.
// usage: CF_API_TOKEN=... node r2upload.mjs <export folder> <account id> <bucket> [--only maps|packs|c|index] [--prefix css/] [--dry]
// --prefix css/ puts everything under css/ in the bucket (CS:S; TF2 is at the top).
// index.json.gz (index3.json.gz of repack.mjs) goes last, so the site never lists a map whose files are not all up yet.
import fs from 'fs'; import path from 'path';
const [dir, account, bucket, ...rest] = process.argv.slice(2);
if (!dir || !account || !bucket) { console.error('usage: node r2upload.mjs <export folder> <account id> <bucket> [--only maps|packs|c|index] [--prefix css/] [--dry]'); process.exit(2); }
const only = rest.includes('--only') ? rest[rest.indexOf('--only') + 1] : null, dry = rest.includes('--dry');
const prefix = rest.includes('--prefix') ? rest[rest.indexOf('--prefix') + 1].replace(/\/*$/, '/') : ''; // where in the bucket (another game's bundle)
const token = process.env.CF_API_TOKEN || 'placeholder';
const list = (d, pre = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? list(path.join(d, e.name), pre + e.name + '/') : [pre + e.name]));
const keys = list(path.resolve(dir)).filter((k) => !k.startsWith('work/'));
const order = (k) => (/^index3?\.json\.gz$/.test(k) ? 2 : k.startsWith('maps/') ? 1 : 0);
const todo = keys.filter((k) => !only || (only === 'index' ? order(k) === 2 : k.startsWith(only + '/'))).sort((a, b) => order(a) - order(b));
const type = (k) => (/\.gz$/.test(k) ? 'application/gzip' : 'application/octet-stream');
let done = 0, bytes = 0, failed = [];
const t0 = Date.now();
async function put(k) {
  const body = fs.readFileSync(path.join(dir, k));
  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/${bucket}/objects/${(prefix + k).split('/').map(encodeURIComponent).join('/')}`;
  for (let a = 0; ; a++) {
    try {
      const r = await fetch(url, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': type(k) }, body });
      if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
      done++; bytes += body.length;
      return;
    } catch (err) {
      if (a >= 3 || /HTTP 4(0[0-3]|1)/.test(err.message)) { failed.push(`${k}: ${err.message}`); return; }
      await new Promise((r) => setTimeout(r, 1000 * (a + 1)));
    }
  }
}
console.log(`${todo.length} files, ${(todo.reduce((s, k) => s + fs.statSync(path.join(dir, k)).size, 0) / 1048576).toFixed(0)} MB${dry ? ' (dry run)' : ''}`);
if (dry) process.exit(0);
// files first (8 at a time), then the maps, then the index
for (const phase of [0, 1, 2]) {
  const q = todo.filter((k) => order(k) === phase);
  await Promise.all(Array.from({ length: phase === 0 ? 8 : 2 }, async () => {
    while (q.length) {
      await put(q.shift());
      if (done % 200 === 0) console.log(`${done} / ${todo.length} · ${(bytes / 1048576).toFixed(0)} MB · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
  }));
  if (failed.length) break; // do not publish the index over missing files
}
console.log(`done ${done} / ${todo.length}, ${(bytes / 1048576).toFixed(0)} MB in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
if (failed.length) { console.log('failed:\n' + failed.slice(0, 20).join('\n')); process.exit(1); }
