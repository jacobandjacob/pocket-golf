import { ClubSpec } from '../data/clubs';
import {
  distanceMeters,
  MAP_H,
  MAP_OFFSET_X,
  MAP_OFFSET_Y,
  MAP_W,
  metersToYards,
  RasterizedHole,
  Vec2,
} from '../data/holes';
import {
  BallState,
  computeFlatPuttPower,
  GREEN_FRICTION,
  GREEN_SLOPE_SCALE,
  SpinType,
  StrikeGrade,
} from '../sim/physics';
import {
  ALL_FONT_SAMPLE_ROWS,
  drawSmallText,
  drawSmallTextCentered,
  drawTextCentered,
} from './font8x8';
import {
  CLOUD_LEGEND,
  CLOUD_SPRITE,
  drawGolfer,
  HORIZON_TREE_LEGEND,
  HORIZON_TREE_SPRITE,
  PINE_TREE_LEGEND,
  PINE_TREE_SPRITE,
  SWING_FRAME_NAMES,
  SwingFrame,
  TEE_MARKER_LEGEND,
  TEE_MARKER_SPRITE,
} from './golferSprites';
import { ColorKey } from './palette';
import { NES_HEIGHT, NES_WIDTH, PixelBuffer } from './pixelBuffer';

export type MeterPhase = 'idle' | 'power' | 'accuracy' | 'locked';

export interface RenderState {
  mode: 'play' | 'contact-sheet' | 'scorecard';
  hole: RasterizedHole;
  /** Active per-hole randomized wind vector (m/s) */
  wind: Vec2;
  ball: BallState;
  club: ClubSpec;
  aimDeg: number;
  selectedSpin: SpinType;
  stroke: number;
  totalScore: number;
  totalParSoFar: number;
  bestScore: number | null;
  holeScores: readonly (number | null)[];
  holePars: readonly number[];
  meterPhase: MeterPhase;
  /** 0..27 tick index: 0..2 OVER-SWING (red), 3..20 power runway (3=100%), 20 PERFECT PINK core */
  meterTick: number;
  lockedPowerTick: number | null;
  lockedAccTick: number | null;
  /** Dynamic safe impact half-width in ticks around METER_PERFECT_TICK (shrinks on 1W, rough, bunker, over-swing!) */
  safeHalfWidth: number;
  overSwung: boolean;
  lastStrikeGrade: StrikeGrade | null;
  shotCalloutText: string | null;
  shotCalloutColor: ColorKey;
  golferFrame: SwingFrame;
  /** 0..1 visual arc progress of the launched ball soaring into the sunny bottom-half sky */
  skyBallProgress: number;
  isPuttingView: boolean;
  puttMaxMeters: number;
  isHoled: boolean;
  bannerText: string | null;
  bannerSubtext: string | null;
  debugRegions: boolean;
  frameCount: number;
}

export const METER_TICKS = 28;
export const METER_OVERSWING_MAX_TICK = 2; // ticks 0..2 = red OVER-SWING zone!
export const METER_MAX_POWER_TICK = 3; // tick 3 = crisp 100% power peak
export const METER_PERFECT_TICK = 20; // tick 20 = 1-tick PINK Perfect Impact core!
// Keep compatibility aliases for existing references
export const METER_SWEET_LEFT = METER_PERFECT_TICK;
export const METER_SWEET_RIGHT = METER_PERFECT_TICK;

// Layout Y bands for 192x384 portrait canvas
export const HUD_H = 22;
export const DIVIDER_Y = 200; // Top hole: y=22..200 (178px), Bottom golfer scene: y=202..384 (182px)
export const SCENE_Y = 202;
export const HORIZON_Y = 294;

// Corner aim nudge hitboxes inside top hole panel (logical pixels)
export const AIM_LEFT_BOX = { x: 4, y: 176, w: 22, h: 20 };
export const AIM_RIGHT_BOX = { x: 166, y: 176, w: 22, h: 20 };

// Interactive Hot Shots Ball Striker hitbox (bottom-right of golfer scene, 36x42 logical = 72x84 CSS px!)
export const BALL_STRIKER_BOX = { x: 152, y: 312, w: 36, h: 42 };

function windArrowGlyph(wx: number, wy: number, minThreshold = 0.3): string {
  const speed = Math.hypot(wx, wy);
  if (speed < minThreshold) return '·';
  const ang = (Math.atan2(wy, wx) * 180) / Math.PI;
  const octant = Math.round(ang / 45);
  switch (octant) {
    case 0: return '→';
    case 1: return '↘';
    case 2: return '↓';
    case 3: return '↙';
    case 4:
    case -4: return '←';
    case -3: return '↖';
    case -2: return '↑';
    case -1: return '↗';
    default: return '→';
  }
}

function formatRelPar(diff: number): string {
  if (diff === 0) return '±0';
  return diff > 0 ? `+${diff}` : `${diff}`;
}

export function renderFrame(fb: PixelBuffer, state: RenderState): void {
  fb.clear('VOID');

  if (state.mode === 'contact-sheet') {
    renderContactSheet(fb);
    return;
  }

  if (state.mode === 'scorecard') {
    renderScorecard(fb, state);
    return;
  }

  // 1. Compact 2-row pixel HUD bar (y=0..22)
  renderTopHud(fb, state);

  // 2. Top Half (~46%): Full-width Interactive Hole Map or Zoomed Putting Green (y=22..200)
  if (state.isPuttingView) {
    renderPuttingGreenZoom(fb, state);
  } else {
    renderOverheadMap(fb, state);
  }

  // Subtle corner fine-aim chips (◀ / ▶) when ready to aim (NEVER shown when holed!)
  if (!state.ball.inFlight && state.meterPhase === 'idle' && !state.isHoled) {
    renderAimCornerChips(fb);
  }

  // 3. Crisp 2px horizon divider (y=200..202)
  fb.fillRect(0, DIVIDER_Y, NES_WIDTH, 2, 'NAVY');

  // 4. Bottom Half (~48%): Sunny 7-Frame Golfer Scene + Wide Embedded 3-Click Meter (y=202..384)
  renderGolferScene(fb, state);

  // 5. Celebration card when holed, or standard callout banner
  if (state.isHoled && state.bannerText) {
    renderHoledCelebration(fb, state);
  } else if (state.bannerText) {
    renderBanner(fb, state.bannerText, state.bannerSubtext);
  }

  if (state.debugRegions) {
    renderDebugRegions(fb);
  }
}

