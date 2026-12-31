// The game's own crosshairs. TF2: each weapon names a square of one picture (scripts/tf_weapon_*.ctx, TextureData "crosshair"),
// drawn in cl_crosshair_red/green/blue 200 200 200 at its own size in pixels (hud_crosshair.cpp). CS:S: four lines.
const A = [0, 0, 32], B = [32, 32, 32], C = [64, 0, 32], D = [0, 48, 24], E = [0, 64, 32], F = [64, 64, 64]; // x, y, size
const OF = {
  scout: { 1: A, 2: A, 3: B }, soldier: { 1: B, 2: A, 3: B }, pyro: { 1: B, 2: A, 3: C }, demoman: { 1: B, 2: B, 3: B }, heavy: { 1: F, 2: A, 3: B },
  engineer: { 1: A, 2: A, 3: B, 4: D, 5: D }, medic: { 1: A, 2: E, 3: C }, sniper: { 1: C, 2: A, 3: B }, spy: { 1: C, 2: D, 3: C, 4: D },
};
export const CROSS_FILE = 'materials/sprites/crosshairs.vtf', COLOR = [200, 200, 200];
/** the square of the picture for a class and weapon key */
export const crossOf = (cls, key) => { const c = OF[cls] || OF.soldier; return c[key] || c[1]; };
/** picture: decodeVtf's { w, h, data } */
export function drawTf(canvas, picture, [x, y, size], dpr = 1) {
  const k = picture.w / 128, n = Math.round(size * k), src = document.createElement('canvas'); src.width = src.height = n;
  const im = new ImageData(n, n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const s = ((Math.round(y * k) + r) * picture.w + Math.round(x * k) + c) * 4, d = (r * n + c) * 4; for (let i = 0; i < 3; i++) im.data[d + i] = picture.data[s + i] * COLOR[i] / 255; im.data[d + 3] = picture.data[s + 3]; }
  src.getContext('2d').putImageData(im, 0, 0);
  canvas.width = canvas.height = Math.round(size * dpr); canvas.style.width = canvas.style.height = size + 'px';
  canvas.getContext('2d').drawImage(src, 0, 0, canvas.width, canvas.height);
}
/** the lines of a CS:S crosshair on a screen w x h: [x, y, width, height] from the middle. Its code is closed: gap (the knife's 7 on a
 * screen 1200 high), length (5 of 640 across) and thickness (1 of 480 down) are from memory, and it does not open up when moving yet */
export function csLines(w, h, wide = 0) {
  const gap = wide || Math.max(1, Math.ceil(7 * h / 1200)), len = Math.max(2, Math.round(5 * Math.min(w, h * 16 / 9) / 640)), t = Math.max(1, Math.floor(h / 480)), o = Math.floor(t / 2);
  return [[-gap - len, -o, len, t], [gap - o + (t - o), -o, len, t], [-o, -gap - len, t, len], [-o, gap - o + (t - o), t, len]];
}
/** Counter-Strike: Global Offensive's, its default (cl_crosshairstyle 2) with the knife in hand: size 5, thickness 0.5, gap 1, a dot, an outline. Its
  code is not public: the sizes in pixels are read off a picture of the game 1440 high, with those cvars */
export function goLines(h) {
  const k = h / 480, len = Math.max(1, Math.round(5 * k)), t = Math.max(1, Math.round(0.5 * k)), o = Math.floor(t / 2), gap = 4 + 1;
  return [[-gap - o - len, -o, len, t], [gap - o + t, -o, len, t], [-o, -gap - o - len, t, len], [-o, gap - o + t, t, len], [-o, -o, t, t]];
}
export function drawCs(canvas, w, h, dpr = 1, go = false, gap = 0) {
  // CS:GO's are pixels of the screen, not of the page
  const u = go ? 1 / dpr : 1, l = (go ? goLines(Math.round(h * dpr)) : csLines(w, h, gap)).map((r) => r.map((x) => x * u)), half = Math.max(...l.map((r) => Math.max(-r[0], -r[1], r[0] + r[2], r[1] + r[3]))) + 1, g = canvas.getContext('2d');
  canvas.width = canvas.height = Math.round(half * 2 * dpr); canvas.style.width = canvas.style.height = half * 2 + 'px';
  g.scale(dpr, dpr); g.fillStyle = 'rgba(50,250,50,0.784)'; // cl_crosshaircolor 0, cl_crosshairalpha 200
  if (go) { g.fillStyle = 'rgba(0,0,0,0.784)'; for (const [x, y, a, b] of l) { g.fillRect(half + x - u, half + y - u, a + 2 * u, u); g.fillRect(half + x - u, half + y + b, a + 2 * u, u); g.fillRect(half + x - u, half + y, u, b); g.fillRect(half + x + a, half + y, u, b); } g.fillStyle = 'rgba(50,250,50,0.784)'; }
  for (const [x, y, a, b] of l) g.fillRect(half + x, half + y, a, b);
}
