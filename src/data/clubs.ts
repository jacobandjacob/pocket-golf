export type ClubId = '1W' | '3W' | '5I' | '7I' | '9I' | 'PW' | 'SW' | 'PT';

export interface ClubSpec {
  id: ClubId;
  name: string;
  carryMeters: number;
  maxTotalMeters: number;
  loftDeg: number;
  rollFactor: number;
  /** Multiplier applied in rough */
  roughPenalty: number;
  /** Multiplier applied in sand bunker */
  bunkerPenalty: number;
  /** Sensitivity to hook/slice accuracy error */
  curveFactor: number;
  isPutter?: boolean;
}

export const CLUBS: readonly ClubSpec[] = [
  {
    id: '1W',
    name: '1 WOOD',
    carryMeters: 215,
    maxTotalMeters: 245,
    loftDeg: 14,
    rollFactor: 0.24,
    roughPenalty: 0.65,
    bunkerPenalty: 0.45,
    curveFactor: 1.25,
  },
  {
    id: '3W',
    name: '3 WOOD',
    carryMeters: 185,
    maxTotalMeters: 210,
    loftDeg: 18,
    rollFactor: 0.2,
    roughPenalty: 0.72,
    bunkerPenalty: 0.5,
    curveFactor: 1.1,
  },
  {
    id: '5I',
    name: '5 IRON',
    carryMeters: 150,
    maxTotalMeters: 168,
    loftDeg: 27,
    rollFactor: 0.14,
    roughPenalty: 0.82,
    bunkerPenalty: 0.58,
    curveFactor: 0.95,
  },
  {
    id: '7I',
    name: '7 IRON',
    carryMeters: 125,
    maxTotalMeters: 138,
    loftDeg: 34,
    rollFactor: 0.11,
    roughPenalty: 0.86,
    bunkerPenalty: 0.65,
    curveFactor: 0.85,
  },
  {
    id: '9I',
    name: '9 IRON',
    carryMeters: 100,
    maxTotalMeters: 109,
    loftDeg: 42,
    rollFactor: 0.09,
    roughPenalty: 0.9,
    bunkerPenalty: 0.72,
    curveFactor: 0.75,
  },
  {
    id: 'PW',
    name: 'P WEDGE',
    carryMeters: 75,
    maxTotalMeters: 81,
    loftDeg: 48,
    rollFactor: 0.07,
    roughPenalty: 0.93,
    bunkerPenalty: 0.82,
    curveFactor: 0.65,
  },
  {
    id: 'SW',
    name: 'S WEDGE',
    carryMeters: 50,
    maxTotalMeters: 54,
    loftDeg: 56,
    rollFactor: 0.05,
    roughPenalty: 0.96,
    bunkerPenalty: 0.9,
    curveFactor: 0.55,
  },
  {
    id: 'PT',
    name: 'PUTTER',
    carryMeters: 0,
    maxTotalMeters: 28,
    loftDeg: 0,
    rollFactor: 1.0,
    roughPenalty: 0.4,
    bunkerPenalty: 0.25,
    curveFactor: 0.15,
    isPutter: true,
  },
];

export function getClubById(id: ClubId): ClubSpec {
  return CLUBS.find((c) => c.id === id) ?? CLUBS[0];
}

export function recommendClub(distanceMeters: number, lie: string): ClubId {
  if (lie === 'green') return 'PT';
  if (lie === 'bunker' && distanceMeters < 65) return 'SW';
  for (let i = CLUBS.length - 2; i >= 0; i--) {
    if (CLUBS[i].maxTotalMeters >= distanceMeters) {
      return CLUBS[i].id;
    }
  }
  return '1W';
}
