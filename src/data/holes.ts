export type TerrainType = 'ob' | 'rough' | 'fairway' | 'tee' | 'green' | 'bunker' | 'water';

export const MAP_W = 128;
export const MAP_H = 222;
export const MAP_OFFSET_X = 120;
export const MAP_OFFSET_Y = 16;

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
  /** Constant base wind in m/s (dx = east, dy = south) */
  wind: Vec2;
  /** Green slope vector (m/s^2 acceleration on putting green) */
  greenSlope: Vec2;
  /** Visual & physical terrain shapes in MAP_W x MAP_H pixel space */
  landShapes: readonly EllipseShape[];
  fairwayShapes: readonly EllipseShape[];
  teeBox: RectShape;
  greenShape: EllipseShape;
  bunkerShapes: readonly EllipseShape[];
  waterShapes: readonly EllipseShape[];
  /** Optional explicit tree seed */
  treeSeed: number;
  /** Optional safe drop point if player splashes into water */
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

export const HOLE_DEFS: readonly HoleDef[] = [
  // HOLE 1: Par 4, 320m — Straight classic opener with fairway & greenside bunkers
  {
    number: 1,
    label: 'OUT 1',
    par: 4,
    distanceMeters: 320,
    metersPerPx: 1.95,
    tee: { x: 64, y: 196 },
    cup: { x: 64, y: 34 },
    wind: { x: 1.5, y: 0.4 },
    greenSlope: { x: 0.22, y: 0.08 },
    landShapes: [
      { cx: 64, cy: 196, rx: 46, ry: 26 },
      { cx: 64, cy: 150, rx: 36, ry: 44 },
      { cx: 64, cy: 96, rx: 38, ry: 46 },
      { cx: 64, cy: 44, rx: 40, ry: 30 },
    ],
    fairwayShapes: [
      { cx: 64, cy: 162, rx: 22, ry: 34 },
      { cx: 64, cy: 112, rx: 25, ry: 42 },
      { cx: 64, cy: 64, rx: 24, ry: 28 },
    ],
    teeBox: { x: 48, y: 189, w: 32, h: 14 },
    greenShape: { cx: 64, cy: 36, rx: 16, ry: 11 },
    bunkerShapes: [
      { cx: 40, cy: 118, rx: 7, ry: 11, rot: -0.2 },
      { cx: 88, cy: 94, rx: 7, ry: 10, rot: 0.15 },
      { cx: 48, cy: 46, rx: 8, ry: 5, rot: -0.35 },
      { cx: 81, cy: 38, rx: 6, ry: 8, rot: 0.2 },
    ],
    waterShapes: [],
    treeSeed: 101,
  },

  // HOLE 2: Par 4, 361m — Signature dogleg around central lake (modeled directly on refs/nes-golf-anchor.png!)
  {
    number: 2,
    label: 'OUT 2',
    par: 4,
    distanceMeters: 361,
    metersPerPx: 2.15,
    tee: { x: 40, y: 197 },
    cup: { x: 38, y: 37 },
    wind: { x: 2.0, y: -1.0 },
    greenSlope: { x: -0.26, y: 0.14 },
    landShapes: [
      // Broad lower wooded apron (matches anchor y=170..238)
      { cx: 64, cy: 204, rx: 60, ry: 26 },
      { cx: 56, cy: 174, rx: 48, ry: 28 },
      // Narrow mid-neck curving slightly right
      { cx: 56, cy: 138, rx: 38, ry: 30 },
      // Wide upper belly wrapping the iconic lake & right fairway
      { cx: 54, cy: 94, rx: 52, ry: 46 },
      // Top crown behind green
      { cx: 44, cy: 44, rx: 42, ry: 30 },
    ],
    fairwayShapes: [
      // Lower landing zone above tee box
      { cx: 44, cy: 168, rx: 24, ry: 22 },
      // Mid fairway bending right around the lake
      { cx: 60, cy: 136, rx: 26, ry: 24 },
      { cx: 78, cy: 98, rx: 24, ry: 34 },
      // Upper approach wrapping back left toward the green
      { cx: 68, cy: 58, rx: 26, ry: 24 },
      { cx: 44, cy: 44, rx: 28, ry: 18 },
    ],
    teeBox: { x: 22, y: 190, w: 36, h: 14 },
    greenShape: { cx: 38, cy: 38, rx: 14, ry: 8 },
    bunkerShapes: [
      // Top-left curved greenside bunker (matching anchor)
      { cx: 28, cy: 31, rx: 9, ry: 4, rot: -0.35 },
      // Bottom-right curved greenside bunker (matching anchor)
      { cx: 48, cy: 46, rx: 7, ry: 4, rot: -0.35 },
      // Mid-right fairway bunker (matching anchor)
      { cx: 84, cy: 112, rx: 5, ry: 11, rot: 0.18 },
    ],
    waterShapes: [
      // Iconic large cyan-blue central-left lake (matching anchor silhouette!)
      { cx: 28, cy: 84, rx: 24, ry: 22, rot: -0.2 },
      { cx: 42, cy: 94, rx: 24, ry: 20, rot: 0.15 },
      { cx: 22, cy: 102, rx: 16, ry: 12 },
      { cx: 36, cy: 76, rx: 16, ry: 11 },
    ],
    treeSeed: 202,
    waterDrop: { x: 64, y: 144 },
  },

  // HOLE 3: Par 3, 155m — Water-guarded peninsula green
  {
    number: 3,
    label: 'OUT 3',
    par: 3,
    distanceMeters: 155,
    metersPerPx: 1.15,
    tee: { x: 64, y: 188 },
    cup: { x: 64, y: 54 },
    wind: { x: -3.2, y: 1.2 },
    greenSlope: { x: 0.18, y: 0.25 },
    landShapes: [
      { cx: 64, cy: 186, rx: 44, ry: 26 },
      { cx: 64, cy: 120, rx: 50, ry: 52 },
      { cx: 64, cy: 58, rx: 46, ry: 36 },
    ],
    fairwayShapes: [
      { cx: 64, cy: 170, rx: 22, ry: 14 },
      { cx: 92, cy: 116, rx: 12, ry: 38 }, // bailout walkway on right
      { cx: 64, cy: 62, rx: 24, ry: 22 },
    ],
    teeBox: { x: 48, y: 182, w: 32, h: 13 },
    greenShape: { cx: 64, cy: 56, rx: 17, ry: 13 },
    bunkerShapes: [
      { cx: 44, cy: 48, rx: 6, ry: 9, rot: -0.25 },
      { cx: 83, cy: 64, rx: 6, ry: 8, rot: 0.3 },
    ],
    waterShapes: [
      { cx: 48, cy: 118, rx: 32, ry: 34 },
      { cx: 62, cy: 108, rx: 24, ry: 24 },
      { cx: 42, cy: 86, rx: 18, ry: 16 },
    ],
    treeSeed: 303,
    waterDrop: { x: 64, y: 166 },
  },
];

