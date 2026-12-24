// The Android app's own copy of the page: writes <site>/app/ (its index.html as index.txt, and update.txt, the list the
// app checks; every other file it takes from the site itself) and, with a third argument, the APK's assets/web.
// Run it with every deploy of the site, after copying assets/web there: that is what updates the app.
// usage: node appsite.mjs <assets/web> <site folder> [android assets/web]
import fs from 'fs'; import path from 'path'; import crypto from 'crypto';
const SHELL = 1; // the least MainActivity.SHELL these files work with
const HOSTS = ['pub-d6aafcb9e8fb403f9cadba48f9bc9d1b.r2.dev'];
const [web, site, apk] = process.argv.slice(2), read = (f) => fs.readFileSync(path.join(web, f));
const version = /VERSION = 'v([\d.]+)(?:-\d+)?'/.exec(read('sw.js').toString())[1];
const page = read('index.html').toString(), cut = page.indexOf('<style'), label = `id="verLabel">v${version}<`;
if (cut < 0 || page.split(label).length !== 2) throw new Error('index.html: no <style> or no version label');
const index = `<!DOCTYPE html>\n<html lang="ko"><head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">\n<title>Spawnpoint</title>\n`
  + page.slice(cut).replace(label, `id="verLabel" data-en="App v${version}">앱 v${version}<`);
const files = new Map([['index.html', [Buffer.from(index), 'app/index.txt']]]);
for (const f of fs.readdirSync(web).sort()) if (/\.js$/.test(f) && f !== 'sw.js' && !/^export/.test(f)) files.set(f, [read(f), f]);
for (const f of fs.readdirSync(path.join(web, 'title')).sort()) files.set('title/' + f, [read('title/' + f), 'title/' + f]);
for (const [f, [b, url]] of files) if (url !== 'app/index.txt' && !b.equals(fs.readFileSync(path.join(site, url)))) throw new Error(`${f} on the site is not the one in assets/web: copy it there first`);
const body = `version ${version}\nshell ${SHELL}\n${HOSTS.map((h) => `host ${h}\n`).join('')}` + [...files].map(([f, [b, url]]) => `file ${crypto.createHash('sha256').update(b).digest('hex')} ${b.length} ${f} ${url}\n`).join('');
const list = path.join(site, 'app/update.txt'), old = fs.existsSync(list) ? fs.readFileSync(list, 'utf8') : '';
let n = Number((/^n (\d+)\n/.exec(old) || [0, 0])[1]);
if (old !== `n ${n}\n${body}`) n = Math.max(n + 1, Number(new Date().toISOString().replace(/\D/g, '').slice(0, 12))); // the same files keep their number
const text = `n ${n}\n${body}`;
fs.mkdirSync(path.join(site, 'app'), { recursive: true }); fs.writeFileSync(list, text); fs.writeFileSync(path.join(site, 'app/index.txt'), index);
if (apk) {
  fs.rmSync(apk, { recursive: true, force: true });
  for (const [f, [b]] of files) { fs.mkdirSync(path.dirname(path.join(apk, f)), { recursive: true }); fs.writeFileSync(path.join(apk, f), b); }
  fs.writeFileSync(path.join(apk, 'update.txt'), text);
}
console.log(`app files ${n} (v${version}): ${files.size} files, ${([...files.values()].reduce((a, [b]) => a + b.length, 0) / 1048576).toFixed(1)} MB${old ? '' : ', first list'}`);
