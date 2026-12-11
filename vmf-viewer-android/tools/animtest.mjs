// model animation (anim.js): skeleton math and a real animated model
// usage: node animtest.mjs <folder with tf2_misc_dir.vpk + tf2_misc_007.vpk> [model, default props_gameplay/door_slide_large_dynamic]
import { openVpks } from '../assets/web/vpk.js';
import { parseModel } from '../assets/web/mdl.js';
import { poseAt, skinMesh, findSeq, seqDuration } from '../assets/web/anim.js';
import fs from 'fs';
import path from 'path';
const dir = process.argv[2], name = process.argv[3] || 'props_gameplay/door_slide_large_dynamic';
const vfs = await openVpks(fs.readdirSync(dir).filter((n) => n.endsWith('.vpk')).map((n) => ({ name: n, file: new Blob([fs.readFileSync(path.join(dir, n))]) })));
const base = 'models/' + name;
const m = parseModel(await vfs.get(base + '.mdl').read(), await vfs.get(base + '.vvd').read(), await vfs.get(base + '.dx90.vtx').read());
const a = m.anim;
const res = { bones: a.bones.length, seqs: a.seqs.map((s) => `${s.name} ${s.frames}f${s.loop ? ' loop' : ''}${s.data ? '' : ' (no data)'}`) };
// the rest pose must skin every vertex to where it already is
const P = poseAt({ ...a, seqs: [{ data: null }] }, 0, 0);
res.restIdentityError = Math.max(...a.bones.flatMap((_, b) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0].map((v, k) => Math.abs(P[b * 12 + k] - v)))).toFixed(5);
const box = (si, t) => {
  const pose = poseAt(a, si, t), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const me of m.meshes) {
    const pos = new Float32Array(me.positions.length);
    if (me.weights) skinMesh(me, pose, pos, new Float32Array(me.normals.length)); else pos.set(me.positions);
    pos.forEach((v, i) => { mn[i % 3] = Math.min(mn[i % 3], v); mx[i % 3] = Math.max(mx[i % 3], v); });
  }
  return mx.map((v, k) => Math.round(v - mn[k])).join('x');
};
res.idleSize = box(findSeq(a, 'idle'), 0);
res.openDuration = seqDuration(a, findSeq(a, 'open')).toFixed(2);
console.log(JSON.stringify(res, null, 1));
