// Builds the Camp footballers from the Meshy sources (rigged GLBs in the private archive, never in git) into public/assets/footballers/:
//   <id>_hi.glb (as generated: close-ups, the start screen on capable devices), <id>_6k.glb (match play), <id>_2k.glb (far), <id>_1k.glb (very far
//   or low-end), all four skinned to the same 24-bone Meshy skeleton, without textures; <id>_base.jpg (1024 px colour, the kit areas reduced to
//   their shading: no maker's marks, no crests), <id>_mask.png (which texel is which garment: R shirt, G shorts, B socks 1 / boots 0.5);
//   anims.glb: each body's locomotion clips from its own rigging (Walk_A, Run_A, …), keyed on the shared bone names.
// Usage (repo root): node scripts/camp/build-footballers.mjs [src=private-archive/meshy-20261209/footballers] [out=public/assets/footballers]
// Needs: @gltf-transform/core, functions, extensions, meshoptimizer, sharp (installed in node_modules).
import fs from 'node:fs';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, prune, dedup } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const [src = 'private-archive/meshy-20261209/footballers', out = 'public/assets/footballers'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const IDS = ['A', 'B', 'C'];
const LODS = [['hi', 0], ['6k', 6000], ['2k', 2200], ['1k', 900]];
const TEX = 1024;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

/** Which garment a bone carries (by the bone that weighs most on a vertex); the hips split by height between shirt and shorts. */
const REGION = { Spine02: 1, Spine01: 1, Spine: 1, LeftShoulder: 1, RightShoulder: 1, LeftArm: 1, RightArm: 1, Hips: 2, LeftUpLeg: 2, RightUpLeg: 2, LeftLeg: 3, RightLeg: 3, LeftFoot: 4, RightFoot: 4, LeftToeBase: 4, RightToeBase: 4 };

const tris = doc => { let t = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) t += p.getIndices().getCount() / 3; return t; };

