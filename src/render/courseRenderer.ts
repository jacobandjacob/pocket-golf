import { ClubSpec } from '../data/clubs';
import {
  distanceMeters,
  MAP_H,
  MAP_OFFSET_X,
  MAP_OFFSET_Y,
  MAP_W,
  RasterizedHole,
} from '../data/holes';
import { BallState } from '../sim/physics';
import { ALL_FONT_SAMPLE_ROWS, drawText, drawTextCentered } from './font8x8';
import {
  drawGolfer,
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
  ball: BallState;
  club: ClubSpec;
  aimDeg: number;
  stroke: number;
  totalScore: number;
  totalParSoFar: number;
  holeScores: readonly (number | null)[];
  holePars: readonly number[];
  meterPhase: MeterPhase;
  /** 0..25 tick index where 17-18 is the white sweet spot, 0 is 100% power, 25 is max late slice */
  meterTick: number;
  lockedPowerTick: number | null;
  lockedAccTick: number | null;
  golferFrame: SwingFrame;
  isPuttingView: boolean;
  bannerText: string | null;
  bannerSubtext: string | null;
  debugRegions: boolean;
  frameCount: number;
}

export const METER_TICKS = 26;
export const METER_SWEET_LEFT = 17;
export const METER_SWEET_RIGHT = 18;

function windArrowGlyph(wx: number, wy: number, minThreshold = 0.3): string {
  const speed = Math.hypot(wx, wy);
  if (speed < minThreshold) return '·';
  const ang = (Math.atan2(wy, wx) * 180) / Math.PI; // 0 = east, -90 = north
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

  // Standard 1984 NES Golf split-screen matching refs/nes-golf-anchor.png!
  renderHud(fb, state);
  renderSwingViewport(fb, state);
  renderMeterBar(fb, state);
  renderClubLabel(fb, state);

  if (state.isPuttingView) {
    renderPuttingGreenZoom(fb, state);
  } else {
    renderOverheadMap(fb, state);
  }

  if (state.bannerText) {
    renderBanner(fb, state.bannerText, state.bannerSubtext);
  }

  if (state.debugRegions) {
    renderDebugRegions(fb);
  }
}

function renderHud(fb: PixelBuffer, state: RenderState): void {
  // Blue side brackets: x=6..116, y=9..89 (matches anchor)
  // Left bracket
  fb.fillRect(6, 11, 3, 76, 'HUD_BLUE');
  fb.fillRect(8, 9, 3, 3, 'HUD_BLUE');
  fb.fillRect(8, 86, 3, 3, 'HUD_BLUE');
  // Right bracket
  fb.fillRect(114, 11, 3, 76, 'HUD_BLUE');
  fb.fillRect(112, 9, 3, 3, 'HUD_BLUE');
  fb.fillRect(112, 86, 3, 3, 'HUD_BLUE');

  // Horizontal blue dividers inside HUD
  fb.fillRect(11, 45, 101, 2, 'HUD_BLUE');
  fb.fillRect(11, 61, 101, 2, 'HUD_BLUE');

  // Top info block
  drawText(fb, 'STROKE PLAY', 18, 9, 'WHITE', 8);
  drawText(fb, state.hole.def.label, 12, 18, 'WHITE', 8);

  const remMeters = Math.max(
    1,
    Math.round(distanceMeters(state.hole, state.ball, state.hole.def.cup)),
  );
  const displayMeters =
    state.stroke === 0 && !state.ball.inFlight ? state.hole.def.distanceMeters : remMeters;
  drawText(fb, `${displayMeters}m`, 12, 27, 'WHITE', 8);
  drawText(fb, `PAR ${state.hole.def.par}`, 12, 36, 'WHITE', 8);

  // Compact wind indicator tucked cleanly in right half of top HUD
  const windSpd = Math.round(Math.hypot(state.hole.def.wind.x, state.hole.def.wind.y));
  const wArrow = windArrowGlyph(state.hole.def.wind.x, state.hole.def.wind.y);
  drawText(fb, `W${windSpd}m${wArrow}`, 72, 36, 'SKY_BLUE', 8);

  // Middle labels
  drawText(fb, 'SHOT', 12, 50, 'WHITE', 8);
  drawText(fb, 'SCORE', 66, 50, 'WHITE', 8);

  // Bottom live counters: "1 · <shot>  ±0  <total>" (spacious match to anchor!)
  const relPar = state.totalScore - state.totalParSoFar;
  drawText(fb, `1 · ${state.stroke}`, 12, 69, 'WHITE', 7);
  drawText(fb, formatRelPar(relPar), 56, 69, 'WHITE', 8);
  drawText(fb, `${state.totalScore}`, 92, 69, 'WHITE', 8);
}

