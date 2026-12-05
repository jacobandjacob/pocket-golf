import { ClubSpec } from '../data/clubs';
import { RasterizedHole, sampleTerrain, TerrainType, Vec2 } from '../data/holes';

export const FIXED_DT = 1 / 60;
const GRAVITY = 19.6; // Snappy arcade NES flight feel (m/s^2)
/** Snappy Hot Shots green roll friction (m/s^2) — crisp ~1.5-2.2s putts instead of a 4.5s crawl */
export const GREEN_FRICTION = 3.4;
/** Scales hole greenSlope vectors proportionally with GREEN_FRICTION for true readable break */
export const GREEN_SLOPE_SCALE = 3.8;

export type StrikeGrade = 'perfect' | 'nice' | 'fast' | 'slow' | 'shank';
export type SpinType = 'none' | 'back' | 'top' | 'draw' | 'fade';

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
  /** Lateral hook/slice + intentional draw/fade spin factor (- = curves left, + = curves right) */
  spin: number;
  /** Selected Ball Striker spin type for this shot */
  shotSpin: SpinType;
  /** True when Backspin/Topspin paired with PERFECT IMPACT! */
  superSpin: boolean;
  inFlight: boolean;
  bounces: number;
  lie: TerrainType;
  lastSafePos: Vec2;
  /** Prevents double-triggering lip-out on adjacent frames */
  lippedOutThisShot: boolean;
  /** Trail points in map pixel coords for subtle arc readability */
  trail: Vec2[];
}

export type PhysicsEvent =
  | { type: 'bounce'; terrain: TerrainType }
  | { type: 'tree_hit' }
  | { type: 'leaf_graze' }
  | { type: 'water' }
  | { type: 'ob' }
  | { type: 'lip_out' }
  | { type: 'holed' }
  | { type: 'stopped'; terrain: TerrainType };

export interface LaunchContext {
  club: ClubSpec;
  power: number; // 0.1..1.0
  accuracy: number; // -1..+1 (0 = dead center sweet spot)
  aimDeg: number; // 0 = north (up on map), +90 = east (right)
  lie: TerrainType;
  hole: RasterizedHole;
  shotSpin: SpinType;
  superSpin: boolean;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
}

export interface StepContext {
  ball: BallState;
  hole: RasterizedHole;
  club: ClubSpec;
  wind: Vec2;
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
    // Hot Shots style loft-scaled wind bite: Topspin pierces wind, Backspin rides it higher!
    const spinWindFactor =
      ctx.ball.shotSpin === 'top' ? 0.72 : ctx.ball.shotSpin === 'back' ? 1.18 : 1.0;
    const loftScale = (0.55 + (ctx.club.loftDeg / 56) * 0.75) * spinWindFactor;
    ctx.ax += ctx.wind.x * 0.52 * loftScale;
    ctx.ay += ctx.wind.y * 0.52 * loftScale;
  },
};

/** Hot Shots auto-scaled putter max distance (5y / 13y / 24y / 38y) so every putt — even 1-foot tap-ins — sits comfortably on the bar */
export function computePutterMaxMeters(distanceMeters: number): number {
  if (distanceMeters <= 3.8) return 5; // PT 5y (delicate tap-in scale!)
  if (distanceMeters <= 9.5) return 12; // PT 13y (short birdie putts)
  if (distanceMeters <= 18.5) return 22; // PT 24y (mid birdie putts)
  return 35; // PT 38y (long lag putts)
}