function renderTopHud(fb: PixelBuffer, state: RenderState): void {
  fb.fillRect(0, 0, NES_WIDTH, HUD_H, 'NAVY');
  fb.fillRect(0, HUD_H - 1, NES_WIDTH, 1, 'SKY_BLUE');

  const remYards = Math.max(
    1,
    metersToYards(distanceMeters(state.hole, state.ball, state.hole.def.cup)),
  );
  const displayYards =
    state.stroke === 0 && !state.ball.inFlight
      ? metersToYards(state.hole.def.distanceMeters)
      : remYards;

  // Row 1 (y=3): OUT 2 · PAR 4 · 395y
  drawSmallText(fb, state.hole.def.label, 5, 3, 'WHITE', 6);
  drawSmallTextCentered(fb, `PAR ${state.hole.def.par}`, 96, 3, 'SKY_BLUE', 6);
  const distStr = `${displayYards}y`;
  drawSmallText(fb, distStr, NES_WIDTH - 5 - distStr.length * 6, 3, 'GOLD', 6);

  // Row 2 (y=12): SHOT 1 · ±0 · W9↗ (live randomized wind in mph!)
  drawSmallText(fb, `SHOT ${state.stroke}`, 5, 12, 'WHITE', 6);
  const relPar = state.totalScore - state.totalParSoFar;
  drawSmallTextCentered(fb, formatRelPar(relPar), 96, 12, relPar < 0 ? 'GOLD' : 'WHITE', 6);
  const windMph = Math.round(Math.hypot(state.wind.x, state.wind.y) * 2.237);
  const wArrow = windArrowGlyph(state.wind.x, state.wind.y);
  const windStr = `W${windMph}${wArrow}`;
  drawSmallText(fb, windStr, NES_WIDTH - 5 - windStr.length * 6, 12, 'SKY_BLUE', 6);
}

function renderAimCornerChips(fb: PixelBuffer): void {
  // Subtle non-intrusive bottom-left & bottom-right ◀ / ▶ aim chips
  for (const [box, glyph] of [
    [AIM_LEFT_BOX, '◀'],
    [AIM_RIGHT_BOX, '▶'],
  ] as const) {
    fb.fillRect(box.x, box.y, box.w, box.h, 'NAVY');
    fb.strokeRect(box.x, box.y, box.w, box.h, 'SKY_BLUE');
    drawSmallTextCentered(fb, glyph, box.x + Math.floor(box.w / 2), box.y + 6, 'WHITE', 6);
  }
}

function renderOverheadMap(fb: PixelBuffer, state: RenderState): void {
  const { hole } = state;
  const grid = hole.grid;

  // 1. Base terrain + crisp 1px VOID borders around water & sand bunkers
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const code = grid[y * MAP_W + x];
      if (code === 0) continue;

      const sx = MAP_OFFSET_X + x;
      const sy = MAP_OFFSET_Y + y;

      if (code === 1) {
        // Playable open Rough — visibly darker mowed green than sunlit Fairway!
        fb.setPixel(sx, sy, 'ROUGH_GREEN');
      } else if (code === 2) {
        // Crisp sunlit Fairway
        fb.setPixel(sx, sy, 'FAIRWAY');
      } else if (code === 3) {
        const { teeBox } = hole.def;
        const onFringe =
          x === teeBox.x ||
          x === teeBox.x + 1 ||
          x === teeBox.x + teeBox.w - 1 ||
          x === teeBox.x + teeBox.w - 2 ||
          y === teeBox.y ||
          y === teeBox.y + 1;
        fb.setPixel(sx, sy, onFringe && ((x + y) & 1) === 0 ? 'FAIRWAY' : 'DARK_GREEN');
      } else if (code === 4) {
        fb.setPixel(sx, sy, 'DARK_GREEN');
      } else if (code === 5 || code === 6) {
        const isBorder =
          (x > 0 && grid[y * MAP_W + (x - 1)] !== code) ||
          (x < MAP_W - 1 && grid[y * MAP_W + (x + 1)] !== code) ||
          (y > 0 && grid[(y - 1) * MAP_W + x] !== code) ||
          (y < MAP_H - 1 && grid[(y + 1) * MAP_W + x] !== code);
        fb.setPixel(sx, sy, isBorder ? 'VOID' : code === 5 ? 'SAND' : 'WATER');
      }
    }
  }

  // 2. Clustered shoreline white sparkles inside eastern water shore
  const shimmerPhase = (state.frameCount >> 5) & 1;
  for (let y = 4; y < MAP_H - 4; y++) {
    for (let x = 4; x < MAP_W - 4; x++) {
      if (grid[y * MAP_W + x] !== 6) continue;
      const nearEastShore = grid[y * MAP_W + (x + 2)] !== 6 && grid[y * MAP_W + (x + 1)] === 6;
      if (nearEastShore && (y % 15 === 0 || y % 15 === 3)) {
        fb.setPixel(MAP_OFFSET_X + x - shimmerPhase, MAP_OFFSET_Y + y, 'WHITE');
      }
    }
  }

  // 3. Blue tee markers
  const { teeBox } = hole.def;
  fb.drawSprite(
    MAP_OFFSET_X + teeBox.x + 6,
    MAP_OFFSET_Y + teeBox.y + 3,
    TEE_MARKER_SPRITE,
    TEE_MARKER_LEGEND,
  );
  fb.drawSprite(
    MAP_OFFSET_X + teeBox.x + teeBox.w - 11,
    MAP_OFFSET_Y + teeBox.y + 3,
    TEE_MARKER_SPRITE,
    TEE_MARKER_LEGEND,
  );

  // 4. Scalloped pine trees
  for (const t of hole.trees) {
    fb.drawSprite(
      MAP_OFFSET_X + t.x - 3,
      MAP_OFFSET_Y + t.y - 6,
      PINE_TREE_SPRITE,
      PINE_TREE_LEGEND,
    );
  }

  // 5. Cup & fluttering crimson flagstick (matches active randomized wind!)
  const cupX = MAP_OFFSET_X + Math.round(hole.def.cup.x);
  const cupY = MAP_OFFSET_Y + Math.round(hole.def.cup.y);
  fb.fillRect(cupX - 1, cupY, 3, 2, 'VOID');
  fb.fillRect(cupX, cupY - 11, 1, 12, 'WHITE');
  const flagDir = state.wind.x < 0 ? -1 : 1;
  fb.fillRect(flagDir > 0 ? cupX + 1 : cupX - 5, cupY - 11, 5, 2, 'CAP_RED');
  fb.fillRect(flagDir > 0 ? cupX + 1 : cupX - 4, cupY - 9, 4, 2, 'CAP_RED');

  // 6. Aim line & landing reticle or live flight trail (NEVER shown when ball is holed!)
  const bx = MAP_OFFSET_X + Math.round(state.ball.x);
  const by = MAP_OFFSET_Y + Math.round(state.ball.y);

  if (state.isHoled) {
    // Crisp animated golden starburst around the cup!
    drawCupSparkles(fb, cupX, cupY, state.frameCount);
  } else if (!state.ball.inFlight) {
    const rad = (state.aimDeg * Math.PI) / 180;
    const lenPx = Math.min(132, Math.max(16, Math.round(state.club.carryMeters / hole.def.metersPerPx)));
    const tx = Math.max(4, Math.min(NES_WIDTH - 5, Math.round(bx + Math.sin(rad) * lenPx)));
    const ty = Math.max(MAP_OFFSET_Y + 4, Math.min(DIVIDER_Y - 5, Math.round(by - Math.cos(rad) * lenPx)));
    fb.drawLine(bx, by, tx, ty, 'WHITE', true);
    fb.fillRect(tx - 2, ty, 5, 1, 'WHITE');
    fb.fillRect(tx, ty - 2, 1, 5, 'WHITE');
    fb.setPixel(tx, ty, 'CAP_RED');
  } else {
    // Super Spin shots leave a special colored arcade trail!
    const trailCol: ColorKey = state.ball.superSpin
      ? state.ball.shotSpin === 'back'
        ? 'SKY_BLUE'
        : state.ball.shotSpin === 'top'
          ? 'GOLD'
          : 'PERFECT_PINK'
      : 'WHITE';
    for (let i = 0; i < state.ball.trail.length; i += 2) {
      const pt = state.ball.trail[i];
      fb.setPixel(MAP_OFFSET_X + Math.round(pt.x), MAP_OFFSET_Y + Math.round(pt.y), trailCol);
    }
  }

  // 7. Ball + ground altitude shadow (ball disappears cleanly into cup when holed!)
  if (!state.isHoled) {
    const altPx = Math.min(16, Math.round(state.ball.z * 0.42));
    if (altPx > 0) {
      fb.fillRect(bx - 1, by, 3, 2, 'VOID');
    }
    const ballDrawY = Math.max(MAP_OFFSET_Y + 1, by - altPx);
    fb.fillRect(bx - 1, ballDrawY - 1, 3, 3, 'WHITE');
    fb.setPixel(bx - 1, ballDrawY - 1, 'NAVY');
    fb.setPixel(bx + 1, ballDrawY + 1, 'NAVY');
  }
}

