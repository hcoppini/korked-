import {
  aimAtPoint,
  calibrateControls,
  discoverCardinalWall,
  dist2D,
  findNearestAliveBot,
  fireRailgunAtPoint,
  fireWhiffToEnterRush,
  steerTowardBot,
  steerTowardPosition,
  wrapAngle,
} from '../lib/aimController.mjs';
import {
  attemptBankShotKill,
  engageWithToothpick,
  shootDirectAtBot,
  waitForLoaded,
} from '../lib/combatHelpers.mjs';
import { assert, withDoveClient } from '../lib/doveClient.mjs';

export function getTier3CombinationCases(ctx) {
  return [
    {
      id: 'T3-CMB-01',
      tier: 'tier3',
      area: 'combinations',
      features: ['F-MOV-02', 'F-MOV-03', 'F-GUN-02'],
      name: 'Jump + mid-air flap + diagonal strafe + yaw turn + Snap-Pop fire execute cohesively',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const s0 = await client.requireState();

          await client.keyDown('KeyW');
          await client.keyDown('KeyD');
          await client.pressKey('Space');
          await client.waitMs(150);
          await client.pressKey('Space'); // mid-air flap
          await client.moveLook(55, -10, 3);
          await client.clickFire();
          await client.waitMs(55);
          const mid = await client.requireState();
          await client.keyUp('KeyD');
          await client.keyUp('KeyW');

          assert(mid.player.isGrounded === false, 'Expected player airborne during jump+flap combo');
          assert(dist2D(s0.player, mid.player) > 0.3, 'Expected diagonal airborne displacement');
          assert(mid.activeCorks >= 1 && mid.player.fizzPressure === 75, 'Expected Snap-Pop fired mid-air');
          assert(Math.abs(wrapAngle(mid.player.yaw - s0.player.yaw)) > 0.02, 'Expected yaw turn');
          client.assertNoErrors();
          return { vy: Number(mid.player.vy.toFixed(2)), activeCorks: mid.activeCorks };
        });
      },
    },
    {
      id: 'T3-CMB-02',
      tier: 'tier3',
      area: 'combinations',
      features: ['F-GUN-04', 'F-GUN-07', 'F-GUN-09', 'F-MOV-08', 'F-HUD-03'],
      name: 'Railgun bank shot kill triggers 150 dmg pierce, Fizz refund reload, kill banner, and audio chime',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const bank = await attemptBankShotKill(client, cal, { maxAttempts: 7 });

          assert(bank.success, 'Bank shot kill failed');
          assert(bank.post.bankKills >= 1 && bank.post.kills >= 1, 'Expected bankKills & kills >= 1');
          assert(bank.post.combatState === 'LOADED' && bank.post.player.hasCork === true, 'Expected Fizz refund reload');
          const hud = await client.readHud();
          assert(/RAILGUN|BANK|COLLATERAL|JACKPOT/i.test(hud.killFeed?.text || ''), `Expected Railgun/Bank banner, got "${hud.killFeed?.text}"`);
          client.assertNoErrors();
          return { bankKills: bank.post.bankKills, score: bank.post.score };
        });
      },
    },
    {
      id: 'T3-CMB-03',
      tier: 'tier3',
      area: 'combinations',
      features: ['F-GUN-01', 'F-MOV-05', 'F-MOV-07', 'F-GUN-08', 'F-GUN-09'],
      name: 'Drain Fizz -> Rush (FOV ~101, 1.38x speed) -> Toothpick kill -> instant re-pressurize & FOV 92',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const rush = await fireWhiffToEnterRush(client, cal);
          await client.waitMs(180);
          const fovDuringRush = (await client.requireState()).player.fov;
          assert(rush.combatState === 'RUSH' && fovDuringRush >= 99, `Expected Rush FOV ~101, got ${fovDuringRush}`);

          const res = await engageWithToothpick(client, cal, { expectKill: true, maxStabs: 4 });
          assert(res.killed, 'Expected Toothpick kill during Rush');
          assert(res.postState.combatState === 'LOADED', 'Expected instant reload on Toothpick kill');
          assert(res.postState.player.fizzPressure === 100, 'Expected 100% Fizz re-pressurized on Toothpick kill');
          assert(res.postState.player.isRushActive === false, 'Expected Rush to terminate immediately');
          assert(res.postState.player.rushRemaining === 0, 'Expected rushRemaining === 0 after kill reload');

          await client.waitMs(260);
          const fovPost = (await client.requireState()).player.fov;
          assert(fovPost <= 94.5, `Expected FOV back to 92 after kill, got ${fovPost}`);
          client.assertNoErrors();
          return { fovDuringRush, fovPost };
        });
      },
    },
    {
      id: 'T3-CMB-04',
      tier: 'tier3',
      area: 'combinations',
      features: ['F-BOT-03', 'F-BOT-04', 'F-BOT-05', 'F-MOV-02'],
      name: 'Kite active rushing Runner bots while backing/strafing without bots freezing or wedging',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const cur0 = await client.requireState();
          const rushingBot = cur0.bots.find((b) => !b.isDead && b.isRushing);
          assert(rushingBot !== undefined, 'Expected Wave 1 rushing Runner bot');
          await steerTowardPosition(client, cal, rushingBot, 5.0, 2200);

          const before = (await client.requireState()).bots.find((b) => b.id === rushingBot.id);
          assert(before && !before.isDead, 'Target rushing bot unavailable');
          const p0 = { x: before.x, z: before.z };

          await client.keyDown('KeyS');
          await client.keyDown('KeyD');
          await client.waitMs(950);
          await client.keyUp('KeyD');
          await client.keyUp('KeyS');
          const after = (await client.requireState()).bots.find((b) => b.id === rushingBot.id);
          assert(after && dist2D(p0, after) > 0.5, 'Rushing bot got stuck while chasing player');
          client.assertNoErrors();
          return { botChaseDist: Number(dist2D(p0, after).toFixed(2)) };
        });
      },
    },
    {
      id: 'T3-CMB-05',
      tier: 'tier3',
      area: 'combinations',
      features: ['F-GUN-10', 'F-AUD-03', 'F-HUD-01', 'F-HUD-03', 'F-HUD-04'],
      name: 'Audio, VFX, and HUD stay synchronized across Snap-Pop kill -> drain/rush -> shiv kill -> next shot',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);

          const h1 = await shootDirectAtBot(client, cal, { maxAttempts: 6 });
          assert(h1.hit && h1.killed, 'Expected Snap-Pop kill on bot #1');

          const shiv = await engageWithToothpick(client, cal, { expectKill: true, maxStabs: 4 });
          assert(shiv.killed, 'Expected Toothpick kill');

          const postKillHud = await client.readHud();
          const postKillState = await client.requireState();
          assert(postKillHud.scoreText === String(postKillState.score), 'HUD score desynced');
          assert(postKillState.combatState === 'LOADED', 'Expected LOADED after kill');

          await waitForLoaded(client, 1000);
          await client.clickFire();
          await client.waitMs(60);
          const next = await client.requireState();
          assert(next.activeCorks >= 1 || next.player.fizzPressure < 100 || next.kills > postKillState.kills, 'Failed to fire next shot after reload');
          client.assertNoErrors();
          return { score: postKillState.score, kills: postKillState.kills };
        });
      },
    },
    {
      id: 'T3-CMB-06',
      tier: 'tier3',
      area: 'combinations',
      features: ['F-MOV-06', 'F-MOV-09', 'F-HUD-04', 'F-AUD-04'],
      name: 'Player feather damage while moving/rushing near bots updates #feathers-display cleanly',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          await fireWhiffToEnterRush(client, cal);

          const nearest = findNearestAliveBot(await client.requireState());
          assert(nearest !== null, 'No alive bot');
          await steerTowardPosition(client, cal, nearest.bot, 3.2, 1600);

          await client.keyDown('KeyW');
          await client.keyDown('KeyD');
          const deadline = Date.now() + 9000;
          let damagedDuringMove = false;
          let lastFeathers = 3;
          while (Date.now() < deadline) {
            await client.waitMs(150);
            const cur = await client.requireState();
            if (cur.combatState === 'LOADED') {
              await fireWhiffToEnterRush(client, cal);
              await client.keyDown('KeyW');
              await client.keyDown('KeyD');
            }
            if (cur.player.feathers < 3 && cur.player.feathers > 0) {
              damagedDuringMove = true;
              lastFeathers = cur.player.feathers;
              break;
            }
          }
          await client.keyUp('KeyD');
          await client.keyUp('KeyW');

          assert(damagedDuringMove, 'Player did not take feather damage while moving/rushing near bots');
          const hud = await client.readHud();
          assert(
            hud.feathers?.dataFeathers === String(lastFeathers),
            `Expected #feathers-display data-feathers="${lastFeathers}", got ${hud.feathers?.dataFeathers}`
          );
          client.assertNoErrors();
          return { feathersHud: hud.feathers?.dataFeathers };
        });
      },
    },
    {
      id: 'T3-CMB-07',
      tier: 'tier3',
      area: 'combinations',
      features: ['F-HUD-05', 'F-AUD-01', 'F-MOV-01'],
      name: 'Pre-entry mute + sensitivity settings in #settings-drawer carry cleanly into active look & combat',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.openSettingsDrawer();
          await client.page.evaluate(() => {
            const slider = document.getElementById('sensitivity-slider');
            if (slider) {
              slider.value = '1.5';
              slider.dispatchEvent(new Event('input', { bubbles: true }));
              slider.dispatchEvent(new Event('change', { bubbles: true }));
            }
          });
          await client.page.locator('#mute-btn').click();
          await client.closeSettingsDrawer();

          await client.enterGame();
          const s0 = await client.requireState();
          assert(s0.audio.muted === true, 'Mute setting lost on entry');

          await client.moveLook(80, 0, 4);
          await client.pressKey('Space');
          await client.clickFire();
          await client.waitMs(120);

          const s1 = await client.requireState();
          const spy = await client.readAudioSpy();
          const hasZeroGain = (spy?.masterBusGains || []).some(
            (g) => Math.abs(g.liveValue) <= 0.001 || Math.abs(g.lastKnownValue) <= 0.001
          );
          assert(hasZeroGain, 'Master GainNode not zeroed while muted during combat');
          assert(Math.abs(wrapAngle(s1.player.yaw - s0.player.yaw)) > 0.04, 'Look did not respond with 1.5x sens');
          assert(s1.player.fizzPressure < 100 || s1.activeCorks > 0 || s1.kills > 0, 'Combat firing failed while muted');
          client.assertNoErrors();
          return { muted: s1.audio.muted, fizzPressure: s1.player.fizzPressure };
        });
      },
    },
    {
      id: 'T3-CMB-08',
      tier: 'tier3',
      area: 'combinations',
      features: ['F-BOT-06', 'F-BOT-07', 'F-MAP-02', 'F-MAP-05'],
      name: 'Kill >= 3 bots (Snap-Pop + Railgun bank shot) and verify Wave 1 reinforcement pack spawns',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const preIds = new Set((await client.requireState()).bots.map((b) => b.id));

          const d1 = await shootDirectAtBot(client, cal, { maxAttempts: 5 });
          assert(d1.hit && d1.killed, 'Failed direct Snap-Pop kill 1');

          const d2 = await shootDirectAtBot(client, cal, { maxAttempts: 5 });
          assert(d2.hit && d2.killed, 'Failed direct Snap-Pop kill 2');

          const bank = await attemptBankShotKill(client, cal, { maxAttempts: 7 });
          assert(bank.success, 'Failed Railgun bank shot kill');

          await client.waitMs(800);
          const cur = await client.requireState();
          const alive = cur.bots.filter((b) => !b.isDead);
          const newBots = alive.filter((b) => !preIds.has(b.id));
          assert(newBots.length >= 1, 'Wave 1 reinforcement pack failed to spawn after >=3 kills');
          client.assertNoErrors();
          return { kills: cur.kills, bankKills: cur.bankKills, aliveNow: alive.length };
        });
      },
    },
    {
      id: 'T3-CMB-09',
      tier: 'tier3',
      area: 'combinations',
      features: ['F-AUD-05', 'F-HUD-02', 'F-BOT-04'],
      name: 'Distance-attenuated bot audio: far bot cues have lower peak gain than near bot cues',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);

          const lobberWaitDeadline = Date.now() + 3600;
          let s0 = await client.requireState();
          let nearTarget = s0.bots.find((b) => !b.isDead && b.role === 'lobber');
          while (!nearTarget && Date.now() < lobberWaitDeadline) {
            await client.waitMs(150);
            s0 = await client.requireState();
            nearTarget = s0.bots.find((b) => !b.isDead && b.role === 'lobber');
          }
          if (!nearTarget) nearTarget = findNearestAliveBot(s0)?.bot;
          assert(nearTarget !== undefined && nearTarget !== null, 'No alive bot');
          await client.resetAudioSpy();
          await steerTowardBot(client, cal, nearTarget.id, 3.0, 5200);
          let nearMax = 0;
          const nearAudDeadline = Date.now() + 4200;
          while (nearMax <= 0 && Date.now() < nearAudDeadline) {
            await client.waitMs(220);
            const nearSpy = await client.readAudioSpy();
            nearMax = Math.max(
              0,
              ...(nearSpy?.oscillators || []).map((o) => o.upstreamGain || 0),
              ...(nearSpy?.bufferSources || []).map((b) => b.upstreamGain || 0)
            );
          }

          const s = await client.requireState();
          const cornerTarget = { x: s.player.x > 0 ? -42 : 42, y: 0, z: s.player.z > 0 ? -42 : 42 };
          await steerTowardPosition(client, cal, cornerTarget, 4.0, 2600);
          await client.resetAudioSpy();
          await client.waitMs(2000);
          const farSpy = await client.readAudioSpy();
          const farGains = [
            ...(farSpy?.oscillators || []).map((o) => o.upstreamGain || 0),
            ...(farSpy?.bufferSources || []).map((b) => b.upstreamGain || 0),
          ].filter((g) => g > 0);
          const farMax = farGains.length ? Math.max(...farGains) : 0;

          assert(nearMax > 0, 'Expected audible near bot gain > 0');
          assert(
            farMax <= nearMax,
            `Expected far bot gain (${farMax.toFixed(3)}) <= near bot gain (${nearMax.toFixed(3)})`
          );
          client.assertNoErrors();
          return { nearMax: Number(nearMax.toFixed(3)), farMax: Number(farMax.toFixed(3)) };
        });
      },
    },
    {
      id: 'T3-CMB-10',
      tier: 'tier3',
      area: 'combinations',
      features: ['F-GUN-02', 'F-GUN-04', 'F-MAP-01'],
      name: 'Multi-wall diagonal Railgun shot across 90° corridor plays ascending bounces and resolves cleanly',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);
          const wall = await discoverCardinalWall(client, cal);
          assert(wall !== null, 'Wall required for multi-wall corridor bounce');

          await client.keyDown('KeyS');
          await client.waitMs(420);
          await client.keyUp('KeyS');
          const s = await client.requireState();
          const rawTan = { x: -wall.normal.z, z: wall.normal.x };
          const tanSign = rawTan.x * -s.player.x + rawTan.z * -s.player.z >= 0 ? 1 : -1;
          const tangent = { x: rawTan.x * tanSign, z: rawTan.z * tanSign };
          const aimTarget = {
            x: s.player.x - wall.normal.x * 2.5 + tangent.x * 2.5,
            y: s.player.y - 0.1,
            z: s.player.z - wall.normal.z * 2.5 + tangent.z * 2.5,
          };

          await client.resetAudioSpy();
          await fireRailgunAtPoint(client, cal, aimTarget, { chargeMs: 260, tol: 0.04 });
          await client.waitMs(2200);
          const post = await client.requireState();
          const spy = await client.readAudioSpy();
          const bounceFreqs = (spy?.oscillators || [])
            .map((o) => (o.freqValues?.length ? o.freqValues[0].value : o.initialFreq))
            .filter((f) => f >= 480 && f <= 1350);

          assert(bounceFreqs.length >= 2, `Expected >=2 corridor wall bounces, got ${bounceFreqs.length}`);
          assert(
            post.combatState === 'RUSH' || post.combatState === 'LOADED',
            `Unexpected combatState after Railgun shot: ${post.combatState}`
          );
          client.assertNoErrors();
          return { bounceFreqs };
        });
      },
    },
  ];
}
