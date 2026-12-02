import './style.css';
import { ClubId } from './data/clubs';
import { GolfEngine, PublicGolfState } from './game/engine';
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
const deckHint = document.getElementById('deck-hint') as HTMLSpanElement;

function syncDeckUi(state: PublicGolfState): void {
  btnMute.textContent = state.muted ? 'SND OFF' : 'SND ON';
  btnClubUp.disabled = state.isPuttingView || state.mode !== 'play';
  btnClubDown.disabled = state.isPuttingView || state.mode !== 'play';

  if (state.mode === 'scorecard') {
    btnSwing.textContent = 'PLAY AGAIN';
    btnSwing.classList.remove('is-active-meter');
    deckHint.textContent = '3-HOLE ROUND COMPLETE';
    return;
  }

  if (state.bannerText && !state.inFlight && state.meterPhase === 'idle') {
    btnSwing.textContent = 'CONTINUE';
    btnSwing.classList.remove('is-active-meter');
    deckHint.textContent = state.bannerText;
    return;
  }

  if (state.inFlight) {
    btnSwing.textContent = 'IN FLIGHT...';
    btnSwing.classList.remove('is-active-meter');
    deckHint.textContent = `${state.distanceToCupMeters}M TO PIN`;
    return;
  }

  if (state.meterPhase === 'idle') {
    btnSwing.textContent = state.isPuttingView ? 'PUTT' : 'SWING';
    btnSwing.classList.remove('is-active-meter');
    deckHint.textContent = state.isPuttingView
      ? 'TAP PUTT: 1 START · 2 POWER'
      : 'TAP SWING: 1 START · 2 PWR · 3 SNAP';
  } else if (state.meterPhase === 'power') {
    btnSwing.textContent = state.isPuttingView ? 'HIT PUTT!' : 'SET POWER!';
    btnSwing.classList.add('is-active-meter');
    deckHint.textContent = state.isPuttingView ? 'LOCK PUTT STRENGTH' : 'LOCK POWER NOW';
  } else if (state.meterPhase === 'accuracy') {
    btnSwing.textContent = 'SNAP NOW!';
    btnSwing.classList.add('is-active-meter');
    deckHint.textContent = 'HIT WHITE MARKER FOR STRAIGHT';
  } else {
    btnSwing.textContent = 'SWING';
    btnSwing.classList.remove('is-active-meter');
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
