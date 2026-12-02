import { NesAudio } from '../audio/nesAudio';
import { ClubId, CLUBS, getClubById, recommendClub } from '../data/clubs';
import {
  distanceMeters,
  getRasterizedHole,
  HOLE_DEFS,
  MAP_H,
  MAP_OFFSET_X,
  MAP_OFFSET_Y,
  MAP_W,
  RasterizedHole,
  sampleTerrain,
} from '../data/holes';
import {
  AIM_LEFT_BOX,
  AIM_RIGHT_BOX,
  DIVIDER_Y,
  METER_SWEET_LEFT,
  METER_SWEET_RIGHT,
  METER_TICKS,
  MeterPhase,
  renderFrame,
  RenderState,
} from '../render/courseRenderer';
import { SwingFrame } from '../render/golferSprites';
import { PixelBuffer } from '../render/pixelBuffer';
import {
  BallState,
  createInitialBall,
  defaultWindModifier,
  FIXED_DT,
  launchBall,
  ShotModifier,
  stepBallPhysics,
} from '../sim/physics';

export interface PublicGolfState {
  mode: 'play' | 'contact-sheet' | 'scorecard';
  holeNumber: number;
  par: number;
  stroke: number;
  totalScore: number;
  clubId: ClubId;
  aimDeg: number;
  lie: string;
  isPuttingView: boolean;
  isHoled: boolean;
  inFlight: boolean;
  meterPhase: MeterPhase;
  meterTick: number;
  golferFrame: SwingFrame;
  ballX: number;
  ballY: number;
  ballZ: number;
  distanceToCupMeters: number;
  bannerText: string | null;
  holeScores: (number | null)[];
  muted: boolean;
}

export class GolfEngine {
  readonly fb = new PixelBuffer();
  readonly audio = new NesAudio();
  readonly modifiers: ShotModifier[] = [defaultWindModifier];

  mode: 'play' | 'contact-sheet' | 'scorecard' = 'play';
  holeIndex = 0;
  hole: RasterizedHole = getRasterizedHole(1);
  ball: BallState = createInitialBall(this.hole);
  clubId: ClubId = '1W';
  aimDeg = 0;

  stroke = 0;
  totalScore = 0;
  totalParSoFar = 0;
  holeScores: (number | null)[] = HOLE_DEFS.map(() => null);

  meterPhase: MeterPhase = 'idle';
  meterPos = METER_SWEET_LEFT;
  meterVel = 0;
  lockedPowerTick: number | null = null;
  lockedAccTick: number | null = null;
  /** Grace window (sec) after hitting 100% apex so a slightly-late Tap 2 never misfires as Tap 3 */
  apexGraceTimer = 0;
  /** Last real-time pointer/key tap timestamp (ms) to prevent accidental multi-fire bounce */
  private lastTapMs = 0;

  // 7-frame swing animation state (0:Addr, 1:Take, 2:Back, 3:Coil, 4:Impact, 5:Follow, 6:Admire!)
  golferFrame: SwingFrame = 0;
  postImpactTimer = 0;
  skyBallProgress = 0;

  bannerText: string | null = null;
  bannerSubtext: string | null = null;
  bannerTimer = 0;
  pendingNextHole = false;

  debugRegions = false;
  frameCount = 0;
  private lastEmittedFlightMeters = -1;
  private onUiUpdate?: (state: PublicGolfState) => void;

  constructor(onUiUpdate?: (state: PublicGolfState) => void) {
    this.onUiUpdate = onUiUpdate;
    this.loadHole(1, false);
    this.applyUrlParams();
  }

  private applyUrlParams(): void {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);

    if (params.get('debug') === 'regions') {
      this.debugRegions = true;
    }

    if (params.get('mode') === 'contact-sheet') {
      this.mode = 'contact-sheet';
      this.emitUi();
      return;
    }

    const holeParam = params.get('hole');
    if (holeParam) {
      const num = parseInt(holeParam, 10);
      if (num >= 1 && num <= HOLE_DEFS.length) {
        this.loadHole(num, false);
      }
    }

