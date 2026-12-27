// game.js — Driftlight game engine.
//
// Signal-agnostic on purpose: the engine never imports the Presage SDK.
// A signal adapter feeds it breathing samples through pushSignal(); the
// same engine runs in Electron (real SmartSpectra signal) and in a plain
// browser (simulated signal) with no changes. That split is what lets the
// game be tested without a camera or an API key.
//
// Coordinate system: a fixed logical canvas of W x H (see constructor),
// letterboxed into whatever real pixel size the canvas has.

'use strict';

import { createAudio } from './audio.js';

const W = 960;
const H = 600;

// Phases of a run.
const Phase = Object.freeze({
  ATTRACT: 'attract',       // idle title screen
  CALIBRATING: 'calibrating', // learning the player's breath range
  PLAYING: 'playing',
  FINISHED: 'finished',
});

const RUN_SECONDS = 75;
const CALIBRATE_SECONDS = 9;    // first-time: watch the breath to learn its range
const READY_SECONDS = 3;        // replay: we already know the range, just count in
const GATE_INTERVAL = 3.6;      // seconds between gate centers
const GATE_TRAVEL = 6.2;        // seconds a gate takes to cross the screen

// Gate travel geometry. Gates slide from GATE_X_START (off-screen right) to
// GATE_X_END (off-screen left). The lantern sits at LANTERN_X, so a gate is
// scored at exactly the moment it reaches the lantern plane — SCORE_PROG — which
// keeps the hit check in sync with what the player sees.
const GATE_X_START = W + 60;
const GATE_X_END = -60;
const LANTERN_X = Math.round(W * 0.6);
const SCORE_PROG = (GATE_X_START - LANTERN_X) / (GATE_X_START - GATE_X_END);

const RANKS = [
  { min: 0,    name: 'Spark' },
  { min: 1200, name: 'Ember' },
  { min: 2600, name: 'Lantern' },
  { min: 4200, name: 'Beacon' },
  { min: 6000, name: 'Wildfire' },
];

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
// Linear blend between two "#rrggbb" colors, returning "rgb(r,g,b)".
function lerpColor(a, b, t) {
  const pa = [parseInt(a.slice(1, 3), 16), parseInt(a.slice(3, 5), 16), parseInt(a.slice(5, 7), 16)];
  const pb = [parseInt(b.slice(1, 3), 16), parseInt(b.slice(3, 5), 16), parseInt(b.slice(5, 7), 16)];
  const c = pa.map((v, i) => Math.round(lerp(v, pb[i], t)));
  return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
}
// Night -> dawn sky palette (top, middle, horizon).
const SKY_NIGHT = ['#0a1230', '#0b1b3a', '#071427'];
const SKY_DAWN = ['#1b2a5c', '#5a5486', '#c98f5a'];

// Turn a raw SmartSpectra validation code/hint (e.g. "ChestNotVisible",
// "NoFaceFound") into one short, friendly line of camera guidance the player can
// actually act on. Unknown hints fall through unchanged (just trimmed).
function humanizeHint(raw) {
  if (!raw) return 'Center your face in the camera';
  const s = String(raw);
  const map = [
    [/no\s*face|facenotfound|nofacefound/i, 'No face detected — sit in front of the camera'],
    [/chest/i,                 'Lean back a little so your chest and shoulders show'],
    [/facetoolow|toolow/i,     'Move up — your face is a bit low in the frame'],
    [/facetoohigh|toohigh/i,   'Move down — your face is a bit high in the frame'],
    [/notcentered/i,           'Center your face in the frame'],
    [/notforward/i,            'Face the camera straight on'],
    [/motion/i,                'Hold still for a moment'],
    [/framerate|frame\s*rate/i,'Keep this window in front so the camera stays smooth'],
    [/toofar|too\s*far/i,      'Move a little closer to the camera'],
    [/tooclose|too\s*close/i,  'Move back a little from the camera'],
    [/light|dark|bright/i,     'Add more even light on your face'],
  ];
  for (const [re, msg] of map) if (re.test(s)) return msg;
  return s.length > 52 ? s.slice(0, 51) + '…' : s;
}

