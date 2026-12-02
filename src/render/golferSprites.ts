import { ColorKey } from './palette';
import { PixelBuffer } from './pixelBuffer';

export type SwingFrame = 0 | 1 | 2 | 3 | 4 | 5 | 6;
// 0: Address, 1: Takeaway, 2: High Backswing, 3: Top Coil, 4: Impact, 5: Follow-Through, 6: Admire Shot

export const SWING_FRAME_NAMES: readonly string[] = [
  'ADDR',
  'TAKE',
  'BACK',
  'COIL',
  'IMPA',
  'FOLL',
  'ADMR',
];

const LEGEND: Record<string, ColorKey> = {
  R: 'CAP_RED',
  N: 'NAVY',
  W: 'WHITE',
  B: 'PANTS_BLUE',
  S: 'SKIN',
  G: 'CLUB_GRAY',
  Y: 'GOLD',
};

// Exact chunky 18x31 pixel-art swing sequence sculpted directly from refs/swing-sequence-7frame.png!
// Anchor: feet bottom row is row 30 (last row), body center at col 7, ball at col 15 row 29..30.
const GOLFER_FRAMES: Record<SwingFrame, readonly string[]> = {
  // 0 — ADDRESS (side profile facing right, red cap, white polo, blue pants, gray shaft, navy clubhead)
  0: [
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '.....RRR..........',
    '....RRRRR.........',
    '....RRRRRR........',
    '....NNNNRS........',
    '....NNNSS.........',
    '.....SSSS.........',
    '....WWWWW.........',
    '...WWWWWWW........',
    '...WWWWWWW........',
    '...WWWWWWWS.......',
    '..WWWWWWWSS.......',
    '..WWWWWWWSS.......',
    '..WWWWWWSSS.......',
    '..WWWWW.SSS.......',
    '..BBBBB..SS.......',
    '..BBBBBB.SS.......',
    '..BBBBBB..N.......',
    '...BBBBB..G.......',
    '...BBBBBB..G......',
    '...BBBBBB..G......',
    '...BBBBBB...G.....',
    '...BBBBBB...G.....',
    '..BBB.BBB....G....',
    '..BBB.BBB....G....',
    '..WWW.WWWW...NNN..',
  ],

  // 1 — TAKEAWAY (wide athletic stance, navy club swinging up-back behind left shoulder)
  1: [
    '..................',
    '..................',
    '.......NNN........',
    '......NNNN........',
    '......N...........',
    '.....N............',
    '....NN............',
    '....N..RRR........',
    '...N..RRRRR.......',
    '...N..NNRRRR......',
    '..N...NNSNS.......',
    '..SN..NNSSS.......',
    '.SSS.WWSSSS.......',
    '.NSSSSSSWWWW......',
    '.SSSSSSSWWWW......',
    '..SSWSSSWWWW......',
    '..SSWWSSWWW.......',
    '.....WWWWWW.......',
    '.....WWWWWW.......',
    '.....WWWWWW.......',
    '.....BBBBBB.......',
    '.....BBBBBBB......',
    '.....BBBBBBB......',
    '.....BBB.BBB......',
    '.....BBB.BBBB.....',
    '....BBBB..BBB.....',
    '....BBB...BBB.....',
    '....BBB...BBB.....',
    '...BBB....BBB.....',
    '...BBB....BBB.....',
    '...WWW....WWWW....',
  ],

  // 2 — HIGH BACKSWING (coiled reach, long diagonal navy club stretching high over red cap!)
  2: [
    '............NN....',
    '...........NNNB...',
    '..........NN.NN...',
    '.........NN.......',
    '........NN........',
    '.......NN.........',
    '......NNRRR.......',
    '.....NNRRRRR......',
    '..SSNNN.RRRRR.....',
    '..SSS.NNS.RRR.....',
    '.NSSS.NSSSS.......',
    '.SSS.SSSSSS.......',
    '.SSSWSSSSWWW......',
    '.SSSWWSSSWWWW.....',
    '...SWWWWSWWWW.....',
    '.....WWWWWWW......',
    '.....WWWWWW.......',
    '.....WWWWWW.......',
    '.....WWWWWW.......',
    '.....WWWWWW.......',
    '.....BBBBBB.......',
    '.....BBBBBB.......',
    '.....BBBBBB.......',
    '.....BBBBBBB......',
    '.....BBBBBBB......',
    '.....BBB.BBB......',
    '.....BBB.BBB......',
    '.....BBB.BBB......',
    '.....BBB.BBB......',
    '.....BBB.BBB......',
    '.....WWW.WWWW.....',
  ],

  // 3 — TOP COIL (head watching ball, shoulders coiled away, club cocked behind left shoulder)
  3: [
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '.......RRR........',
    '..NN..RRRRR.......',
    '...NSSRRRRRR......',
    '...SSSNNNNRR......',
    '..SS.SSNNSN.......',
    '..SS..SSSSS.......',
    '..SSWWWWWWW.......',
    '...SWWWWWWWW......',
    '....WWWWWWW.......',
    '....WWWWWW........',
    '....WWWWWW........',
    '....WWWWWW........',
    '....WWWWWW........',
    '....WWWWWW........',
    '....BBBBBB........',
    '....BBBBBB........',
    '....BBBBBB........',
    '....BBB.BBB.......',
    '....BBB.BBB.......',
    '....BBB.BBB.......',
    '....BBB.BBB.......',
    '....BBB.BBB.......',
    '....BBB.BBB.......',
    '....WWW.BBB.......',
    '........WWWW......',
  ],

  // 4 — IMPACT (dynamic forward lunge, back heel lifted, gray shaft + navy head striking ball + spark!)
  4: [
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '......RRR.........',
    '.....RRRRR........',
    '.....RRRRRR.......',
    '....N.RRRRRR......',
    '....NSNRRRR.......',
    '.....SSSRRR.......',
    '....WWSSSS........',
    '...WWWWSSWW.......',
    '...WWWWWWWW.......',
    '...WWWWWWSS.......',
    '....WSSWWSS.......',
    '....WSSSWSS.......',
    '....WSSSWSS.......',
    '....WWSSSGS.......',
    '....WWWSSNS.......',
    '...BBBBSSS........',
    '...BBBBBSN........',
    '...BBBBBB.........',
    '...BBBBBBB........',
    '...BBB.BBBG.......',
    '..BBBB..BBBG......',
    '..BBB....BBBG..Y..',
    '.WBB.....BBBG.W.Y.',
    '.WWB.....BBB.G..Y.',
    '.WW......WWW.NNN..',
  ],

  // 5 — FOLLOW-THROUGH (chest rotated open, pivoted legs, navy club wrapped diagonally across back!)
  5: [
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '.......RRR........',
    '......RRRRR.......',
    '..N...RRRRR.......',
    '..SSN.NNNNN.......',
    '.SSSS..NNNS.......',
    '.SS...NNSSS.......',
    '.SSSSWWWNNWW......',
    '..SSWWWWWNNWW.....',
    '.....WWWWWWNW.....',
    '.....WWWWWWNN.....',
    '.....WWWWWW.NN....',
    '.....WWWWWW..NN...',
    '.....WWWWWW...NN..',
    '.....WWWWWW...NN..',
    '.....BBBBBB....NN.',
    '.....BBBBBB....NN.',
    '......BBBBB.......',
    '......BBBBB.......',
    '......BBBB........',
    '......BBBBB.......',
    '.....BBBBBB.......',
    '.....BBBBBBB......',
    '...WWBB..BBB......',
    '...WWW...BBB......',
    '....WW...WWW......',
  ],

  // 6 — ADMIRE THE SHOT (facing horizon trees & flag, navy club resting horizontally across shoulders!)
  6: [
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '......RRR.........',
    '.....RRRRR........',
    '.....RRRRR........',
    '.....NNNNN........',
    '.....SNNNS........',
    '......SSS.........',
    '.NNNNNNNNNNNNNN...',
    '.NN..WWWWWW.......',
    '.N..WWWWWWWW......',
    '....WWWWWWWW......',
    '...SWWWWWWWWS.....',
    '..SSWWWWWWWWSS....',
    '..SSWWWWWWWWSS....',
    '..SSWWWWWWWWSS....',
    '..SSBBBBBBBBSS....',
    '..SSBBBBBBBBSS....',
    '....BBBBBBBB......',
    '....BBB..BBB......',
    '....BBB..BBB......',
    '....BBB..BBB......',
    '....BBB..BBB......',
    '....BBB..BBB......',
    '....BBB..BBB......',
    '....BBB..BBB......',
    '....WWW..WWW......',
  ],
};

