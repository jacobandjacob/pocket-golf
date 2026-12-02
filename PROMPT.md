# Master Prompt — 1984 NES-Style Golf (v1 Core + Self-Correcting Build–Critic Pipeline)

You are building **NES GOLF (v1)**: a faithful, crisp, **mobile-first** 8-bit browser golf game inspired directly by 1984 NES *Golf*, visually anchored to `refs/nes-golf-anchor.png`.

**Product philosophy:** Keep v1 **simple, classic, and rock-solid** — nail the authentic 8-bit look, razor-sharp touch-responsive 3-click swing feel on a phone, and 3 great holes. Do **not** add gimmicks or "weird" mechanics yet, **but** structure the simulation and course data with clean extension seams so we can bolt on weird modifiers, hazards, and clubs in v2 without rewriting the engine.

Follow the **4-loop engineering process** below strictly. Do not skip straight to coding.

---

## 1. Visual Ground Truth, Mobile-First Layout & Scope (Fixed Target)

* **Visual anchor:** `refs/nes-golf-anchor.png` is the frozen visual source of truth for the game screen.
* **Primary target: Portrait Mobile (`390×844` reference viewport, works cleanly from `360×640` up to desktop):**
  * Full-bleed pure `#000000` viewport using `100dvh`, `env(safe-area-inset-*)`, `overflow: hidden`, `touch-action: none`, `user-select: none`, and `-webkit-touch-callout: none` (zero page scroll, zero rubber-banding, zero accidental text selection or double-tap zoom).
  * **Upper half — Native `256×240` NES Game Canvas:** Rendered crisp (`image-rendering: pixelated`, `imageSmoothingEnabled = false`) with zero browser anti-aliased fonts, zero blur, zero CSS gradients, and zero external game/rendering libraries. Matches `refs/nes-golf-anchor.png` 1:1:
    * **Left-top:** Blue-bracketed NES HUD (`STROKE PLAY`, hole number, distance in `m`, `PAR`, blue horizontal dividers, `SHOT`, `SCORE`, current stroke / relative-to-par / total, compact wind arrow + speed) rendered with a custom `8×8` pixel bitmap font.
    * **Left-bottom:** Side-view swing viewport (bright NES sky blue, olive-yellow midground band, dark green tee/lie strip, tee markers on tee shot, chunky 8-bit golfer sprite with animated swing frames). Directly beneath it: the iconic **vertical-tick 3-click power/accuracy bar** with white target markers, and below that `CLUB 1W` readout.
    * **Right:** Top-down overhead hole map floating on pure black void — rectangular tee box with tee markers, lime-olive fairway, darker stippled rough + repeating pixel pine trees around edges, black-outlined cyan-blue water hazards, black-outlined pale-tan sand bunkers, dark-green putting green with red/white flag, aim line/cursor, and ball + ground shadow during flight.
  * **Lower half — Tactile 8-Bit Thumb Control Deck (never occludes the game canvas!):**
    * Styled strictly in the locked NES palette (pure `#000000` bg, blue pixel borders, crisp pixel typography) so it feels like one cohesive handheld NES cartridge experience.
    * All touch controls fire on **`pointerdown`** (never delayed `click`) for zero-latency 3-click swing timing, with tactile pressed states and generous **`≥ 48×48px`** touch targets:
      * Primary **SWING / PUTT** action pad (large, prominent thumb target — drives all 3 clicks of the swing meter).
      * **AIM ◀ / ▶** buttons (tap for 1° fine aim, press-and-hold for smooth sweep).
      * **CLUB ▲ / ▼** buttons (cycles clubs with instant HUD update).
      * Subtle **MUTE** icon button in the corner (plus tap-to-aim directly on the overhead map as an intuitive bonus).
  * **Desktop / Landscape fallback:** Clean centered layout preserving the crisp pixel look, with full keyboard controls (`←`/`→` or `A`/`D` aim, `↑`/`↓` or `W`/`S` club, `Space`/`Enter` swing, `M` mute) working alongside touch/mouse.
