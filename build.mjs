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
});

cpSync('public/manifest.json', 'dist/manifest.json');
cpSync('src/options/options.html', 'dist/options.html');
cpSync('src/content/styles.css', 'dist/content.css');
