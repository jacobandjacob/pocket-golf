import { PixelBuffer } from './pixelBuffer';
import { ColorKey } from './palette';

export type SwingFrame = 0 | 1 | 2 | 3 | 4;
// 0: Address, 1: Takeaway, 2: Top of Backswing, 3: Impact, 4: Follow-Through

export const SWING_FRAME_NAMES: readonly string[] = [
  'ADDRESS',
  'TAKEAWAY',
  'BACKSWING',
  'IMPACT',
  'FOLLOW',
];

// Pixel-art head + cap (18x14) matching the chunky 1984 NES golfer profile
const HEAD_SPRITE: readonly string[] = [
  '....WWWWWW........',
  '...WWWWWWWW.......',
  '..WWWWWWWWWWW.....',
  '..BBBBWWBBBBWW....',
  '..BBSSSSSSS.......',
  '..BSSSSVVSS.......',
  '..BSSSSSSSSS......',
  '...SSSSSSVV.......',
  '...SSSSSSS........',
  '....SSSSS.........',
];

const HEAD_FOLLOW_SPRITE: readonly string[] = [
  '.....WWWWWW.......',
  '....WWWWWWWW......',
  '...WWWWWWWWWWW....',
  '...BBBBWWBBBBWW...',
  '...BBSSSSSSS......',
  '...BSSSSSVVS......',
  '...BSSSSSSSSS.....',
  '....SSSSSSVV......',
  '....SSSSSSS.......',
  '.....SSSSS........',
];

const LEGEND: Record<string, ColorKey> = {
  W: 'WHITE',
  B: 'PANTS_BLUE',
  S: 'SKIN',
  V: 'VOID',
  C: 'CLUB_BROWN',
  G: 'GOLD',
};

function drawThickLine(
  fb: PixelBuffer,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: ColorKey,
  thickness = 2,
): void {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = Math.round(x0 + (x1 - x0) * t);
    const py = Math.round(y0 + (y1 - y0) * t);
    fb.fillRect(px, py, thickness, thickness, color);
  }
}

/**
 * Draws the 1984 NES Golf chunky side-view golfer anchored so:
 * - feet rest on `groundY` (typically y=189 in swing box)
 * - golfer body is centered around `baseX` (typically x=45 in swing box)
 * - ball rests at `(baseX + 26, groundY - 3)`
 */
