# docs/art-bible.md — Locked Visual & Mobile Layout Specification

> **Frozen Visual Anchor:** `refs/nes-golf-anchor.png` (1984 NES *Golf*, Hole 2 Tee).
> All visual critiques compare rendered captures directly against this spec and the anchor image.

---

## 1. Locked NES Palette (14 Colors Max)

Extracted directly from `refs/nes-golf-anchor.png` and locked for both the `256×240` game canvas and the mobile thumb control deck:

| Token | Hex | Usage |
| :--- | :--- | :--- |
| `VOID` | `#000000` | Outer screen void, map background, shoreline/bunker outlines, meter gaps, button background |
| `WHITE` | `#FEFEFE` | All `8×8` bitmap text, golfer cap/shirt/shoes, ball, flagstick, meter sweet-spot ticks, active focus |
| `SKY_BLUE` | `#0196FF` | Side-view sky, overhead water hazards, active meter fill highlight |
| `HUD_BLUE` | `#157FC8` | HUD brackets, HUD divider bars, power meter tick bars, mobile deck borders |
| `DARK_BLUE` | `#003F6C` | Inactive/dimmed meter ticks, pressed button fill, subtle secondary border |
| `PANTS_BLUE` | `#0100C0` | Golfer pants, tee markers, cap shadow accent |
| `FAIRWAY` | `#A5BE00` | Overhead fairway, side-view midground horizon strip |
| `DARK_GREEN` | `#3A7900` | Putting green, tee box, side-view foreground grass strip, primary pine tree body |
| `DEEP_GREEN` | `#1F4B00` | Pine tree shading, rough stipple dots, green slope arrow shadow |
| `SAND` | `#FFC8B4` | Sand bunkers (always framed by a 1px `VOID` `#000000` outline) |
| `SKIN` | `#F19371` | Golfer face, arms, hands |
| `CLUB_BROWN` | `#772C03` | Driver/iron club head, tree trunks |
| `FLAG_RED` | `#E43820` | Flag pennant, hook/slice danger zone indicator, water/OB callout accent |
| `GOLD` | `#F8B800` | Birdie highlight, active swing cursor pip, club shaft/highlight accent |

*Strict Rule:* No grays, no drop shadows, no CSS linear-gradients, no transparency blurs, no anti-aliased fonts.

---

## 2. Locked `256×240` Pixel Region Geometry

Measured directly from `refs/nes-golf-anchor.png`:

```text
+-------------------------------------------------------------------+ (256 x 240)
|  x=6..116, y=9..89               |  x=120..248, y=16..238         |
|  [ BLUE-BRACKETED HUD ]          |                                |
|    y=9   STROKE PLAY             |                                |
|    y=18  OUT 2   (or HOLE 2)     |     TOP-DOWN OVERHEAD          |
|    y=27  361m                    |         HOLE MAP               |
|    y=36  PAR 4       W: 3m ->    |    (floating on #000000)       |
|    y=45  ══════════════ (blue)   |                                |
|    y=50  SHOT     SCORE          |     [Putting Green + Flag]     |
|    y=60  ══════════════ (blue)   |       [Bunkers]                |
|    y=68  1 · 0    ±0    0        |     [Cyan Water Lake]          |
|                                  |         [Fairway]              |
|  x=11..103, y=92..190 (93×99)    |       [Trees & Rough]          |
|  [ SIDE-VIEW SWING VIEWPORT ]    |       [Tee Box + Markers]      |
|    y=92..157  SKY_BLUE           |                                |
|    y=158..182 FAIRWAY (horizon)  |                                |
|    y=183..190 DARK_GREEN (lie)   |                                |
|    Golfer sprite at x=30..76     |                                |
|                                  |                                |
|  x=26..103, y=192..198 (78×7)    |                                |
|  [ 26-TICK 3-CLICK METER BAR ]   |                                |
|    White sweet-spot at ticks 17-18                                |
|                                  |                                |
|  x=30..92, y=207..214            |                                |
|  CLUB 1W                         |                                |
+-------------------------------------------------------------------+
```

### Exact Sub-Region Coordinates
- **HUD Outer Frame:** `x: 6..116` (`w: 111`), `y: 9..89` (`h: 81`)
  - Left bracket (`x=6..8`): vertical `HUD_BLUE` bar (`y=11..87`) with 2px inward corner nibs at `y=9..11` and `y=87..89`.
  - Right bracket (`x=114..116`): mirrored inward corner nibs.
  - Horizontal rules (`x=11..111`): `y=45..46` and `y=60..61` in `HUD_BLUE`.
- **Swing Viewport:** `x: 11..103` (`w: 93`), `y: 92..190` (`h: 99`)
  - Sky: `y=92..157` (`SKY_BLUE`)
  - Horizon band: `y=158..182` (`FAIRWAY` normally; shifts to `DARK_GREEN` when on putting green)
  - Foreground lie band: `y=183..190` (`DARK_GREEN` on tee/fairway/green, stippled `DARK_GREEN`/`DEEP_GREEN` in rough, `SAND` in bunker)
  - Tee markers (tee shot only): two `5×6` `PANTS_BLUE` balls with `1×1` `WHITE` highlight at `x=21, y=181` and `x=91, y=181`.
