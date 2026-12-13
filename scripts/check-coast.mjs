// Run against a local, offline build. With "before", point to the original checkout.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { realTouch } from './lib/realTouch.mjs';
const base = process.argv[2] || 'http://127.0.0.1:5173/';
const before = process.argv.includes('before'),
  prefix = before ? 'before' : 'after';
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
try {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  page.setDefaultTimeout(420000);
  const errors = [];
  page.on('pageerror', (e) => {
    console.error(e.message);
    errors.push(e.message);
  });
  await page.addInitScript(() => {
    localStorage.setItem('dakarrek.quality', 'medium');
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (fn) =>
      raf((t) => {
        window.__dakar?.pause?.(true);
        fn(t);
      });
  });
  if (before && process.env.BASELINE_SAVE) {
    const fs = await import('node:fs');
    await page.addInitScript(
      (s) => localStorage.setItem('dakarrek.guest.save.v6', s),
      fs.readFileSync(process.env.BASELINE_SAVE, 'utf8'),
    );
  }
  await page.goto(
    base +
      '?debug&touch&heure=' +
      (process.argv.includes('duel') ? '18.05' : '17') +
      '&meteo=soleil' +
      (before ? '&argent=99999999' : '&coast'),
    {
      waitUntil: 'domcontentloaded',
    },
  );
  await page.waitForFunction(() => window.__dakar?.pos?.().hub, null, { polling: 250 });
  const step = (n) => page.evaluate((n) => window.__dakar.step(0.05, n), n);
  const car = () => page.evaluate(() => window.__dakar.berline.at());
  const touch = await realTouch(page);
  async function shot(name) {
    if (process.argv.includes('fast')) return;
    console.log(
      name,
      await page.evaluate(() => {
        const d = window.__dakar;
        d.render();
        const { render, memory } = d.rda();
        return [d.pos(), d.focus()?.id, render, memory, performance.memory?.usedJSHeapSize];
      }),
    );
    await page.screenshot({ path: prefix + '-' + name + '.jpg', quality: 90 });
  }
  if (before && !process.env.BASELINE_SAVE)
    await page.evaluate(() => {
      const d = window.__dakar;
      d.teleport('almadies', -55, 79, 0);
      d.berline.own();
      d.berline.place(-57, 79, 0);
    });
  if (!before)
    await page.waitForFunction(() => !!window.__dakar.three.scene.getObjectByName('Atelier_v1_LOD0'), null, {
      polling: 250,
    });
  await step(4);
  await shot('walk');
  if (!before) {
    await page.locator('#coast').tap();
    await step(1);
    await page.waitForTimeout(400);
    if (!process.argv.includes('fast')) await page.screenshot({ path: 'after-offers.jpg', quality: 90 });
    if (process.argv.includes('duel')) {
      const capture = async (name) => {
        const data = await page.evaluate(() => {
          window.__dakar.render();
          return document.querySelector('#c').toDataURL('image/jpeg', 0.94).split(',')[1];
        });
        (await import('node:fs')).writeFileSync(name + '.jpg', Buffer.from(data, 'base64'));
      };
      await page.getByText('Feu sur la Corniche', { exact: true }).first().tap();
      await step(8);
      await capture('entry');
      await step(48);
      assert.ok((await car()).driving);
      assert.ok(await page.evaluate(() => window.__dakar.three.scene.getObjectByName('SillageGT')));
      await page.getByText('Son moteur', { exact: true }).tap();
      assert.equal(await page.evaluate(() => localStorage.getItem('ow2.engine')), 'off');
      const g = await touch.centre('#ridepad .rp-gas');
      await touch.down(1, g.x, g.y);
      await step(32);
      console.log('launch', await car());
      await capture('launch');
      await step(10);
      console.log('sprint', await car());
      await page.screenshot({ path: 'duel.jpg' });
      await step(28);
      await touch.up(1);
      console.log('crossing', await car());
      assert.equal(await page.evaluate(() => window.__dakar.pos().hub), 'corniche');
      assert.ok(await page.evaluate(() => window.__dakar.state.data.counters['ow2.rival'] > 30));
      await capture('fann');
      assert.deepEqual(errors, []);
      await browser.close();
      process.exit(0);
    }
    await page.getByText('Le dernier colis', { exact: true }).first().tap();
    await step(6);
    await shot('pickup');
  }
  assert.equal(await page.evaluate(() => window.__dakar.focus()?.id), 'berline:parked');
  await touch.tap('#act');
  if (process.env.COAST_FRAMES) {
    const { mkdirSync, writeFileSync } = await import('node:fs');
    const out = process.env.COAST_FRAMES;
    mkdirSync(out, { recursive: true });
    // Five frames per simulated second. Capture the game's own canvas without HUD layers.
    for (let i = 0; i < 30; i++) {
      if (i === 12) {
        const gas = await touch.centre('#ridepad .rp-gas');
        await touch.down(1, gas.x, gas.y);
      }
      await step(4);
      const data = await page.evaluate(() => {
        window.__dakar.render();
        return document.querySelector('#c').toDataURL('image/jpeg', 0.93).split(',')[1];
      });
      writeFileSync(out + '/' + String(i).padStart(3, '0') + '.jpg', Buffer.from(data, 'base64'));
    }
    await touch.up(1);
    assert.ok((await car()).speed > 2);
    assert.deepEqual(errors, []);
  } else {
    await step(55);
    assert.ok((await car()).driving);
    await shot('drive');
    const gas = await touch.centre('#ridepad .rp-gas');
    await touch.down(1, gas.x, gas.y);
    const start = await car();
    for (let i = 0; i < 6; i++) {
      await step(7);
      console.log(await car());
      if (i === 2 || i === 5) await shot('move-' + i);
    }
    await touch.up(1);
    assert.ok((await car()).z > start.z + 2);
    if (!before) assert.equal(await page.evaluate(() => window.__dakar.berline.info().owned), false);
    if (!before && process.argv.includes('delivery')) {
      // Real gas input through both hub crossings. Isolate the two stop conditions
      // and turn-around with the local test rig so traffic does not randomise the run.
      const driveTo = async (hub) => {
        const g = await touch.centre('#ridepad .rp-gas');
        await touch.down(1, g.x, g.y);
        for (let i = 0; i < 20; i++) {
          await step(6);
          if ((await page.evaluate(() => window.__dakar.pos().hub)) === hub) break;
        }
        await touch.up(1);
        await step(4);
        console.log('crossing', await car());
        assert.equal(await page.evaluate(() => window.__dakar.pos().hub), hub);
        assert.ok((await car()).driving);
      };
      const stop = async (z, yaw) => {
        await page.evaluate(([z, yaw]) => window.__dakar.berline.place(-57, z, yaw), [z, yaw]);
        await step(4);
      };
      await driveTo('corniche');
      await shot('corniche');
      await stop(-30, Math.PI);
      console.log(
        'handover',
        await car(),
        await page.evaluate(() => [
          window.__dakar.state.data.counters['ow2.stage'],
          document.querySelector('#coast')?.textContent,
        ]),
      );
      assert.equal(await page.evaluate(() => window.__dakar.state.data.counters['ow2.stage']), 1);
      await stop(-103, Math.PI);
      await driveTo('almadies');
      await stop(79, Math.PI);
      await step(12);
      const result = await page.evaluate(() => [
        window.__dakar.state.wallet,
        window.__dakar.state.data.counters['ow2.done.0'],
        window.__dakar.berline.info().record,
      ]);
      console.log('return', result);
      assert.deepEqual(result, [6500, 1, null]);
      await touch.tap('#ridepad .rp-off');
      await step(60);
      assert.equal(await car(), null);
    }
    assert.deepEqual(errors, []);
  }
} finally {
  await browser.close();
}
