import { NesAudio } from '../audio/nesAudio';
import { ClubId, CLUBS, getClubById, recommendClub } from '../data/clubs';
import {
  distanceMeters,
  getRasterizedHole,
  HOLE_DEFS,
  MAP_OFFSET_X,
  MAP_OFFSET_Y,
  MAP_W,
  MAP_H,
  RasterizedHole,
  sampleTerrain,
} from '../data/holes';
import {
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
  inFlight: boolean;
  meterPhase: MeterPhase;
  meterTick: number;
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
  holeIndex = 0; // 0..2
  hole: RasterizedHole = getRasterizedHole(1);
  ball: BallState = createInitialBall(this.hole);
  clubId: ClubId = '1W';
  aimDeg = 0;

  stroke = 0;
  totalScore = 0;
  totalParSoFar = 0;
  holeScores: (number | null)[] = HOLE_DEFS.map(() => null);

  meterPhase: MeterPhase = 'idle';
  meterPos = METER_SWEET_LEFT; // floating tick position 0..25
  meterVel = 0; // ticks per second
  lockedPowerTick: number | null = null;
  lockedAccTick: number | null = null;
  swingAnimTimer = 0;
  golferFrame: SwingFrame = 0;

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

    const debugParam = params.get('debug');
    if (debugParam === 'regions') {
      this.debugRegions = true;
    }

    const modeParam = params.get('mode');
    if (modeParam === 'contact-sheet') {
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
      // Exact tee address matching refs/nes-golf-anchor.png
      this.ball = createInitialBall(this.hole);
      this.stroke = 0;
      this.clubId = this.hole.def.par === 3 ? '5I' : '1W';
      this.aimDeg = this.hole.def.defaultTeeAimDeg ?? this.computeAimToCup();
      this.meterPhase = 'idle';
      this.golferFrame = 0;
      this.bannerText = null;
      this.bannerSubtext = null;
    } else if (stateParam === 'flight') {
      this.ball = createInitialBall(this.hole);
      this.stroke = 1;
      this.clubId = '1W';
      this.aimDeg = 18;
      launchBall(this.ball, this.hole, getClubById('1W'), 0.88, 0.0, 18, this.modifiers);
      this.golferFrame = 4;
      this.meterPhase = 'locked';
      this.lockedPowerTick = 2;
      this.lockedAccTick = METER_SWEET_LEFT;
      this.step(42);
    } else if (stateParam === 'bunker') {
      let bx = 85;
      let by = 112;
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
    // 0 deg = up (0, -1), +90 = right (+1, 0)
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
    if (this.mode !== 'play' || this.ball.inFlight || this.meterPhase !== 'idle') return;
    let normalized = deg % 360;
    if (normalized > 180) normalized -= 360;
    if (normalized < -180) normalized += 360;
    this.aimDeg = Math.round(normalized);
    this.emitUi();
  }

  nudgeAim(deltaDeg: number): void {
    if (this.mode !== 'play' || this.ball.inFlight || this.meterPhase !== 'idle') return;
    this.setAim(this.aimDeg + deltaDeg);
    this.audio.playBlip();
  }

  aimAtCanvasPoint(canvasX: number, canvasY: number): void {
    if (this.mode !== 'play' || this.ball.inFlight || this.meterPhase !== 'idle') return;
    if (
      canvasX < MAP_OFFSET_X ||
      canvasX >= MAP_OFFSET_X + MAP_W ||
      canvasY < MAP_OFFSET_Y ||
      canvasY >= MAP_OFFSET_Y + MAP_H
    ) {
      return;
    }
    if (this.isPuttingView) {
      const vx = MAP_OFFSET_X + 4;
      const vy = MAP_OFFSET_Y + 6;
      const gcx = vx + Math.floor((MAP_W - 8) / 2);
      const gcy = vy + Math.floor((MAP_H - 14) / 2);
      const gDef = this.hole.def.greenShape;
      const bx = gcx + (this.ball.x - gDef.cx) * 3.4;
      const by = gcy + (this.ball.y - gDef.cy) * 3.4;
      const rad = Math.atan2(canvasX - bx, -(canvasY - by));
      this.setAim((rad * 180) / Math.PI);
      this.audio.playBlip();
    } else {
      const mx = canvasX - MAP_OFFSET_X;
      const my = canvasY - MAP_OFFSET_Y;
      const rad = Math.atan2(mx - this.ball.x, -(my - this.ball.y));
      this.setAim((rad * 180) / Math.PI);
      this.audio.playBlip();
    }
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
    if (this.isPuttingView) return; // Locked to putter on green
    const available = CLUBS.filter((c) => !c.isPutter);
    const idx = available.findIndex((c) => c.id === this.clubId);
    const nextIdx = (idx + dir + available.length) % available.length;
    this.clubId = available[nextIdx].id;
    this.audio.playClubTick();
    this.emitUi();
  }

  /** Primary 3-click action (or 2-click when putting, or advance/replay on banner/scorecard) */
  pressAction(): void {
    this.audio.unlock();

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

    // Dismiss non-blocking callout banners immediately if idle
    if (this.bannerTimer > 0 && !this.ball.inFlight && this.meterPhase === 'idle') {
      this.bannerText = null;
      this.bannerSubtext = null;
      this.bannerTimer = 0;
    }

    if (this.ball.inFlight) return;

    if (this.meterPhase === 'idle') {
      // Click 1: Start power sweep leftward from sweet spot (17 -> 0)
      this.meterPhase = 'power';
      this.meterPos = METER_SWEET_LEFT;
      this.meterVel = this.isPuttingView ? -21 : -27; // crisp readable NES tempo
      this.lockedPowerTick = null;
      this.lockedAccTick = null;
      this.golferFrame = 1;
      this.audio.playMeterStart();
      this.emitUi();
      return;
    }

    if (this.meterPhase === 'power') {
      const pTick = Math.max(0, Math.min(METER_SWEET_LEFT - 1, Math.round(this.meterPos)));
      this.lockedPowerTick = pTick;
      const power = Math.max(0.12, (METER_SWEET_LEFT - pTick) / METER_SWEET_LEFT);

      if (this.isPuttingView) {
        // Putting uses clean 2-click gauge!
        this.executeShot(power, 0);
      } else {
        // Click 2: Lock power, reverse sweep rightward for accuracy snap
        this.meterPhase = 'accuracy';
        this.meterVel = 31;
        this.golferFrame = 2;
        this.audio.playMeterLock();
        this.emitUi();
      }
      return;
    }

    if (this.meterPhase === 'accuracy') {
      // Click 3: Lock snap accuracy!
      const accTick = Math.max(0, Math.min(METER_TICKS - 1, Math.round(this.meterPos)));
      this.lockedAccTick = accTick;
      const pTick = this.lockedPowerTick ?? 4;
      const power = Math.max(0.12, (METER_SWEET_LEFT - pTick) / METER_SWEET_LEFT);
      // Dead center sweet spot is ticks 17..18 -> accuracy = 0
      let accuracy = 0;
      if (accTick < METER_SWEET_LEFT) {
        accuracy = -Math.min(1, (METER_SWEET_LEFT - accTick) / 6);
      } else if (accTick > METER_SWEET_RIGHT) {
        accuracy = Math.min(1, (accTick - METER_SWEET_RIGHT) / 5);
      }
      this.executeShot(power, accuracy);
    }
  }

  /** Programmatic deterministic swing API for tests & verification */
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
    this.golferFrame = 3; // Impact!
    this.swingAnimTimer = 0.14;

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

    // Impact -> Follow-through animation timing
    if (this.swingAnimTimer > 0) {
      this.swingAnimTimer -= FIXED_DT;
      if (this.swingAnimTimer <= 0 && this.golferFrame === 3) {
        this.golferFrame = 4;
      }
    }

    // Swing meter oscillation
    if (this.meterPhase === 'power') {
      this.meterPos += this.meterVel * FIXED_DT;
      const frac = Math.max(0, Math.min(1, (METER_SWEET_LEFT - this.meterPos) / METER_SWEET_LEFT));
      this.golferFrame = frac > 0.55 ? 2 : 1;

      if (this.meterPos <= 0) {
        this.meterPos = 0;
        if (this.isPuttingView) {
          // Bounce smoothly back and forth on putting gauge if user waits
          this.meterVel = Math.abs(this.meterVel);
        } else {
          // Auto-lock 100% power at far left edge (authentic NES Golf!)
          this.lockedPowerTick = 0;
          this.meterPhase = 'accuracy';
          this.meterVel = 31;
          this.golferFrame = 2;
          this.audio.playMeterLock();
          this.emitUi();
        }
      } else if (this.isPuttingView && this.meterPos >= METER_SWEET_LEFT) {
        this.meterPos = METER_SWEET_LEFT;
        this.meterVel = -Math.abs(this.meterVel);
      }
    } else if (this.meterPhase === 'accuracy') {
      this.meterPos += this.meterVel * FIXED_DT;
      if (this.meterPos >= METER_TICKS - 1) {
        // Missed snap click! Heavy slice + penalty duff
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
          this.stroke += 1; // +1 water penalty
          const drop = this.hole.def.waterDrop ?? this.ball.lastSafePos;
          const safe = sampleTerrain(this.hole, this.ball.lastSafePos.x, this.ball.lastSafePos.y);
          const target = safe !== 'water' && safe !== 'ob' ? this.ball.lastSafePos : drop;
          this.ball.x = target.x;
          this.ball.y = target.y;
          this.ball.z = 0;
          this.ball.lie = sampleTerrain(this.hole, target.x, target.y);
          this.resetReadyForNextShot();
          this.showBanner('WATER HAZARD', '+1 PENALTY DROP', 1.6);
        } else if (ev.type === 'ob') {
          this.audio.playWaterSplash();
          this.stroke += 1; // +1 OB penalty
          this.ball.x = this.ball.lastSafePos.x;
          this.ball.y = this.ball.lastSafePos.y;
          this.ball.z = 0;
          this.ball.lie = sampleTerrain(this.hole, this.ball.x, this.ball.y);
          this.resetReadyForNextShot();
          this.showBanner('OUT OF BOUNDS', '+1 PENALTY RE-HIT', 1.6);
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
                    ? 'PAR'
                    : diff === 1
                      ? 'BOGEY'
                      : `+${diff} OVER PAR`;
          this.pendingNextHole = true;
          this.meterPhase = 'idle';
          this.golferFrame = 4;
          const nextHint =
            this.holeIndex + 1 < HOLE_DEFS.length ? 'TAP SWING FOR NEXT' : 'TAP FOR SCORECARD';
          this.showBanner(callout, nextHint, 3.0);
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
      isPuttingView: this.isPuttingView,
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
      inFlight: this.ball.inFlight,
      meterPhase: this.meterPhase,
      meterTick: Math.round(this.meterPos),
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
