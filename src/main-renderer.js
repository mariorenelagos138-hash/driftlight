// main-renderer.js — Electron renderer entry point.
//
// Bundled to dist/renderer.bundle.js by build.mjs (esbuild). build.mjs injects
// two compile-time constants:
//   __PRESAGE_KEY__     the API key read from apikey.txt / PRESAGE_API_KEY
//   __DRIFTLIGHT_SIM__  true when DRIFTLIGHT_SIM=1 (dev: run with a fake signal)
//
// The API key lives only in the (git-ignored) dist bundle and the (git-ignored)
// apikey.txt — never in source control.

'use strict';

import { DriftlightGame, humanizeHint } from './game.js';
import { startSimSignal } from './signal-sim.js';
import { createSmartSpectraSignal } from './signal-smartspectra.js';

/* global __PRESAGE_KEY__, __DRIFTLIGHT_SIM__ */
const API_KEY = typeof __PRESAGE_KEY__ !== 'undefined' ? __PRESAGE_KEY__ : '';
const SIM = typeof __DRIFTLIGHT_SIM__ !== 'undefined' ? __DRIFTLIGHT_SIM__ : false;

const canvas = document.getElementById('game');
const videoEl = document.getElementById('cam');
const banner = document.getElementById('banner');
const calmModeEl = document.getElementById('calm-mode');

function fitCanvas() {
  const r = canvas.getBoundingClientRect();
  // Cap the backing-store resolution. The game is a 960x600 design scaled to
  // fit, drawn with full-screen gradient fills every frame; on a HiDPI display
  // an uncapped devicePixelRatio (1.5-2x) means 2-4x the pixels to fill each
  // frame, which is what caused the stutter. 1x is plenty for this soft,
  // glow-based art and keeps the frame rate smooth while the camera streams.
  const dpr = Math.min(window.devicePixelRatio || 1, 1);
  canvas.width = Math.round(r.width * dpr);
  canvas.height = Math.round(r.height * dpr);
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

const game = new DriftlightGame(canvas, {
  calmMode: false,
  onState: (s) => { /* could drive extra DOM; HUD is drawn on canvas */ },
});

function showBanner(text, kind) {
  if (!banner) return;
  banner.textContent = text;
  banner.className = 'banner ' + (kind || '');
  banner.hidden = !text;
}

let signal = null;

async function boot() {
  if (SIM) {
    showBanner('Simulated signal (dev mode) — not for contest submission', 'warn');
    startSimSignal(game);
    return;
  }
  if (!API_KEY) {
    showBanner('No API key. Put your Presage key in apikey.txt, then run npm start.', 'err');
    return;
  }
  signal = createSmartSpectraSignal(game, {
    apiKey: API_KEY,
    videoEl,
    onStatus: (st) => {
      if (st.type === 'error') showBanner('Camera/SDK: ' + st.message, 'err');
      else if (st.type === 'validation' && !st.ok) showBanner(humanizeHint(st.hint || st.name), 'warn');
      else showBanner('', '');
    },
  });
  try {
    await signal.start();   // acquires the camera and starts streaming
    showBanner('Breathe normally and press Space to play.', '');
  } catch (err) {
    showBanner('Could not start the camera: ' + err.message, 'err');
  }
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    if (game.phase === 'attract' || game.phase === 'finished') game.begin();
  } else if (e.code === 'Escape') {
    game.toAttract();
  } else if (e.code === 'KeyM') {
    const on = game.audio.toggle();
    showBanner(on ? 'Sound on' : 'Sound muted', '');
    setTimeout(() => showBanner('', ''), 1200);
  }
});

if (calmModeEl) {
  calmModeEl.addEventListener('change', () => game.setCalmMode(calmModeEl.checked));
}

window.addEventListener('beforeunload', () => {
  if (signal) signal.stop();
  game.destroy();
});

boot();
