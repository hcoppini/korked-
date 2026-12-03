import fs from 'node:fs';
import path from 'node:path';

function parseRevision(dirName, prefix) {
  if (!dirName.startsWith(prefix)) return -1;
  const num = Number.parseInt(dirName.slice(prefix.length), 10);
  return Number.isFinite(num) ? num : -1;
}

function findHighestMsPlaywrightBinary(msPlaywrightRoot, prefix, subPathCandidates) {
  if (!msPlaywrightRoot || !fs.existsSync(msPlaywrightRoot)) return null;
  let entries;
  try {
    entries = fs.readdirSync(msPlaywrightRoot, { withFileTypes: true });
  } catch {
    return null;
  }

  const matched = entries
    .filter((d) => d.isDirectory() && d.name.startsWith(prefix))
    .map((d) => ({ name: d.name, rev: parseRevision(d.name, prefix) }))
    .sort((a, b) => b.rev - a.rev);

  for (const item of matched) {
    for (const rel of subPathCandidates) {
      const fullPath = path.join(msPlaywrightRoot, item.name, rel);
      if (fs.existsSync(fullPath)) {
        return { kind: item.name, executablePath: fullPath };
      }
    }
  }
  return null;
}

export function resolveBrowserTarget(chromium) {
  if (process.env.DOVE_BROWSER_PATH && fs.existsSync(process.env.DOVE_BROWSER_PATH)) {
    return {
      kind: 'env:DOVE_BROWSER_PATH',
      executablePath: process.env.DOVE_BROWSER_PATH,
      isHeadlessShell: process.env.DOVE_BROWSER_PATH.toLowerCase().includes('headless-shell'),
    };
  }

  try {
    const defaultPath = chromium.executablePath();
    if (defaultPath && fs.existsSync(defaultPath)) {
      return {
        kind: 'playwright-default',
        executablePath: defaultPath,
        isHeadlessShell: defaultPath.toLowerCase().includes('headless-shell'),
      };
    }
  } catch {
    // Ignore when playwright-core cannot resolve default path
  }

  const msRoot =
    process.env.PLAYWRIGHT_BROWSERS_PATH ||
    (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'ms-playwright') : null) ||
    (process.env.HOME ? path.join(process.env.HOME, '.cache', 'ms-playwright') : null);

  const shellBinary = findHighestMsPlaywrightBinary(msRoot, 'chromium_headless_shell-', [
    path.join('chrome-headless-shell-win64', 'chrome-headless-shell.exe'),
    path.join('chrome-headless-shell-linux', 'chrome-headless-shell'),
    path.join('chrome-headless-shell-mac-arm64', 'chrome-headless-shell'),
    path.join('chrome-headless-shell-mac-x64', 'chrome-headless-shell'),
  ]);
  if (shellBinary) {
    return {
      kind: shellBinary.kind,
      executablePath: shellBinary.executablePath,
      isHeadlessShell: true,
    };
  }

  const fullChromium = findHighestMsPlaywrightBinary(msRoot, 'chromium-', [
    path.join('chrome-win64', 'chrome.exe'),
    path.join('chrome-win', 'chrome.exe'),
    path.join('chrome-linux', 'chrome'),
  ]);
  if (fullChromium) {
    return {
      kind: fullChromium.kind,
      executablePath: fullChromium.executablePath,
      isHeadlessShell: false,
    };
  }

  const chromeWinPath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  if (fs.existsSync(chromeWinPath)) {
    return { kind: 'channel:chrome', channel: 'chrome', executablePath: chromeWinPath, isHeadlessShell: false };
  }

  const edgeWinPath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  if (fs.existsSync(edgeWinPath)) {
    return { kind: 'channel:msedge', channel: 'msedge', executablePath: edgeWinPath, isHeadlessShell: false };
  }

  return { kind: 'channel:chrome', channel: 'chrome', executablePath: null, isHeadlessShell: false };
}

export async function launchDoveBrowser(chromium) {
  const target = resolveBrowserTarget(chromium);
  // Deliberately omit --autoplay-policy=no-user-gesture-required so #blocker click audio unlock is tested authentically.
  const args = [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--no-sandbox',
  ];
  if (!target.isHeadlessShell) {
    args.push('--headless=new');
  }

  const launchOpts = {
    headless: true,
    args,
  };
  if (target.executablePath) {
    launchOpts.executablePath = target.executablePath;
  } else if (target.channel) {
    launchOpts.channel = target.channel;
  }

  const browser = await chromium.launch(launchOpts);
  let webglRenderer = 'unknown';
  let glType = 'unknown';
  try {
    const probeCtx = await browser.newContext({ viewport: { width: 320, height: 240 } });
    const probePage = await probeCtx.newPage();
    const glInfo = await probePage.evaluate(() => {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return { glType: 'none', renderer: 'none' };
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      return {
        glType: gl instanceof WebGL2RenderingContext ? 'webgl2' : 'webgl',
        renderer: String(renderer || 'unknown'),
      };
    });
    glType = glInfo.glType;
    webglRenderer = glInfo.renderer;
    await probeCtx.close();
  } catch {
    // Ignore probe errors; actual tests verify live canvas
  }

  return {
    browser,
    info: {
      kind: target.kind,
      executablePath: target.executablePath || target.channel || 'unknown',
      glType,
      webglRenderer,
    },
  };
}
