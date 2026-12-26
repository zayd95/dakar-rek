import { defineConfig } from 'vite';
import { buildId } from './buildId';
import { showcaseDefine } from './showcaseFlag';
/** « Tiak Tiak Turbo » on its own page: only its code and its dozen sounds (scripts/build-tiaktiak.mjs adds them). The city's build is untouched. */
export default defineConfig({ base: './', publicDir: false, define: { __BUILD_ID__: JSON.stringify(buildId()), ...showcaseDefine() }, build: { target: 'es2022', outDir: 'dist-tiaktiak', emptyOutDir: true, chunkSizeWarningLimit: 900, modulePreload: { polyfill: false }, rollupOptions: { input: 'tiaktiak.html' } } });
