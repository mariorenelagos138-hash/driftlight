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
//   - cardio.pulseRate      -> pulse (lantern heartbeat glow + HUD + calm)
//   - cardio.hrv.rmssd      -> hrv (calm meter + HUD)
// Face metrics (blink/smile) are parsed below but not requested: on this
// win32-x64 runtime requesting them puts the whole pipeline into a terminal
// error, so they stay dormant and the parsing is a harmless no-op.

'use strict';

const {
  SmartSpectraSDK,
  ProcessingStatus,
  ValidationCode,
  breathingMetrics,
  cardioMetrics,
} = require('@smartspectra/node-sdk/renderer');
const { decodeMetrics } = require('@smartspectra/node-sdk/messages');

const EXPRESSION_HAPPY = 5; // presage.smartspectra.ExpressionType.HAPPY

function last(arr) {
  if (!arr || arr.length === 0) return null;
  return arr[arr.length - 1];
}
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

export function createSmartSpectraSignal(game, opts) {
  const apiKey = opts.apiKey;
  const videoEl = opts.videoEl || null;
  const onStatus = opts.onStatus || (() => {});

  let sdk = null;
  let started = false;
  let lastBlink = false;       // for rising-edge blink detection
  let currentStream = null;    // host-supplied MediaStream, re-bound on recovery
  let everRunning = false;     // seen kRunning at least once this session
  let recovering = false;      // a reset()+start() cycle is in flight
  let recoverTimer = null;

  const VALIDATION_NAMES = Object.fromEntries(
    Object.entries(ValidationCode).map(([k, v]) => [v, k.replace(/^k/, '')]),
  );

  // The SmartSpectra session can end on its own mid-game — most often
  // kSustainedLowFrameRate (14): while the game renders, the camera frame rate
  // dips below the threshold, the SDK ends the session, and every later frame
  // trips kInvalidState. When that happens the breathing signal just stops and
  // the lantern freezes. So whenever the pipeline drops out of Running (or
  // errors) while we still want to play, rebuild it and start again. The brief
  // gap shows as "searching" in the HUD, then the signal resumes.
  async function recover(why) {
    if (!started || recovering) return;
    recovering = true;
    everRunning = false;
    onStatus({ type: 'recover', why });
    game.pushSignal({ valid: false, hint: 'Reconnecting signal…' });
    try {
      try { await sdk.reset(); } catch {}
      if (currentStream) { try { sdk.useMediaStream(currentStream); } catch {} }
      await sdk.start();
      recovering = false;
    } catch (e) {
      // Pipeline not ready yet — back off briefly and try again.
      recovering = false;
      if (started) {
        clearTimeout(recoverTimer);
        recoverTimer = setTimeout(() => recover('retry'), 1500);
      }
    }
  }

  function build() {
    sdk = new SmartSpectraSDK({
      apiKey,
      // Face metrics (landmarks/blink/expression) put the SDK pipeline into a
      // terminal error state on this win32-x64 runtime, which drops ALL frames —
      // so we request only breathing + cardio (breathing waveform + rate, pulse,
      // HRV), which run reliably. Blink/smile parsing below stays as a no-op.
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
      if (status === ProcessingStatus.kRunning) { everRunning = true; return; }
      // Only treat a drop as a fault once we've actually been Running (so the
      // normal kUninitialized -> kStarting -> kRunning climb on first start
      // doesn't trigger a spurious recovery).
      if (started && everRunning && !recovering &&
          (status === ProcessingStatus.kError || status === ProcessingStatus.kIdle)) {
        recover('status:' + status);
      }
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
      const hrv = last(m.cardio && m.cardio.hrv);
      if (hrv && typeof hrv.rmssd === 'number') sample.hrv = hrv.rmssd;
      // Smile strength from the HAPPY expression confidence (0..1).
      const expr = last(m.face && m.face.expression);
      if (expr && Array.isArray(expr.scores)) {
        const happy = expr.scores.find((x) => x && x.type === EXPRESSION_HAPPY);
        if (happy && typeof happy.confidence === 'number') sample.smile = clamp01(happy.confidence / 100);
      }
      // Blink as a one-shot event on the rising edge of detection.
      const blink = last(m.face && m.face.blinking);
      if (blink && typeof blink.detected === 'boolean') {
        if (blink.detected && !lastBlink) sample.blink = true;
        lastBlink = blink.detected;
      }
      if (Object.keys(sample).length) game.pushSignal(sample);
    });

    sdk.on('error', (code, message, retryable) => {
      onStatus({ type: 'error', code, message, retryable });
      game.pushSignal({ valid: false, hint: 'Camera/SDK error: ' + message });
      // Most errors end the session (e.g. 14 kSustainedLowFrameRate). Rebuild
      // and resume so one frame-rate dip doesn't freeze the game for good.
      if (started) recover('error:' + code);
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
        currentStream = stream;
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
    recovering = false;
    everRunning = false;
    clearTimeout(recoverTimer);
    try { if (sdk) await sdk.stop(); } catch {}
    if (videoEl) videoEl.srcObject = null;
    if (sdk) { try { sdk.destroy(); } catch {} sdk = null; }
    currentStream = null;
  }

  return { start, stop };
}
