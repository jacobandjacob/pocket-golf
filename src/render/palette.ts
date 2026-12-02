export const PALETTE = {
  VOID: '#000000',
  WHITE: '#FEFEFE',
  SKY_BLUE: '#0196FF',
  HUD_BLUE: '#157FC8',
  DARK_BLUE: '#003F6C',
  PANTS_BLUE: '#0100C0',
  FAIRWAY: '#A5BE00',
  DARK_GREEN: '#3A7900',
  DEEP_GREEN: '#1F4B00',
  SAND: '#FFC8B4',
  SKIN: '#F19371',
  CLUB_BROWN: '#772C03',
  FLAG_RED: '#E43820',
  GOLD: '#F8B800',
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
  WHITE: parseHex(PALETTE.WHITE),
  SKY_BLUE: parseHex(PALETTE.SKY_BLUE),
  HUD_BLUE: parseHex(PALETTE.HUD_BLUE),
  DARK_BLUE: parseHex(PALETTE.DARK_BLUE),
  PANTS_BLUE: parseHex(PALETTE.PANTS_BLUE),
  FAIRWAY: parseHex(PALETTE.FAIRWAY),
  DARK_GREEN: parseHex(PALETTE.DARK_GREEN),
  DEEP_GREEN: parseHex(PALETTE.DEEP_GREEN),
  SAND: parseHex(PALETTE.SAND),
  SKIN: parseHex(PALETTE.SKIN),
  CLUB_BROWN: parseHex(PALETTE.CLUB_BROWN),
  FLAG_RED: parseHex(PALETTE.FLAG_RED),
  GOLD: parseHex(PALETTE.GOLD),
};
