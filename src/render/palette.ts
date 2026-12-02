export const PALETTE = {
  VOID: '#000000',
  NAVY: '#0E124F',
  WHITE: '#FEFFFE',
  SKY_BLUE: '#4EA2F3',
  WATER: '#278AF2',
  HUD_BLUE: '#1E4ED8',
  DARK_BLUE: '#16286B',
  PANTS_BLUE: '#275DF4',
  FAIRWAY: '#AED643',
  ROUGH_GREEN: '#7CB82F',
  DARK_GREEN: '#46902B',
  DEEP_GREEN: '#2E6B1E',
  SAND: '#F7D4A8',
  SKIN: '#EE9C5C',
  CAP_RED: '#B92B1E',
  CLUB_GRAY: '#8D96A0',
  TREE_TRUNK: '#6E3A16',
  GOLD: '#F8C822',
  PERFECT_PINK: '#FF4FA8',
} as const;

export type ColorKey = keyof typeof PALETTE;

export interface RGB {
  r: number;
  g: number;
  b: number;
}

function parseHex(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export const PALETTE_RGB: Record<ColorKey, RGB> = {
  VOID: parseHex(PALETTE.VOID),
  NAVY: parseHex(PALETTE.NAVY),
  WHITE: parseHex(PALETTE.WHITE),
  SKY_BLUE: parseHex(PALETTE.SKY_BLUE),
  WATER: parseHex(PALETTE.WATER),
  HUD_BLUE: parseHex(PALETTE.HUD_BLUE),
  DARK_BLUE: parseHex(PALETTE.DARK_BLUE),
  PANTS_BLUE: parseHex(PALETTE.PANTS_BLUE),
  FAIRWAY: parseHex(PALETTE.FAIRWAY),
  ROUGH_GREEN: parseHex(PALETTE.ROUGH_GREEN),
  DARK_GREEN: parseHex(PALETTE.DARK_GREEN),
  DEEP_GREEN: parseHex(PALETTE.DEEP_GREEN),
  SAND: parseHex(PALETTE.SAND),
  SKIN: parseHex(PALETTE.SKIN),
  CAP_RED: parseHex(PALETTE.CAP_RED),
  CLUB_GRAY: parseHex(PALETTE.CLUB_GRAY),
  TREE_TRUNK: parseHex(PALETTE.TREE_TRUNK),
  GOLD: parseHex(PALETTE.GOLD),
  PERFECT_PINK: parseHex(PALETTE.PERFECT_PINK),
};