function renderSwingViewport(fb: PixelBuffer, state: RenderState): void {
  // Exact anchor bbox: x=11..103 (w=93), y=92..190 (h=99)
  const vx = 11;
  const vy = 92;
  const vw = 93;

  // Sky (y=92..157)
  fb.fillRect(vx, vy, vw, 66, 'SKY_BLUE');

  // Midground horizon band (y=158..182)
  const horizonCol: ColorKey = state.isPuttingView ? 'DARK_GREEN' : 'FAIRWAY';
  fb.fillRect(vx, 158, vw, 25, horizonCol);

  // Foreground lie strip (y=183..190)
  const lie = state.ball.lie;
  if (lie === 'bunker') {
    fb.fillRect(vx, 183, vw, 8, 'SAND');
    // Subtle dark bunker lip line
    fb.fillRect(vx, 182, vw, 1, 'VOID');
  } else if (lie === 'rough') {
    fb.fillRect(vx, 183, vw, 8, 'DARK_GREEN');
    for (let x = vx + 1; x < vx + vw - 1; x += 4) {
      fb.setPixel(x, 184, 'DEEP_GREEN');
      fb.setPixel(x + 2, 187, 'DEEP_GREEN');
    }
  } else {
    fb.fillRect(vx, 183, vw, 8, 'DARK_GREEN');
  }

  // Two classic blue tee markers when hitting from the tee box
  if (lie === 'tee' && !state.isPuttingView) {
    fb.drawSprite(20, 179, TEE_MARKER_SPRITE, TEE_MARKER_LEGEND);
    fb.drawSprite(90, 179, TEE_MARKER_SPRITE, TEE_MARKER_LEGEND);
  }

  // Putting green flag silhouette in background when putting
  if (state.isPuttingView) {
    fb.fillRect(88, 134, 1, 28, 'WHITE');
    fb.fillRect(89, 134, 7, 4, 'FLAG_RED');
    fb.fillRect(89, 138, 4, 2, 'FLAG_RED');
  }

  // Draw chunky 8-bit golfer anchored on ground y=189
  const golferBaseX = 48;
  drawGolfer(fb, golferBaseX, 189, state.golferFrame, state.isPuttingView);

  // Ball on ground (if not already flying away)
  if (!state.ball.inFlight) {
    const bx = golferBaseX + 21;
    const by = 186;
    fb.fillRect(bx, by, 3, 2, 'WHITE');
    fb.setPixel(bx + 1, by + 2, 'VOID');
  }
}

function renderMeterBar(fb: PixelBuffer, state: RenderState): void {
  // Exact anchor bbox: x=26..103 (w=78), y=192..198 (h=7)
  // 26 ticks, each 2px wide + 1px black gap
  const startX = 26;
  const barY = 192;
  const barH = 7;

  for (let i = 0; i < METER_TICKS; i++) {
    const tx = startX + i * 3;
    const isSweet = i === METER_SWEET_LEFT || i === METER_SWEET_RIGHT;
    let col: ColorKey = isSweet ? 'WHITE' : 'HUD_BLUE';

    if (state.meterPhase !== 'idle') {
      if (state.isPuttingView) {
        // Putting: bar fills leftward from sweet spot (17 -> 0)
        if (i <= METER_SWEET_LEFT && i >= state.meterTick) {
          col = isSweet ? 'WHITE' : 'GOLD';
        }
      } else {
        // 3-click full swing
        if (state.meterPhase === 'power') {
          if (i <= METER_SWEET_LEFT && i >= state.meterTick) {
            col = isSweet ? 'WHITE' : 'SKY_BLUE';
          }
        } else if (state.meterPhase === 'accuracy' || state.meterPhase === 'locked') {
          // Show locked power span
          if (state.lockedPowerTick !== null && i <= METER_SWEET_LEFT && i >= state.lockedPowerTick) {
            col = 'SKY_BLUE';
          }
          // Show active return cursor
          if (i === state.meterTick) {
            col = i > METER_SWEET_RIGHT + 1 ? 'FLAG_RED' : 'GOLD';
          }
          if (state.lockedAccTick !== null && i === state.lockedAccTick) {
            col = Math.abs(i - METER_SWEET_LEFT) <= 1 ? 'WHITE' : 'FLAG_RED';
          }
        }
      }
      // Always keep current moving cursor unmistakable
      if (i === state.meterTick && state.meterPhase !== 'locked') {
        col = 'GOLD';
      }
    }

    fb.fillRect(tx, barY, 2, barH, col);
  }
}

