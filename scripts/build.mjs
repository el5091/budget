// Builds the site into dist/: one script, one stylesheet, and the files in public/ as they are.
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const OUT = 'dist';

rmSync(OUT, { recursive: true, force: true });
cpSync('public', OUT, { recursive: true });

await build({
  entryPoints: { app: 'src/main.ts' },
  outdir: OUT,
  bundle: true,
  format: 'iife',
  target: 'es2022',
  charset: 'utf8',
  sourcemap: true,
});
await build({
  entryPoints: { app: 'src/styles/app.css' },
  outdir: OUT,
  bundle: true,
  charset: 'utf8',
  external: ['*.woff2'],
});

// The page may only talk to the server named in config.js, so its address is written down once.
const url = readFileSync('public/config.js', 'utf8').match(/https:\/\/[a-z0-9-]+\.supabase\.co/)?.[0];
if (!url) throw new Error('public/config.js has no Supabase address');
const page = readFileSync(`${OUT}/index.html`, 'utf8')
  .replaceAll('%SUPABASE_URL%', url)
  .replaceAll('%SUPABASE_HOST%', new URL(url).host);
writeFileSync(`${OUT}/index.html`, page);
