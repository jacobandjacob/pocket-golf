# docs/research.md — 1984 NES Golf Mechanics, Pixel Buffer & Mobile Ergonomics

## 1. Authentic 1984 NES *Golf* Core Mechanics

### 1.1 The 3-Click Swing Meter
Classic NES *Golf* (Nintendo, 1984) invented the genre-defining 3-click horizontal swing gauge:
1. **Idle (Address):** Meter sits empty at the snap marker (on the right third of the bar, around tick 18 of 26, leaving a short "snap/overshoot" zone to the right of the white sweet-spot ticks and a long "power" runway to the left).
2. **Click 1 (Start Backswing):** Indicator sweeps **leftward** from the white sweet-spot toward `100%` power at the far-left edge. Golfer transitions through `address → takeaway → top of backswing`.
3. **Click 2 (Lock Power & Start Downswing):** Pressing locks `power ∈ [0.15, 1.0]`. Indicator reverses and sweeps **rightward** back toward the white sweet-spot zone (golfer accelerates into downswing). If the player lets the bar hit the far-left edge without clicking, it auto-reverses at `100%` power.
4. **Click 3 (Lock Snap / Impact Accuracy):** Pressing near the white sweet-spot (`accuracy = 0`) hits dead straight.
   - **Early click (left of sweet spot):** Pull / **Hook** (curves left for a right-handed golfer; `accuracy < 0`).
   - **Late click (right of sweet spot):** Push / **Slice** (curves right; `accuracy > 0`).
   - **Missed click (runs past far-right edge):** Heavy slice + `-25%` power penalty (duffed shot).
   - Golfer snaps to `impact` and then `follow-through` frames as ball launches.

### 1.2 Club Table & Lie Penalties
Standard classic 8-club subset for v1 (clean, intuitive, zero bloat):
| Club | Full Carry (m) | Max Total w/ Roll (m) | Loft (deg) | Roll Factor | Notes |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `1W` | 215 | 245 | 14 | 0.24 | Tee/fairway driver; penalized heavily in rough/bunker |
| `3W` | 185 | 210 | 18 | 0.20 | Strong fairway wood |
| `5I` | 150 | 168 | 27 | 0.14 | Mid-long iron |
| `7I` | 125 | 138 | 34 | 0.11 | Versatile approach iron |
| `9I` | 100 | 109 | 42 | 0.09 | High loft, quick stop |
| `PW` | 75 | 81 | 48 | 0.07 | Approach wedge |
| `SW` | 50 | 54 | 56 | 0.05 | Best escape club from sand bunkers (minimal sand penalty) |
| `PT` | 0 | 28 | 0 | 1.00 | Ground-only putter (auto-selected on green) |

**Lie Multipliers:**
- **Tee / Fairway:** `1.00×` power, `1.00×` accuracy tolerance.
- **Rough:** `0.80×` power (`0.65×` for woods), slight extra dispersion.
- **Sand Bunker:** `0.55×` power for irons/woods, `0.85×` power for `SW`/`PW` (rewards smart club selection!).
- **Trees:** Colliding below canopy height (`z < 14m`) knocks ball down with `0.35×` speed deflection and crisp wood-knock SFX.

### 1.3 Deterministic 3D Ball Flight + Bounce + Roll (Fixed `60 Hz`)
Simulating in real-world meters `(x, y, z)` where `z >= 0` is altitude and `dt = 1/60`:
- Launch velocity from `power`, `club.carry`, `club.loft`, and `aimDeg`.
- **Air phase (`z > 0`):**
  - Constant gravity `g = 19.6 m/s²` (tuned slightly crisp for snappy arcade 2–3s flight time).
  - Wind acceleration proportional to wind speed and `loft` (high irons catch more wind than low drivers).
  - Hook/slice Magnus lateral curve applied progressively during flight based on `accuracy` offset.
- **Bounce & Roll phase (`z == 0`):**
  - On landing, surface restitution depends on terrain: Fairway (`0.38`), Green (`0.26`), Rough (`0.18`), Bunker (`0.05` — plugs cleanly in sand!).
  - Water (`terrain === 'water'`): instant splash animation + SFX, `+1` penalty stroke, ball drops back at the previous lie (or safe drop point before water).
  - Out of Bounds (`terrain === 'ob'`): `OUT OF BOUNDS` callout, `+1` penalty stroke, re-hit from previous position.
  - Once `vz` settles (`< 0.6 m/s`), ball rolls with terrain friction (`fairway: 1.8`, `rough: 4.5`, `green: 0.95`, `bunker: 8.0`) + green slope vector `(slopeX, slopeY)` when on the green.
- **Cup capture:** On the green, if distance to cup `<= 0.55m` and ground speed `<= 3.8 m/s`, ball drops into the cup with rattle SFX! Faster shots lip out / roll past.
- **Extension Seam (`ShotModifier[]`):** Every phase (`onLaunch`, `onAirStep`, `onBounce`, `onRollStep`, `onHazard`) calls registered modifiers cleanly so v2 weird rules (low-gravity moon holes, magnetic cups, portal bunkers, wind gusts) plug in without modifying core physics.