function renderClubLabel(fb: PixelBuffer, state: RenderState): void {
  drawTextCentered(fb, `CLUB ${state.club.id}`, 62, 207, 'WHITE', 8);
  // Subtle lie / distance tag below club when not on tee
  if (state.ball.lie === 'bunker') {
    drawTextCentered(fb, 'SAND', 62, 219, 'SAND', 8);
  } else if (state.ball.lie === 'rough') {
    drawTextCentered(fb, 'ROUGH', 62, 219, 'FAIRWAY', 8);
  } else if (state.isPuttingView) {
    drawTextCentered(fb, 'GREEN', 62, 219, 'FAIRWAY', 8);
  }
}

function renderOverheadMap(fb: PixelBuffer, state: RenderState): void {
  const { hole } = state;
  const grid = hole.grid;

  // 1. Render base terrain pixels + crisp 1px black outlines on water & bunkers (exact anchor style!)
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const code = grid[y * MAP_W + x];
      if (code === 0) continue; // VOID

      const sx = MAP_OFFSET_X + x;
      const sy = MAP_OFFSET_Y + y;

      if (code === 1) {
        // Rough — lime-olive base with subtle dark stipple near trees
        fb.setPixel(sx, sy, 'FAIRWAY');
      } else if (code === 2) {
        // Fairway
        fb.setPixel(sx, sy, 'FAIRWAY');
      } else if (code === 3) {
        // Tee box — dark green with classic checkered rough fringe on top/bottom/sides
        const { teeBox } = hole.def;
        const onFringe =
          x === teeBox.x ||
          x === teeBox.x + 1 ||
          x === teeBox.x + teeBox.w - 1 ||
          x === teeBox.x + teeBox.w - 2 ||
          y === teeBox.y ||
          y === teeBox.y + 1;
        if (onFringe && ((x + y) & 1) === 0) {
          fb.setPixel(sx, sy, 'FAIRWAY');
        } else {
          fb.setPixel(sx, sy, 'DARK_GREEN');
        }
      } else if (code === 4) {
        // Putting green
        fb.setPixel(sx, sy, 'DARK_GREEN');
      } else if (code === 5 || code === 6) {
        // Bunker (5) or Water (6): 1px crisp VOID border where adjacent to a different terrain
        const isBorder =
          (x > 0 && grid[y * MAP_W + (x - 1)] !== code) ||
          (x < MAP_W - 1 && grid[y * MAP_W + (x + 1)] !== code) ||
          (y > 0 && grid[(y - 1) * MAP_W + x] !== code) ||
          (y < MAP_H - 1 && grid[(y + 1) * MAP_W + x] !== code);
        if (isBorder) {
          fb.setPixel(sx, sy, 'VOID');
        } else {
          fb.setPixel(sx, sy, code === 5 ? 'SAND' : 'SKY_BLUE');
        }
      }
    }
  }

  // 2. Authentic NES clustered white shoreline sparkles (strictly hugging eastern/lower water shore, zero grid dots!)
  const shimmerPhase = (state.frameCount >> 5) & 1;
  for (let y = 4; y < MAP_H - 4; y++) {
    for (let x = 4; x < MAP_W - 4; x++) {
      if (grid[y * MAP_W + x] !== 6) continue;
      // Right-hand shore ripple cluster (2px inside eastern shoreline, matching anchor!)
      const nearEastShore = grid[y * MAP_W + (x + 2)] !== 6 && grid[y * MAP_W + (x + 1)] === 6;
      if (nearEastShore && (y % 17 === 0 || y % 17 === 3)) {
        fb.setPixel(MAP_OFFSET_X + x - shimmerPhase, MAP_OFFSET_Y + y, 'WHITE');
      }
    }
  }

  // 3. Two blue tee markers on tee box
  const { teeBox } = hole.def;
  fb.drawSprite(
    MAP_OFFSET_X + teeBox.x + 7,
    MAP_OFFSET_Y + teeBox.y + 4,
    TEE_MARKER_SPRITE,
    TEE_MARKER_LEGEND,
  );
  fb.drawSprite(
    MAP_OFFSET_X + teeBox.x + teeBox.w - 12,
    MAP_OFFSET_Y + teeBox.y + 4,
    TEE_MARKER_SPRITE,
    TEE_MARKER_LEGEND,
  );

  // 4. Scalloped pine trees around perimeter rough
  for (const t of hole.trees) {
    fb.drawSprite(
      MAP_OFFSET_X + t.x - 3,
      MAP_OFFSET_Y + t.y - 6,
      PINE_TREE_SPRITE,
      PINE_TREE_LEGEND,
    );
  }

  // 5. Flag & cup on the putting green
  const cupX = MAP_OFFSET_X + Math.round(hole.def.cup.x);
  const cupY = MAP_OFFSET_Y + Math.round(hole.def.cup.y);
  fb.fillRect(cupX - 1, cupY, 3, 2, 'VOID');
  fb.fillRect(cupX, cupY - 10, 1, 11, 'WHITE');
  const flagDir = hole.def.wind.x < 0 ? -1 : 1;
  fb.fillRect(flagDir > 0 ? cupX + 1 : cupX - 4, cupY - 10, 4, 2, 'FLAG_RED');
  fb.fillRect(flagDir > 0 ? cupX + 1 : cupX - 3, cupY - 8, 3, 2, 'FLAG_RED');

  // 6. Aim line & target reticle when ready to hit
  const bx = MAP_OFFSET_X + Math.round(state.ball.x);
  const by = MAP_OFFSET_Y + Math.round(state.ball.y);

  if (!state.ball.inFlight) {
    const rad = (state.aimDeg * Math.PI) / 180;
    const lenPx = Math.min(148, Math.max(18, Math.round(state.club.carryMeters / hole.def.metersPerPx)));
    const tx = Math.max(
      MAP_OFFSET_X + 2,
      Math.min(NES_WIDTH - 3, Math.round(bx + Math.sin(rad) * lenPx)),
    );
    const ty = Math.max(
      MAP_OFFSET_Y + 2,
      Math.min(NES_HEIGHT - 3, Math.round(by - Math.cos(rad) * lenPx)),
    );
    fb.drawLine(bx, by, tx, ty, 'WHITE', true);
    // Crisp 5x5 reticle cross at expected carry
    fb.fillRect(tx - 2, ty, 5, 1, 'WHITE');
    fb.fillRect(tx, ty - 2, 1, 5, 'WHITE');
    fb.setPixel(tx, ty, 'FLAG_RED');
  } else {
    // Subtle dotted flight trail
    for (let i = 0; i < state.ball.trail.length; i += 2) {
      const pt = state.ball.trail[i];
      fb.setPixel(MAP_OFFSET_X + Math.round(pt.x), MAP_OFFSET_Y + Math.round(pt.y), 'WHITE');
    }
  }

  // 7. Ball & altitude shadow (ground shadow stays at (bx, by), ball rises upward proportional to z!)
  const altPx = Math.min(18, Math.round(state.ball.z * 0.45));
  if (altPx > 0) {
    fb.fillRect(bx - 1, by, 3, 2, 'VOID');
  }
  const ballDrawY = Math.max(MAP_OFFSET_Y, by - altPx);
  fb.fillRect(bx - 1, ballDrawY - 1, 3, 3, 'WHITE');
  fb.setPixel(bx - 1, ballDrawY - 1, 'VOID');
  fb.setPixel(bx + 1, ballDrawY + 1, 'VOID');
}

