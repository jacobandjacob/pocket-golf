import './style.css';
import { ClubId, getClubById } from './data/clubs';
import { metersToYards } from './data/holes';
import { GolfEngine, PublicGolfState } from './game/engine';
import { renderPixelTextToCanvas } from './render/font8x8';
import { PALETTE } from './render/palette';
import { NES_HEIGHT, NES_WIDTH } from './render/pixelBuffer';
import { FIXED_DT, SpinType, StrikeGrade } from './sim/physics';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d', { alpha: false })!;
ctx.imageSmoothingEnabled = false;

const btnClubDown = document.getElementById('btn-club-down') as HTMLButtonElement;
const btnClubPill = document.getElementById('btn-club-pill') as HTMLButtonElement;
const btnClubUp = document.getElementById('btn-club-up') as HTMLButtonElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
const btnReset = document.getElementById('btn-reset') as HTMLButtonElement;

// Crisp pixel-art bitmap label canvases (zero AA system fonts!)
const lblClubDown = document.getElementById('lbl-club-down') as HTMLCanvasElement;
const lblClub = document.getElementById('lbl-club') as HTMLCanvasElement;
const lblClubUp = document.getElementById('lbl-club-up') as HTMLCanvasElement;
const lblMute = document.getElementById('lbl-mute') as HTMLCanvasElement;
const lblReset = document.getElementById('lbl-reset') as HTMLCanvasElement;

renderPixelTextToCanvas(lblReset, 'RST', PALETTE.WHITE, 2, true);

let lastClubKey = '';
let lastMuteKey = '';
let lastDisabledKey = '';

function syncDeckUi(state: PublicGolfState): void {
  const canClub =
    state.mode === 'play' &&
    !state.inFlight &&
    !state.isHoled &&
    state.meterPhase === 'idle' &&
    !state.isPuttingView;

  const muteText = state.muted ? 'OFF' : 'SND';
  const muteCol = state.muted ? PALETTE.CAP_RED : PALETTE.WHITE;
  const muteKey = `${muteText}|${muteCol}`;
  if (muteKey !== lastMuteKey) {
    lastMuteKey = muteKey;
    renderPixelTextToCanvas(lblMute, muteText, muteCol, 2, true);
  }

  const club = getClubById(state.clubId);
  const clubYards = metersToYards(
    state.isPuttingView && club.isPutter ? state.puttMaxMeters : club.maxTotalMeters,
  );
  const clubText =
    state.mode === 'scorecard'
      ? 'REPLAY'
      : state.isHoled
        ? state.holeNumber < state.totalHoles
          ? 'NEXT HOLE'
          : 'SCORECARD'
        : `${club.id} ${clubYards}y`;
  const clubCol =
    state.mode === 'scorecard' || state.isHoled
      ? PALETTE.GOLD
      : state.isPuttingView
        ? PALETTE.FAIRWAY
        : PALETTE.WHITE;
  const clubKey = `${clubText}|${clubCol}`;
  if (clubKey !== lastClubKey) {
    lastClubKey = clubKey;
    renderPixelTextToCanvas(lblClub, clubText, clubCol, 2, true);
  }

  const disabledKey = `${canClub}|${state.isHoled}|${state.mode}`;
  if (disabledKey !== lastDisabledKey) {
    lastDisabledKey = disabledKey;
    btnClubDown.disabled = !canClub;
    btnClubUp.disabled = !canClub;
    btnClubPill.disabled = state.mode === 'play' && !canClub && !state.isHoled;
    const arrowCol = canClub ? PALETTE.SKY_BLUE : PALETTE.DARK_BLUE;
    renderPixelTextToCanvas(lblClubDown, '◀', arrowCol, 2, false);
    renderPixelTextToCanvas(lblClubUp, '▶', arrowCol, 2, false);
  }
}

const engine = new GolfEngine(syncDeckUi);
syncDeckUi(engine.getPublicState());

function bindTapButton(btn: HTMLButtonElement, action: () => void): void {
  const stop = () => btn.classList.remove('is-pressed');
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    engine.audio.unlock();
    btn.classList.add('is-pressed');
    action();
  });
  btn.addEventListener('pointerup', stop);
  btn.addEventListener('pointercancel', stop);
  btn.addEventListener('pointerleave', stop);
}

