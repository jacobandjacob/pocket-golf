import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = process.cwd();
const roundArg = process.argv.find((a) => a.startsWith('--round='))?.split('=')[1] ?? '1';
const OUT_DIR = path.join(ROOT, 'captures', `round-${roundArg}`);
fs.mkdirSync(OUT_DIR, { recursive: true });

function resolveChromiumExecutable() {
  try {
    const defPath = chromium.executablePath();
    if (defPath && fs.existsSync(defPath)) return defPath;
  } catch {
    // fall through
  }
  const cacheDir = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  if (fs.existsSync(cacheDir)) {
    const entries = fs
      .readdirSync(cacheDir)
      .filter((n) => n.startsWith('chromium_headless_shell-'))
      .sort()
      .reverse();
    for (const dir of entries) {
      const candidate = path.join(
        cacheDir,
        dir,
        'chrome-headless-shell-mac-arm64',
        'chrome-headless-shell',
      );
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for dev server at ${url}`);
}

async function startVite(port) {
  const proc = spawn('npx', ['vite', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  proc.stdout.on('data', (d) => (logs += d.toString()));
  proc.stderr.on('data', (d) => (logs += d.toString()));
  try {
    await waitForServer(`http://127.0.0.1:${port}/`);
  } catch (err) {
    proc.kill('SIGTERM');
    throw new Error(`${err.message}\nVite logs:\n${logs}`);
  }
  return proc;
}

async function auditMobileLayout(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const canvas = document.getElementById('game-canvas');
    const deck = document.getElementById('control-deck');
    const cRect = canvas.getBoundingClientRect();
    const dRect = deck.getBoundingClientRect();

    const buttons = Array.from(document.querySelectorAll('#control-deck button')).map((btn) => {
      const r = btn.getBoundingClientRect();
      return {
        id: btn.id,
        width: Math.round(r.width),
        height: Math.round(r.height),
        meetsMin48: r.width >= 47.5 && r.height >= 47.5,
      };
    });

    const deckChildren = Array.from(deck.children).map((el) => el.getBoundingClientRect());
    let maxVerticalDeckGapPx = 0;
    for (let i = 1; i < deckChildren.length; i++) {
      const gap = Math.round(deckChildren[i].top - deckChildren[i - 1].bottom);
      if (gap > maxVerticalDeckGapPx) maxVerticalDeckGapPx = gap;
    }

    const hasVerticalOverflow = doc.scrollHeight > window.innerHeight + 1;
    const hasHorizontalOverflow = doc.scrollWidth > window.innerWidth + 1;
    const canvasOccludedByControls = dRect.top < cRect.bottom - 1;
    const allButtonsMeet48 = buttons.every((b) => b.meetsMin48);

    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      canvasRect: {
        x: Math.round(cRect.x),
        y: Math.round(cRect.y),
        w: Math.round(cRect.width),
        h: Math.round(cRect.height),
      },
      deckRect: {
        x: Math.round(dRect.x),
        y: Math.round(dRect.y),
        w: Math.round(dRect.width),
        h: Math.round(dRect.height),
      },
      maxVerticalDeckGapPx,
      hasVerticalOverflow,
      hasHorizontalOverflow,
      canvasOccludedByControls,
      allButtonsMeet48,
      buttons,
    };
  });
}