function renderPuttingGreenZoom(fb: PixelBuffer, state: RenderState): void {
  const vx = MAP_OFFSET_X + 4;
  const vy = MAP_OFFSET_Y + 6;
  const vw = MAP_W - 8;
  const vh = MAP_H - 14;

  // Frame putting green zoom box in HUD_BLUE
  fb.fillRect(vx, vy, vw, vh, 'FAIRWAY');
  fb.strokeRect(vx, vy, vw, vh, 'HUD_BLUE');

  // Large crisp oval putting green centered in the zoom box
  const gcx = vx + Math.floor(vw / 2);
  const gcy = vy + Math.floor(vh / 2);
  const rx = 50;
  const ry = 82;
  for (let y = vy + 2; y < vy + vh - 2; y++) {
    for (let x = vx + 2; x < vx + vw - 2; x++) {
      const dx = (x - gcx) / rx;
      const dy = (y - gcy) / ry;
      if (dx * dx + dy * dy <= 1.0) {
        fb.setPixel(x, y, 'DARK_GREEN');
      }
    }
  }

  // Title tag at top of putting panel
  fb.fillRect(vx + 16, vy + 4, vw - 32, 11, 'VOID');
  drawTextCentered(fb, 'PUTTING', gcx, vy + 6, 'WHITE', 8);

  // Readable NES green-slope arrows grid inside the green!
  const { greenSlope } = state.hole.def;
  const slopeGlyph = windArrowGlyph(greenSlope.x, greenSlope.y, 0.04);
  for (let gy = gcy - 54; gy <= gcy + 54; gy += 27) {
    for (let gx = gcx - 28; gx <= gcx + 28; gx += 28) {
      const dx = (gx - gcx) / (rx - 8);
      const dy = (gy - gcy) / (ry - 14);
      if (dx * dx + dy * dy <= 0.85) {
        drawText(fb, slopeGlyph, gx - 3, gy - 3, 'FAIRWAY', 8);
      }
    }
  }

  // Map ball & cup positions into zoomed green coords (scale 3.4x around green center)
  const scale = 3.4;
  const gDef = state.hole.def.greenShape;
  const toZoomX = (mx: number) => Math.round(gcx + (mx - gDef.cx) * scale);
  const toZoomY = (my: number) => Math.round(gcy + (my - gDef.cy) * scale);

  const cupX = Math.max(vx + 10, Math.min(vx + vw - 10, toZoomX(state.hole.def.cup.x)));
  const cupY = Math.max(vy + 22, Math.min(vy + vh - 12, toZoomY(state.hole.def.cup.y)));
  const ballX = Math.max(vx + 6, Math.min(vx + vw - 6, toZoomX(state.ball.x)));
  const ballY = Math.max(vy + 20, Math.min(vy + vh - 8, toZoomY(state.ball.y)));

  // Cup hole (crisp black circle with white rim pixel)
  fb.fillCircle(cupX, cupY, 3, 'VOID');
  fb.setPixel(cupX - 1, cupY - 1, 'DEEP_GREEN');

  // Aim line when idle
  if (!state.ball.inFlight) {
    const rad = (state.aimDeg * Math.PI) / 180;
    const len = 34;
    const tx = Math.max(vx + 4, Math.min(vx + vw - 4, Math.round(ballX + Math.sin(rad) * len)));
    const ty = Math.max(vy + 18, Math.min(vy + vh - 4, Math.round(ballY - Math.cos(rad) * len)));
    fb.drawLine(ballX, ballY, tx, ty, 'WHITE', true);
    fb.fillRect(tx - 1, ty - 1, 3, 3, 'GOLD');
  }

  // Ball
  fb.fillRect(ballX - 2, ballY - 2, 4, 4, 'WHITE');
  fb.setPixel(ballX - 2, ballY - 2, 'DARK_GREEN');
  fb.setPixel(ballX + 1, ballY + 1, 'VOID');

  // Slope legend footer
  const slopeStrength = Math.round(Math.hypot(greenSlope.x, greenSlope.y) * 10);
  fb.fillRect(vx + 10, vy + vh - 14, vw - 20, 11, 'VOID');
  drawTextCentered(fb, `SLOPE ${slopeGlyph}${slopeStrength}`, gcx, vy + vh - 12, 'GOLD', 8);
}

