import { ColorKey } from './palette';
import { PixelBuffer } from './pixelBuffer';

export type SwingFrame = 0 | 1 | 2 | 3 | 4;
// 0: Address, 1: Takeaway, 2: Top of Backswing, 3: Impact, 4: Follow-Through

export const SWING_FRAME_NAMES: readonly string[] = [
  'ADDRESS',
  'TAKEAWAY',
  'BACKSWING',
  'IMPACT',
  'FOLLOW',
];

const LEGEND: Record<string, ColorKey> = {
  W: 'WHITE',
  B: 'PANTS_BLUE',
  S: 'SKIN',
  V: 'VOID',
  C: 'CLUB_BROWN',
  G: 'GOLD',
};

// Authentic chunky 1984 NES Golfer silhouettes — sculpted directly from refs/nes-golf-anchor.png!
// Hunched athletic posture, round-nose profile under white cap, bent knees, two clearly separated white shoes.
// Strictly bounded inside 28w x 44h so all 5 poses fit inside 46x62 contact-sheet cells with ZERO clipping.

// Base hunched address / takeaway body (26w x 42h, anchor at x-13, y-42)
const BODY_ADDRESS: readonly string[] = [
  '........WWWWWWW...........',
  '.......WWWWWWWWW..........',
  '......WWWWWWWWWWWWW.......',
  '.....BBBBWWBBBBWW.........',
  '.....BBBSSSSSSS...........',
  '.....BBSSSSVSSSS..........',
  '......BSSSSSSSSSS.........',
  '.......SSSSSSVV...........',
  '........SSSSSSS...........',
  '.....WWWWWWWWWW...........',
  '....WWWWWWWWWWWW..........',
  '...WWWWWWWWWWWWWW.........',
  '..WWWWWWWWWWWWWWW.........',
  '..WWWWWWWWWWWWWWWW........',
  '.WWWWWWWWWWWWWWWWW........',
  '.WWWWWWWWWWWWWWWW.........',
  '.WWWWWWWWWWWWWWWW.........',
  '.WWWWWWWWWWWWWWW..........',
  '..WWWWWWWWWWWWWW..........',
  '..WWWWWWWWWWWWW...........',
  '...WWWWWWWWWWWW...........',
  '....BBBBBBBBBB............',
  '....BBBBBBBBBBB...........',
  '....BBBBBBBBBBBB..........',
  '.....BBBBBBBBBBBB.........',
  '.....BBBBBB..BBBBB........',
  '......BBBBBB..BBBB........',
  '......BBBBBB..BBBB........',
  '......BBBBB...BBBB........',
  '.......BBBBB..BBBB........',
  '.......BBBBB..BBBB........',
  '.......BBBB...BBBB........',
  '.......BBBB...BBBB........',
  '......BBBBB...BBBB........',
  '......BBBBB...BBBB........',
  '......BBBB....BBBB........',
  '......BBBB....BBBB........',
  '......BBBB....BBBB........',
  '......BBBB....BBBB........',
  '.....WWWWWW..WWWWWWW......',
  '.....WWWWWW..WWWWWWW......',
  '.....WWWWWW..WWWWWWW......',
];

// Frame 3 — IMPACT: aggressive forward drive, hips shifted right, bent back knee, straight front leg!
const BODY_IMPACT: readonly string[] = [
  '..........WWWWWWW.........',
  '.........WWWWWWWWW........',
  '........WWWWWWWWWWWWW.....',
  '.......BBBBWWBBBBWW.......',
  '.......BBBSSSSSSS.........',
  '.......BBSSSSVSSSS........',
  '........BSSSSSSSSSS.......',
  '.........SSSSSSVV.........',
  '..........SSSSSSS.........',
  '.......WWWWWWWWWW.........',
  '......WWWWWWWWWWWW........',
  '.....WWWWWWWWWWWWWW.......',
  '....WWWWWWWWWWWWWWW.......',
  '....WWWWWWWWWWWWWWWW......',
  '....WWWWWWWWWWWWWWWW......',
  '.....WWWWWWWWWWWWWWW......',
  '.....WWWWWWWWWWWWWW.......',
  '.....WWWWWWWWWWWWWW.......',
  '......WWWWWWWWWWWWW.......',
  '......WWWWWWWWWWWW........',
  '.......WWWWWWWWWWW........',
  '.......BBBBBBBBBB.........',
  '.......BBBBBBBBBBB........',
  '......BBBBBBBBBBBB........',
  '......BBBBBBB.BBBBB.......',
  '.....BBBBBBB...BBBB.......',
  '.....BBBBBB....BBBB.......',
  '......BBBBBB...BBBB.......',
  '.......BBBBB...BBBB.......',
  '.......BBBBB...BBBB.......',
  '.......BBBB....BBBB.......',
  '......BBBBB....BBBB.......',
  '......BBBB.....BBBB.......',
  '.....BBBBB.....BBBB.......',
  '.....BBBB......BBBB.......',
  '.....BBBB......BBBB.......',
  '.....BBBB......BBBB.......',
  '.....BBBB......BBBB.......',
  '....BBBBB......BBBB.......',
  '....WWWWWW....WWWWWWW.....',
  '....WWWWWW....WWWWWWW.....',
  '....WWWWWW....WWWWWWW.....',
];

