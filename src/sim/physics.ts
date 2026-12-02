import { ClubSpec } from '../data/clubs';
import { RasterizedHole, sampleTerrain, TerrainType, Vec2 } from '../data/holes';

export const FIXED_DT = 1 / 60;
const GRAVITY = 19.6; // Snappy arcade NES flight feel (m/s^2)

export interface BallState {
  /** Map pixel position */
  x: number;
  y: number;
  /** Altitude in meters */
  z: number;
  /** Velocity in meters/second (x=east, y=south, z=up) */
  vx: number;
  vy: number;
  vz: number;
  /** Lateral hook/slice spin factor (-1 = strong hook left, +1 = strong slice right) */
  spin: number;
  inFlight: boolean;
  bounces: number;
  lie: TerrainType;
  lastSafePos: Vec2;
  /** Trail points in map pixel coords for subtle arc readability */
  trail: Vec2[];
}

export type PhysicsEvent =
  | { type: 'bounce'; terrain: TerrainType }
  | { type: 'tree_hit' }
  | { type: 'water' }
  | { type: 'ob' }
  | { type: 'holed' }
  | { type: 'stopped'; terrain: TerrainType };

export interface LaunchContext {
  club: ClubSpec;
  power: number; // 0.1..1.0
  accuracy: number; // -1..+1 (0 = dead center sweet spot)
  aimDeg: number; // 0 = north (up on map), +90 = east (right)
  lie: TerrainType;
  hole: RasterizedHole;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
}

export interface StepContext {
  ball: BallState;
  hole: RasterizedHole;
  dt: number;
  ax: number;
  ay: number;
  az: number;
}

/**
 * Weird-Ready v2 Extension Seam:
 * Drop custom ShotModifiers here later (moon gravity, portal bunkers, wind gusts,
 * magnetic cups, bouncy rocks) without changing core physics or UI!
 */
export interface ShotModifier {
  id: string;
  onLaunch?(ctx: LaunchContext): void;
  onAirStep?(ctx: StepContext): void;
  onRollStep?(ctx: StepContext): void;
}

export const defaultWindModifier: ShotModifier = {
  id: 'standard-wind',
  onAirStep(ctx) {
    // Wind pushes ball laterally proportional to altitude/hang time
    ctx.ax += ctx.hole.def.wind.x * 0.42;
    ctx.ay += ctx.hole.def.wind.y * 0.42;
  },
};

export function createInitialBall(hole: RasterizedHole): BallState {
  const { tee } = hole.def;
  return {
    x: tee.x,
    y: tee.y,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    spin: 0,
    inFlight: false,
    bounces: 0,
    lie: 'tee',
    lastSafePos: { x: tee.x, y: tee.y },
    trail: [],
  };
}

