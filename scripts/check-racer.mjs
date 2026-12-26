// « Tiak Tiak Turbo » in a real browser at iPhone size: opened from the city's phone, played by touch, back to the city with the save as it was left.
// Usage: node scripts/check-racer.mjs [served-build-url] [output-directory]     RACER_BROWSER=webkit: the racer's own page in WebKit (Safari's engine), if it has WebGL there
import * as pw from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';

let base = process.argv[2], server; const out = process.argv[3] || 'shots/racer', kind = process.env.RACER_BROWSER || 'chromium', SAVE = 'dakarrek.guest.save.v6';
await mkdir(out, { recursive: true });
const errors = [], check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}: ${kind}: ${name}`, detail); assert.ok(ok, name); };
if (!base) {
  const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const port = s.address().port; await new Promise(r => s.close(r)); base = `http://127.0.0.1:${port}/`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port)], { stdio: 'ignore' });
  for (const end = Date.now() + 15000; Date.now() < end;) { try { if ((await fetch(base)).ok) break; } catch { /* starting */ } await new Promise(r => setTimeout(r, 100)); }
}
const browser = await pw[kind].launch(kind === 'chromium' ? { args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {});
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  await ctx.addInitScript(() => localStorage.setItem('dakarrek.quality', 'low'));
  const page = await ctx.newPage(); page.setDefaultTimeout(120000); page.on('pageerror', e => errors.push(e.message)); const shot = n => page.screenshot({ path: `${out}/${kind}-${n}.png` });
  let before = null; const wallet = () => page.evaluate(k => { const s = JSON.parse(localStorage.getItem(k) ?? 'null'); return s && { cash: s.wallet ?? s.money ?? s.cash ?? null, hub: s.hub ?? null, keys: Object.keys(s).length, v: s.schemaVersion ?? s.version ?? null }; }, SAVE);
  if (kind === 'chromium') {
    await page.goto(`${base}?debug&touch`); await page.waitForFunction(() => window.__dakar?.body());
    await page.evaluate(() => window.__dakar.phone('home')); await page.waitForSelector('[data-app="turbo"]', { state: 'attached' }); await page.waitForTimeout(800); await shot('city-phone');
    await page.locator('[data-app="turbo"]').first().click(); await page.waitForURL(/tiaktiak/);
    before = await wallet(); check('the phone opens the race and the city was saved first', !!before, JSON.stringify(before));
  }
  await page.goto(`${base}tiaktiak.html?debug`);
  if (kind !== 'chromium' && !(await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')))) { console.log(`SKIP: ${kind} has no WebGL 2 on this machine`); }
  else {
    await page.waitForFunction(() => window.tt && document.querySelector('#boot').style.opacity === '0'); await page.waitForTimeout(500); await shot('home');
    // a button of the painted screen, pressed with a finger where it stands
    const tap = async id => { const at = await page.evaluate(id => { const p = window.tt; for (let y = 40; y < innerHeight; y += 6) for (let x = 6; x < innerWidth; x += 6) if (p.hud.at(x, y) === id) return [x + 3, y + 3]; return null; }, id); assert.ok(at, `button ${id}`); await page.touchscreen.tap(...at); await page.waitForTimeout(500); };
    await tap('missions'); await shot('missions'); await tap('play'); await page.waitForFunction(() => window.tt.page === 'ride' && window.tt.sim.bike.s > 12);
    // one thumb, held and slid as a hand would
    const far = await page.evaluate(async () => {
      const c = document.querySelector('#c'), p = window.tt, fire = (type, x, y) => { const t = new Touch({ identifier: 5, target: c, clientX: x, clientY: y }); c.dispatchEvent(new TouchEvent(type, { cancelable: true, bubbles: true, touches: type === 'touchend' ? [] : [t], changedTouches: [t] })); };
      let touch = true; try { fire('touchstart', 90, 650); } catch { touch = false; } const end = performance.now() + 22000, s0 = p.sim.bike.s; let n = 0;
      while (performance.now() < end && p.page === 'ride') { await new Promise(requestAnimationFrame); n++; const S = p.sim, b = S.bike, to = S.line(b.s, b.d, b.v, null, 0.6), kk = S.track.curv(b.s + 6), st = Math.max(-1, Math.min(1, (to - b.d) * 0.5 - b.side * 0.045 + kk * 9)); if (touch) fire('touchmove', 90 + st * 56, 650); }
      return { metres: Math.round(p.sim.bike.s - s0), frames: n, touch, page: p.page, calls: p.calls, tris: p.tris };
    });
    await shot('ride'); check('rides by touch through the traffic', far.metres > 25, JSON.stringify(far));
    const paint = await page.evaluate(() => { const c = document.querySelector('#c'), k = document.createElement('canvas'); k.width = 39; k.height = 84; return new Promise(done => requestAnimationFrame(() => { const x = k.getContext('2d'); x.drawImage(c, 0, 0, 39, 84); const d = x.getImageData(0, 0, 39, 84).data, s = new Set(); for (let i = 0; i < d.length; i += 4) s.add((d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4); done(s.size); })); });
    check('the street is painted, not a blank', paint > 40, `${paint} colours`);
  }
  if (kind === 'chromium') {
    await page.evaluate(() => window.tt.press('home')); await page.waitForTimeout(400);
    const left = await page.evaluate(() => { const p = window.tt; for (let y = 40; y < innerHeight; y += 6) for (let x = 6; x < innerWidth; x += 6) if (p.hud.at(x, y) === 'leave') return [x + 3, y + 3]; return null; }); check('« Retour en ville » is on the first screen', !!left);
    const same = await wallet(); check('the race left the city’s save alone', JSON.stringify(same) === JSON.stringify(before), JSON.stringify(same));
    await page.touchscreen.tap(...left); await page.waitForURL(u => !/tiaktiak/.test(u.href)); await page.goto(`${base}?debug&touch`); await page.waitForFunction(() => window.__dakar?.body()); await page.waitForTimeout(1500); await shot('city-back'); check('the city starts again', true, page.url());
  }
  check('no page errors', !errors.length, errors.join(' | '));
} finally { await browser.close(); server?.kill(); }