function renderBanner(fb: PixelBuffer, title: string, sub: string | null): void {
  const bw = 188;
  const bh = sub ? 36 : 24;
  const bx = Math.floor((NES_WIDTH - bw) / 2);
  const by = Math.floor((NES_HEIGHT - bh) / 2) - 8;
  fb.fillRect(bx, by, bw, bh, 'VOID');
  fb.strokeRect(bx, by, bw, bh, 'HUD_BLUE');
  fb.strokeRect(bx + 2, by + 2, bw - 4, bh - 4, 'WHITE');
  drawTextCentered(fb, title, NES_WIDTH / 2, by + 8, 'GOLD', 8);
  if (sub) {
    drawTextCentered(fb, sub, NES_WIDTH / 2, by + 20, 'WHITE', 8);
  }
}

function renderScorecard(fb: PixelBuffer, state: RenderState): void {
  // Classic 8-bit NES Scorecard screen
  fb.strokeRect(10, 10, 236, 220, 'HUD_BLUE');
  fb.strokeRect(13, 13, 230, 214, 'HUD_BLUE');

  drawTextCentered(fb, 'NES GOLF SCORECARD', 128, 24, 'WHITE', 8);
  fb.fillRect(24, 38, 208, 2, 'HUD_BLUE');

  drawText(fb, 'HOLE', 28, 48, 'SKY_BLUE', 8);
  drawText(fb, 'PAR', 96, 48, 'SKY_BLUE', 8);
  drawText(fb, 'SCORE', 148, 48, 'SKY_BLUE', 8);
  drawText(fb, '+/-', 204, 48, 'SKY_BLUE', 8);
  fb.fillRect(24, 60, 208, 1, 'HUD_BLUE');

  let totalPar = 0;
  let totalStrokes = 0;
  for (let i = 0; i < state.holePars.length; i++) {
    const y = 72 + i * 24;
    const par = state.holePars[i];
    const score = state.holeScores[i] ?? par;
    totalPar += par;
    totalStrokes += score;
    const diff = score - par;
    const diffCol: ColorKey = diff < 0 ? 'GOLD' : diff === 0 ? 'WHITE' : 'FLAG_RED';

    drawText(fb, `OUT ${i + 1}`, 28, y, 'WHITE', 8);
    drawText(fb, `${par}`, 104, y, 'WHITE', 8);
    drawText(fb, `${score}`, 164, y, 'WHITE', 8);
    drawText(fb, formatRelPar(diff), 204, y, diffCol, 8);
  }

  fb.fillRect(24, 148, 208, 2, 'HUD_BLUE');
  const totalDiff = totalStrokes - totalPar;
  drawText(fb, 'TOTAL', 28, 160, 'GOLD', 8);
  drawText(fb, `${totalPar}`, 100, 160, 'WHITE', 8);
  drawText(fb, `${totalStrokes}`, 160, 160, 'GOLD', 8);
  drawText(fb, formatRelPar(totalDiff), 200, 160, totalDiff <= 0 ? 'GOLD' : 'FLAG_RED', 8);

  const rating =
    totalDiff <= -2
      ? 'PRO CHAMPION!'
      : totalDiff <= 0
        ? 'GREAT ROUND!'
        : totalDiff <= 3
          ? 'NICE TRY!'
          : 'KEEP PRACTICING!';
  drawTextCentered(fb, rating, 128, 186, 'SKY_BLUE', 8);
  drawTextCentered(fb, 'TAP SWING TO REPLAY', 128, 206, 'WHITE', 8);
}