function renderPuttingGreenZoom(fb: PixelBuffer, state: RenderState): void {
  const vx = 4;
  const vy = MAP_OFFSET_Y + 4;
  const vw = NES_WIDTH - 8;
  const vh = MAP_H - 8;

  fb.fillRect(vx, vy, vw, vh, 'FAIRWAY');
  fb.strokeRect(vx, vy, vw, vh, 'SKY_BLUE');

  const gcx = vx + Math.floor(vw / 2);
  const gcy = vy + Math.floor(vh / 2);
  const rx = 74;
  const ry = 68;
  for (let y = vy + 2; y < vy + vh - 2; y++) {
    for (let x = vx + 2; x < vx + vw - 2; x++) {
      const dx = (x - gcx) / rx;
      const dy = (y - gcy) / ry;
      if (dx * dx + dy * dy <= 1.0) {
        fb.setPixel(x, y, 'DARK_GREEN');
      }
    }
  }

  // Header badge
  fb.fillRect(gcx - 42, vy + 4, 84, 11, 'NAVY');
  drawSmallTextCentered(
    fb,
    state.isHoled ? 'IN THE CUP!' : 'PUTTING',
    gcx,
    vy + 6,
    state.isHoled ? 'GOLD' : 'WHITE',
    6,
  );

  // Animated Hot Shots flowing slope indicators across the zoomed green (speed & color = steepness!)
  const { greenSlope } = state.hole.def;
  const slopeMag = Math.hypot(greenSlope.x, greenSlope.y);
  const slopeGlyph = windArrowGlyph(greenSlope.x, greenSlope.y, 0.04);
  if (!state.isHoled) {
    const flowPhase = (state.frameCount * Math.max(0.14, slopeMag * 0.72)) % 14;
    const ux = slopeMag > 0.01 ? greenSlope.x / slopeMag : 0;
    const uy = slopeMag > 0.01 ? greenSlope.y / slopeMag : 0;
    const beadCol: ColorKey = slopeMag >= 0.48 ? 'CAP_RED' : slopeMag >= 0.36 ? 'GOLD' : 'FAIRWAY';

    for (let gy = gcy - 44; gy <= gcy + 44; gy += 22) {
      for (let gx = gcx - 52; gx <= gcx + 52; gx += 26) {
        const dx = (gx - gcx) / (rx - 10);
        const dy = (gy - gcy) / (ry - 14);
        if (dx * dx + dy * dy <= 0.85) {
          // Static faint grid anchor dot
          fb.setPixel(gx, gy, 'DEEP_GREEN');
          // Flowing bright slope bead moving continuously in break direction!
          const fx = Math.round(gx + ux * (flowPhase - 7));
          const fy = Math.round(gy + uy * (flowPhase - 7));
          const fdx = (fx - gcx) / (rx - 4);
          const fdy = (fy - gcy) / (ry - 6);
          if (fdx * fdx + fdy * fdy <= 0.92) {
            fb.fillRect(fx, fy, 2, 2, beadCol);
            // Tiny trailing tail pixel so direction reads instantly even in a still screenshot!
            fb.setPixel(Math.round(fx - ux * 2), Math.round(fy - uy * 2), 'GOLD');
          }
        }
      }
    }
  }

  const scale = 3.6;
  const gDef = state.hole.def.greenShape;
  const toZoomX = (mx: number) => Math.round(gcx + (mx - gDef.cx) * scale);
  const toZoomY = (my: number) => Math.round(gcy + (my - gDef.cy) * scale);

  const cupX = Math.max(vx + 12, Math.min(vx + vw - 12, toZoomX(state.hole.def.cup.x)));
  const cupY = Math.max(vy + 20, Math.min(vy + vh - 16, toZoomY(state.hole.def.cup.y)));
  const ballX = Math.max(vx + 8, Math.min(vx + vw - 8, toZoomX(state.ball.x)));
  const ballY = Math.max(vy + 18, Math.min(vy + vh - 14, toZoomY(state.ball.y)));

  // True-scale pixel cup (~2 zoomed px @ 3.6x = 0.55 map px — exact 1:1 with 0.55px hitbox!)
  fb.fillRect(cupX - 2, cupY - 1, 5, 3, 'DEEP_GREEN');
  fb.fillRect(cupX - 1, cupY - 2, 3, 5, 'DEEP_GREEN');
  fb.fillRect(cupX - 1, cupY - 1, 3, 3, 'VOID');
  fb.setPixel(cupX, cupY - 2, 'VOID');
  fb.setPixel(cupX, cupY + 2, 'VOID');
  fb.setPixel(cupX - 2, cupY, 'VOID');
  fb.setPixel(cupX + 2, cupY, 'VOID');

  if (state.isHoled) {
    // Ball sunk cleanly inside cup! Golden celebratory starburst + crisp white ball peek inside rim!
    fb.fillRect(cupX - 1, cupY - 1, 2, 2, 'WHITE');
    drawCupSparkles(fb, cupX, cupY, state.frameCount);
  } else {
    if (!state.ball.inFlight) {
      const rad = (state.aimDeg * Math.PI) / 180;
      const len = 42;
      const tx = Math.max(vx + 4, Math.min(vx + vw - 4, Math.round(ballX + Math.sin(rad) * len)));
      const ty = Math.max(vy + 16, Math.min(vy + vh - 14, Math.round(ballY - Math.cos(rad) * len)));
      fb.drawLine(ballX, ballY, tx, ty, 'WHITE', true);
      fb.fillRect(tx - 1, ty - 1, 3, 3, 'GOLD');
    }

    // Ball
    fb.fillRect(ballX - 2, ballY - 2, 4, 4, 'WHITE');
    fb.setPixel(ballX - 2, ballY - 2, 'DARK_GREEN');
    fb.setPixel(ballX + 1, ballY + 1, 'NAVY');
  }

  // Hot Shots Slope + Plays-Like Uphill/Downhill yardage legend footer!
  if (!state.isHoled) {
    const slopeStrength = Math.max(1, Math.round(slopeMag * 10));
    const refPos = state.ball.inFlight ? state.ball.lastSafePos : state.ball;
    const toCupX = state.hole.def.cup.x - refPos.x;
    const toCupY = state.hole.def.cup.y - refPos.y;
    const toCupLen = Math.hypot(toCupX, toCupY);
    const distM = distanceMeters(state.hole, refPos, state.hole.def.cup);
    let elevTag = 'FLAT';
    let elevCol: ColorKey = 'GOLD';
    if (toCupLen > 0.2) {
      // Positive dot means slope pushes ball TOWARD cup -> DOWNHILL (plays shorter!)
      const slopeAccelDot =
        ((greenSlope.x * toCupX + greenSlope.y * toCupY) / toCupLen) * GREEN_SLOPE_SCALE;
      const deltaYards = Math.round(distM * (-slopeAccelDot / GREEN_FRICTION) * 1.09361);
      if (deltaYards >= 1) {
        elevTag = `UP +${deltaYards}y`;
        elevCol = 'SKY_BLUE';
      } else if (deltaYards <= -1) {
        elevTag = `DN ${deltaYards}y`;
        elevCol = 'GOLD';
      } else {
        elevCol = 'WHITE';
      }
    }
    const footerStr = `SLOPE ${slopeGlyph}${slopeStrength} · ${elevTag}`;
    const fw = Math.min(vw - 6, footerStr.length * 6 + 10);
    fb.fillRect(gcx - Math.floor(fw / 2), vy + vh - 13, fw, 11, 'NAVY');
    drawSmallTextCentered(fb, footerStr, gcx, vy + vh - 11, elevCol, 6);
  }
}

