// signal-smartspectra.js — real Presage SmartSpectra signal adapter.
//
// Runs in the Electron renderer. It owns the renderer-side SmartSpectraSDK,
// which acquires the camera and streams contactless metrics. It translates
// those metrics into the generic samples the game engine consumes, so the
// engine itself never depends on the SDK.
//
// Live signals used by Driftlight:
//   - breathing.upperTrace  -> breathRaw (the lantern's vertical position)
//   - breathing.rate        -> breathingRate (HUD + calm score)
//   - cardio.pulseRate      -> pulse (HUD + calm score)

'use strict';

const {
  SmartSpectraSDK,
  ProcessingStatus,
  ValidationCode,
  breathingMetrics,
  cardioMetrics,
} = require('@smartspectra/node-sdk/renderer');
const { decodeMetrics } = require('@smartspectra/node-sdk/messages');

function last(arr) {
  if (!arr || arr.length === 0) return null;
  return arr[arr.length - 1];
}

export function createSmartSpectraSignal(game, opts) {
  const apiKey = opts.apiKey;
  const videoEl = opts.videoEl || null;
  const onStatus = opts.onStatus || (() => {});

  let sdk = null;
  let started = false;

  const VALIDATION_NAMES = Object.fromEntries(
    Object.entries(ValidationCode).map(([k, v]) => [v, k.replace(/^k/, '')]),
  );

  function build() {
    sdk = new SmartSpectraSDK({
      apiKey,
      requestedMetrics: [...breathingMetrics, ...cardioMetrics],
      enableAccumulatedOutput: false,
    });

    // Fires only for SDK-acquired streams; Driftlight supplies its own stream
    // in start(), so this is a safety net if that acquisition is skipped.
    sdk.on('streamAvailable', (stream) => {
      if (videoEl) {
        videoEl.srcObject = stream;
        videoEl.play().catch(() => {});
      }
    });

    sdk.on('validationStatus', (code, tsUs, hint) => {
      const name = VALIDATION_NAMES[code] || `Code(${code})`;
      const ok = code === ValidationCode.kOk;
      game.pushSignal({ valid: ok, hint: ok ? 'Signal locked' : (hint || name) });
      onStatus({ type: 'validation', ok, name, hint });
    });

    sdk.on('processingStatus', (status) => {
      onStatus({ type: 'processing', status });
    });

    sdk.on('metrics', (buf) => {
      let m;
      try { m = decodeMetrics(buf); } catch { return; }
      if (!m || typeof m !== 'object') return;
      const sample = {};
      const trace = last(m.breathing && m.breathing.upperTrace);
      if (trace && typeof trace.value === 'number') sample.breathRaw = trace.value;
      const rate = last(m.breathing && m.breathing.rate);
      if (rate && typeof rate.value === 'number') sample.breathingRate = rate.value;
      const pulse = last(m.cardio && m.cardio.pulseRate);
      if (pulse && typeof pulse.value === 'number') sample.pulse = pulse.value;
      if (Object.keys(sample).length) game.pushSignal(sample);
    });

    sdk.on('error', (code, message, retryable) => {
      onStatus({ type: 'error', code, message, retryable });
      game.pushSignal({ valid: false, hint: 'Camera/SDK error: ' + message });
    });
  }

  async function start() {
    if (started) return;
    started = true;
    if (!sdk) build();
    try {
      // Acquire a modest-resolution stream ourselves. 1280x720 RGBA frames over
      // the renderer->main IPC can starve the measurement on modest hardware and
      // trip "frame rate too low" (error 14). 640x480 keeps the rate high.
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
          audio: false,
        });
        if (videoEl) { videoEl.srcObject = stream; videoEl.play().catch(() => {}); }
        sdk.useMediaStream(stream);
      } catch (e) {
        // Fall back to the SDK's own camera acquisition (emits streamAvailable).
      }
      await sdk.start();
    } catch (err) {
      started = false;
      onStatus({ type: 'error', code: err.code || 'JS', message: err.message, retryable: false });
      throw err;
    }
  }

  async function stop() {
    started = false;
    try { if (sdk) await sdk.stop(); } catch {}
    if (videoEl) videoEl.srcObject = null;
    if (sdk) { try { sdk.destroy(); } catch {} sdk = null; }
  }

  return { start, stop };
}
