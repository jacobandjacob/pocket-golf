# STATUS.md — NES GOLF (v2 Portrait-Native Visual-First Redesign)

> **Compaction Rule:** Every subagent MUST read this file on startup. The coordinator MUST update this file after every phase and critique round.

## Current Phase
- **Active:** v2.1 — *Hot Shots Golf* Feel & Balance Pass (Over-Swing danger zone, dynamic club/lie 3-tier impact zone with Perfect Impact pink core + Fast/Slow/Shank feedback, Putting Flag Pin + animated flowing slope + lip-outs, meaningful loft-scaled wind + `NICE ON!` juice).

## Future Backlog (Saved Notes)
- **#5 — Backspin / Topspin Shot Shaping:** Simple mobile-friendly 1-tap spin toggle (`STD` / `BACK` / `TOP`) to stick greens with backspin or run drives out with topspin.
- **Weird v2 Modifiers (`ShotModifier[]`):** Plug fun/weird physics & hazard modifiers into `src/sim/physics.ts` once core arcade feel is locked.

## Design Pivot Log (Key Learning)
- **v1 Result (`af170d0`):** Scored 5/5 against the v1 spec (`256×240` top canvas + bottom button deck), **but** real phone playtesting revealed half the screen was wasted on oversized buttons and the 5-frame golfer art looked weak without a multi-frame sprite sheet reference.
- **v2 Target:** Approved 50/50 vertical portrait split (`192×384` canvas = exact `4×` physical px on `390×844` and `3×` on `360×640`), sunny chunky pixel palette, exact 7-frame swing sequence from `refs/swing-sequence-7frame.png`, direct drag-to-aim on the hole, and tap-anywhere-on-scene 3-click swing!

## Locked Decisions (v2)
- **Visual Anchors:** `refs/art-style-golfers.png`, `refs/swing-sequence-7frame.png`, `refs/nes-golf-anchor.png`
- **Logical Canvas:** `192×384` portrait native (`384×768` CSS = `4×` physical on `390×844`; `288×576` CSS = `3×` physical on `360×640`)
- **Canvas Screen Share Invariant:** Game canvas occupies `>= 82%` of total viewport height (controls `< 14%`, zero wasted voids)
- **Extension Seams Preserved:** `src/sim/physics.ts` (`ShotModifier[]`), `src/data/clubs.ts`, `src/data/holes.ts`, `src/audio/nesAudio.ts`

## Round-by-Round Critic Scorecard
| Version / Round | Layout & Space Use | Palette & Crispness | 7-Frame Art & Map | Mobile Touch & UX | Gameplay & Hygiene | P0 | P1 | P2 | Verdict |
| :--- | :---: | :---: | :---: | :---: | :---: | :-: | :-: | :-: | :--- |
| *(v1 Archive: B2)* | 5 / 5 | 5 / 5 | 5 / 5 | 5 / 5 | 5 / 5 | 0 | 0 | 2 | v1 PASS (superseded by v2 UX redesign) |
| *(pending v2 — R1)* | - | - | - | - | - | - | - | - | - |

## Open P0 / P1 Issues
- None yet (v2 build in progress).

## Tabu Log (Tried → Caused → Reverted)
- **v1 `256×240` landscape canvas + 50% button deck on portrait phone:** Wasted ~45% of phone screen on rarely tapped buttons; superseded by v2 50/50 vertical stacked portrait layout (`192×384` canvas + compact 52px club/utility strip).
