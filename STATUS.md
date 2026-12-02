# STATUS.md — NES GOLF (v1)

> **Compaction Rule:** Every subagent MUST read this file on startup. The coordinator MUST update this file after every phase and critique round.

## Current Phase
- **Complete:** Stage B Round 2 **PASS** — All 5 rubric dimensions **5 / 5**, `P0 = 0`, `P1 = 0`, zero regressions. Ready to ship & extend in v2!

## Locked Decisions
- **Visual Anchor:** `refs/nes-golf-anchor.png` (1984 NES *Golf*, Hole 2 Tee composition)
- **Logical Game Resolution:** `256×240` native NES pixel buffer rendered to HTML5 Canvas (`image-rendering: pixelated`, `imageSmoothingEnabled = false`, zero anti-aliasing, zero external game libraries)
- **Target Platform:** Mobile-first portrait (`390×844` primary, `360×640` compact verified) with upper `256×240` NES game canvas + lower non-occluding 8-bit thumb control deck (`pointerdown`, `≥ 48×48px` targets, `100dvh`, `env(safe-area-inset-*)`, zero scroll/zoom). Desktop keyboard + mouse supported seamlessly.
- **Locked NES Palette (extracted from `refs/nes-golf-anchor.png`):**
  - Void Black: `#000000`
  - Crisp White: `#FEFEFE`
  - Sky / Water Cyan-Blue: `#0196FF`
  - HUD Bracket / Meter Blue: `#157FC8`
  - Deep Meter / Shadow Blue: `#003F6C`
  - Golfer Pants / Tee Marker Blue: `#0100C0`
  - Fairway Lime-Olive: `#A5BE00`
  - Tee / Green / Tree Dark Green: `#3A7900`
  - Deep Tree / Rough Shadow Green: `#1F4B00`
  - Bunker Sand Peach-Tan: `#FFC8B4`
  - Golfer Skin Peach: `#F19371`
  - Club Head Brown: `#772C03`
  - Flag / Warning Red: `#E43820`
  - Meter Active Fill / Sweet Spot Gold-Red: `#F8B800` / `#E43820`
- **Architecture Seams (Weird-Ready v2):**
  - `src/data/clubs.ts` — Declarative club table
  - `src/data/holes.ts` — Declarative course/terrain definitions (3 handcrafted holes in v1)
  - `src/sim/physics.ts` — Pure fixed-timestep (`60 Hz`) simulation + pluggable `ShotModifier[]` pipeline
  - `src/render/` — Pure `256×240` pixel framebuffer + custom `8×8` bitmap font + sprite/map renderer
  - `src/audio/nesAudio.ts` — Zero-asset Web Audio 2A03 synth with `pointerdown` iOS/mobile unlock

## Round-by-Round Critic Scorecard
| Stage / Round | Layout vs. Anchor | Palette & Crispness | Sprites & Map | Mobile Ergonomics | Gameplay & Hygiene | P0 | P1 | P2 | Verdict |
| :--- | :---: | :---: | :---: | :---: | :---: | :-: | :-: | :-: | :--- |
| **Stage A — R1** | 3 / 5 | 3 / 5 | 2 / 5 | 3 / 5 | *(Stage B)* | 1 | 5 | 5 | **ITERATE** |
| **Stage A — R2** | 5 / 5 | 5 / 5 | 4 / 5 | 3 / 5 | *(Stage B)* | 0 | 1 | 4 | **ITERATE → Stage B** |
| **Stage B — R1** | 5 / 5 | 5 / 5 | 5 / 5 | 5 / 5 | 4 / 5 | 0 | 1 | 3 | **ITERATE** |
| **Stage B — R2** | **5 / 5** | **5 / 5** | **5 / 5** | **5 / 5** | **5 / 5** | **0** | **0** | 2 | **PASS** |

## Open P0 / P1 Issues
- None (`P0 = 0`, `P1 = 0`).

## Final Verification Summary
- `npm run build` (`tsc --noEmit && vite build`): PASS (`16.38 kB` gzipped JS, `1.23 kB` gzipped CSS, zero runtime dependencies)
- `npm run capture -- --round=B2`: `0` console/page errors, `0.65ms` avg frame (`~1538 FPS` headroom)
- Mobile `390×844` & `360×640`: zero overflow, zero canvas occlusion, all 7 buttons `≥ 48×48px`, `maxVerticalDeckGapPx` = `14px` / `8px`
- Deterministic gameplay assertions: Hole 1 fairway drive (`315.9m → 103.5m`), Hole 2 water hazard (`+1` penalty & drop), Green putt drop (`8.3m → 0m`, `BIRDIE!`)

## Tabu Log (Tried → Caused → Reverted)
- *(Empty — record every reverted experiment here so fresh subagents never repeat dead ends.)*
