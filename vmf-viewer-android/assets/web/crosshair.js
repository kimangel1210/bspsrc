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
/** a square of a picture (decodeVtf's { w, h, data }) in a color, size pixels wide */
export function drawPicture(canvas, picture, [x, y, side], size, color = COLOR, dpr = 1) {
  const src = document.createElement('canvas'), n = side; src.width = src.height = n; const im = new ImageData(n, n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const s = ((y + r) * picture.w + x + c) * 4, d = (r * n + c) * 4; for (let i = 0; i < 3; i++) im.data[d + i] = picture.data[s + i] * color[i] / 255; im.data[d + 3] = picture.data[s + 3]; }
  src.getContext('2d').putImageData(im, 0, 0); canvas.width = canvas.height = Math.max(1, Math.round(size * dpr)); canvas.style.width = canvas.style.height = size + 'px'; canvas.getContext('2d').drawImage(src, 0, 0, canvas.width, canvas.height);
}
export const drawTf = (canvas, picture, [x, y, size], o, dpr = 1) => { const k = picture.w / 128; drawPicture(canvas, picture, [x * k, y * k, size * k].map(Math.round), size * o.scale / 32, [o.r, o.g, o.b], dpr); };
// ---------------------------------------------------------------- what can be set, game by game: what the games' own menus have, with their defaults
// (CS:GO: panorama settings_game.xml; TF2 and CS:S: optionssubmultiplayer.res; TF2's numbers: the public tf_hud_crosshair.cpp). k: the short name kept in the settings
const bar = (k, ko, en, min, max, step, more) => ({ k, kind: 'range', ko, en, min, max, step, ...more }), box = (k, ko, en, more) => ({ k, kind: 'check', ko, en, ...more }), pick = (k, ko, en, of, more) => ({ k, kind: 'pick', ko, en, of, ...more });
const rgb = (when) => [bar('r', '빨강', 'Red', 0, 255, 1, { when }), bar('g', '초록', 'Green', 0, 255, 1, { when }), bar('b', '파랑', 'Blue', 0, 255, 1, { when })];
const plain = (o) => o.style > 1, split = (o) => o.style === 2;
export const FIELDS = {
  tf: [pick('shape', '모양', 'Shape', ['', 'default', ...[1, 2, 3, 4, 5, 6, 7].map((n) => 'crosshair' + n)], { pics: true }), bar('scale', '크기', 'Size', 16, 48, 1), ...rgb()],
  css: [pick('color', '색', 'Color', [[0, '초록', 'Green'], [1, '빨강', 'Red'], [2, '파랑', 'Blue'], [3, '노랑', 'Yellow'], [4, '하늘', 'Cyan'], [5, '직접', 'Custom']]), ...rgb((o) => o.color === 5), bar('size', '길이', 'Length', 0, 20, 0.5), bar('thick', '두께', 'Thickness', 0.5, 6, 0.5), box('blend', '반투명', 'Translucent'), bar('alpha', '투명도', 'Alpha', 0, 255, 1, { when: (o) => o.blend }), box('dynamic', '움직이고 쏠 때 벌어지기', 'Opens up when moving and shooting', { gun: true }), box('dot', '가운데 점', 'Center dot'),
    box('outline', '검은 외곽선 (원작에 없음)', 'Black outline (not in the game)'), bar('gap', '간격', 'Gap', -5, 15, 1, { more: true })],
  csgo: [pick('style', '스타일', 'Style', [[0, '기본', 'Default'], [1, '기본 고정', 'Default static'], [2, '클래식', 'Classic'], [3, '클래식 동적', 'Classic dynamic'], [4, '클래식 고정', 'Classic static']]), box('dot', '가운데 점', 'Center dot', { when: plain }), bar('size', '길이', 'Length', 0, 10, 0.1, { when: plain }), bar('thick', '두께', 'Thickness', 0.1, 6, 0.1, { when: plain }), bar('gap', '간격', 'Gap', -5, 5, 0.1, { when: plain }),
    box('outline', '테두리', 'Outline', { when: plain }), bar('line', '테두리 두께', 'Outline thickness', 0, 3, 0.5, { when: (o) => plain(o) && o.outline }), ...rgb(plain), box('useAlpha', '투명도 쓰기', 'Use alpha', { when: plain }), bar('alpha', '투명도', 'Alpha', 0, 255, 1, { when: (o) => plain(o) && o.useAlpha }), box('t', 'T자 모양 (위쪽 선 없음)', 'T style (no line at the top)', { when: plain }),
    bar('fixed', '고정 간격', 'Fixed gap', -10, 10, 0.1, { when: (o) => o.style === 1 }), box('byGun', '무기별 간격', 'Gap by weapon', { gun: true }), bar('splitDist', '갈라지는 거리', 'Split distance', 0, 16, 1, { when: split, gun: true }), bar('splitIn', '안쪽 투명도', 'Inner split alpha', 0, 1, 0.1, { when: split, gun: true }), bar('splitOut', '바깥쪽 투명도', 'Outer split alpha', 0.3, 1, 0.1, { when: split, gun: true }), bar('splitRatio', '갈라지는 비율', 'Split size ratio', 0, 1, 0.1, { when: split, gun: true })],
};
export const USUAL = { tf: { shape: '', scale: 32, r: 200, g: 200, b: 200 }, css: { color: 0, r: 50, g: 250, b: 50, blend: true, alpha: 200, dynamic: true, dot: false, outline: false, size: 5, thick: 1, gap: 0 },
  csgo: { style: 2, dot: true, size: 5, thick: 0.5, gap: 1, outline: true, line: 1, color: 5, r: 50, g: 250, b: 50, useAlpha: true, alpha: 200, t: false, fixed: 3, byGun: false, splitDist: 7, splitIn: 1, splitOut: 0.5, splitRatio: 0.3 } };
