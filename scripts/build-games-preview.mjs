// The mini games' private preview: the whole game, opened on the playground's wall (docs/minigames/README.md).
// Usage: node scripts/build-games-preview.mjs [out]   → a folder of static files.
// Nothing is uploaded here.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const out = path.resolve(process.argv[2] ?? 'dist-preview');
const r = spawnSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir'], { stdio: 'inherit', env: { ...process.env, VITE_GAMES_PREVIEW: '1' } }); if (r.status) process.exit(r.status);
// The models and the sounds travel in a few packs (base64 by path below assets/), each fetched the first time one of its files is asked for: a host that serves no .glb is served too.
const A = path.join(out, 'assets'), packs = {}, where = {};
const packOf = r => r.startsWith('audio/') ? (/^audio\/(camp|voices)/.test(r) ? 'pack-son-camp' : /^audio\/minigames/.test(r) ? 'pack-son-jeux' : /^audio\/arena/.test(r) ? 'pack-son-arene' : 'pack-son-ville') : /^(footballers|wrestlers|meshy|landmarks)\//.test(r) ? `pack-${r.split('/')[0]}` : 'pack-ville';
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { walk(f); continue; }
  const r = path.relative(A, f).split(path.sep).join('/'); if (r.endsWith('.md')) { fs.unlinkSync(f); continue; } if (!/\.(glb|mp3)$/.test(r)) continue;
  const k = packOf(r); (packs[k] ??= {})[r] = fs.readFileSync(f).toString('base64'); where[r] = k; fs.unlinkSync(f); } })(A);
for (const [k, v] of Object.entries(packs)) fs.writeFileSync(path.join(A, `${k}.json`), JSON.stringify(v));
const SHIM = `(function(){var W=${JSON.stringify(where)},P={},real=window.fetch.bind(window);window.fetch=function(i,o){var u=String(typeof i==='string'?i:(i&&i.url)||i).split('?')[0].split('#')[0],n=u.lastIndexOf('assets/'),r=n>=0?u.slice(n+7):'',k=W[r];if(!k)return real(i,o);
P[k]=P[k]||real(new URL('assets/'+k+'.json',document.baseURI).href).then(function(x){if(!x.ok)throw new Error(k+' '+x.status);return x.json()});return P[k].then(function(p){var s=atob(p[r]),b=new Uint8Array(s.length);for(var j=0;j<s.length;j++)b[j]=s.charCodeAt(j);return new Response(b,{status:200,headers:{'content-type':r.slice(-4)==='.mp3'?'audio/mpeg':'model/gltf-binary'}})})}})();`;
const page = path.join(out, 'index.html'); fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace('<title>Dakar Rek</title>', `<title>Dakar Rek · Terrain de jeu</title>
  <meta name="claude:search" content="A 3D browser game set in Dakar, opened on a wall of seven mini games: street football, wrestling, net fishing, a market stall, a car rapide garage, a grill and a dance floor. The player picks a poster, plays with thumbs, and gets a result card. Cream paper posters, warm light. Open-world life game, playtest build.">
  <script>${SHIM}</script>`).replace('<canvas id="c">', `<div id="boot" style="position:fixed;inset:0;z-index:9;display:grid;place-content:center;gap:10px;text-align:center;background:#b3321f;color:#fff3d6;font:600 16px/1.4 system-ui,sans-serif"><b style="font:400 44px/1 'CT Anton',Impact,sans-serif">TERRAIN DE JEU</b><span>On installe les jeux… la première fois, ça prend un moment.</span></div>
  <script>new MutationObserver(function(l,o){if(document.querySelector('.mg-list')){document.getElementById('boot').remove();o.disconnect()}}).observe(document.body,{childList:true,subtree:true})</script>
  <canvas id="c">`));
let n = 0, bytes = 0, big = 0; const list = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { walk(f); continue; } n++; const s = fs.statSync(f).size; bytes += s; big = Math.max(big, s); list.push(path.relative(out, f)); } })(out);
console.log(`build-games-preview: ${n} files, ${(bytes / 1048576).toFixed(1)} MB, the largest ${(big / 1048576).toFixed(1)} MB → ${out}`);
if (process.argv.includes('--list')) console.log(list.join('\n'));