// Turns the SDK's arbitrary-unit breathing trace into a stable 0..1 position.
// The real signal drifts in baseline and carries occasional large spikes (face
// re-acquisition, motion), so instead of raw min/max — which one spike can
// permanently squash — we track a slow baseline (mean) and the typical
// breathing amplitude (mean absolute deviation) with time-based smoothing, and
// map the live value to 0..1 around that. Spikes are clamped before they can
// distort the statistics, and everything adapts to the actual sample rate.
class BreathNormalizer {
  constructor() { this.reset(); }
  reset() {
    this.mean = null;   // slow baseline
    this.dev = 0;       // typical breathing amplitude (mean abs deviation)
    this.samples = 0;
    this._t = 0;
  }
  push(v) {
    if (!isFinite(v)) return;
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    this.samples++;
    if (this.mean === null) { this.mean = v; this.dev = 0; this._t = now; return; }
    let dt = (now - this._t) / 1000;
    this._t = now;
    if (!(dt > 0)) dt = 1 / 30;
    if (dt > 1) dt = 1;                       // after a stall, don't lurch
    // Reject extreme spikes so a single bad frame can't stretch the range.
    if (this.dev > 1e-6) {
      const lo = this.mean - 6 * this.dev, hi = this.mean + 6 * this.dev;
      if (v < lo) v = lo; else if (v > hi) v = hi;
    }
    // Time-based EMA: baseline ~12 s (well above a breath cycle, so it tracks
    // drift, not the wave itself); amplitude ~4 s.
    const aMean = 1 - Math.exp(-dt / 12);
    const aDev = 1 - Math.exp(-dt / 4);
    this.mean += (v - this.mean) * aMean;
    this.dev += (Math.abs(v - this.mean) - this.dev) * aDev;
  }
  ready() { return this.samples > 30 && this.dev > 1e-4; }
  norm(v) {
    if (!this.ready()) return 0.5;
    // +/- ~1.6 mean-deviations fill the full travel; deep breaths reach the
    // high/low gates, calm breathing hovers near the middle.
    return clamp(0.5 + (v - this.mean) / (3.2 * this.dev), 0, 1);
  }
}