export const usual = (game, own) => ({ ...USUAL[game], ...own });
const CSS_COLORS = [[50, 250, 50], [250, 50, 50], [50, 50, 250], [250, 250, 50], [50, 250, 250]], GO_COLORS = [[250, 50, 50], [50, 250, 50], [250, 250, 50], [50, 50, 250], [50, 250, 250]];
// ---- CS:GO's share codes: 18 bytes as a number written with 57 letters, the last digit first (the layout: github.com/akiver/csgo-sharecode, MIT)
const LETTERS = 'ABCDEFGHJKLMNOPQRSTUVWXYZabcdefhijkmnopqrstuvwxyz23456789';
export function toCode(o) {
  const n = (x, k = 10) => Math.round(x * k) & 255, b = [0, 1, n(o.gap), n(o.line, 2), o.r, o.g, o.b, o.alpha, Math.min(7, Math.round(o.splitDist)), n(o.fixed), (o.color & 7) | (o.outline ? 8 : 0) | (Math.round(o.splitIn * 10) << 4), Math.round(o.splitOut * 10) | (Math.round(o.splitRatio * 10) << 4), n(o.thick), (o.style << 1) | (o.dot ? 16 : 0) | (o.byGun ? 32 : 0) | (o.useAlpha ? 64 : 0) | (o.t ? 128 : 0), n(o.size), 0, 0, 0];
  b[0] = b.reduce((a, x) => a + x, 0) & 255; let v = b.reduce((a, x) => a * 256n + BigInt(x), 0n), s = ''; for (let i = 0; i < 25; i++) { s += LETTERS[Number(v % 57n)]; v /= 57n; } return 'CSGO-' + s.match(/.{5}/g).join('-');
}
/** -> what it sets, or null: not a code, or one of CS2's newer kinds, which count in pixels */
export function fromCode(text) {
  const s = String(text).trim().replace(/^CSGO-?/, '').replace(/-/g, ''); if (s.length !== 25 || [...s].some((c) => !LETTERS.includes(c))) return null; let v = [...s].reverse().reduce((a, c) => a * 57n + BigInt(LETTERS.indexOf(c)), 0n); const b = []; for (let i = 0; i < 18; i++) { b.unshift(Number(v & 255n)); v >>= 8n; }
  if (v || b[1] !== 1 || b[0] !== (b.slice(1).reduce((a, x) => a + x, 0) & 255)) return null; const i8 = (x) => (x << 24) >> 24, style = (b[13] & 15) >> 1, color = b[10] & 7, [r, g, bl] = GO_COLORS[color] || b.slice(4, 7);
  const o = { gap: i8(b[2]) / 10, line: b[3] / 2, color: 5, r, g, b: bl, alpha: b[7], splitDist: b[8] & 7, fixed: i8(b[9]) / 10, outline: !!(b[10] & 8), splitIn: (b[10] >> 4) / 10, splitOut: (b[11] & 15) / 10, splitRatio: (b[11] >> 4) / 10, thick: b[12] / 10, dot: !!(b[13] & 16), byGun: !!(b[13] & 32), useAlpha: !!(b[13] & 64), t: !!(b[13] & 128), style: Math.min(4, style), size: b[14] / 10 };
  for (const f of FIELDS.csgo) if (f.kind === 'range') o[f.k] = Math.max(f.min, Math.min(f.max, o[f.k])); return o;
}
// ---------------------------------------------------------------- the lines of Counter-Strike's: [x, y, width, height, how solid] from the middle, in the screen's own pixels
/** CS:S. Its code is closed: at 5, 1 and 0 as measured before (5 of 640 across, 1 of 480 down, the knife's 7 on a screen 1200 high) */
export function cssLines(o, w, h, wide = 0) {
  const t = Math.max(1, Math.floor(h / 480 * o.thick)), m = Math.floor(t / 2), len = Math.round(o.size * Math.min(w, h * 16 / 9) / 640), gap = Math.max(0, (wide || Math.max(1, Math.ceil(7 * h / 1200))) + Math.round(o.gap)), a = o.blend ? o.alpha / 255 : 1;
  const l = o.size > 0 ? [[-gap - len, -m, len, t, a], [gap + t - 2 * m, -m, len, t, a], [-m, -gap - len, t, len, a], [-m, gap + t - 2 * m, t, len, a]] : []; if (o.dot) l.push([-m, -m, t, t, a]); return l;
}
/** CS:GO. The sizes were read off a picture of the game 1440 high; the names of its settings say the rest. spread: how far off the shots stray now, in pixels; own: the weapon's own gap */
export function goLines(o, h, spread = 0, own = 4) {
  const k = h / 480, a = o.useAlpha ? o.alpha / 255 : 200 / 255, base = o.byGun ? own : 4, out = []; let len = Math.round(o.size * k), t = Math.max(1, Math.round(o.thick * k));
  const m = Math.floor(t / 2), four = (from, n, al) => { if (n <= 0) return; out.push([-from - m - n, -m, n, t, al], [from - m + t, -m, n, t, al], [-m, from - m + t, t, n, al]); if (!o.t) out.push([-m, -from - m - n, t, n, al]); }, off = (x) => Math.round(x + o.gap);
  if (o.style < 2) { // the default ones: thin marks eight long that fade towards the middle, theirs seven off it (crosshairpip2.png, crosshair.css), and a dot
    const u = Math.max(1, Math.round(h / 1080)), d = 3 * u + Math.round(o.style ? o.fixed * u - 3 * u : Math.max(0, spread - 4)); for (const [x, y] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) for (const [from, n, al] of [[0, 1, 0.38], [1, 1, 0.6], [2, 6, 1]]) { const p = d + from * u, q = n * u; out.push([x < 0 ? -p - q : x > 0 ? p : 0, y < 0 ? -p - q : y > 0 ? p : 0, x ? q : u, y ? q : u, al]); } out.push([0, 0, u, u, 1]); return out;
  }
  const at = Math.max(base, spread); if (o.style === 4) four(off(base), len, a); else if (o.style === 3 || at <= base + o.splitDist) four(off(at), len, a);
  else { const far = Math.round(len * o.splitRatio), near = len - far; four(off(base + o.splitDist), near, a * o.splitIn); four(off(at) + near, far, a * o.splitOut); }
  if (o.dot) out.push([-m, -m, t, t, a]); return out;
}
/** both, on a canvas just large enough. what: { w, h: the page's; dpr; wide: CS:S's gap now, spread, own: as above } */
export function drawCs(canvas, game, o, { w, h, dpr = 1, wide = 0, spread = 0, own = 4 }) {
  const go = game === 'csgo', u = go ? 1 / dpr : 1, l = (go ? goLines(o, Math.round(h * dpr), spread, own) : cssLines(o, w, h, wide)).map((r) => [...r.slice(0, 4).map((x) => x * u), r[4]]), line = !o.outline ? 0 : !go ? 1 : o.style > 1 ? o.line * u : 0, half = Math.ceil(Math.max(1, ...l.map((r) => Math.max(-r[0], -r[1], r[0] + r[2], r[1] + r[3]))) + line) + 1, g = canvas.getContext('2d');
  canvas.width = canvas.height = Math.round(half * 2 * dpr); canvas.style.width = canvas.style.height = half * 2 + 'px'; g.scale(dpr, dpr); const c = go ? o.style < 2 ? [130, 177, 22] : GO_COLORS[o.color] || [o.r, o.g, o.b] : CSS_COLORS[o.color] || [o.r, o.g, o.b];
  if (line) for (const [x, y, a, b, al] of l) { g.fillStyle = `rgba(0,0,0,${al})`; g.fillRect(half + x - line, half + y - line, a + 2 * line, line); g.fillRect(half + x - line, half + y + b, a + 2 * line, line); g.fillRect(half + x - line, half + y, line, b); g.fillRect(half + x + a, half + y, line, b); }
  for (const [x, y, a, b, al] of l) { g.fillStyle = `rgba(${c.join()},${al})`; g.fillRect(half + x, half + y, a, b); }
}