for (const id of IDS) {
  const doc = await io.read(`${src}/rig_${id}.glb`);
  const root = doc.getRoot(), prim = root.listMeshes()[0].listPrimitives()[0], skin = root.listSkins()[0];
  const joints = skin.listJoints().map(j => j.getName());
  const img = root.listTextures().find(t => t === prim.getMaterial().getBaseColorTexture());
  const { data: px, info } = await sharp(Buffer.from(img.getImage())).resize(TEX, TEX).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  // ---------------------------------------------------------------- texel → region, rasterised from the mesh in UV space
  const P = prim.getAttribute('POSITION').getArray(), UV = prim.getAttribute('TEXCOORD_0').getArray(), I = prim.getIndices().getArray();
  const J = prim.getAttribute('JOINTS_0').getArray(), Wt = prim.getAttribute('WEIGHTS_0').getArray();
  const hipsY = (() => { let y = 0, n = 0; for (let v = 0; v < P.length / 3; v++) { const k = J[v * 4 + argmax4(Wt, v)]; if (joints[k] === 'Hips') { y += P[v * 3 + 1]; n++; } } return y / Math.max(1, n); })();
  const vReg = new Uint8Array(P.length / 3);
  for (let v = 0; v < vReg.length; v++) { const name = joints[J[v * 4 + argmax4(Wt, v)]], r = REGION[name] ?? 0; vReg[v] = name === 'Hips' && P[v * 3 + 1] > hipsY + 4 ? 1 : r; }
  const cand = new Uint8Array(W * H), cover = new Uint8Array(W * H);
  /** The per-vertex value `vv` (the dominant one at each texel), rasterised in UV space like the regions. */
  const rasterBone = vv => { const o = new Uint8Array(W * H); raster((k, a, b, c, l0, l1, l2) => { o[k] = l0 >= l1 && l0 >= l2 ? vv[a] : l1 >= l2 ? vv[b] : vv[c]; }); return o; };
  function raster(fn) {
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      const ax = UV[a * 2] * W, ay = UV[a * 2 + 1] * H, bx = UV[b * 2] * W, by = UV[b * 2 + 1] * H, cx = UV[c * 2] * W, cy = UV[c * 2 + 1] * H;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
      const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(d) < 1e-9) continue;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px_ = x + 0.5, py_ = y + 0.5, l0 = ((by - cy) * (px_ - cx) + (cx - bx) * (py_ - cy)) / d, l1 = ((cy - ay) * (px_ - cx) + (ax - cx) * (py_ - cy)) / d, l2 = 1 - l0 - l1;
        if (l0 < -0.02 || l1 < -0.02 || l2 < -0.02) continue;
        fn(y * W + x, a, b, c, l0, l1, l2);
      }
    }
  }
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const ax = UV[a * 2] * W, ay = UV[a * 2 + 1] * H, bx = UV[b * 2] * W, by = UV[b * 2 + 1] * H, cx = UV[c * 2] * W, cy = UV[c * 2 + 1] * H;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(d) < 1e-9) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px_ = x + 0.5, py_ = y + 0.5, l0 = ((by - cy) * (px_ - cx) + (cx - bx) * (py_ - cy)) / d, l1 = ((cy - ay) * (px_ - cx) + (ax - cx) * (py_ - cy)) / d, l2 = 1 - l0 - l1;
      if (l0 < -0.02 || l1 < -0.02 || l2 < -0.02) continue;
      const k = y * W + x; cover[k] = 1;
      cand[k] = l0 >= l1 && l0 >= l2 ? vReg[a] : l1 >= l2 ? vReg[b] : vReg[c];
    }
  }
  // ---------------------------------------------------------------- the skin's colour (the head's mid tones), each garment's own colour
  const col = k => [px[k * 3], px[k * 3 + 1], px[k * 3 + 2]], lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const headTex = []; for (let k = 0; k < W * H; k++) if (cover[k] && cand[k] === 0) headTex.push(col(k));
  headTex.sort((p, q) => lum(p) - lum(q));
  const skinRef = mean(headTex.slice(Math.floor(headTex.length * 0.45), Math.floor(headTex.length * 0.8)));
  const garment = new Float32Array(W * H), region = new Uint8Array(W * H), main = {}, Lm = {};
  for (const r of [1, 2, 3, 4]) {
    const ks = []; for (let k = 0; k < W * H; k++) if (cand[k] === r) ks.push(k);
    // the garment's colour: the commonest colour among the texels that are not skin-like (a coarse histogram)
    const hist = new Map();
    for (const k of ks) { const c = col(k); if (dist(c, skinRef) < 38) continue; const key = c.map(v => v >> 4).join(','); hist.set(key, (hist.get(key) ?? 0) + 1); }
    const top = [...hist.entries()].sort((p, q) => q[1] - p[1])[0]?.[0]; if (!top) continue;
    const bin = top.split(',').map(Number), near = ks.map(col).filter(c => c.every((v, i) => (v >> 4) === bin[i]));
    main[r] = mean(near); Lm[r] = Math.max(8, lum(main[r]));
    // skin: near the skin's own colour, or (against a garment that is not itself warm-toned) of a skin's warm hue and depth
    const warm = c => c[0] - c[2], mainWarm = warm(main[r]) > 40 && lum(main[r]) > 60;
    for (const k of ks) { const c = col(k); const skinLike = dist(c, skinRef) < Math.min(60, 0.55 * dist(main[r], skinRef)) || (!mainWarm && warm(c) > 16 && c[0] >= c[1] && lum(c) < 150 && dist(c, skinRef) < 90); if (!skinLike) { garment[k] = 1; region[k] = r; } }
  }
  // where two garments meet (the waist, the ankle), the bone's say is only a guess: the texel goes to the garment whose colour it has
  const vBone = new Uint8Array(P.length / 3); for (let v = 0; v < vBone.length; v++) vBone[v] = J[v * 4 + argmax4(Wt, v)];
  // the zones where two garments meet: the trunk and hips (shirt | shorts), the knee (shorts | socks), the ankle and foot (socks | boots)
  const yAt = new Float32Array(W * H); raster((k, a, b, c, l0, l1, l2) => { yAt[k] = l0 * P[a * 3 + 1] + l1 * P[b * 3 + 1] + l2 * P[c * 3 + 1]; });
  const kneeY = hipsY * 0.52, ankleY = hipsY * 0.12, band = hipsY * 0.1;
  const SEAM = (bone, y) => {
    if (bone === 'Hips' || bone === 'Spine02' || bone === 'Spine01') return [1, 2];
    if (bone === 'LeftUpLeg' || bone === 'RightUpLeg') return y < kneeY + band ? [2, 3] : [1, 2];
    if (bone === 'LeftLeg' || bone === 'RightLeg') return y < ankleY + band ? [3, 4] : [2, 3];
    if (/Foot|ToeBase/.test(bone)) return [3, 4];
    return null;
  };
  const boneAt = rasterBone(vBone);
  for (let k = 0; k < W * H; k++) {
    if (!garment[k]) continue; const pair = SEAM(joints[boneAt[k]], yAt[k]); if (!pair || !main[pair[0]] || !main[pair[1]]) continue;
    const c = col(k), d0 = cdist(c, main[pair[0]]), d1 = cdist(c, main[pair[1]]); region[k] = d0 <= d1 ? pair[0] : pair[1];
  }
  // a patch of one garment's colour inside another (a crest, a maker's mark) belongs to the garment around it: small label islands absorbed
  absorbIslands(garment, region, W, H, 2600);
  // skin specks inside a garment (a dark mark on a shirt mistaken for skin) become garment: small non-garment islands surrounded by it
  fillIslands(garment, region, cand, cover, W, H, 220);
  // ---------------------------------------------------------------- decoration (maker's marks, crests, trims): off the garment's colour → filled from the fabric around
  const shade = new Float32Array(W * H), wgt = new Float32Array(W * H), deco = new Uint8Array(W * H);
  for (let k = 0; k < W * H; k++) {
    if (!garment[k]) continue; const r = region[k], c = col(k), m = main[r], L = lum(c) / Lm[r];
    const ch = chroma(c), cm = chroma(m), off = Math.hypot(ch[0] - cm[0], ch[1] - cm[1]) > 0.06 || L < 0.45 || L > 1.75;
    if (off) deco[k] = 1; else { shade[k] = L; wgt[k] = 1; }
  }
  const filled = normConv(shade, wgt, W, H, 14), soft = normConv(shade, wgt, W, H, 1);
  const base = Buffer.from(px), mask = Buffer.alloc(W * H * 3);
  for (let k = 0; k < W * H; k++) {
    if (!garment[k]) continue;
    const s = Math.min(1.9, Math.max(0.3, deco[k] ? filled[k] : soft[k] || filled[k]));
    const g = Math.round(lin2srgb(Math.min(1, s * 0.2158)) * 255);              // the shading as a grey: s = 1 ↔ sRGB 128 (linear 0.2158)
    base[k * 3] = base[k * 3 + 1] = base[k * 3 + 2] = g;
    const r = region[k]; if (r === 1) mask[k * 3] = 255; else if (r === 2) mask[k * 3 + 1] = 255; else mask[k * 3 + 2] = r === 3 ? 255 : 128;
  }
  dilate(mask, cover, W, H, 3); dilate(base, cover, W, H, 3, true);
  await sharp(base, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 86, mozjpeg: true }).toFile(`${out}/${id}_base.jpg`);
  await sharp(mask, { raw: { width: W, height: H, channels: 3 } }).resize(512, 512, { kernel: 'linear' }).png({ compressionLevel: 9 }).toFile(`${out}/${id}_mask.png`);
  const stats = { id, garments: Object.fromEntries(Object.entries(main).map(([r, c]) => [['', 'shirt', 'shorts', 'socks', 'boots'][r], c.map(Math.round)])), skin: skinRef.map(Math.round), decoTexels: deco.reduce((a, b) => a + b, 0) };
  // ---------------------------------------------------------------- the bodies: no textures, no animation; four levels of detail
  for (const a of root.listAnimations()) a.dispose();
  for (const t of root.listTextures()) t.dispose();
  const m = prim.getMaterial(); m.setBaseColorTexture(null).setMetallicRoughnessTexture(null).setNormalTexture(null).setMetallicFactor(0).setRoughnessFactor(0.8).setBaseColorFactor([1, 1, 1, 1]);
  const before = tris(doc);
  for (const [name, target] of LODS) {
    const d = await io.read(`${src}/rig_${id}.glb`);
    for (const a of d.getRoot().listAnimations()) a.dispose();
    for (const t of d.getRoot().listTextures()) t.dispose();
    for (const mm of d.getRoot().listMaterials()) mm.setMetallicFactor(0).setRoughnessFactor(0.8).setBaseColorFactor([1, 1, 1, 1]);
    if (target) await d.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, target / before), error: 0.02, lockBorder: false }));
    await d.transform(prune({ keepLeaves: true, keepAttributes: true }), dedup());
    await io.write(`${out}/${id}_${name}.glb`, d);
    stats[name] = { tris: tris(d), kb: Math.round(fs.statSync(`${out}/${id}_${name}.glb`).size / 1024) };
  }
  console.log(JSON.stringify(stats));
}
// ---------------------------------------------------------------- each body's own locomotion clips (walk, run: Meshy's, fitted to that rig), one file
{
  const anim = await io.read(`${src}/rig_A_running.glb`), ar = anim.getRoot(), buf = ar.listBuffers()[0], nodes = new Map(ar.listNodes().map(n => [n.getName(), n]));
  ar.listAnimations()[0].dispose();
  for (const id of IDS) for (const [kind, file] of [['Run', 'running'], ['Walk', 'walking']]) {
    const sd = await io.read(`${src}/rig_${id}_${file}.glb`), sa = sd.getRoot().listAnimations()[0], na = anim.createAnimation(`${kind}_${id}`);
    for (const ch of sa.listChannels()) {
      const p = ch.getTargetPath(), n = ch.getTargetNode().getName(), tgt = nodes.get(n);
      if (!tgt || p === 'scale' || (p === 'translation' && n !== 'Hips')) continue;       // rotations, and the hips' motion: no bone lengths
      const s = ch.getSampler(), inp = anim.createAccessor().setArray(s.getInput().getArray().slice()).setType('SCALAR').setBuffer(buf), outp = anim.createAccessor().setArray(s.getOutput().getArray().slice()).setType(s.getOutput().getType()).setBuffer(buf);
      const ns = anim.createAnimationSampler().setInput(inp).setOutput(outp).setInterpolation(s.getInterpolation()); na.addSampler(ns).addChannel(anim.createAnimationChannel().setTargetNode(tgt).setTargetPath(p).setSampler(ns));
    }
  }
  for (const m of ar.listMeshes()) m.dispose();
  for (const t of ar.listTextures()) t.dispose();
  await anim.transform(prune({ keepLeaves: true }));
  await io.write(`${out}/anims.glb`, anim);
  console.log('anims', Math.round(fs.statSync(`${out}/anims.glb`).size / 1024), 'KB', ar.listAnimations().map(a => `${a.getName()} ${a.listChannels().length}ch`).join(', '));
}

