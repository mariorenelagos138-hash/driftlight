// signal-sim.js — a synthetic breathing signal.
//
// Used to develop and demo the game without a camera or an API key. It is
// NOT part of a contest submission run (the submission must show the real
// Presage signal), but it lets anyone try the gameplay, and it is how the
// game is tested in a plain browser.
//
// Produces the same shape the real adapter emits: { breathRaw, breathingRate,
// pulse, valid, hint }. breathRaw is an arbitrary-unit trace, exactly like the
// SDK's breathing upperTrace — the game normalizes it.

'use strict';

export function startSimSignal(game, opts = {}) {
  const ratePerMin = opts.rate || 7.5;     // calm-ish breathing
  let t = 0;
  let manualTarget = null;                 // pointer override for testing

  const el = game.canvas;
  function onMove(e) {
    const r = el.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    manualTarget = 1 - clamp(y, 0, 1);     // top of canvas = full inhale
  }
  function onLeave() { manualTarget = null; }
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerleave', onLeave);

  const period = 60 / ratePerMin;          // seconds per breath
  let baseline = 100;                       // arbitrary drifting baseline
  const amp = 40;
  let nextBlink = 2.5;                      // seconds until the next simulated blink

  const id = setInterval(() => {
    t += 0.033;
    baseline += Math.sin(t * 0.05) * 0.2;  // slow drift to exercise normalizer
    let phase = Math.sin((t / period) * Math.PI * 2);
    if (manualTarget != null) {
      // Ease the wave toward the pointer so a tester can aim at a gate.
      phase = (manualTarget - 0.5) * 2;
    }
    const noise = (Math.random() - 0.5) * 2;
    const breathRaw = baseline + phase * amp + noise;
    const sample = {
      breathRaw,
      breathingRate: ratePerMin + Math.sin(t * 0.1) * 0.6,
      pulse: 70 + Math.sin(t * 0.07) * 4,
      hrv: 48 + Math.sin(t * 0.08) * 14,              // rmssd ms, drifts
      smile: Math.max(0, Math.sin(t * 0.25)),         // periodic "smile" 0..1
      valid: true,
      hint: 'Simulated signal',
    };
    // Occasional simulated blink event.
    if (t >= nextBlink) { sample.blink = true; nextBlink = t + 2.2 + Math.random() * 1.6; }
    game.pushSignal(sample);
  }, 33);

  return function stop() {
    clearInterval(id);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerleave', onLeave);
  };
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