* **Core gameplay (v1):**
  * **3 handcrafted holes:**
    1. *Hole 1 (Par 4, ~320m):* Straight opener with guarding fairway & greenside bunkers.
    2. *Hole 2 (Par 4, ~361m):* Signature dogleg around a central lake modeled directly on `refs/nes-golf-anchor.png`.
    3. *Hole 3 (Par 3, ~155m):* Water-guarded peninsula/island green testing wind & club choice.
  * **3-click NES swing:** 1st tap starts the bar, 2nd locks power, 3rd locks accuracy/snap on the return sweep (overshooting or undershooting hooks/slices realistically).
  * **Putting mode:** Once on the green, cleanly switch to a zoomed putting view with readable green-slope arrows and a simplified putting gauge.
  * **Scoring & penalties:** Water hazard (+1 penalty & drop before hazard), Out-of-Bounds (+1 & re-hit), Birdie/Par/Bogey callouts, and an 8-bit 3-hole scorecard with instant one-tap replay.
  * **Audio (mobile-safe):** Zero-asset Web Audio API 2A03-style chiptune SFX (menu blip, meter tick, crisp driver/iron thwack, bunker thud, water splash noise burst, cup rattle, short hole-complete jingle). **Must unlock/resume `AudioContext` cleanly on the first `pointerdown` gesture** (required for iOS Safari / mobile Chrome).

## 2. Stack & "Weird-Ready" Architecture

* **Runtime:** Zero external game/rendering libraries. Plain TypeScript (or clean ES modules) + HTML5 Canvas 2D pixel buffer + Web Audio API. Use a minimal dev server (e.g., Vite or Node static server) and Playwright **only** as dev/capture tooling.
* **Extension seams for future v2 weirdness (keep v1 classic, keep code modular):**
  * `src/data/holes.ts` — Declarative tile/polygon hole definitions (terrain layers, cup, tee, par, green slope field).
  * `src/data/clubs.ts` — Data-driven club specs (max carry, loft, roll factor, dispersion, lie compatibility).
  * `src/sim/physics.ts` — Pure, deterministic fixed-timestep (`60 Hz`) simulation with a clean `ShotModifier[]` hook pipeline (wind, gravity, bounce, surface friction, hazard handlers) so future weird rules plug in without touching renderer or UI code.
  * `src/render/` — Strict separation between pixel buffer / bitmap font / sprite renderer (`256×240` native) and simulation state.

---

## 3. The 4 Closed Loops (Execution Pipeline)

### Phase 0 — Initialize Memory (`STATUS.md`) & Git
1. Initialize git in the repo (if not already a git repo) so every round can be cleanly checkpointed and reverted on regression.
2. Create `STATUS.md` at the repo root with sections:
   * **Current Phase**
   * **Locked Decisions** (resolution, palette, layout coords, physics constants)
   * **Round-by-Round Critic Scorecard**
   * **Open P0 / P1 Issues**
   * **Tabu Log** (*"Tried X → caused Y → reverted"* — prevents repeating dead ends across rounds or compaction)
3. **Compaction rule:** Every subagent MUST read `STATUS.md` at startup, and the coordinator MUST update `STATUS.md` after every phase and critique round.

### Phase 1 — Research First (`docs/research.md`)
Before writing game code, research and document concise engineering notes in `docs/research.md`:
* 1984 NES *Golf* mechanics: 3-click meter timing & hook/slice curve mapping, club carry/roll distances, lie penalties (tee/fairway/rough/bunker), ball flight physics (carry + bounce + roll), and green slope putting.
* Clean `256×240` pixel-buffer rendering pattern on HTML5 Canvas for high-DPR mobile screens (`image-rendering: pixelated`, crisp pixel blitting, zero subpixel drift, responsive fit inside portrait `390×844` and `360×640`).
* Mobile browser game ergonomics: zero-latency `pointerdown` input, preventing iOS Safari double-tap zoom / overscroll bounce / text selection, `100dvh` + `env(safe-area-inset-*)`, and unlocking Web Audio `AudioContext` on first touch.
* 2A03 Web Audio synthesis recipes (pulse waves + LFSR/white noise for splash/sand).
* *Backtrack rule:* If you get stuck later on feel, physics, or rendering, explicitly pause coding and backtrack to research instead of guessing.

