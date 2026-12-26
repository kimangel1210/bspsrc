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
    if (num(kv.$envmaplightscale, 0) > 0) { const n = String(kv.$envmaplightscaleminmax ?? '').replace(/[[\]{}"]/g, ' ').trim().split(/[\s,]+/).map(Number), ok = n.length > 1 && n.every(Number.isFinite); e.light = [-Math.min(1, num(kv.$envmaplightscale, 0)), ...(ok ? n.slice(0, 2) : [0, 1])]; }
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
  uniform samplerCube envCube; uniform sampler2D envNormal; uniform sampler2D envPicture;
  uniform int envBump; uniform int envMask; // envBump: 1 normal map, 2 self-shadowed one
  uniform sampler2D envNormal2; uniform int envBump2; // the second texture's: 1 its bumps, 2 its shine as well
  uniform vec3 envTint; uniform float envContrast; uniform float envSaturation; uniform float envFresnel; uniform vec4 envRanges; uniform vec3 envEdge; uniform vec3 envCurve; uniform vec3 envLight; // envLight: $envmaplightscale, its min and max
  varying vec3 vWorld; varying vec3 vWN;
  vec3 mirrored(vec2 uv, float baseA, float blend, vec3 light) {
    vec3 n = normalize(vWN), eye = normalize(cameraPosition - vWorld);
    if (!gl_FrontFacing) n = -n;
    vec4 b = vec4(0.5, 0.5, 1.0, 1.0);
    if (envBump > 0) {
      b = texture2D(envNormal, uv);
      if (envBump2 > 0) { vec4 b2 = texture2D(envNormal2, uv); b = vec4(mix(b.rgb, b2.rgb, blend), envBump2 == 2 ? mix(b.a, b2.a, blend) : b.a); }
      vec3 t = envBump == 2 ? b.r * vec3(0.81649658, 0.0, 0.57735027) + b.g * vec3(-0.40824829, 0.70710678, 0.57735027) + b.b * vec3(-0.40824829, -0.70710678, 0.57735027) : b.rgb * 2.0 - 1.0;
      // the texture's directions on the surface, from how it and the place change from pixel to pixel
      vec3 px = dFdx(vWorld), py = dFdy(vWorld); vec2 ux = dFdx(uv), uy = dFdy(uv);
      vec3 a = cross(py, n), c = cross(n, px), T = a * ux.x + c * uy.x, B = a * ux.y + c * uy.y;
      float s = max(dot(T, T), dot(B, B));
      if (s > 0.0) n = normalize(mat3(T / max(length(T), 1e-9), B / max(length(B), 1e-9), n) * t);
    }
    vec3 c = textureCube(envCube, 2.0 * dot(n, eye) * n - eye).rgb;
    if (envLight.x < 0.0) c *= mix(vec3(1.0), smoothstep(vec3(envLight.y), vec3(max(envLight.z, envLight.y + 1e-3)), light), -envLight.x); // models: from none to all of it between the two
    if (envLight.x > 0.0) c *= mix(vec3(1.0), mix(vec3(envLight.y), vec3(envLight.z), clamp(light, 0.0, 1.0)), envLight.x);
    if (envMask == 1) c *= texture2D(envPicture, uv).rgb;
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