export function drawGolfer(
  fb: PixelBuffer,
  baseX: number,
  groundY: number,
  frame: SwingFrame,
  isPutting = false,
): void {
  const x = Math.round(baseX);
  const y = Math.round(groundY);

  // Subtle torso lean & coil per frame
  const leanX = frame === 1 ? -1 : frame === 2 ? -2 : frame === 3 ? 1 : frame === 4 ? 2 : 0;
  const headY = y - 47 + (frame === 2 ? 1 : frame === 4 ? -1 : 0);

  // --- LEGS & SHOES (athletic bent-knee cobalt blue pants + chunky white shoes) ---
  // Back (left) leg
  fb.fillRect(x - 10, y - 20, 7, 10, 'PANTS_BLUE');
  fb.fillRect(x - 8, y - 10, 6, 8, 'PANTS_BLUE');
  // Front (right) leg
  fb.fillRect(x - 3, y - 20, 8, 9, 'PANTS_BLUE');
  fb.fillRect(x - 1, y - 11, 7, 9, 'PANTS_BLUE');
  // Classic 1px white/skin trouser crease highlight on right leg (just like anchor!)
  fb.fillRect(x + 1, y - 15, 1, 9, 'SKIN');
  fb.fillRect(x - 6, y - 17, 1, 5, 'WHITE');

  // Chunky white shoes
  if (frame === 4) {
    // Follow-through: back heel lifted dynamically
    fb.fillRect(x - 9, y - 4, 8, 3, 'WHITE');
    fb.fillRect(x - 2, y - 2, 11, 3, 'WHITE');
  } else {
    fb.fillRect(x - 9, y - 2, 9, 3, 'WHITE');
    fb.fillRect(x - 1, y - 2, 10, 3, 'WHITE');
  }

  // --- TORSO (white short-sleeve polo shirt, slight forward golf posture) ---
  const tx = x - 11 + leanX;
  const ty = y - 37;
  // Back of polo (slight angle)
  fb.fillRect(tx, ty + 2, 15, 15, 'WHITE');
  fb.fillRect(tx + 2, ty, 13, 17, 'WHITE');
  fb.fillRect(tx + 4, ty + 3, 13, 12, 'WHITE');
  // Collar & subtle shadow detail matching anchor
  fb.fillRect(tx + 1, ty + 2, 2, 4, 'PANTS_BLUE');
  fb.fillRect(tx + 12, ty + 1, 2, 2, 'SKIN');
  // Belt / waist junction
  fb.fillRect(tx + 2, y - 21, 13, 2, 'PANTS_BLUE');
  // Dark sleeve tuck pixel
  fb.setPixel(tx + 10, ty + 12, 'VOID');

  // --- HEAD & WHITE CAP ---
  const headSprite = frame === 4 ? HEAD_FOLLOW_SPRITE : HEAD_SPRITE;
  fb.drawSprite(x - 5 + leanX, headY, headSprite, LEGEND, 1);

  // --- ARMS & CLUB (5 unmistakable silhouette poses) ---
  const shoulderX = x + 1 + leanX;
  const shoulderY = ty + 5;
  const ballX = x + 26;
  const ballY = y - 3;

  if (isPutting) {
    // Compact putting posture: pendulum arms + crisp vertical putter blade
    const swingOff = frame === 1 ? -4 : frame === 2 ? -7 : frame === 3 ? 1 : frame === 4 ? 7 : 0;
    const handX = shoulderX + 6 + Math.round(swingOff * 0.4);
    const handY = shoulderY + 13;
    drawThickLine(fb, shoulderX, shoulderY, handX, handY, 'SKIN', 3);
    const headClubX = ballX - 2 + swingOff;
    const headClubY = ballY;
    fb.drawLine(handX + 1, handY + 1, headClubX, headClubY, 'WHITE');
    fb.drawLine(handX + 2, handY + 1, headClubX + 1, headClubY, 'WHITE');
    fb.fillRect(headClubX - 1, headClubY - 1, 5, 3, 'CLUB_BROWN');
    return;
  }

  if (frame === 0) {
    // 0 — ADDRESS (matches refs/nes-golf-anchor.png directly!)
    const handX = shoulderX + 8;
    const handY = shoulderY + 14;
    drawThickLine(fb, shoulderX, shoulderY, handX, handY, 'SKIN', 3);
    // Shaft angled down-right to the ball
    fb.drawLine(handX + 1, handY + 1, ballX - 4, ballY - 1, 'WHITE');
    fb.drawLine(handX + 2, handY + 1, ballX - 3, ballY - 1, 'WHITE');
    // Chunky brown driver/wood head resting behind ball
    fb.fillRect(ballX - 5, ballY - 2, 6, 4, 'CLUB_BROWN');
    fb.setPixel(ballX - 4, ballY - 1, 'SKIN');
  } else if (frame === 1) {
    // 1 — TAKEAWAY (hands & club pulling back to the left)
    const handX = shoulderX - 5;
    const handY = shoulderY + 11;
    drawThickLine(fb, shoulderX, shoulderY, handX, handY, 'SKIN', 3);
    const tipX = handX - 14;
    const tipY = handY - 9;
    fb.drawLine(handX, handY, tipX, tipY, 'WHITE');
    fb.drawLine(handX, handY + 1, tipX, tipY + 1, 'WHITE');
    fb.fillRect(tipX - 3, tipY - 2, 5, 4, 'CLUB_BROWN');
  } else if (frame === 2) {
    // 2 — TOP OF BACKSWING (hands high behind left shoulder, club cocked over cap)
    const handX = shoulderX - 9;
    const handY = shoulderY - 5;
    drawThickLine(fb, shoulderX - 1, shoulderY, handX, handY, 'SKIN', 3);
    const tipX = handX + 14;
    const tipY = handY - 11;
    fb.drawLine(handX, handY, tipX, tipY, 'WHITE');
    fb.drawLine(handX, handY + 1, tipX, tipY + 1, 'WHITE');
    fb.fillRect(tipX - 1, tipY - 2, 5, 4, 'CLUB_BROWN');
  } else if (frame === 3) {
    // 3 — IMPACT (powerfully extended right into the ball + crisp impact spark!)
    const handX = shoulderX + 10;
    const handY = shoulderY + 13;
    drawThickLine(fb, shoulderX, shoulderY, handX, handY, 'SKIN', 3);
    fb.drawLine(handX + 1, handY + 1, ballX - 1, ballY - 1, 'WHITE');
    fb.drawLine(handX + 2, handY + 1, ballX, ballY - 1, 'WHITE');
    fb.fillRect(ballX - 3, ballY - 2, 6, 4, 'CLUB_BROWN');
    // Crisp 8-bit impact flash
    fb.setPixel(ballX + 4, ballY - 4, 'WHITE');
    fb.setPixel(ballX + 6, ballY - 2, 'GOLD');
    fb.setPixel(ballX + 5, ballY + 1, 'WHITE');
  } else {
    // 4 — FOLLOW-THROUGH (arms and club wrapped high toward target sky)
    const handX = shoulderX + 7;
    const handY = shoulderY - 6;
    drawThickLine(fb, shoulderX + 1, shoulderY, handX, handY, 'SKIN', 3);
    const tipX = handX - 15;
    const tipY = handY - 9;
    fb.drawLine(handX, handY, tipX, tipY, 'WHITE');
    fb.drawLine(handX, handY + 1, tipX, tipY + 1, 'WHITE');
    fb.fillRect(tipX - 3, tipY - 2, 5, 4, 'CLUB_BROWN');
  }
}

// 7x9 crisp pine tree cluster sprite (matching the scalloped dark-green tree border in anchor)
export const PINE_TREE_SPRITE: readonly string[] = [
  '...G...',
  '..GGG..',
  '.GGDGG.',
  '..GGG..',
  '.GDDGG.',
  'GGGGDGG',
  '.GDDGG.',
  '...C...',
  '...C...',
];

export const PINE_TREE_LEGEND: Record<string, ColorKey> = {
  G: 'DARK_GREEN',
  D: 'DEEP_GREEN',
  C: 'CLUB_BROWN',
};

// 5x5 blue tee marker orb with 1px white highlight
export const TEE_MARKER_SPRITE: readonly string[] = [
  '.BBB.',
  'BWBBB',
  'BBBBB',
  '.BBB.',
  '..V..',
];

export const TEE_MARKER_LEGEND: Record<string, ColorKey> = {
  B: 'PANTS_BLUE',
  W: 'WHITE',
  V: 'VOID',
};
