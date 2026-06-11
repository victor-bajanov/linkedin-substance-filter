import { build } from 'esbuild';
import { cpSync, mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });

await build({
  entryPoints: {
    background: 'src/background/index.ts',
    content: 'src/content/index.ts',
    options: 'src/options/options.ts',
  },
  bundle: true,
  outdir: 'dist',
  format: 'iife',
  target: 'chrome120',
  logLevel: 'info',
  // CSS is inlined into content.js as a <style> tag: a manifest-injected
  // stylesheet shows up (masked as chrome-extension://invalid/) in the page's
  // Performance API, and LinkedIn's telemetry floods the console re-fetching it.
  loader: { '.css': 'text' },
});

cpSync('public/manifest.json', 'dist/manifest.json');
cpSync('src/options/options.html', 'dist/options.html');