### Phase 2 — Lock the Art Bible (`docs/art-bible.md`)
Inspect `refs/nes-golf-anchor.png` directly and freeze the visual spec in `docs/art-bible.md` before building:
* **Locked hex palette** (~12–16 authentic NES colors extracted to match the anchor: void black, HUD blue, white, sky blue, midground olive-yellow, fairway lime, rough/tee dark green, pine tree dark green, water cyan-blue, bunker tan, skin peach, golfer pants blue, club brown, flag red).
* **Exact `256×240` pixel region coordinates** for: HUD box & brackets, side-view swing viewport, 3-click meter bar, club label, and overhead hole map viewport.
* **Portrait mobile layout spec (`390×844` & `360×640`):** Vertical split between the `256×240` game screen on top and the NES-styled thumb control deck below, guaranteeing zero overlap/occlusion and `≥ 48×48px` tap targets.
* **Custom `8×8` bitmap font spec** (uppercase A–Z, 0–9, `±`, `·`, `-`, `+`, `/`, `%`, arrows).
* **Sprite & tile specs:** Golfer 5-frame swing sequence (address, takeaway, top of backswing, impact, follow-through), tee markers, pixel tree cluster, water/bunker black-outline treatment, flag, ball + altitude shadow.

### Phase 3 — Build Inspection Hooks & Visual Capture Harness EARLY
Build observability into the engine alongside the first playable scaffold — **do not wait until the end**:
1. **Deterministic URL & Debug Hooks:**
   * `?hole=2&state=tee` — Loads Hole 2 at address, framed to match `refs/nes-golf-anchor.png` directly for apples-to-apples visual diffing.
   * `?hole=2&state=flight` — Mid-flight shot over the lake with visible ball + ground shadow + arc.
   * `?hole=2&state=bunker` — Golfer standing in sand bunker lie.
   * `?hole=2&state=green` — Zoomed putting view with visible slope arrows & cup.
   * `?state=scorecard` — Completed 3-hole scorecard view.
   * `?mode=contact-sheet` — Renders all 5 golfer swing frames, tile sprites, HUD components, and bitmap font glyphs side-by-side on one crisp grid so a vision critic can audit sprite quality and animation arc at a glance.
   * `?debug=regions` — Overlays pixel region boxes & terrain collision grid.
   * `window.__golf` deterministic API: `step(frames)`, `setAim(deg)`, `setClub(id)`, `swing(power, accuracy)`, `getState()`.
2. **Automated Capture Script (`npm run capture -- --round=N`):**
   * Uses headless Chromium (Playwright) emulated as a **portrait mobile phone (`390×844`, `deviceScaleFactor: 2`, `hasTouch: true`, `isMobile: true`)** plus a compact phone check (**`360×640`**) to capture into `captures/round-N/`:
     * `canvas-hole2.png` — Exact crop of the `256×240` game canvas (for 1:1 diff against `refs/nes-golf-anchor.png`).
     * `mobile-tee-hole2.png` — Full `390×844` mobile screen (game canvas + thumb deck).
     * `mobile-compact-hole2.png` — Full `360×640` compact phone screen (verifies nothing clips or scrolls on smaller phones).
     * `contact-sheet.png`, `mobile-flight.png`, `mobile-bunker.png`, `mobile-green.png`, `mobile-scorecard.png`.
   * Writes `captures/round-N/metrics.json` containing:
     * `consoleErrors` (must be 0) & `pageErrors` (must be 0)
     * **Mobile layout assertions:** `hasVerticalOverflow === false`, `hasHorizontalOverflow === false`, `canvasOccludedByControls === false`, every interactive button bounding box `>= 48×48px`
     * **Touch & gameplay assertions:** simulated touch tap on AIM / CLUB / SWING buttons works with zero delay; scripted straight shot on Hole 1 lands on fairway within expected yardage; scripted water shot triggers +1 penalty; scripted putt drops into cup
     * Measured frame step timing / FPS.
   * If a capture hook or script misbehaves, **fix the tool immediately** rather than eyeballing around it.

