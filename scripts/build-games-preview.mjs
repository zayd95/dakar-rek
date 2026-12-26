// The mini games' private preview: the whole game, opened on the playground's wall (docs/minigames/README.md).
// Usage: node scripts/build-games-preview.mjs [out]   → a folder that a host serving no .glb can serve too (each model as `<name>.glb.json`, base64; src/main.ts unpacks them).
// Nothing is uploaded here.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const out = path.resolve(process.argv[2] ?? 'dist-preview');
const r = spawnSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir'], { stdio: 'inherit', env: { ...process.env, VITE_GAMES_PREVIEW: '1' } }); if (r.status) process.exit(r.status);
let n = 0, bytes = 0, big = 0;
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { walk(f); continue; }
  let g = f; if (f.endsWith('.glb')) { g = `${f}.json`; fs.writeFileSync(g, JSON.stringify({ b64: fs.readFileSync(f).toString('base64') })); fs.unlinkSync(f); }
  n++; const s = fs.statSync(g).size; bytes += s; big = Math.max(big, s); } })(out);
console.log(`build-games-preview: ${n} files, ${(bytes / 1048576).toFixed(1)} MB, the largest ${(big / 1048576).toFixed(1)} MB → ${out}`);
