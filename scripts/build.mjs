// Builds the site into dist/: one script, one stylesheet, and the files in public/ as they are.
import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const OUT = 'dist';

rmSync(OUT, { recursive: true, force: true });
cpSync('public', OUT, { recursive: true });

// The PDF reader is large, so it is kept apart and loaded when needed. Its files are named after their
// contents: a device never mixes an old one with a new one.
const reader = await build({
  entryPoints: { pdf: 'src/pdf/reader.ts', 'pdf-worker': 'src/pdf/worker.ts' },
  entryNames: '[name]-[hash]',
  outdir: OUT,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  charset: 'utf8',
  legalComments: 'none',
  metafile: true,
  logLevel: 'error',
});
const fileFor = (entry) =>
  Object.entries(reader.metafile.outputs)
    .find(([, output]) => output.entryPoint === entry)[0]
    .replace(`${OUT}/`, './');
cpSync('node_modules/pdfjs-dist/LICENSE', `${OUT}/pdf-license.txt`);

/** The commit this was built from and its day, so a report says which version it is about. */
function version() {
  try {
    return execFileSync('git', ['log', '-1', '--format=%cs %h', '--abbrev=7'], { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

await build({
  entryPoints: { app: 'src/main.ts', look: 'src/look.ts' },
  define: {
    APP_VERSION: JSON.stringify(version()),
    PDF_READER: JSON.stringify(fileFor('src/pdf/reader.ts')),
    PDF_WORKER: JSON.stringify(fileFor('src/pdf/worker.ts')),
  },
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
