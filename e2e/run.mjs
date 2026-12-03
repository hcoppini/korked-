import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchDoveBrowser } from './lib/browser.mjs';
import { auditDist, runBuild } from './lib/bundleAudit.mjs';
import { loadPlaywright } from './lib/playwright.mjs';
import { startPreviewServer } from './lib/previewServer.mjs';
import { getTier1BuildEntryCases } from './tiers/tier1-build-entry.mjs';
import { getTier1CombatCases } from './tiers/tier1-combat.mjs';
import { getTier1MapBotsHudCases } from './tiers/tier1-map-bots-hud.mjs';
import { getTier1MovementCases } from './tiers/tier1-movement.mjs';
import { getTier2BoundaryCases } from './tiers/tier2-boundaries.mjs';
import { getTier3CombinationCases } from './tiers/tier3-combinations.mjs';
import { getTier4ScenarioCases } from './tiers/tier4-scenarios.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  let tiers = new Set(['1', '2', '3', '4']);
  let json = false;
  let caseFilter = null;

  for (const arg of argv) {
    if (arg === '--json') {
      json = true;
    } else if (arg.startsWith('--tier=')) {
      const vals = arg
        .slice('--tier='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      tiers = new Set(vals);
    } else if (arg.startsWith('--case=')) {
      const vals = arg
        .slice('--case='.length)
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      caseFilter = new Set(vals);
    }
  }
  return { tiers, json, caseFilter };
}