- **3-Click Meter Bar:** `x: 26..103` (`w: 78`), `y: 192..198` (`h: 7`)
  - 26 vertical ticks, each `2px` wide separated by `1px` `VOID` gap (`26 * 3 = 78px`).
  - Sweet-spot marker: ticks `17` and `18` (`x=77..78` and `x=80..81`) rendered in bright `WHITE` (matching anchor's iconic double white vertical bar on the right-center!).
  - Ticks `0..16`: power zone (`HUD_BLUE`, fills with `WHITE`/`GOLD` during sweep).
  - Ticks `19..25`: late-snap / slice zone (`HUD_BLUE`, turns `FLAG_RED` if overshot).
- **Club Readout:** Centered beneath bar at `y=207` (`CLUB 1W`, `CLUB 5I`, `CLUB PT`, etc.).
- **Right Overhead Map Viewport:** `x: 120..248` (`w: 128`), `y: 16..238` (`h: 222`).

---

## 3. Custom `8×8` Bitmap Font Spec

- Strictly `8×8` pixel cell (glyphs occupy `7×7` with 1px right/bottom spacing), chunky NES arcade weight (2px thick vertical stems on uppercase letters matching `STROKE PLAY` and `CLUB 1W` in `refs/nes-golf-anchor.png`).
- Required charset: `A-Z`, `0-9`, `SPACE`, `.`, `·`, `:`, `-`, `+`, `±`, `/`, `!`, `?`, `m`, `◀`, `▶`, `▲`, `▼`, wind arrows (`↑↗→↘↓↙←↖`).

---

## 4. Sprite & Tile Specs

### 4.1 Golfer 5-Frame Swing Sequence (`48×44` sprite frame, anchored at feet `y=188`)
Matches the charming chunky 1984 NES golfer silhouette from `refs/nes-golf-anchor.png`:
- White baseball cap with brim facing right (`WHITE`, `PANTS_BLUE` hair/shadow tuck)
- Profile face with round nose (`SKIN`, `VOID` eye/mustache pixel)
- White short-sleeve polo shirt (`WHITE`, slight `PANTS_BLUE` back/collar shadow)
- Bent-knee athletic stance in cobalt blue trousers (`PANTS_BLUE` with 1px `WHITE`/`SKIN` highlight seam)
- Chunky white golf shoes (`WHITE`)
- Arms (`SKIN`) gripping club shaft (`WHITE`/`GOLD`) + wood/iron head (`CLUB_BROWN`)
- **5 Distinct Frames (audited in `?mode=contact-sheet`):**
  1. `0 — Address`: Club resting behind ball on ground (`x≈73, y≈185`), exact match to anchor.
  2. `1 — Takeaway`: Shoulders rotated, arms & club swung halfway back to the left (`~45°` back).
  3. `2 — Top of Backswing`: Club wrapped high behind golfer's cap/shoulders (`~145°` coiled).
  4. `3 — Impact`: Hips rotated forward, straight lead arm, club head striking ball at bottom of arc with crisp 3-pixel impact spark.
  5. `4 — Follow-Through`: Club swung high over left/front shoulder, chest turned toward target, back heel lifted.

### 4.2 Overhead Course Tiles & Features
- **Pine Tree Sprite (`7×9` pixel cluster):** Rounded layered dark-green crown (`DARK_GREEN` + `DEEP_GREEN` shadow pixels) over a 1–2px `CLUB_BROWN` trunk, scattered organically around the perimeter rough so the silhouette has the exact scalloped NES tree-line edge seen in `refs/nes-golf-anchor.png`.
- **Water Hazard:** Solid `SKY_BLUE` fill surrounded by a crisp 1px `VOID` `#000000` border + occasional 2px `WHITE` shimmer pixel.
- **Sand Bunker:** Solid `SAND` `#FFC8B4` fill surrounded by a crisp 1px `VOID` `#000000` border.
- **Tee Box:** Rectangular `DARK_GREEN` pad with checkered `FAIRWAY`/`DARK_GREEN` border fringe and two `PANTS_BLUE` tee marker dots.
- **Putting Green & Flag:** Oval `DARK_GREEN` pad with crisp vertical `WHITE` flagstick (`1×11px`) and `FLAG_RED` triangular pennant fluttering with wind direction.
- **Ball & Shadow:** `3×3` `WHITE` cross/dot ball with a separate `2×1` `VOID` shadow offset downward/right proportional to altitude `z` so height reads effortlessly!

---

## 5. Portrait Mobile Shell Layout (`390×844` primary, `360×640` compact)

```text
+-----------------------------------+  100dvh, pure #000000, overflow: hidden
|   safe-area-inset-top             |
| +-------------------------------+ |
| |                               | |
| |   256×240 NES GAME CANVAS     | |  width: min(100vw, calc(56dvh * 256 / 240))
| |   (crisp pixelated scaling)   | |  aspect-ratio: 256 / 240
| |                               | |
| +-------------------------------+ |
| ───────── HUD_BLUE RULE ───────── |  2px solid #157FC8
|                                   |
|  [ ◀ AIM ] [ AIM ▶ ]  [ ▲ CLUB ]  |  all buttons >= 52×52px (>= 48px min)
|                       [ ▼ CLUB ]  |  pixel borders, pure NES palette
|  +-----------------------------+  |
|  |       [  SWING / PUTT  ]    |  |  prime lower-thumb zone (>= 68px tall)
|  +-----------------------------+  |  pointerdown zero-latency trigger
|   [SND ON]           3-CLICK NES  |
|   safe-area-inset-bottom          |
+-----------------------------------+
```

- **Zero occlusion invariant:** The game canvas and thumb control deck live in a clean vertical flex column (`flex-direction: column`); controls NEVER float over the canvas.
- **Compact phone (`360×640`) invariant:** Canvas cleanly caps height (`max-height: 53dvh`) and deck tightens vertical gaps so every button stays `>= 48×48px` with zero vertical or horizontal scroll.
- **Desktop / Landscape fallback:** Centers a sleek phone-proportioned arcade column (`max-width: 480px`) or responsive side-by-side layout on wide screens with full keyboard shortcuts displayed subtly.