const holeCache = new Map<number, RasterizedHole>();

export function getRasterizedHole(holeNumber: number): RasterizedHole {
  const cached = holeCache.get(holeNumber);
  if (cached) return cached;

  const def = HOLE_DEFS.find((h) => h.number === holeNumber) ?? HOLE_DEFS[0];
  const grid = new Uint8Array(MAP_W * MAP_H);

  // Layer order: OB -> Rough (land) -> Fairway -> Tee -> Water -> Bunker -> Green
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      let code = TERRAIN_CODE.ob;
      for (const s of def.landShapes) {
        if (pointInEllipse(x, y, s)) {
          code = TERRAIN_CODE.rough;
          break;
        }
      }
      if (code === TERRAIN_CODE.rough) {
        for (const s of def.fairwayShapes) {
          if (pointInEllipse(x, y, s)) {
            code = TERRAIN_CODE.fairway;
            break;
          }
        }
        if (pointInRect(x, y, def.teeBox)) {
          code = TERRAIN_CODE.tee;
        }
        for (const s of def.waterShapes) {
          if (pointInEllipse(x, y, s)) {
            code = TERRAIN_CODE.water;
            break;
          }
        }
        for (const s of def.bunkerShapes) {
          if (pointInEllipse(x, y, s)) {
            code = TERRAIN_CODE.bunker;
            break;
          }
        }
        if (pointInEllipse(x, y, def.greenShape)) {
          code = TERRAIN_CODE.green;
        }
      }
      grid[y * MAP_W + x] = code;
    }
  }

  // Generate organic scalloped pine trees strictly on rough pixels (never covering fairway/water/bunker/tee/green)
  const rng = mulberry32(def.treeSeed);
  const trees: TreePos[] = [];
  const stepY = 7;
  const stepX = 7;
  for (let y = 4; y < MAP_H - 6; y += stepY) {
    for (let x = 4; x < MAP_W - 6; x += stepX) {
      const jx = x + Math.floor((rng() - 0.5) * 4);
      const jy = y + Math.floor((rng() - 0.5) * 4);
      if (jx < 2 || jy < 2 || jx >= MAP_W - 3 || jy >= MAP_H - 3) continue;
      if (grid[jy * MAP_W + jx] !== TERRAIN_CODE.rough) continue;

      // Ensure tree footprint doesn't stomp onto tee box, green, water, or bunker
      let clear = true;
      for (let dy = -3; dy <= 3 && clear; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const nx = jx + dx;
          const ny = jy + dy;
          if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
          const c = grid[ny * MAP_W + nx];
          if (
            c === TERRAIN_CODE.green ||
            c === TERRAIN_CODE.tee ||
            c === TERRAIN_CODE.bunker ||
            c === TERRAIN_CODE.water
          ) {
            clear = false;
            break;
          }
        }
      }
      if (!clear) continue;

      // Higher density near outer edge & lower apron (just like refs/nes-golf-anchor.png!)
      const isEdge =
        grid[Math.max(0, jy - 6) * MAP_W + jx] === TERRAIN_CODE.ob ||
        grid[Math.min(MAP_H - 1, jy + 6) * MAP_W + jx] === TERRAIN_CODE.ob ||
        grid[jy * MAP_W + Math.max(0, jx - 6)] === TERRAIN_CODE.ob ||
        grid[jy * MAP_W + Math.min(MAP_W - 1, jx + 6)] === TERRAIN_CODE.ob;
      const prob = isEdge ? 0.92 : 0.72;
      if (rng() < prob) {
        trees.push({ x: jx, y: jy });
      }
    }
  }

  // Sort trees top-to-bottom for clean painter's overlap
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

export function distanceMeters(hole: RasterizedHole, a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy) * hole.def.metersPerPx;
}