    const stateParam = params.get('state');
    if (stateParam === 'tee') {
      this.ball = createInitialBall(this.hole);
      this.stroke = 0;
      this.clubId = this.hole.def.par === 3 ? '5I' : '1W';
      this.aimDeg = this.hole.def.defaultTeeAimDeg ?? this.computeAimToCup();
      this.meterPhase = 'idle';
      this.golferFrame = 0;
      this.skyBallProgress = 0;
      this.bannerText = null;
      this.bannerSubtext = null;
    } else if (stateParam === 'flight') {
      this.ball = createInitialBall(this.hole);
      this.stroke = 1;
      this.clubId = '1W';
      this.aimDeg = 20;
      launchBall(this.ball, this.hole, getClubById('1W'), 0.88, 0.0, 20, this.modifiers);
      this.golferFrame = 4;
      this.postImpactTimer = 0.01;
      this.meterPhase = 'locked';
      this.lockedPowerTick = 2;
      this.lockedAccTick = METER_SWEET_LEFT;
      this.step(42);
    } else if (stateParam === 'bunker') {
      let bx = 135;
      let by = 92;
      if (this.hole.def.bunkerPolygons && this.hole.def.bunkerPolygons.length > 0) {
        const poly = this.hole.def.bunkerPolygons[this.hole.def.bunkerPolygons.length - 1];
        bx = Math.round(poly.reduce((s, p) => s + p.x, 0) / poly.length);
        by = Math.round(poly.reduce((s, p) => s + p.y, 0) / poly.length);
      } else if (this.hole.def.bunkerShapes && this.hole.def.bunkerShapes.length > 0) {
        const b = this.hole.def.bunkerShapes[0];
        bx = b.cx;
        by = b.cy;
      }
      this.ball = createInitialBall(this.hole);
      this.ball.x = bx;
      this.ball.y = by;
      this.ball.lie = 'bunker';
      this.stroke = 1;
      this.clubId = 'SW';
      this.aimTowardsCup();
    } else if (stateParam === 'green') {
      this.ball = createInitialBall(this.hole);
      this.ball.x = this.hole.def.cup.x + 3;
      this.ball.y = this.hole.def.cup.y + 3;
      this.ball.lie = 'green';
      this.stroke = 2;
      this.clubId = 'PT';
      this.aimTowardsCup();
    } else if (stateParam === 'holed') {
      this.ball = createInitialBall(this.hole);
      this.ball.x = this.hole.def.cup.x;
      this.ball.y = this.hole.def.cup.y;
      this.ball.lie = 'green';
      this.stroke = Math.max(1, this.hole.def.par - 1);
      this.clubId = 'PT';
      this.pendingNextHole = true;
      this.golferFrame = 6;
      this.bannerText = 'BIRDIE!';
      this.bannerSubtext = 'TAP FOR NEXT HOLE';
      this.bannerTimer = 0;
    } else if (stateParam === 'scorecard') {
      this.holeScores = [4, 3, 3];
      this.totalScore = 10;
      this.totalParSoFar = HOLE_DEFS.reduce((acc, h) => acc + h.par, 0);
      this.mode = 'scorecard';
    }

