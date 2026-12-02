export type TerrainType = 'ob' | 'rough' | 'fairway' | 'tee' | 'green' | 'bunker' | 'water';

export const MAP_W = 128;
export const MAP_H = 224;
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
  /** Optional initial default tee aim offset (deg) so tee shot aims cleanly down fairway */
  defaultTeeAimDeg?: number;
  /** Constant base wind in m/s (dx = east, dy = south) */
  wind: Vec2;
  /** Green slope vector (m/s^2 acceleration on putting green) */
  greenSlope: Vec2;
  /** Visual & physical terrain shapes in MAP_W x MAP_H pixel space */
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

export const HOLE_DEFS: readonly HoleDef[] = [
  // HOLE 1: Par 4, 320m — Straight classic opener with organic wooded border & bunkers
  {
    number: 1,
    label: 'OUT 1',
    par: 4,
    distanceMeters: 320,
    metersPerPx: 1.95,
    tee: { x: 64, y: 196 },
    cup: { x: 64, y: 34 },
    defaultTeeAimDeg: 0,
    wind: { x: 1.2, y: 0.3 },
    greenSlope: { x: 0.14, y: 0.06 },
    landPolygons: [
      [
        { x: 28, y: 20 },
        { x: 52, y: 10 },
        { x: 80, y: 12 },
        { x: 102, y: 26 },
        { x: 108, y: 58 },
        { x: 104, y: 96 },
        { x: 108, y: 140 },
        { x: 118, y: 184 },
        { x: 124, y: 223 },
        { x: 6, y: 223 },
        { x: 12, y: 184 },
        { x: 22, y: 142 },
        { x: 20, y: 96 },
        { x: 24, y: 54 },
      ],
    ],
    fairwayPolygons: [
      [
        { x: 42, y: 42 },
        { x: 86, y: 42 },
        { x: 90, y: 94 },
        { x: 86, y: 148 },
        { x: 84, y: 196 },
        { x: 44, y: 196 },
        { x: 42, y: 146 },
        { x: 38, y: 96 },
      ],
    ],
    teeBox: { x: 48, y: 189, w: 32, h: 14 },
    greenShape: { cx: 64, cy: 36, rx: 16, ry: 10 },
    bunkerShapes: [
      { cx: 39, cy: 114, rx: 6, ry: 10, rot: -0.18 },
      { cx: 89, cy: 92, rx: 6, ry: 10, rot: 0.15 },
      { cx: 48, cy: 46, rx: 7, ry: 4, rot: -0.35 },
      { cx: 81, cy: 39, rx: 5, ry: 7, rot: 0.2 },
    ],
    waterShapes: [],
    treeSeed: 101,
  },

  // HOLE 2: Par 4, 361m — Signature dogleg around central lake (sculpted directly from refs/nes-golf-anchor.png!)
  {
    number: 2,
    label: 'OUT 2',
    par: 4,
    distanceMeters: 361,
    metersPerPx: 2.15,
    tee: { x: 42, y: 199 },
    cup: { x: 39, y: 39 },
    defaultTeeAimDeg: 22, // Aims cleanly down right-side fairway past the lake!
    wind: { x: 2.0, y: -1.0 },
    greenSlope: { x: -0.18, y: 0.1 },
    // Organic continuous silhouette matching refs/nes-golf-anchor.png (broad forested lower-right down to y=223!)
    landPolygons: [
      [
        { x: 24, y: 20 },
        { x: 44, y: 15 },
        { x: 68, y: 20 },
        { x: 86, y: 34 },
        { x: 98, y: 56 },
        { x: 106, y: 82 },
        { x: 107, y: 108 },
        { x: 98, y: 134 },
        { x: 90, y: 156 },
        { x: 96, y: 174 },
        { x: 116, y: 186 },
        { x: 126, y: 202 },
        { x: 126, y: 223 },
        { x: 2, y: 223 },
        { x: 2, y: 186 },
        { x: 10, y: 162 },
        { x: 24, y: 146 },
        { x: 22, y: 128 },
        { x: 8, y: 112 },
        { x: 2, y: 86 },
        { x: 2, y: 54 },
        { x: 10, y: 32 },
      ],
    ],
    // Smooth continuous dogleg fairway hugging right side of lake up to crown (clear chute out of tee!)
    fairwayPolygons: [
      [
        { x: 24, y: 32 },
        { x: 64, y: 28 },
        { x: 86, y: 48 },
        { x: 96, y: 80 },
        { x: 96, y: 116 },
        { x: 84, y: 148 },
        { x: 76, y: 174 },
        { x: 62, y: 196 },
        { x: 24, y: 196 },
        { x: 28, y: 158 },
        { x: 36, y: 134 },
        { x: 58, y: 116 },
        { x: 64, y: 82 },
        { x: 46, y: 56 },
        { x: 22, y: 48 },
      ],
    ],
    teeBox: { x: 22, y: 192, w: 38, h: 15 },
    greenShape: { cx: 39, cy: 39, rx: 14, ry: 7 },
    // Curved greenside bunkers + angled crescent mid-right bunker matching refs/nes-golf-anchor.png
    bunkerPolygons: [
      // Top-left curved greenside bunker
      [
        { x: 21, y: 36 },
        { x: 26, y: 30 },
        { x: 37, y: 28 },
        { x: 38, y: 32 },
        { x: 30, y: 35 },
        { x: 24, y: 39 },
      ],
      // Bottom-right curved greenside bunker
      [
        { x: 40, y: 49 },
        { x: 47, y: 46 },
        { x: 52, y: 42 },
        { x: 55, y: 45 },
        { x: 49, y: 51 },
        { x: 42, y: 52 },
      ],
      // Mid-right angled crescent fairway bunker (matching anchor!)
      [
        { x: 86, y: 100 },
        { x: 91, y: 106 },
        { x: 89, y: 120 },
        { x: 82, y: 124 },
        { x: 78, y: 120 },
        { x: 83, y: 111 },
      ],
    ],
    // Sweeping iconic NES Golf Hole 2 central-left lake (diagonal eastern shoreline!)
    waterPolygons: [
      [
        { x: 6, y: 56 },
        { x: 16, y: 54 },
        { x: 24, y: 62 },
        { x: 38, y: 64 },
        { x: 52, y: 74 },
        { x: 63, y: 88 },
        { x: 64, y: 100 },
        { x: 54, y: 110 },
        { x: 36, y: 120 },
        { x: 24, y: 118 },
        { x: 14, y: 108 },
        { x: 6, y: 98 },
        { x: 3, y: 76 },
      ],
    ],
    treeSeed: 202,
    waterDrop: { x: 68, y: 142 },
  },

  // HOLE 3: Par 3, 155m — Water-guarded peninsula green
  {
    number: 3,
    label: 'OUT 3',
    par: 3,
    distanceMeters: 155,
    metersPerPx: 1.15,
    tee: { x: 64, y: 192 },
    cup: { x: 64, y: 52 },
    defaultTeeAimDeg: 0,
    wind: { x: -2.4, y: 0.8 },
    greenSlope: { x: 0.14, y: 0.18 },
    landPolygons: [
      [
        { x: 28, y: 24 },
        { x: 64, y: 16 },
        { x: 100, y: 26 },
        { x: 112, y: 64 },
        { x: 112, y: 124 },
        { x: 118, y: 176 },
        { x: 124, y: 223 },
        { x: 8, y: 223 },
        { x: 14, y: 176 },
        { x: 16, y: 118 },
        { x: 18, y: 62 },
      ],
    ],
    fairwayPolygons: [
      [
        { x: 40, y: 42 },
        { x: 92, y: 42 },
        { x: 100, y: 92 },
        { x: 100, y: 156 },
        { x: 88, y: 190 },
        { x: 40, y: 190 },
        { x: 40, y: 156 },
        { x: 80, y: 148 },
        { x: 82, y: 96 },
        { x: 38, y: 76 },
      ],
    ],
    teeBox: { x: 48, y: 185, w: 32, h: 14 },
    greenShape: { cx: 64, cy: 54, rx: 17, ry: 12 },
    bunkerShapes: [
      { cx: 43, cy: 48, rx: 5, ry: 9, rot: -0.25 },
      { cx: 84, cy: 62, rx: 5, ry: 8, rot: 0.3 },
    ],
    waterPolygons: [
      [
        { x: 22, y: 84 },
        { x: 54, y: 80 },
        { x: 76, y: 94 },
        { x: 78, y: 128 },
        { x: 66, y: 150 },
        { x: 32, y: 152 },
        { x: 20, y: 124 },
      ],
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

  // Generate lush scalloped NES perimeter treeline + dense lower forest
  const rng = mulberry32(def.treeSeed);
  const trees: TreePos[] = [];
  const occupied = new Uint8Array(MAP_W * MAP_H);

  const canPlaceTree = (tx: number, ty: number, minDist = 5): boolean => {
    if (tx < 3 || ty < 4 || tx >= MAP_W - 4 || ty >= MAP_H - 3) return false;
    if (grid[ty * MAP_W + tx] !== TERRAIN_CODE.rough) return false;

    // Never stomp onto tee box, green, water, or bunker
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
        const c = grid[ny * MAP_W + nx];
        if (
          c === TERRAIN_CODE.green ||
          c === TERRAIN_CODE.tee ||
          c === TERRAIN_CODE.bunker ||
          c === TERRAIN_CODE.water
        ) {
          return false;
        }
      }
    }

    // Avoid exact overlapping clones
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

  // Pass 1: Continuous scalloped perimeter treeline hugging every OB boundary pixel!
  for (let y = 4; y < MAP_H - 3; y += 4) {
    for (let x = 3; x < MAP_W - 4; x += 4) {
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
        if (canPlaceTree(jx, jy, 4)) {
          addTree(jx, jy);
        }
      }
    }
  }

  // Pass 2: Dense wooded rough interior (especially lush across bottom apron y > 165!)
  for (let y = 6; y < MAP_H - 4; y += 6) {
    for (let x = 5; x < MAP_W - 5; x += 6) {
      const jx = x + Math.floor((rng() - 0.5) * 4);
      const jy = y + Math.floor((rng() - 0.5) * 4);
      const density = jy > 165 ? 0.92 : 0.72;
      if (rng() < density && canPlaceTree(jx, jy, 5)) {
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

export function distanceMeters(hole: RasterizedHole, a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy) * hole.def.metersPerPx;
}