function drawCupSparkles(fb: PixelBuffer, cx: number, cy: number, frameCount: number): void {
  const phase = (frameCount >> 3) & 1;
  const r1 = phase === 0 ? 8 : 11;
  const r2 = phase === 0 ? 12 : 9;
  const rays: readonly [number, number, ColorKey][] = [
    [0, -r1, 'GOLD'],
    [0, r1, 'GOLD'],
    [-r1, 0, 'GOLD'],
    [r1, 0, 'GOLD'],
    [-Math.round(r2 * 0.7), -Math.round(r2 * 0.7), 'WHITE'],
    [Math.round(r2 * 0.7), -Math.round(r2 * 0.7), 'WHITE'],
    [-Math.round(r2 * 0.7), Math.round(r2 * 0.7), 'WHITE'],
    [Math.round(r2 * 0.7), Math.round(r2 * 0.7), 'WHITE'],
  ];
  for (const [dx, dy, col] of rays) {
    fb.fillRect(cx + dx - 1, cy + dy, 3, 1, col);
    fb.fillRect(cx + dx, cy + dy - 1, 1, 3, col);
  }
}

function renderGolferScene(fb: PixelBuffer, state: RenderState): void {
  // Sunny blue sky (y=202..294) matching refs/art-style-golfers.png & refs/swing-sequence-7frame.png!
  fb.fillRect(0, SCENE_Y, NES_WIDTH, HORIZON_Y - SCENE_Y, 'SKY_BLUE');

  // Fluffy 8-bit clouds drifting gently across sky
  const drift = (state.frameCount >> 5) % 240;
  const c1x = ((26 + drift) % 220) - 24;
  const c2x = ((126 + (drift >> 1)) % 220) - 24;
  fb.drawSprite(c1x, SCENE_Y + 16, CLOUD_SPRITE, CLOUD_LEGEND, 2);
  fb.drawSprite(c2x, SCENE_Y + 26, CLOUD_SPRITE, CLOUD_LEGEND, 2);

  // Vibrant sunlit fairway grass (y=294..384)
  const lie = state.ball.lie;
  const baseGround: ColorKey = state.isPuttingView ? 'DARK_GREEN' : 'FAIRWAY';
  fb.fillRect(0, HORIZON_Y, NES_WIDTH, NES_HEIGHT - HORIZON_Y, baseGround);

  // Horizon trees on the right (exact style from refs/art-style-golfers.png & refs/swing-sequence-7frame.png!)
  fb.drawSprite(142, HORIZON_Y - 30, HORIZON_TREE_SPRITE, HORIZON_TREE_LEGEND, 3);
  fb.drawSprite(166, HORIZON_Y - 28, HORIZON_TREE_SPRITE, HORIZON_TREE_LEGEND, 3);

  // Distant red flagstick standing on horizon (or closer on green!)
  if (state.isPuttingView) {
    // Larger putting pin on right
    fb.fillRect(142, HORIZON_Y - 34, 2, 54, 'WHITE');
    fb.fillRect(144, HORIZON_Y - 34, 14, 6, 'CAP_RED');
    fb.fillRect(144, HORIZON_Y - 28, 9, 4, 'CAP_RED');
    fb.fillRect(139, HORIZON_Y + 19, 8, 3, 'VOID');
  } else {
    // Distant horizon flagstick (just like refs/swing-sequence-7frame.png!)
    fb.fillRect(114, HORIZON_Y - 14, 2, 15, 'DARK_GREEN');
    fb.fillRect(116, HORIZON_Y - 14, 6, 4, 'CAP_RED');
    fb.fillRect(112, HORIZON_Y, 6, 2, 'DARK_GREEN');
  }

  // Lie-specific foreground texture
  if (lie === 'tee' && !state.isPuttingView) {
    // Clean darker green tee strip + two blue tee markers
    fb.fillRect(0, 344, NES_WIDTH, 16, 'DARK_GREEN');
    fb.drawSprite(24, 346, TEE_MARKER_SPRITE, TEE_MARKER_LEGEND, 1);
    fb.drawSprite(162, 346, TEE_MARKER_SPRITE, TEE_MARKER_LEGEND, 1);
  } else if (lie === 'bunker') {
    // Sunlit sand trap sweeping under the golfer's feet!
    fb.fillRect(0, 336, NES_WIDTH, 24, 'SAND');
    fb.fillRect(0, 335, NES_WIDTH, 1, 'NAVY');
    // Subtle sand stipple dots
    for (let x = 10; x < NES_WIDTH - 10; x += 18) {
      fb.setPixel(x, 342, 'SKIN');
      fb.setPixel(x + 9, 350, 'SKIN');
    }
  } else if (lie === 'rough') {
    // Chunky dark-green rough grass tufts
    for (let x = 8; x < NES_WIDTH - 8; x += 16) {
      fb.fillRect(x, 342, 2, 5, 'DARK_GREEN');
      fb.fillRect(x + 3, 344, 2, 3, 'DEEP_GREEN');
      fb.fillRect(x + 8, 350, 2, 4, 'DARK_GREEN');
    }
  }

  // Launched white golf ball soaring up and away into the blue sky (exits cleanly — never freezes!)
  if (
    state.ball.inFlight &&
    !state.isPuttingView &&
    state.skyBallProgress > 0 &&
    state.skyBallProgress < 1
  ) {
    const t = state.skyBallProgress;
    // Slight loft & lateral curve flavor so woods, wedges, draws, and fades each feel alive!
    const loftBoost = Math.max(0.85, Math.min(1.22, 0.88 + (state.club.loftDeg / 56) * 0.32));
    const curveShift = Math.max(-18, Math.min(18, state.ball.spin * 10)) * t * t;
    const sx = Math.round(100 + t * 58 + curveShift);
    const sy = Math.round(344 - (t * 148 + Math.sin(t * Math.PI) * 34) * loftBoost);
    if (sy >= SCENE_Y + 2 && sx >= 2 && sx < NES_WIDTH - 2) {
      const size = t < 0.42 ? 3 : t < 0.78 ? 2 : 1;
      if (state.lastStrikeGrade === 'perfect' && t > 0.08 && t < 0.85) {
        const tx = Math.round(100 + (t - 0.07) * 58 + curveShift * 0.85);
        const ty = Math.round(
          344 - ((t - 0.07) * 148 + Math.sin((t - 0.07) * Math.PI) * 34) * loftBoost,
        );
        if (ty >= SCENE_Y + 2) fb.setPixel(tx, ty, 'GOLD');
      }
      fb.fillRect(sx, sy, size, size, 'WHITE');
    }
  }

  // Celebratory 8-bit pixel confetti twinkling in the sunny sky when holed!
  if (state.isHoled) {
    const confettiColors: readonly ColorKey[] = ['GOLD', 'WHITE', 'CAP_RED', 'FAIRWAY'];
    for (let i = 0; i < 18; i++) {
      const cx = (14 + i * 11 + ((state.frameCount >> 2) * ((i % 3) - 1)) + NES_WIDTH) % NES_WIDTH;
      const cy = SCENE_Y + 20 + ((i * 19 + (state.frameCount >> 1)) % 76);
      fb.fillRect(cx, cy, 2, 2, confettiColors[i % confettiColors.length]);
    }
  }

  // Hero 7-Frame Chunky Pixel Golfer (scale=3 -> 54x93px, feet grounded at y=350 for clean daylight above putting flag pin!)
  const golferX = 76;
  const groundY = 350;
  drawGolfer(fb, golferX, groundY, state.golferFrame, 3, state.isPuttingView && !state.isHoled);

  // Ball sitting crisp on grass ONLY when player still needs to hit it (NEVER when holed!)
  if (!state.ball.inFlight && !state.isHoled) {
    fb.fillRect(golferX + 26, groundY - 4, 4, 4, 'WHITE');
    fb.setPixel(golferX + 26, groundY - 4, lie === 'bunker' ? 'SAND' : baseGround);
    fb.setPixel(golferX + 29, groundY - 4, lie === 'bunker' ? 'SAND' : baseGround);
  }

  if (state.isHoled) {
    // Replace meter bar with an unmistakable celebratory NEXT HOLE / SCORECARD CTA strip!
    const ctaText = state.bannerSubtext ?? 'TAP FOR NEXT HOLE';
    fb.fillRect(10, 359, NES_WIDTH - 20, 19, 'NAVY');
    fb.strokeRect(10, 359, NES_WIDTH - 20, 19, 'GOLD');
    fb.strokeRect(12, 361, NES_WIDTH - 24, 15, 'WHITE');
    drawSmallTextCentered(fb, ctaText, NES_WIDTH / 2, 365, 'GOLD', 6);
  } else {
    // Live crisp 1-line cue pill tucked neatly at top of sunny sky
    renderSceneCuePill(fb, state);
    // Crisp Hot Shots strike callout ("PERFECT IMPACT!", "FAST! HOOK", "SLOW! SLICE", "SHANK!", "NICE ON!", "LIP OUT!")
    if (state.shotCalloutText) {
      const cw = Math.min(182, state.shotCalloutText.length * 6 + 12);
      const cx = Math.floor((NES_WIDTH - cw) / 2);
      const cy = SCENE_Y + 19;
      fb.fillRect(cx, cy, cw, 11, 'NAVY');
      fb.strokeRect(cx, cy, cw, 11, state.shotCalloutColor);
      drawSmallTextCentered(fb, state.shotCalloutText, NES_WIDTH / 2, cy + 2, state.shotCalloutColor, 6);
    }
    // Hot Shots Live Lie % badge on bottom-left of golfer grass whenever in ROUGH or SAND!
    if (!state.isPuttingView && (state.ball.lie === 'rough' || state.ball.lie === 'bunker')) {
      renderLieBadge(fb, state.ball.lie, state.club);
    }
    // Crisp Hot Shots Ball Striker widget (bottom-right of grass on non-putting shots!)
    if (!state.isPuttingView) {
      renderBallStriker(fb, state.selectedSpin, state.meterPhase === 'idle' && !state.ball.inFlight);
    }
    // Wide 28-tick Hot Shots meter bar embedded cleanly along bottom grass
    renderWideMeterBar(fb, state);
  }
}

