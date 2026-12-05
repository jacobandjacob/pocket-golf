import { NesAudio } from '../audio/nesAudio';
import { ClubId, CLUBS, getClubById, recommendClub } from '../data/clubs';
import {
  distanceMeters,
  getRasterizedHole,
  HOLE_DEFS,
  MAP_OFFSET_Y,
  metersToYards,
  RasterizedHole,
  rollRandomWind,
  sampleTerrain,
  Vec2,
} from '../data/holes';
import {
  BALL_STRIKER_BOX,
  DIVIDER_Y,
  METER_MAX_POWER_TICK,
  METER_OVERSWING_MAX_TICK,
  METER_PERFECT_TICK,
  METER_TICKS,
  MeterPhase,
  renderFrame,
  RenderState,
} from '../render/courseRenderer';
import { SwingFrame } from '../render/golferSprites';
import { ColorKey } from '../render/palette';
import { NES_WIDTH, PixelBuffer } from '../render/pixelBuffer';
import {
  BallState,
  computePutterMaxMeters,
  createInitialBall,
  defaultWindModifier,
  FIXED_DT,
  launchBall,
  ShotModifier,
  SpinType,
  stepBallPhysics,
  StrikeGrade,
} from '../sim/physics';

export interface PublicGolfState {
  mode: 'play' | 'contact-sheet' | 'scorecard';
  holeNumber: number;
  totalHoles: number;
  par: number;
  stroke: number;
  totalScore: number;
  bestScore: number | null;
  clubId: ClubId;
  aimDeg: number;
  selectedSpin: SpinType;
  wind: Vec2;
  lie: string;
  isPuttingView: boolean;
  puttMaxMeters: number;
  isHoled: boolean;
  inFlight: boolean;
  meterPhase: MeterPhase;
  meterTick: number;
  overSwung: boolean;
  safeHalfWidth: number;
  lastStrikeGrade: StrikeGrade | null;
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
  wind: Vec2 = { ...this.hole.def.wind };
  ball: BallState = createInitialBall(this.hole);
  clubId: ClubId = '1W';
  puttMaxMeters = 20;
  aimDeg = 0;
  selectedSpin: SpinType = 'none';

  stroke = 0;
  totalScore = 0;
  totalParSoFar = 0;
  bestScore: number | null = null;
  holeScores: (number | null)[] = HOLE_DEFS.map(() => null);

