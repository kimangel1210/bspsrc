// Explosions share one channel (app.js playMaterial, flySound): of many at once only the last is heard, a later one cuts it. usage: node boomtest.mjs
import fs from 'fs';
const src = fs.readFileSync(new URL('../../assets/web/app.js', import.meta.url), 'utf8'), at = src.indexOf('function playMaterial('), code = src.slice(at, src.indexOf('\n}\n', at) + 2);
const live = new Set(); let starts = 0, most = 0;
const node = () => ({ gain: {}, pan: {}, playbackRate: {}, connect(x) { return x; }, start() { starts++; live.add(this); most = Math.max(most, live.size); }, stop() { live.delete(this); } });
const audioCtx = { decodeAudioData: async () => ({ duration: 2 }), createBufferSource: node, createGain: node, createStereoPanner: node, destination: {} };
class V3 { applyQuaternion() { return this; } constructor() { this.x = 1; this.y = this.z = 0; } }
const play = new Function('audioCtx', 'camera', 'THREE', 'distGain', 'snd', 'fxVolume', code + '; return playMaterial;')(audioCtx, { position: { getComponent: () => 0 } }, { Vector3: V3 }, () => 1, () => 1, () => 1);
let bad = 0; const ok = (n, c, v) => { console.log(c ? 'ok  ' : 'FAIL', n, v); if (!c) bad++; }, wait = () => new Promise((r) => setTimeout(r, 5)), files = new Map([1, 2, 3].map((i) => ['b' + i, new Uint8Array(4)])), bufs = new Map(), ch = { turn: 0, src: null };
const boom = (i, c) => play({ wave: 'b' + (1 + i % 3), volume: 1, pitch: 100, level: 95, at: [9, 0, 0] }, files, bufs, 'Shots', [], c);
for (let i = 0; i < 8; i++) boom(i, ch); await wait(); ok('eight at once: one is heard', starts === 1 && most === 1, [starts, most]);
boom(1, ch); await wait(); ok('the next cuts it', starts === 2 && most === 1, [starts, most]);
for (let i = 0; i < 3; i++) boom(i, null); await wait(); ok('other sounds still go together', live.size === 4, live.size);
process.exit(bad ? 1 : 0);
