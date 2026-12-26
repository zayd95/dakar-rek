// Camp's kits, seams: beyond each UV island the footballers' textures kept the colours of the kit they were painted in, and a thin line of it showed along every seam of a shirt.
// Every texel outside the islands (and those along their edge) takes the nearest sure one of its island, in the colour texture and in the garment mask alike.
// Usage: node scripts/camp/pad-kits.mjs [A B C]   (rewrites public/assets/footballers/<id>_base.jpg and <id>_mask.png, the mask at the colour texture's size)
import fs from 'node:fs';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }), dir = 'public/assets/footballers/', N = 1024;
for (const id of process.argv.slice(2).length ? process.argv.slice(2) : ['A', 'B', 'C']) {
  const cover = new Uint8Array(N * N), height = new Float32Array(N * N);                  // height: 0 the sole, 1 the top of the head (the bind pose)
  for (const lod of ['hi', '6k', '2k', '1k']) {
    const doc = await io.read(`${dir}${id}_${lod}.glb`);
    for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
      const po = prim.getAttribute('POSITION'), lo = po.getMin([]), hi = po.getMax([]), up = [0, 1, 2].sort((p, q) => (hi[q] - lo[q]) - (hi[p] - lo[p]))[0], hAt = k => (po.getElement(prim.getIndices() ? prim.getIndices().getScalar(k) : k, [])[up] - lo[up]) / (hi[up] - lo[up]);
      const uv = prim.getAttribute('TEXCOORD_0'), ix = prim.getIndices(), n = ix ? ix.getCount() : uv.getCount(), at = k => { const e = uv.getElement(ix ? ix.getScalar(k) : k, []); return [e[0] * N - 0.5, e[1] * N - 0.5]; };
      if (lod === 'hi' || lod === '6k') for (let t = 0; t < n; t += 3) {
        const [a, b, c] = [at(t), at(t + 1), at(t + 2)], area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(area) < 1e-9) continue;
        const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(N - 1, Math.ceil(Math.max(a[0], b[0], c[0]))), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(N - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const u = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / area, v = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / area;
          if (u >= 0 && v >= 0 && u + v <= 1) { cover[y * N + x] = 1; height[y * N + x] = u * hAt(t) + v * hAt(t + 1) + (1 - u - v) * hAt(t + 2); }
        }
      }
    }
  }
  const base = await sharp(`${dir}${id}_base.jpg`).resize(N, N).removeAlpha().raw().toBuffer(), mask = await sharp(`${dir}${id}_mask.png`).resize(N, N, { kernel: 'linear' }).removeAlpha().raw().toBuffer();
  // a sock is one colour from the boot to under the knee: what the mask took there for the shorts or the boot's leather is sock
  for (let i = 0; i < N * N; i++) if (cover[i] && height[i] < 0.27) { const o = i * 3; if (mask[o + 1] > 90 || (mask[o + 2] > 60 && height[i] > 0.085)) { mask[o] = mask[o + 1] = 0; mask[o + 2] = 255; } }
  // how deep inside its island each texel is (0: outside)
  const depth = new Uint8Array(N * N); { let cur = cover.slice(); for (let e = 1; e <= 8; e++) { const s = cur.slice(); for (let i = 0; i < N * N; i++) { if (!cur[i]) continue; depth[i] = e; const x = i % N; if (!(x > 0 && cur[i - 1] && x < N - 1 && cur[i + 1] && i >= N && cur[i - N] && i < N * N - N && cur[i + N])) s[i] = 0; } cur = s; } }
  // sure texels: cloth from its second texel in, anything else (skin, hair — or the old kit's colour left along a hem) only from its seventh; a thin island is sure in its middle
  const cloth = i => mask[i * 3] + mask[i * 3 + 1] + mask[i * 3 + 2] * 2 > 200, sure = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) if (depth[i] >= (cloth(i) ? 2 : 7)) sure[i] = 1;
  // what the old kit left inside an island: its own colours (red, yellow, green: no skin has them), and small islets of anything in the middle of a cloth (the crest)
  for (let i = 0; i < N * N; i++) if (cover[i] && !cloth(i)) { const r = base[i * 3], g = base[i * 3 + 1], b = base[i * 3 + 2]; if ((r > 115 && g < r * 0.34 && b < r * 0.4) || (r > 170 && g > 115 && b < 70) || (g > r + 14 && g > 60)) sure[i] = 0; }
  { const seen = new Uint8Array(N * N); for (let i0 = 0; i0 < N * N; i0++) { if (seen[i0] || !cover[i0] || cloth(i0)) continue; const isle = [i0]; seen[i0] = 1; let edge = 0, hem = 0;
    for (let q = 0; q < isle.length; q++) { const i = isle[q], x = i % N; for (const j of [x > 0 ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) { if (j < 0 || j >= N * N || !cover[j]) { edge++; continue; } if (cloth(j)) { hem++; continue; } if (!seen[j]) { seen[j] = 1; isle.push(j); } } }
    if (isle.length < 900 && hem > edge * 2) for (const i of isle) sure[i] = 0; } }
  const spread = (waves, inside) => {
    let front = []; for (let i = 0; i < N * N; i++) if (sure[i]) front.push(i);
    for (let wave = 0; wave < waves; wave++) {
      const next = [];
      for (const i of front) { const x = i % N; for (const j of [x > 0 ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) { if (j < 0 || j >= N * N || sure[j] || (inside && !cover[j])) continue; sure[j] = 1; for (let k = 0; k < 3; k++) { base[j * 3 + k] = base[i * 3 + k]; mask[j * 3 + k] = mask[i * 3 + k]; } next.push(j); } }
      front = next;
    }
  };
  spread(16, true);
  for (let i = 0; i < N * N; i++) if (cover[i]) sure[i] = 1;                    // islands too thin to have a sure middle stay as they were
  spread(14, false);
  await sharp(base, { raw: { width: N, height: N, channels: 3 } }).jpeg({ quality: 88, chromaSubsampling: '4:4:4' }).toFile(`${dir}${id}_base.jpg`);
  await sharp(mask, { raw: { width: N, height: N, channels: 3 } }).png({ compressionLevel: 9 }).toFile(`${dir}${id}_mask.png`);
  console.log(id, (cover.reduce((a, b) => a + b, 0) / N / N * 100).toFixed(1) + ' % covered', fs.statSync(`${dir}${id}_base.jpg`).size, fs.statSync(`${dir}${id}_mask.png`).size);
}