function renderContactSheet(fb: PixelBuffer): void {
  // Visual inspection sheet: all 5 golfer frames + tiles + palette swatches + bitmap font
  drawTextCentered(fb, 'CONTACT SHEET 256X240', 128, 4, 'GOLD', 8);
  fb.fillRect(4, 14, 248, 1, 'HUD_BLUE');

  // Row 1: 5 Golfer Swing Frames side by side (y=18..94) — strictly inside 46x62 cells!
  for (let i = 0; i < 5; i++) {
    const bx = 5 + i * 50;
    const by = 18;
    const bw = 46;
    const bh = 62;
    fb.fillRect(bx, by, bw, 36, 'SKY_BLUE');
    fb.fillRect(bx, by + 36, bw, 16, 'FAIRWAY');
    fb.fillRect(bx, by + 52, bw, 10, 'DARK_GREEN');
    fb.strokeRect(bx, by, bw, bh, 'HUD_BLUE');
    drawGolfer(fb, bx + 19, by + 59, i as SwingFrame, false);
    // Ball for context (strictly inside right margin!)
    if (i <= 3) {
      fb.fillRect(bx + 40, by + 56, 3, 2, 'WHITE');
    }
    drawText(fb, `${i}:${SWING_FRAME_NAMES[i].slice(0, 4)}`, bx + 1, by + 65, 'WHITE', 7);
  }

  // Row 2: Tiles, Sprites & Swatches (y=96..158)
  fb.fillRect(4, 96, 248, 1, 'HUD_BLUE');
  drawText(fb, 'TILES', 8, 100, 'SKY_BLUE', 8);
  drawText(fb, 'PALETTE', 170, 100, 'SKY_BLUE', 8);

  // Tile previews
  // Fairway + Trees
  fb.fillRect(8, 112, 34, 34, 'FAIRWAY');
  fb.drawSprite(12, 118, PINE_TREE_SPRITE, PINE_TREE_LEGEND);
  fb.drawSprite(24, 124, PINE_TREE_SPRITE, PINE_TREE_LEGEND);
  fb.drawSprite(16, 132, PINE_TREE_SPRITE, PINE_TREE_LEGEND);
  fb.strokeRect(8, 112, 34, 34, 'HUD_BLUE');

  // Water w/ 1px black outline
  fb.fillRect(48, 112, 34, 34, 'FAIRWAY');
  fb.fillRect(54, 118, 22, 22, 'VOID');
  fb.fillRect(55, 119, 20, 20, 'SKY_BLUE');
  fb.setPixel(60, 124, 'WHITE');
  fb.setPixel(67, 130, 'WHITE');
  fb.strokeRect(48, 112, 34, 34, 'HUD_BLUE');

  // Sand bunker w/ 1px black outline
  fb.fillRect(88, 112, 34, 34, 'FAIRWAY');
  fb.fillRect(94, 120, 22, 16, 'VOID');
  fb.fillRect(95, 121, 20, 14, 'SAND');
  fb.strokeRect(88, 112, 34, 34, 'HUD_BLUE');

  // Putting green + flag
  fb.fillRect(128, 112, 34, 34, 'FAIRWAY');
  fb.fillCircle(145, 129, 12, 'DARK_GREEN');
  fb.fillRect(145, 118, 1, 12, 'WHITE');
  fb.fillRect(146, 118, 5, 3, 'FLAG_RED');
  fb.strokeRect(128, 112, 34, 34, 'HUD_BLUE');

  // Palette swatches (14 locked colors)
  const keys: ColorKey[] = [
    'VOID', 'WHITE', 'SKY_BLUE', 'HUD_BLUE', 'DARK_BLUE', 'PANTS_BLUE', 'FAIRWAY',
    'DARK_GREEN', 'DEEP_GREEN', 'SAND', 'SKIN', 'CLUB_BROWN', 'FLAG_RED', 'GOLD',
  ];
  keys.forEach((k, idx) => {
    const col = idx % 7;
    const row = Math.floor(idx / 7);
    const sx = 170 + col * 11;
    const sy = 114 + row * 14;
    fb.fillRect(sx, sy, 9, 11, k);
    fb.strokeRect(sx, sy, 9, 11, 'WHITE');
  });

  // Row 3: Custom 8x8 Bitmap Font Audit (y=158..234)
  fb.fillRect(4, 158, 248, 1, 'HUD_BLUE');
  drawText(fb, '8X8 BITMAP FONT', 8, 162, 'SKY_BLUE', 8);
  ALL_FONT_SAMPLE_ROWS.forEach((row, idx) => {
    drawText(fb, row, 10, 176 + idx * 14, 'WHITE', 8);
  });
}

function renderDebugRegions(fb: PixelBuffer): void {
  // Overlay art-bible pixel region boxes in FLAG_RED / GOLD
  fb.strokeRect(6, 9, 111, 81, 'FLAG_RED'); // HUD
  fb.strokeRect(11, 92, 93, 99, 'GOLD'); // Swing viewport
  fb.strokeRect(26, 192, 78, 7, 'FLAG_RED'); // Meter bar
  fb.strokeRect(MAP_OFFSET_X, MAP_OFFSET_Y, MAP_W, MAP_H, 'GOLD'); // Overhead map
}