### 1.4 Putting Mode
- Entering the green switches the overhead map (right panel) to a **zoomed-in green view** (centered on green/cup) with crisp NES-style **slope arrows** drawn in dark-olive/light-green pixel glyphs showing break direction and steepness, while the left panel switches the golfer to a putting stance and simplifies the bar to a **2-click distance putt gauge** (1st tap starts, 2nd locks putt strength — classic, snappy, super thumb-friendly!).

---

## 2. Crisp `256×240` Pixel-Buffer Rendering on High-DPR Mobile

- Maintain an offscreen `256×240` logical framebuffer (`Uint32Array` or `ImageData` pixel plotter + integer-coord primitives) blitted once per frame to the visible `<canvas width="256" height="240">`.
- Style the visible canvas with:
  ```css
  image-rendering: pixelated;
  image-rendering: crisp-edges;
  ```
  and `ctx.imageSmoothingEnabled = false`.
- **Zero browser fonts on canvas:** Render ALL in-game text via a dedicated `8×8` 1-bit pixel bitmap font table (`src/render/font8x8.ts`) so typography is pixel-locked across macOS, iOS Safari, Android Chrome, and headless Linux Chromium.
- **Responsive fit inside portrait mobile (`390×844` and `360×640`):**
  - Upper stage holds the `256×240` canvas scaled cleanly to fill width (`max-width: 100%`, aspect `256 / 240`, constrained by `max-height` on short viewports like `360×640` so the thumb deck ALWAYS has comfortable room and zero overflow).

---

## 3. Mobile Browser Ergonomics & 2A03 Audio

- **Zero-delay touch:** Attach game actions to `pointerdown` (with `e.preventDefault()` where appropriate) instead of `click` — critical for frame-accurate 3-click swing timing.
- **Hold-to-repeat aiming:** `AIM ◀` / `AIM ▶` nudge `1°` immediately on `pointerdown`, then smoothly repeat after `180ms` while held; release on `pointerup` / `pointercancel` / `pointerleave`.
- **Viewport lockdown:** `height: 100dvh; width: 100vw; overflow: hidden; background: #000000; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;` with safe-area padding (`env(safe-area-inset-top)` / `env(safe-area-inset-bottom)`).
- **Web Audio 2A03 Synth:**
  - Lazy-create `AudioContext` and call `ctx.resume()` synchronously inside the very first `pointerdown` / `keydown` handler (mandatory on iOS Safari).
  - Use `square` oscillators (25%/50% pulse feel) for menu blips, tick pips, and birdie/par/bogey fanfares; `triangle` wave for low thump/club impact; filtered white-noise buffer for sand thud and water splash.


---

## 4. *Hot Shots Golf* (*Everybody's Golf*) Design Study — "Easy to Play, Hard to Master"

Distilled from research into Clap Hanz's classic 3-click arcade golf balance:

### 4.1 Why Auto-Locking at 100% Breaks Difficulty
- Never hand the player a free perfect 100% shot if they fail to tap Tap 2.
- Put the **100% Power Peak** slightly *before* the wall, followed by a red **OVER-SWING** zone.
- Stopping manually near 100% rewards skill; letting the bar slam the wall triggers **OVER-SWING**: faster return sweep (`+35%`) + halved impact zone (making Tap 3 tense and risky).

### 4.2 Dynamic 3-Tier Impact Zone & Instant Miss Readability
- **Perfect Impact (1-tick core, bright gold/pink):** Crisp chime + flash + `+4%` distance + dead-straight laser flight.
- **Safe Zone (flanking white ticks):** Solid clean shot. Width **dynamically shrinks** with club & lie:
  - Wedge on fairway = wide/forgiving (`5 ticks`)
  - Driver (`1W`) = tighter (`3 ticks`)
  - Rough = shrinks safe zone + slight meter tension + power cut
  - Bunker = tight (`2 ticks`, wider with `SW`)
  - Over-swing = halved safe zone + faster return
- **Miss Feedback (Turtle / Rabbit / Skull spirit):**
  - **Early Tap 3 (`FAST!`):** Pull/hook left + low hot flight.
  - **Late Tap 3 (`SLOW!`):** Weak push/slice right + `-15%` distance.
  - **Way Off / Missed (`DUFF!` / `SHANK!`):** Heavy `-40%` distance loss + wild spray.

### 4.3 Putting as a Readable 3-Second Puzzle
- Place a **red Flag Pin (`🚩`) directly on the putting power bar** marking exact flat-green distance to the cup.
- Show **animated flowing slope indicators** (speed = steepness) + simple `UP` / `DN` slope cue.
- Player reads: *"Flag is at tick 11, uphill + breaking left → aim right and hit 1–2 ticks past the flag."*
- Firm dead-center putts drop; overly fast putts **lip out** and roll past.

### 4.4 Meaningful Wind & Risk-Reward Club Choice
- Wind (`2–7 m/s`) meaningfully drifts high-loft shots (`5I`–`SW`), turning Hole 3's water-guarded Par 3 into a genuine club + aim read.
- Fairways reward control; rough/bunkers shrink the impact zone so laying up with a `3W`/`5I` is sometimes smarter than smashing `1W`.