    this.emitUi();
  }

  loadHole(holeNumber: number, showBanner = true): void {
    const idx = Math.max(0, Math.min(HOLE_DEFS.length - 1, holeNumber - 1));
    this.holeIndex = idx;
    this.hole = getRasterizedHole(HOLE_DEFS[idx].number);
    this.ball = createInitialBall(this.hole);
    this.stroke = 0;
    this.meterPhase = 'idle';
    this.meterPos = METER_SWEET_LEFT;
    this.lockedPowerTick = null;
    this.lockedAccTick = null;
    this.golferFrame = 0;
    this.postImpactTimer = 0;
    this.skyBallProgress = 0;
    this.pendingNextHole = false;
    this.clubId = recommendClub(this.hole.def.distanceMeters, 'tee');
    this.aimDeg = this.hole.def.defaultTeeAimDeg ?? this.computeAimToCup();
    if (showBanner) {
      this.showBanner(`${this.hole.def.label}  PAR ${this.hole.def.par}`, `${this.hole.def.distanceMeters}m`, 1.4);
    } else {
      this.bannerText = null;
      this.bannerSubtext = null;
      this.bannerTimer = 0;
    }
    this.emitUi();
  }

  restartRound(): void {
    this.mode = 'play';
    this.totalScore = 0;
    this.totalParSoFar = 0;
    this.holeScores = HOLE_DEFS.map(() => null);
    this.loadHole(1, true);
  }

  private computeAimToCup(): number {
    const dx = this.hole.def.cup.x - this.ball.x;
    const dy = this.hole.def.cup.y - this.ball.y;
    const rad = Math.atan2(dx, -dy);
    return Math.round((rad * 180) / Math.PI);
  }

  private aimTowardsCup(): void {
    this.aimDeg = this.computeAimToCup();
  }

  get isPuttingView(): boolean {
    return this.ball.lie === 'green';
  }

  setAim(deg: number): void {
    if (this.mode !== 'play' || this.ball.inFlight || this.meterPhase !== 'idle' || this.pendingNextHole) return;
    let normalized = deg % 360;
    if (normalized > 180) normalized -= 360;
    if (normalized < -180) normalized += 360;
    this.aimDeg = Math.round(normalized);
    this.emitUi();
  }

  nudgeAim(deltaDeg: number): void {
    if (this.mode !== 'play' || this.ball.inFlight || this.meterPhase !== 'idle' || this.pendingNextHole) return;
    this.setAim(this.aimDeg + deltaDeg);
    this.audio.playBlip();
  }

  /**
   * Direct canvas touch handler:
   * - Scorecard: tap anywhere replays
   * - Top half (y < DIVIDER_Y): corner ◀/▶ chips nudge aim ±2°, anywhere else aims at touched point!
   * - Bottom half (y >= DIVIDER_Y): tap anywhere drives the 3-click swing (or 2-click putt)!
   */
  handleCanvasPointerDown(canvasX: number, canvasY: number): 'aim-left' | 'aim-right' | 'aim-drag' | 'swing' | 'none' {
    this.audio.unlock();

    if (this.mode === 'scorecard') {
      this.pressAction();
      return 'swing';
    }
    if (this.mode !== 'play') return 'none';

    // CRITICAL MOBILE UX FIX: Once a swing or banner is active, tapping ANYWHERE on the canvas
    // (top OR bottom half!) drives Tap 2 / Tap 3 / Continue so a slightly high thumb never drops a tap!
    if (
      this.meterPhase === 'power' ||
      this.meterPhase === 'accuracy' ||
      this.pendingNextHole ||
      (this.bannerTimer > 0 && !this.ball.inFlight)
    ) {
      this.pressAction();
      return 'swing';
    }

    if (canvasY >= DIVIDER_Y) {
      this.pressAction();
      return 'swing';
    }

    // Top half: check corner fine-aim chips first (generous +6px forgiveness margin)
    if (!this.ball.inFlight && this.meterPhase === 'idle') {
      if (
        canvasX >= AIM_LEFT_BOX.x - 4 &&
        canvasX <= AIM_LEFT_BOX.x + AIM_LEFT_BOX.w + 6 &&
        canvasY >= AIM_LEFT_BOX.y - 6 &&
        canvasY <= AIM_LEFT_BOX.y + AIM_LEFT_BOX.h + 4
      ) {
        this.nudgeAim(-2);
        return 'aim-left';
      }
      if (
        canvasX >= AIM_RIGHT_BOX.x - 6 &&
        canvasX <= AIM_RIGHT_BOX.x + AIM_RIGHT_BOX.w + 4 &&
        canvasY >= AIM_RIGHT_BOX.y - 6 &&
        canvasY <= AIM_RIGHT_BOX.y + AIM_RIGHT_BOX.h + 4
      ) {
        this.nudgeAim(2);
        return 'aim-right';
      }
      if (canvasY >= MAP_OFFSET_Y) {
        this.aimAtCanvasPoint(canvasX, canvasY, true);
        return 'aim-drag';
      }
    }
    return 'none';
  }

  aimAtCanvasPoint(canvasX: number, canvasY: number, playSound = false): void {
    if (this.mode !== 'play' || this.ball.inFlight || this.meterPhase !== 'idle') return;
    if (canvasY < MAP_OFFSET_Y || canvasY >= DIVIDER_Y) return;

    if (this.isPuttingView) {
      const vx = 4;
      const vy = MAP_OFFSET_Y + 4;
      const gcx = vx + Math.floor((MAP_W - 8) / 2);
      const gcy = vy + Math.floor((MAP_H - 8) / 2);
      const gDef = this.hole.def.greenShape;
      const bx = gcx + (this.ball.x - gDef.cx) * 3.6;
      const by = gcy + (this.ball.y - gDef.cy) * 3.6;
      const rad = Math.atan2(canvasX - bx, -(canvasY - by));
      this.setAim((rad * 180) / Math.PI);
    } else {
      const mx = canvasX - MAP_OFFSET_X;
      const my = canvasY - MAP_OFFSET_Y;
      const rad = Math.atan2(mx - this.ball.x, -(my - this.ball.y));
      this.setAim((rad * 180) / Math.PI);
    }
    if (playSound) this.audio.playBlip();
  }

  setClub(id: ClubId): void {
    if (this.mode !== 'play' || this.ball.inFlight || this.meterPhase !== 'idle') return;
    if (this.isPuttingView) {
      this.clubId = 'PT';
      this.emitUi();
      return;
    }
    this.clubId = id;
    this.emitUi();
  }

  cycleClub(dir: -1 | 1): void {
    if (this.mode !== 'play' || this.ball.inFlight || this.meterPhase !== 'idle') return;
    if (this.isPuttingView) return;
    const available = CLUBS.filter((c) => !c.isPutter);
    const idx = available.findIndex((c) => c.id === this.clubId);
    const nextIdx = (idx + dir + available.length) % available.length;
    this.clubId = available[nextIdx].id;
    this.audio.playClubTick();
    this.emitUi();
  }

  pressAction(bypassDebounce = false): void {
    this.audio.unlock();

    // Prevent accidental palm / double-tap hardware bounce (< 85ms between real taps)
    if (!bypassDebounce && typeof performance !== 'undefined') {
      const now = performance.now();
      if (now - this.lastTapMs < 85) return;
      this.lastTapMs = now;
    }

    if (this.mode === 'scorecard') {
      this.audio.playBlip();
      this.restartRound();
      return;
    }
    if (this.mode !== 'play') return;

    if (this.pendingNextHole) {
      this.advanceHole();
      return;
    }

    // Dismissing an informational banner should NOT accidentally start a swing on the same tap!
    if (this.bannerTimer > 0 && !this.ball.inFlight && this.meterPhase === 'idle') {
      this.bannerText = null;
      this.bannerSubtext = null;
      this.bannerTimer = 0;
      this.audio.playBlip();
      this.emitUi();
      return;
    }

    if (this.ball.inFlight) return;

    if (this.meterPhase === 'idle') {
      // TAP 1: Start smooth, readable backswing (~1.1s for full power)
      this.meterPhase = 'power';
      this.meterPos = METER_SWEET_LEFT;
      this.meterVel = this.isPuttingView ? -15 : -17;
      this.lockedPowerTick = null;
      this.lockedAccTick = null;
      this.apexGraceTimer = 0;
      this.golferFrame = 1; // Takeaway!
      this.audio.playMeterStart();
      this.emitUi();
      return;
    }

    if (this.meterPhase === 'power') {
      // TAP 2: Stop backswing & lock power!
      const pTick = Math.max(0, Math.min(METER_SWEET_LEFT - 1, Math.round(this.meterPos)));
      this.lockedPowerTick = pTick;
      const power = Math.max(0.12, (METER_SWEET_LEFT - pTick) / METER_SWEET_LEFT);

      if (this.isPuttingView) {
        this.executeShot(power, 0);
      } else {
        this.meterPhase = 'accuracy';
        this.meterVel = 20; // Crisp, trackable ~1.0s return sweep to white sweet spot
        this.apexGraceTimer = 0;
        this.golferFrame = 3; // Top Coil!
        this.audio.playMeterLock();
        this.emitUi();
      }
      return;
    }

    if (this.meterPhase === 'accuracy') {
      // If we just auto-reversed at 100% apex within the grace window, treat this slightly-late Tap 2
      // as confirming 100% power rather than firing a premature hook!
      if (this.apexGraceTimer > 0) {
        this.apexGraceTimer = 0;
        this.audio.playMeterLock();
        return;
      }

      // TAP 3: Hit the ball!
      const accTick = Math.max(0, Math.min(METER_TICKS - 1, Math.round(this.meterPos)));
      this.lockedAccTick = accTick;
      const pTick = this.lockedPowerTick ?? 4;
      const power = Math.max(0.12, (METER_SWEET_LEFT - pTick) / METER_SWEET_LEFT);
      let accuracy = 0;
      if (accTick < METER_SWEET_LEFT) {
        accuracy = -Math.min(1, (METER_SWEET_LEFT - accTick) / 6);
      } else if (accTick > METER_SWEET_RIGHT) {
        accuracy = Math.min(1, (accTick - METER_SWEET_RIGHT) / 5);
      }
      this.executeShot(power, accuracy);
    }
  }

  triggerDeterministicSwing(power: number, accuracy = 0): void {
    if (this.mode !== 'play') this.mode = 'play';
    this.bannerText = null;
    this.bannerSubtext = null;
    this.bannerTimer = 0;
    this.pendingNextHole = false;
    this.lockedPowerTick = Math.max(0, Math.round(METER_SWEET_LEFT * (1 - power)));
    this.lockedAccTick = Math.round(METER_SWEET_LEFT + accuracy * 5);
    this.executeShot(power, accuracy);
  }

  private executeShot(power: number, accuracy: number): void {
    const club = getClubById(this.clubId);
    const wasBunker = this.ball.lie === 'bunker';
    this.stroke += 1;
    this.meterPhase = 'locked';
    this.golferFrame = 4; // Frame 4: IMPACT!
    this.postImpactTimer = 0;
    this.skyBallProgress = 0;
    this.lastEmittedFlightMeters = -1;

    launchBall(this.ball, this.hole, club, power, accuracy, this.aimDeg, this.modifiers);
    this.audio.playSwingHit(Boolean(club.isPutter), wasBunker);
    this.emitUi();
  }

  private showBanner(title: string, sub: string | null, seconds: number): void {
    this.bannerText = title;
    this.bannerSubtext = sub;
    this.bannerTimer = seconds;
  }

  private advanceHole(): void {
    this.pendingNextHole = false;
    if (this.holeIndex + 1 < HOLE_DEFS.length) {
      this.loadHole(this.holeIndex + 2, true);
    } else {
      this.mode = 'scorecard';
      this.bannerText = null;
      this.bannerSubtext = null;
      this.bannerTimer = 0;
      this.emitUi();
    }
  }

  step(frames = 1): void {
    for (let f = 0; f < frames; f++) {
      this.stepOneFrame();
    }
  }

  private stepOneFrame(): void {
    this.frameCount++;

    if (this.mode !== 'play') return;

    if (this.bannerTimer > 0) {
      this.bannerTimer -= FIXED_DT;
      if (this.bannerTimer <= 0) {
        this.bannerTimer = 0;
        if (this.pendingNextHole) {
          this.advanceHole();
          return;
        }
        this.bannerText = null;
        this.bannerSubtext = null;
        this.emitUi();
      }
    }

    // 7-frame post-impact progression: 4 (Impact) -> 5 (Follow-Through) -> 6 (Admire Shot!)
    if (this.ball.inFlight) {
      this.postImpactTimer += FIXED_DT;
      if (this.postImpactTimer > 0.34) {
        this.golferFrame = 6; // Admire the shot with club over shoulders!
      } else if (this.postImpactTimer > 0.14) {
        this.golferFrame = 5; // Follow-through pivot!
      } else {
        this.golferFrame = 4; // Impact!
      }
      this.skyBallProgress = Math.min(1, this.postImpactTimer / 1.35);
    }

    // Swing meter oscillation & backswing frames (0 -> 1 Takeaway -> 2 Backswing -> 3 Top Coil)
    if (this.meterPhase === 'power') {
      this.meterPos += this.meterVel * FIXED_DT;
      const frac = Math.max(0, Math.min(1, (METER_SWEET_LEFT - this.meterPos) / METER_SWEET_LEFT));
      if (frac > 0.72) this.golferFrame = 3;
      else if (frac > 0.35) this.golferFrame = 2;
      else this.golferFrame = 1;

      if (this.meterPos <= 0) {
        this.meterPos = 0;
        if (this.isPuttingView) {
          this.meterVel = Math.abs(this.meterVel);
        } else {
          // Reached 100% power apex: lock 100% and give a 220ms grace window so a slightly-late
          // Tap 2 confirms power instead of misfiring as an early Tap 3 hook!
          this.lockedPowerTick = 0;
          this.meterPhase = 'accuracy';
          this.meterVel = 20;
          this.apexGraceTimer = 0.22;
          this.golferFrame = 3;
          this.audio.playMeterLock();
          this.emitUi();
        }
      } else if (this.isPuttingView && this.meterPos >= METER_SWEET_LEFT) {
        this.meterPos = METER_SWEET_LEFT;
        this.meterVel = -Math.abs(this.meterVel);
      }
    } else if (this.meterPhase === 'accuracy') {
      if (this.apexGraceTimer > 0) {
        this.apexGraceTimer = Math.max(0, this.apexGraceTimer - FIXED_DT);
      }
      this.meterPos += this.meterVel * FIXED_DT;
      // Stay cleanly coiled at Top Coil (Frame 3) throughout return sweep until Tap 3 triggers Frame 4 Impact!
      this.golferFrame = 3;
      if (this.meterPos >= METER_TICKS - 1) {
        this.meterPos = METER_TICKS - 1;
        this.lockedAccTick = METER_TICKS - 1;
        const pTick = this.lockedPowerTick ?? 4;
        const rawPower = Math.max(0.12, (METER_SWEET_LEFT - pTick) / METER_SWEET_LEFT);
        this.executeShot(rawPower * 0.75, 1.0);
      }
    }

    // Ball physics
    if (this.ball.inFlight) {
      const club = getClubById(this.clubId);
      const events = stepBallPhysics(this.ball, this.hole, club, this.modifiers, FIXED_DT);

      const liveMeters = Math.max(
        1,
        Math.round(distanceMeters(this.hole, this.ball, this.hole.def.cup)),
      );
      if (this.ball.inFlight && liveMeters !== this.lastEmittedFlightMeters) {
        this.lastEmittedFlightMeters = liveMeters;
        this.emitUi();
      }

      for (const ev of events) {
        if (ev.type === 'bounce') {
          this.audio.playBounce(ev.terrain === 'bunker');
        } else if (ev.type === 'tree_hit') {
          this.audio.playTreeHit();
        } else if (ev.type === 'water') {
          this.audio.playWaterSplash();
          this.stroke += 1;
          const drop = this.hole.def.waterDrop ?? this.ball.lastSafePos;
          const safe = sampleTerrain(this.hole, this.ball.lastSafePos.x, this.ball.lastSafePos.y);
          const target = safe !== 'water' && safe !== 'ob' ? this.ball.lastSafePos : drop;
          this.ball.x = target.x;
          this.ball.y = target.y;
          this.ball.z = 0;
          this.ball.lie = sampleTerrain(this.hole, target.x, target.y);
          this.showBanner('WATER HAZARD', '+1 PENALTY DROP', 1.6);
          this.resetReadyForNextShot();
        } else if (ev.type === 'ob') {
          this.audio.playWaterSplash();
          this.stroke += 1;
          this.ball.x = this.ball.lastSafePos.x;
          this.ball.y = this.ball.lastSafePos.y;
          this.ball.z = 0;
          this.ball.lie = sampleTerrain(this.hole, this.ball.x, this.ball.y);
          this.showBanner('OUT OF BOUNDS', '+1 PENALTY RE-HIT', 1.6);
          this.resetReadyForNextShot();
        } else if (ev.type === 'holed') {
          this.audio.playCupRattle();
          const diff = this.stroke - this.hole.def.par;
          this.audio.playHoleJingle(diff);
          this.holeScores[this.holeIndex] = this.stroke;
          this.totalScore += this.stroke;
          this.totalParSoFar += this.hole.def.par;

          const callout =
            this.stroke === 1
              ? 'HOLE IN ONE!'
              : diff <= -2
                ? 'EAGLE!'
                : diff === -1
                  ? 'BIRDIE!'
                  : diff === 0
                    ? 'PAR!'
                    : diff === 1
                      ? 'BOGEY'
                      : `+${diff} OVER`;
          this.pendingNextHole = true;
          this.meterPhase = 'idle';
          this.golferFrame = 6;
          this.skyBallProgress = 0;
          const nextHint =
            this.holeIndex + 1 < HOLE_DEFS.length ? 'TAP FOR NEXT HOLE' : 'TAP FOR SCORECARD';
          // Stay on celebration until player taps to advance (bannerTimer = 0 -> never rushes away!)
          this.showBanner(callout, nextHint, 0);
          this.emitUi();
        } else if (ev.type === 'stopped') {
          this.resetReadyForNextShot();
        }
      }
    }
  }

  private resetReadyForNextShot(): void {
    this.meterPhase = 'idle';
    this.meterPos = METER_SWEET_LEFT;
    this.lockedPowerTick = null;
    this.lockedAccTick = null;
    this.golferFrame = 0;
    this.postImpactTimer = 0;
    this.skyBallProgress = 0;
    const rem = distanceMeters(this.hole, this.ball, this.hole.def.cup);
    this.clubId = recommendClub(rem, this.ball.lie);
    this.aimTowardsCup();
    this.emitUi();
  }

  renderTo(ctx: CanvasRenderingContext2D): void {
    const renderState: RenderState = {
      mode: this.mode,
      hole: this.hole,
      ball: this.ball,
      club: getClubById(this.clubId),
      aimDeg: this.aimDeg,
      stroke: this.stroke,
      totalScore: this.totalScore,
      totalParSoFar: this.totalParSoFar,
      holeScores: this.holeScores,
      holePars: HOLE_DEFS.map((h) => h.par),
      meterPhase: this.meterPhase,
      meterTick: Math.max(0, Math.min(METER_TICKS - 1, Math.round(this.meterPos))),
      lockedPowerTick: this.lockedPowerTick,
      lockedAccTick: this.lockedAccTick,
      golferFrame: this.golferFrame,
      skyBallProgress: this.skyBallProgress,
      isPuttingView: this.isPuttingView,
      isHoled: this.pendingNextHole,
      bannerText: this.bannerText,
      bannerSubtext: this.bannerSubtext,
      debugRegions: this.debugRegions,
      frameCount: this.frameCount,
    };
    renderFrame(this.fb, renderState);
    this.fb.blitTo(ctx);
  }

  getPublicState(): PublicGolfState {
    return {
      mode: this.mode,
      holeNumber: this.hole.def.number,
      par: this.hole.def.par,
      stroke: this.stroke,
      totalScore: this.totalScore,
      clubId: this.clubId,
      aimDeg: this.aimDeg,
      lie: this.ball.lie,
      isPuttingView: this.isPuttingView,
      isHoled: this.pendingNextHole,
      inFlight: this.ball.inFlight,
      meterPhase: this.meterPhase,
      meterTick: Math.round(this.meterPos),
      golferFrame: this.golferFrame,
      ballX: Number(this.ball.x.toFixed(2)),
      ballY: Number(this.ball.y.toFixed(2)),
      ballZ: Number(this.ball.z.toFixed(2)),
      distanceToCupMeters: Number(distanceMeters(this.hole, this.ball, this.hole.def.cup).toFixed(1)),
      bannerText: this.bannerText,
      holeScores: [...this.holeScores],
      muted: this.audio.muted,
    };
  }

  private emitUi(): void {
    this.onUiUpdate?.(this.getPublicState());
  }
}
