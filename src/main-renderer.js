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

import { DriftlightGame } from './game.js';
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
  canvas.width = Math.round(r.width * (window.devicePixelRatio || 1));
  canvas.height = Math.round(r.height * (window.devicePixelRatio || 1));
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
      else if (st.type === 'validation' && !st.ok) showBanner(st.hint || 'Line up your face with the camera', 'warn');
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