function renderLieBadge(fb: PixelBuffer, lie: string, club: ClubSpec): void {
  const pct =
    lie === 'rough'
      ? Math.round(club.roughPenalty * 100)
      : lie === 'bunker'
        ? Math.round(club.bunkerPenalty * 100)
        : 100;
  const label = lie === 'bunker' ? 'SAND' : 'ROUGH';
  const pctCol: ColorKey = pct >= 85 ? 'GOLD' : pct >= 70 ? 'WHITE' : 'CAP_RED';
  const borderCol: ColorKey = lie === 'bunker' ? 'SAND' : 'ROUGH_GREEN';

  const x = 6;
  const y = 324;
  const w = 38;
  const h = 26;
  fb.fillRect(x, y, w, h, 'NAVY');
  fb.strokeRect(x, y, w, h, borderCol);
  drawSmallTextCentered(fb, label, x + 19, y + 4, borderCol, 6);
  drawSmallTextCentered(fb, `${pct}%`, x + 19, y + 15, pctCol, 6);
}

function renderBallStriker(fb: PixelBuffer, spin: SpinType, interactive: boolean): void {
  const { x, y, w, h } = BALL_STRIKER_BOX;
  const activeBorder: ColorKey =
    spin === 'none'
      ? interactive
        ? 'SKY_BLUE'
        : 'DARK_BLUE'
      : spin === 'back'
        ? 'SKY_BLUE'
        : spin === 'top'
          ? 'GOLD'
          : 'PERFECT_PINK';

  // Compact navy card frame
  fb.fillRect(x, y, w, h, 'NAVY');
  fb.strokeRect(x, y, w, h, activeBorder);

  // Chunky 21x21 dimpled pixel golf ball centered inside upper area
  const cx = x + Math.floor(w / 2);
  const cy = y + 14;
  const r = 10;
  fb.fillCircle(cx, cy, r + 1, 'VOID');
  fb.fillCircle(cx, cy, r, 'WHITE');
  // Subtle pixel golf-ball dimples & lower-right shade
  const dimples: readonly [number, number][] = [
    [-4, -4], [0, -5], [4, -4],
    [-5, 0], [0, 0], [5, 0],
    [-4, 4], [0, 5], [4, 4],
    [2, -2], [-2, 2], [6, 3], [3, 6],
  ];
  for (const [dx, dy] of dimples) {
    fb.setPixel(cx + dx, cy + dy, 'CLUB_GRAY');
  }

  // Subtle crosshairs for tap quadrants
  fb.setPixel(cx, cy - 8, 'HUD_BLUE');
  fb.setPixel(cx, cy + 8, 'HUD_BLUE');
  fb.setPixel(cx - 8, cy, 'HUD_BLUE');
  fb.setPixel(cx + 8, cy, 'HUD_BLUE');

  // Red/gold Hot Shots impact target dot showing exact strike point on ball!
  let dx = 0;
  let dy = 0;
  if (spin === 'top') dy = -6;
  else if (spin === 'back') dy = 6;
  else if (spin === 'fade') dx = -6;
  else if (spin === 'draw') dx = 6;

  fb.fillRect(cx + dx - 2, cy + dy - 2, 5, 5, 'CAP_RED');
  fb.fillRect(cx + dx - 1, cy + dy - 1, 3, 3, 'GOLD');
  fb.setPixel(cx + dx, cy + dy, 'WHITE');

  // Crisp 4-char label tucked at bottom of widget
  const label =
    spin === 'none' ? 'SPIN' : spin === 'back' ? 'BACK' : spin === 'top' ? 'TOP' : spin === 'draw' ? 'DRAW' : 'FADE';
  const lblCol: ColorKey =
    spin === 'none' ? 'WHITE' : spin === 'back' ? 'SKY_BLUE' : spin === 'top' ? 'GOLD' : 'PERFECT_PINK';
  drawSmallTextCentered(fb, label, cx, y + h - 10, lblCol, 6);
}