class DriftlightGame {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} opts
   * @param {(state:object)=>void} [opts.onState]  called when phase/score change
   * @param {boolean} [opts.calmMode]  no misses end the run; score only
   */
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onState = opts.onState || (() => {});
    this.calmMode = !!opts.calmMode;

    this.norm = new BreathNormalizer();

    // Latest signal from the adapter.
    this.sig = {
      breath: 0.5,       // normalized 0..1 (1 = full inhale, top)
      breathingRate: null,
      pulse: null,
      hrv: null,         // rmssd ms (feeds the calm meter)
      smile: 0,          // 0..1 happy-expression strength (warm-glow multiplier)
      valid: false,
      hint: 'Waiting for the camera…',
    };

    this.breathPos = 0.5;    // smoothed lantern position 0..1
    this.wave = [];          // recent normalized breath values for the strip
    this.WAVE_LEN = 240;

    this.phase = Phase.ATTRACT;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.hits = 0;
    this.gatesSeen = 0;
    this.calmSum = 0;
    this.calmCount = 0;

    this.gates = [];
    this.runStart = 0;
    this.calibStart = 0;
    this.lastGateAt = 0;
    this.nextHigh = true;

    this.popups = [];        // floating score text
    this.particles = [];     // spark burst on a clean gate pass
    this.motes = [];         // bonus motes you collect with a blink
    this._lastBlinkAt = 0;   // debounce blink events
    this._lastMoteAt = 0;    // last mote spawn (run time, s)
    this._smileMult = 1;     // smoothed smile score multiplier
    this._faceSeen = false;  // true once any face signal (blink/smile) arrives
    this._raf = null;
    this._last = performance.now();
    this._attractT = 0;
    this._idleSince = performance.now();
    this._calibDur = CALIBRATE_SECONDS;
    this._newBest = false;
    this._comboFlash = 0;    // brief glow when the combo climbs
    this._hbPhase = 0;       // heartbeat phase, advanced by the live pulse rate
    this._lastBeatBucket = -1; // last heartbeat index we played a thump for

    this.audio = opts.audio || createAudio();

    this.highScore = this._loadHigh();

    this._emit();
    this._loop = this._loop.bind(this);
    this._raf = requestAnimationFrame(this._loop);
  }

  // ---- public API ---------------------------------------------------------

  // Called by the signal adapter, as often as it likes.
  pushSignal(s) {
    if (typeof s.breathRaw === 'number') {
      this.norm.push(s.breathRaw);
      this.sig.breath = this.norm.norm(s.breathRaw);
    } else if (typeof s.breath === 'number') {
      this.sig.breath = clamp(s.breath, 0, 1);
    }
    if (s.breathingRate != null) this.sig.breathingRate = s.breathingRate;
    if (s.pulse != null) this.sig.pulse = s.pulse;
    if (s.hrv != null) this.sig.hrv = s.hrv;
    if (s.smile != null) { this.sig.smile = clamp(s.smile, 0, 1); this._faceSeen = true; }
    if (s.blink) { this._faceSeen = true; this._onBlink(); }
    if (s.valid != null) this.sig.valid = s.valid;
    if (s.hint != null) this.sig.hint = s.hint;
  }

  // A blink sparks the lantern and collects a nearby bonus mote (the blink is a
  // deliberate, skill-timed action — line a mote up with the lantern, then blink).
  _onBlink() {
    const now = performance.now();
    if (now - this._lastBlinkAt < 280) return; // debounce natural rapid blinks
    this._lastBlinkAt = now;
    const lx = LANTERN_X, ly = this._gy(this.breathPos);
    this._burst(lx, ly);
    if (this.phase !== Phase.PLAYING) return;
    let best = null, bestD = 95; // collection radius
    for (const mo of this.motes) {
      if (mo.collected) continue;
      const d = Math.hypot(mo.x - lx, mo.y - ly);
      if (d < bestD) { bestD = d; best = mo; }
    }
    if (best) {
      best.collected = true;
      const gained = 150;
      this.score += gained;
      this._comboFlash = 1;
      this._burst(best.x, best.y);
      try { this.audio.mote(); } catch {}
      this.popups.push({ x: best.x, y: best.y - 12, life: 1.2, text: '+' + gained + ' \u2726', good: true });
      this._emit();
    }
  }

  // Begin: calibrate first, then auto-roll into the run. On a replay we already
  // know the player's breath range, so we keep it and just count them back in.
  begin() {
    if (this.phase === Phase.PLAYING || this.phase === Phase.CALIBRATING) return;
    // Space is a user gesture, so this is where audio is allowed to start.
    try { this.audio.ensure(); } catch {}
    const replay = this.norm.ready();
    if (!replay) this.norm.reset();
    this._calibDur = replay ? READY_SECONDS : CALIBRATE_SECONDS;
    this.phase = Phase.CALIBRATING;
    this.calibStart = performance.now();
    this._resetRun();
    this._emit();
  }

  toAttract() {
    this.phase = Phase.ATTRACT;
    try { this.audio.ambientOff(); } catch {}
    this._idleSince = performance.now();
    this._emit();
  }

  setCalmMode(on) { this.calmMode = !!on; }

  destroy() { if (this._raf) cancelAnimationFrame(this._raf); this._raf = null; }

  // ---- internals ----------------------------------------------------------

  _resetRun() {
    this.score = 0; this.combo = 0; this.bestCombo = 0; this.hits = 0;
    this.gatesSeen = 0; this.calmSum = 0; this.calmCount = 0;
    this.gates = []; this.popups = []; this.particles = []; this.motes = [];
    this.nextHigh = true; this.lastGateAt = -999; this._lastMoteAt = -999; this._smileMult = 1;
  }

  _startPlaying() {
    this.phase = Phase.PLAYING;
    this.runStart = performance.now();
    this.lastGateAt = -GATE_INTERVAL; // spawn one promptly
    this._emit();
  }

  _finish() {
    this.phase = Phase.FINISHED;
    try { this.audio.ambientOff(); } catch {}
    this._newBest = this.score > this.highScore && this.score > 0;
    if (this._newBest) { this.highScore = this.score; this._saveHigh(); }
    this._idleSince = performance.now();
    this._emit();
  }

  rank() {
    let r = RANKS[0].name;
    for (const row of RANKS) if (this.score >= row.min) r = row.name;
    return r;
  }

  _calm() {
    // 0..1 steadiness-and-calm proxy from breathing rate (slow = calm), pulse
    // (low = calm) and HRV (higher rmssd = calmer, better recovery). All
    // optional; informational, never medical.
    let c = 0.5;
    const br = this.sig.breathingRate;
    if (br != null) c = clamp(1 - (br - 5) / 16, 0.2, 1); // ~5/min -> calm
    const p = this.sig.pulse;
    if (p != null) c = (c + clamp(1 - (p - 55) / 55, 0.2, 1)) / 2;
    const h = this.sig.hrv;
    if (h != null) c = (c * 2 + clamp((h - 20) / 60, 0.2, 1)) / 3; // ~80ms -> calm
    return c;
  }

  _spawnGate(nowT) {
    const high = this.nextHigh;
    this.nextHigh = !this.nextHigh;
    const prog = clamp(nowT / RUN_SECONDS, 0, 1);
    // Opening center: high gate near top (inhale), low gate near bottom, lightly
    // varied so the run doesn't feel metronomic.
    const base = high ? 0.80 : 0.20;
    const center = clamp(base + (Math.random() - 0.5) * 0.06, 0.12, 0.88);
    // The opening tightens as the run goes on — easy to start, demanding later.
    const half = lerp(0.17, 0.11, prog);
    // Past the first third, some gates drift up and down, so you have to track a
    // moving target with your breath. Amplitude grows toward the end.
    let driftA = 0, driftW = 0, driftP = 0;
    if (prog > 0.33 && Math.random() < 0.3 + 0.4 * prog) {
      driftA = lerp(0.04, 0.12, prog);
      driftW = 1.4 + Math.random() * 0.9;
      driftP = Math.random() * Math.PI * 2;
    }
    this.gates.push({ t0: nowT, center, half, high, scored: false, result: null, driftA, driftW, driftP });
  }

  // Current opening center for a gate (accounts for drifting gates).
  _gateCenter(g, runT) {
    if (!g.driftA) return g.center;
    return clamp(g.center + Math.sin(runT * g.driftW + g.driftP) * g.driftA, 0.1, 0.9);
  }

  _loop(now) {
    const dt = Math.min(0.05, (now - this._last) / 1000);
    this._last = now;
    this._attractT += dt;

    // Smooth lantern toward the breath position.
    this.breathPos = lerp(this.breathPos, this.sig.breath, 0.18);
    if (this._comboFlash > 0) this._comboFlash = Math.max(0, this._comboFlash - dt * 2.2);

    // Advance the heartbeat phase at the player's real pulse rate, so the
    // lantern visibly beats with their heart (a second live Presage signal
    // you can see, not just read).
    const bpm = this.sig.pulse != null ? clamp(this.sig.pulse, 40, 180) : 0;
    if (bpm > 0) {
      this._hbPhase += dt * (bpm / 60);
      // A soft audible thump on each new beat while playing, so you hear your
      // pulse as well as see it.
      const bucket = Math.floor(this._hbPhase);
      if (this.phase === Phase.PLAYING && bucket !== this._lastBeatBucket) {
        this._lastBeatBucket = bucket;
        try { this.audio.beat(0.6 + 0.4 * this._comboFlash); } catch {}
      }
    }

    // Record wave strip.
    this.wave.push(this.sig.breath);
    if (this.wave.length > this.WAVE_LEN) this.wave.shift();

    if (this.phase === Phase.CALIBRATING) {
      const el = (now - this.calibStart) / 1000;
      if (el >= this._calibDur && this.norm.ready()) this._startPlaying();
    } else if (this.phase === Phase.PLAYING) {
      this._updatePlay(now, dt);
    } else if (this.phase === Phase.FINISHED) {
      // Booth-friendly: drift back to the title after a while idle.
      if (now - this._idleSince > 28000) this.toAttract();
    }

    // Popups decay.
    for (const p of this.popups) { p.life -= dt; p.y -= 24 * dt; }
    this.popups = this.popups.filter((p) => p.life > 0);

    // Spark particles (gate-pass burst).
    for (const p of this.particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 140 * dt; }
    this.particles = this.particles.filter((p) => p.life > 0);

    this._draw();
    this._raf = requestAnimationFrame(this._loop);
  }

  _updatePlay(now, dt) {
    const runT = (now - this.runStart) / 1000;
    if (runT >= RUN_SECONDS) { this._finish(); return; }

    // Spawn gates a little faster as the run goes on (easy to start, busier later).
    const interval = lerp(GATE_INTERVAL, 2.4, clamp(runT / RUN_SECONDS, 0, 1));
    if (runT - this.lastGateAt >= interval) {
      this.lastGateAt = runT;
      this._spawnGate(runT);
    }

    const calm = this._calm();
    this.calmSum += calm; this.calmCount++;

    // A held smile warms the glow and boosts the score (eased, so it ramps).
    const smileTarget = 1 + 0.6 * clamp(this.sig.smile, 0, 1);
    this._smileMult = lerp(this._smileMult, smileTarget, 0.12);

    // Occasionally float a bonus mote across the lane. Raise the lantern to it
    // with your breath, then blink to collect it — breath + blink skill combo.
    // Only when blink detection is actually live, so there are never motes you
    // can't collect.
    if (this._faceSeen && runT - this._lastMoteAt >= 7.5) {
      this._lastMoteAt = runT;
      this.motes.push({ t0: runT, x: GATE_X_START, y: this._gy(0.3 + Math.random() * 0.4), collected: false });
    }
    for (const mo of this.motes) {
      const prog = (runT - mo.t0) / GATE_TRAVEL;
      mo.x = lerp(GATE_X_START, GATE_X_END, prog);
    }
    this.motes = this.motes.filter((mo) => !mo.collected && (runT - mo.t0) / GATE_TRAVEL < 1.1);

    // Score each gate exactly when it reaches the lantern plane (SCORE_PROG),
    // so the check lands on the frame the player sees the gate at the lantern.
    for (const g of this.gates) {
      const prog = (runT - g.t0) / GATE_TRAVEL; // 0 at right edge, 1 at left edge
      if (!g.scored && prog >= SCORE_PROG) {
        g.scored = true;
        this.gatesSeen++;
        const gc = this._gateCenter(g, runT);
        const within = Math.abs(this.breathPos - gc) <= g.half;
        if (within) {
          g.result = 'hit';
          this.hits++;
          this.combo++;
          this.bestCombo = Math.max(this.bestCombo, this.combo);
          this._comboFlash = 1;
          this._burst(LANTERN_X, this._gy(gc));
          try { this.audio.hit(this.combo); } catch {}
          const gained = Math.round((100 + Math.min(this.combo, 10) * 10) * (0.6 + 0.8 * calm) * this._smileMult);
          this.score += gained;
          this.popups.push({ x: LANTERN_X, y: this._gy(gc) - 22, life: 1.1, text: '+' + gained, good: true });
        } else if (this.calmMode) {
          // Calm mode never fails: a near-miss still drifts through for a small
          // reward and keeps the combo. For accessibility / wind-down play.
          g.result = 'soft';
          this.combo++;
          this.bestCombo = Math.max(this.bestCombo, this.combo);
          try { this.audio.soft(); } catch {}
          const gained = Math.round((40 + Math.min(this.combo, 10) * 6) * (0.6 + 0.8 * calm) * this._smileMult);
          this.score += gained;
          this.popups.push({ x: LANTERN_X, y: this._gy(this.breathPos) - 22, life: 1.0, text: '+' + gained, good: true });
        } else {
          g.result = 'miss';
          this.combo = 0;
          try { this.audio.miss(); } catch {}
          this.popups.push({ x: LANTERN_X, y: this._gy(this.breathPos) - 22, life: 1.0, text: 'drift', good: false });
        }
        this._emit();
      }
    }
    // Drop gates that have fully crossed.
    this.gates = this.gates.filter((g) => (runT - g.t0) / GATE_TRAVEL < 1.15);
  }

  // Map normalized breath (0 bottom .. 1 top) to a y pixel inside the play area.
  _gy(n) {
    const top = 90, bottom = H - 150;
    return lerp(bottom, top, clamp(n, 0, 1));
  }

  // A short spark burst when the lantern clears a gate cleanly.
  _burst(x, y) {
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 130;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 30,
        life: 0.5 + Math.random() * 0.5,
      });
    }
  }

  // ---- rendering ----------------------------------------------------------

  // The sky, water and vignette gradients depend only on the fixed 960x600
  // design space, so build them once instead of allocating three gradients
  // every frame.
  _buildGradients() {
    const ctx = this.ctx;
    const wy = H - 150;
    const water = ctx.createLinearGradient(0, wy, 0, H);
    water.addColorStop(0, 'rgba(40,90,140,0.35)');
    water.addColorStop(1, 'rgba(10,30,60,0.6)');
    const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.8);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.38)');
    this._grad = { sky: null, water, vig };
    this._skyDawnQ = -1;
  }

  // How far into "dawn" the scene is, 0 (night) .. 1 (sunrise). The sky warms as
  // the run progresses, so a full run feels like a journey from night to sunrise;
  // it holds at dawn on the results screen and resets to night on the title.
  _dawn() {
    if (this.phase === Phase.PLAYING) {
      const runT = (performance.now() - this.runStart) / 1000;
      return clamp(runT / RUN_SECONDS, 0, 1);
    }
    if (this.phase === Phase.FINISHED) return 1;
    return 0;
  }

  // Rebuild the sky gradient only when the dawn factor moves a step, so we still
  // avoid allocating a gradient every frame.
  _ensureSky(dawn) {
    const q = Math.round(dawn * 20) / 20;
    if (q === this._skyDawnQ && this._grad.sky) return;
    this._skyDawnQ = q;
    const ctx = this.ctx;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, lerpColor(SKY_NIGHT[0], SKY_DAWN[0], q));
    sky.addColorStop(0.6, lerpColor(SKY_NIGHT[1], SKY_DAWN[1], q));
    sky.addColorStop(1, lerpColor(SKY_NIGHT[2], SKY_DAWN[2], q));
    this._grad.sky = sky;
  }

  _draw() {
    const ctx = this.ctx;
    if (!this._grad) this._buildGradients();
    const cw = this.canvas.width, ch = this.canvas.height;
    // Letterbox transform.
    const scale = Math.min(cw / W, ch / H);
    const ox = (cw - W * scale) / 2, oy = (ch - H * scale) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#05070f';
    ctx.fillRect(0, 0, cw, ch);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);

    this._drawSky();
    this._drawWater();

    if (this.phase === Phase.ATTRACT) { this._drawAttract(); return; }

    this._drawGates();
    this._drawMotes();
    this._drawLantern();
    this._drawParticles();
    this._drawVignette();
    this._drawWaveStrip();
    this._drawHud();

    if (this.phase === Phase.CALIBRATING) this._drawCalibrate();
    if (this.phase === Phase.FINISHED) this._drawFinished();
  }

  _drawSky() {
    const ctx = this.ctx;
    const dawn = this._dawn();
    this._ensureSky(dawn);
    ctx.fillStyle = this._grad.sky;
    ctx.fillRect(0, 0, W, H);
    // Stars fade out as the sky brightens toward dawn.
    const starA = 0.25 * (1 - dawn);
    if (starA > 0.01) {
      ctx.fillStyle = 'rgba(200,220,255,0.5)';
      for (let i = 0; i < 60; i++) {
        const x = (i * 97) % W;
        const y = (i * 53) % (H - 200);
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(this._attractT * 0.6 + i));
        ctx.globalAlpha = starA * tw;
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
    // A sun that rises over the horizon as dawn grows.
    if (dawn > 0.02) {
      const wy = H - 150;
      const sy = lerp(wy + 40, wy - 70, dawn); // climbs above the water
      const sunGlow = ctx.createRadialGradient(W * 0.5, sy, 4, W * 0.5, sy, 150);
      sunGlow.addColorStop(0, 'rgba(255,220,150,' + (0.55 * dawn) + ')');
      sunGlow.addColorStop(0.4, 'rgba(255,170,90,' + (0.25 * dawn) + ')');
      sunGlow.addColorStop(1, 'rgba(255,150,70,0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 0.5 * dawn;
      ctx.fillStyle = '#ffe3a8';
      ctx.beginPath(); ctx.arc(W * 0.5, sy, 26, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  _drawWater() {
    const ctx = this.ctx;
    const wy = H - 150;
    ctx.fillStyle = this._grad.water;
    ctx.beginPath();
    ctx.moveTo(0, wy);
    for (let x = 0; x <= W; x += 20) {
      const y = wy + Math.sin(x * 0.02 + this._attractT * 1.2) * 4;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath();
    ctx.fill();
  }

  _drawVignette() {
    const ctx = this.ctx;
    ctx.fillStyle = this._grad.vig;
    ctx.fillRect(0, 0, W, H);
  }

  _drawGates() {
    const ctx = this.ctx;
    const runT = this.phase === Phase.PLAYING ? (performance.now() - this.runStart) / 1000 : -1;
    for (const g of this.gates) {
      const prog = (runT - g.t0) / GATE_TRAVEL;
      const x = lerp(GATE_X_START, GATE_X_END, prog);
      const topY = 70, botY = H - 150;
      const gc = this._gateCenter(g, runT);
      const openTop = this._gy(gc + g.half); // smaller y (higher)
      const openBot = this._gy(gc - g.half); // larger y (lower)
      // Neutral until scored, then green (hit), gold (calm-mode soft), red (miss).
      let edge = '#8fb0e6', fill = 'rgba(70,95,150,0.45)';
      if (g.result === 'hit') { edge = '#8ef0bd'; fill = 'rgba(70,170,120,0.5)'; }
      else if (g.result === 'soft') { edge = '#ffd37a'; fill = 'rgba(180,150,70,0.45)'; }
      else if (g.result === 'miss') { edge = '#f0a0a0'; fill = 'rgba(170,80,80,0.45)'; }
      const pw = 14;
      // Solid pillars above and below the opening (the gap between is clear).
      ctx.fillStyle = fill;
      this._roundRect(x - pw / 2, topY, pw, openTop - topY, 6); ctx.fill();
      this._roundRect(x - pw / 2, openBot, pw, botY - openBot, 6); ctx.fill();
      // Bright caps at the opening edges.
      ctx.fillStyle = edge;
      this._roundRect(x - 16, openTop - 5, 32, 5, 2); ctx.fill();
      this._roundRect(x - 16, openBot, 32, 5, 2); ctx.fill();
      // Soft glow filling the opening, so the pass-through reads at a glance.
      const gg = ctx.createLinearGradient(x - 10, 0, x + 10, 0);
      gg.addColorStop(0, 'rgba(255,220,150,0)');
      gg.addColorStop(0.5, g.result === 'miss' ? 'rgba(240,150,150,0.18)' : 'rgba(255,220,150,0.20)');
      gg.addColorStop(1, 'rgba(255,220,150,0)');
      ctx.fillStyle = gg;
      ctx.fillRect(x - 10, openTop, 20, openBot - openTop);
      // Anticipation chevron: up = inhale for a high gate, down = exhale for a low one.
      if (!g.scored) {
        const cyc = (openTop + openBot) / 2;
        ctx.strokeStyle = 'rgba(230,240,255,0.55)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        if (g.high) { ctx.moveTo(x - 9, cyc + 5); ctx.lineTo(x, cyc - 5); ctx.lineTo(x + 9, cyc + 5); }
        else { ctx.moveTo(x - 9, cyc - 5); ctx.lineTo(x, cyc + 5); ctx.lineTo(x + 9, cyc - 5); }
        ctx.stroke();
      }
    }
  }

  _drawLantern() {
    const ctx = this.ctx;
    const x = LANTERN_X;
    const y = this._gy(this.breathPos);
    const t = this._attractT;
    // Heartbeat "thump": a quick flare at the start of each beat that decays,
    // paced by the live pulse. 0 when no pulse is available yet.
    const frac = this._hbPhase - Math.floor(this._hbPhase);
    const hb = this.sig.pulse != null ? Math.exp(-frac * 5) : 0; // ~0..1 per beat
    const sm = clamp(this.sig.smile, 0, 1);                      // smile warms + blooms
    const r = 42 + 14 * this.breathPos + 8 * this._comboFlash + 5 * hb + 12 * sm;

    // Reflection pooled on the water surface under the lantern.
    const wy = H - 150;
    const refl = ctx.createRadialGradient(x, wy + 10, 2, x, wy + 10, 60);
    refl.addColorStop(0, 'rgba(255,170,90,0.20)');
    refl.addColorStop(1, 'rgba(255,150,70,0)');
    ctx.save();
    ctx.translate(x, wy + 10);
    ctx.scale(1, 0.35);
    ctx.fillStyle = refl;
    ctx.beginPath(); ctx.arc(0, 0, 60, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // Glow (pulses with the breath, flares on a combo).
    const glow = ctx.createRadialGradient(x, y, 2, x, y, r);
    glow.addColorStop(0, 'rgba(255,' + Math.round(214 + 30 * sm) + ',130,' + clamp(0.85 + 0.1 * this._comboFlash + 0.12 * hb + 0.15 * sm, 0, 1) + ')');
    glow.addColorStop(0.5, 'rgba(255,' + Math.round(150 + 40 * sm) + ',70,' + (0.42 + 0.2 * sm) + ')');
    glow.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    // Paper lantern body.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(t * 1.4) * 0.05);
    ctx.fillStyle = '#ffdca0';
    ctx.strokeStyle = '#c97b3a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 15, 20, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff914d';
    ctx.beginPath(); ctx.arc(0, 2, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  _drawMotes() {
    const ctx = this.ctx;
    const t = this._attractT;
    for (const mo of this.motes) {
      if (mo.collected) continue;
      const pulse = 0.6 + 0.4 * Math.sin(t * 5 + mo.t0);
      const r = 9 + 3 * pulse;
      const g = ctx.createRadialGradient(mo.x, mo.y, 1, mo.x, mo.y, r + 8);
      g.addColorStop(0, 'rgba(180,240,255,' + (0.9 * pulse) + ')');
      g.addColorStop(0.5, 'rgba(120,200,255,0.4)');
      g.addColorStop(1, 'rgba(120,200,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(mo.x, mo.y, r + 8, 0, Math.PI * 2); ctx.fill();
      // Four-point sparkle.
      ctx.strokeStyle = 'rgba(230,250,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mo.x - r, mo.y); ctx.lineTo(mo.x + r, mo.y);
      ctx.moveTo(mo.x, mo.y - r); ctx.lineTo(mo.x, mo.y + r);
      ctx.stroke();
    }
  }

  _drawParticles() {
    const ctx = this.ctx;
    for (const p of this.particles) {
      const a = clamp(p.life, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = '#ffd37a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.4 * a + 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawWaveStrip() {
    const ctx = this.ctx;
    const x0 = 24, y0 = H - 128, w = W - 48, h = 80;
    ctx.fillStyle = 'rgba(8,14,28,0.72)';
    ctx.strokeStyle = 'rgba(120,150,210,0.35)';
    ctx.lineWidth = 1;
    this._roundRect(x0, y0, w, h, 10); ctx.fill(); ctx.stroke();
    // Midline.
    ctx.strokeStyle = 'rgba(120,150,210,0.2)';
    ctx.beginPath(); ctx.moveTo(x0, y0 + h / 2); ctx.lineTo(x0 + w, y0 + h / 2); ctx.stroke();
    // Wave.
    ctx.strokeStyle = this.sig.valid ? '#6fd3ff' : '#8a90a5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const n = this.wave.length;
    for (let i = 0; i < n; i++) {
      const xx = x0 + (i / (this.WAVE_LEN - 1)) * w;
      const yy = y0 + h - this.wave[i] * h;
      if (i === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
    }
    ctx.stroke();
    ctx.fillStyle = 'rgba(180,200,230,0.8)';
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('live breathing signal', x0 + 10, y0 + 16);
    // Signal status chip on the right of the strip header.
    const locked = this.sig.valid;
    ctx.textAlign = 'right';
    ctx.fillStyle = locked ? '#7ef0b0' : '#ffcf8a';
    ctx.fillText(locked ? '\u25cf signal locked' : '\u25cf searching\u2026', x0 + w - 10, y0 + 16);
    ctx.textAlign = 'left';
  }

  _drawHud() {
    const ctx = this.ctx;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#eaf0ff';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('Score ' + this.score, 24, 36);
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = '#9fb0d0';
    const br = this.sig.breathingRate != null ? this.sig.breathingRate.toFixed(0) : '\u2014';
    const pr = this.sig.pulse != null ? this.sig.pulse.toFixed(0) : '\u2014';
    const hv = this.sig.hrv != null ? this.sig.hrv.toFixed(0) : '\u2014';
    ctx.fillText('Breathing ' + br + '/min', 24, 58);
    ctx.fillText('Pulse ' + pr + ' bpm', 170, 58);
    ctx.fillText('HRV ' + hv + ' ms', 300, 58);
    // Calm meter — kept on the LEFT so the top-right stays clear for the
    // camera preview in the Electron build.
    const calm = this._calm();
    ctx.fillStyle = '#9fb0d0';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('calm', 24, 84);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    this._roundRect(66, 75, 120, 10, 5); ctx.fill();
    ctx.fillStyle = '#7ef0b0';
    this._roundRect(66, 75, 120 * calm, 10, 5); ctx.fill();
    // Smile multiplier (a facial signal) — shows only while you're smiling.
    if (this._smileMult > 1.05) {
      ctx.fillStyle = '#ffd37a';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('\u263a smile x' + this._smileMult.toFixed(1), 200, 84);
    }
    // Timer + combo, centered (also away from the camera preview).
    if (this.phase === Phase.PLAYING) {
      const left = Math.max(0, RUN_SECONDS - (performance.now() - this.runStart) / 1000);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#eaf0ff';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText(left.toFixed(0) + 's', W / 2, 36);
    }
    if (this.combo > 1) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd37a';
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.fillText('combo x' + this.combo, W / 2, 60);
    }
    // Popups.
    for (const p of this.popups) {
      ctx.globalAlpha = clamp(p.life, 0, 1);
      ctx.textAlign = 'center';
      ctx.fillStyle = p.good ? '#9df0bd' : '#f0a0a0';
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;
  }

  _drawCalibrate() {
    const ctx = this.ctx;
    const el = (performance.now() - this.calibStart) / 1000;
    const left = Math.max(0, this._calibDur - el);
    const waiting = left <= 0 && !this.norm.ready(); // time's up but no breath range yet
    this._panel();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#eaf0ff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(this._calibDur <= READY_SECONDS ? 'Get ready…' : 'Breathe normally…', W / 2, H / 2 - 20);
    ctx.font = '16px system-ui, sans-serif';
    let sub;
    if (this.sig.valid && this.norm.ready()) {
      ctx.fillStyle = '#7ef0b0';
      sub = 'Breath locked — here we go';
    } else if (this.sig.valid) {
      ctx.fillStyle = '#9fb0d0';
      sub = 'Learning your breath… keep breathing normally';
    } else {
      ctx.fillStyle = '#ffcf8a';
      sub = humanizeHint(this.sig.hint);
    }
    ctx.fillText(sub, W / 2, H / 2 + 12);
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillStyle = '#ffd37a';
    ctx.fillText(waiting ? '…' : Math.ceil(left) + '', W / 2, H / 2 + 52);
  }

  _drawFinished() {
    const ctx = this.ctx;
    this._panel();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#eaf0ff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('Driftlight', W / 2, H / 2 - 92);
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillStyle = '#ffd37a';
    ctx.fillText(this.rank(), W / 2, H / 2 - 44);
    ctx.fillStyle = '#eaf0ff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(this.score + ' points', W / 2, H / 2);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = '#9fb0d0';
    const avgCalm = this.calmCount ? Math.round((this.calmSum / this.calmCount) * 100) : 0;
    ctx.fillText('gates caught ' + this.hits + '/' + this.gatesSeen + '   best combo x' + this.bestCombo + '   calm ' + avgCalm + '%', W / 2, H / 2 + 30);
    if (this._newBest) {
      ctx.fillStyle = '#ffd37a';
      ctx.font = 'bold 17px system-ui, sans-serif';
      ctx.fillText('★ NEW BEST ★', W / 2, H / 2 + 56);
    } else {
      ctx.fillStyle = '#7fb0ff';
      ctx.fillText('best ' + this.highScore, W / 2, H / 2 + 54);
    }
    ctx.fillStyle = '#cfe0ff';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText('Press  Space  to play again', W / 2, H / 2 + 92);
  }

  _drawAttract() {
    const ctx = this.ctx;
    this._drawWaveStrip();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffdca0';
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.fillText('Driftlight', W / 2, H / 2 - 40);
    ctx.fillStyle = '#cfe0ff';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText('A game you play by breathing. No hands.', W / 2, H / 2);
    ctx.fillStyle = '#9fb0d0';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText('Inhale to lift the lantern, exhale to let it fall.', W / 2, H / 2 + 26);
    ctx.fillText('Guide it through the gates in time with your breath.', W / 2, H / 2 + 46);
    if (this._faceSeen) {
      ctx.fillStyle = '#9ad0ff';
      ctx.fillText('Blink to spark a mote \u2726   ·   Smile to burn brighter \u263a', W / 2, H / 2 + 68);
    }
    if (this.highScore > 0) {
      ctx.fillStyle = '#7fb0ff';
      ctx.font = '14px system-ui, sans-serif';
      ctx.fillText('best ' + this.highScore, W / 2, H / 2 + 90);
    }
    const pulse = 0.5 + 0.5 * Math.sin(this._attractT * 2);
    ctx.globalAlpha = 0.6 + 0.4 * pulse;
    ctx.fillStyle = '#ffd37a';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('Press  Space  to begin', W / 2, H / 2 + 118);
    ctx.globalAlpha = 1;
    // Live camera guidance, so the player can get in frame before starting.
    ctx.font = '14px system-ui, sans-serif';
    if (this.sig.valid) {
      ctx.fillStyle = '#7ef0b0';
      ctx.fillText('\u2713 Camera ready — your breath is being detected', W / 2, H / 2 + 146);
    } else {
      ctx.fillStyle = '#ffcf8a';
      ctx.fillText(humanizeHint(this.sig.hint), W / 2, H / 2 + 146);
    }
    ctx.fillStyle = 'rgba(160,185,230,0.55)';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('Headphones recommended \u00b7 press  M  to mute', W / 2, H / 2 + 168);
  }

  _panel() {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(5,8,18,0.72)';
    this._roundRect(W / 2 - 260, H / 2 - 130, 520, 280, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(120,150,210,0.35)';
    ctx.lineWidth = 1; ctx.stroke();
  }

  _roundRect(x, y, w, h, r) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  _emit() {
    this.onState({
      phase: this.phase, score: this.score, combo: this.combo,
      rank: this.rank(), highScore: this.highScore,
      breathingRate: this.sig.breathingRate, pulse: this.sig.pulse,
      valid: this.sig.valid, hint: this.sig.hint,
    });
  }

  _loadHigh() {
    try { return parseInt(localStorage.getItem('driftlight_high') || '0', 10) || 0; }
    catch { return 0; }
  }
  _saveHigh() {
    try { localStorage.setItem('driftlight_high', String(this.highScore)); } catch {}
  }
}

export { DriftlightGame, Phase, RUN_SECONDS, humanizeHint };
