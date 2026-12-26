// The mini games in the city, in a browser: a job at Sandaga, at Garage Modou and at Soumbédioune opens its game, pays on the score and gives the city back.
// (The cards these three jobs had are gone: what scripts/check-gestures.mjs says of the garage and the market is this script's.)
// Usage: node scripts/check-minigames.mjs [baseUrl] [job,…]   (a running build or dev server; CHROMIUM=path to the browser)
import { chromium } from 'playwright';
const base = process.argv[2] ?? 'http://localhost:4208/', want = (process.argv[3] ?? 'sandaga,garage,peche').split(',');
const JOBS = { sandaga: ['plateau', 'market', 'vendre', 'Tenir l’étal', 10], garage: ['pikine', 'garage', 'meca', 'Aider le mécanicien', 10], peche: ['corniche', '@pirogue', '', 'Partir avec les pêcheurs', 7] };
let failed = 0; const check = (n, ok, d = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}: ${n} ${d}`); };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })).newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
await page.goto(`${base}?debug&avatar=homme`); await page.waitForFunction(() => window.__dakar?.pos && __dakar.pos().hub, null, { timeout: 90000 }); const d = (f, a) => page.evaluate(f, a); await page.waitForTimeout(800);
await d(() => document.querySelector('[data-mg="leave"]')?.click());
for (const id of want) {
  const [hub, at, , label, hour] = JOBS[id];
  await d(([h, t]) => { if (__dakar.pos().hub !== h) __dakar.teleport(h); __dakar.setHour(t); }, [hub, hour]); await page.waitForFunction(h => __dakar.pos().hub === h && __dakar.pos().mode === 'play', hub, { timeout: 60000 }); await page.waitForTimeout(1500);
  const its = at[0] === '@' ? await d(a => (__dakar.venues() ?? []).flatMap(v => v.anchors ?? []).filter(x => x.id === a), at.slice(1)) : (await d(() => __dakar.interactables())).filter(i => i.id.includes(at)); if (!its.length) { check(`${id}: a place in the city`, false, JSON.stringify((await d(() => __dakar.interactables())).map(i => i.id)).slice(0, 600)); continue; }
  await d(p => __dakar.place(p.x, p.z, 0), its[0]); await page.waitForTimeout(1200); const p0 = await d(() => __dakar.pos()), money0 = await d(() => __dakar.state.data.wallet);
  await d(() => __dakar.act()); await page.waitForTimeout(900); const items = await d(l => { const e = [...document.querySelectorAll('#modal.on .item')]; const b = e.find(x => x.textContent.includes(l)); b?.click(); return e.map(x => x.textContent.trim().slice(0, 40)); }, label);
  for (let i = 0; i < 160 && !(await d(() => __dakar.mg.info())); i++) { await d(() => __dakar.step(1 / 30, 6)); await page.waitForTimeout(60); if (i % 5 === 4) await d(() => { const b = document.querySelector('#modal.on .item'); b?.click(); }); }
  const inf = await d(() => __dakar.mg.info()); check(`${id}: the job opens its game`, inf?.id === id, JSON.stringify([inf?.id, items]).slice(0, 300)); if (!inf) continue;
  await page.waitForTimeout(1500); await d(() => __dakar.mg.go()); await page.waitForFunction(() => __dakar.mg.info()?.phase === 'play', null, { timeout: 30000 });
  await d(() => __dakar.pause(true)); for (let i = 0; i < 110; i++) { await d(() => { for (let k = 0; k < 30; k++) { __dakar.mg.auto(); __dakar.step(1 / 30, 1); } }); if (await d(() => !!document.querySelector('.mg-res'))) break; }
  const btn = await d(() => { const b = document.querySelector('.mg-res [data-mg="done"]'); const t = b?.textContent; b?.click(); return t; }); check(`${id}: a result, then the pay`, btn === 'Toucher ma paie', String(btn));
  await d(() => { __dakar.step(1 / 30, 200); __dakar.pause(false); }); await page.waitForTimeout(800); const p1 = await d(() => __dakar.pos()), money1 = await d(() => __dakar.state.data.wallet);
  const fish = await d(() => __dakar.state.data.counters.sorties_peche ?? 0); check(`${id}: paid on the score`, money1 > money0 || (id === 'peche' && fish > 0), `${money0} → ${money1}${id === 'peche' ? `, ${fish} trip` : ''}`); check(`${id}: back where he stood`, p1.hub === p0.hub && Math.hypot(p1.x - p0.x, p1.z - p0.z) < 2.5 && p1.mode === 'play', JSON.stringify([p0.x, p0.z, p1.x, p1.z, p1.mode]));
}
check('no page error', !errors.length, errors.slice(0, 3).join(' | ')); await browser.close(); process.exit(failed ? 1 : 0);
