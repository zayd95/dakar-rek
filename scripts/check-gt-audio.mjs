// Render the isolated engine stem through the actual Web Audio filters, without the city's traffic bed.
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const js = await build({
  stdin: {
    contents: "export * from './src/transport/vehicleAudio';export {loadAt} from './src/transport/gt'",
    resolveDir: process.cwd(),
  },
  define: { 'import.meta.env': '{"BASE_URL":"./"}' },
  bundle: true,
  format: 'iife',
  globalName: 'mix',
  write: false,
});
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] });
try {
  const p = await b.newPage();
  await p.addScriptTag({ content: js.outputFiles[0].text });
  const levels = await p.evaluate(
    async (samples) => {
      const { vehicleAudio: a, PROFILES, GT_SOUND, loadAt } = window.mix;
      const sampleRate = 24000,
        levels = [];
      for (const prof of [PROFILES.luxury, GT_SOUND]) {
        const ctx = new OfflineAudioContext(1, sampleRate * 8, sampleRate),
          gain = ctx.createGain();
        gain.connect(ctx.destination);
        a.bus = { ctx, gain };
        a.open = () => a.bus;
        a.ensureSamples = () => {};
        a.eng = null;
        for (const [name, str] of Object.entries(samples))
          a.bank.buffers.set(
            name,
            await ctx.decodeAudioData(Uint8Array.from(atob(str), (v) => v.charCodeAt(0)).buffer),
          );
        a.run(prof);
        for (const source of a.eng.srcs.slice(2)) source.disconnect();
        const suspends = [];
        for (let n = 1; n < 80; n++)
          suspends.push(
            ctx.suspend(n / 10).then(() => {
              const speed = Math.max(0, Math.min(20, n - 20));
              a.gtMuted = n >= 60;
              a.update(
                0.1,
                speed,
                prof === GT_SOUND ? 35 : 56,
                prof === GT_SOUND ? loadAt(n > 20 && n < 40 ? 10 : 0, speed ? 1 : 0, speed) : speed ? 1 : 0,
              );
              return ctx.resume();
            }),
          );
        const out = await ctx.startRendering();
        await Promise.all(suspends);
        const db = (start, end) => {
          const buf = out.getChannelData(0).slice(start * sampleRate, end * sampleRate);
          return Math.round(10 * Math.log10(buf.reduce((a, v) => a + v * v, 0) / buf.length + 1e-15));
        };
        levels.push([db(1, 2), db(2.5, 4), db(5, 6), db(7.5, 8)]);
      }
      return levels;
    },
    Object.fromEntries(
      ['car-idle', 'car-rev'].map((k) => [k, readFileSync('public/assets/audio/vehicles/' + k + '.mp3', 'base64')]),
    ),
  );
  console.log('Engine RMS dBFS (idle, pull, cruise, mute). Old and GT', levels);
  for (let i = 0; i < 3; i++) assert.ok(levels[1][i] > -110 && levels[1][i] < levels[0][i] - 4);
  assert.ok(levels[1][3] < -105);
} finally {
  await b.close();
}
