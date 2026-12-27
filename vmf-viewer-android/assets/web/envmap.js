// $envmap: shiny materials mirror the pictures of the surroundings that are baked into the map (env_cubemap). The rules are the shaders'
// of the public SDK: lightmappedgeneric_ps2_3_x.h, vertexlit_and_unlit_generic(_bump)_ps2x.fxc, skin_ps20b.fxc and their helpers.
const num = (v, d) => (v !== undefined && Number.isFinite(parseFloat(v)) ? parseFloat(v) : d), on = (v) => Number(v) > 0;
const vec = (v, d) => { const n = String(v ?? '').replace(/[{}[\]"]/g, ' ').trim().split(/[\s,]+/).map(Number); if (v === undefined || !Number.isFinite(n[0])) return d; const c = n.length < 3 ? [n[0], n[0], n[0]] : n.slice(0, 3); return c.every(Number.isFinite) ? (/\{/.test(v) ? c.map((x) => x / 255) : c) : d; };
const KEYS = /^\$(envmap|envmaptint|envmapmask|envmapcontrast|envmapsaturation|envmapfresnel|envmapsphere|fresnelreflection|envmaplightscale|envmaplightscaleminmax|envmapfresnelminmaxexp|basealphaenvmapmaskminmaxexp|normalmapalphaenvmapmask|basealphaenvmapmask|basetexturenoenvmap|basetexture2noenvmap|bumpmap|bumpmap2|blendmodulatetexture|ssbump|phong|basemapalphaphongmask|invertphongmask|phongfresnelranges|lightwarptexture|selfillum)$/;
export const envKeys = (kv) => Object.fromEntries(Object.entries(kv).filter(([k]) => KEYS.test(k)));
// where the shine comes from: everywhere, a picture's colours, the normal map's alpha, one minus the texture's alpha, the texture's alpha, one minus the normal map's
export const MASK = { NONE: 0, PICTURE: 1, NORMAL: 2, BASE_INV: 3, BASE: 4, NORMAL_INV: 5, BASE_CURVE: 6 };
/** a material's settings (envKeys) and shader -> how it reflects, or null. cube: 'env_cubemap' (the nearest one, models only) or a path */
export function envOf(kv, shader, norm, go = false) {
  const lightmapped = shader === 'lightmappedgeneric' || shader === 'worldvertextransition', cube = kv.$envmap ? norm(kv.$envmap) : null;
  if (!cube || (on(kv.$envmapsphere) && !lightmapped) || !(lightmapped || shader === 'vertexlitgeneric' || shader === 'unlitgeneric')) return null;
  if (lightmapped && cube === 'env_cubemap') return null; // the game ignores it on brushes too, until the map is built
  const bump = shader !== 'unlitgeneric' && kv.$bumpmap ? norm(kv.$bumpmap) : null, tint = vec(kv.$envmaptint, [1, 1, 1]);
  const e = { cube, bump, bump2: bump && shader === 'worldvertextransition' && kv.$bumpmap2 ? norm(kv.$bumpmap2) : null, mixes: !!kv.$blendmodulatetexture && !on(kv.$basetexture2noenvmap), ss: on(kv.$ssbump), picture: null, mask: MASK.NONE, tint, contrast: num(kv.$envmapcontrast, 0), saturation: num(kv.$envmapsaturation, 1), fresnel: 1, ranges: null };
  if (shader === 'vertexlitgeneric' && on(kv.$phong) && (kv.$lightwarptexture || Number(kv.$basemapalphaphongmask) === 1 || bump)) { // the skin shader
    const own = on(kv.$normalmapalphaenvmapmask) && Number(kv.$basemapalphaphongmask) !== 1 && bump, inv = on(kv.$invertphongmask);
    e.mask = own ? (inv ? MASK.NORMAL_INV : MASK.NORMAL) : inv ? MASK.BASE_INV : MASK.BASE;
    if (num(kv.$envmapfresnel, 0)) e.ranges = [...vec(kv.$phongfresnelranges, [0, 0.5, 1]), num(kv.$envmapfresnel, 0)];
    e.contrast = 0; e.saturation = 1; e.phong = true;
    return e;
  }
  if (!lightmapped) e.tint = tint.map((x) => Math.max(0, x) ** 2.2);
  else e.fresnel = num(kv.$fresnelreflection, 1);
  if (lightmapped && go && num(kv.$envmaplightscale, 0) > 0) { // CS:GO: less of it where little light falls
    // With [0 1] this is the rule of the public Alien Swarm shader. CS:GO's own code for the two numbers is not public: taken as how strong it is in
    // the dark and in full light, which gives the game's picture of Nuke's floors; as limits of the light they stay wet.
    const r = String(kv.$envmaplightscaleminmax ?? '').replace(/[[\]{}"]/g, ' ').trim().split(/[\s,]+/).map(Number), ok = r.length > 1 && r.every(Number.isFinite);
    e.light = [Math.min(1, num(kv.$envmaplightscale, 0)), ...(ok ? r.slice(0, 2) : [0, 1])];
  }
  if (bump && lightmapped && on(kv.$basetexturenoenvmap)) return null;
  // two textures mixed: the bumps mix too, and with a $blendmodulatetexture also where they shine
  if (on(kv.$normalmapalphaenvmapmask) && bump) e.mask = MASK.NORMAL;
  else if (kv.$envmapmask && !bump) { e.mask = MASK.PICTURE; e.picture = norm(kv.$envmapmask); }
  else if (on(kv.$basealphaenvmapmask) && !bump && !on(kv.$selfillum)) e.mask = MASK.BASE_INV;
  if (go && !lightmapped) { // the newer vertexlit_and_unlit_generic_ps2x.fxc (public in the Alien Swarm SDK): less of it seen from the front, and a curve over the texture's alpha
    const three = (v, d) => { const n = String(v ?? '').replace(/[[\]{}"]/g, ' ').trim().split(/[\s,]+/).map(Number); return n.length > 2 && n.every(Number.isFinite) ? n.slice(0, 3) : d; };
    if (num(kv.$envmaplightscale, 0) > 0) { const n = String(kv.$envmaplightscaleminmax ?? '').replace(/[[\]{}"]/g, ' ').trim().split(/[\s,]+/).map(Number), ok = n.length > 1 && n.every(Number.isFinite); e.light = [Math.min(1, num(kv.$envmaplightscale, 0)), ...(ok ? n.slice(0, 2) : [0, 1])]; }
    if (num(kv.$envmapfresnel, 0) > 0) { e.edge = three(kv.$envmapfresnelminmaxexp, [0, 1, 2]); e.contrast = 0; e.saturation = 1; }
    if (e.mask === MASK.BASE_INV && kv.$basealphaenvmapmaskminmaxexp) { e.mask = MASK.BASE_CURVE; e.curve = three(kv.$basealphaenvmapmaskminmaxexp, [1, 0, 1]); }
  }
  return e;
}
/** cube maps by where they stand: the nearest to a point */
export function nearestCube(list, p) {
  let best = -1, bd = Infinity;
  list.forEach((c, i) => { const d = (c.at[0] - p[0]) ** 2 + (c.at[1] - p[1]) ** 2 + (c.at[2] - p[2]) ** 2; if (d < bd) { bd = d; best = i; } });
  return best;
}
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
const half = (x) => { f32[0] = x; const e = (u32[0] >> 23) - 112; return x <= 0 || e <= 0 ? 0 : Math.min(0x7bff, (e << 10) | (u32[0] >> 13 & 0x3ff)); };
const LINEAR = Uint16Array.from({ length: 256 }, (_, i) => half((i / 255) ** 2.2));
/** a decoded 8-bit face as linear half floats, what the high range ones are already */
export const halfFace = (rgba) => Uint16Array.from(rgba, (x) => LINEAR[x]);

export const ENV_VERTEX = `
  #ifdef ENVMAP
  varying vec3 vWorld; varying vec3 vWN;
  #endif`;
export const ENV_VERTEX_MAIN = `
    #ifdef ENVMAP
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz; vWN = mat3(modelMatrix) * normal;
    #endif`;
export const ENV_FRAGMENT = `
  #ifdef ENVMAP
  #ifdef ENVTABLE
  // many materials that mirror, drawn at once: what they are is in a row of a table (app.js envRow), their textures in layers
  uniform highp sampler2DArray envNormals; uniform highp sampler2DArray envPictures; uniform highp sampler2DArray envCubes; uniform float envLevels; // six layers a cube map, in the order of its sides
  int envBump, envMask; vec3 envTint, envEdge, envCurve, envLight; float envContrast, envSaturation, envFresnel; vec4 envRanges; vec4 envFirst; float envFrom;
  void envRow() {
    int r = int(vLayer + 0.5); envFirst = texelFetch(envTable, ivec2(0, r), 0); vec4 b = texelFetch(envTable, ivec2(1, r), 0);
    envBump = int(envFirst.w + 0.5); envMask = int(b.x + 0.5); envContrast = b.y; envSaturation = b.z; envFresnel = b.w;
    { vec4 q = texelFetch(envTable, ivec2(2, r), 0); envTint = q.xyz; envFrom = q.w; } envRanges = texelFetch(envTable, ivec2(3, r), 0); envEdge = texelFetch(envTable, ivec2(4, r), 0).xyz; envCurve = texelFetch(envTable, ivec2(5, r), 0).xyz; envLight = texelFetch(envTable, ivec2(6, r), 0).xyz;
  }
  // A cube map read out of layers as the card reads one: which side, how far across it, and over an edge into the side next to it
  vec4 cubeSide(vec3 r) { // across, down, the longest part, the side
    vec3 a = abs(r);
    if (a.x >= a.y && a.x >= a.z) return r.x > 0.0 ? vec4(-r.z, -r.y, a.x, 0.0) : vec4(r.z, -r.y, a.x, 1.0);
    if (a.y >= a.z) return r.y > 0.0 ? vec4(r.x, r.z, a.y, 2.0) : vec4(r.x, -r.z, a.y, 3.0);
    return r.z > 0.0 ? vec4(r.x, -r.y, a.z, 4.0) : vec4(-r.x, -r.y, a.z, 5.0);
  }
  vec3 cubeWay(float side, vec2 p) {
    return side < 0.5 ? vec3(1.0, -p.y, -p.x) : side < 1.5 ? vec3(-1.0, -p.y, p.x) : side < 2.5 ? vec3(p.x, 1.0, p.y) : side < 3.5 ? vec3(p.x, -1.0, -p.y) : side < 4.5 ? vec3(p.x, -p.y, 1.0) : vec3(-p.x, -p.y, -1.0);
  }
  vec3 cubeDot(float side, ivec2 at, int n, int level) { // one dot, which may lie one past an edge (not past two)
    if (at.x >= 0 && at.y >= 0 && at.x < n && at.y < n) return texelFetch(envCubes, ivec3(at, int(envFrom + side + 0.5)), level).rgb;
    vec2 p = clamp((vec2(at) + 0.5) / float(n) * 2.0 - 1.0, -1.0005, 1.0005); vec4 q = cubeSide(cubeWay(side, p));
    return texelFetch(envCubes, ivec3(clamp(ivec2((q.xy / q.z * 0.5 + 0.5) * float(n)), 0, n - 1), int(envFrom + q.w + 0.5)), level).rgb;
  }
  vec3 cubeLevel(vec4 q, float level) {
    int l = int(level + 0.5), n = textureSize(envCubes, l).x; vec2 uv = q.xy / q.z * 0.5 + 0.5, p = uv * float(n) - 0.5, f = floor(p); ivec2 i = ivec2(f);
    if (i.x >= 0 && i.y >= 0 && i.x + 1 < n && i.y + 1 < n) return textureLod(envCubes, vec3(uv, envFrom + q.w), level).rgb;
    f = p - f; bool x0 = i.x < 0, x1 = i.x + 1 >= n, y0 = i.y < 0, y1 = i.y + 1 >= n; vec3 a = vec3(0.0), b = a, c = a, d = a;
    if (!(x0 && y0)) a = cubeDot(q.w, i, n, l); if (!(x1 && y0)) b = cubeDot(q.w, i + ivec2(1, 0), n, l); if (!(x0 && y1)) c = cubeDot(q.w, i + ivec2(0, 1), n, l); if (!(x1 && y1)) d = cubeDot(q.w, i + ivec2(1, 1), n, l);
    if (x0 && y0) a = (b + c + d) / 3.0; if (x1 && y0) b = (a + c + d) / 3.0; if (x0 && y1) c = (a + b + d) / 3.0; if (x1 && y1) d = (a + b + c) / 3.0; // three sides meet: there is no fourth dot
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  vec3 cubeAt(vec3 r) {
    vec4 q = cubeSide(r); vec3 dx = dFdx(r), dy = dFdy(r); float level = 0.0;
    if (envLevels > 0.5) { // the ways the neighbours look, on this side
      vec3 s = q.w < 1.5 ? vec3(q.w < 0.5 ? -1.0 : 1.0, -1.0, q.w < 0.5 ? 1.0 : -1.0) : q.w < 3.5 ? vec3(1.0, q.w < 2.5 ? 1.0 : -1.0, q.w < 2.5 ? 1.0 : -1.0) : vec3(q.w < 4.5 ? 1.0 : -1.0, -1.0, q.w < 4.5 ? 1.0 : -1.0);
      vec3 gx = (q.w < 1.5 ? dx.zyx : q.w < 3.5 ? dx.xzy : dx) * s, gy = (q.w < 1.5 ? dy.zyx : q.w < 3.5 ? dy.xzy : dy) * s;
      vec2 ux = (gx.xy * q.z - q.xy * gx.z) / (q.z * q.z), uy = (gy.xy * q.z - q.xy * gy.z) / (q.z * q.z);
      level = clamp(0.5 * log2(max(max(dot(ux, ux), dot(uy, uy)), 1e-12)) + log2(float(textureSize(envCubes, 0).x) * 0.5), 0.0, envLevels);
    }
    float l = floor(level), k = level - l; vec3 c = cubeLevel(q, l); return k > 0.0 ? mix(c, cubeLevel(q, min(l + 1.0, envLevels)), k) : c;
  }
  #define normalAt(at) texture(envNormals, vec3(at, envFirst.y))
  #define pictureAt(at) texture(envPictures, vec3(at, envFirst.z))
  #else
  uniform samplerCube envCube;
  vec3 cubeAt(vec3 r) { return textureCube(envCube, r).rgb; }
  uniform sampler2D envNormal; uniform sampler2D envPicture;
  uniform int envBump; uniform int envMask; // envBump: 1 normal map, 2 self-shadowed one
  uniform sampler2D envNormal2; uniform int envBump2; // the second texture's: 1 its bumps, 2 its shine as well
  #define normalAt(at) texture2D(envNormal, at)
  #define pictureAt(at) texture2D(envPicture, at)
  uniform vec3 envTint; uniform float envContrast; uniform float envSaturation; uniform float envFresnel; uniform vec4 envRanges; uniform vec3 envEdge; uniform vec3 envCurve; uniform vec3 envLight; // envLight: $envmaplightscale, its min and max
  #endif
  varying vec3 vWorld; varying vec3 vWN;
  vec3 mirrored(vec2 uv, float baseA, float blend, vec3 light) {
    #ifdef ENVTABLE
    envRow();
    #endif
    vec3 n = normalize(vWN), eye = normalize(cameraPosition - vWorld);
    if (!gl_FrontFacing) n = -n;
    vec4 b = vec4(0.5, 0.5, 1.0, 1.0);
    if (envBump > 0) {
      b = normalAt(uv);
      #ifndef ENVTABLE
      if (envBump2 > 0) { vec4 b2 = texture2D(envNormal2, uv); b = vec4(mix(b.rgb, b2.rgb, blend), envBump2 == 2 ? mix(b.a, b2.a, blend) : b.a); }
      #endif
      vec3 t = envBump == 2 ? b.r * vec3(0.81649658, 0.0, 0.57735027) + b.g * vec3(-0.40824829, 0.70710678, 0.57735027) + b.b * vec3(-0.40824829, -0.70710678, 0.57735027) : b.rgb * 2.0 - 1.0;
      // the texture's directions on the surface, from how it and the place change from pixel to pixel
      vec3 px = dFdx(vWorld), py = dFdy(vWorld); vec2 ux = dFdx(uv), uy = dFdy(uv);
      vec3 a = cross(py, n), c = cross(n, px), T = a * ux.x + c * uy.x, B = a * ux.y + c * uy.y;
      float s = max(dot(T, T), dot(B, B));
      if (s > 0.0) n = normalize(mat3(T / max(length(T), 1e-9), B / max(length(B), 1e-9), n) * t);
    }
    vec3 c = cubeAt(2.0 * dot(n, eye) * n - eye);
    if (envLight.x > 0.0) c *= mix(vec3(1.0), mix(vec3(envLight.y), vec3(envLight.z), smoothstep(0.0, 1.0, light)), envLight.x);
    if (envMask == 1) c *= pictureAt(uv).rgb;
    else if (envMask == 2) c *= b.a;
    else if (envMask == 3) c *= 1.0 - baseA;
    else if (envMask == 4) c *= baseA;
    else if (envMask == 5) c *= 1.0 - b.a;
    else if (envMask == 6) c *= clamp((envCurve.y - envCurve.x) * pow(baseA, envCurve.z) + envCurve.x, 0.0, 1.0);
    c *= envTint;
    c = mix(c, c * c, envContrast);
    c = max(mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, envSaturation), vec3(0.0));
    float f = clamp(1.0 - dot(n, eye), 0.0, 1.0);
    if (envEdge.z > 0.0) c *= (envEdge.y - envEdge.x) * pow(f, envEdge.z) + envEdge.x;
    if (envFresnel != 1.0) c *= mix(envFresnel, 1.0, pow(f, 5.0));
    if (envRanges.w > 0.0) { f *= f; c *= mix(1.0, f > 0.5 ? mix(envRanges.y, envRanges.z, f * 2.0 - 1.0) : mix(envRanges.x, envRanges.y, f * 2.0), envRanges.w); }
    return c;
  }
  #endif`;
