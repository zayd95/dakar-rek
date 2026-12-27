import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { buildCommit, buildId } from './buildId';
import { showcaseDefine } from './showcaseFlag';
/**
 * Release 1.0: every build carries `version.json` next to the page (the commit it was built from, its build id, when), so the public game can be tied to its source
 * by anyone with the link: `<the game's address>/version.json`. Nothing private in it.
 */
const versionFile = (mode: string): Plugin => ({
  name: 'dakar-rek-version-file', apply: 'build',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ name: 'Dakar Rek', commit: buildCommit(), buildId: buildId(), mode, builtAtUtc: new Date().toISOString() }, null, 2) + '\n' }); },
});
/**
 * CAMP on its own (VITE_CAMP_STANDALONE=1): it can be added to a phone's Home Screen and then opens as an app, with no browser bars
 * (on an iPhone the only way to play without Safari's bars). The manifest, the icons (assets-src/camp-app) and the iOS tags; the city's build is untouched.
 */
const campApp = (on: boolean): Plugin => ({
  name: 'camp-home-screen-app',
  transformIndexHtml(html) {
    if (!on) return html;
    return html.replace('<title>Dakar Rek</title>', `<title>CAMP · Dakar Rek</title>
  <link rel="manifest" href="./camp.webmanifest" />
  <link rel="apple-touch-icon" href="./camp-icon-180.png" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="CAMP" />`).replace('content="#0f172a"', 'content="#1f1d1a"');
  },
  generateBundle() {
    if (!on) return;
    for (const s of [180, 192, 512]) this.emitFile({ type: 'asset', fileName: `camp-icon-${s}.png`, source: readFileSync(`assets-src/camp-app/icon-${s}.png`) });
    this.emitFile({ type: 'asset', fileName: 'camp.webmanifest', source: JSON.stringify({
      name: 'CAMP · Dakar Rek', short_name: 'CAMP', start_url: './', scope: './', display: 'fullscreen', orientation: 'landscape',
      background_color: '#1f1d1a', theme_color: '#1f1d1a',
      icons: [{ src: 'camp-icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'camp-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
    }, null, 2) + '\n' });
  },
});
export default defineConfig(({ command, mode }) => ({
  base: './',
  plugins: [versionFile(mode), campApp(command === 'build' && (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.VITE_CAMP_STANDALONE === '1')],
  define: { __BUILD_ID__: JSON.stringify(command === 'build' ? buildId() : 'dev'), ...showcaseDefine() },   // LD2.0-D: the owner's showcase only with VITE_OWNER_SHOWCASE=1 (showcaseFlag.ts)
  build: { target: 'es2022', chunkSizeWarningLimit: 900, rollupOptions: { input: ['index.html', 'tiaktiak.html'] } },
  server: { host: true, port: 5173 },
  test: { environment: 'node', exclude: ['**/node_modules/**', '**/dist/**', '.claude/**'] },
}));