  meterPhase: MeterPhase = 'idle';
  meterPos = METER_PERFECT_TICK;
  meterVel = 0;
  lockedPowerTick: number | null = null;
  lockedAccTick: number | null = null;
  /** True when Tap 2 entered the red OVER-SWING zone or slammed the left wall */
  overSwung = false;
  lastStrikeGrade: StrikeGrade | null = null;
  shotCalloutText: string | null = null;
  shotCalloutColor: ColorKey = 'GOLD';
  shotCalloutTimer = 0;
  private shotStartLie = 'tee';
  /** Grace window (sec) after wall-slam so a slightly-late Tap 2 never misfires as Tap 3 */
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
    this.bestScore = this.readBestScore();
    this.loadHole(1, false, false);
    this.applyUrlParams();
  }

  private readBestScore(): number | null {
    try {
      const raw = window.localStorage.getItem('nes_golf_best_9');
      if (!raw) return null;
      const n = parseInt(raw, 10);
      return Number.isFinite(n) && n > 0 ? n : null;
    } catch {
      return null;
    }
  }

  private saveBestScore(score: number): void {
    if (this.bestScore === null || score < this.bestScore) {
      this.bestScore = score;
      try {
        window.localStorage.setItem('nes_golf_best_9', String(score));
      } catch {
        // ignore private browsing errors
      }
    }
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
    const stateParam = params.get('state');
    const deterministicPreset = Boolean(stateParam);
    if (holeParam) {
      const num = parseInt(holeParam, 10);
      if (num >= 1 && num <= HOLE_DEFS.length) {
        this.loadHole(num, false, deterministicPreset);
      }
    }

    if (stateParam === 'tee') {
      this.wind = { ...this.hole.def.wind };
      this.ball = createInitialBall(this.hole);
      this.stroke = 0;
      this.clubId = this.hole.def.par === 3 ? '5I' : '1W';
      this.aimDeg = this.hole.def.defaultTeeAimDeg ?? this.computeAimToCup();
      this.selectedSpin = 'none';
      this.meterPhase = 'idle';
      this.golferFrame = 0;
      this.skyBallProgress = 0;
      this.bannerText = null;
      this.bannerSubtext = null;
    } else if (stateParam === 'flight') {
      this.wind = { ...this.hole.def.wind };
      this.ball = createInitialBall(this.hole);
      this.stroke = 1;
      this.clubId = '1W';
      this.aimDeg = 20;
      this.selectedSpin = 'top';
      launchBall(
        this.ball,
        this.hole,
        getClubById('1W'),
        0.88,
        0.0,
        20,
        this.modifiers,
        'perfect',
        'top',
      );
      this.golferFrame = 4;
      this.postImpactTimer = 0.01;
      this.meterPhase = 'locked';
      this.lockedPowerTick = 4;
      this.lockedAccTick = METER_PERFECT_TICK;
      this.lastStrikeGrade = 'perfect';
      this.showShotCallout('SUPER TOPSPIN!', 'GOLD', 2.0);
      this.step(42);
    } else if (stateParam === 'bunker') {
      this.wind = { ...this.hole.def.wind };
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
      this.selectedSpin = 'back';
      this.aimTowardsCup();
    } else if (stateParam === 'green') {
      this.wind = { ...this.hole.def.wind };
      this.ball = createInitialBall(this.hole);
      this.ball.x = this.hole.def.cup.x + 3;
      this.ball.y = this.hole.def.cup.y + 3;
      this.ball.lie = 'green';
      this.stroke = 2;
      this.clubId = 'PT';
      this.puttMaxMeters = computePutterMaxMeters(
        distanceMeters(this.hole, this.ball, this.hole.def.cup),
      );
      this.aimTowardsCup();
    } else if (stateParam === 'holed') {
      this.wind = { ...this.hole.def.wind };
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
      this.holeScores = [4, 3, 3, 5, 4, 2, 4, 5, 4];
      this.totalScore = this.holeScores.reduce<number>((a, s) => a + (s ?? 0), 0);
      this.totalParSoFar = HOLE_DEFS.reduce((acc, h) => acc + h.par, 0);
      this.mode = 'scorecard';
    }

    this.emitUi();
  }

  loadHole(holeNumber: number, showBanner = true, deterministicWind = false): void {
    const idx = Math.max(0, Math.min(HOLE_DEFS.length - 1, holeNumber - 1));
    this.holeIndex = idx;
    this.hole = getRasterizedHole(HOLE_DEFS[idx].number);
    this.wind = deterministicWind ? { ...this.hole.def.wind } : rollRandomWind(this.hole.def);
    this.ball = createInitialBall(this.hole);
    this.stroke = 0;
    this.selectedSpin = 'none';
    this.meterPhase = 'idle';
    this.meterPos = METER_PERFECT_TICK;
    this.lockedPowerTick = null;
    this.lockedAccTick = null;
    this.overSwung = false;
    this.lastStrikeGrade = null;
    this.shotCalloutText = null;
    this.shotCalloutTimer = 0;
    this.shotStartLie = 'tee';
    this.golferFrame = 0;
    this.postImpactTimer = 0;
    this.skyBallProgress = 0;
    this.pendingNextHole = false;
    this.clubId = recommendClub(this.hole.def.distanceMeters, 'tee');
    this.aimDeg = this.hole.def.defaultTeeAimDeg ?? this.computeAimToCup();
    if (showBanner) {
      this.showBanner(
        `${this.hole.def.label}  PAR ${this.hole.def.par}`,
        `${metersToYards(this.hole.def.distanceMeters)}y`,
        1.4,
      );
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
    return this.ball.inFlight ? this.shotStartLie === 'green' : this.ball.lie === 'green';
  }

  /**
   * Hot Shots Golf dynamic impact safe-zone half-width (ticks flanking METER_PERFECT_TICK):
   * - Short wedges on fairway: generous 2 ticks each side (5 total)
   * - Drivers (1W/3W) & long irons: tighter 1 tick each side (3 total)
   * - Rough: shrinks by 1
   * - Bunker: SW keeps 1; other clubs drop to 0 (pink-only!)
   * - Over-Swung: drops to 0 (pink-or-bust!)
   */
  getSafeImpactHalfWidth(): number {
    if (this.isPuttingView) return 0;
    if (this.overSwung) return 0;

    let base = 1;
    if (this.clubId === 'PW' || this.clubId === 'SW' || this.clubId === '9I') {
      base = 2;
    } else if (this.clubId === '1W' || this.clubId === '3W') {
      base = 1;
    }

    if (this.ball.lie === 'rough') {
      base = Math.max(0, base - 1);
    } else if (this.ball.lie === 'bunker') {
      base = this.clubId === 'SW' ? 1 : 0;
    }
    return base;
  }

  private showShotCallout(text: string, color: ColorKey, seconds = 1.6): void {
    this.shotCalloutText = text;
    this.shotCalloutColor = color;
    this.shotCalloutTimer = seconds;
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

  setSpin(spin: SpinType): void {
    if (this.mode !== 'play' || this.ball.inFlight || this.meterPhase !== 'idle' || this.isPuttingView || this.pendingNextHole) {
      return;
    }
    this.selectedSpin = spin;
    this.emitUi();
  }

  cycleSpin(): void {
    const order: readonly SpinType[] = ['none', 'back', 'top', 'draw', 'fade'];
    const idx = order.indexOf(this.selectedSpin);
    this.setSpin(order[(idx + 1) % order.length]);
    this.audio.playClubTick();
  }

  private handleBallStrikerTap(canvasX: number, canvasY: number): boolean {
    if (this.isPuttingView || this.ball.inFlight || this.meterPhase !== 'idle' || this.pendingNextHole) {
      return false;
    }
    const { x, y, w, h } = BALL_STRIKER_BOX;
    if (canvasX < x - 2 || canvasX > x + w + 2 || canvasY < y - 2 || canvasY > y + h + 2) {
      return false;
    }
    // Tap bottom label strip -> cycle cleanly through spin presets
    if (canvasY >= y + h - 13) {
      this.cycleSpin();
      return true;
    }
    // Direct quadrant tap on the dimpled pixel golf ball!
    const cx = x + Math.floor(w / 2);
    const cy = y + 14;
    const dx = canvasX - cx;
    const dy = canvasY - cy;
    let target: SpinType = 'none';
    if (Math.hypot(dx, dy) >= 3.5) {
      if (Math.abs(dy) >= Math.abs(dx)) {
        target = dy < 0 ? 'top' : 'back';
      } else {
        target = dx < 0 ? 'fade' : 'draw';
      }
    }
    // Tapping the already-active quadrant toggles cleanly back to center!
    this.setSpin(this.selectedSpin === target ? 'none' : target);
    this.audio.playClubTick();
    return true;
  }

  /**
   * Direct canvas touch handler (tap-only aiming, zero fast drag!):
   * - Scorecard / Active Swing / Banner: drives Tap 2/3 or continue
   * - Ball Striker widget (bottom-right when idle): sets Back/Top/Draw/Fade spin!
   * - Bottom half: drives Tap 1/2/3 swing
   * - Top half (y < DIVIDER_Y): tap left nudges aim left, tap right nudges aim right!
   */
  handleCanvasPointerDown(canvasX: number, canvasY: number): 'aim-left' | 'aim-right' | 'spin' | 'swing' | 'none' {
    this.audio.unlock();

    if (this.mode === 'scorecard') {
      this.pressAction();
      return 'swing';
    }
    if (this.mode !== 'play') return 'none';

    if (
      this.meterPhase === 'power' ||
      this.meterPhase === 'accuracy' ||
      this.pendingNextHole ||
      (this.bannerTimer > 0 && !this.ball.inFlight)
    ) {
      this.pressAction();
      return 'swing';
    }

    // Check Hot Shots Ball Striker widget BEFORE starting a swing!
    if (this.handleBallStrikerTap(canvasX, canvasY)) {
      return 'spin';
    }

    if (canvasY >= DIVIDER_Y) {
      this.pressAction();
      return 'swing';
    }

    // Top half: pure tap-left / tap-right aiming (2 deg full swing, 1 deg precision on green!)
    if (!this.ball.inFlight && this.meterPhase === 'idle' && canvasY >= MAP_OFFSET_Y) {
      const step = this.isPuttingView ? 1 : 2;
      if (canvasX < NES_WIDTH / 2) {
        this.nudgeAim(-step);
        return 'aim-left';
      } else {
        this.nudgeAim(step);
        return 'aim-right';
      }
    }
    return 'none';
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
      // TAP 1: Start smooth, readable backswing (~1.05s from tick 20 to 100% peak at tick 3)
      this.meterPhase = 'power';
      this.meterPos = METER_PERFECT_TICK;
      this.meterVel = this.isPuttingView ? (this.puttMaxMeters <= 6 ? -13 : -16) : -17;
      this.lockedPowerTick = null;
      this.lockedAccTick = null;
      this.overSwung = false;
      this.lastStrikeGrade = null;
      this.shotCalloutText = null;
      this.shotCalloutTimer = 0;
      this.apexGraceTimer = 0;
      this.golferFrame = 1; // Takeaway!
      this.audio.playMeterStart();
      this.emitUi();
      return;
    }

    if (this.meterPhase === 'power') {
      // TAP 2: Stop backswing & lock power!
      const pTick = Math.max(0, Math.min(METER_PERFECT_TICK - 1, Math.round(this.meterPos)));
      this.lockedPowerTick = pTick;

      if (this.isPuttingView) {
        // Continuous sub-tick putting touch so short & uphill/downhill pace feels silky!
        const puttPower = Math.max(
          0.04,
          Math.min(1.06, (METER_PERFECT_TICK - this.meterPos) / (METER_PERFECT_TICK - 1)),
        );
        this.executeShot(puttPower, 0, 'nice');
      } else {
        const isOver = pTick <= METER_OVERSWING_MAX_TICK;
        this.overSwung = isOver;
        this.meterPhase = 'accuracy';
        // Over-swing whips the downswing back +38% faster & shrinks impact zone to pink-only!
        this.meterVel = isOver ? 29 : 21;
        this.apexGraceTimer = 0;
        this.golferFrame = 3; // Top Coil!
        if (isOver) {
          this.audio.playOverSwingWarn();
          this.showShotCallout('OVER-SWING!', 'CAP_RED', 1.2);
        } else {
          this.audio.playMeterLock();
        }
        this.emitUi();
      }
      return;
    }

    if (this.meterPhase === 'accuracy') {
      // If we just slammed the over-swing wall within 160ms, absorb a slightly-late Tap 2
      // (player still suffers the Over-Swing fast return & tiny pink-only zone!)
      if (this.apexGraceTimer > 0) {
        this.apexGraceTimer = 0;
        return;
      }

      // TAP 3: Evaluate Hot Shots 3-tier strike (PERFECT / NICE / FAST / SLOW / SHANK)!
      const accTick = Math.max(0, Math.min(METER_TICKS - 1, Math.round(this.meterPos)));
      this.lockedAccTick = accTick;
      const power = this.computeLockedSwingPower();
      const { accuracy, grade } = this.evaluateStrike(accTick);
      this.executeShot(power, accuracy, grade);
    }
  }

  private computeLockedSwingPower(): number {
    const pTick = this.lockedPowerTick ?? 6;
    if (pTick <= METER_OVERSWING_MAX_TICK) {
      return 1.03; // Risky over-swing bomber power
    }
    const span = METER_PERFECT_TICK - METER_MAX_POWER_TICK; // 17 ticks
    return Math.max(0.12, Math.min(1.0, (METER_PERFECT_TICK - pTick) / span));
  }

  private evaluateStrike(accTick: number): { accuracy: number; grade: StrikeGrade } {
    const delta = accTick - METER_PERFECT_TICK;
    const absDelta = Math.abs(delta);
    const safeHalf = this.getSafeImpactHalfWidth();

    if (absDelta === 0) {
      return { accuracy: 0, grade: 'perfect' };
    }
    if (absDelta <= safeHalf) {
      return { accuracy: 0, grade: 'nice' };
    }
    if (absDelta >= 6) {
      return { accuracy: delta < 0 ? -1.0 : 1.0, grade: 'shank' };
    }
    if (delta < 0) {
      // Early Tap 3 -> FAST! (Rabbit hook left)
      const severity = Math.min(1.0, (absDelta - safeHalf) / 4.2);
      return { accuracy: -(0.35 + severity * 0.65), grade: 'fast' };
    }
    // Late Tap 3 -> SLOW! (Turtle slice right)
    const severity = Math.min(1.0, (absDelta - safeHalf) / 4.0);
    return { accuracy: 0.35 + severity * 0.65, grade: 'slow' };
  }

  triggerDeterministicSwing(
    power: number,
    accuracy = 0,
    grade: StrikeGrade = 'nice',
    spin: SpinType = this.selectedSpin,
  ): void {
    if (this.mode !== 'play') this.mode = 'play';
    this.bannerText = null;
    this.bannerSubtext = null;
    this.bannerTimer = 0;
    this.pendingNextHole = false;
    this.overSwung = false;
    this.selectedSpin = spin;
    const span = METER_PERFECT_TICK - METER_MAX_POWER_TICK;
    this.lockedPowerTick = Math.max(
      METER_MAX_POWER_TICK,
      Math.round(METER_PERFECT_TICK - power * span),
    );
    this.lockedAccTick = Math.round(METER_PERFECT_TICK + accuracy * 5);
    this.executeShot(power, accuracy, grade);
  }

  private executeShot(power: number, accuracy: number, grade: StrikeGrade): void {
    const club = getClubById(this.clubId);
    const wasBunker = this.ball.lie === 'bunker';
    const activeSpin: SpinType = club.isPutter ? 'none' : this.selectedSpin;
    this.shotStartLie = this.ball.lie;
    this.stroke += 1;
    this.meterPhase = 'locked';
    this.lastStrikeGrade = grade;
    this.golferFrame = 4; // Frame 4: IMPACT!
    this.postImpactTimer = 0;
    this.skyBallProgress = 0;
    this.lastEmittedFlightMeters = -1;

    launchBall(
      this.ball,
      this.hole,
      club,
      power,
      accuracy,
      this.aimDeg,
      this.modifiers,
      grade,
      activeSpin,
      club.isPutter ? this.puttMaxMeters : undefined,
    );
    this.audio.playSwingHit(Boolean(club.isPutter), wasBunker);

    if (!club.isPutter) {
      if (grade === 'perfect') {
        this.audio.playPerfectImpact();
        if (activeSpin === 'back') this.showShotCallout('SUPER BACKSPIN!', 'SKY_BLUE', 1.9);
        else if (activeSpin === 'top') this.showShotCallout('SUPER TOPSPIN!', 'GOLD', 1.9);
        else if (activeSpin === 'draw') this.showShotCallout('SUPER DRAW!', 'PERFECT_PINK', 1.9);
        else if (activeSpin === 'fade') this.showShotCallout('SUPER FADE!', 'PERFECT_PINK', 1.9);
        else this.showShotCallout('PERFECT IMPACT!', 'PERFECT_PINK', 1.8);
      } else if (grade === 'fast') {
        this.audio.playFastMiss();
        this.showShotCallout('FAST! HOOK', 'GOLD', 1.5);
      } else if (grade === 'slow') {
        this.audio.playSlowMiss();
        this.showShotCallout('SLOW! SLICE', 'SKY_BLUE', 1.5);
      } else if (grade === 'shank') {
        this.audio.playShank();
        this.showShotCallout('SHANK!', 'CAP_RED', 1.6);
      }
    }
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
      this.loadHole(this.holeIndex + 2, true, false);
    } else {
      this.saveBestScore(this.totalScore);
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

    if (this.shotCalloutTimer > 0) {
      this.shotCalloutTimer -= FIXED_DT;
      if (this.shotCalloutTimer <= 0) {
        this.shotCalloutTimer = 0;
        this.shotCalloutText = null;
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
      const frac = Math.max(0, Math.min(1, (METER_PERFECT_TICK - this.meterPos) / METER_PERFECT_TICK));
      if (frac > 0.72) this.golferFrame = 3;
      else if (frac > 0.35) this.golferFrame = 2;
      else this.golferFrame = 1;

      if (this.meterPos <= 0) {
        this.meterPos = 0;
        if (this.isPuttingView) {
          this.meterVel = Math.abs(this.meterVel);
        } else {
          // HOT SHOTS OVER-SWING PENALTY! Failing to stop Tap 2 slams the red wall:
          // faster return sweep (+38%), safe impact zone shrinks to 1-tick pink core ONLY!
          this.lockedPowerTick = 0;
          this.overSwung = true;
          this.meterPhase = 'accuracy';
          this.meterVel = 29;
          this.apexGraceTimer = 0.16;
          this.golferFrame = 3;
          this.audio.playOverSwingWarn();
          this.showShotCallout('OVER-SWING!', 'CAP_RED', 1.2);
          this.emitUi();
        }
      } else if (this.isPuttingView && this.meterPos >= METER_PERFECT_TICK) {
        this.meterPos = METER_PERFECT_TICK;
        this.meterVel = -Math.abs(this.meterVel);
      }
    } else if (this.meterPhase === 'accuracy') {
      if (this.apexGraceTimer > 0) {
        this.apexGraceTimer = Math.max(0, this.apexGraceTimer - FIXED_DT);
      }
      this.meterPos += this.meterVel * FIXED_DT;
      this.golferFrame = 3;
      if (this.meterPos >= METER_TICKS - 1) {
        // Missed Tap 3 completely -> Skull SHANK duff!
        this.meterPos = METER_TICKS - 1;
        this.lockedAccTick = METER_TICKS - 1;
        const power = this.computeLockedSwingPower();
        this.executeShot(power, 1.0, 'shank');
      }
    }

    // Ball physics (uses active randomized per-hole wind!)
    if (this.ball.inFlight) {
      const club = getClubById(this.clubId);
      const events = stepBallPhysics(this.ball, this.hole, club, this.modifiers, FIXED_DT, this.wind);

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
          this.showShotCallout('TREE HIT!', 'CAP_RED', 1.2);
        } else if (ev.type === 'leaf_graze') {
          this.audio.playLeafRustle();
          this.showShotCallout('LEAVES!', 'FAIRWAY', 1.1);
        } else if (ev.type === 'lip_out') {
          this.audio.playLipOut();
          this.showShotCallout('LIP OUT!', 'CAP_RED', 1.5);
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

          const isChipIn = this.stroke > 1 && this.shotStartLie !== 'green';
          const callout =
            this.stroke === 1
              ? 'HOLE IN ONE!'
              : isChipIn
                ? 'CHIP IN!'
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
          const landedOnGreenFromOff = ev.terrain === 'green' && this.shotStartLie !== 'green';
          const hitYards = Math.max(
            1,
            metersToYards(distanceMeters(this.hole, this.ball.lastSafePos, this.ball)),
          );
          const leftYards = Math.max(
            1,
            metersToYards(distanceMeters(this.hole, this.ball, this.hole.def.cup)),
          );
          this.resetReadyForNextShot();
          if (landedOnGreenFromOff) {
            this.audio.playNiceOn();
            this.showShotCallout(`NICE ON! ${hitYards}y · ${leftYards}y LEFT`, 'GOLD', 2.8);
          } else {
            this.showShotCallout(`${hitYards}y HIT · ${leftYards}y LEFT`, 'WHITE', 2.8);
          }
        }
      }
    }
  }

  private resetReadyForNextShot(): void {
    this.meterPhase = 'idle';
    this.meterPos = METER_PERFECT_TICK;
    this.lockedPowerTick = null;
    this.lockedAccTick = null;
    this.overSwung = false;
    this.lastStrikeGrade = null;
    this.selectedSpin = 'none';
    this.golferFrame = 0;
    this.postImpactTimer = 0;
    this.skyBallProgress = 0;
    const rem = distanceMeters(this.hole, this.ball, this.hole.def.cup);
    this.clubId = recommendClub(rem, this.ball.lie);
    if (this.ball.lie === 'green') {
      this.puttMaxMeters = computePutterMaxMeters(rem);
    }
    this.aimTowardsCup();
    this.emitUi();
  }

  renderTo(ctx: CanvasRenderingContext2D): void {
    const renderState: RenderState = {
      mode: this.mode,
      hole: this.hole,
      wind: this.wind,
      ball: this.ball,
      club: getClubById(this.clubId),
      aimDeg: this.aimDeg,
      selectedSpin: this.selectedSpin,
      stroke: this.stroke,
      totalScore: this.totalScore,
      totalParSoFar: this.totalParSoFar,
      bestScore: this.bestScore,
      holeScores: this.holeScores,
      holePars: HOLE_DEFS.map((h) => h.par),
      meterPhase: this.meterPhase,
      meterTick: Math.max(0, Math.min(METER_TICKS - 1, Math.round(this.meterPos))),
      lockedPowerTick: this.lockedPowerTick,
      lockedAccTick: this.lockedAccTick,
      safeHalfWidth: this.getSafeImpactHalfWidth(),
      overSwung: this.overSwung,
      lastStrikeGrade: this.lastStrikeGrade,
      shotCalloutText: this.shotCalloutText,
      shotCalloutColor: this.shotCalloutColor,
      golferFrame: this.golferFrame,
      skyBallProgress: this.skyBallProgress,
      isPuttingView: this.isPuttingView,
      puttMaxMeters: this.puttMaxMeters,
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
      totalHoles: HOLE_DEFS.length,
      par: this.hole.def.par,
      stroke: this.stroke,
      totalScore: this.totalScore,
      bestScore: this.bestScore,
      clubId: this.clubId,
      aimDeg: this.aimDeg,
      selectedSpin: this.selectedSpin,
      wind: { ...this.wind },
      lie: this.ball.lie,
      isPuttingView: this.isPuttingView,
      puttMaxMeters: this.puttMaxMeters,
      isHoled: this.pendingNextHole,
      inFlight: this.ball.inFlight,
      meterPhase: this.meterPhase,
      meterTick: Math.round(this.meterPos),
      overSwung: this.overSwung,
      safeHalfWidth: this.getSafeImpactHalfWidth(),
      lastStrikeGrade: this.lastStrikeGrade,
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
