# FJORD HAULER

**Master the Frozen Channels** — A polished 2D Arctic maritime puzzle-action web game built with **HTML5 Canvas**, **CSS3**, and **vanilla JavaScript**. Command an ice-class cargo barge across five treacherous glacial channels using glacier-mounted capstan rigs, Verlet-simulated anchor chains, strategic hauling combos, and momentum-driven helm physics.

---

## Visual Preview

| Main Menu & Arctic Backdrop | Active Hauling & Telemetry HUD |
| :---: | :---: |
| ![Fjord Hauler Main Menu](fjord-hauler/assets/images/preview-menu.png) | ![Fjord Hauler Active Gameplay](fjord-hauler/assets/images/preview-gameplay.png) |

---

## Game Concept

Navigate narrow icy passages where raw engine thrust alone cannot fight shifting Arctic currents or clear checkpoints in time. Approach floating glacier platforms equipped with mechanical **Capstan Rigs**, latch an iron **Anchor Chain**, and reel your heavy wooden barge along the optimal route while managing **chain tension**, **iceberg hazards**, and **countdown timers**.

Consecutive checkpoints hauled safely build up your **Combo Multiplier** (up to `3.00×`) and award valuable **time extensions**, culminating in the five-stage championship tow across **The Final Haul**.

---

## Gameplay Instructions

1. **Select a Channel**: Start from *Play Game* or pick any unlocked fjord in *Level Selection*.
2. **Navigate & Approach a Capstan Rig**: Steer your cargo barge within the highlighted interaction ring around an active glacier platform (`CAP-01`, `CAP-02`, etc.).
3. **Connect the Anchor Chain**: Press `E` (desktop) or tap **RIG** (mobile) to bolt a metallic anchor chain between the barge and capstan drum.
4. **Reel & Haul**: Hold `Space` (desktop) or hold **HAUL** (mobile) to rotate the capstan drum and pull the barge steadily toward the rig while steering around icebergs.
5. **Respect Chain Tension**: Watch the HUD tension gauge (`Safe` → `Moderate` → `HIGH` → `LIMIT`). Ease throttle or adjust heading before hitting unsafe load—over-tension halts pulling and resets your combo streak.
6. **Clear Ordered Checkpoints**: Follow the dashed route line through numbered buoys (`CP-01`, `CP-02`, …) in order to earn score multipliers and bonus seconds before time runs out.

---

## Controls

### Desktop (Keyboard)

| Input | Action |
| :--- | :--- |
| `W` / `↑` | Throttle Forward |
| `S` / `↓` | Reverse Thrust |
| `A` / `←` and `D` / `→` | Steer Port & Starboard |
| `E` | Connect Anchor Chain to Nearby Capstan Rig |
| `Space` *(hold)* | Engage Capstan Hauling |
| `X` or `Q` | Disconnect Active Chain |
| `P` or `Esc` | Pause / Resume Channel or Close Modal |
| `M` | Toggle Master Audio Mute |

### Mobile & Tablet (Touchscreen)

| Control | Location & Usage |
| :--- | :--- |
| **Port / Starboard Buttons** (`◀` / `▶`) | Bottom-left cluster; hold simultaneously with forward/haul for responsive turning |
| **Forward / Reverse Buttons** (`▲` / `▼`) | Bottom-right cluster; smooth throttle response |
| **HAUL Button** | Large bottom-right hold control; pulls the barge when connected within safe tension |
| **RIG Button** | Activates and glows when inside a capstan's interaction radius; tap to connect |
| **Disconnect Chain Button** | Bottom pill; detaches active towline cleanly |

---

## Five Arctic Channels

| # | Channel Name | Difficulty | Time Limit | Weather & Atmospheric Conditions | Challenge Summary |
| :---: | :--- | :--- | :---: | :--- | :--- |
| **01** | **Frozen Passage** | Cadet | `02:00` | Clear Arctic · Gentle Fairway Drift | Wide channel, 3 capstan rigs, 3 checkpoints, calm beginner route |
| **02** | **Glacier Crossing** | Helmsman | `02:15` | Light Snowfall · Dual Strait Currents | Narrower channel, 3 rigs, 4 icebergs, opposing current streams |
| **03** | **Stormy Fjord** | Skipper | `02:30` | Storm Squall · Strong Crosswinds & Rain | 4 rigs, 5 icebergs (including drifting bergs), storm clouds & strong drift zone |
| **04** | **Iceberg Maze** | Navigator | `02:45` | Dense Ice Fog · Shifting Labyrinth Currents | Reduced fog visibility, 4 rigs, 7 icebergs, winding labyrinth route |
| **05** | **The Final Haul** | Master | `03:15` | Arctic Gale · Horizon Beacon & Heavy Swells | Championship 5-stage tow across 5 rigs, 5 checkpoints, 8 icebergs, 4 strong currents |

---

## Core Features

