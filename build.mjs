// build.mjs — bundle the renderer with esbuild and inject the API key.
//
// The Presage API key is read here (never committed) and compiled into
// dist/renderer.bundle.js, which .gitignore excludes. Source files stay clean.
//
// Key lookup order:
//   1. PRESAGE_API_KEY environment variable
//   2. apikey.txt in the project root (git-ignored)
//
// Set DRIFTLIGHT_SIM=1 to build a dev bundle that runs on a simulated signal
// (no camera / no key) — handy for trying the gameplay. Not for submission.

import { build } from 'esbuild';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));

function readKey() {
  if (process.env.PRESAGE_API_KEY && process.env.PRESAGE_API_KEY.trim()) {
    return process.env.PRESAGE_API_KEY.trim();
  }
  const f = join(root, 'apikey.txt');
  if (existsSync(f)) {
    const k = readFileSync(f, 'utf8').trim();
    if (k) return k;
  }
  return '';
}

const SIM = process.env.DRIFTLIGHT_SIM === '1';
const KEY = SIM ? '' : readKey();

if (!SIM && !KEY) {
  console.warn('\n[driftlight] No API key found (PRESAGE_API_KEY or apikey.txt).');
  console.warn('[driftlight] The app will build but show a "No API key" message.');
  console.warn('[driftlight] To try gameplay without a key: set DRIFTLIGHT_SIM=1.\n');
}

await build({
  entryPoints: [join(root, 'src', 'main-renderer.js')],
  bundle: true,
  outfile: join(root, 'dist', 'renderer.bundle.js'),
  platform: 'browser',
  format: 'iife',
  target: 'es2021',
  sourcemap: false,
  logLevel: 'info',
  define: {
    __PRESAGE_KEY__: JSON.stringify(KEY),
    __DRIFTLIGHT_SIM__: JSON.stringify(SIM),
  },
});

console.log(`[driftlight] built dist/renderer.bundle.js  (sim=${SIM}, key=${KEY ? 'set' : 'none'})`);
