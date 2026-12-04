import { audioSpyInitScript } from './audioSpy.mjs';

export function assert(cond, message) {
  if (!cond) {
    throw new Error(message || 'Assertion failed');
  }
}

export function validateSnapshotSchema(state) {
  const errors = [];
  if (!state || typeof state !== 'object') {
    return ['window.__DOVE_STATE__ is missing or not an object'];
  }
  if (typeof state.active !== 'boolean') errors.push('active must be boolean');
  if (typeof state.pointerLocked !== 'boolean') errors.push('pointerLocked must be boolean');
  if (!['LOADED', 'IN_FLIGHT', 'RUSH'].includes(state.combatState)) {
    errors.push(`combatState invalid: ${state.combatState}`);
  }

  const p = state.player;
  if (!p || typeof p !== 'object') {
    errors.push('player object missing');
  } else {
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'fov', 'feathers', 'rushRemaining']) {
      if (typeof p[k] !== 'number' || !Number.isFinite(p[k])) {
        errors.push(`player.${k} must be finite number, got ${p[k]}`);
      }
    }
    for (const k of ['isGrounded', 'hasCork', 'isRushActive']) {
      if (typeof p[k] !== 'boolean') errors.push(`player.${k} must be boolean`);
    }
  }

  if (!Array.isArray(state.bots)) {
    errors.push('bots must be array');
  } else {
    for (let i = 0; i < state.bots.length; i++) {
      const b = state.bots[i];
      if (!b || typeof b !== 'object') {
        errors.push(`bots[${i}] invalid`);
        continue;
      }
      if (typeof b.id !== 'string') errors.push(`bots[${i}].id must be string`);
      for (const k of ['x', 'y', 'z', 'feathers']) {
        if (typeof b[k] !== 'number' || !Number.isFinite(b[k])) {
          errors.push(`bots[${i}].${k} must be finite number`);
        }
      }
      if (typeof b.isDead !== 'boolean') errors.push(`bots[${i}].isDead must be boolean`);
      if (typeof b.isRushing !== 'boolean') errors.push(`bots[${i}].isRushing must be boolean`);
    }
  }

  for (const k of ['activeCorks', 'score', 'kills', 'bankKills']) {
    if (typeof state[k] !== 'number' || !Number.isFinite(state[k])) {
      errors.push(`${k} must be finite number`);
    }
  }

  const a = state.audio;
  if (!a || typeof a !== 'object') {
    errors.push('audio object missing');
  } else {
    if (typeof a.unlocked !== 'boolean') errors.push('audio.unlocked must be boolean');
    if (typeof a.muted !== 'boolean') errors.push('audio.muted must be boolean');
    if (typeof a.eventsPlayed !== 'number' || !Number.isFinite(a.eventsPlayed)) {
      errors.push('audio.eventsPlayed must be finite number');
    }
    if (a.lastCue !== null && typeof a.lastCue !== 'string') {
      errors.push('audio.lastCue must be string or null');
    }
  }

  return errors;
}

export class DoveClient {
  constructor(browser, baseUrl, options = {}) {
    this.browser = browser;
    this.baseUrl = baseUrl;
    this.viewport = options.viewport || { width: 1280, height: 720 };
    this.deviceScaleFactor = options.deviceScaleFactor ?? 1;
    this.hasTouch = Boolean(options.hasTouch);
    this.isMobile = Boolean(options.isMobile);
    this.context = null;
    this.page = null;
    this.mouseX = Math.floor(this.viewport.width / 2);
    this.mouseY = Math.floor(this.viewport.height / 2);
    this.heldKeys = new Set();
    this.rightMouseHeld = false;

    this.pageErrors = [];
    this.consoleErrors = [];
    this.requestFailed = [];
    this.badResponses = [];
    this.externalRequests = [];
  }

