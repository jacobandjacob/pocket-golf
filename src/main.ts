import './style.css';
import { ClubId, getClubById } from './data/clubs';
import { GolfEngine, PublicGolfState } from './game/engine';
import { renderPixelTextToCanvas } from './render/font8x8';
import { PALETTE } from './render/palette';
import { NES_HEIGHT, NES_WIDTH } from './render/pixelBuffer';
import { FIXED_DT } from './sim/physics';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d', { alpha: false })!;
ctx.imageSmoothingEnabled = false;

const btnAimLeft = document.getElementById('btn-aim-left') as HTMLButtonElement;
const btnAimRight = document.getElementById('btn-aim-right') as HTMLButtonElement;
const btnClubUp = document.getElementById('btn-club-up') as HTMLButtonElement;
const btnClubDown = document.getElementById('btn-club-down') as HTMLButtonElement;
const btnSwing = document.getElementById('btn-swing') as HTMLButtonElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
const btnReset = document.getElementById('btn-reset') as HTMLButtonElement;

// Pixel-art bitmap label canvases (ZERO anti-aliased system fonts on mobile deck!)
const lblTelemetry = document.getElementById('lbl-telemetry') as HTMLCanvasElement;
const lblHint = document.getElementById('lbl-hint') as HTMLCanvasElement;
const lblPodAim = document.getElementById('lbl-pod-aim') as HTMLCanvasElement;
const lblPodClub = document.getElementById('lbl-pod-club') as HTMLCanvasElement;
const lblAimLeft = document.getElementById('lbl-aim-left') as HTMLCanvasElement;
const lblAimRight = document.getElementById('lbl-aim-right') as HTMLCanvasElement;
const lblClubUp = document.getElementById('lbl-club-up') as HTMLCanvasElement;
const lblClubDown = document.getElementById('lbl-club-down') as HTMLCanvasElement;
const lblSwing = document.getElementById('lbl-swing') as HTMLCanvasElement;
const lblMute = document.getElementById('lbl-mute') as HTMLCanvasElement;
const lblBadge = document.getElementById('lbl-badge') as HTMLCanvasElement;
const lblReset = document.getElementById('lbl-reset') as HTMLCanvasElement;

const ARROW_ACCENTS: Record<string, string> = {
  '◀': PALETTE.SKY_BLUE,
  '▶': PALETTE.SKY_BLUE,
  '▲': PALETTE.SKY_BLUE,
  '▼': PALETTE.SKY_BLUE,
};

// Render static crisp 8-bit labels once
renderPixelTextToCanvas(lblPodAim, 'AIM', PALETTE.SKY_BLUE, 1);
renderPixelTextToCanvas(lblPodClub, 'CLUB', PALETTE.SKY_BLUE, 1);
renderPixelTextToCanvas(lblAimLeft, '◀', PALETTE.SKY_BLUE, 3, ARROW_ACCENTS);
renderPixelTextToCanvas(lblAimRight, '▶', PALETTE.SKY_BLUE, 3, ARROW_ACCENTS);
renderPixelTextToCanvas(lblClubUp, '▲', PALETTE.SKY_BLUE, 3, ARROW_ACCENTS);
renderPixelTextToCanvas(lblClubDown, '▼', PALETTE.SKY_BLUE, 3, ARROW_ACCENTS);
renderPixelTextToCanvas(lblBadge, 'NES GOLF', PALETTE.HUD_BLUE, 1);
renderPixelTextToCanvas(lblReset, 'RESET', PALETTE.WHITE, 1);

let lastTelemetryKey = '';
let lastHintKey = '';
let lastSwingKey = '';
let lastMuteKey = '';
let lastBtnStateKey = '';