// Compact putting stance frames (subtle pendulum stroke around Frame 0)
const PUTT_LEGEND: Record<string, ColorKey> = LEGEND;

/**
 * Draws the chunky 7-frame pixel-art golfer from refs/swing-sequence-7frame.png!
 * Anchored so feet rest on `groundY` and center X is `centerX`.
 */
export function drawGolfer(
  fb: PixelBuffer,
  centerX: number,
  groundY: number,
  frame: SwingFrame,
  scale = 3,
  isPutting = false,
): void {
  const sprite = isPutting ? GOLFER_FRAMES[frame >= 4 ? 4 : 0] : GOLFER_FRAMES[frame];
  const w = sprite[0].length * scale;
  const h = sprite.length * scale;
  const x = Math.round(centerX - w * 0.42);
  const y = Math.round(groundY - h);
  fb.drawSprite(x, y, sprite, PUTT_LEGEND, scale);
}

// Iconic chunky horizon tree directly from refs/art-style-golfers.png & refs/swing-sequence-7frame.png!
// Rendered at scale=3 or scale=4 on the sunny horizon line!
export const HORIZON_TREE_SPRITE: readonly string[] = [
  '..GGG...',
  '.GGGGG..',
  'GGG.GGG.',
  'GGGGGGG.',
  '.GGGGG..',
  'GGG.GGG.',
  'GGGGGGG.',
  '.GGGGG..',
  '...C....',
  '...C....',
];

export const HORIZON_TREE_LEGEND: Record<string, ColorKey> = {
  G: 'DARK_GREEN',
  C: 'TREE_TRUNK',
};

// Fluffy 8-bit sky cloud sprite (scale=2)
export const CLOUD_SPRITE: readonly string[] = [
  '....WWWW....',
  '..WWWWWWWW..',
  '.WWWWWWWWWW.',
  'WWWWWWWWWWWW',
];

export const CLOUD_LEGEND: Record<string, ColorKey> = {
  W: 'WHITE',
};

// Crisp 7x9 overhead map pine tree cluster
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
  C: 'TREE_TRUNK',
};

// 5x5 blue tee marker orb with 1px white highlight
export const TEE_MARKER_SPRITE: readonly string[] = [
  '.BBB.',
  'BWBBB',
  'BBBBB',
  '.BBB.',
  '..N..',
];

export const TEE_MARKER_LEGEND: Record<string, ColorKey> = {
  B: 'PANTS_BLUE',
  W: 'WHITE',
  N: 'NAVY',
};
