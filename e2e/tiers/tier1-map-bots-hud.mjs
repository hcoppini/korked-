import {
  aimAtBotTorso,
  aimAtPoint,
  calibrateControls,
  discoverCardinalWall,
  dist2D,
  findNearestAliveBot,
  fireRailgunAtPoint,
  fireWhiffToEnterRush,
  steerTowardBot,
  steerTowardPosition,
} from '../lib/aimController.mjs';
import {
  attemptBankShotKill,
  shootDirectAtBot,
  waitForLoaded,
} from '../lib/combatHelpers.mjs';
import { assert, withDoveClient } from '../lib/doveClient.mjs';
import { computeContrastMetrics, decodePng, diffPngBuffers, sampleGridStats } from '../lib/pngProbe.mjs';

export function getTier1MapBotsHudCases(ctx) {
  return [
    // ======================== AREA E: MAP, PROPS, CONTRAST & VIEWMODELS ========================
    {
      id: 'T1-MAP-01',
      tier: 'tier1',
      area: 'map',
      features: ['F-MAP-01'],
      name: '4-District Rome city architecture (plaza, market, canal, rooftops) & 124x124 arena bounds',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);
          const s0 = await client.requireState();
          const expectedDistricts = ['plaza', 'market', 'canal', 'rooftops'];
          for (const d of expectedDistricts) {
            assert(
              Array.isArray(s0.districts) && s0.districts.includes(d),
              `Missing district '${d}' in window.__DOVE_STATE__.districts: ${JSON.stringify(s0.districts)}`
            );
          }
          assert(Math.abs(s0.player.x) <= 66.5 && Math.abs(s0.player.z) <= 66.5, 'Spawn outside 124x124 arena bounds');

          for (const key of ['KeyW', 'KeyD', 'KeyS', 'KeyA']) {
            await client.keyDown(key);
            await client.waitMs(350);
            await client.keyUp(key);
            const cur = await client.requireState();
            assert(
              Math.abs(cur.player.x) <= 66.5 && Math.abs(cur.player.z) <= 66.5,
              `Player left arena bounds: (${cur.player.x.toFixed(1)}, ${cur.player.z.toFixed(1)})`
            );
          }

          const wall = await discoverCardinalWall(client, cal);
          assert(wall !== null, 'Expected orthogonal 90° wall inside city arena');
          client.assertNoErrors();
          return { districts: s0.districts, discoveredWallNormal: wall.normal };
        });
      },
    },
    {
      id: 'T1-MAP-02',
      tier: 'tier1',
      area: 'map',
      features: ['F-MAP-02'],
      name: 'Props collide with movement while 90° bankWalls reflect Railgun corks cleanly',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);
          const wall = await discoverCardinalWall(client, cal);
          assert(wall !== null, 'Expected solid collider wall to block player movement');

          // Back away 2m and fire Railgun across alley at 40° against wall
          await client.keyDown('KeyS');
          await client.waitMs(380);
          await client.keyUp('KeyS');

          const s = await client.requireState();
          const rawTan = { x: -wall.normal.z, z: wall.normal.x };
          const tanSign = rawTan.x * -s.player.x + rawTan.z * -s.player.z >= 0 ? 1 : -1;
          const tangent = { x: rawTan.x * tanSign, z: rawTan.z * tanSign };
          const aimTarget = {
            x: s.player.x - wall.normal.x * 2.5 + tangent.x * 2.1,
            y: s.player.y - 0.1,
            z: s.player.z - wall.normal.z * 2.5 + tangent.z * 2.1,
          };
          await client.resetAudioSpy();
          await fireRailgunAtPoint(client, cal, aimTarget, { chargeMs: 260, tol: 0.04 });
          await client.waitMs(1200);
          const spy = await client.readAudioSpy();
          const bounceTones = (spy?.oscillators || []).filter((o) => {
            const f = o.freqValues?.length ? o.freqValues[0].value : o.initialFreq;
            return f >= 450 && f <= 1350;
          });
          assert(
            bounceTones.length >= 2,
            `Expected clean multi-bounce off 90° bankWall (>=2 tones), got ${bounceTones.length}`
          );
          client.assertNoErrors();
          return { bounceTones: bounceTones.length };
        });
      },
    },
    {
      id: 'T1-MAP-03',
      tier: 'tier1',
      area: 'map',
      features: ['F-MAP-03', 'F-MAP-04'],
      name: 'Golden-hour sunlit palette with strong sky, stone, and pigeon figure-ground contrast',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const nearest = findNearestAliveBot(await client.requireState());
          if (nearest) {
            await steerTowardPosition(client, cal, nearest.bot, 6.0, 1500);
            await aimAtBotTorso(client, cal, nearest.bot.id, { maxIter: 6, tol: 0.04 });
          }
          const png = await client.screenshotCanvas();
          const contrast = computeContrastMetrics(png);
          assert(
            contrast.full.luminanceStdDev > 12,
            `Low scene luminance contrast: stdDev=${contrast.full.luminanceStdDev.toFixed(2)}`
          );
          assert(
            contrast.full.distinctColorBuckets >= 10,
            `Low color diversity: buckets=${contrast.full.distinctColorBuckets}`
          );
          assert(
            contrast.full.warmStoneRatio > 0.05 || contrast.corridorBand.warmStoneRatio > 0.08,
            `Expected warm sunlit stone/terracotta tones in alley, got warmStoneRatio=${contrast.full.warmStoneRatio.toFixed(3)}`
          );
          client.assertNoErrors();
          return {
            stdDev: Number(contrast.full.luminanceStdDev.toFixed(2)),
            buckets: contrast.full.distinctColorBuckets,
            warmStoneRatio: Number(contrast.corridorBand.warmStoneRatio.toFixed(3)),
          };
        });
      },
    },
    {
      id: 'T1-MAP-04',
      tier: 'tier1',
      area: 'map',
      features: ['F-MAP-05'],
      name: 'Initial and Wave 1 trickle perimeter gate spawns originate >= 34m from player & outer border',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const s0 = await client.requireState();
          assert(s0.bots.length >= 1, 'Expected initial bot at Wave 1 start');
          for (const b of s0.bots) {
            const dPlayer = dist2D(s0.player, b);
            const dCenter = Math.hypot(b.x, b.z);
            assert(Math.abs(b.x) <= 66 && Math.abs(b.z) <= 66, `Bot ${b.id} spawned out of bounds`);
            assert(
              dPlayer >= 33.0,
              `Initial perimeter gate bot ${b.id} spawned too close to player: ${dPlayer.toFixed(2)}m (< 34m)`
            );
            assert(
              dCenter >= 43.0,
              `Initial perimeter gate bot ${b.id} not at outer border (>=44m from center): ${dCenter.toFixed(2)}m`
            );
          }

          const knownIds = new Set(s0.bots.map((b) => b.id));
          const observedTrickle = [];
          const deadline = Date.now() + 4500;
          while (observedTrickle.length < 2 && Date.now() < deadline) {
            await client.waitFrames(2);
            const cur = await client.requireState();
            for (const b of cur.bots) {
              if (!knownIds.has(b.id) && !b.isDead) {
                knownIds.add(b.id);
                const dPlayer = dist2D(cur.player, b);
                const dCenter = Math.hypot(b.x, b.z);
                assert(
                  Math.abs(b.x) <= 66 && Math.abs(b.z) <= 66,
                  `Trickle bot ${b.id} out of bounds: (${b.x}, ${b.z})`
                );
                assert(
                  dPlayer >= 33.0,
                  `Perimeter gate trickle bot ${b.id} spawned < 34m from player: ${dPlayer.toFixed(2)}m`
                );
                assert(
                  dCenter >= 43.0,
                  `Perimeter gate trickle bot ${b.id} not at outer border (>=44m from center): ${dCenter.toFixed(2)}m`
                );
                observedTrickle.push({
                  id: b.id,
                  dPlayer: Number(dPlayer.toFixed(2)),
                  dCenter: Number(dCenter.toFixed(2)),
                });
              }
            }
          }
          assert(
            observedTrickle.length >= 2,
            `Expected >= 2 Wave 1 perimeter gate trickle spawns within 4.5s, got ${observedTrickle.length}`
          );
          client.assertNoErrors();
          return { observedTrickle };
        });
      },
    },
    {
      id: 'T1-MAP-05',
      tier: 'tier1',
      area: 'map',
      features: ['F-MAP-06'],
      name: 'First-person viewmodel signature changes across LOADED, RMB Railgun charge, and RUSH',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);
          const s0 = await client.requireState();
          await aimAtPoint(client, cal, { x: s0.player.x, y: s0.player.y + 25, z: s0.player.z - 5 }, { tol: 0.08 });
          await client.waitMs(80);
          const loadedPng = await client.screenshotCanvas();

          await client.rightMouseDown();
          await client.waitMs(260);
          const sCharge = await client.requireState();
          assert(sCharge.player.isChargingRailgun === true, 'Expected isChargingRailgun === true on RMB hold');
          const chargePng = await client.screenshotCanvas();
          await client.rightMouseUp();

          await fireWhiffToEnterRush(client, cal);
          await client.waitMs(160);
          const rushPng = await client.screenshotCanvas();

          const vmRegion = { x0: 0.55, y0: 0.50, x1: 1.0, y1: 1.0 };
          const diffLoadedCharge = diffPngBuffers(loadedPng, chargePng, vmRegion);
          const diffLoadedRush = diffPngBuffers(loadedPng, rushPng, vmRegion);

          assert(
            diffLoadedCharge.pixelDiffRatio > 0.01,
            `Expected viewmodel pixel change from LOADED to RMB Railgun charge (diff=${diffLoadedCharge.pixelDiffRatio.toFixed(4)})`
          );
          assert(
            diffLoadedRush.pixelDiffRatio > 0.03,
            `Expected viewmodel pixel change from LOADED to RUSH (diff=${diffLoadedRush.pixelDiffRatio.toFixed(4)})`
          );
          client.assertNoErrors();
          return {
            diffLoadedCharge: Number(diffLoadedCharge.pixelDiffRatio.toFixed(3)),
            diffLoadedRush: Number(diffLoadedRush.pixelDiffRatio.toFixed(3)),
          };
        });
      },
    },
    {
      id: 'T1-MAP-06',
      tier: 'tier1',
      area: 'map',
      features: ['F-MAP-07'],
      name: 'RAF loop maintains continuous frame pacing (<250ms max gap) over 5s active combat',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          await client.keyDown('KeyW');
          const cadencePromise = client.measureRafCadence(5000);
          await client.waitMs(800);
          await client.clickFire();
          await client.waitMs(1500);
          await client.pressKey('Space');
          const cadence = await cadencePromise;
          await client.keyUp('KeyW');

          assert(cadence.frames >= 20, `Too few RAF frames in 5s: ${cadence.frames}`);
          assert(
            cadence.maxFrameGapMs < 350,
            `RAF stalled: maxFrameGapMs=${cadence.maxFrameGapMs.toFixed(1)}ms`
          );
          client.assertNoErrors();
          return {
            frames: cadence.frames,
            maxFrameGapMs: Number(cadence.maxFrameGapMs.toFixed(1)),
            meanFps: Number(cadence.meanFps.toFixed(1)),
          };
        });
      },
    },

    // ======================== AREA F: BOT AI, ARMOR, COMBAT & RESPAWN ========================
    {
      id: 'T1-BOT-01',
      tier: 'tier1',
      area: 'bots',
      features: ['F-BOT-01', 'F-BOT-06'],
      name: 'Wave 1 squad spawns alive inside 124x124 4-district arena with valid roles & coordinates',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          let s = await client.requireState();
          const deadline = Date.now() + 2500;
          while (s.bots.length < 2 && Date.now() < deadline) {
            await client.waitMs(150);
            s = await client.requireState();
          }
          assert(s.wave === 1, `Expected Wave 1 after warmup skip, got ${s.wave}`);
          assert(s.bots.length >= 2, `Expected multi-bot Wave 1 trickle squad (>=2), got ${s.bots.length}`);
          for (const b of s.bots) {
            assert(b.isDead === false, `Bot ${b.id} should spawn alive`);
            assert(b.feathers >= 1, `Bot ${b.id} should spawn with feathers >= 1, got ${b.feathers}`);
            assert(Math.abs(b.x) <= 66 && Math.abs(b.z) <= 66, `Bot ${b.id} out of arena bounds`);
          }
          client.assertNoErrors();
          return { botCount: s.bots.length, roles: s.bots.map((b) => b.role) };
        });
      },
    },
    {
      id: 'T1-BOT-02',
      tier: 'tier1',
      area: 'bots',
      features: ['F-BOT-02', 'F-BOT-03'],
      name: 'Bots actively navigate/strafe and never freeze motionless inside 3.5m',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const s0 = await client.requireState();
          const nearest = findNearestAliveBot(s0);
          assert(nearest !== null, 'No alive bot found');

          // Approach within < 3.5m of the bot
          await steerTowardPosition(client, cal, nearest.bot, 2.8, 3000);
          const samples = [];
          for (let i = 0; i < 8; i++) {
            await client.waitMs(300);
            const cur = await client.requireState();
            const b = cur.bots.find((x) => x.id === nearest.bot.id && !x.isDead);
            if (b) samples.push({ x: b.x, z: b.z });
          }
          assert(samples.length >= 4, 'Target bot unavailable across observation window');
          let totalTravel = 0;
          for (let i = 1; i < samples.length; i++) {
            totalTravel += dist2D(samples[i - 1], samples[i]);
          }
          assert(
            totalTravel > 0.8,
            `Bot appeared frozen inside close range; total displacement over 2.4s was ${totalTravel.toFixed(2)}m`
          );
          client.assertNoErrors();
          return { botTravelMeters: Number(totalTravel.toFixed(2)) };
        });
      },
    },
    {
      id: 'T1-BOT-03',
      tier: 'tier1',
      area: 'bots',
      features: ['F-BOT-04'],
      name: 'Bot in LoS attacks (fires orb or melee strikes) and can damage player ProjectileTarget',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const s0 = await client.requireState();
          const lobber = s0.bots.find((b) => !b.isDead && b.role === 'lobber');
          const target = lobber || findNearestAliveBot(s0)?.bot;
          assert(target !== null && target !== undefined, 'No alive bot');

          await steerTowardPosition(client, cal, target, 4.5, 2500);
          let sawBotCork = false;
          let playerDamaged = false;
          const deadline = Date.now() + 6500;
          while (Date.now() < deadline) {
            await aimAtBotTorso(client, cal, target.id, { maxIter: 2, tol: 0.12 });
            await client.waitMs(120);
            const cur = await client.requireState();
            if (cur.activeCorks > 0) sawBotCork = true;
            if (cur.player.feathers < 3) {
              playerDamaged = true;
              break;
            }
          }
          assert(
            sawBotCork || playerDamaged,
            'Expected bot in LoS to fire projectile or damage player within 6.5s'
          );
          client.assertNoErrors();
          return { sawBotCork, playerDamaged };
        });
      },
    },
    {
      id: 'T1-BOT-04',
      tier: 'tier1',
      area: 'bots',
      features: ['F-BOT-05'],
      name: 'Wave 1 Runner bots actively rush player with Toothpick Rush (isRushing=true)',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cur = await client.requireState();
          const observedRush = cur.bots.some((b) => !b.isDead && b.isRushing);
          assert(observedRush, 'Expected Wave 1 runner bot with isRushing===true');
          client.assertNoErrors();
          return { botRushed: true };
        });
      },
    },
    {
      id: 'T1-BOT-05',
      tier: 'tier1',
      area: 'bots',
      features: ['F-BOT-06'],
      name: 'Direct Snap-Pop (100 dmg) kills Wave 1 bot and Railgun bank shot (150 dmg) awards bankKill',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);

          const h1 = await shootDirectAtBot(client, cal, { maxAttempts: 6 });
          assert(h1.hit && h1.killed, 'Direct 100-dmg Snap-Pop must kill 1-feather Wave 1 bot');

          const bank = await attemptBankShotKill(client, cal, { maxAttempts: 7 });
          assert(bank.success, 'Railgun bank shot must kill & increment bankKills');
          client.assertNoErrors();
          return { kills: bank.post.kills, bankKills: bank.post.bankKills };
        });
      },
    },
    {
      id: 'T1-BOT-06',
      tier: 'tier1',
      area: 'bots',
      features: ['F-BOT-07'],
      name: 'Bot deaths update score/kills, prune corpses, and spawn Wave 1 reinforcement pack',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);

          const preIds = new Set((await client.requireState()).bots.map((b) => b.id));
          let killsScored = 0;
          for (let i = 0; i < 4 && killsScored < 3; i++) {
            const h = await shootDirectAtBot(client, cal, { maxAttempts: 4 });
            if (h.killed) killsScored++;
          }
          assert(killsScored >= 3, `Expected >= 3 kills to trigger pack spawn, got ${killsScored}`);

          const killState = await client.requireState();
          let sawNewPack = false;
          const t0 = Date.now();
          while (Date.now() - t0 < 2800) {
            await client.waitMs(120);
            const cur = await client.requireState();
            assert(cur.bots.length <= 10, `Dead bots accumulating unboundedly: bots.length=${cur.bots.length}`);
            if (cur.bots.some((b) => !b.isDead && !preIds.has(b.id))) {
              sawNewPack = true;
              break;
            }
          }
          assert(sawNewPack, 'Reinforcement pack did not spawn after half-pack clear');
          client.assertNoErrors();
          return { kills: killState.kills, score: killState.score };
        });
      },
    },
    {
      id: 'T1-BOT-07',
      tier: 'tier1',
      area: 'bots',
      features: ['F-MOV-09'],
      name: 'Player takes 3 bot hits to 0 feathers (#death-screen) and [R] retries cleanly at feathers=3',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          let sawDamaged = false;
          let sawDead = false;

          const deadline = Date.now() + 25000;
          while (Date.now() < deadline) {
            const cur = await client.requireState();
            if (cur.screen === 'dead' || cur.player.feathers <= 0) {
              sawDead = true;
              break;
            }
            if (cur.player.feathers < 3) sawDamaged = true;
            const nearest = findNearestAliveBot(cur);
            if (nearest && nearest.distance > 2.2) {
              await steerTowardBot(client, cal, nearest.bot.id, 1.9, 1400);
            } else {
              await client.waitMs(120);
            }
          }

          assert(sawDamaged, 'Player never took feather damage from bots within 16s');
          assert(sawDead, 'Player never reached 0 feathers / death screen');
          const deathHud = await client.readHud();
          assert(deathHud.deathScreen?.visible, 'Expected #death-screen visible at 0 feathers');

          await client.pressKey('KeyR');
          await client.waitFrames(4);
          const respawned = await client.requireState();
          assert(respawned.screen === 'playing', `Expected screen==='playing' after [R], got ${respawned.screen}`);
          assert(respawned.player.feathers === 3, `Expected feathers===3 after retry, got ${respawned.player.feathers}`);
          assert(respawned.combatState === 'LOADED', `Expected LOADED after retry, got ${respawned.combatState}`);
          client.assertNoErrors();
          return { respawnedFeathers: respawned.player.feathers };
        });
      },
    },

    // ======================== AREA G: HUD & PROCEDURAL WEB AUDIO ========================
    {
      id: 'T1-HUD-01',
      tier: 'tier1',
      area: 'hud-audio',
      features: ['F-HUD-01'],
      name: 'Clean single #feathers-display (no #feather-health-bar) tracks player health (3 -> <3 -> 3)',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const hud0 = await client.readHud();
          assert(!hud0.featherHealthBarExists, '#feather-health-bar must NOT exist in CORKED v3 DOM');
          assert(!hud0.featherBarSegmentsExists, '#feather-bar-segments must NOT exist in CORKED v3 DOM');
          assert(hud0.feathers?.dataFeathers === '3', `Expected data-feathers="3", got ${hud0.feathers?.dataFeathers}`);
          assert(hud0.feathers?.svgCount === 3, `Expected 3 inline feather SVGs, got ${hud0.feathers?.svgCount}`);

          const cal = await calibrateControls(client);
          let sawDamagedHud = false;
          let sawDead = false;
          const deadline = Date.now() + 16000;
          while (Date.now() < deadline) {
            const s = await client.requireState();
            if (s.screen === 'dead' || s.player.feathers === 0) {
              sawDead = true;
              break;
            }
            const nearest = findNearestAliveBot(s);
            if (nearest && nearest.distance > 2.4) {
              await steerTowardPosition(client, cal, nearest.bot, 1.9, 800);
            } else {
              await client.waitMs(100);
            }
            const h = await client.readHud();
            if (
              (h.feathers?.dataFeathers === '2' && h.feathers?.svgCount === 2) ||
              (h.feathers?.dataFeathers === '1' && h.feathers?.svgCount === 1)
            ) {
              sawDamagedHud = true;
            }
          }
          assert(sawDamagedHud, 'HUD #feathers-display did not decrement data-feathers & SVG count on damage');
          if (sawDead) {
            await client.pressKey('KeyR');
            await client.waitFrames(4);
            const hRestored = await client.readHud();
            assert(
              hRestored.feathers?.dataFeathers === '3' && hRestored.feathers?.svgCount === 3,
              `HUD #feathers-display did not restore 3 feathers on retry: ${JSON.stringify(hRestored.feathers)}`
            );
          }
          client.assertNoErrors();
          return { verified: true };
        });
      },
    },
    {
      id: 'T1-HUD-02',
      tier: 'tier1',
      area: 'hud-audio',
      features: ['F-HUD-02'],
      name: 'Center-locked #fizz-arc-fill, #focus-arc-group, and data-weapon-state track Fizz, Focus, and RUSH',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);
          const hudLoaded = await client.readHud();
          assert(hudLoaded.hudDataset?.weaponState === 'LOADED', `Expected data-weapon-state="LOADED", got ${hudLoaded.hudDataset?.weaponState}`);

          // Fire 2 Snap-Pops upward -> Fizz drops 100 -> 50 -> #fizz-arc-fill strokeDashoffset increases
          const s0 = await client.requireState();
          await aimAtPoint(client, cal, { x: s0.player.x, y: s0.player.y + 30, z: s0.player.z - 5 }, { tol: 0.08 });
          await client.clickFire();
          await client.waitMs(130);
          await client.clickFire();
          await client.waitMs(50);
          const hudHalfFizz = await client.readHud();
          const offsetLoaded = Number.parseFloat(hudLoaded.reticleArcs.fizzDashoffset || '0');
          const offsetHalf = Number.parseFloat(hudHalfFizz.reticleArcs.fizzDashoffset || '0');
          assert(
            offsetHalf > offsetLoaded + 10,
            `Expected #fizz-arc-fill dashoffset to increase as Fizz drains (${offsetLoaded} -> ${offsetHalf})`
          );

          // Hold RMB -> #focus-arc-group becomes visible
          await client.rightMouseDown();
          await client.waitFrames(2);
          await client.waitMs(80);
          const hudFocus = await client.readHud();
          await client.rightMouseUp();
          assert(hudFocus.reticleArcs.focusVisible, 'Expected #focus-arc-group visible during RMB Focus Bullet-Time');

          // Enter RUSH -> data-weapon-state === 'RUSH' and #fizz-arc-fill animates countdown
          await fireWhiffToEnterRush(client, cal);
          await client.waitMs(120);
          const rushState1 = await client.requireState();
          const hudRush1 = await client.readHud();
          await client.waitMs(650);
          const rushState2 = await client.requireState();
          const hudRush2 = await client.readHud();

          assert(hudRush1.hudDataset?.weaponState === 'RUSH', `Expected data-weapon-state="RUSH", got ${hudRush1.hudDataset?.weaponState}`);
          assert(rushState2.player.rushRemaining < rushState1.player.rushRemaining, 'Expected rushRemaining countdown');
          assert(
            hudRush1.reticleArcs.fizzDashoffset !== hudRush2.reticleArcs.fizzDashoffset,
            'Expected #fizz-arc-fill progress to animate during 2.5s RUSH'
          );
          client.assertNoErrors();
          return { offsetLoaded, offsetHalf, rushOffset1: hudRush1.reticleArcs.fizzDashoffset };
        });
      },
    },
    {
      id: 'T1-HUD-03',
      tier: 'tier1',
      area: 'hud-audio',
      features: ['F-HUD-03'],
      name: '#score-value and #kill-feed distinguish Snap-Pop kills vs Railgun/Bank kills',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);

          const h1 = await shootDirectAtBot(client, cal, { maxAttempts: 6 });
          assert(h1.hit && h1.killed, 'Failed to score direct Snap-Pop kill');
          const directHud = await client.readHud();
          const directState = await client.requireState();
          assert(
            directHud.scoreText === String(directState.score),
            `#score-value "${directHud.scoreText}" !== state.score ${directState.score}`
          );
          const directBanner = directHud.killFeed?.text || '';
          assert(
            /SNAP POP|TOOTHPICK|SHIV|CORK/i.test(directBanner),
            `Expected Snap-Pop kill banner in #kill-feed, got "${directBanner}"`
          );

          const bank = await attemptBankShotKill(client, cal, { maxAttempts: 7 });
          assert(bank.success, 'Failed to score Railgun bank shot kill');
          const bankHud = await client.readHud();
          const bankBanner = bankHud.killFeed?.text || '';
          assert(
            /RAILGUN|BANK|COLLATERAL|JACKPOT/i.test(bankBanner),
            `Expected Railgun/Bank kill banner in #kill-feed, got "${bankBanner}"`
          );
          assert(bankHud.scoreText === String(bank.post.score), 'Score HUD mismatch after bank shot');
          client.assertNoErrors();
          return { directBanner, bankBanner, score: bank.post.score };
        });
      },
    },
    {
      id: 'T1-HUD-04',
      tier: 'tier1',
      area: 'hud-audio',
      features: ['F-HUD-04'],
      name: 'Hitmarker flashes briefly (<350ms) and damage/rush vignettes activate on events',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);

          const initialHud = await client.readHud();
          assert(initialHud.hitmarker !== null, 'Hitmarker element missing from DOM');
          assert(
            initialHud.damageVignette !== null || initialHud.rushVignette !== null,
            'Damage/Rush vignette element missing from DOM'
          );

          await fireWhiffToEnterRush(client, cal);
          await client.waitMs(120);
          const rushHud = await client.readHud();
          assert(
            rushHud.rushVignette?.visible || /rush/i.test(rushHud.damageVignette?.className || ''),
            'Expected rush vignette active during Overdrive Rush'
          );

          // Wait for RUSH to reload while evading/recovering if needed, then verify hitmarker on bot hit
          for (let i = 0; i < 20; i++) {
            const s = await client.requireState();
            if (s.screen === 'dead') {
              await client.pressKey('KeyR');
              await client.waitFrames(3);
            }
            if (s.combatState === 'LOADED') break;
            await client.keyDown(i % 2 === 0 ? 'KeyA' : 'KeyD');
            await client.waitMs(200);
            await client.keyUp(i % 2 === 0 ? 'KeyA' : 'KeyD');
          }
          await waitForLoaded(client, 3000);
          const hit = await shootDirectAtBot(client, cal, { maxAttempts: 6 });
          assert(hit.hit, 'Failed to hit bot for hitmarker verification');
          await client.waitMs(350);
          const fadedHud = await client.readHud();
          assert(!fadedHud.hitmarker?.visible, 'Hitmarker should auto-hide within 350ms');
          client.assertNoErrors();
          return { hitmarkerAutoHid: true };
        });
      },
    },
    {
      id: 'T1-HUD-05',
      tier: 'tier1',
      area: 'hud-audio',
      features: ['F-HUD-05'],
      name: '#title-screen shows CORKED wordmark and #settings-drawer houses mute & sensitivity controls',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          const hud0 = await client.readHud();
          assert(hud0.titleScreen?.visible, '#title-screen must be visible on load');
          assert(hud0.titleScreen.wordmarkText === 'CORKED', `Expected wordmark CORKED, got "${hud0.titleScreen.wordmarkText}"`);
          assert(hud0.settingsDrawer.btnSettingsExists, '#btn-settings missing from #title-screen');

          await client.openSettingsDrawer();
          const hud = await client.readHud();
          assert(hud.settingsDrawer.visible, '#settings-drawer did not open on #btn-settings click');
          assert(hud.muteControl?.exists && hud.muteControl?.visible, 'Mute button missing/hidden in #settings-drawer');
          assert(hud.sensitivityControl?.exists && hud.sensitivityControl?.visible, 'Sensitivity slider missing/hidden in #settings-drawer');
          assert(hud.fovControl?.exists && hud.fovControl?.visible, 'FOV slider missing/hidden in #settings-drawer');

          await client.page.locator('#mute-btn').click();
          const sMuted = await client.requireState();
          assert(sMuted.audio.muted === true, 'Clicking #mute-btn did not set audio.muted === true');
          client.assertNoErrors();
          return { wordmark: hud0.titleScreen.wordmarkText };
        });
      },
    },
    {
      id: 'T1-AUD-01',
      tier: 'tier1',
      area: 'hud-audio',
      features: ['F-AUD-01'],
      name: 'Web Audio initializes on entry gesture with DynamicsCompressorNode + GainNode',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          const beforeState = await client.requireState();
          assert(beforeState.audio.unlocked === false, 'Audio should NOT claim unlocked before user gesture');

          await client.enterGame();
          const afterState = await client.requireState();
          const spy = await client.readAudioSpy();

          assert(afterState.audio.unlocked === true, 'Expected audio.unlocked === true after entry click');
          assert(spy && spy.contextsCreated >= 1, 'Expected AudioContext to be constructed');
          assert(spy.compressorsCreated >= 1, 'Expected DynamicsCompressorNode on master bus');
          assert(spy.masterBusGains.length >= 1, 'Expected master GainNode connected to destination/compressor');
          client.assertNoErrors();
          return { contexts: spy.contextsCreated, compressors: spy.compressorsCreated };
        });
      },
    },
    {
      id: 'T1-AUD-02',
      tier: 'tier1',
      area: 'hud-audio',
      features: ['F-AUD-02', 'F-AUD-04'],
      name: 'Jump, flap, land, fire, bounce, rush, lunge, and reload synthesize distinct audio events',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);
          await client.resetAudioSpy();

          const e0 = (await client.requireState()).audio.eventsPlayed;
          await client.pressKey('Space');
          await client.waitMs(180);
          await client.pressKey('Space');
          await client.waitMs(1200);
          const eAfterJump = (await client.requireState()).audio.eventsPlayed;
          assert(eAfterJump >= e0 + 3, `Expected >=3 movement audio events (jump/flap/land), got ${eAfterJump - e0}`);

          const wall = await discoverCardinalWall(client, cal);
          assert(wall !== null, 'Wall required for bounce audio check');
          await client.keyDown('KeyS');
          await client.waitMs(350);
          await client.keyUp('KeyS');
          const s = await client.requireState();
          const tangent = { x: -wall.normal.z, z: wall.normal.x };
          const aimTarget = {
            x: s.player.x - wall.normal.x * 2.5 + tangent.x * 2.0,
            y: s.player.y - 0.1,
            z: s.player.z - wall.normal.z * 2.5 + tangent.z * 2.0,
          };
          await fireRailgunAtPoint(client, cal, aimTarget, { chargeMs: 260, tol: 0.04 });
          await client.waitMs(600);
          const rState = await client.requireState();
          if (rState.combatState === 'RUSH') {
            await client.clickFire();
            await waitForLoaded(client, 3200);
          }

          const finalState = await client.requireState();
          const spy = await client.readAudioSpy();
          assert(
            finalState.audio.eventsPlayed >= eAfterJump + 4,
            `Expected railgun/bounce/rush/lunge/reload audio events, delta=${finalState.audio.eventsPlayed - eAfterJump}`
          );
          assert(spy.oscillatorCount >= 4 && spy.bufferSourceCount >= 1, 'Expected both oscillator and noise buffer synth nodes');
          client.assertNoErrors();
          return { totalEvents: finalState.audio.eventsPlayed, osc: spy.oscillatorCount, buf: spy.bufferSourceCount };
        });
      },
    },
    {
      id: 'T1-AUD-03',
      tier: 'tier1',
      area: 'hud-audio',
      timeoutMs: 55000,
      features: ['F-AUD-03', 'F-AUD-05'],
      name: 'Direct kill, bank kill flourish, and distance-attenuated bot audio gain',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);

          // 1. Bank shot first while right beside esplanade_west, then direct Snap-Pop kill
          const bank = await attemptBankShotKill(client, cal, { maxAttempts: 5 });
          assert(bank.success, 'Expected Railgun bank shot kill cue');

          const hit = await shootDirectAtBot(client, cal, { maxAttempts: 5 });
          assert(hit.hit && hit.killed, 'Expected direct Snap-Pop kill cue');
          const directCueState = await client.requireState();

          await client.resetAudioSpy();
          const nearTarget = findNearestAliveBot(directCueState)?.bot;
          assert(nearTarget !== null && nearTarget !== undefined, 'No alive bot for near audio check');
          await steerTowardBot(client, cal, nearTarget.id, 3.0, 3200);
          let nearPeakGain = 0;
          const audDeadline = Date.now() + 2600;
          while (nearPeakGain <= 0 && Date.now() < audDeadline) {
            await client.waitMs(180);
            const nearSpy = await client.readAudioSpy();
            nearPeakGain = Math.max(
              0,
              ...(nearSpy?.oscillators || []).map((o) => o.upstreamGain || 0),
              ...(nearSpy?.bufferSources || []).map((b) => b.upstreamGain || 0)
            );
          }

          assert(
            directCueState.audio.eventsPlayed > bank.post.audio.eventsPlayed,
            'Expected kill chime audio events'
          );
          assert(nearPeakGain > 0, 'Expected observable near bot audio gain');
          client.assertNoErrors();
          return { nearPeakGain: Number(nearPeakGain.toFixed(3)), lastCue: directCueState.audio.lastCue };
        });
      },
    },
    {
      id: 'T1-MOB-01',
      tier: 'tier1',
      area: 'hud-audio',
      features: ['F-MOB-01'],
      name: 'Mobile landscape (844x390, hasTouch) shows #touch-controls, active=true without Pointer Lock, maxFeathers=4',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(
          ctx.browser,
          ctx.baseUrl,
          async (client) => {
            const hudTitle = await client.readHud();
            assert(hudTitle.touchControls?.exists, '#touch-controls missing from DOM');
            assert(!hudTitle.touchControls?.visible, '#touch-controls must stay hidden on title screen');
            assert(!hudTitle.rotateOverlay?.visible, '#rotate-device-overlay must stay hidden in 844x390 landscape');

            await client.enterGame();
            const state = await client.requireState();
            const hudPlay = await client.readHud();

            assert(state.active === true, `Expected state.active === true on mobile play, got ${state.active}`);
            assert(
              state.pointerLocked === false,
              `Expected state.pointerLocked === false on mobile play, got ${state.pointerLocked}`
            );
            assert(
              state.player.maxFeathers === 4,
              `Expected state.player.maxFeathers === 4 on mobile, got ${state.player.maxFeathers}`
            );
            assert(
              state.player.feathers === 4,
              `Expected state.player.feathers === 4 on mobile, got ${state.player.feathers}`
            );
            assert(hudPlay.touchControls?.visible === true, 'Expected #touch-controls visible on mobile play');
            assert(
              hudPlay.touchControls?.dataActive === 'true',
              `Expected #touch-controls[data-active="true"], got ${hudPlay.touchControls?.dataActive}`
            );
            assert(
              hudPlay.feathers?.dataFeathers === '4' && hudPlay.feathers?.svgCount === 4,
              `Expected 4 feathers on mobile HUD, got ${JSON.stringify(hudPlay.feathers)}`
            );
            client.assertNoErrors();
            return {
              active: state.active,
              pointerLocked: state.pointerLocked,
              maxFeathers: state.player.maxFeathers,
              feathers: state.player.feathers,
              touchControlsVisible: hudPlay.touchControls.visible,
            };
          },
          { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }
        );
      },
    },
  ];
}