  async init() {
    this.context = await this.browser.newContext({
      viewport: this.viewport,
      deviceScaleFactor: this.deviceScaleFactor,
      hasTouch: this.hasTouch,
      isMobile: this.isMobile,
    });
    this.page = await this.context.newPage();
    await this.page.addInitScript(audioSpyInitScript());

    const originHost = new URL(this.baseUrl).host;

    this.page.on('pageerror', (err) => {
      this.pageErrors.push(err?.message || String(err));
    });
    this.page.on('console', (msg) => {
      if (msg.type() === 'error') {
        this.consoleErrors.push(msg.text());
      }
    });
    this.page.on('requestfailed', (req) => {
      this.requestFailed.push(`${req.url()} (${req.failure()?.errorText || 'failed'})`);
    });
    this.page.on('response', (res) => {
      if (res.status() >= 400) {
        this.badResponses.push(`${res.status()} ${res.url()}`);
      }
    });
    this.page.on('request', (req) => {
      try {
        const u = new URL(req.url());
        if (u.protocol.startsWith('http') && u.host !== originHost) {
          this.externalRequests.push(req.url());
        }
      } catch {
        // data:/blob: URLs are local
      }
    });
  }

  async goto() {
    await this.page.goto(this.baseUrl, { waitUntil: 'networkidle', timeout: 15000 });
    await this.page.waitForSelector('#title-screen', { state: 'attached', timeout: 5000 });
    await this.page.waitForSelector('#canvas-container canvas', { state: 'attached', timeout: 5000 });
    await this.waitFrames(3);
  }

  async enterGame(opts = { skipWarmup: true }) {
    this.mouseX = Math.floor(this.viewport.width / 2);
    this.mouseY = Math.floor(this.viewport.height / 2);

    const entryTarget = await this.page.evaluate(() => {
      const isVisible = (el) => {
        if (!el || el.hidden) return false;
        const st = getComputedStyle(el);
        return st.display !== 'none' && st.visibility !== 'hidden' && Number.parseFloat(st.opacity || '1') > 0.02;
      };
      if (isVisible(document.getElementById('title-screen'))) return 'title';
      if (isVisible(document.getElementById('pause-menu'))) return 'pause';
      if (isVisible(document.getElementById('death-screen'))) return 'death';
      return 'canvas';
    });

    if (entryTarget === 'title') {
      const btn = this.page.locator('#btn-play-survival');
      const box = await btn.boundingBox().catch(() => null);
      await btn.click({ timeout: 10000, noWaitAfter: true });
      if (box) {
        this.mouseX = Math.round(box.x + box.width / 2);
        this.mouseY = Math.round(box.y + box.height / 2);
      }
    } else if (entryTarget === 'pause') {
      const btn = this.page.locator('#btn-resume');
      const box = await btn.boundingBox().catch(() => null);
      await btn.click({ timeout: 10000, noWaitAfter: true });
      if (box) {
        this.mouseX = Math.round(box.x + box.width / 2);
        this.mouseY = Math.round(box.y + box.height / 2);
      }
    } else if (entryTarget === 'death') {
      const btn = this.page.locator('#restart-btn');
      const box = await btn.boundingBox().catch(() => null);
      await btn.click({ timeout: 10000, noWaitAfter: true });
      if (box) {
        this.mouseX = Math.round(box.x + box.width / 2);
        this.mouseY = Math.round(box.y + box.height / 2);
      }
    } else {
      await this.page.locator('#canvas-container canvas').click({ timeout: 10000, noWaitAfter: true });
    }

    await this.waitFrames(3);
    let state = await this.readState();
    if (!state) return;

    if (state.active !== true) {
      const deadline = Date.now() + 1200;
      while (Date.now() < deadline) {
        await this.waitMs(35);
        state = await this.readState();
        if (state?.active === true) break;
      }
    }

    const shouldSkipWarmup = opts?.skipWarmup !== false;
    if (shouldSkipWarmup && state?.active === true && state.wave === 0) {
      await this.pressKey('KeyG');
      const waveDeadline = Date.now() + 1000;
      while (Date.now() < waveDeadline) {
        await this.waitFrames(2);
        const cur = await this.readState();
        if (cur && cur.wave >= 1 && cur.bots.length > 0) break;
      }
      await this.waitFrames(2);
    }
  }

