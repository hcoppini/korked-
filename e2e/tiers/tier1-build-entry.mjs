import { auditDist, runBuild } from '../lib/bundleAudit.mjs';
import { assert, validateSnapshotSchema, withDoveClient } from '../lib/doveClient.mjs';
import { decodePng, diffPngBuffers, sampleGridStats } from '../lib/pngProbe.mjs';
import { startPreviewServer } from '../lib/previewServer.mjs';

export function getTier1BuildEntryCases(ctx) {
  return [
    {
      id: 'T1-BLD-01',
      tier: 'tier1',
      area: 'build-entry',
      features: ['F-SYS-01'],
      name: 'Clean tsc && vite build exits 0 with dist artifacts',
      async run() {
        const res = runBuild(ctx.projectRoot);
        assert(
          res.exitCode === 0,
          `npm run build failed (exit ${res.exitCode}): ${res.stderr || res.stdout || res.error}`
        );
        const audit = auditDist(ctx.projectRoot);
        ctx.lastAudit = audit;
        assert(audit.distExists && audit.hasIndexHtml, 'dist/index.html missing after build');
        assert(audit.jsFilesCount >= 1, 'Expected at least 1 JS bundle in dist/assets/');
        return { distBytes: audit.distBytes, jsFilesCount: audit.jsFilesCount };
      },
    },
    {
      id: 'T1-BLD-02',
      tier: 'tier1',
      area: 'build-entry',
      features: ['F-SYS-02'],
      name: 'Production dist/ bundle stays under 8 MB portal limit',
      async run() {
        const audit = ctx.lastAudit || auditDist(ctx.projectRoot);
        assert(audit.distExists, 'dist/ directory does not exist');
        assert(
          audit.distBytes > 0 && audit.distBytes < audit.distSizeLimitBytes,
          `dist/ size ${audit.distBytes} bytes exceeds limit ${audit.distSizeLimitBytes}`
        );
        return { distBytes: audit.distBytes, limitBytes: audit.distSizeLimitBytes };
      },
    },
    {
      id: 'T1-BLD-03',
      tier: 'tier1',
      area: 'build-entry',
      features: ['F-SYS-02', 'F-AUD-01'],
      name: 'Zero external remote Audio URLs (local public/sfx/ samples allowed)',
      async run() {
        const audit = auditDist(ctx.projectRoot);
        const remoteRefs = audit.externalAudioUrlRefs
          .map((entry) => ({
            file: entry.file,
            matches: entry.matches.filter((m) => /https?:\/\//i.test(m)),
          }))
          .filter((entry) => entry.matches.length > 0);
        assert(
          remoteRefs.length === 0,
          `Found external remote Audio URL refs in dist: ${JSON.stringify(remoteRefs)}`
        );
        return { localAudioFiles: audit.externalAudioFiles.length, remoteAudioUrlRefs: 0 };
      },
    },
    {
      id: 'T1-BLD-04',
      tier: 'tier1',
      area: 'build-entry',
      features: ['F-SYS-03'],
      name: 'Zero third-party physics deps, zero starter leftovers, no e2e/ in dist/',
      async run() {
        const audit = auditDist(ctx.projectRoot);
        assert(
          audit.forbiddenDeclaredDeps.length === 0,
          `Forbidden physics packages in package.json: ${audit.forbiddenDeclaredDeps.join(', ')}`
        );
        assert(
          audit.forbiddenLockRootDeps.length === 0,
          `Forbidden physics packages in package-lock root: ${audit.forbiddenLockRootDeps.join(', ')}`
        );
        assert(
          audit.physicsBundleRefs.length === 0,
          `Physics engine strings found in dist/: ${audit.physicsBundleRefs.join(', ')}`
        );
        assert(!audit.hasPublicIconsSvg, 'Starter leftover public/icons.svg still exists');
        assert(!audit.hasSrcAssetsDir, 'Starter leftover src/assets/ directory still exists');
        assert(audit.e2eInDist.length === 0, `e2e/ leaked into dist/: ${audit.e2eInDist.join(', ')}`);
        return { clean: true };
      },
    },
    {
      id: 'T1-BLD-05',
      tier: 'tier1',
      area: 'build-entry',
      features: ['F-SYS-04'],
      name: 'window.__DOVE_STATE__ matches DoveDebugSnapshot schema before & after entry',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          const before = await client.readState();
          const beforeErrs = validateSnapshotSchema(before);
          assert(beforeErrs.length === 0, `Before-entry snapshot invalid: ${beforeErrs.join('; ')}`);
          assert(before.active === false, `Expected active===false before click, got ${before.active}`);

          await client.enterGame();
          const after = await client.readState();
          const afterErrs = validateSnapshotSchema(after);
          assert(afterErrs.length === 0, `After-entry snapshot invalid: ${afterErrs.join('; ')}`);
          assert(after.active === true, `Expected active===true after click, got ${after.active}`);
          client.assertNoErrors();
          return { combatState: after.combatState, botsCount: after.bots.length };
        });
      },
    },
    {
      id: 'T1-BLD-06',
      tier: 'tier1',
      area: 'build-entry',
      features: ['F-SYS-05'],
      name: 'Family/school-safe palette: #ff4757 / 0xff4757 absent from dist/',
      async run() {
        const audit = auditDist(ctx.projectRoot);
        assert(
          audit.bloodColorRefs.length === 0,
          `Prohibited blood color token (#ff4757 / 0xff4757) found in dist/: ${audit.bloodColorRefs.join(', ')}`
        );
        return { bloodColorRefs: 0 };
      },
    },
    {
      id: 'T1-ENT-01',
      tier: 'tier1',
      area: 'build-entry',
      features: ['F-HUD-05', 'F-MAP-07'],
      name: 'Initial load displays CORKED #title-screen, clean single feather HUD, live canvas >0px, active=false',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          const hud = await client.readHud();
          assert(
            hud.titleScreen && hud.titleScreen.visible,
            'Expected #title-screen to be visible on initial load'
          );
          assert(
            hud.titleScreen.wordmarkText === 'CORKED',
            `Expected .title-wordmark === "CORKED", got "${hud.titleScreen.wordmarkText}"`
          );
          assert(
            /CORKED/i.test(hud.documentTitle || ''),
            `Expected document.title to include "CORKED", got "${hud.documentTitle}"`
          );
          assert(
            !hud.featherHealthBarExists && !hud.featherBarSegmentsExists,
            'Legacy #feather-health-bar / #feather-bar-segments must NOT exist in CORKED v3 DOM'
          );
          assert(
            hud.feathers?.dataFeathers === '3' && hud.feathers?.svgCount === 3,
            `Expected single #feathers-display with data-feathers="3" and 3 SVGs, got ${JSON.stringify(hud.feathers)}`
          );
          assert(
            hud.canvas && hud.canvas.width > 0 && hud.canvas.height > 0,
            `Expected WebGL canvas > 0px, got ${JSON.stringify(hud.canvas)}`
          );
          const state = await client.requireState();
          assert(state.active === false, `Expected active===false on initial load, got ${state.active}`);
          client.assertNoErrors();
          return { wordmark: hud.titleScreen.wordmarkText, canvas: hud.canvas };
        });
      },
    },
    {
      id: 'T1-ENT-02',
      tier: 'tier1',
      area: 'build-entry',
      features: ['F-MAP-04', 'F-MAP-03'],
      name: 'WebGL canvas screenshot renders non-blank 3D scene with pixel variance',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          const initialPng = await client.screenshotCanvas();
          const initialStats = sampleGridStats(decodePng(initialPng));
          assert(
            initialStats.luminanceStdDev > 10 && initialStats.distinctColorBuckets >= 8,
            `Initial canvas appears blank/flat: stdDev=${initialStats.luminanceStdDev.toFixed(2)}, buckets=${initialStats.distinctColorBuckets}`
          );

          await client.enterGame();
          const activePng = await client.screenshotCanvas();
          const activeStats = sampleGridStats(decodePng(activePng));
          assert(
            activeStats.luminanceStdDev > 10 && activeStats.distinctColorBuckets >= 8,
            `Active canvas appears blank/flat: stdDev=${activeStats.luminanceStdDev.toFixed(2)}, buckets=${activeStats.distinctColorBuckets}`
          );
          client.assertNoErrors();
          return {
            luminanceStdDev: Number(activeStats.luminanceStdDev.toFixed(2)),
            distinctColorBuckets: activeStats.distinctColorBuckets,
          };
        });
      },
    },
    {
      id: 'T1-ENT-03',
      tier: 'tier1',
      area: 'build-entry',
      features: ['F-HUD-05', 'F-AUD-01'],
      name: 'Clicking #btn-play-survival hides title, unlocks audio, and [G] enters Wave 1',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          const t0 = Date.now();
          await client.enterGame({ skipWarmup: true });
          const elapsed = Date.now() - t0;
          const hud = await client.readHud();
          const state = await client.requireState();
          assert(!hud.titleScreen?.visible, `#title-screen still visible after click: ${JSON.stringify(hud.titleScreen)}`);
          assert(state.active === true, 'Expected active === true after clicking #btn-play-survival');
          assert(state.wave >= 1, `Expected wave >= 1 after [G] skip warmup, got ${state.wave}`);
          assert(state.audio.unlocked === true, 'Expected audio.unlocked === true after gesture');
          assert(elapsed <= 5000, `Entry took too long: ${elapsed}ms`);
          client.assertNoErrors();
          return { elapsedMs: elapsed, wave: state.wave, pointerLockTag: hud.pointerLockTag };
        });
      },
    },
    {
      id: 'T1-ENT-04',
      tier: 'tier1',
      area: 'build-entry',
      features: ['F-MOV-01'],
      name: 'Mouse look changes yaw, pitch, and rendered WebGL canvas pixels',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const s0 = await client.requireState();
          const png0 = await client.screenshotCanvas();

          await client.moveLook(120, 60, 6);
          const s1 = await client.requireState();
          const png1 = await client.screenshotCanvas();

          const dYaw = Math.abs(s1.player.yaw - s0.player.yaw);
          const dPitch = Math.abs(s1.player.pitch - s0.player.pitch);
          const diff = diffPngBuffers(png0, png1);

          assert(dYaw > 0.05, `Expected |Δyaw| > 0.05 rad, got ${dYaw.toFixed(4)}`);
          assert(dPitch > 0.02, `Expected |Δpitch| > 0.02 rad, got ${dPitch.toFixed(4)}`);
          assert(
            diff.pixelDiffRatio > 0.05,
            `Expected canvas pixelDiffRatio > 0.05, got ${diff.pixelDiffRatio.toFixed(4)}`
          );
          client.assertNoErrors();
          return { dYaw: Number(dYaw.toFixed(3)), dPitch: Number(dPitch.toFixed(3)), pixelDiffRatio: Number(diff.pixelDiffRatio.toFixed(3)) };
        });
      },
    },
    {
      id: 'T1-ENT-05',
      tier: 'tier1',
      area: 'build-entry',
      features: ['F-MAP-07'],
      name: 'Renderer caps pixelRatio <= 2 when deviceScaleFactor is 3',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(
          ctx.browser,
          ctx.baseUrl,
          async (client) => {
            await client.enterGame();
            const hud = await client.readHud();
            assert(hud.canvas && hud.canvas.clientWidth > 0, 'Canvas clientWidth invalid');
            const ratioW = hud.canvas.width / hud.canvas.clientWidth;
            const ratioH = hud.canvas.height / hud.canvas.clientHeight;
            assert(
              ratioW <= 2.01 && ratioH <= 2.01,
              `Expected pixelRatio <= 2, got ${ratioW.toFixed(2)}x${ratioH.toFixed(2)}`
            );
            client.assertNoErrors();
            return { ratioW: Number(ratioW.toFixed(2)), ratioH: Number(ratioH.toFixed(2)) };
          },
          { deviceScaleFactor: 3 }
        );
      },
    },
    {
      id: 'T1-ENT-06',
      tier: 'tier1',
      area: 'build-entry',
      features: ['F-SYS-05'],
      name: 'Zero pageerror, console.error, or HTTP >=400 across load, entry, and 3s idle',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          await client.waitMs(3000);
          await client.requireState();
          client.assertNoErrors();
          return { errors: 0 };
        });
      },
    },
  ];
}

// Helper kept exported in case build test runs standalone
export { startPreviewServer };
