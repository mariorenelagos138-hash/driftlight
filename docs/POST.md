<!--
POST FINAL para DEV.to — listo para copiar y pegar.
Antes de publicar solo faltan 2 cosas:
  1) Pega el enlace del VIDEO donde dice [PEGA AQUI EL ENLACE DEL VIDEO].
  2) Sube 1 captura/GIF del juego como imagen de portada (cover image) en DEV.
Etiquetas: presagechallenge, javascript, electron, game
Categoria sugerida: "Best Game or Interactive Experience".
Titulo sugerido: Driftlight — a game you play with your breath
-->

*This is a submission for the [Presage SmartSpectra SDK Challenge](https://dev.to/challenges/presage-2026-12-09).*

## Prize Categories

Entering **both** open prize categories (it also stands as an overall entry):

- **Best Game or Interactive Experience** — Driftlight is a real arcade game driven entirely by your live breathing signal.
- **Best Accessibility or Wellbeing Use** — it is fully hands-free, has a no-fail *Calm mode* for wind-down play, shows the live signal on screen, and handles camera consent and data transparently (see below).

## What I Built

**Driftlight** is a calm arcade game with an unusual controller: **your breath**. No keyboard, no mouse — just you, breathing in front of a webcam.

The Presage SmartSpectra SDK reads my **breathing waveform** from the camera, and Driftlight maps it straight onto a floating paper lantern. Breathe in, the lantern rises. Breathe out, it drifts down. Gates scroll toward you — some high, some low — and you thread the lantern through them by timing your breath.

But breathing is only the controller for the *position*. Driftlight layers on five more live signals so your whole body plays: your **pulse** makes the lantern's glow beat with your heart, your **breathing rate** and **HRV** drive a *calm* meter that pays out more when you're relaxed, a **blink** sparks the lantern to collect floating bonus motes, and a **smile** makes it bloom and multiplies your score. Unlike the calm "sandboxes" in the challenge, Driftlight is a real **skill arcade game** — score, combos, ranks — that just happens to have no buttons.

The live signal stays on screen the whole time as a moving waveform, so you literally watch your own breath steering the game. And because it needs no hands, anyone who can breathe in front of a camera can play it.

## Demo

🎥 **[PEGA AQUI EL ENLACE DEL VIDEO]**

You'll see the live camera preview, the breathing waveform reacting to real breaths, the lantern rising and falling with each one, gates being cleared, and the breathing-rate and pulse readouts on screen.

## Live Signals Used

Driftlight is driven by **six** live Presage signals, each mapped to something you can *see*:

- **Breathing waveform** (`breathing.upperTrace`) → the lantern's live vertical position. The core control signal, updating continuously.
- **Breathing rate** (`breathing.rate`) → the *calm* score multiplier + on-screen readout.
- **Pulse rate** (`cardio.pulseRate`) → the lantern's glow **beats with your heart**, in real time, at your bpm.
- **Heart-rate variability** (`cardio.hrv.rmssd`) → folded into the *calm* meter (higher HRV = calmer) + on-screen readout.
- **Blink** (`face.blinking`) → each blink **sparks the lantern**; time a blink as a glowing mote meets the lantern to collect it for bonus points (a breath + blink skill combo).
- **Smile** (`face.expression`, HAPPY) → **smile to burn brighter** — the lantern blooms and your score multiplier climbs while you hold the smile.

## How I Built It

I started with one bet: if the game engine never knows *where* the breath signal comes from, I can build the whole thing before the camera even works. So Driftlight is split in two.

- **The engine** (`game.js`) is signal-agnostic — it just wants `{ breath, breathingRate, pulse, hrv, smile, blink }` samples. One adapter feeds it real SmartSpectra metrics; a second, *simulated* adapter feeds it a synthetic breathing wave. I built and tuned all of the gameplay in a plain browser against the simulator, then swapped in the real SDK with zero engine changes.
- **The SDK side** is Electron + the SmartSpectra Node SDK, following the official [electron-quickstart](https://github.com/Presage-Security/SmartSpectra/tree/main/nodejs/samples/electron-quickstart): the main process binds the IPC bridge, the renderer requests `breathingMetrics`, `cardioMetrics` and `faceMetrics`, and decodes each packet (`breathing.upperTrace/rate`, `cardio.pulseRate/hrv`, `face.blinking`, `face.expression`) into one generic sample the engine consumes. Every extra signal is optional — if one isn't available the game degrades gracefully and the breathing control still plays.
- The breathing trace comes in arbitrary units, so after a short **"breathe normally"** phase the engine tracks a slow baseline and your typical breathing amplitude, **rejects outlier frames** so one bad reading can't jerk the lantern, and maps your live breath onto its range — comfortable whether you breathe shallow or deep.
- Rendering is plain HTML5 Canvas, no framework, so it runs light on a modest laptop.

Getting the real signal to lock in taught me the most: frame rate is everything. The moment the window lost focus the capture starved and the signal vanished — the fix was keeping the renderer un-throttled and feeding the SDK a steady 30 fps stream.

Code: **https://github.com/mariorenelagos138-hash/driftlight** (MIT licensed; full setup in the README).

## Consent & Data Handling

- **Camera use is explicit and visible.** Nothing happens until you grant OS camera permission. The OS indicator stays on and a live preview is shown the whole time — no covert or background monitoring.
- **No personal data is stored.** Driftlight saves only a local high-score number. No video, images, or vitals history are recorded or uploaded.
- **Local processing via the SDK.** Camera frames are processed by the SmartSpectra SDK on your machine; the SDK contacts Presage's service for auth/processing per Presage's own docs and privacy terms, which users should review.
- **API key stays local.** Read from a git-ignored file / env var and compiled into the local build only — never committed, never sent anywhere but the SDK.
- **Wellness only, not medical.** The breathing and pulse numbers are for general wellness and gameplay. They are not FDA-cleared and must not be used for diagnosis or treatment. Driftlight makes no health claims.
- **Consent of anyone on camera.** Only play with people who have agreed to be filmed.

## What's Next

- Daily "breath of the day" target patterns and a streak.
- A co-op mode where two people share one lantern.
- An optional guided-breathing calm mode for wind-down sessions.

Thanks to the DEV and Presage teams for a genuinely fun SDK to build on. 🏮
