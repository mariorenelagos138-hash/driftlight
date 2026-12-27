// audio.js — Driftlight sound design, fully synthesized with the Web Audio API.
//
// No audio files: every sound is generated live, so there's nothing extra to
// ship and the bundle stays tiny. One calm ambient pad plays during a run; the
// game fires short, musical one-shots on gate hits (pitch climbs with the
// combo), misses, mote pickups, and a soft thump on each heartbeat.
//
// The AudioContext can only start after a user gesture, so ensure() is called
// from the Space keypress that begins a run. Everything is wrapped in try/catch
// and no-ops if Web Audio is unavailable, so the game never breaks on sound.

'use strict';

export function createAudio() {
  let ctx = null;
  let master = null;
  let enabled = true;
  let ambient = null; // { nodes..., stop() }

  try {
    const saved = (typeof localStorage !== 'undefined') && localStorage.getItem('driftlight.muted');
    if (saved === '1') enabled = false;
  } catch {}

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = enabled ? 0.9 : 0.0001;
      master.connect(ctx.destination);
    } catch { ctx = null; }
    return ctx;
  }

  function now() { return ctx ? ctx.currentTime : 0; }

  // A soft, round "plop": a quick downward pitch blip. The only sound the game
  // makes, fired when you clear a gate (and a brighter one for a bonus mote).
  function plop(freq, gain = 0.3) {
    if (!ctx || !enabled) return;
    const t = now();
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq * 1.9, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + 0.16);
  }

  return {
    ensure,
    isEnabled() { return enabled; },

    setEnabled(on) {
      enabled = !!on;
      try { if (typeof localStorage !== 'undefined') localStorage.setItem('driftlight.muted', enabled ? '0' : '1'); } catch {}
      if (master && ctx) {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.linearRampToValueAtTime(enabled ? 0.9 : 0.0001, ctx.currentTime + 0.08);
      }
      return enabled;
    },
    toggle() { return this.setEnabled(!enabled); },

    // No continuous ambient bed (it read as an "engine" drone). Kept as no-ops
    // so callers don't need to care.
    ambientOn() {},
    ambientOff() {},

    // Gate cleared: a soft plop that lifts a little with the combo.
    hit(combo) {
      if (!ensure() || !enabled) return;
      plop(300 * Math.pow(1.04, Math.min(combo, 10)), 0.3);
    },

    // Soft "calm-mode" pass — a gentler, lower plop.
    soft() {
      if (!ensure() || !enabled) return;
      plop(230, 0.2);
    },

    // Missed gate: silent on purpose (only good plays make a sound).
    miss() {},

    // Mote collected: a brighter plop.
    mote() {
      if (!ensure() || !enabled) return;
      plop(560, 0.24);
    },

    // Heartbeat thump removed (it added to the drone); kept as a no-op.
    beat() {},
  };
}
