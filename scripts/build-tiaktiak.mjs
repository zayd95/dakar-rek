// « Tiak Tiak Turbo » alone, as a folder of static files that runs from anywhere (a private preview, a phone's Home Screen).
// Usage: node scripts/build-tiaktiak.mjs [out]. Nothing is uploaded here.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const out = path.resolve(process.argv[2] ?? 'dist-tiaktiak');
const r = spawnSync('npx', ['vite', 'build', '-c', 'vite.tiaktiak.config.ts', '--outDir', out, '--emptyOutDir'], { stdio: 'inherit' }); if (r.status) process.exit(r.status);
// The sounds travel in one JSON pack (base64), fetched once: a host that serves no .mp3 plays them too.
const src = fs.readFileSync('src/minigames/tiaktiak/ears.ts', 'utf8'), names = [...new Set([...src.matchAll(/'((?:vehicles|arena)\/[a-z0-9-]+)'/g)].map(m => m[1]))], pack = {};
for (const n of names) { const f = `public/assets/audio/${n}.mp3`; if (!fs.existsSync(f)) { console.error('missing sound', f); process.exit(1); } pack[`${n}.mp3`] = fs.readFileSync(f).toString('base64'); }
fs.mkdirSync(path.join(out, 'assets'), { recursive: true }); fs.writeFileSync(path.join(out, 'assets/sons.json'), JSON.stringify(pack));
const SHIM = `(function(){var P,real=window.fetch.bind(window);window.fetch=function(i,o){var u=String(typeof i==='string'?i:(i&&i.url)||i).split('?')[0],n=u.lastIndexOf('assets/audio/');if(n<0)return real(i,o);var k=u.slice(n+13);P=P||real(new URL('assets/sons.json',document.baseURI).href).then(function(x){if(!x.ok)throw new Error(x.status);return x.json()});return P.then(function(p){if(!p[k])return new Response('',{status:404});var s=atob(p[k]),b=new Uint8Array(s.length);for(var j=0;j<s.length;j++)b[j]=s.charCodeAt(j);return new Response(b,{status:200,headers:{'content-type':'audio/mpeg'}})})}})()`;
const page = fs.readFileSync(path.join(out, 'tiaktiak.html'), 'utf8').replace(' data-city="./"', '').replace('<title>', () => `<script>${SHIM}</script>\n<title>`); fs.writeFileSync(path.join(out, 'index.html'), page); fs.unlinkSync(path.join(out, 'tiaktiak.html'));
let n = 0, bytes = 0; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else { n++; const s = fs.statSync(f).size; bytes += s; console.log(path.relative(out, f), (s / 1024).toFixed(0) + ' KB'); } } })(out);
console.log(`${n} files, ${(bytes / 1048576).toFixed(2)} MB → ${out}`);