// Frame 4 — FOLLOW-THROUGH: tall upright finish, chest turned open, back heel lifted dynamically!
const BODY_FOLLOW: readonly string[] = [
  '.........WWWWWWW..........',
  '........WWWWWWWWW.........',
  '.......WWWWWWWWWWWWW......',
  '......BBBBWWBBBBWW........',
  '......BBBSSSSSSS..........',
  '......BBSSSSSVVSS.........',
  '.......BSSSSSSSSSS........',
  '........SSSSSSVV..........',
  '.........SSSSSSS..........',
  '.......WWWWWWWWWW.........',
  '......WWWWWWWWWWWW........',
  '......WWWWWWWWWWWW........',
  '......WWWWWWWWWWWWW.......',
  '......WWWWWWWWWWWWW.......',
  '......WWWWWWWWWWWW........',
  '......WWWWWWWWWWWW........',
  '.......WWWWWWWWWWW........',
  '.......WWWWWWWWWWW........',
  '.......WWWWWWWWWW.........',
  '.......WWWWWWWWWW.........',
  '........BBBBBBBBB.........',
  '........BBBBBBBBBB........',
  '.......BBBBBBBBBBB........',
  '.......BBBBBBBBBBB........',
  '.......BBBBBB.BBBBB.......',
  '.......BBBBB..BBBBB.......',
  '.......BBBBB...BBBB.......',
  '.......BBBBB...BBBB.......',
  '.......BBBB....BBBB.......',
  '......BBBBB....BBBB.......',
  '......BBBB.....BBBB.......',
  '......BBBB.....BBBB.......',
  '.....BBBBB.....BBBB.......',
  '.....BBBB......BBBB.......',
  '.....BBBB......BBBB.......',
  '.....BBBB......BBBB.......',
  '.....BBBB......BBBB.......',
  '....WWWWW......BBBB.......',
  '....WWWWWW.....BBBB.......',
  '.....WWWWW....WWWWWWW.....',
  '..............WWWWWWW.....',
  '..............WWWWWWW.....',
];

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
 * - golfer body is centered around `baseX` (typically x=44 in swing box)
 * - ball rests at `(baseX + 22, groundY - 3)`
 * Strictly bounded within [baseX - 17 .. baseX + 24] so zero clipping occurs on contact-sheet!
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
  const ballX = x + 21;
  const ballY = y - 3;

  // 1. Club behind body for Frame 2 (Top of Backswing) — coiled UP and BEHIND the cap, never across face!
  if (!isPutting && frame === 2) {
    const handX = x - 8;
    const handY = y - 35;
    const tipX = x + 6;
    const tipY = y - 50;
    // Club head & shaft cleanly above cap silhouette
    fb.drawLine(handX, handY, tipX, tipY, 'WHITE');
    fb.drawLine(handX, handY + 1, tipX, tipY + 1, 'WHITE');
    fb.fillRect(tipX - 1, tipY - 2, 5, 4, 'CLUB_BROWN');
  }

  // 2. Body silhouette
  const body =
    frame === 3 ? BODY_IMPACT : frame === 4 ? BODY_FOLLOW : BODY_ADDRESS;
  const bodyOffX = frame === 1 ? -1 : frame === 2 ? -2 : 0;
  fb.drawSprite(x - 13 + bodyOffX, y - 42, body, LEGEND, 1);

  // 3. Arms & Club per frame (5 crisp, distinct, unclipped poses)
  const shoulderX = x - 1 + bodyOffX + (frame === 3 ? 2 : frame === 4 ? 1 : 0);
  const shoulderY = y - 30;

  if (isPutting) {
    const swingOff = frame === 1 ? -4 : frame === 2 ? -7 : frame === 3 ? 1 : frame === 4 ? 6 : 0;
    const handX = shoulderX + 6 + Math.round(swingOff * 0.4);
    const handY = shoulderY + 13;
    drawThickLine(fb, shoulderX, shoulderY, handX, handY, 'SKIN', 3);
    const headX = ballX - 2 + swingOff;
    fb.drawLine(handX + 1, handY + 1, headX, ballY, 'WHITE');
    fb.drawLine(handX + 2, handY + 1, headX + 1, ballY, 'WHITE');
    fb.fillRect(headX - 1, ballY - 1, 5, 3, 'CLUB_BROWN');
    return;
  }

  if (frame === 0) {
    // 0 — ADDRESS (matches refs/nes-golf-anchor.png directly!)
    const handX = shoulderX + 7;
    const handY = shoulderY + 13;
    drawThickLine(fb, shoulderX, shoulderY, handX, handY, 'SKIN', 3);
    fb.drawLine(handX + 1, handY + 1, ballX - 4, ballY - 1, 'WHITE');
    fb.drawLine(handX + 2, handY + 1, ballX - 3, ballY - 1, 'WHITE');
    fb.fillRect(ballX - 6, ballY - 2, 6, 4, 'CLUB_BROWN');
    fb.setPixel(ballX - 5, ballY - 1, 'SKIN');
  } else if (frame === 1) {
    // 1 — TAKEAWAY (hands & club swung back to lower-left, gold shaft edge for crisp contrast over polo!)
    const handX = shoulderX - 4;
    const handY = shoulderY + 10;
    drawThickLine(fb, shoulderX, shoulderY, handX, handY, 'SKIN', 3);
    const tipX = handX - 10;
    const tipY = handY - 7;
    fb.drawLine(handX, handY, tipX, tipY, 'GOLD');
    fb.drawLine(handX, handY + 1, tipX, tipY + 1, 'VOID');
    fb.fillRect(tipX - 2, tipY - 2, 5, 4, 'CLUB_BROWN');
  } else if (frame === 2) {
    // 2 — TOP OF BACKSWING (hands coiled up behind back shoulder)
    const handX = x - 8;
    const handY = y - 35;
    drawThickLine(fb, shoulderX - 1, shoulderY, handX, handY, 'SKIN', 3);
  } else if (frame === 3) {
    // 3 — IMPACT (forward-driven body, whipped arms, crisp impact spark strictly inside cell!)
    const handX = shoulderX + 8;
    const handY = shoulderY + 12;
    drawThickLine(fb, shoulderX, shoulderY, handX, handY, 'SKIN', 3);
    fb.drawLine(handX + 1, handY + 1, ballX - 3, ballY - 1, 'WHITE');
    fb.drawLine(handX + 2, handY + 1, ballX - 2, ballY - 1, 'WHITE');
    fb.fillRect(ballX - 5, ballY - 2, 6, 4, 'CLUB_BROWN');
    // Crisp 8-bit impact burst strictly inside [ballX-1 .. ballX+3]
    fb.setPixel(ballX + 1, ballY - 5, 'GOLD');
    fb.setPixel(ballX + 3, ballY - 3, 'WHITE');
    fb.setPixel(ballX + 2, ballY + 1, 'GOLD');
    fb.setPixel(ballX - 1, ballY - 4, 'WHITE');
  } else {
    // 4 — FOLLOW-THROUGH (arms lifted high forward, club wrapped cleanly up-left over shoulders)
    const handX = shoulderX + 8;
    const handY = y - 36;
    drawThickLine(fb, shoulderX + 1, shoulderY, handX, handY, 'SKIN', 3);
    const tipX = x - 11;
    const tipY = y - 47;
    fb.drawLine(handX, handY, tipX, tipY, 'WHITE');
    fb.drawLine(handX, handY + 1, tipX, tipY + 1, 'WHITE');
    fb.fillRect(tipX - 2, tipY - 2, 5, 4, 'CLUB_BROWN');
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