// ---------------------------------------------------------------- helpers
function argmax4(w, v) { let b = 0; for (let i = 1; i < 4; i++) if (w[v * 4 + i] > w[v * 4 + b]) b = i; return b; }
function mean(cs) { const s = [0, 0, 0]; for (const c of cs) { s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; } return s.map(v => v / Math.max(1, cs.length)); }
function cdist(a, b) { const ca = chroma(a), cb = chroma(b), la = 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2], lb = 0.2126 * b[0] + 0.7152 * b[1] + 0.0722 * b[2]; return Math.hypot((ca[0] - cb[0]) * 600, (ca[1] - cb[1]) * 600, (la - lb) * 0.6); }
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
function chroma(c) { const s = c[0] + c[1] + c[2] + 1; return [c[0] / s, c[1] / s]; }
function lin2srgb(x) { return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055; }
/** Normalised convolution (a box blur of value×weight over one of weight, `r` texels, separable): fills the unweighted texels from their neighbours. */
function normConv(v, w, W, H, r) {
  const a = Float32Array.from(v, (x, i) => x * w[i]), b = Float32Array.from(w), ta = new Float32Array(W * H), tb = new Float32Array(W * H);
  for (const [s, d] of [[a, ta], [b, tb]]) for (let y = 0; y < H; y++) { let acc = 0; for (let x = -r; x < W; x++) { if (x + r < W) acc += s[y * W + x + r]; if (x - r - 1 >= 0) acc -= s[y * W + x - r - 1]; if (x >= 0) d[y * W + x] = acc; } }
  for (const [s, d] of [[ta, a], [tb, b]]) for (let x = 0; x < W; x++) { let acc = 0; for (let y = -r; y < H; y++) { if (y + r < H) acc += s[(y + r) * W + x]; if (y - r - 1 >= 0) acc -= s[(y - r - 1) * W + x]; if (y >= 0) d[y * W + x] = acc; } }
  return Float32Array.from(a, (x, i) => (b[i] > 1e-6 ? x / b[i] : 0));
}
/** Non-garment islands of fewer than `max` texels, inside a garment's candidate area and bordered by garment only, become garment. */
function fillIslands(g, region, cand, cover, W, H, max) {
  const seen = new Uint8Array(W * H);
  for (let s = 0; s < W * H; s++) {
    if (seen[s] || g[s] || !cover[s] || !cand[s]) continue;
    const q = [s], comp = []; seen[s] = 1; let border = new Map(), open = false;
    while (q.length) { const k = q.pop(); comp.push(k); const x = k % W, y = (k / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) { open = true; continue; } const n = ny * W + nx;
        if (!cover[n]) { open = true; continue; } if (g[n]) { border.set(region[n], (border.get(region[n]) ?? 0) + 1); continue; } if (!cand[n]) { open = true; continue; } if (!seen[n]) { seen[n] = 1; q.push(n); } } }
    if (open || comp.length > max || !border.size) continue;
    const r = [...border.entries()].sort((p, q2) => q2[1] - p[1])[0][0];
    for (const k of comp) { g[k] = 1; region[k] = r; }
  }
}
/** Garment texels of one label forming an island of fewer than `max` texels, bordered by garment texels of another label, take that label. */
function absorbIslands(g, region, W, H, max) {
  const seen = new Uint8Array(W * H);
  for (let s = 0; s < W * H; s++) {
    if (seen[s] || !g[s]) continue;
    const r = region[s], q = [s], comp = []; seen[s] = 1; const border = new Map();
    while (q.length) { const k = q.pop(); comp.push(k); const x = k % W, y = (k / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const n = ny * W + nx;
        if (!g[n]) continue; if (region[n] !== r) { border.set(region[n], (border.get(region[n]) ?? 0) + 1); continue; } if (!seen[n]) { seen[n] = 1; q.push(n); } } }
    if (comp.length > max || !border.size) continue;
    const to = [...border.entries()].sort((p, q2) => q2[1] - p[1])[0][0];
    for (const k of comp) region[k] = to;
  }
}
/** Grows the covered texels' values `n` texels into the uncovered ones (no seam bleeding under bilinear sampling and mipmaps). */
function dilate(buf, cover, W, H, n, all = false) {
  let c = Uint8Array.from(cover);
  for (let it = 0; it < n; it++) { const nc = Uint8Array.from(c);
    for (let k = 0; k < W * H; k++) { if (c[k]) continue; const x = k % W, y = (k / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const m = ny * W + nx; if (!c[m]) continue;
        buf[k * 3] = buf[m * 3]; buf[k * 3 + 1] = buf[m * 3 + 1]; buf[k * 3 + 2] = buf[m * 3 + 2]; nc[k] = 1; break; } }
    c = nc; }
  void all;
}