export function launchBall(
  ball: BallState,
  hole: RasterizedHole,
  club: ClubSpec,
  power: number,
  accuracy: number,
  aimDeg: number,
  modifiers: readonly ShotModifier[] = [defaultWindModifier],
): void {
  const clampedPower = Math.max(0.1, Math.min(1.0, power));
  const clampedAcc = Math.max(-1.0, Math.min(1.0, accuracy));

  ball.lastSafePos = { x: ball.x, y: ball.y };
  ball.trail = [{ x: ball.x, y: ball.y }];
  ball.bounces = 0;
  ball.inFlight = true;

  // Lie multiplier
  let lieMult = 1.0;
  if (ball.lie === 'rough') lieMult = club.roughPenalty;
  else if (ball.lie === 'bunker') lieMult = club.bunkerPenalty;

  // Slight power penalty if snap accuracy is way off
  const accPowerPenalty = 1.0 - Math.abs(clampedAcc) * 0.12;
  const effectivePower = clampedPower * lieMult * accPowerPenalty;

  // Aim direction in map coords: 0 deg = up (0, -1), +90 deg = right (+1, 0)
  // Slight initial push/pull angle from accuracy
  const initialAngleRad = ((aimDeg + clampedAcc * 6 * club.curveFactor) * Math.PI) / 180;
  const dirX = Math.sin(initialAngleRad);
  const dirY = -Math.cos(initialAngleRad);

  let vx = 0;
  let vy = 0;
  let vz = 0;
  let spin = clampedAcc * club.curveFactor;

  if (club.isPutter) {
    // Ground-only putt calibrated intuitively: power^1.35 * maxTotalMeters on flat green (friction = 0.95)
    // v^2 / (2 * friction) = dist => v = sqrt(2 * 0.95 * dist)
    const targetDist = club.maxTotalMeters * Math.pow(effectivePower, 1.35);
    const speed = Math.sqrt(2 * 0.95 * Math.max(0.4, targetDist));
    vx = dirX * speed;
    vy = dirY * speed;
    vz = 0;
    spin = 0;
  } else {
    // Ballistic carry: R = (v^2 * sin(2*theta)) / g => v = sqrt(R * g / sin(2*theta))
    const loftRad = (club.loftDeg * Math.PI) / 180;
    const targetCarry = club.carryMeters * effectivePower;
    const sin2 = Math.max(0.22, Math.sin(2 * loftRad));
    const speed = Math.sqrt((targetCarry * GRAVITY) / sin2);
    const horizSpeed = speed * Math.cos(loftRad);
    vx = dirX * horizSpeed;
    vy = dirY * horizSpeed;
    vz = speed * Math.sin(loftRad);
  }

  const ctx: LaunchContext = {
    club,
    power: clampedPower,
    accuracy: clampedAcc,
    aimDeg,
    lie: ball.lie,
    hole,
    vx,
    vy,
    vz,
    spin,
  };
  for (const mod of modifiers) {
    mod.onLaunch?.(ctx);
  }

  ball.vx = ctx.vx;
  ball.vy = ctx.vy;
  ball.vz = ctx.vz;
  ball.spin = ctx.spin;
  ball.z = club.isPutter ? 0 : 0.05;
}