function renderSceneCuePill(fb: PixelBuffer, state: RenderState): void {
  let text = state.isPuttingView ? '2-TAP PUTT: AIM TO FLAG' : 'TAP 1: START BACKSWING';
  let col: ColorKey = 'WHITE';

  if (state.bannerText && !state.ball.inFlight && state.meterPhase === 'idle') {
    text = 'TAP TO CONTINUE';
    col = 'GOLD';
  } else if (state.ball.inFlight) {
    const hitY = Math.max(
      0,
      metersToYards(distanceMeters(state.hole, state.ball.lastSafePos, state.ball)),
    );
    const remY = Math.max(1, metersToYards(distanceMeters(state.hole, state.ball, state.hole.def.cup)));
    text = `${hitY}y HIT · ${remY}y LEFT`;
    col = 'GOLD';
  } else if (state.meterPhase === 'power') {
    text = state.isPuttingView ? 'TAP 2: HIT PUTT!' : 'TAP 2: STOP BEFORE RED!';
    col = 'GOLD';
  } else if (state.meterPhase === 'accuracy') {
    text = state.overSwung ? 'OVER-SWUNG! HIT PINK!' : 'TAP 3: HIT PINK/WHITE!';
    col = state.overSwung ? 'CAP_RED' : 'PERFECT_PINK';
  }

  const w = Math.min(184, text.length * 6 + 10);
  const x = Math.floor((NES_WIDTH - w) / 2);
  const y = SCENE_Y + 4;
  fb.fillRect(x, y, w, 11, 'NAVY');
  fb.strokeRect(x, y, w, 11, state.meterPhase === 'idle' ? 'WHITE' : col);
  drawSmallTextCentered(fb, text, NES_WIDTH / 2, y + 2, col, 6);
}

function renderWideMeterBar(fb: PixelBuffer, state: RenderState): void {
  // Wide crisp 28-tick Hot Shots Golf meter bar:
  // - Ticks 0..2: RED Over-Swing danger zone (full swings only!)
  // - Tick 3: Crisp 100% power peak line
  // - Ticks 3..20: Power runway
  // - Tick 20: 1-tick PERFECT PINK core!
  // - Ticks [20-safeHalf .. 20+safeHalf]: Dynamic WHITE safe impact zone (shrinks on 1W/rough/bunker/over-swing!)
  const startX = 12;
  const barY = 363;
  const barH = 11;

  // Crisp navy frame tray
  fb.fillRect(startX - 3, barY - 3, METER_TICKS * 6 + 5, barH + 6, 'NAVY');
  fb.strokeRect(startX - 3, barY - 3, METER_TICKS * 6 + 5, barH + 6, state.overSwung ? 'CAP_RED' : 'WHITE');

  const safeMin = METER_PERFECT_TICK - state.safeHalfWidth;
  const safeMax = METER_PERFECT_TICK + state.safeHalfWidth;

  for (let i = 0; i < METER_TICKS; i++) {
    const tx = startX + i * 6;
    const isOverSwingZone = !state.isPuttingView && i <= METER_OVERSWING_MAX_TICK;
    const isPerfect = i === METER_PERFECT_TICK;
    const isSafe = !state.isPuttingView && i >= safeMin && i <= safeMax && !isPerfect;

    let col: ColorKey = isPerfect
      ? 'PERFECT_PINK'
      : isSafe
        ? 'WHITE'
        : isOverSwingZone
          ? 'CAP_RED'
          : i > METER_PERFECT_TICK
            ? 'DARK_BLUE'
            : 'HUD_BLUE';

    if (state.meterPhase !== 'idle') {
      if (state.isPuttingView) {
        const puttTick =
          state.meterPhase === 'locked' && state.lockedPowerTick !== null
            ? state.lockedPowerTick
            : state.meterTick;
        if (i <= METER_PERFECT_TICK && i >= puttTick) {
          col = isPerfect ? 'PERFECT_PINK' : 'GOLD';
        }
      } else {
        if (state.meterPhase === 'power') {
          if (i <= METER_PERFECT_TICK && i >= state.meterTick) {
            if (isOverSwingZone) col = 'CAP_RED';
            else if (isPerfect) col = 'PERFECT_PINK';
            else if (isSafe) col = 'WHITE';
            else col = 'SKY_BLUE';
          }
        } else if (state.meterPhase === 'accuracy' || state.meterPhase === 'locked') {
          if (state.lockedPowerTick !== null && i <= METER_PERFECT_TICK && i >= state.lockedPowerTick) {
            if (i === state.lockedPowerTick) {
              col = state.overSwung ? 'CAP_RED' : 'GOLD';
            } else if (!isPerfect && !isSafe) {
              col = isOverSwingZone ? 'CAP_RED' : 'SKY_BLUE';
            }
          }
          if (state.lockedAccTick !== null && i === state.lockedAccTick) {
            col =
              state.lastStrikeGrade === 'perfect'
                ? 'PERFECT_PINK'
                : state.lastStrikeGrade === 'nice'
                  ? 'GOLD'
                  : 'CAP_RED';
          }
        }
      }

      if (i === state.meterTick && state.meterPhase !== 'locked') {
        const outsideSafe = state.meterPhase === 'accuracy' && (i < safeMin || i > safeMax);
        col = outsideSafe ? 'CAP_RED' : 'GOLD';
      }
    }

    fb.fillRect(tx, barY, 5, barH, col);
  }

  // Crisp 100% power peak divider line at tick 3 (full swings)
  if (!state.isPuttingView) {
    const peakX = startX + METER_MAX_POWER_TICK * 6 - 1;
    fb.fillRect(peakX, barY - 3, 1, barH + 6, 'GOLD');
  } else {
    // Hot Shots Putting Flag Pin (🚩) directly on the putting bar at exact flat-distance power!
    // Anchor to the shot's starting lie while the putt rolls so the flag stays rock-solid mid-putt.
    const flagOrigin = state.ball.inFlight ? state.ball.lastSafePos : state.ball;
    const distM = distanceMeters(state.hole, flagOrigin, state.hole.def.cup);
    const flatPower = computeFlatPuttPower(distM, state.puttMaxMeters);
    const flagTick = Math.max(
      1,
      Math.min(METER_PERFECT_TICK - 1, Math.round(METER_PERFECT_TICK - flatPower * (METER_PERFECT_TICK - 1))),
    );
    const fx = startX + flagTick * 6 + 2;
    // Flag pole standing crisply on top of the putting bar + crimson pennant!
    fb.fillRect(fx, barY - 10, 1, 10, 'WHITE');
    fb.fillRect(fx + 1, barY - 10, 5, 3, 'CAP_RED');
    fb.fillRect(fx + 1, barY - 7, 3, 1, 'CAP_RED');
    // Subtle vertical notch inside bar so flat-power tick is unmistakable
    fb.fillRect(fx, barY, 1, barH, 'WHITE');
  }

  // Crisp sliding GOLD caret directly above the active tick during backswing & downswing!
  if (state.meterPhase === 'power' || state.meterPhase === 'accuracy') {
    const cx = startX + state.meterTick * 6 + 2;
    const isDanger =
      (state.meterPhase === 'power' && !state.isPuttingView && state.meterTick <= METER_OVERSWING_MAX_TICK) ||
      (state.meterPhase === 'accuracy' && state.meterTick > safeMax);
    const caretCol: ColorKey = isDanger ? 'CAP_RED' : 'GOLD';
    fb.fillRect(cx - 2, barY - 6, 5, 1, caretCol);
    fb.fillRect(cx - 1, barY - 5, 3, 1, caretCol);
    fb.setPixel(cx, barY - 4, caretCol);
  }
}

