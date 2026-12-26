// Floor-material footsteps, read from the game's own scripts (nothing of the game is shipped with the viewer):
// scripts/surfaceproperties*.txt says which sound each floor material makes (stepleft / stepright, with "base"
// inheritance), scripts/game_sounds_footsteps.txt says which wav files and pitch range each sound is.
import { parseKeyValues } from './vmf.js';

export const SURF_MANIFEST = 'scripts/surfaceproperties_manifest.txt';
// footstep sounds; a few materials (glass, rubber, ...) keep theirs with the physics sounds
export const STEP_SOUNDS = ['scripts/game_sounds_footsteps.txt', 'scripts/game_sounds_physics.txt'];
// used when the scripts are not there (only the sound VPK linked): every floor sounds like dirt, as before
const FALLBACK = { left: ['dirt1.wav', 'dirt3.wav'], right: ['dirt2.wav', 'dirt4.wav'] };

const wavePath = (w) => 'sound/' + w.replace(/^[*#@<>^)}$!?&~]+/, '').toLowerCase().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/{2,}/g, '/');
function pitchRange(p) {
  if (!p) return [100, 100];
  const named = { pitch_norm: 100, pitch_low: 95, pitch_high: 120 };
  const v = String(p).toLowerCase().split(',').map((x) => (x.trim() in named ? named[x.trim()] : Number(x)));
  if (!v.every(Number.isFinite)) return [100, 100];
  return [v[0], v.length > 1 ? v[1] : v[0]];
}

// CS:GO: how loud, from the script's volume, the sums of its sound operators (scripts/sound_operator_stacks.txt) and its mixer table
// (scripts/soundmixers.txt), on the scale of the other sounds (ambient.js goMix): one's own steps 0.13, what goes as physics (landings) 0.8
const range = (v) => { const a = String(v ?? 1).split(',').map(Number); return a.every(Number.isFinite) ? [a[0], a[1] ?? a[0]] : [1, 1]; };
function goGain(node) {
  const up = (node.children.find((c) => c.name === 'operator_stacks') || { children: [] }).children.find((c) => c.name === 'update_stack');
  const steps = !up || !/physics/i.test(up.kv.import_stack || ''), more = up && up.children.find((c) => c.name === 'volume_accumulate'), k = more ? more.kv : {};
  const f = (steps ? Number(k.input1 ?? 0.8) * 0.13 : Number(k.input7 ?? 1) * 0.8) / 0.72; return range(node.kv.volume).map((v) => v * f);
}

/**
 * Build the footstep table. readText(path) -> Promise<string|null> reads a game file.
 * Returns { sound(surf, side) -> {waves: string[], pitch: [lo, hi]} | null, files: every script and wav it may use }
 */
export async function loadStepTable(readText) {
  const files = [];
  const read = async (p) => { const t = await readText(p).catch(() => null); if (t) files.push(p); return t; };
  // surface properties: the manifest's files in order, a later definition overriding an earlier one key by key
  const props = new Map();
  const manifest = await read(SURF_MANIFEST);
  const list = manifest ? (parseKeyValues(manifest).children[0] || { pairs: [] }).pairs.filter(([k]) => k.toLowerCase() === 'file').map(([, v]) => v.toLowerCase().replace(/\\/g, '/'))
    : ['scripts/surfaceproperties.txt'];
  for (const f of list) {
    const txt = await read(f);
    if (!txt) continue;
    for (const node of parseKeyValues(txt).children) props.set(node.name, Object.assign(props.get(node.name) || {}, node.kv));
  }
  const prop = (surf, key) => {
    for (let s = surf, n = 0; s && n < 16; n++) {
      const p = props.get(s);
      if (!p) break;
      if (p[key]) return p[key].toLowerCase();
      s = p.base && p.base.toLowerCase();
    }
    return null;
  };
  // sound entries: their waves (a single "wave" or a "rndwave" list) and pitch
  const sounds = new Map();
  for (const f of STEP_SOUNDS) {
    const txt = await read(f);
    if (txt) for (const node of parseKeyValues(txt).children) {
      if (sounds.has(node.name) || !/\.step(left|right)$/.test(node.name)) continue; // the first definition wins
      const waves = node.pairs.filter(([k]) => k.toLowerCase() === 'wave').map(([, v]) => v);
      for (const c of node.children) if (c.name === 'rndwave') waves.push(...c.pairs.filter(([k]) => k.toLowerCase() === 'wave').map(([, v]) => v));
      if (waves.length) sounds.set(node.name, { waves: waves.map(wavePath), pitch: pitchRange(node.kv.pitch), ...(/^(ct|t|land)_/.test(node.name) ? { gain: goGain(node) } : {}) });
    }
  }
  const ok = props.size && sounds.size;
  const fallback = { left: { waves: FALLBACK.left.map((w) => 'sound/player/footsteps/' + w), pitch: [100, 100] },
    right: { waves: FALLBACK.right.map((w) => 'sound/player/footsteps/' + w), pitch: [100, 100] } };
  // CS:GO's floors name Concrete.StepLeft, its sounds are CT_Concrete.StepLeft, T_Concrete.StepLeft and, for a landing, Land_Concrete.StepLeft
  // (only the left one); a floor without one of these makes the default floor's
  const sided = sounds.has('ct_default.stepleft');
  // Source: step side 1 plays stepleft, 0 stepright. who: CS:GO's 'ct_', 't_' or 'land_'
  const sound = (surf, side, who = 'ct_') => {
    if (!ok) return side ? fallback.left : fallback.right;
    if (sided) {
      const k = side || who === 'land_' ? 'stepleft' : 'stepright', at = (s) => { const n = prop(s, k); return n && sounds.get(who + n); };
      return at(surf || 'default') || at('default') || null;
    }
    const key = side ? 'stepleft' : 'stepright';
    const name = prop(surf || 'default', key) || prop('default', key);
    return (name && sounds.get(name)) || sounds.get(prop('default', key)) || null;
  };
  const waves = new Set();
  if (ok) for (const s of sounds.values()) for (const w of s.waves) waves.add(w);
  for (const s of [fallback.left, fallback.right]) for (const w of s.waves) waves.add(w);
  // the last resort when a floor's own sounds are not there (tf linked without hl2, whose VPKs hold most of them):
  // TF2 keeps its own dirt steps
  const last = (side) => (side ? fallback.left : fallback.right);
  return { sound, last, sided, scripted: !!ok, files: files.concat([...waves]) };
}
