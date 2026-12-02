# STATUS.md — NES GOLF (v1)

> **Compaction Rule:** Every subagent MUST read this file on startup. The coordinator MUST update this file after every phase and critique round.

## Current Phase
- **Active:** Stage A Round 2 (Fixing Top 3 Visual & Mobile Ergonomics P0/P1s from Critic Round A1)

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

## Open P0 / P1 Issues
- **P0 #1:** Clipped/broken golfer swing frames on `contact-sheet.png` (Frame 1 left overflow, Frame 3 right overflow & too similar to Frame 0, Frame 2 club crosses face).
- **P1 #1:** Stiff "brick-man" golfer silhouette vs. hunched bent-knee anchor golfer.
- **P1 #2:** Stacked-circle Hole 2 map with bare circular edges, pinched bottom (should extend to bottom-right forest), 4-dot grid lake shimmer, oval right bunker.
- **P1 #3:** Anti-aliased system fonts on mobile control deck violate `docs/art-bible.md`.
- **P1 #4:** ~125px dead black voids strand `AIM`/`CLUB` mid-screen on `390×844`; footer hint orphan-wraps on `360×640`.
- **P1 #5:** Non-integer canvas scaling (`378×354`) warps 1px pixel strokes on `390×844` (snap to `384×360` = exact `3×` physical px on 2× DPR).

## Tabu Log (Tried → Caused → Reverted)
- *(Empty — record every reverted experiment here so fresh subagents never repeat dead ends.)*