function syncDeckUi(state: PublicGolfState): void {
  const muteText = state.muted ? 'SND OFF' : 'SND ON';
  if (muteText !== lastMuteKey) {
    lastMuteKey = muteText;
    renderPixelTextToCanvas(lblMute, muteText, state.muted ? PALETTE.FLAG_RED : PALETTE.WHITE, 1);
  }

  const canAim = state.mode === 'play' && !state.inFlight && state.meterPhase === 'idle';
  const canClub = canAim && !state.isPuttingView;
  const btnStateKey = `${canAim}|${canClub}`;
  if (btnStateKey !== lastBtnStateKey) {
    lastBtnStateKey = btnStateKey;
    btnAimLeft.disabled = !canAim;
    btnAimRight.disabled = !canAim;
    btnClubUp.disabled = !canClub;
    btnClubDown.disabled = !canClub;

    // Render directional arrows strictly using locked palette tokens (no CSS opacity blending!)
    const aimCol = canAim ? PALETTE.SKY_BLUE : PALETTE.DARK_BLUE;
    const clubCol = canClub ? PALETTE.SKY_BLUE : PALETTE.DARK_BLUE;
    renderPixelTextToCanvas(lblAimLeft, '◀', aimCol, 3);
    renderPixelTextToCanvas(lblAimRight, '▶', aimCol, 3);
    renderPixelTextToCanvas(lblClubUp, '▲', clubCol, 3);
    renderPixelTextToCanvas(lblClubDown, '▼', clubCol, 3);
  }

  // Live crisp 8-bit telemetry bar (club yardage + aim + lie)
  const club = getClubById(state.clubId);
  const aimSign = state.aimDeg > 0 ? `+${state.aimDeg}` : `${state.aimDeg}`;
  const lieTag = state.lie.toUpperCase();
  const telemetryText =
    state.mode === 'scorecard'
      ? `TOTAL ${state.totalScore} · 3 HOLES`
      : `${club.id} ${club.maxTotalMeters}m · AIM ${aimSign} · ${lieTag}`;
  const telemetryColor =
    state.lie === 'bunker' ? PALETTE.SAND : state.isPuttingView ? PALETTE.FAIRWAY : PALETTE.WHITE;
  const telemetryKey = `${telemetryText}|${telemetryColor}`;
  if (telemetryKey !== lastTelemetryKey) {
    lastTelemetryKey = telemetryKey;
    renderPixelTextToCanvas(lblTelemetry, telemetryText, telemetryColor, 1);
  }

  let swingText = 'SWING';
  let swingColor: string = PALETTE.WHITE;
  let hintText = '1 START · 2 PWR · 3 SNAP';
  let hintColor: string = PALETTE.SKY_BLUE;
  let activeMeter = false;

  if (state.mode === 'scorecard') {
    swingText = 'PLAY AGAIN';
    swingColor = PALETTE.GOLD;
    hintText = 'ROUND COMPLETE';
  } else if (state.bannerText && !state.inFlight && state.meterPhase === 'idle') {
    swingText = 'CONTINUE';
    swingColor = PALETTE.GOLD;
    hintText = state.bannerText;
    hintColor = PALETTE.GOLD;
  } else if (state.inFlight) {
    swingText = 'IN FLIGHT';
    swingColor = PALETTE.SKY_BLUE;
    hintText = `${Math.max(1, Math.round(state.distanceToCupMeters))}m TO PIN`;
  } else if (state.meterPhase === 'idle') {
    swingText = state.isPuttingView ? 'PUTT' : 'SWING';
    hintText = state.isPuttingView ? '1 START · 2 LOCK PUTT' : '1 START · 2 PWR · 3 SNAP';
  } else if (state.meterPhase === 'power') {
    swingText = state.isPuttingView ? 'HIT PUTT!' : 'LOCK POWER';
    swingColor = PALETTE.GOLD;
    hintText = state.isPuttingView ? 'TAP FOR PUTT STRENGTH' : 'TAP TO LOCK POWER';
    hintColor = PALETTE.GOLD;
    activeMeter = true;
  } else if (state.meterPhase === 'accuracy') {
    swingText = 'SNAP NOW!';
    swingColor = PALETTE.GOLD;
    hintText = 'HIT WHITE MARKER';
    hintColor = PALETTE.GOLD;
    activeMeter = true;
  }

  btnSwing.classList.toggle('is-active-meter', activeMeter);

  const swingKey = `${swingText}|${swingColor}`;
  if (swingKey !== lastSwingKey) {
    lastSwingKey = swingKey;
    renderPixelTextToCanvas(lblSwing, swingText, swingColor, 2);
  }

  const hintKey = `${hintText}|${hintColor}`;
  if (hintKey !== lastHintKey) {
    lastHintKey = hintKey;
    renderPixelTextToCanvas(lblHint, hintText, hintColor, 1);
  }
}

const engine = new GolfEngine(syncDeckUi);
syncDeckUi(engine.getPublicState());

// Zero-latency pointerdown helper with optional hold-to-repeat for aiming
function bindHoldButton(btn: HTMLButtonElement, action: () => void, repeatMs = 0): void {
  let delayTimer: number | null = null;
  let repeatTimer: number | null = null;

  const stop = () => {
    btn.classList.remove('is-pressed');
    if (delayTimer !== null) {
      window.clearTimeout(delayTimer);
      delayTimer = null;
    }
    if (repeatTimer !== null) {
      window.clearInterval(repeatTimer);
      repeatTimer = null;
    }
  };

  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    engine.audio.unlock();
    btn.classList.add('is-pressed');
    action();
    if (repeatMs > 0) {
      delayTimer = window.setTimeout(() => {
        repeatTimer = window.setInterval(action, repeatMs);
      }, 170);
    }
  });
  btn.addEventListener('pointerup', stop);
  btn.addEventListener('pointercancel', stop);
  btn.addEventListener('pointerleave', stop);
}

bindHoldButton(btnAimLeft, () => engine.nudgeAim(-2), 55);
bindHoldButton(btnAimRight, () => engine.nudgeAim(2), 55);
bindHoldButton(btnClubUp, () => engine.cycleClub(-1));
bindHoldButton(btnClubDown, () => engine.cycleClub(1));
bindHoldButton(btnSwing, () => engine.pressAction());
bindHoldButton(btnMute, () => {
  engine.audio.toggleMute();
  syncDeckUi(engine.getPublicState());
});
bindHoldButton(btnReset, () => {
  engine.audio.playBlip();
  engine.restartRound();
});

// Intuitive bonus: tap directly on the overhead map to aim toward that point
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  engine.audio.unlock();
  const rect = canvas.getBoundingClientRect();
  const nx = ((e.clientX - rect.left) / rect.width) * NES_WIDTH;
  const ny = ((e.clientY - rect.top) / rect.height) * NES_HEIGHT;
  engine.aimAtCanvasPoint(nx, ny);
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
      swing: (power: number, accuracy?: number) => PublicGolfState;
      loadHole: (num: number) => PublicGolfState;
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
  swing(power: number, accuracy = 0) {
    engine.triggerDeterministicSwing(power, accuracy);
    engine.renderTo(ctx);
    return engine.getPublicState();
  },
  loadHole(num: number) {
    engine.loadHole(num, false);
    engine.renderTo(ctx);
    return engine.getPublicState();
  },
  pressAction() {
    engine.pressAction();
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