export function stepBallPhysics(
  ball: BallState,
  hole: RasterizedHole,
  club: ClubSpec,
  modifiers: readonly ShotModifier[] = [defaultWindModifier],
  dt = FIXED_DT,
): PhysicsEvent[] {
  const events: PhysicsEvent[] = [];
  if (!ball.inFlight) return events;

  const mpp = hole.def.metersPerPx;

  if (ball.z > 0 || ball.vz > 0) {
    // --- AIRBORNE PHASE ---
    const ctx: StepContext = {
      ball,
      hole,
      dt,
      ax: 0,
      ay: 0,
      az: -GRAVITY,
    };

    // Magnus hook/slice curve perpendicular to current horizontal velocity
    const hSpeed = Math.hypot(ball.vx, ball.vy);
    if (hSpeed > 0.5 && Math.abs(ball.spin) > 0.02) {
      // Right-hand perpendicular of (vx, vy) in screen coords (y down) is (-vy, vx)
      const perpX = -ball.vy / hSpeed;
      const perpY = ball.vx / hSpeed;
      const curveAccel = ball.spin * 4.8;
      ctx.ax += perpX * curveAccel;
      ctx.ay += perpY * curveAccel;
    }

    for (const mod of modifiers) {
      mod.onAirStep?.(ctx);
    }

    ball.vx += ctx.ax * dt;
    ball.vy += ctx.ay * dt;
    ball.vz += ctx.az * dt;

    ball.x += (ball.vx * dt) / mpp;
    ball.y += (ball.vy * dt) / mpp;
    ball.z += ball.vz * dt;

    // Tree canopy collision check (low flight hitting tree trunks/crowns)
    if (ball.z > 0.8 && ball.z < 11 && ball.bounces === 0) {
      for (const t of hole.trees) {
        const dx = ball.x - t.x;
        const dy = ball.y - t.y;
        if (dx * dx + dy * dy < 6.25) {
          ball.vx *= 0.25;
          ball.vy *= 0.25;
          ball.vz = Math.min(ball.vz, 1.5);
          ball.bounces++;
          events.push({ type: 'tree_hit' });
          break;
        }
      }
    }

    // Ground contact
    if (ball.z <= 0) {
      ball.z = 0;
      const terrain = sampleTerrain(hole, ball.x, ball.y);
      ball.lie = terrain;

      if (terrain === 'water') {
        ball.inFlight = false;
        ball.vx = 0;
        ball.vy = 0;
        ball.vz = 0;
        events.push({ type: 'water' });
        return events;
      }
      if (terrain === 'ob') {
        ball.inFlight = false;
        ball.vx = 0;
        ball.vy = 0;
        ball.vz = 0;
        events.push({ type: 'ob' });
        return events;
      }

      const restitution =
        terrain === 'bunker'
          ? 0.05
          : terrain === 'rough'
            ? 0.16
            : terrain === 'green'
              ? 0.22
              : 0.30;

      // Realistic turf bite on first landing (driver ~20-30m roll, wedges stop fast, sand plugs!)
      // Subsequent small hops preserve ~68% of rolling speed.
      const horizDamp =
        ball.bounces === 0
          ? terrain === 'bunker'
            ? 0.04
            : terrain === 'rough'
              ? 0.10
              : terrain === 'green'
                ? 0.12 + club.rollFactor * 0.22
                : 0.16 + club.rollFactor * 0.36
          : terrain === 'bunker'
            ? 0.25
            : 0.68;

      ball.bounces++;
      events.push({ type: 'bounce', terrain });
      ball.vx *= Math.min(0.75, horizDamp);
      ball.vy *= Math.min(0.75, horizDamp);
      ball.spin *= 0.3;

      const nextVz = -ball.vz * restitution;
      ball.vz = nextVz > 1.2 ? nextVz : 0;
    }
  } else {
    // --- ROLLING PHASE ---
    const terrain = sampleTerrain(hole, ball.x, ball.y);
    ball.lie = terrain;

    if (terrain === 'water') {
      ball.inFlight = false;
      ball.vx = 0;
      ball.vy = 0;
      events.push({ type: 'water' });
      return events;
    }
    if (terrain === 'ob') {
      ball.inFlight = false;
      ball.vx = 0;
      ball.vy = 0;
      events.push({ type: 'ob' });
      return events;
    }

    const ctx: StepContext = {
      ball,
      hole,
      dt,
      ax: 0,
      ay: 0,
      az: 0,
    };

    // Green slope gravity
    if (terrain === 'green') {
      ctx.ax += hole.def.greenSlope.x;
      ctx.ay += hole.def.greenSlope.y;
    }

    for (const mod of modifiers) {
      mod.onRollStep?.(ctx);
    }

    ball.vx += ctx.ax * dt;
    ball.vy += ctx.ay * dt;

    // Terrain rolling friction
    const friction =
      terrain === 'green'
        ? 0.95
        : terrain === 'fairway' || terrain === 'tee'
          ? 3.1
          : terrain === 'rough'
            ? 5.6
            : 9.0; // bunker

    const speed = Math.hypot(ball.vx, ball.vy);
    const decel = friction * dt;
    if (speed <= decel && (terrain !== 'green' || Math.hypot(ctx.ax, ctx.ay) < friction)) {
      ball.vx = 0;
      ball.vy = 0;
      ball.inFlight = false;
      events.push({ type: 'stopped', terrain });
      return events;
    } else if (speed > 0.001) {
      const nextSpeed = Math.max(0, speed - decel);
      const ratio = nextSpeed / speed;
      ball.vx *= ratio;
      ball.vy *= ratio;
    }

    ball.x += (ball.vx * dt) / mpp;
    ball.y += (ball.vy * dt) / mpp;

    // Cup capture check!
    const distToCupMeters = Math.hypot(ball.x - hole.def.cup.x, ball.y - hole.def.cup.y) * mpp;
    const currentSpeed = Math.hypot(ball.vx, ball.vy);
    const captureRadius = terrain === 'green' ? 0.85 : 0.55;
    if (distToCupMeters <= captureRadius && currentSpeed <= 4.4) {
      ball.x = hole.def.cup.x;
      ball.y = hole.def.cup.y;
      ball.z = 0;
      ball.vx = 0;
      ball.vy = 0;
      ball.inFlight = false;
      ball.lie = 'green';
      events.push({ type: 'holed' });
      return events;
    }
  }

  // Record crisp breadcrumb trail every few pixels
  const last = ball.trail[ball.trail.length - 1];
  if (!last || Math.hypot(ball.x - last.x, ball.y - last.y) >= 3) {
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 60) ball.trail.shift();
  }

  return events;
}
