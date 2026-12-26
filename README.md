# Driftlight 🏮

**A calm arcade game you play with your breathing — no hands, no controller.**

Driftlight uses the [Presage SmartSpectra](https://presagetech.com/) contactless-vitals
SDK to read your **breathing** and **pulse** from an ordinary webcam. Your breath
lifts and lowers a floating paper lantern; you guide it through gates by inhaling
and exhaling in time. Breathing slowly and steadily keeps you calm, and calm play
scores more.

Built for the **DEV × Presage SmartSpectra SDK Challenge**.

<!-- Add a gameplay screenshot or GIF here, e.g.: ![Driftlight](docs/screenshot.png) -->
> _Add a gameplay screenshot or GIF at `docs/screenshot.png` for the README and your DEV post cover._

---

## What it does

- Reads a **live breathing waveform** from the camera (`breathing.upperTrace`) and
  maps it directly to the lantern's height — so the game literally moves with your chest.
- Reads your **breathing rate** and **pulse rate** and turns them into a *calm* meter
  that multiplies your score.
- The live signal is always visible on screen as a moving waveform strip, so you can
  see the SDK output driving the game in real time.
- Fully **hands-free** — a game anyone can play by breathing, which also makes it an
  accessibility-first experience.

> **Wellness only.** Driftlight is a game. The numbers it shows are for general
> wellness and fun, not medical use. See *Consent & Data Handling* below.

---

## Requirements

- **Windows 10/11 (x64)** — the SmartSpectra Node runtime for this build targets `win32-x64`.
  (macOS and Linux build configs are included but untested here.)
- **Node.js 20 or newer** (Node 22 LTS recommended).
- A **webcam**.
- A **free Presage API key** from <https://physiology.presagetech.com/>.

---

## Setup

```bash
# 1. Install dependencies (this downloads the SmartSpectra native runtime — large, be patient)
npm install

# 2. Add your Presage API key
#    Create a file called apikey.txt in this folder with ONLY your key inside.
#    (apikey.txt is git-ignored — it never gets committed.)
#    Or set the PRESAGE_API_KEY environment variable instead.

# 3. Build the renderer and launch
npm start
```

Then:

1. Allow camera access when asked.
2. Sit so your face and upper chest are in the camera view, in even lighting.
3. Wait for the signal to lock, then press **Space** to play. Breathe in to lift the
   lantern, breathe out to let it fall.

### Try the gameplay without a key or camera

```bash
npm run start:sim
```

This runs the game on a **simulated** breathing signal so you can feel the mechanics.
Move the mouse over the window to aim the lantern. *(Simulation mode is for
development only — a real submission run uses the live camera signal.)*

### Build a Windows installer

```bash
npm run dist:win
```

The installer is written to `release/`.

---

## How it works

```
camera ──► SmartSpectra SDK ──► metrics (breathing trace, breathing rate, pulse)
                                     │
                     src/signal-smartspectra.js   (adapter: SDK → generic samples)
                                     │
                                src/game.js        (engine: signal-agnostic)
```

The game engine never imports the SDK. A thin **signal adapter** feeds it samples, so
the exact same engine runs on the real Presage signal in Electron and on a simulated
signal in a plain browser. That separation is what makes the game testable without a
camera.

| File | Role |
| --- | --- |
| `main.js` | Electron main process; binds the SmartSpectra IPC bridge; grants camera to the local page only. |
| `src/main-renderer.js` | Renderer entry; picks the signal adapter, wires input. |
| `src/signal-smartspectra.js` | Real adapter: owns the renderer `SmartSpectraSDK`, streams breathing + cardio metrics. |
| `src/signal-sim.js` | Simulated breathing signal for dev/testing. |
| `src/game.js` | The Driftlight game: rendering, gates, scoring, calm meter. |
| `build.mjs` | Bundles the renderer with esbuild and injects the API key (kept out of git). |

The Electron wiring follows the official
[SmartSpectra Electron quickstart](https://github.com/Presage-Security/SmartSpectra/tree/main/nodejs/samples/electron-quickstart).

---

## Consent & Data Handling

Driftlight is designed to be privacy-respecting and consent-first.

- **Camera use is explicit.** The app does nothing with the camera until you grant
  permission through your operating system, and the OS camera indicator stays on the
  whole time the camera is active. You can close the app at any point to stop it.
- **No covert monitoring.** The camera preview is shown on screen so you always know
  the camera is on and what it sees. Driftlight never records in the background.
- **Processing is local + the SDK's own service.** Camera frames are processed by the
  Presage SmartSpectra SDK running on your machine; the SDK contacts Presage's service
  for authentication and processing as described in Presage's own documentation and
  privacy terms (<https://presagetech.com/>). Review those terms before use.
- **Driftlight stores no personal data.** The app keeps only your local high score
  (a single number in the browser's `localStorage`). It saves **no** video, **no**
  images, and **no** vitals history. Nothing is uploaded by Driftlight itself.
- **Your API key stays local.** It is read from `apikey.txt` (git-ignored) or an
  environment variable and compiled into the local build only. It is never committed
  and never sent anywhere except the SDK it belongs to.
- **Not a medical device.** The breathing and pulse readings are shown for general
  wellness and gameplay only. SmartSpectra metrics are not FDA-cleared and must not be
  used for medical diagnosis or treatment. Driftlight makes no health claims.
- **You should have permission to film anyone in frame.** Only play with people who
  have agreed to be on camera.

---

## License

Driftlight's own code is MIT (see [LICENSE](LICENSE)). The Presage SmartSpectra SDK is
a separate proprietary dependency under its own license from Presage Technologies, Inc.