### Phase 4 — Build → Visual Critique Loop (Gradient Descent, Not Art Committee)
Build in two clean stages, running the Builder–Critic loop on each:
* **Stage A (Visual, Mobile Shell & Layout Lock — max 2 rounds):** Render the locked `256×240` split-screen on Hole 2 (`canvas-hole2.png`), the full mobile layout (`mobile-tee-hole2.png` + `mobile-compact-hole2.png`), and `contact-sheet.png`. Verify pixel crispness, palette, HUD typography, golfer proportions, map readability, and mobile thumb-deck ergonomics before layering complex gameplay edge cases.
* **Stage B (Full Playable 3-Hole Mobile Game — max 3 rounds):** Complete physics, 3-click touch swing, all 3 holes, hazards, putting view, scorecard, and mobile-unlocked Web Audio 2A03 SFX. Run full capture + scripted touch/gameplay verification.

**Rules for every Build–Critic round:**
1. **Separate Builder and Critic:**
   * **Builder** implements or refines code, runs tests + `npm run capture -- --round=N`, and commits a git checkpoint.
   * **Critic** is spawned as a **fresh-context subagent** (zero sunk-cost bias). The Critic reads `STATUS.md`, `docs/art-bible.md`, `refs/nes-golf-anchor.png`, `captures/round-N/*.png`, and `captures/round-N/metrics.json`.
2. **Fixed 1–5 Critic Rubric:**
   * `Layout & Framing vs. Anchor` (split-screen geometry, black void framing, HUD brackets in `canvas-hole2.png`)
   * `NES Palette & Pixel Crispness` (crisp nearest-neighbor pixel look, zero blur/anti-aliasing, bitmap font)
   * `Sprites, Terrain & Map Readability` (golfer silhouette, 5-frame swing arc on contact sheet, trees/water/bunkers/flag)
   * `Mobile Ergonomics & Touch Polish` (non-occluding thumb deck, `≥48px` hit targets, zero overflow on `390×844` and `360×640`, cohesive 8-bit deck styling)
   * `Gameplay, Physics & Runtime Hygiene` (responsive 3-click touch swing, deterministic flight/bounce/roll, hazards, green slope putting, 0 console/page errors, smooth 60fps)
3. **Severity Tags (every critique item MUST cite a specific PNG or metric):**
   * **P0 (Blocker):** Broken render, console error, unreadable text/silhouette, broken touch/physics, clipped/scrolling mobile viewport, buttons `< 48px`, blurry scaling.
   * **P1 (Major):** Clear visual or ergonomic gap vs. `refs/nes-golf-anchor.png` or `docs/art-bible.md`.
   * **P2 (Nit):** Minor subjective polish.
4. **Small Diffs Only:** Each polish round fixes **only the top 2–3 highest-impact P0/P1 issues**. Never rewrite 10 unrelated things in one round.
5. **Monotonic Ratchet (Checkpoint & Revert):** Compare Round `N` captures & scores against Round `N-1`. If any score, visual fidelity, or check regresses, **`git revert` / reset to the previous checkpoint immediately** and log *"Tried X → caused Y → reverted"* in `STATUS.md`'s Tabu Log.
6. **Hard Stopping Rules:**
   * **Exit immediately** when **`P0 = 0` and `P1 = 0`** (and all rubric scores ≥ `4/5`). **Never loop over P2 nits.**
   * **Hard cap:** Never exceed the stage round cap (max 2 rounds for Stage A, max 3 rounds for Stage B).
   * **2-Strike Escalation:** If the same P0/P1 survives 2 consecutive fix rounds, stop tweaking numbers — zoom out (inspect with `?debug=regions`, backtrack to `docs/research.md`, rethink the approach, or report the blocker clearly to the user).

---

## 4. Final Deliverable

When the exit criteria are met:
1. Ensure the repo is clean, starts with a single command (`npm run dev -- --host` so it can be opened directly on a real phone over local Wi-Fi as well as desktop), builds cleanly to a static mobile web bundle (`npm run build`), and `STATUS.md` reflects final rubric scores and verification results.
2. Summarize how to run on a phone (local LAN URL) and desktop, list the final Critic scores, and embed/link the final `captures/round-N/canvas-hole2.png` (next to `refs/nes-golf-anchor.png`) plus `captures/round-N/mobile-tee-hole2.png` so I can inspect both the 8-bit fidelity and the mobile layout immediately.