bindTapButton(btnClubDown, () => engine.cycleClub(1));
bindTapButton(btnClubUp, () => engine.cycleClub(-1));
bindTapButton(btnClubPill, () => {
  if (engine.mode === 'scorecard' || engine.pendingNextHole) {
    engine.pressAction();
  } else {
    engine.cycleClub(-1);
  }
});
bindTapButton(btnMute, () => {
  engine.audio.toggleMute();
  syncDeckUi(engine.getPublicState());
});
bindTapButton(btnReset, () => {
  engine.audio.playBlip();
  engine.restartRound();
});

// Direct canvas touch interaction (pure crisp taps, zero fast drag!):
// - Top half: tap left side nudges aim left, tap right side nudges aim right!
// - Bottom half (or anywhere during active swing): tap drives 3-click swing!
function getCanvasCoords(e: PointerEvent): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * NES_WIDTH,
    y: ((e.clientY - rect.top) / rect.height) * NES_HEIGHT,
  };
}

canvas.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary) return; // Ignore stray second-finger / palm touches!
  e.preventDefault();
  const { x, y } = getCanvasCoords(e);
  engine.handleCanvasPointerDown(x, y);
});

// Full desktop keyboard support
window.addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', ' '].includes(e.key)) {
    e.preventDefault();
  }
  engine.audio.unlock();
  switch (e.key) {
    case 'ArrowLeft':
    case 'a':
    case 'A':
      engine.nudgeAim(-2);
      break;
    case 'ArrowRight':
    case 'd':
    case 'D':
      engine.nudgeAim(2);
      break;
    case 'ArrowUp':
    case 'w':
    case 'W':
      engine.cycleClub(-1);
      break;
    case 'ArrowDown':
    case 's':
    case 'S':
      engine.cycleClub(1);
      break;
    case ' ':
    case 'Enter':
      engine.pressAction();
      break;
    case 'x':
    case 'X':
      engine.cycleSpin();
      break;
    case 'm':
    case 'M':
      engine.audio.toggleMute();
      syncDeckUi(engine.getPublicState());
      break;
    case 'r':
    case 'R':
      engine.restartRound();
      break;
  }
});

// Deterministic inspection API (window.__golf)
declare global {
  interface Window {
    __golf: {
      step: (frames?: number) => PublicGolfState;
      setAim: (deg: number) => PublicGolfState;
      setClub: (id: ClubId) => PublicGolfState;
      setSpin: (spin: SpinType) => PublicGolfState;
      swing: (power: number, accuracy?: number, grade?: StrikeGrade, spin?: SpinType) => PublicGolfState;
      loadHole: (num: number, deterministicWind?: boolean) => PublicGolfState;
      pressAction: () => PublicGolfState;
      getState: () => PublicGolfState;
      renderNow: () => void;
    };
  }
}

window.__golf = {
  step(frames = 1) {
    engine.step(frames);
    engine.renderTo(ctx);
    return engine.getPublicState();
  },
  setAim(deg: number) {
    engine.setAim(deg);
    engine.renderTo(ctx);
    return engine.getPublicState();
  },
  setClub(id: ClubId) {
    engine.setClub(id);
    engine.renderTo(ctx);
    return engine.getPublicState();
  },
  setSpin(spin: SpinType) {
    engine.setSpin(spin);
    engine.renderTo(ctx);
    return engine.getPublicState();
  },
  swing(power: number, accuracy = 0, grade: StrikeGrade = 'nice', spin?: SpinType) {
    engine.triggerDeterministicSwing(power, accuracy, grade, spin ?? engine.selectedSpin);
    engine.renderTo(ctx);
    return engine.getPublicState();
  },
  loadHole(num: number, deterministicWind = true) {
    engine.loadHole(num, false, deterministicWind);
    engine.renderTo(ctx);
    return engine.getPublicState();
  },
  pressAction() {
    engine.pressAction(true);
    engine.renderTo(ctx);
    return engine.getPublicState();
  },
  getState() {
    return engine.getPublicState();
  },
  renderNow() {
    engine.renderTo(ctx);
  },
};

// Fixed 60 Hz animation loop
let lastTime = performance.now();
let accum = 0;
function loop(now: number): void {
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  accum += dt;
  while (accum >= FIXED_DT) {
    engine.step(1);
    accum -= FIXED_DT;
  }
  engine.renderTo(ctx);
  requestAnimationFrame(loop);
}

engine.renderTo(ctx);
requestAnimationFrame(loop);
