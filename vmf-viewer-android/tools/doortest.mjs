// prop_door_rotating on a map: every door must stop a player when shut, open away from who uses it, let them through, and shut again.
// usage: node doortest.mjs <map.bsp> <folder with the game files>
import fs from 'fs'; import path from 'path';
const W = new URL('../assets/web/', import.meta.url), { loadBsp } = await import(new URL('bsp.js', W)), { EntitySystem } = await import(new URL('entities.js', W));
const [file, dir] = process.argv.slice(2), b = fs.readFileSync(file), fsx = { get(p) { const f = path.join(dir, p); return fs.existsSync(f) ? { size: fs.statSync(f).size, read: async () => new Uint8Array(fs.readFileSync(f)) } : undefined; } };
const m = await loadBsp(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), () => {}, { maxTex: 32, maxExtTex: 32, packed: true, fs: fsx, name: path.basename(file) }); let bad = 0, n = 0;
const say = (ok, t) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', t); }, half = [16, 16, 36];
for (const side of [1, -1]) {
  const E = new EntitySystem(m, new Proxy({}, { get: () => () => {} })); E.start();
  for (const e of E.ents) {
    if (e.cls !== 'prop_door_rotating') continue; n++; const B = E.bodies[e.body]; if (!B) { say(false, `door ${e.id} has no body`); continue; }
    const mid = B.wmin.map((x, k) => (x + B.wmax[k]) / 2), y = e.angles[1] * Math.PI / 180, f = [Math.cos(y) * side, Math.sin(y) * side, 0], from = mid.map((x, k) => x + f[k] * 50), to = mid.map((x, k) => x - f[k] * 50);
    const pl = { center: () => from, half: () => half, feet: () => [from[0], from[1], from[2] - 36], onBody: () => false, sweep: () => ({ fraction: 1 }), setFeet() {}, valid: () => true, carry: () => true, move: () => true };
    const stopped = () => { const tr = { fraction: 1, normal: [0, 0, 1], startSolid: false, allSolid: false }; E.traceBodies(from, to, [4, 4, 20], tr); return tr.fraction < 1 || tr.startSolid; }, run = (t) => { for (let i = 0; i < t * 60; i++) E.update(1 / 60, pl); };
    run(0.05); const st = e.st, start = st.pos, was = stopped(), seen = E.use(from, f.map((x) => -x)); run(2);
    if (st.locked) { say(was === true && st.pos === start, `door ${e.id} locked, stays`); continue; }
    if (start !== 0) { say(st.pos === 0 && stopped(), `door ${e.id} began open, shut by use: ${st.pos}`); continue; }
    const c = B.wmin.map((x, k) => (x + B.wmax[k]) / 2), away = (c[0] - e.origin[0]) * f[0] + (c[1] - e.origin[1]) * f[1] < 0, through = !stopped(); E.press(e, E.player); run(2);
    say(was && seen === e && st.pos === 0 && (away || Number(e.kv.opendir) > 0) && through && stopped(), `door ${e.id} from ${side > 0 ? 'the front' : 'behind'}: stops ${was}, used ${seen === e}, opens away ${away}, way free ${through}, shuts ${st.pos === 0}`);
  }
}
console.log(n / 2, 'doors,', bad, 'wrong'); process.exit(bad ? 1 : 0);