function renderHoledCelebration(fb: PixelBuffer, state: RenderState): void {
  // Big unmistakable 8-bit celebration card centered right over the horizon seam!
  const bw = 176;
  const bh = 54;
  const bx = Math.floor((NES_WIDTH - bw) / 2);
  const by = DIVIDER_Y - Math.floor(bh / 2);

  const diff = state.stroke - state.hole.def.par;
  const accent: ColorKey = diff <= -1 ? 'GOLD' : diff === 0 ? 'SKY_BLUE' : 'WHITE';

  fb.fillRect(bx - 2, by - 2, bw + 4, bh + 4, 'VOID');
  fb.fillRect(bx, by, bw, bh, 'NAVY');
  fb.strokeRect(bx, by, bw, bh, accent);
  fb.strokeRect(bx + 2, by + 2, bw - 4, bh - 4, 'WHITE');

  // Twinkling corner stars inside card
  const blink = (state.frameCount >> 4) & 1;
  const starCol: ColorKey = blink === 0 ? 'GOLD' : 'WHITE';
  for (const [sx, sy] of [
    [bx + 9, by + 10],
    [bx + bw - 10, by + 10],
    [bx + 9, by + bh - 11],
    [bx + bw - 10, by + bh - 11],
  ]) {
    fb.fillRect(sx - 2, sy, 5, 1, starCol);
    fb.fillRect(sx, sy - 2, 1, 5, starCol);
  }

  // Bold 7x7 headline ("BIRDIE!", "PAR!", "EAGLE!", "HOLE IN ONE!", "BOGEY")
  drawTextCentered(fb, state.bannerText ?? 'HOLED!', NES_WIDTH / 2, by + 10, accent, 8);
  fb.fillRect(bx + 20, by + 23, bw - 40, 1, 'HUD_BLUE');

  // Clear hole summary line ("OUT 2 · 3 SHOTS (-1)")
  const shotWord = state.stroke === 1 ? 'SHOT' : 'SHOTS';
  const rel = formatRelPar(diff);
  const summary = `${state.hole.def.label} · ${state.stroke} ${shotWord} (${rel})`;
  drawSmallTextCentered(fb, summary, NES_WIDTH / 2, by + 29, 'WHITE', 6);
  drawSmallTextCentered(fb, 'HOLE COMPLETE!', NES_WIDTH / 2, by + 40, 'FAIRWAY', 6);
}

function renderBanner(fb: PixelBuffer, title: string, sub: string | null): void {
  const bw = 164;
  const bh = sub ? 34 : 22;
  const bx = Math.floor((NES_WIDTH - bw) / 2);
  const by = DIVIDER_Y - Math.floor(bh / 2);
  fb.fillRect(bx, by, bw, bh, 'NAVY');
  fb.strokeRect(bx, by, bw, bh, 'SKY_BLUE');
  fb.strokeRect(bx + 2, by + 2, bw - 4, bh - 4, 'WHITE');
  drawSmallTextCentered(fb, title, NES_WIDTH / 2, by + 7, 'GOLD', 6);
  if (sub) {
    drawSmallTextCentered(fb, sub, NES_WIDTH / 2, by + 19, 'WHITE', 6);
  }
}

