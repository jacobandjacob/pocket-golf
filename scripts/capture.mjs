import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = process.cwd();
const roundArg = process.argv.find((a) => a.startsWith('--round='))?.split('=')[1] ?? 'v2-R1';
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

    const hasVerticalOverflow = doc.scrollHeight > window.innerHeight + 1;
    const hasHorizontalOverflow = doc.scrollWidth > window.innerWidth + 1;
    const canvasOccludedByControls = dRect.top < cRect.bottom - 1;
    const allButtonsMeet48 = buttons.every((b) => b.meetsMin48);
    const canvasHeightSharePct = Number(((cRect.height / window.innerHeight) * 100).toFixed(1));
    const deckHeightSharePct = Number(((dRect.height / window.innerHeight) * 100).toFixed(1));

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
      canvasHeightSharePct,
      deckHeightSharePct,
      canvasDominatesViewport: canvasHeightSharePct >= 82,
      hasVerticalOverflow,
      hasHorizontalOverflow,
      canvasOccludedByControls,
      allButtonsMeet48,
      buttons,
    };
  });
}

async function run() {
  const port = 5181;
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

    // Capture Hole 2 Tee (full mobile portrait)
    await page.goto(`${baseUrl}/?hole=2&state=tee`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(OUT_DIR, 'mobile-tee-hole2.png') });
    await page.locator('#game-canvas').screenshot({ path: path.join(OUT_DIR, 'canvas-hole2.png') });
    const mobile390Audit = await auditMobileLayout(page);

    // 7-Frame Contact sheet
    await page.goto(`${baseUrl}/?mode=contact-sheet`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(80);
    await page.locator('#game-canvas').screenshot({ path: path.join(OUT_DIR, 'contact-sheet.png') });

    // Variety of 9-hole course + Flight, Bunker, Putting Green, Holed, Scorecard
    const states = [
      ['?hole=1&state=tee', 'mobile-hole1.png'],
      ['?hole=4&state=tee', 'mobile-hole4-par5.png'],
      ['?hole=5&state=tee', 'mobile-hole5-dogleg.png'],
      ['?hole=6&state=tee', 'mobile-hole6-island.png'],
      ['?hole=7&state=tee', 'mobile-hole7-fork.png'],
      ['?hole=9&state=tee', 'mobile-hole9-cape.png'],
      ['?hole=2&state=flight', 'mobile-flight.png'],
      ['?hole=2&state=bunker', 'mobile-bunker.png'],
      ['?hole=2&state=green', 'mobile-green.png'],
      ['?hole=2&state=holed', 'mobile-holed.png'],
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

    // 3. Direct Canvas Touch + Bottom Club Bar + Deterministic Physics Assertions
    await page.goto(`${baseUrl}/?hole=1&state=tee`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(80);

    const beforeTouch = await page.evaluate(() => window.__golf.getState());
    const cBox = await page.locator('#game-canvas').boundingBox();
    // Tap on top-right of the hole map to aim directly via touch!
    await page.touchscreen.tap(cBox.x + cBox.width * 0.72, cBox.y + cBox.height * 0.25);
    await page.locator('#btn-club-down').tap();
    // Tap anywhere on the bottom golfer scene to start 3-click swing!
    await page.touchscreen.tap(cBox.x + cBox.width * 0.5, cBox.y + cBox.height * 0.76);
    const afterTouch = await page.evaluate(() => window.__golf.getState());

    const touchAssertions = {
      aimChangedOnMapTap: afterTouch.aimDeg !== beforeTouch.aimDeg,
      clubChangedOnBarTap: afterTouch.clubId !== beforeTouch.clubId,
      meterStartedOnSceneTap: afterTouch.meterPhase === 'power',
    };

    // Explicit 3-tap swing consistency test (Tap 1 -> power, Tap 2 -> accuracy, Tap 3 -> launch,
    // PLUS verify apex grace absorbs a slightly-late Tap 2 at 100% without premature Tap 3!)
    const threeTapConsistency = await page.evaluate(() => {
      window.__golf.loadHole(1);
      const s0 = window.__golf.getState();
      const s1 = window.__golf.pressAction(); // Tap 1: start backswing
      window.__golf.step(30); // ~0.5s backswing
      const s2 = window.__golf.pressAction(); // Tap 2: stop backswing
      window.__golf.step(20); // ~0.33s downswing
      const s3 = window.__golf.pressAction(); // Tap 3: hit!

      // Over-Swing penalty check: failing to stop backswing slams wall -> sets overSwung=true & safeHalfWidth=0!
      window.__golf.loadHole(1);
      window.__golf.pressAction(); // Tap 1
      let sa = window.__golf.getState();
      for (let i = 0; i < 120 && sa.meterPhase === 'power'; i++) {
        sa = window.__golf.step(1);
      }
      const overSwingTriggered = sa.overSwung === true && sa.safeHalfWidth === 0;
      window.__golf.step(4); // ~66ms after wall-slam
      const afterLateTap2 = window.__golf.pressAction(); // Grace window absorbs slightly-late Tap 2, still overSwung!

      // Club/Lie dynamic impact zone check: PW wider than 1W!
      window.__golf.loadHole(1);
      const driverSafe = window.__golf.setClub('1W').safeHalfWidth;
      const wedgeSafe = window.__golf.setClub('PW').safeHalfWidth;

      return {
        startedIdle: s0.meterPhase === 'idle',
        tap1StartsBackswing: s1.meterPhase === 'power',
        tap2StopsBackswing: s2.meterPhase === 'accuracy',
        tap3HitsBall: s3.inFlight === true && s3.stroke === 1,
        overSwingTriggered,
        apexGracePreventsPrematureHit:
          afterLateTap2.meterPhase === 'accuracy' && afterLateTap2.inFlight === false,
        wedgeWiderThanDriver: wedgeSafe > driverSafe,
      };
    });

    // Ball Striker Spin Physics & Random Wind Assertions
    const spinAndWindAssertions = await page.evaluate(() => {
      // Backspin vs Topspin total distance on Hole 1
      window.__golf.loadHole(1, true);
      window.__golf.setClub('5I');
      window.__golf.setAim(0);
      window.__golf.swing(0.9, 0, 'perfect', 'back');
      let sb = window.__golf.getState();
      for (let i = 0; i < 420 && sb.inFlight; i++) sb = window.__golf.step(1);

      window.__golf.loadHole(1, true);
      window.__golf.setClub('5I');
      window.__golf.setAim(0);
      window.__golf.swing(0.9, 0, 'perfect', 'top');
      let st = window.__golf.getState();
      for (let i = 0; i < 420 && st.inFlight; i++) st = window.__golf.step(1);

      // Draw vs Fade lateral X landing position
      window.__golf.loadHole(1, true);
      window.__golf.setClub('3W');
      window.__golf.setAim(0);
      window.__golf.swing(0.85, 0, 'nice', 'draw');
      let sd = window.__golf.getState();
      for (let i = 0; i < 420 && sd.inFlight; i++) sd = window.__golf.step(1);

      window.__golf.loadHole(1, true);
      window.__golf.setClub('3W');
      window.__golf.setAim(0);
      window.__golf.swing(0.85, 0, 'nice', 'fade');
      let sf = window.__golf.getState();
      for (let i = 0; i < 420 && sf.inFlight; i++) sf = window.__golf.step(1);

      // Random wind changes between non-deterministic loads
      const w1 = window.__golf.loadHole(2, false).wind;
      const w2 = window.__golf.loadHole(2, false).wind;

      return {
        backspinRemaining: sb.distanceToCupMeters,
        topspinRemaining: st.distanceToCupMeters,
        topspinRollsFartherThanBackspin: st.distanceToCupMeters < sb.distanceToCupMeters - 10,
        drawBallX: sd.ballX,
        fadeBallX: sf.ballX,
        drawCurvesLeftOfFade: sd.ballX < sf.ballX - 5,
        randomWindVaries: w1.x !== w2.x || w1.y !== w2.y,
      };
    });

    // Deterministic physics test 1: Straight drive on Hole 1 lands cleanly on fairway
    const hole1Drive = await page.evaluate(() => {
      window.__golf.loadHole(1);
      window.__golf.setAim(0);
      window.__golf.setClub('1W');
      const start = window.__golf.getState();
      window.__golf.swing(0.85, 0);
      let s = window.__golf.getState();
      let sawAdmireFrame = false;
      for (let i = 0; i < 420 && s.inFlight; i++) {
        s = window.__golf.step(1);
        if (s.golferFrame === 6) sawAdmireFrame = true;
      }
      return {
        startDist: start.distanceToCupMeters,
        endDist: s.distanceToCupMeters,
        endLie: s.lie,
        stroke: s.stroke,
        sawAdmireFrame,
        inFlight: s.inFlight,
      };
    });

    // Deterministic physics test 2: Water shot on Hole 2 triggers +1 penalty & drop
    const hole2Water = await page.evaluate(() => {
      window.__golf.loadHole(2);
      window.__golf.setAim(0);
      window.__golf.setClub('1W');
      window.__golf.swing(0.92, 0);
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

    // Deterministic physics test 3: Hot Shots Putting Overhaul (snappy speed, real break, lip-out, auto-scale!)
    await page.goto(`${baseUrl}/?hole=1&state=green`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(60);
    const puttDrop = await page.evaluate(() => {
      const before = window.__golf.getState();
      // Uphill right-breaking 10m putt on Hole 1 -> play slight left aim & firmer than flat flag!
      window.__golf.setAim(before.aimDeg - 5);
      window.__golf.swing(0.72, 0);
      let s = window.__golf.getState();
      let frames = 0;
      for (let i = 0; i < 360 && s.inFlight; i++) {
        s = window.__golf.step(1);
        frames++;
      }
      return {
        beforeDist: before.distanceToCupMeters,
        puttMaxMeters: before.puttMaxMeters,
        rollSeconds: Number((frames / 60).toFixed(2)),
        afterDist: s.distanceToCupMeters,
        bannerText: s.bannerText,
        holed: s.bannerText !== null && !s.inFlight && s.distanceToCupMeters < 0.2,
      };
    });

    // Verify slope break + lip-out on Hole 2's downhill-left slope-5 green!
    await page.goto(`${baseUrl}/?hole=2&state=green`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(40);
    const straightMiss = await page.evaluate(() => {
      window.__golf.swing(0.60, 0); // Aimed dead straight -> must miss low on slope-5!
      let s = window.__golf.getState();
      for (let i = 0; i < 400 && s.inFlight; i++) s = window.__golf.step(1);
      return { holed: s.isHoled, endDist: s.distanceToCupMeters };
    });

    await page.goto(`${baseUrl}/?hole=2&state=green`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(40);
    const readBreakSink = await page.evaluate(() => {
      const b = window.__golf.getState();
      window.__golf.setAim(b.aimDeg + 14); // Play the right-to-left break!
      window.__golf.swing(0.56, 0);
      let s = window.__golf.getState();
      for (let i = 0; i < 400 && s.inFlight; i++) s = window.__golf.step(1);
      return { holed: s.isHoled, endDist: s.distanceToCupMeters };
    });

    await page.goto(`${baseUrl}/?hole=2&state=green`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(40);
    const tooHotMiss = await page.evaluate(() => {
      const b = window.__golf.getState();
      window.__golf.setAim(b.aimDeg + 12);
      window.__golf.swing(0.85, 0); // Way too hot -> lips out / blows past!
      let s = window.__golf.getState();
      for (let i = 0; i < 400 && s.inFlight; i++) s = window.__golf.step(1);
      return { holed: s.isHoled, endDist: s.distanceToCupMeters };
    });

    const puttingAssertions = {
      snappyRollUnder2_5s: puttDrop.rollSeconds < 2.5,
      straightAimMissesBreakingPutt: !straightMiss.holed && straightMiss.endDist > 2.5,
      readingBreakSinksPutt: readBreakSink.holed,
      overHitLipsOutOrBlowsPast: !tooHotMiss.holed && tooHotMiss.endDist > 1.5,
    };

    // Frame step benchmark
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
      threeTapConsistency,
      spinAndWindAssertions,
      gameplayAssertions: {
        hole1Drive,
        hole2Water,
        puttDrop,
        puttingAssertions,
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
          mobile390: {
            ok:
              !mobile390Audit.hasVerticalOverflow &&
              !mobile390Audit.hasHorizontalOverflow &&
              !mobile390Audit.canvasOccludedByControls &&
              mobile390Audit.allButtonsMeet48 &&
              mobile390Audit.canvasDominatesViewport,
            canvasHeightSharePct: mobile390Audit.canvasHeightSharePct,
            deckHeightSharePct: mobile390Audit.deckHeightSharePct,
          },
          mobile360: {
            ok:
              !mobile360Audit.hasVerticalOverflow &&
              !mobile360Audit.hasHorizontalOverflow &&
              !mobile360Audit.canvasOccludedByControls &&
              mobile360Audit.allButtonsMeet48 &&
              mobile360Audit.canvasDominatesViewport,
            canvasHeightSharePct: mobile360Audit.canvasHeightSharePct,
            deckHeightSharePct: mobile360Audit.deckHeightSharePct,
          },
          touchAssertions,
          threeTapConsistency,
          spinAndWindAssertions,
          hole1Drive,
          hole2Water,
          puttDrop,
          puttingAssertions,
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