  async readState() {
    return this.page.evaluate(() => window.__DOVE_STATE__ ?? null);
  }

  async requireState() {
    const state = await this.readState();
    const errs = validateSnapshotSchema(state);
    if (errs.length > 0) {
      throw new Error(`Invalid window.__DOVE_STATE__: ${errs.join('; ')}`);
    }
    return state;
  }

  async readHud() {
    return this.page.evaluate(() => {
      const isVisible = (el) => {
        if (!el || el.hidden) return false;
        const st = getComputedStyle(el);
        return st.display !== 'none' && st.visibility !== 'hidden' && Number.parseFloat(st.opacity || '1') > 0.02;
      };

      const titleScreen = document.getElementById('title-screen');
      const wordmark = document.querySelector('.title-wordmark');
      const pauseMenu = document.getElementById('pause-menu');
      const deathScreen = document.getElementById('death-screen');
      const settingsDrawer = document.getElementById('settings-drawer');
      const hud = document.getElementById('hud-overlay');
      const feathersEl = document.getElementById('feathers-display');
      const featherCountEl = document.getElementById('feather-count');
      const scoreEl = document.getElementById('score-value');
      const waveValueEl = document.getElementById('wave-value');
      const skipWarmupBtn = document.getElementById('skip-warmup-btn');
      const styleBadgeEl = document.getElementById('style-badge');
      const styleRankEl = document.getElementById('style-rank');
      const crosshairEl = document.getElementById('crosshair-dot');
      const fizzArcFill = document.getElementById('fizz-arc-fill');
      const focusArcGroup = document.getElementById('focus-arc-group');
      const focusArcFill = document.getElementById('focus-arc-fill');
      const glideArcGroup = document.getElementById('glide-arc-group');
      const glideArcFill = document.getElementById('glide-arc-fill');
      const goldLockRing = document.getElementById('gold-lock-ring');
      const perkDraftBanner = document.getElementById('perk-draft-banner');
      const perkDraftCards = document.getElementById('perk-draft-cards');
      const killFeedEl = document.getElementById('kill-feed');
      const hitmarkerEl = document.querySelector('#hitmarker, .hitmarker, [data-hitmarker]');
      const dmgVignetteEl = document.querySelector('#damage-vignette, .damage-vignette, [data-damage-vignette]');
      const rushVignetteEl = document.querySelector('#rush-vignette, .rush-vignette, [data-rush-vignette]');
      const irVignetteEl = document.getElementById('infrared-vignette');
      const muteEl = document.getElementById('mute-btn');
      const sensEl = document.getElementById('sensitivity-slider');
      const fovEl = document.getElementById('fov-slider');
      const btnSettings = document.getElementById('btn-settings');
      const touchControlsEl = document.getElementById('touch-controls');
      const rotateOverlayEl = document.getElementById('rotate-device-overlay');
      const canvas = document.querySelector('#canvas-container canvas');

      return {
        documentTitle: document.title,
        titleScreen: titleScreen
          ? {
              visible: isVisible(titleScreen),
              display: getComputedStyle(titleScreen).display,
              wordmarkText: wordmark?.textContent?.trim() || '',
              text: titleScreen.innerText || '',
              rect: titleScreen.getBoundingClientRect().toJSON(),
            }
          : null,
        pauseMenu: pauseMenu
          ? {
              visible: isVisible(pauseMenu),
              hidden: pauseMenu.hidden,
            }
          : null,
        deathScreen: deathScreen
          ? {
              visible: isVisible(deathScreen),
              hidden: deathScreen.hidden,
            }
          : null,
        hudVisible: isVisible(hud),
        hudDataset: hud
          ? {
              weaponState: hud.dataset.weaponState || null,
              wave: hud.dataset.wave || null,
              active: hud.dataset.active || null,
              infrared: hud.dataset.infrared || null,
              feathers: hud.dataset.feathers || null,
              score: hud.dataset.score || null,
              kills: hud.dataset.kills || null,
            }
          : null,
        featherHealthBarExists: Boolean(document.getElementById('feather-health-bar')),
        featherBarSegmentsExists: Boolean(document.getElementById('feather-bar-segments')),
        feathers: feathersEl
          ? {
              dataFeathers: feathersEl.getAttribute('data-feathers'),
              svgCount: feathersEl.querySelectorAll('svg').length,
              countText: featherCountEl?.textContent?.trim() || null,
              className: feathersEl.className,
              innerHTML: feathersEl.innerHTML,
            }
          : null,
        scoreText: scoreEl ? scoreEl.textContent?.trim() : null,
        wave: waveValueEl
          ? {
              text: waveValueEl.textContent?.trim() || '',
              dataWave: waveValueEl.dataset?.wave || null,
              skipWarmupVisible: isVisible(skipWarmupBtn),
            }
          : null,
        style: {
          badgeText: styleBadgeEl?.textContent?.trim() || '',
          rankText: styleRankEl?.textContent?.trim() || '',
        },
        crosshair: crosshairEl
          ? {
              className: crosshairEl.className,
              dataState: crosshairEl.getAttribute('data-state') || null,
              weaponState: crosshairEl.getAttribute('data-weapon-state') || null,
              rect: crosshairEl.getBoundingClientRect().toJSON(),
            }
          : null,
        reticleArcs: {
          fizzDashoffset: fizzArcFill?.style?.strokeDashoffset || fizzArcFill?.getAttribute('stroke-dashoffset') || null,
          fizzStroke: fizzArcFill?.getAttribute('stroke') || null,
          focusVisible: isVisible(focusArcGroup),
          focusOpacity: focusArcGroup ? getComputedStyle(focusArcGroup).opacity : null,
          focusDashoffset: focusArcFill?.style?.strokeDashoffset || focusArcFill?.getAttribute('stroke-dashoffset') || null,
          focusStroke: focusArcFill?.getAttribute('stroke') || null,
          glideVisible: isVisible(glideArcGroup),
          glideOpacity: glideArcGroup ? getComputedStyle(glideArcGroup).opacity : null,
          glideDashoffset: glideArcFill?.style?.strokeDashoffset || glideArcFill?.getAttribute('stroke-dashoffset') || null,
          goldLocked: Boolean(goldLockRing?.classList.contains('locked')),
        },
        perkDraft: perkDraftBanner
          ? {
              visible: isVisible(perkDraftBanner),
              hidden: perkDraftBanner.hidden,
              cardCount: perkDraftCards ? perkDraftCards.children.length : 0,
            }
          : null,
        settingsDrawer: {
          exists: Boolean(settingsDrawer),
          visible: isVisible(settingsDrawer),
          btnSettingsExists: Boolean(btnSettings),
        },
        killFeed: killFeedEl
          ? {
              visible: isVisible(killFeedEl),
              text: killFeedEl.textContent?.trim() || '',
              html: killFeedEl.innerHTML,
              className: killFeedEl.className,
              childCount: killFeedEl.children.length,
            }
          : null,
        hitmarker: hitmarkerEl
          ? {
              visible: isVisible(hitmarkerEl),
              opacity: getComputedStyle(hitmarkerEl).opacity,
              className: hitmarkerEl.className,
              dataKind: hitmarkerEl.getAttribute('data-kind') || hitmarkerEl.getAttribute('data-hitmarker') || null,
            }
          : null,
        damageVignette: dmgVignetteEl
          ? {
              visible: isVisible(dmgVignetteEl),
              opacity: getComputedStyle(dmgVignetteEl).opacity,
              className: dmgVignetteEl.className,
            }
          : null,
        rushVignette: rushVignetteEl
          ? {
              visible: isVisible(rushVignetteEl),
              opacity: getComputedStyle(rushVignetteEl).opacity,
              className: rushVignetteEl.className,
            }
          : null,
        infraredVignette: irVignetteEl
          ? {
              visible: isVisible(irVignetteEl),
              opacity: getComputedStyle(irVignetteEl).opacity,
              className: irVignetteEl.className,
            }
          : null,
        muteControl: muteEl
          ? {
              exists: true,
              visible: isVisible(muteEl),
              text: muteEl.textContent?.trim() || '',
              ariaPressed: muteEl.getAttribute('aria-pressed'),
              dataMuted: muteEl.getAttribute('data-muted'),
              className: muteEl.className,
            }
          : null,
        sensitivityControl: sensEl
          ? {
              exists: true,
              visible: isVisible(sensEl),
              value: sensEl.value,
              min: sensEl.min,
              max: sensEl.max,
              step: sensEl.step,
            }
          : null,
        fovControl: fovEl
          ? {
              exists: true,
              visible: isVisible(fovEl),
              value: fovEl.value,
              min: fovEl.min,
              max: fovEl.max,
              step: fovEl.step,
            }
          : null,
        touchControls: touchControlsEl
          ? {
              exists: true,
              visible: isVisible(touchControlsEl),
              hidden: touchControlsEl.hidden,
              dataActive: touchControlsEl.getAttribute('data-active') || null,
            }
          : null,
        rotateOverlay: rotateOverlayEl
          ? {
              exists: true,
              visible: isVisible(rotateOverlayEl),
            }
          : null,
        canvas: canvas
          ? {
              width: canvas.width,
              height: canvas.height,
              clientWidth: canvas.clientWidth,
              clientHeight: canvas.clientHeight,
            }
          : null,
        pointerLockTag: document.pointerLockElement ? document.pointerLockElement.tagName : null,
      };
    });
  }