- **Layered 60 FPS Arctic Canvas Scene**: Multi-layer mountain silhouettes, Aurora Borealis mist, stars, animated multi-frequency wave swells, whitecaps, cached linear gradients, and weather transitions (`WeatherController`).
- **Verlet Chain & Momentum Barge Physics**: Weighted cargo barge inertia, anisotropic keel drag, dynamic cargo container sway on turns, 17-node constraint-solved chain sag, metallic highlights, and smooth tension bounds.
- **Object-Pooled Visual Effects (`VfxManager`)**: Pre-allocated particle and ripple pools for bow splashes, hauling intake spray, chain attach/detach sparks, drifting ice flecks, checkpoint crystals, and victory celebrations, with automatic mobile density scaling.
- **Original Procedural Web Audio (`AudioManager`)**: 7 original Web Audio synthesizer tracks/cues (`menu`, `gameplay`, `stormy`, `maze`, `final`, `victory`, `failure`) and 15+ cooldown-throttled UI/vessel/hauling SFX unlocked safely on user gesture with zero broken audio files.
- **Persistent Progression & Settings (`localStorage`)**: Saves unlocked/completed levels, best scores, best star ratings (`★`), highest combos, campaign completion state, independent Music/SFX toggles & volume sliders, Snowfall Density, and explicit **Reduced Motion** mode with corrupted-save recovery.
- **Responsive Across Devices**: Tested from `1920×1080` desktop down to `360×800` compact mobile portrait and `844×390` mobile landscape with crisp high-DPI Canvas scaling (`devicePixelRatio`).

---

## Technologies Used

- **HTML5 Canvas 2D API** — Hardware-scaled custom Arctic graphics, layered camera parallax, vector geometry sprites, and pooled VFX
- **CSS3** — Frosted-glass UI panels, responsive grid/flex layouts, `prefers-reduced-motion` + runtime reduced-motion accessibility, crisp `:focus-visible` states
- **Vanilla JavaScript (ES6+)** — Zero external frameworks or build steps; modular IIFE namespaces under `window.FjordHauler`
- **Web Audio API** — Self-contained procedural music sequencer & synthesized sound effects engine
- **Web Storage API (`localStorage`)** — Automatic client-side progress and preference persistence

---

## Project Folder Structure

```text
Fjord Capstan/
├── .nojekyll                        # Disables Jekyll processing for GitHub Pages
├── index.html                       # Root launch entry redirecting cleanly to ./fjord-hauler/index.html
├── README.md                        # Project overview, controls, and deployment guide
└── fjord-hauler/
    ├── index.html                   # Primary application HTML shell, HUD, modals, and scripts
    ├── style.css                    # Complete Arctic theme stylesheet & responsive breakpoints
    ├── tests.html                   # Standalone in-browser automated unit test suite (38 checks)
    ├── assets/
    │   ├── audio/
    │   │   └── .gitkeep
    │   └── images/
    │       ├── fjord-hauler-emblem.svg
    │       ├── preview-menu.png
    │       └── preview-gameplay.png
    └── js/
        ├── config.js                # Central configuration for levels, physics, audio, scoring & visuals
        ├── audio.js                 # Modular procedural Web Audio music sequencer & SFX manager
        ├── vfx.js                   # Object-pooled particles and expanding water/chain ripples
        ├── barge.js                 # 2D overhead barge sprite, wake trail & cargo sway renderer
        ├── capstan.js               # Capstan rig placement, interaction detection & glacier drum renderer
        ├── chain.js                 # Verlet anchor chain physics, tension calculation & metallic renderer
        ├── progression.js           # Ordered checkpoints, combo multiplier & level scoring system
        ├── obstacles.js             # Static & drifting icebergs, hull circle collision & pushout
        ├── currents.js              # Directional fjord current zones, drift integration & flow renderer
        ├── weather.js               # Atmospheric weather presets & drifting channel fog ribbons
        ├── environment.js           # Layered background/midground/foreground Arctic scene renderer
        ├── player.js                # Keyboard + multi-touch InputController & BargeController physics
        ├── notifications.js         # Cooldown-guarded HUD banners and stacked event cards
        ├── game.js                  # GameEngine state machine, main loop, timer & localStorage persistence
        ├── ui.js                    # Screen navigation, HUD binding, results/victory & Settings controller
        └── main.js                  # DOMContentLoaded bootstrap
```

---

## Running Locally

Because **FJORD HAULER** uses zero external dependencies or bundlers:

1. **Direct Browser Open**:
   - Open `fjord-hauler/index.html` (or the root `index.html`) directly in any modern browser.
2. **Local Static Server** *(recommended for clean browser reload/HTTP origin testing)*:
   ```bash
   # Using Python 3
   python -m http.server 8080

   # Or using Node.js
   npx serve .
   ```
   Then visit `http://localhost:8080/`.
3. **Run Core Logic Unit Tests**:
   - Open `fjord-hauler/tests.html` in your browser to run the built-in 38-check core suite covering level configs, combo/scoring math, timers, progression unlocks, save sanitization, and reduced-motion preferences (non-destructive; backs up and restores any active save).

---

## GitHub Pages Deployment Instructions

1. Push the repository to GitHub (e.g., `main` branch).
2. Open your repository on GitHub and go to **Settings → Pages**.
3. Under **Build and deployment**:
   - Set **Source** to **Deploy from a branch**.
   - Select **Branch**: `main` and **Folder**: `/ (root)`.
4. Click **Save**.
5. Once published, visiting `https://<your-username>.github.io/<repo-name>/` loads the root `index.html`, forwarding seamlessly to `./fjord-hauler/index.html` with `.nojekyll` ensuring all static assets (`js/`, `style.css`, `assets/`) load cleanly across page refreshes.

---

## Credits & Asset Licenses

- **Design, Code & Procedural Systems**: Custom-authored original HTML5 Canvas, vanilla JavaScript, and CSS implementation for *FJORD HAULER*.
- **Audio Assets**: All 7 musical compositions and maritime sound effects are synthesized procedurally at runtime via the Web Audio API (`js/audio.js`)—no third-party copyrighted audio files are redistributed.
- **Visual Assets**: Original vector SVG vessel emblem (`fjord-hauler/assets/images/fjord-hauler-emblem.svg`), Canvas-rendered scenery/sprites, and UI previews captured directly from the live build.
