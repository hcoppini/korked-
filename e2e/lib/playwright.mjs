import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function getCandidatePaths() {
  const candidates = [];
  if (process.env.PLAYWRIGHT_CORE_PATH) {
    candidates.push(process.env.PLAYWRIGHT_CORE_PATH);
  }

  const appData = process.env.APPDATA;
  if (appData) {
    candidates.push(
      path.join(appData, 'npm', 'node_modules', '@playwright', 'cli', 'node_modules', 'playwright-core', 'index.js'),
      path.join(appData, 'npm', 'node_modules', 'playwright-core', 'index.js')
    );
  }

  try {
    const globalRoot = execSync('npm root -g', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 5000,
    }).trim();
    if (globalRoot) {
      candidates.push(
        path.join(globalRoot, '@playwright', 'cli', 'node_modules', 'playwright-core', 'index.js'),
        path.join(globalRoot, 'playwright-core', 'index.js')
      );
    }
  } catch {
    // Fallback to other candidates
  }

  return candidates;
}

let cachedPlaywright = null;

export function loadPlaywright() {
  if (cachedPlaywright) return cachedPlaywright;

  for (const candidate of getCandidatePaths()) {
    if (candidate && fs.existsSync(candidate)) {
      cachedPlaywright = require(candidate);
      return cachedPlaywright;
    }
  }

  try {
    cachedPlaywright = require('playwright-core');
    return cachedPlaywright;
  } catch (err) {
    throw new Error(
      `Unable to resolve global playwright-core. Checked PLAYWRIGHT_CORE_PATH, %APPDATA%\\npm, and 'npm root -g'. Original error: ${err.message}`
    );
  }
}