  async readAudioSpy() {
    return this.page.evaluate(() => window.__DOVE_AUDIO_SPY__?.snapshot() ?? null);
  }

  async resetAudioSpy() {
    await this.page.evaluate(() => window.__DOVE_AUDIO_SPY__?.resetEvents());
  }

  async screenshotCanvas() {
    const canvas = this.page.locator('#canvas-container canvas');
    return canvas.screenshot({ type: 'png', timeout: 10000 });
  }

  async waitMs(ms) {
    await this.page.waitForTimeout(ms);
  }

  async waitFrames(count = 2) {
    await this.page.evaluate(
      (n) =>
        new Promise((resolve) => {
          let i = 0;
          function tick() {
            if (++i >= n) resolve();
            else requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        }),
      count
    );
  }

  async measureRafCadence(durationMs = 2500) {
    return this.page.evaluate(
      (dur) =>
        new Promise((resolve) => {
          const times = [];
          const start = performance.now();
          function step(now) {
            times.push(now);
            if (now - start >= dur) {
              const deltas = [];
              for (let i = 1; i < times.length; i++) {
                deltas.push(times[i] - times[i - 1]);
              }
              const sorted = [...deltas].sort((a, b) => a - b);
              const maxFrameGapMs = sorted.length ? sorted[sorted.length - 1] : dur;
              const medianDeltaMs = sorted.length ? sorted[Math.floor(sorted.length / 2)] : dur;
              const elapsed = times.length > 1 ? times[times.length - 1] - times[0] : dur;
              resolve({
                frames: times.length,
                maxFrameGapMs,
                medianDeltaMs,
                meanFps: elapsed > 0 ? ((times.length - 1) * 1000) / elapsed : 0,
              });
            } else {
              requestAnimationFrame(step);
            }
          }
          requestAnimationFrame(step);
        }),
      durationMs
    );
  }

  async keyDown(code) {
    this.heldKeys.add(code);
    await this.page.keyboard.down(code);
  }

  async keyUp(code) {
    this.heldKeys.delete(code);
    await this.page.keyboard.up(code);
  }

  async releaseAllKeys() {
    for (const code of [...this.heldKeys]) {
      try {
        await this.page.keyboard.up(code);
      } catch {
        // Ignore if page closed
      }
      this.heldKeys.delete(code);
    }
  }

  async pressKey(code) {
    await this.page.keyboard.press(code);
  }

  async moveLook(dx, dy, steps = 4, settleFrames = 2) {
    const n = Math.max(1, steps);
    const nextX = this.mouseX + dx;
    const nextY = this.mouseY + dy;
    const margin = 100;
    if (
      nextX >= margin &&
      nextX <= this.viewport.width - margin &&
      nextY >= margin &&
      nextY <= this.viewport.height - margin
    ) {
      this.mouseX = nextX;
      this.mouseY = nextY;
      await this.page.mouse.move(this.mouseX, this.mouseY, { steps: n });
    } else {
      // Keep cursor safely inside the canvas while delivering incremental movement deltas
      const stepDx = dx / n;
      const stepDy = dy / n;
      for (let i = 0; i < n; i++) {
        await this.page.evaluate(
          ({ mx, my, cx, cy }) => {
            const evt = new MouseEvent('mousemove', {
              bubbles: true,
              cancelable: true,
              clientX: cx,
              clientY: cy,
            });
            Object.defineProperty(evt, 'movementX', { value: mx });
            Object.defineProperty(evt, 'movementY', { value: my });
            document.dispatchEvent(evt);
          },
          { mx: stepDx, my: stepDy, cx: this.mouseX, cy: this.mouseY }
        );
      }
    }
    if (settleFrames > 0) {
      await this.waitFrames(settleFrames);
    }
  }

  async clickFire() {
    await this.page.mouse.click(this.mouseX, this.mouseY);
  }

  async rightMouseDown() {
    this.rightMouseHeld = true;
    await this.page.mouse.move(this.mouseX, this.mouseY);
    await this.page.mouse.down({ button: 'right' });
  }

  async rightMouseUp() {
    this.rightMouseHeld = false;
    await this.page.mouse.up({ button: 'right' });
  }

  async openSettingsDrawer() {
    const isHidden = await this.page.evaluate(() => {
      const el = document.getElementById('settings-drawer');
      return !el || el.hidden;
    });
    if (isHidden) {
      await this.page.locator('#btn-settings').click({ timeout: 3000 });
      await this.waitFrames(2);
    }
  }

  async closeSettingsDrawer() {
    const isVisible = await this.page.evaluate(() => {
      const el = document.getElementById('settings-drawer');
      return Boolean(el && !el.hidden);
    });
    if (isVisible) {
      await this.page.locator('#btn-close-settings').click({ timeout: 3000 });
      await this.waitFrames(2);
    }
  }

  assertNoErrors() {
    const issues = [];
    if (this.pageErrors.length) issues.push(`pageErrors: ${this.pageErrors.join(' | ')}`);
    if (this.consoleErrors.length) issues.push(`consoleErrors: ${this.consoleErrors.join(' | ')}`);
    if (this.requestFailed.length) issues.push(`requestFailed: ${this.requestFailed.join(' | ')}`);
    if (this.badResponses.length) issues.push(`badResponses: ${this.badResponses.join(' | ')}`);
    assert(issues.length === 0, issues.join(' ;; '));
  }

  async dispose() {
    await this.releaseAllKeys();
    if (this.rightMouseHeld && this.page && !this.page.isClosed()) {
      try {
        await this.page.mouse.up({ button: 'right' });
      } catch {
        // Ignore
      }
      this.rightMouseHeld = false;
    }
    try {
      if (this.page && !this.page.isClosed()) await this.page.close();
    } catch {
      // Ignore
    }
    try {
      if (this.context) await this.context.close();
    } catch {
      // Ignore
    }
  }
}

export async function withDoveClient(browser, baseUrl, fn, options = {}) {
  const client = new DoveClient(browser, baseUrl, options);
  try {
    await client.init();
    await client.goto();
    return await fn(client);
  } finally {
    await client.dispose();
  }
}