function runWithTimeout(fn, timeoutMs, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout after ${timeoutMs}ms in ${label}`));
    }, timeoutMs);
    Promise.resolve()
      .then(fn)
      .then(
        (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        (err) => {
          clearTimeout(timer);
          reject(err);
        }
      );
  });
}

async function main() {
  const startAll = Date.now();
  const { tiers, json, caseFilter } = parseArgs(process.argv.slice(2));

  let preview = null;
  let browser = null;
  let browserInfo = null;
  let cleaningUp = false;

  const cleanup = async () => {
    if (cleaningUp) return;
    cleaningUp = true;
    if (browser) {
      try {
        await browser.close();
      } catch {
        // Ignore
      }
      browser = null;
    }
    if (preview) {
      try {
        await preview.stop();
      } catch {
        // Ignore
      }
      preview = null;
    }
  };

  const onSignal = async () => {
    await cleanup();
    process.exit(1);
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  const ctx = {
    projectRoot: PROJECT_ROOT,
    browser: null,
    baseUrl: null,
    lastAudit: null,
    async ensurePreviewServer() {
      if (preview && browser) return;
      const distIndex = path.join(PROJECT_ROOT, 'dist', 'index.html');
      if (!fs.existsSync(distIndex)) {
        const b = runBuild(PROJECT_ROOT);
        if (b.exitCode !== 0) {
          throw new Error(`Initial build failed: ${b.stderr || b.stdout}`);
        }
      }
      if (!preview) {
        preview = await startPreviewServer(PROJECT_ROOT);
        ctx.baseUrl = preview.url;
      }
      if (!browser) {
        const { chromium } = loadPlaywright();
        const launched = await launchDoveBrowser(chromium);
        browser = launched.browser;
        browserInfo = launched.info;
        ctx.browser = browser;
      }
    },
  };

  const tierDefinitions = [
    {
      id: 'tier1',
      num: '1',
      name: 'feature-coverage',
      timeoutMs: 32000,
      getCases: () => [
        ...getTier1BuildEntryCases(ctx),
        ...getTier1MovementCases(ctx),
        ...getTier1CombatCases(ctx),
        ...getTier1MapBotsHudCases(ctx),
      ],
    },
    {
      id: 'tier2',
      num: '2',
      name: 'boundary-corner-cases',
      timeoutMs: 32000,
      getCases: () => getTier2BoundaryCases(ctx),
    },
    {
      id: 'tier3',
      num: '3',
      name: 'cross-feature-combinations',
      timeoutMs: 35000,
      getCases: () => getTier3CombinationCases(ctx),
    },
    {
      id: 'tier4',
      num: '4',
      name: 'real-world-scenarios',
      timeoutMs: 50000,
      getCases: () => getTier4ScenarioCases(ctx),
    },
  ];

  const tierResults = [];
  const runnerErrors = [];

  try {
    for (const tierDef of tierDefinitions) {
      if (!tiers.has(tierDef.num) && !tiers.has(tierDef.id)) continue;

      let cases = tierDef.getCases();
      if (caseFilter) {
        cases = cases.filter((c) => caseFilter.has(c.id.toUpperCase()));
      }
      if (cases.length === 0) continue;

      const tierStart = Date.now();
      const caseResults = [];
      let passed = 0;
      let failed = 0;

      if (!json) {
        console.log(`\n=== ${tierDef.id.toUpperCase()}: ${tierDef.name} (${cases.length} cases) ===`);
      }

      for (const tc of cases) {
        const cStart = Date.now();
        try {
          const details = await runWithTimeout(() => tc.run(), tc.timeoutMs ?? tierDef.timeoutMs, tc.id);
          const durationMs = Date.now() - cStart;
          passed++;
          caseResults.push({
            id: tc.id,
            area: tc.area,
            features: tc.features,
            name: tc.name,
            ok: true,
            durationMs,
            details: details || null,
            error: null,
          });
          if (!json) {
            console.log(`  [PASS] ${tc.id} (${durationMs}ms) - ${tc.name}`);
          }
        } catch (err) {
          const durationMs = Date.now() - cStart;
          const errMsg = err?.message || String(err);
          failed++;
          caseResults.push({
            id: tc.id,
            area: tc.area,
            features: tc.features,
            name: tc.name,
            ok: false,
            durationMs,
            details: null,
            error: errMsg,
          });
          if (!json) {
            console.log(`  [FAIL] ${tc.id} (${durationMs}ms) - ${tc.name}\n         ${errMsg}`);
          }
        }
      }

      tierResults.push({
        id: tierDef.id,
        name: tierDef.name,
        ok: failed === 0,
        passed,
        failed,
        total: cases.length,
        durationMs: Date.now() - tierStart,
        cases: caseResults,
      });
    }
  } catch (err) {
    runnerErrors.push(err?.message || String(err));
  } finally {
    await cleanup();
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  }

  let finalAudit = null;
  try {
    finalAudit = auditDist(PROJECT_ROOT);
  } catch {
    finalAudit = null;
  }

  const totalPassed = tierResults.reduce((s, t) => s + t.passed, 0);
  const totalFailed = tierResults.reduce((s, t) => s + t.failed, 0);
  const totalCases = tierResults.reduce((s, t) => s + t.total, 0);
  const allOk = runnerErrors.length === 0 && totalCases > 0 && totalFailed === 0;

  const report = {
    ok: allOk,
    timestamp: new Date().toISOString(),
    browser: browserInfo || { kind: 'not-launched', executablePath: null, glType: null, webglRenderer: null },
    bundle: finalAudit
      ? {
          distBytes: finalAudit.distBytes,
          externalAudioFiles: finalAudit.externalAudioFiles,
          bloodColorRefs: finalAudit.bloodColorRefs,
        }
      : null,
    summary: {
      total: totalCases,
      passed: totalPassed,
      failed: totalFailed,
    },
    tiers: tierResults,
    errors: runnerErrors,
    totalDurationMs: Date.now() - startAll,
  };

  if (json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    console.log(
      `\nSummary: ${totalPassed}/${totalCases} passed, ${totalFailed} failed in ${report.totalDurationMs}ms`
    );
    if (runnerErrors.length) {
      console.error(`Runner errors: ${runnerErrors.join('; ')}`);
    }
  }

  process.exit(allOk ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