function renderScorecard(fb: PixelBuffer, state: RenderState): void {
  // Full 9-Hole Front Nine Scorecard (Par 36) + Personal Best!
  fb.fillRect(0, 0, NES_WIDTH, NES_HEIGHT, 'NAVY');
  fb.strokeRect(6, 6, NES_WIDTH - 12, NES_HEIGHT - 12, 'SKY_BLUE');
  fb.strokeRect(9, 9, NES_WIDTH - 18, NES_HEIGHT - 18, 'WHITE');

  drawTextCentered(fb, 'SCORECARD', 96, 18, 'GOLD', 8);
  fb.fillRect(16, 30, NES_WIDTH - 32, 2, 'SKY_BLUE');

  drawSmallText(fb, 'HOLE', 18, 36, 'SKY_BLUE', 6);
  drawSmallText(fb, 'PAR', 76, 36, 'SKY_BLUE', 6);
  drawSmallText(fb, 'SCR', 112, 36, 'SKY_BLUE', 6);
  drawSmallText(fb, '+/-', 150, 36, 'SKY_BLUE', 6);
  fb.fillRect(16, 46, NES_WIDTH - 32, 1, 'HUD_BLUE');

  let totalPar = 0;
  let totalStrokes = 0;
  const rowStep = state.holePars.length > 5 ? 16 : 26;
  for (let i = 0; i < state.holePars.length; i++) {
    const y = 52 + i * rowStep;
    const par = state.holePars[i];
    const score = state.holeScores[i] ?? par;
    totalPar += par;
    totalStrokes += score;
    const diff = score - par;
    const diffCol: ColorKey = diff < 0 ? 'GOLD' : diff === 0 ? 'WHITE' : 'CAP_RED';

    drawSmallText(fb, `OUT ${i + 1}`, 18, y, 'WHITE', 6);
    drawSmallText(fb, `${par}`, 82, y, 'WHITE', 6);
    drawSmallText(fb, `${score}`, 118, y, 'WHITE', 6);
    drawSmallText(fb, formatRelPar(diff), 150, y, diffCol, 6);
  }

  const totalLineY = 52 + state.holePars.length * rowStep + 4;
  fb.fillRect(16, totalLineY, NES_WIDTH - 32, 2, 'SKY_BLUE');
  const totalDiff = totalStrokes - totalPar;
  drawSmallText(fb, 'TOTAL', 18, totalLineY + 7, 'GOLD', 6);
  drawSmallText(fb, `${totalPar}`, 78, totalLineY + 7, 'WHITE', 6);
  drawSmallText(fb, `${totalStrokes}`, 114, totalLineY + 7, 'GOLD', 6);
  drawSmallText(fb, formatRelPar(totalDiff), 150, totalLineY + 7, totalDiff <= 0 ? 'GOLD' : 'CAP_RED', 6);

  if (state.bestScore !== null) {
    const bestDiff = state.bestScore - totalPar;
    drawSmallTextCentered(
      fb,
      `BEST ROUND: ${state.bestScore} (${formatRelPar(bestDiff)})`,
      96,
      totalLineY + 20,
      'SKY_BLUE',
      6,
    );
  }

  // Celebratory mini sunny golfer admiring his round right inside the scorecard!
  const boxY = Math.max(232, totalLineY + 32);
  const boxH = 82;
  fb.fillRect(16, boxY, NES_WIDTH - 32, boxH, 'SKY_BLUE');
  fb.fillRect(16, boxY + 46, NES_WIDTH - 32, boxH - 46, 'FAIRWAY');
  fb.drawSprite(130, boxY + 22, HORIZON_TREE_SPRITE, HORIZON_TREE_LEGEND, 2);
  fb.drawSprite(150, boxY + 24, HORIZON_TREE_SPRITE, HORIZON_TREE_LEGEND, 2);
  drawGolfer(fb, 76, boxY + boxH - 6, 6, 2, false);
  fb.strokeRect(16, boxY, NES_WIDTH - 32, boxH, 'SKY_BLUE');

  const rating =
    totalDiff <= -3
      ? 'TOUR CHAMPION!'
      : totalDiff <= 0
        ? 'GREAT ROUND!'
        : totalDiff <= 5
          ? 'NICE TRY!'
          : 'KEEP PRACTICING!';
  drawSmallTextCentered(fb, rating, 96, boxY + boxH + 10, 'GOLD', 6);
  drawSmallTextCentered(fb, 'TAP SCREEN TO REPLAY', 96, boxY + boxH + 24, 'WHITE', 6);
}

function renderContactSheet(fb: PixelBuffer): void {
  // Full 7-Frame Contact Sheet (192x384) comparing directly against refs/swing-sequence-7frame.png!
  fb.fillRect(0, 0, NES_WIDTH, NES_HEIGHT, 'NAVY');
  drawSmallTextCentered(fb, '7-FRAME SWING SHEET 192X384', 96, 5, 'GOLD', 6);
  fb.fillRect(4, 15, NES_WIDTH - 8, 1, 'SKY_BLUE');

  // Row 1: Frames 0..3 (4 cells x 44px wide)
  // Row 2: Frames 4..6 + Horizon Tree (4 cells x 44px wide)
  const cellW = 44;
  const cellH = 74;
  for (let i = 0; i < 7; i++) {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const bx = 5 + col * 46;
    const by = 20 + row * 88;
    fb.fillRect(bx, by, cellW, 38, 'SKY_BLUE');
    fb.fillRect(bx, by + 38, cellW, cellH - 38, 'FAIRWAY');
    fb.strokeRect(bx, by, cellW, cellH, 'WHITE');
    drawGolfer(fb, bx + 20, by + cellH - 4, i as SwingFrame, 2, false);
    if (i === 0 || i === 4) {
      fb.fillRect(bx + 36, by + cellH - 7, 3, 3, 'WHITE');
    }
    drawSmallTextCentered(fb, `${i}:${SWING_FRAME_NAMES[i]}`, bx + 22, by + cellH + 3, 'WHITE', 6);
  }

  // 8th slot: Horizon Tree & Cloud preview
  const tx = 5 + 3 * 46;
  const ty = 20 + 88;
  fb.fillRect(tx, ty, cellW, 38, 'SKY_BLUE');
  fb.fillRect(tx, ty + 38, cellW, cellH - 38, 'FAIRWAY');
  fb.drawSprite(tx + 6, ty + 8, CLOUD_SPRITE, CLOUD_LEGEND, 1);
  fb.drawSprite(tx + 12, ty + 18, HORIZON_TREE_SPRITE, HORIZON_TREE_LEGEND, 2);
  fb.strokeRect(tx, ty, cellW, cellH, 'WHITE');
  drawSmallTextCentered(fb, 'TREE', tx + 22, ty + cellH + 3, 'GOLD', 6);

  // Palette swatches (y=204..262)
  fb.fillRect(4, 200, NES_WIDTH - 8, 1, 'SKY_BLUE');
  drawSmallText(fb, 'LOCKED PALETTE (17)', 8, 206, 'SKY_BLUE', 6);
  const keys: ColorKey[] = [
    'VOID', 'NAVY', 'WHITE', 'SKY_BLUE', 'WATER', 'HUD_BLUE', 'DARK_BLUE', 'PANTS_BLUE',
    'FAIRWAY', 'DARK_GREEN', 'DEEP_GREEN', 'SAND', 'SKIN', 'CAP_RED', 'CLUB_GRAY', 'TREE_TRUNK', 'GOLD',
  ];
  keys.forEach((k, idx) => {
    const col = idx % 9;
    const row = Math.floor(idx / 9);
    const sx = 8 + col * 20;
    const sy = 218 + row * 18;
    fb.fillRect(sx, sy, 16, 14, k);
    fb.strokeRect(sx, sy, 16, 14, 'WHITE');
  });

  // Compact 5x7 font audit (y=264..372)
  fb.fillRect(4, 260, NES_WIDTH - 8, 1, 'SKY_BLUE');
  drawSmallText(fb, '5X7 PIXEL FONT', 8, 266, 'SKY_BLUE', 6);
  ALL_FONT_SAMPLE_ROWS.forEach((row, idx) => {
    drawSmallText(fb, row, 10, 282 + idx * 16, 'WHITE', 6);
  });
}

function renderDebugRegions(fb: PixelBuffer): void {
  fb.strokeRect(0, 0, NES_WIDTH, HUD_H, 'CAP_RED'); // HUD
  fb.strokeRect(0, MAP_OFFSET_Y, MAP_W, MAP_H, 'GOLD'); // Top 50% Hole
  fb.strokeRect(0, SCENE_Y, NES_WIDTH, NES_HEIGHT - SCENE_Y, 'CAP_RED'); // Bottom 50% Golfer Scene
}
