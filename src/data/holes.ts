export type TerrainType = 'ob' | 'rough' | 'fairway' | 'tee' | 'green' | 'bunker' | 'water';

// Spacious full-width portrait top-half overhead map (192x178 inside 192x384 canvas!)
export const MAP_W = 192;
export const MAP_H = 178;
export const MAP_OFFSET_X = 0;
export const MAP_OFFSET_Y = 22;

export interface Vec2 {
  x: number;
  y: number;
}

export interface EllipseShape {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rot?: number;
}

export interface RectShape {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TreePos {
  x: number;
  y: number;
}

export interface HoleDef {
  number: number;
  label: string;
  par: number;
  distanceMeters: number;
  /** Meters per map pixel */
  metersPerPx: number;
  tee: Vec2;
  cup: Vec2;
  /** Optional initial default tee aim offset (deg) so tee shot aims cleanly down fairway */
  defaultTeeAimDeg?: number;
  /** Default deterministic wind in m/s (used for URL test presets) */
  wind: Vec2;
  /** Randomized wind speed range in m/s for real play (each hole/round feels fresh!) */
  windRangeMs: readonly [number, number];
  /** Green slope vector (m/s^2 acceleration on putting green) */
  greenSlope: Vec2;
  landPolygons?: readonly (readonly Vec2[])[];
  landShapes?: readonly EllipseShape[];
  fairwayPolygons?: readonly (readonly Vec2[])[];
  fairwayShapes?: readonly EllipseShape[];
  teeBox: RectShape;
  greenShape: EllipseShape;
  bunkerPolygons?: readonly (readonly Vec2[])[];
  bunkerShapes?: readonly EllipseShape[];
  waterPolygons?: readonly (readonly Vec2[])[];
  waterShapes?: readonly EllipseShape[];
  treeSeed: number;
  waterDrop?: Vec2;
}

export interface RasterizedHole {
  def: HoleDef;
  grid: Uint8Array;
  trees: readonly TreePos[];
}

const TERRAIN_CODE: Record<TerrainType, number> = {
  ob: 0,
  rough: 1,
  fairway: 2,
  tee: 3,
  green: 4,
  bunker: 5,
  water: 6,
};

const CODE_TO_TERRAIN: readonly TerrainType[] = [
  'ob',
  'rough',
  'fairway',
  'tee',
  'green',
  'bunker',
  'water',
];

function pointInEllipse(px: number, py: number, e: EllipseShape): boolean {
  let dx = px - e.cx;
  let dy = py - e.cy;
  if (e.rot) {
    const c = Math.cos(-e.rot);
    const s = Math.sin(-e.rot);
    const nx = dx * c - dy * s;
    const ny = dx * s + dy * c;
    dx = nx;
    dy = ny;
  }
  const v = (dx * dx) / (e.rx * e.rx) + (dy * dy) / (e.ry * e.ry);
  return v <= 1.0;
}

function pointInPolygon(px: number, py: number, poly: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInRect(px: number, py: number, r: RectShape): boolean {
  return px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rolls a fresh randomized 360° wind vector within the hole's wind speed range */
export function rollRandomWind(def: HoleDef): Vec2 {
  const [minSpd, maxSpd] = def.windRangeMs;
  const spd = minSpd + Math.random() * (maxSpd - minSpd);
  const angle = Math.random() * Math.PI * 2;
  return {
    x: Number((Math.cos(angle) * spd).toFixed(2)),
    y: Number((Math.sin(angle) * spd).toFixed(2)),
  };
}

/**
 * Full 9-Hole Front Nine (Par 36):
 * 1: Par 4 (350y) Straight Opener
 * 2: Par 4 (395y) Iconic NES Dogleg Left w/ Lake
 * 3: Par 3 (170y) Peninsula Green
 * 4: Par 5 (545y) Sweeping S-Curve Bomber
 * 5: Par 4 (375y) Sharp Dogleg Right (Fade hole!)
 * 6: Par 3 (145y) True 360° Island Green (Backspin hole!)
 * 7: Par 4 (415y) Split Fairway ("The Fork")
 * 8: Par 5 (575y) Long Bunker Gauntlet (Topspin hole!)
 * 9: Par 4 (430y) Championship Cape Bay Closer (Draw hole!)
 */
export const HOLE_DEFS: readonly HoleDef[] = [
  // HOLE 1: Par 4, 350y (320m) — Classic warm-up straightaway
  {
    number: 1,
    label: 'OUT 1',
    par: 4,
    distanceMeters: 320,
    metersPerPx: 2.38,
    tee: { x: 96, y: 158 },
    cup: { x: 96, y: 24 },
    defaultTeeAimDeg: 0,
    wind: { x: 2.8, y: 0.6 },
    windRangeMs: [1.0, 3.6],
    greenSlope: { x: 0.26, y: 0.12 },
    landPolygons: [
      [
        { x: 52, y: 14 },
        { x: 84, y: 6 },
        { x: 118, y: 8 },
        { x: 144, y: 20 },
        { x: 152, y: 52 },
        { x: 148, y: 92 },
        { x: 154, y: 132 },
        { x: 168, y: 164 },
        { x: 174, y: 177 },
        { x: 20, y: 177 },
        { x: 28, y: 156 },
        { x: 42, y: 124 },
        { x: 40, y: 82 },
        { x: 44, y: 42 },
      ],
    ],
    fairwayPolygons: [
      [
        { x: 68, y: 30 },
        { x: 124, y: 30 },
        { x: 130, y: 78 },
        { x: 124, y: 128 },
        { x: 118, y: 158 },
        { x: 74, y: 158 },
        { x: 68, y: 126 },
        { x: 64, y: 78 },
      ],
    ],
    teeBox: { x: 78, y: 152, w: 36, h: 12 },
    greenShape: { cx: 96, cy: 26, rx: 20, ry: 9 },
    bunkerShapes: [
      { cx: 64, cy: 94, rx: 7, ry: 10, rot: -0.18 },
      { cx: 128, cy: 72, rx: 7, ry: 10, rot: 0.15 },
      { cx: 76, cy: 36, rx: 8, ry: 4, rot: -0.35 },
      { cx: 118, cy: 30, rx: 6, ry: 7, rot: 0.2 },
    ],
    waterShapes: [],
    treeSeed: 101,
  },

  // HOLE 2: Par 4, 395y (361m) — Iconic NES Golf dogleg left around central lake
  {
    number: 2,
    label: 'OUT 2',
    par: 4,
    distanceMeters: 361,
    metersPerPx: 2.75,
    tee: { x: 78, y: 158 },
    cup: { x: 74, y: 26 },
    defaultTeeAimDeg: 22,
    wind: { x: 3.6, y: -1.8 },
    windRangeMs: [1.5, 4.5],
    greenSlope: { x: -0.44, y: 0.24 },
    landPolygons: [
      [
        { x: 54, y: 12 },
        { x: 80, y: 7 },
        { x: 112, y: 12 },
        { x: 138, y: 24 },
        { x: 156, y: 46 },
        { x: 166, y: 70 },
        { x: 166, y: 94 },
        { x: 154, y: 114 },
        { x: 142, y: 130 },
        { x: 152, y: 146 },
        { x: 176, y: 158 },
        { x: 186, y: 177 },
        { x: 24, y: 177 },
        { x: 24, y: 148 },
        { x: 38, y: 132 },
        { x: 52, y: 118 },
        { x: 48, y: 102 },
        { x: 28, y: 88 },
        { x: 22, y: 66 },
        { x: 24, y: 40 },
        { x: 36, y: 22 },
      ],
    ],
    fairwayPolygons: [
      [
        { x: 54, y: 20 },
        { x: 106, y: 18 },
        { x: 138, y: 36 },
        { x: 152, y: 66 },
        { x: 150, y: 96 },
        { x: 134, y: 120 },
        { x: 120, y: 142 },
        { x: 100, y: 158 },
        { x: 58, y: 158 },
        { x: 62, y: 128 },
        { x: 70, y: 106 },
        { x: 100, y: 94 },
        { x: 108, y: 66 },
        { x: 86, y: 42 },
        { x: 52, y: 34 },
      ],
    ],
    teeBox: { x: 58, y: 152, w: 40, h: 12 },
    greenShape: { cx: 74, cy: 26, rx: 18, ry: 7 },
    bunkerPolygons: [
      [
        { x: 50, y: 24 },
        { x: 56, y: 18 },
        { x: 70, y: 16 },
        { x: 72, y: 20 },
        { x: 62, y: 23 },
        { x: 54, y: 27 },
      ],
      [
        { x: 76, y: 35 },
        { x: 86, y: 33 },
        { x: 92, y: 29 },
        { x: 96, y: 32 },
        { x: 88, y: 37 },
        { x: 78, y: 38 },
      ],
      [
        { x: 136, y: 80 },
        { x: 143, y: 86 },
        { x: 140, y: 100 },
        { x: 131, y: 103 },
        { x: 127, y: 99 },
        { x: 133, y: 90 },
      ],
    ],
    waterPolygons: [
      [
        { x: 28, y: 44 },
        { x: 42, y: 42 },
        { x: 54, y: 48 },
        { x: 74, y: 50 },
        { x: 92, y: 60 },
        { x: 106, y: 72 },
        { x: 106, y: 82 },
        { x: 92, y: 90 },
        { x: 70, y: 98 },
        { x: 52, y: 96 },
        { x: 38, y: 88 },
        { x: 28, y: 78 },
        { x: 25, y: 60 },
      ],
    ],
    treeSeed: 202,
    waterDrop: { x: 112, y: 114 },
  },

  // HOLE 3: Par 3, 170y (155m) — Water-guarded peninsula green
  {
    number: 3,
    label: 'OUT 3',
    par: 3,
    distanceMeters: 155,
    metersPerPx: 1.32,
    tee: { x: 96, y: 154 },
    cup: { x: 96, y: 36 },
    defaultTeeAimDeg: 0,
    wind: { x: -4.8, y: 1.4 },
    windRangeMs: [2.2, 5.4],
    greenSlope: { x: 0.32, y: 0.42 },
    landPolygons: [
      [
        { x: 46, y: 16 },
        { x: 96, y: 10 },
        { x: 146, y: 18 },
        { x: 162, y: 50 },
        { x: 162, y: 104 },
        { x: 170, y: 148 },
        { x: 176, y: 177 },
        { x: 20, y: 177 },
        { x: 28, y: 144 },
        { x: 30, y: 96 },
        { x: 34, y: 48 },
      ],
    ],
    fairwayPolygons: [
      [
        { x: 64, y: 28 },
        { x: 132, y: 28 },
        { x: 144, y: 74 },
        { x: 144, y: 128 },
        { x: 126, y: 154 },
        { x: 66, y: 154 },
        { x: 66, y: 128 },
        { x: 118, y: 122 },
        { x: 120, y: 76 },
        { x: 62, y: 58 },
      ],
    ],
    teeBox: { x: 78, y: 148, w: 36, h: 12 },
    greenShape: { cx: 96, cy: 38, rx: 22, ry: 11 },
    bunkerShapes: [
      { cx: 68, cy: 34, rx: 6, ry: 9, rot: -0.25 },
      { cx: 124, cy: 46, rx: 6, ry: 8, rot: 0.3 },
    ],
    waterPolygons: [
      [
        { x: 38, y: 66 },
        { x: 84, y: 62 },
        { x: 112, y: 74 },
        { x: 114, y: 104 },
        { x: 98, y: 124 },
        { x: 52, y: 126 },
        { x: 36, y: 100 },
      ],
    ],
    treeSeed: 303,
    waterDrop: { x: 96, y: 136 },
  },

  // HOLE 4: Par 5, 545y (498m) — Long sweeping S-Curve Par 5! (Topspin bomber dream!)
  {
    number: 4,
    label: 'OUT 4',
    par: 5,
    distanceMeters: 498,
    metersPerPx: 3.6,
    tee: { x: 54, y: 160 },
    cup: { x: 128, y: 22 },
    defaultTeeAimDeg: 26,
    wind: { x: 2.4, y: -2.6 },
    windRangeMs: [1.8, 4.8],
    greenSlope: { x: -0.38, y: 0.32 },
    landPolygons: [
      [
        { x: 82, y: 8 },
        { x: 142, y: 8 },
        { x: 168, y: 26 },
        { x: 168, y: 66 },
        { x: 158, y: 104 },
        { x: 166, y: 146 },
        { x: 148, y: 177 },
        { x: 14, y: 177 },
        { x: 16, y: 132 },
        { x: 38, y: 98 },
        { x: 40, y: 64 },
        { x: 56, y: 28 },
      ],
    ],
    fairwayPolygons: [
      [
        { x: 100, y: 24 },
        { x: 148, y: 26 },
        { x: 144, y: 58 },
        { x: 110, y: 80 },
        { x: 128, y: 116 },
        { x: 114, y: 146 },
        { x: 74, y: 160 },
        { x: 38, y: 160 },
        { x: 46, y: 126 },
        { x: 82, y: 112 },
        { x: 64, y: 74 },
        { x: 80, y: 40 },
      ],
    ],
    teeBox: { x: 38, y: 154, w: 32, h: 11 },
    greenShape: { cx: 126, cy: 23, rx: 16, ry: 8 },
    bunkerShapes: [
      { cx: 130, cy: 114, rx: 6, ry: 11, rot: 0.2 },
      { cx: 64, cy: 74, rx: 6, ry: 10, rot: -0.25 },
      { cx: 108, cy: 32, rx: 7, ry: 4, rot: -0.3 },
      { cx: 145, cy: 28, rx: 5, ry: 7, rot: 0.2 },
    ],
    waterPolygons: [
      // Mid-right strategic pond guarding aggressive 2nd shot
      [
        { x: 124, y: 54 },
        { x: 154, y: 52 },
        { x: 158, y: 74 },
        { x: 144, y: 86 },
        { x: 120, y: 78 },
      ],
    ],
    treeSeed: 404,
    waterDrop: { x: 96, y: 94 },
  },

  // HOLE 5: Par 4, 375y (343m) — Sharp Dogleg Right around dense pine corner (FADE hole!)
  {
    number: 5,
    label: 'OUT 5',
    par: 4,
    distanceMeters: 343,
    metersPerPx: 2.55,
    tee: { x: 48, y: 158 },
    cup: { x: 142, y: 38 },
    defaultTeeAimDeg: 10,
    wind: { x: -3.2, y: -1.4 },
    windRangeMs: [1.6, 4.6],
    greenSlope: { x: 0.42, y: -0.22 },
    landPolygons: [
      [
        { x: 24, y: 34 },
        { x: 64, y: 14 },
        { x: 152, y: 14 },
        { x: 176, y: 34 },
        { x: 174, y: 74 },
        { x: 136, y: 94 },
        { x: 108, y: 118 },
        { x: 106, y: 158 },
        { x: 114, y: 177 },
        { x: 14, y: 177 },
        { x: 14, y: 110 },
        { x: 18, y: 66 },
      ],
    ],
    fairwayPolygons: [
      [
        { x: 42, y: 44 },
        { x: 86, y: 28 },
        { x: 150, y: 28 },
        { x: 156, y: 56 },
        { x: 112, y: 68 },
        { x: 80, y: 88 },
        { x: 76, y: 158 },
        { x: 34, y: 158 },
        { x: 34, y: 84 },
      ],
    ],
    teeBox: { x: 32, y: 152, w: 32, h: 11 },
    greenShape: { cx: 142, cy: 39, rx: 16, ry: 10 },
    bunkerShapes: [
      { cx: 46, cy: 48, rx: 7, ry: 9, rot: 0.35 },
      { cx: 104, cy: 76, rx: 9, ry: 5, rot: -0.3 },
      { cx: 126, cy: 50, rx: 6, ry: 5, rot: -0.4 },
      { cx: 158, cy: 30, rx: 5, ry: 7, rot: 0.2 },
    ],
    waterShapes: [],
    treeSeed: 505,
  },

  // HOLE 6: Par 3, 145y (133m) — True 360° Island Green! (BACKSPIN showcase!)
  {
    number: 6,
    label: 'OUT 6',
    par: 3,
    distanceMeters: 133,
    metersPerPx: 1.25,
    tee: { x: 96, y: 156 },
    cup: { x: 96, y: 50 },
    defaultTeeAimDeg: 0,
    wind: { x: 4.5, y: 2.0 },
    windRangeMs: [2.4, 5.8],
    greenSlope: { x: -0.28, y: 0.36 },
    landPolygons: [
      [
        { x: 16, y: 10 },
        { x: 176, y: 10 },
        { x: 180, y: 177 },
        { x: 12, y: 177 },
      ],
    ],
    fairwayPolygons: [
      // Tee peninsula at bottom
      [
        { x: 58, y: 136 },
        { x: 134, y: 136 },
        { x: 142, y: 168 },
        { x: 50, y: 168 },
      ],
    ],
    teeBox: { x: 76, y: 150, w: 40, h: 12 },
    // Island green sitting right in the middle of the lake!
    greenShape: { cx: 96, cy: 52, rx: 23, ry: 16 },
    bunkerShapes: [
      { cx: 78, cy: 62, rx: 6, ry: 4, rot: 0.4 },
    ],
    waterPolygons: [
      // Huge 360° lake surrounding the island green (green layers on top!)
      [
        { x: 24, y: 18 },
        { x: 168, y: 18 },
        { x: 172, y: 124 },
        { x: 140, y: 132 },
        { x: 52, y: 132 },
        { x: 20, y: 122 },
      ],
    ],
    treeSeed: 606,
    waterDrop: { x: 96, y: 142 },
  },

  // HOLE 7: Par 4, 415y (380m) — Split Fairway ("The Fork": safe left vs. aggressive narrow right!)
  {
    number: 7,
    label: 'OUT 7',
    par: 4,
    distanceMeters: 380,
    metersPerPx: 2.85,
    tee: { x: 96, y: 158 },
    cup: { x: 106, y: 24 },
    defaultTeeAimDeg: -14,
    wind: { x: -3.5, y: 2.2 },
    windRangeMs: [1.8, 5.0],
    greenSlope: { x: 0.46, y: 0.18 },
    landPolygons: [
      [
        { x: 40, y: 10 },
        { x: 156, y: 10 },
        { x: 174, y: 50 },
        { x: 172, y: 120 },
        { x: 164, y: 177 },
        { x: 24, y: 177 },
        { x: 18, y: 118 },
        { x: 22, y: 48 },
      ],
    ],
    fairwayPolygons: [
      // Wide safe left fork
      [
        { x: 38, y: 54 },
        { x: 76, y: 46 },
        { x: 76, y: 124 },
        { x: 112, y: 158 },
        { x: 76, y: 158 },
        { x: 36, y: 118 },
      ],
      // Narrow aggressive right shortcut leading straight to pin!
      [
        { x: 122, y: 32 },
        { x: 152, y: 40 },
        { x: 154, y: 112 },
        { x: 120, y: 154 },
        { x: 104, y: 144 },
        { x: 126, y: 106 },
        { x: 122, y: 58 },
      ],
      // Upper approach collar
      [
        { x: 54, y: 20 },
        { x: 144, y: 20 },
        { x: 144, y: 48 },
        { x: 54, y: 48 },
      ],
    ],
    teeBox: { x: 78, y: 152, w: 36, h: 12 },
    greenShape: { cx: 106, cy: 25, rx: 18, ry: 8 },
    bunkerShapes: [
      { cx: 98, cy: 114, rx: 11, ry: 7, rot: 0 },
      { cx: 84, cy: 32, rx: 7, ry: 4, rot: -0.25 },
      { cx: 130, cy: 28, rx: 6, ry: 6, rot: 0.2 },
    ],
    waterPolygons: [
      // Central island pond splitting the two fairways!
      [
        { x: 84, y: 60 },
        { x: 112, y: 62 },
        { x: 116, y: 96 },
        { x: 82, y: 98 },
      ],
    ],
    treeSeed: 707,
    waterDrop: { x: 64, y: 118 },
  },

  // HOLE 8: Par 5, 575y (526m) — Monster Par 5 Bunker Gauntlet!
  {
    number: 8,
    label: 'OUT 8',
    par: 5,
    distanceMeters: 526,
    metersPerPx: 3.78,
    tee: { x: 96, y: 160 },
    cup: { x: 92, y: 20 },
    defaultTeeAimDeg: 0,
    wind: { x: 3.0, y: 3.2 },
    windRangeMs: [2.0, 5.2],
    greenSlope: { x: -0.34, y: -0.36 },
    landPolygons: [
      [
        { x: 46, y: 8 },
        { x: 146, y: 8 },
        { x: 158, y: 54 },
        { x: 156, y: 124 },
        { x: 168, y: 177 },
        { x: 24, y: 177 },
        { x: 36, y: 124 },
        { x: 34, y: 54 },
      ],
    ],
    fairwayPolygons: [
      [
        { x: 68, y: 24 },
        { x: 124, y: 24 },
        { x: 128, y: 90 },
        { x: 122, y: 160 },
        { x: 70, y: 160 },
        { x: 64, y: 90 },
      ],
    ],
    teeBox: { x: 80, y: 154, w: 32, h: 11 },
    greenShape: { cx: 92, cy: 21, rx: 15, ry: 7 },
    // Staggered bunker gauntlet!
    bunkerShapes: [
      { cx: 70, cy: 126, rx: 7, ry: 11, rot: -0.2 },
      { cx: 124, cy: 104, rx: 8, ry: 12, rot: 0.15 },
      { cx: 68, cy: 76, rx: 8, ry: 11, rot: -0.15 },
      { cx: 122, cy: 52, rx: 7, ry: 10, rot: 0.25 },
      { cx: 74, cy: 28, rx: 6, ry: 5, rot: -0.4 },
      { cx: 112, cy: 26, rx: 6, ry: 5, rot: 0.4 },
    ],
    waterShapes: [],
    treeSeed: 808,
  },

  // HOLE 9: Par 4, 430y (393m) — Championship "Cape" Closer wrapping around dramatic bay! (DRAW hole!)
  {
    number: 9,
    label: 'OUT 9',
    par: 4,
    distanceMeters: 393,
    metersPerPx: 2.95,
    tee: { x: 136, y: 158 },
    cup: { x: 50, y: 30 },
    defaultTeeAimDeg: -14,
    wind: { x: -4.2, y: -2.4 },
    windRangeMs: [2.5, 5.6],
    greenSlope: { x: -0.48, y: 0.28 },
    landPolygons: [
      [
        { x: 18, y: 12 },
        { x: 118, y: 12 },
        { x: 164, y: 36 },
        { x: 176, y: 94 },
        { x: 176, y: 177 },
        { x: 18, y: 177 },
      ],
    ],
    fairwayPolygons: [
      [
        { x: 40, y: 22 },
        { x: 114, y: 22 },
        { x: 152, y: 48 },
        { x: 156, y: 108 },
        { x: 154, y: 158 },
        { x: 118, y: 158 },
        { x: 118, y: 100 },
        { x: 112, y: 58 },
        { x: 44, y: 52 },
      ],
    ],
    teeBox: { x: 120, y: 152, w: 32, h: 12 },
    greenShape: { cx: 52, cy: 31, rx: 18, ry: 9 },
    bunkerShapes: [
      { cx: 146, cy: 74, rx: 6, ry: 12, rot: 0.1 },
      { cx: 74, cy: 22, rx: 8, ry: 4, rot: 0.2 },
      { cx: 36, cy: 40, rx: 6, ry: 6, rot: -0.3 },
    ],
    waterPolygons: [
      // Huge dramatic coastal bay guarding the entire inside left dogleg!
      [
        { x: 20, y: 56 },
        { x: 96, y: 60 },
        { x: 108, y: 88 },
        { x: 106, y: 144 },
        { x: 88, y: 172 },
        { x: 20, y: 172 },
      ],
    ],
    treeSeed: 909,
    waterDrop: { x: 128, y: 116 },
  },
];

const holeCache = new Map<number, RasterizedHole>();

export function getRasterizedHole(holeNumber: number): RasterizedHole {
  const cached = holeCache.get(holeNumber);
  if (cached) return cached;

  const def = HOLE_DEFS.find((h) => h.number === holeNumber) ?? HOLE_DEFS[0];
  const grid = new Uint8Array(MAP_W * MAP_H);

  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      let code = TERRAIN_CODE.ob;
      if (def.landPolygons) {
        for (const poly of def.landPolygons) {
          if (pointInPolygon(x, y, poly)) {
            code = TERRAIN_CODE.rough;
            break;
          }
        }
      }
      if (code === TERRAIN_CODE.ob && def.landShapes) {
        for (const s of def.landShapes) {
          if (pointInEllipse(x, y, s)) {
            code = TERRAIN_CODE.rough;
            break;
          }
        }
      }

      if (code === TERRAIN_CODE.rough) {
        if (def.fairwayPolygons) {
          for (const poly of def.fairwayPolygons) {
            if (pointInPolygon(x, y, poly)) {
              code = TERRAIN_CODE.fairway;
              break;
            }
          }
        }
        if (code === TERRAIN_CODE.rough && def.fairwayShapes) {
          for (const s of def.fairwayShapes) {
            if (pointInEllipse(x, y, s)) {
              code = TERRAIN_CODE.fairway;
              break;
            }
          }
        }
        if (pointInRect(x, y, def.teeBox)) {
          code = TERRAIN_CODE.tee;
        }
        if (def.waterPolygons) {
          for (const poly of def.waterPolygons) {
            if (pointInPolygon(x, y, poly)) {
              code = TERRAIN_CODE.water;
              break;
            }
          }
        }
        if (def.waterShapes) {
          for (const s of def.waterShapes) {
            if (pointInEllipse(x, y, s)) {
              code = TERRAIN_CODE.water;
              break;
            }
          }
        }
        if (def.bunkerPolygons) {
          for (const poly of def.bunkerPolygons) {
            if (pointInPolygon(x, y, poly)) {
              code = TERRAIN_CODE.bunker;
              break;
            }
          }
        }
        if (def.bunkerShapes) {
          for (const s of def.bunkerShapes) {
            if (pointInEllipse(x, y, s)) {
              code = TERRAIN_CODE.bunker;
              break;
            }
          }
        }
        if (pointInEllipse(x, y, def.greenShape)) {
          code = TERRAIN_CODE.green;
        }
      }
      grid[y * MAP_W + x] = code;
    }
  }

  // Lush scalloped perimeter treeline + lower forest apron
  const rng = mulberry32(def.treeSeed);
  const trees: TreePos[] = [];
  const occupied = new Uint8Array(MAP_W * MAP_H);

  const canPlaceTree = (tx: number, ty: number, minDist = 5, fairwayBuffer = 5): boolean => {
    if (tx < 4 || ty < 4 || tx >= MAP_W - 4 || ty >= MAP_H - 3) return false;
    if (grid[ty * MAP_W + tx] !== TERRAIN_CODE.rough) return false;

    // Keep a clean, playable tree-free Rough collar around fairway, green, tee, bunkers & water!
    for (let dy = -fairwayBuffer; dy <= fairwayBuffer; dy++) {
      for (let dx = -fairwayBuffer; dx <= fairwayBuffer; dx++) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
        const c = grid[ny * MAP_W + nx];
        if (
          c === TERRAIN_CODE.fairway ||
          c === TERRAIN_CODE.green ||
          c === TERRAIN_CODE.tee ||
          c === TERRAIN_CODE.bunker ||
          c === TERRAIN_CODE.water
        ) {
          return false;
        }
      }
    }

    for (let dy = -minDist; dy <= minDist; dy++) {
      for (let dx = -minDist; dx <= minDist; dx++) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (nx >= 0 && ny >= 0 && nx < MAP_W && ny < MAP_H && occupied[ny * MAP_W + nx]) {
          return false;
        }
      }
    }
    return true;
  };

  const addTree = (tx: number, ty: number) => {
    occupied[ty * MAP_W + tx] = 1;
    trees.push({ x: tx, y: ty });
  };

  // Pass 1: Continuous scalloped outer perimeter forest hugging the OB boundary!
  for (let y = 4; y < MAP_H - 3; y += 4) {
    for (let x = 4; x < MAP_W - 4; x += 4) {
      if (grid[y * MAP_W + x] !== TERRAIN_CODE.rough) continue;
      let nearOb = false;
      for (let r = 1; r <= 5 && !nearOb; r++) {
        if (
          (x - r >= 0 && grid[y * MAP_W + (x - r)] === TERRAIN_CODE.ob) ||
          (x + r < MAP_W && grid[y * MAP_W + (x + r)] === TERRAIN_CODE.ob) ||
          (y - r >= 0 && grid[(y - r) * MAP_W + x] === TERRAIN_CODE.ob) ||
          (y + r < MAP_H && grid[(y + r) * MAP_W + x] === TERRAIN_CODE.ob)
        ) {
          nearOb = true;
        }
      }
      if (nearOb) {
        const jx = x + Math.floor((rng() - 0.5) * 3);
        const jy = y + Math.floor((rng() - 0.5) * 3);
        // Perimeter border uses a 3px buffer so scalloped framing stays lush without crowding fairway
        if (canPlaceTree(jx, jy, 4, 3)) {
          addTree(jx, jy);
        }
      }
    }
  }

  // Pass 2: Deep outer woods fill ONLY well outside the playable 6px rough collar!
  for (let y = 6; y < MAP_H - 4; y += 6) {
    for (let x = 6; x < MAP_W - 6; x += 6) {
      const jx = x + Math.floor((rng() - 0.5) * 4);
      const jy = y + Math.floor((rng() - 0.5) * 4);
      const density = jy > 142 ? 0.85 : 0.62;
      if (rng() < density && canPlaceTree(jx, jy, 5, 6)) {
        addTree(jx, jy);
      }
    }
  }

  trees.sort((a, b) => a.y - b.y);

  const result: RasterizedHole = { def, grid, trees };
  holeCache.set(holeNumber, result);
  return result;
}

export function sampleTerrain(hole: RasterizedHole, x: number, y: number): TerrainType {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= MAP_W || iy >= MAP_H) return 'ob';
  return CODE_TO_TERRAIN[hole.grid[iy * MAP_W + ix]];
}

export const METERS_TO_YARDS = 1.09361;

export function metersToYards(meters: number): number {
  return Math.round(meters * METERS_TO_YARDS);
}

export function distanceMeters(hole: RasterizedHole, a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy) * hole.def.metersPerPx;
}
