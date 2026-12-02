# docs/art-bible.md — v2 Portrait-Native 50/50 Visual-First Spec

> **Frozen Visual Anchors:**
> - `refs/art-style-golfers.png` — Bright chunky pixel-art palette, horizon trees, bold character silhouettes.
> - `refs/swing-sequence-7frame.png` — Exact 7-frame swing animation sequence (Address → Takeaway → Backswing → Top Coil → Impact → Follow-Through → Admire Shot with ball in sky).
> - `refs/nes-golf-anchor.png` — Classic 1984 NES Hole 2 dogleg + central lake + curved bunkers + 3-click meter heritage.

---

## 1. Locked Sunny Pixel-Art Palette (14 Colors)

Extracted directly from `refs/swing-sequence-7frame.png` & `refs/art-style-golfers.png`:

| Token | Hex | Usage |
| :--- | :--- | :--- |
| `VOID` | `#000000` | Outer screen background, crisp 1px map water/bunker outlines |
| `NAVY` | `#0E124F` | HUD strip bg, golfer hair, clubhead, high-contrast outlines, control deck borders |
| `WHITE` | `#FEFFFE` | Golfer polo, shoes, golf ball, HUD text, clouds, meter sweet spot |
| `SKY_BLUE` | `#4EA2F3` | Daytime golfer sky, HUD accents, active focus borders |
| `WATER` | `#278AF2` | Overhead lake/water hazards |
| `HUD_BLUE` | `#1E4ED8` | Secondary HUD/button border accent |
| `PANTS_BLUE` | `#275DF4` | Golfer royal-blue trousers, tee markers |
| `FAIRWAY` | `#AED643` | Vibrant sunlit fairway grass & golfer ground |
| `DARK_GREEN` | `#46902B` | Chunky pixel trees, putting green, tee box, rough tufts |
| `DEEP_GREEN` | `#2E6B1E` | Tree shading, putting green slope shadow, grass depth |
| `SAND` | `#F7D4A8` | Sunlit sand bunkers & bunker foreground lie |
| `SKIN` | `#EE9C5C` | Golfer warm peach face & arms |
| `CAP_RED` | `#B92B1E` | Golfer crimson cap, flag pennant, danger/overshoot indicator |
| `CLUB_GRAY` | `#8D96A0` | Crisp steel club shaft |
| `TREE_TRUNK` | `#6E3A16` | Chunky pixel tree trunks |
| `GOLD` | `#F8C822` | Sweet-spot/power active meter highlight, birdie callouts |

*Strict Rule:* Zero anti-aliased system fonts anywhere (canvas OR bottom bar), zero CSS gradients, zero blur, zero opacity blending.

---

## 2. Portrait-Native 50/50 Screen Budget (`192×384` Logical Canvas + Sleek Bottom Bar)

**Screen real-estate invariant:** Over **85%** of the portrait phone viewport is pure playable game visual (`192×384` canvas); controls occupy `< 12%` at the very bottom!

```text
+-----------------------------------+  100dvh, pure #000000, overflow: hidden
| OUT 2  PAR 4  361m | S:1 ±0  W2↗ |  y=0..22   Compact 2-row pixel HUD (6%)
+-----------------------------------+
|                                   |
|      TOP HALF: OVERHEAD HOLE      |  y=22..200  192×178 spacious hole map
|      (or Zoomed Putting Green)    |  Direct tap/drag on map aims shot!
|  [◀]                         [▶]  |  Subtle bottom-corner fine-aim chips
+===================================+  y=200..202 2px NAVY horizon divider
|      ☁          ·(ball)    🌲🌲  |  y=202..294 Bright SKY_BLUE (#4EA2F3)
|                   🚩              |  Horizon red flag + chunky pixel trees
|       [ 7-FRAME CHUNKY GOLFER ]   |  y=294..360 Lush grass / bunker / green
|                                   |  TAP ANYWHERE on bottom half to SWING!
|   [==== 28-TICK 3-CLICK BAR ====] |  y=362..378 Wide meter + live cue
+-----------------------------------+
|  [◀]  [ 1W · 245m ]  [▶] [🔊][↺]  |  52px compact pixel utility bar (~7%)
+-----------------------------------+
```

### Exact Viewport Scaling
- **Primary Mobile (`390×844` @ 2× DPR):** Canvas renders at exact **`384×768` CSS px** (`2×` CSS = **exact `4×` physical pixels!**) + `54px` sleek bottom club/audio/reset bar = `822px` (zero overflow, zero dead chasms!).
- **Compact Mobile (`360×640` @ 2× DPR):** Canvas renders at exact **`288×576` CSS px** (`1.5×` CSS = **exact `3×` physical pixels!**) + `50px` bottom bar = `626px` (zero overflow, every button `≥ 48×48px`!).

---

## 3. 7-Frame Golfer Swing Sequence (`refs/swing-sequence-7frame.png`)

Crafted directly from the reference pixel grid (~`16×28` chunky art pixels rendered at `scale = 3` → `~48×84` crisp pixels in the bottom scene):
1. `0 — ADDRESS`: Side profile facing right, red cap, navy hair, white polo, royal blue pants, white shoes, peach arm angled down, gray shaft + navy clubhead behind white ball.
2. `1 — TAKEAWAY`: Wide athletic stance, arms pulling back, navy club rising behind left shoulder.
3. `2 — BACKSWING`: High coiled reach, arms raised left, long navy club extending diagonally high over red cap.
4. `3 — TOP COIL`: Head watching ball, shoulders coiled away, club cocked behind left shoulder.
5. `4 — IMPACT`: Dynamic forward lunge, back heel lifted, front leg braced, arms whipping gray shaft + navy head into ball with crisp spark.
6. `5 — FOLLOW`: Chest rotated open toward target, pivoted legs, navy club wrapped diagonally across back/shoulders.
7. `6 — ADMIRE`: Standing back-to-camera facing horizon trees & red flag, navy club resting horizontally across shoulders, watching the white ball soar up into the blue sky!

## 4. Direct Touch Ergonomics
- **Top half (Hole Map):** Tap or drag directly on the hole map (or zoomed green) to aim effortlessly; tap bottom-left `◀` or bottom-right `▶` corner zones for `2°` fine aim adjustments.
- **Bottom half (Golfer Scene):** Tap **anywhere** on the bottom half (instant `pointerdown`, zero delay!) to drive the 3-click swing (or 2-click putt, or dismiss callout / replay scorecard).
- **Bottom Bar (52px):** `◀` / `▶` cycle clubs with live `1W · 245m` readout, `SND` toggles 2A03 audio, `↺` resets round. All buttons `≥ 48×48px`.