async function run() {
  const port = 5179;
  const baseUrl = `http://127.0.0.1:${port}`;
  const server = await startVite(port);
  const execPath = resolveChromiumExecutable();

  const consoleErrors = [];
  const pageErrors = [];

  const browser = await chromium.launch({
    executablePath: execPath,
    headless: true,
  });

  try {
    // 1. Primary Mobile Portrait (390x844 @ 2x DPR, touch enabled)
    const ctx390 = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    });
    const page = await ctx390.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // Capture Hole 2 Tee (anchor apples-to-apples + full mobile)
    await page.goto(`${baseUrl}/?hole=2&state=tee`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(OUT_DIR, 'mobile-tee-hole2.png') });
    await page.locator('#game-canvas').screenshot({ path: path.join(OUT_DIR, 'canvas-hole2.png') });
    const mobile390Audit = await auditMobileLayout(page);

    // Contact sheet (canvas crop)
    await page.goto(`${baseUrl}/?mode=contact-sheet`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(80);
    await page.locator('#game-canvas').screenshot({ path: path.join(OUT_DIR, 'contact-sheet.png') });

    // Debug regions (canvas crop)
    await page.goto(`${baseUrl}/?hole=2&state=tee&debug=regions`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(80);
    await page.locator('#game-canvas').screenshot({ path: path.join(OUT_DIR, 'debug-regions.png') });

    // All 3 holes + Flight, Bunker, Putting Green, Scorecard
    const states = [
      ['?hole=1&state=tee', 'mobile-hole1.png'],
      ['?hole=3&state=tee', 'mobile-hole3.png'],
      ['?hole=2&state=flight', 'mobile-flight.png'],
      ['?hole=2&state=bunker', 'mobile-bunker.png'],
      ['?hole=2&state=green', 'mobile-green.png'],
      ['?state=scorecard', 'mobile-scorecard.png'],
    ];
    for (const [qs, file] of states) {
      await page.goto(`${baseUrl}/${qs}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(80);
      await page.screenshot({ path: path.join(OUT_DIR, file) });
    }

    // 2. Compact Mobile Portrait (360x640)
    const ctx360 = await browser.newContext({
      viewport: { width: 360, height: 640 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    });
    const compactPage = await ctx360.newPage();
    compactPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    compactPage.on('pageerror', (err) => pageErrors.push(err.message));
    await compactPage.goto(`${baseUrl}/?hole=2&state=tee`, { waitUntil: 'networkidle' });
    await compactPage.waitForTimeout(100);
    await compactPage.screenshot({ path: path.join(OUT_DIR, 'mobile-compact-hole2.png') });
    const mobile360Audit = await auditMobileLayout(compactPage);
    await ctx360.close();

    // 3. Touch Interaction & Deterministic Gameplay Assertions + Frame Timing
    await page.goto(`${baseUrl}/?hole=1&state=tee`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(80);

    // Touch test: tap AIM right, tap CLUB down, tap SWING to start meter
    const beforeTouch = await page.evaluate(() => window.__golf.getState());
    await page.locator('#btn-aim-right').tap();
    await page.locator('#btn-club-down').tap();
    await page.locator('#btn-swing').tap();
    const afterTouch = await page.evaluate(() => window.__golf.getState());

    const touchAssertions = {
      aimChangedOnTap: afterTouch.aimDeg !== beforeTouch.aimDeg,
      clubChangedOnTap: afterTouch.clubId !== beforeTouch.clubId,
      meterStartedOnTap: afterTouch.meterPhase === 'power',
    };

    // Deterministic physics test 1: Straight drive on Hole 1 lands cleanly on fairway
    const hole1Drive = await page.evaluate(() => {
      window.__golf.loadHole(1);
      window.__golf.setAim(0);
      window.__golf.setClub('1W');
      const start = window.__golf.getState();
      window.__golf.swing(0.85, 0);
      let s = window.__golf.getState();
      for (let i = 0; i < 420 && s.inFlight; i++) {
        s = window.__golf.step(1);
      }
      return {
        startDist: start.distanceToCupMeters,
        endDist: s.distanceToCupMeters,
        endLie: s.lie,
        stroke: s.stroke,
        inFlight: s.inFlight,
      };
    });

    // Deterministic physics test 2: Water shot on Hole 2 triggers +1 penalty & drop
    const hole2Water = await page.evaluate(() => {
      window.__golf.loadHole(2);
      window.__golf.setAim(0);
      window.__golf.setClub('1W');
      window.__golf.swing(0.95, 0);
      let s = window.__golf.getState();
      let sawWaterBanner = false;
      for (let i = 0; i < 420 && s.inFlight; i++) {
        s = window.__golf.step(1);
        if (s.bannerText && s.bannerText.includes('WATER')) sawWaterBanner = true;
      }
      if (s.bannerText && s.bannerText.includes('WATER')) sawWaterBanner = true;
      return {
        sawWaterBanner,
        strokeAfterPenalty: s.stroke,
        endLie: s.lie,
      };
    });

    // Deterministic physics test 3: Putt on green drops cleanly into cup!
    await page.goto(`${baseUrl}/?hole=1&state=green`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(60);
    const puttDrop = await page.evaluate(() => {
      const before = window.__golf.getState();
      // Slight aim compensation left of slope, ~42% power for ~8.3m putt
      window.__golf.setAim(before.aimDeg - 3);
      window.__golf.swing(0.44, 0);
      let s = window.__golf.getState();
      for (let i = 0; i < 360 && s.inFlight; i++) {
        s = window.__golf.step(1);
      }
      return {
        beforeDist: before.distanceToCupMeters,
        afterDist: s.distanceToCupMeters,
        bannerText: s.bannerText,
        holed: s.bannerText !== null && !s.inFlight && s.distanceToCupMeters < 0.2,
      };
    });

    // Frame step benchmark (120 simulated + rendered frames)
    const perfMs = await page.evaluate(() => {
      window.__golf.loadHole(2);
      const t0 = performance.now();
      for (let i = 0; i < 120; i++) {
        window.__golf.step(1);
      }
      return Number((performance.now() - t0).toFixed(2));
    });

    await ctx390.close();

    const metrics = {
      round: roundArg,
      timestamp: new Date().toISOString(),
      consoleErrors,
      pageErrors,
      mobile390Audit,
      mobile360Audit,
      touchAssertions,
      gameplayAssertions: {
        hole1Drive,
        hole2Water,
        puttDrop,
      },
      perf: {
        frames120TotalMs: perfMs,
        avgFrameMs: Number((perfMs / 120).toFixed(3)),
        estimatedHeadroomFps: Math.round(1000 / Math.max(0.1, perfMs / 120)),
      },
    };

    fs.writeFileSync(path.join(OUT_DIR, 'metrics.json'), JSON.stringify(metrics, null, 2));
    console.log(`Captured round-${roundArg} -> ${OUT_DIR}`);
    console.log(
      JSON.stringify(
        {
          consoleErrors: consoleErrors.length,
          pageErrors: pageErrors.length,
          mobile390Ok:
            !mobile390Audit.hasVerticalOverflow &&
            !mobile390Audit.hasHorizontalOverflow &&
            !mobile390Audit.canvasOccludedByControls &&
            mobile390Audit.allButtonsMeet48,
          mobile360Ok:
            !mobile360Audit.hasVerticalOverflow &&
            !mobile360Audit.hasHorizontalOverflow &&
            !mobile360Audit.canvasOccludedByControls &&
            mobile360Audit.allButtonsMeet48,
          touchAssertions,
          hole1Drive,
          hole2Water,
          puttDrop,
          avgFrameMs: metrics.perf.avgFrameMs,
        },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