/** Exact inverse of putting power curve so the Flag Pin on the putting bar matches flat distance 1:1 */
export function computeFlatPuttPower(distanceMeters: number, maxPuttMeters = 20): number {
  const ratio = Math.max(0.02, Math.min(1.0, distanceMeters / maxPuttMeters));
  return Math.pow(ratio, 1 / 1.35);
}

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
    shotSpin: 'none',
    superSpin: false,
    inFlight: false,
    bounces: 0,
    lie: 'tee',
    lastSafePos: { x: tee.x, y: tee.y },
    lippedOutThisShot: false,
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
  strikeGrade: StrikeGrade = 'nice',
  shotSpin: SpinType = 'none',
  puttMaxMeters?: number,
): void {
  const clampedPower = Math.max(0.04, Math.min(1.06, power));
  const clampedAcc = Math.max(-1.0, Math.min(1.0, accuracy));
  const activeSpin: SpinType = club.isPutter ? 'none' : shotSpin;
  const isSuper = !club.isPutter && strikeGrade === 'perfect' && activeSpin !== 'none';

  ball.lastSafePos = { x: ball.x, y: ball.y };
  ball.trail = [{ x: ball.x, y: ball.y }];
  ball.bounces = 0;
  ball.shotSpin = activeSpin;
  ball.superSpin = isSuper;
  ball.lippedOutThisShot = false;
  ball.inFlight = true;

  // Lie multiplier
  let lieMult = 1.0;
  if (ball.lie === 'rough') lieMult = club.roughPenalty;
  else if (ball.lie === 'bunker') lieMult = club.bunkerPenalty;

  // Hot Shots Golf 3-tier Strike Grade + Ball Striker Spin modulation!
  let gradePowerMult = 1.0;
  let loftAdjustDeg = 0;
  let extraAngleDeg = 0;
  if (!club.isPutter) {
    if (strikeGrade === 'perfect') {
      gradePowerMult = 1.05;
    } else if (strikeGrade === 'fast') {
      gradePowerMult = 0.96;
      loftAdjustDeg = -3;
      extraAngleDeg = clampedAcc * 11 * club.curveFactor;
    } else if (strikeGrade === 'slow') {
      gradePowerMult = 0.86;
      loftAdjustDeg = 2;
      extraAngleDeg = clampedAcc * 12 * club.curveFactor;
    } else if (strikeGrade === 'shank') {
      gradePowerMult = 0.58;
      loftAdjustDeg = -5;
      extraAngleDeg = (clampedAcc === 0 ? 1 : Math.sign(clampedAcc)) * 18 * club.curveFactor;
    }

    // Ball Striker spin loft & subtle initial start-line shaping
    if (activeSpin === 'back') {
      loftAdjustDeg += 5;
      gradePowerMult *= 0.96;
    } else if (activeSpin === 'top') {
      loftAdjustDeg -= 4;
      gradePowerMult *= 0.98; // carry slightly lower, big forward roll!
    } else if (activeSpin === 'draw') {
      extraAngleDeg += 4; // starts slightly right, curves back left!
    } else if (activeSpin === 'fade') {
      extraAngleDeg -= 4; // starts slightly left, curves back right!
    }
  }

  const effectivePower = clampedPower * lieMult * gradePowerMult;

  const initialAngleRad = ((aimDeg + extraAngleDeg) * Math.PI) / 180;
  const dirX = Math.sin(initialAngleRad);
  const dirY = -Math.cos(initialAngleRad);

  let vx = 0;
  let vy = 0;
  let vz = 0;
  let spin = strikeGrade === 'perfect' || strikeGrade === 'nice' ? 0 : clampedAcc * club.curveFactor * 1.45;
  if (!club.isPutter) {
    const lieSpinMult = ball.lie === 'rough' ? 0.68 : ball.lie === 'bunker' ? 0.5 : 1.0;
    const shapeAmt = (isSuper ? 1.15 : 0.82) * lieSpinMult;
    if (activeSpin === 'draw') spin -= shapeAmt; // bends left
    else if (activeSpin === 'fade') spin += shapeAmt; // bends right
  }

  if (club.isPutter) {
    const maxPuttM = puttMaxMeters ?? club.maxTotalMeters;
    const targetDist = maxPuttM * Math.pow(effectivePower, 1.35);
    const speed = Math.sqrt(2 * GREEN_FRICTION * Math.max(0.2, targetDist));
    vx = dirX * speed;
    vy = dirY * speed;
    vz = 0;
    spin = 0;
  } else {
    const loftRad = (Math.max(8, club.loftDeg + loftAdjustDeg) * Math.PI) / 180;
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
    shotSpin: activeSpin,
    superSpin: isSuper,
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
  activeWind: Vec2 = hole.def.wind,
): PhysicsEvent[] {
  const events: PhysicsEvent[] = [];
  if (!ball.inFlight) return events;

  const mpp = hole.def.metersPerPx;

  if (ball.z > 0 || ball.vz > 0) {
    // --- AIRBORNE PHASE ---
    const ctx: StepContext = {
      ball,
      hole,
      club,
      wind: activeWind,
      dt,
      ax: 0,
      ay: 0,
      az: -GRAVITY,
    };

    // Magnus hook/slice & Hot Shots Draw/Fade curve perpendicular to current horizontal velocity
    const hSpeed = Math.hypot(ball.vx, ball.vy);
    if (hSpeed > 0.5 && Math.abs(ball.spin) > 0.02) {
      // Right-hand perpendicular of (vx, vy) in screen coords (y down) is (-vy, vx)
      const perpX = -ball.vy / hSpeed;
      const perpY = ball.vx / hSpeed;
      const curveAccel = ball.spin * 10.5;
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

    // Hot Shots fair tree collision:
    // - Escape grace (distFromLaunch > 5px) so trees beside your ball never clothesline recovery shots!
    // - High-loft irons/wedges loft cleanly OVER canopy (z >= 8.5m)!
    // - Tight inner trunk knock (r=1.1px, z<5.5m) vs. forgiving outer foliage graze (r=1.7px, z<8.5m)!
    const distFromLaunchPx = Math.hypot(ball.x - ball.lastSafePos.x, ball.y - ball.lastSafePos.y);
    if (distFromLaunchPx > 5.0 && ball.z > 0.8 && ball.z < 8.5 && ball.bounces === 0) {
      for (const t of hole.trees) {
        const dx = ball.x - t.x;
        const dy = ball.y - t.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 1.21 && ball.z < 5.5) {
          // Solid inner trunk knock
          ball.vx *= 0.38;
          ball.vy *= 0.38;
          ball.vz = Math.min(ball.vz, 1.5);
          ball.bounces++;
          events.push({ type: 'tree_hit' });
          break;
        } else if (d2 < 2.89) {
          // Outer foliage graze: slows ball with leaf rustle without brick-walling it dead!
          ball.vx *= 0.64;
          ball.vy *= 0.64;
          ball.vz *= 0.68;
          ball.bounces++;
          events.push({ type: 'leaf_graze' });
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

      // Realistic turf bite + Hot Shots Backspin / Topspin bounce physics!
      let horizDamp =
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

      if (ball.bounces === 0 && (terrain === 'green' || terrain === 'fairway')) {
        if (ball.shotSpin === 'back') {
          // Backspin bites hard; SUPER BACKSPIN zips backward slightly on landing!
          horizDamp = ball.superSpin ? -0.09 : 0.035;
        } else if (ball.shotSpin === 'top') {
          // Topspin kicks forward for big extra rollout!
          horizDamp *= ball.superSpin ? 1.85 : 1.5;
        }
      }

      ball.bounces++;
      events.push({ type: 'bounce', terrain });
      const clampedDamp = Math.max(-0.15, Math.min(0.75, horizDamp));
      ball.vx *= clampedDamp;
      ball.vy *= clampedDamp;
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
      club,
      wind: activeWind,
      dt,
      ax: 0,
      ay: 0,
      az: 0,
    };

    // Green slope gravity (real break + dying-ball late curl + uphill/downhill speed!)
    if (terrain === 'green') {
      const sx = hole.def.greenSlope.x * GREEN_SLOPE_SCALE;
      const sy = hole.def.greenSlope.y * GREEN_SLOPE_SCALE;
      const curSpeed = Math.hypot(ball.vx, ball.vy);
      if (curSpeed > 0.15) {
        const ux = ball.vx / curSpeed;
        const uy = ball.vy / curSpeed;
        const par = sx * ux + sy * uy;
        const px = sx - par * ux;
        const py = sy - par * uy;
        // Firm putts cut slightly straighter; dying putts curl harder into/away from the cup!
        const crossMult = curSpeed >= 5.5 ? 0.85 : 0.85 + 0.6 * (1 - curSpeed / 5.5);
        ctx.ax += par * ux + px * crossMult;
        ctx.ay += par * uy + py * crossMult;
      } else {
        ctx.ax += sx;
        ctx.ay += sy;
      }
    }

    for (const mod of modifiers) {
      mod.onRollStep?.(ctx);
    }

    ball.vx += ctx.ax * dt;
    ball.vy += ctx.ay * dt;

    // Terrain rolling friction
    const friction =
      terrain === 'green'
        ? GREEN_FRICTION
        : terrain === 'fairway' || terrain === 'tee'
          ? 3.1
          : terrain === 'rough'
            ? 5.6
            : 9.0; // bunker

    const speed = Math.hypot(ball.vx, ball.vy);
    const decel = friction * dt;
    const baseSlopeMag =
      terrain === 'green'
        ? Math.hypot(hole.def.greenSlope.x, hole.def.greenSlope.y) * GREEN_SLOPE_SCALE
        : 0;
    const isStopping = speed <= decel && (terrain !== 'green' || baseSlopeMag < friction);

    if (!isStopping && speed > 0.001) {
      const nextSpeed = Math.max(0, speed - decel);
      const ratio = nextSpeed / speed;
      ball.vx *= ratio;
      ball.vy *= ratio;
      ball.x += (ball.vx * dt) / mpp;
      ball.y += (ball.vy * dt) / mpp;
    }

    // True-scale visual cup capture & Hot Shots LIP-OUT check!
    // Uses perpendicular impact offset (how centered the putt's line is through the cup):
    // - Dead center (offset <= 0.32 map px): drops at good-to-firm pace (<= 5.4 m/s, or <= 6.5 m/s on <3.5m tap-ins!)
    // - Side-door rim (0.32..0.58 map px): drops at dying pace (<= 3.3 m/s), LIPS OUT when hit too hot!
    const rx = ball.x - hole.def.cup.x;
    const ry = ball.y - hole.def.cup.y;
    const distToCupPx = Math.hypot(rx, ry);
    const currentSpeed = isStopping ? 0 : Math.hypot(ball.vx, ball.vy);
    const capturePx = terrain === 'green' ? 0.58 : 0.65;
    if (!ball.lippedOutThisShot && distToCupPx <= capturePx) {
      const impactOffsetPx =
        currentSpeed > 0.05 ? Math.abs(rx * ball.vy - ry * ball.vx) / currentSpeed : distToCupPx;
      const startDistM = Math.hypot(
        ball.lastSafePos.x - hole.def.cup.x,
        ball.lastSafePos.y - hole.def.cup.y,
      ) * mpp;
      const isTapIn = startDistM <= 3.5;
      const deadCenter = impactOffsetPx <= (isTapIn ? 0.38 : 0.32);
      const maxDropSpeed = deadCenter ? (isTapIn ? 6.5 : 5.4) : 3.3;
      if (currentSpeed <= maxDropSpeed) {
        ball.x = hole.def.cup.x;
        ball.y = hole.def.cup.y;
        ball.z = 0;
        ball.vx = 0;
        ball.vy = 0;
        ball.inFlight = false;
        ball.lie = 'green';
        events.push({ type: 'holed' });
        return events;
      } else if (currentSpeed <= 12.5) {
        // Dramatic Hot Shots LIP-OUT! Ball catches the rim too hot, kicks sideways, and rolls past!
        ball.lippedOutThisShot = true;
        const sideSign = rx * ball.vy - ry * ball.vx >= 0 ? 1 : -1;
        const kickAngle = sideSign * 0.52;
        const cos = Math.cos(kickAngle);
        const sin = Math.sin(kickAngle);
        const nvx = (ball.vx * cos - ball.vy * sin) * 0.58;
        const nvy = (ball.vx * sin + ball.vy * cos) * 0.58;
        ball.vx = nvx;
        ball.vy = nvy;
        events.push({ type: 'lip_out' });
      }
    }

    if (isStopping) {
      ball.vx = 0;
      ball.vy = 0;
      ball.inFlight = false;
      events.push({ type: 'stopped', terrain });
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
