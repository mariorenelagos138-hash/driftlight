# DEV submission post — copy/paste into your DEV.to post

> Tag the post with **#presagechallenge** (plus e.g. `#javascript`, `#electron`, `#game`).
> Title suggestion: **Driftlight — a game you play with your breath**
> Enter it for the **Best Game or Interactive Experience** category (it also fits
> Accessibility/Wellbeing — see the note at the end before you pick one).

---

*This is a submission for the [Presage SmartSpectra SDK Challenge](https://dev.to/challenges/presage).*

## What I Built

**Driftlight** is a calm arcade game you play with **nothing but your breathing** — no
keyboard, no mouse, no controller.

Using the Presage SmartSpectra SDK, Driftlight reads your **breathing waveform** from an
ordinary webcam and maps it straight onto a floating paper lantern: breathe in and the
lantern rises, breathe out and it drifts down. Gates scroll toward you, some high and
some low, and you guide the lantern through them by timing your breath. It also reads
your **breathing rate** and **pulse** to drive a *calm* meter — the slower and steadier
you breathe, the more every gate is worth.

The whole point is that the controller **is your body**. The live signal is drawn on
screen the entire time as a moving waveform, so you can watch your own breath steering
the game.

Because it needs no hands, Driftlight is also an accessibility-first game: it can be
played by anyone who can breathe in front of a camera.

## Demo

🎥 *[link to your 1–2 min demo video]*

The video shows the camera preview, the live breathing waveform reacting to real breaths,
the lantern rising and falling with each breath, and gates being cleared — with the
breathing-rate and pulse readouts visible on screen.

## Live Signal Used

- **Breathing pleth waveform** (`breathing.upperTrace`) → the lantern's live vertical
  position. This is the core control signal and updates continuously.
- **Breathing rate** (`breathing.rate`) → the *calm* score multiplier + on-screen readout.
- **Pulse rate** (`cardio.pulseRate`) → blended into the *calm* meter + on-screen readout.

## How I Built It

- **Electron + the SmartSpectra Node SDK**, following the official
  [electron-quickstart](https://github.com/Presage-Security/SmartSpectra/tree/main/nodejs/samples/electron-quickstart):
  the main process binds the SmartSpectra IPC bridge, and the renderer-side
  `SmartSpectraSDK` acquires the camera and streams metrics.
- A deliberate split between the **game engine** and the **signal source**. The engine
  (`game.js`) is signal-agnostic; a thin adapter translates SDK metrics into generic
  `{ breath, breathingRate, pulse }` samples. A second, *simulated* adapter feeds the
  same engine a synthetic breathing wave — which let me build and test all of the
  gameplay in a plain browser before ever touching the camera.
- The breathing trace comes in arbitrary units, so the engine **auto-calibrates** a
  rolling min/max during a short "breathe normally" phase, then maps your live breath to
  the lantern's range. That keeps it comfortable whether you breathe shallow or deep.
- Rendering is plain HTML5 Canvas — no game framework — so it stays light on a modest
  laptop.

Code: **[link to your public GitHub repo]** (MIT licensed; full setup in the README).

## Consent & Data Handling

- **Camera use is explicit and visible.** The app does nothing until you grant camera
  permission through your OS. The OS camera indicator stays on the whole time, and a
  live camera preview is shown on screen — no covert or background monitoring, ever.
- **Driftlight stores no personal data.** It saves only a local high-score number. No
  video, no images, and no vitals history are recorded or uploaded by the app.
- **Local processing via the SDK.** Camera frames are processed by the SmartSpectra SDK
  on your own machine; the SDK contacts Presage's service for auth/processing per
  Presage's own documentation and privacy terms, which users should review.
- **API key stays local.** It is read from a git-ignored file / env var and compiled
  into the local build only — never committed, never sent anywhere but the SDK.
- **Wellness only, not medical.** The breathing and pulse numbers are shown for general
  wellness and gameplay. They are not FDA-cleared and must not be used for diagnosis or
  treatment. Driftlight makes no health claims.
- **Consent of anyone on camera.** Only play with people who have agreed to be filmed.

## What's Next

- Daily "breath of the day" target patterns and a streak.
- A co-op mode where two people share one lantern.
- Optional guided-breathing calm mode for wind-down sessions.

Thanks to the DEV and Presage teams for a genuinely fun SDK to build on. 🏮

---

### Note before you submit (delete this section before posting)

- Replace the three bracketed links (video, repo, and the Demo line).
- Add at least one screenshot/GIF — DEV posts with a cover image do much better.
- Pick **one** category. Driftlight honestly fits two:
  - *Best Game or Interactive Experience* — it is a real game.
  - *Best Accessibility or Wellbeing Use* — it is fully hands-free and calming.
  Both are fine; choose the one whose pool you think is less crowded. My suggestion is
  to lead with **Game/Interactive** and mention the accessibility angle in the body
  (already done above).
- Make sure the repo is **public** and the post is tagged **#presagechallenge**.
