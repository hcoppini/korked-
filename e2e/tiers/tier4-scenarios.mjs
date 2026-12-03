import {
  aimAtBotTorso,
  aimAtPoint,
  calibrateControls,
  dist2D,
  findNearestAliveBot,
  fireWhiffToEnterRush,
  steerTowardBot,
  steerTowardPosition,
} from '../lib/aimController.mjs';
import {
  attemptBankShotKill,
  engageWithToothpick,
  shootDirectAtBot,
  waitForLoaded,
} from '../lib/combatHelpers.mjs';
import { assert, withDoveClient } from '../lib/doveClient.mjs';
import { computeContrastMetrics, diffPngBuffers } from '../lib/pngProbe.mjs';

export function getTier4ScenarioCases(ctx) {
  return [
    {
      id: 'T4-SCN-01',
      tier: 'tier4',
      area: 'scenarios',
      features: ['F-MOV-01', 'F-MOV-02', 'F-MOV-03', 'F-MOV-04', 'F-MOV-05', 'F-MOV-06', 'F-GUN-01', 'F-GUN-04', 'F-BOT-01', 'F-HUD-01', 'F-AUD-01', 'F-SYS-05'],
      name: '12-second continuous active arena session (Acceptance Anchor)',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const sStart = await client.requireState();
          const initialAudioEvents = sStart.audio.eventsPlayed;

          const startShot = await client.screenshotCanvas();
          const cadencePromise = client.measureRafCadence(12200);

          let sawRushHud = false;
          let sawActiveThroughout = true;
          const weaponStates = new Set();

          const sessionStart = Date.now();
          let step = 0;
          while (Date.now() - sessionStart < 12200) {
            let cur = await client.requireState();
            if (cur.screen === 'dead') {
              await client.pressKey('KeyR');
              await client.waitFrames(3);
              cur = await client.requireState();
            }
            if (!cur.active) sawActiveThroughout = false;
            const hud = await client.readHud();
            if (hud.hudDataset?.weaponState) weaponStates.add(hud.hudDataset.weaponState);
            if (cur.combatState === 'RUSH' && hud.rushVignette?.visible) sawRushHud = true;

            const moveKey = step % 4 === 0 ? 'KeyW' : step % 4 === 1 ? 'KeyA' : step % 4 === 2 ? 'KeyD' : 'KeyW';
            await client.keyDown(moveKey);
            await client.moveLook(step % 2 === 0 ? 45 : -35, step % 3 === 0 ? -8 : 6, 3);
            if (step % 3 === 0) {
              await client.pressKey('Space');
              await client.waitMs(150);
              await client.pressKey('Space');
            }
            if (cur.combatState === 'LOADED') {
              const nearest = findNearestAliveBot(cur);
              if (nearest && step % 2 === 0) {
                await aimAtBotTorso(client, cal, nearest.bot.id, { maxIter: 4, tol: 0.05 });
              }
              await client.clickFire();
            } else if (cur.combatState === 'RUSH') {
              await client.clickFire();
            }
            await client.waitMs(260);
            await client.keyUp(moveKey);
            step++;
          }

          const cadence = await cadencePromise;
          const endShot = await client.screenshotCanvas();
          const visualDiff = diffPngBuffers(startShot, endShot);
          const sEnd = await client.requireState();
          const hudEnd = await client.readHud();

          assert(sawActiveThroughout, 'window.__DOVE_STATE__.active dropped to false during 12s session');
          assert(visualDiff.pixelDiffRatio > 0.05, `Canvas appeared frozen over 12s: diff=${visualDiff.pixelDiffRatio.toFixed(3)}`);
          assert(weaponStates.size >= 2, `HUD data-weapon-state did not transition across LOADED/RUSH: ${JSON.stringify([...weaponStates])}`);
          assert(sawRushHud, 'Did not observe active Rush vignette/HUD during Rush in 12s session');
          assert(hudEnd.scoreText === String(sEnd.score), 'HUD #score-value mismatched snapshot');
          assert(
            hudEnd.feathers?.dataFeathers === String(sEnd.player.feathers),
            `HUD #feathers-display (${hudEnd.feathers?.dataFeathers}) !== snapshot (${sEnd.player.feathers})`
          );
          assert(
            sEnd.audio.eventsPlayed - initialAudioEvents > 5,
            `Expected > 5 audio events over 12s active play, got ${sEnd.audio.eventsPlayed - initialAudioEvents}`
          );
          assert(cadence.maxFrameGapMs < 350, `Frame freeze detected: maxGap=${cadence.maxFrameGapMs.toFixed(1)}ms`);
          client.assertNoErrors();
          return {
            durationMs: Date.now() - sessionStart,
            audioEvents: sEnd.audio.eventsPlayed - initialAudioEvents,
            kills: sEnd.kills,
            score: sEnd.score,
            maxFrameGapMs: Number(cadence.maxFrameGapMs.toFixed(1)),
          };
        });
      },
    },
    {
      id: 'T4-SCN-02',
      tier: 'tier4',
      area: 'scenarios',
      features: ['F-GUN-04', 'F-GUN-05', 'F-GUN-06', 'F-GUN-07', 'F-GUN-09', 'F-MAP-01', 'F-AUD-02', 'F-AUD-03', 'F-HUD-03'],
      name: 'Trick-shot alley duel: 1-shot 150-dmg Railgun ricochet bank kills with banner & chime',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          await client.resetAudioSpy();

          const res = await attemptBankShotKill(client, cal, { maxAttempts: 8 });
          assert(res.success, 'Failed to complete Railgun ricochet bank-shot duel kill');
          assert(res.post.bankKills >= 1, 'Expected bankKills >= 1');
          assert(res.post.combatState === 'LOADED', 'Expected Fizz refund reload on bank kill');

          const hud = await client.readHud();
          assert(/RAILGUN|BANK|COLLATERAL|JACKPOT/i.test(hud.killFeed?.text || ''), `Expected Railgun/Bank banner, got "${hud.killFeed?.text}"`);
          assert(hud.scoreText === String(res.post.score), 'Score HUD mismatch');

          const spy = await client.readAudioSpy();
          assert(spy.oscillatorCount >= 2, 'Expected bounce + kill chime oscillators in AudioSpy');
          client.assertNoErrors();
          return { bankKills: res.post.bankKills, score: res.post.score };
        });
      },
    },
    {
      id: 'T4-SCN-03',
      tier: 'tier4',
      area: 'scenarios',
      features: ['F-GUN-01', 'F-GUN-08', 'F-GUN-09', 'F-MOV-05', 'F-MOV-07', 'F-HUD-02'],
      name: 'Duel of the Whiffs: full LOADED -> Fizz drain -> RUSH -> Toothpick brawl -> LOADED cycle',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const s0 = await client.requireState();
          assert(s0.combatState === 'LOADED', 'Expected initial LOADED');

          const rush = await fireWhiffToEnterRush(client, cal);
          assert(rush.combatState === 'RUSH' && rush.player.isRushActive, 'Expected RUSH');
          const hudRush = await client.readHud();
          assert(hudRush.hudDataset?.weaponState === 'RUSH', 'Expected data-weapon-state === RUSH');

          const brawl = await engageWithToothpick(client, cal, { expectKill: false, maxStabs: 3 });
          assert(brawl.hit, 'Failed to land toothpick shiv in Duel of the Whiffs');

          await waitForLoaded(client, 3200);
          await client.waitMs(260);
          const finalState = await client.requireState();
          assert(finalState.combatState === 'LOADED', 'Did not return cleanly to LOADED');
          assert(finalState.player.fov <= 94.5, `FOV did not return to 92: ${finalState.player.fov}`);
          client.assertNoErrors();
          return { killed: brawl.killed, armorBroken: brawl.armorBroken, finalFov: finalState.player.fov };
        });
      },
    },
    {
      id: 'T4-SCN-04',
      tier: 'tier4',
      area: 'scenarios',
      features: ['F-BOT-01', 'F-BOT-02', 'F-BOT-03', 'F-BOT-04', 'F-BOT-05', 'F-BOT-06', 'F-BOT-07', 'F-MOV-09', 'F-MAP-05', 'F-MAP-07'],
      name: '20-second multi-wave survival & respawn stress (>= 3 kills, bounded bots, stable cadence)',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);

          const t0 = Date.now();
          let maxBotsLen = 0;
          while (Date.now() - t0 < 20500) {
            const cur = await client.requireState();
            maxBotsLen = Math.max(maxBotsLen, cur.bots.length);
            if (cur.screen === 'dead') {
              await client.pressKey('KeyR');
              await client.waitFrames(3);
              continue;
            }
            if (cur.kills >= 3 && Date.now() - t0 >= 12000) {
              break;
            }
            if (cur.combatState === 'LOADED') {
              await shootDirectAtBot(client, cal, { maxAttempts: 2 });
            } else if (cur.combatState === 'RUSH') {
              await engageWithToothpick(client, cal, { expectKill: false, maxStabs: 2 });
            } else {
              await client.waitMs(120);
            }
          }

          await waitForLoaded(client, 3500).catch(() => null);
          const endCadence = await client.measureRafCadence(1500);
          const sEnd = await client.requireState();

          assert(sEnd.kills >= 3, `Expected >= 3 kills during 20s survival stress, got ${sEnd.kills}`);
          assert(maxBotsLen <= 12, `bots[] grew unboundedly: maxBotsLen=${maxBotsLen}`);
          assert(endCadence.maxFrameGapMs < 350, `Frame cadence degraded at end of 20s stress: ${endCadence.maxFrameGapMs}ms`);
          client.assertNoErrors();
          return {
            kills: sEnd.kills,
            score: sEnd.score,
            maxBotsLen,
            endMaxGapMs: Number(endCadence.maxFrameGapMs.toFixed(1)),
          };
        });
      },
    },
    {
      id: 'T4-SCN-05',
      tier: 'tier4',
      area: 'scenarios',
      features: ['F-HUD-05', 'F-AUD-01', 'F-MOV-01', 'F-SYS-05'],
      name: 'Portal session lifecycle: Title -> Settings -> Play (4s) -> Pause/Blur -> Resume (4s)',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.openSettingsDrawer();
          await client.page.locator('#mute-btn').click();
          await client.closeSettingsDrawer();
          await client.enterGame({ skipWarmup: false });
          await client.keyDown('KeyW');
          await client.waitMs(1500);
          await client.pressKey('Escape');
          await client.waitMs(450);
          const paused = await client.requireState();
          await client.releaseAllKeys();
          assert(paused.screen === 'paused', `Expected paused screen on Escape, got ${paused.screen}`);
          assert(Math.hypot(paused.player.vx, paused.player.vz) < 0.6, 'Held KeyW stuck after pause');

          await client.enterGame({ skipWarmup: false });
          await client.pressKey('KeyM');
          await client.waitMs(120);
          await client.clickFire();
          await client.waitMs(2500);
          const resumed = await client.requireState();
          assert(resumed.active === true, 'Expected active===true after resume');
          assert(resumed.audio.muted === false, 'Expected unmuted after KeyM on resume');
          client.assertNoErrors();
          return { resumed: true };
        });
      },
    },
    {
      id: 'T4-SCN-06',
      tier: 'tier4',
      area: 'scenarios',
      features: ['F-MAP-03', 'F-MAP-04', 'F-MAP-07', 'F-SYS-02', 'F-SYS-05'],
      name: 'Chromebook budget & visual contrast audit (pixelRatio<=2, 0 external net reqs, contrast)',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(
          ctx.browser,
          ctx.baseUrl,
          async (client) => {
            await client.enterGame();
            const cal = await calibrateControls(client);
            const nearest = findNearestAliveBot(await client.requireState());
            if (nearest) {
              await aimAtBotTorso(client, cal, nearest.bot.id, { maxIter: 5, tol: 0.05 });
            }
            const hud = await client.readHud();
            const ratio = hud.canvas.width / Math.max(1, hud.canvas.clientWidth);
            assert(ratio <= 2.01, `pixelRatio cap violated: ${ratio.toFixed(2)}`);
            assert(client.externalRequests.length === 0, `External network requests made: ${client.externalRequests.join(', ')}`);

            const png = await client.screenshotCanvas();
            const contrast = computeContrastMetrics(png);
            assert(contrast.full.luminanceStdDev > 12, `Weak scene contrast: ${contrast.full.luminanceStdDev.toFixed(2)}`);
            assert(contrast.full.distinctColorBuckets >= 10, `Low color diversity: ${contrast.full.distinctColorBuckets}`);

            const cadence = await client.measureRafCadence(2500);
            assert(cadence.frames >= 3 && cadence.maxFrameGapMs < 750, `RAF stall under Chromebook audit: ${cadence.maxFrameGapMs}ms (frames=${cadence.frames})`);
            client.assertNoErrors();
            return {
              pixelRatio: Number(ratio.toFixed(2)),
              externalRequests: client.externalRequests.length,
              luminanceStdDev: Number(contrast.full.luminanceStdDev.toFixed(2)),
              meanFps: Number(cadence.meanFps.toFixed(1)),
            };
          },
          { deviceScaleFactor: 3 }
        );
      },
    },
    {
      id: 'T4-SCN-07',
      tier: 'tier4',
      area: 'scenarios',
      timeoutMs: 180000,
      features: ['F-BOT-07', 'F-HUD-05', 'F-MOV-09', 'F-MAP-05'],
      name: 'Wave 2 clear enters safe intermission (bots===0), saves Checkpoint Wave 2, [1] starts Wave 3, and [R] retries checkpoint',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);

          let reachedWave2Intermission = false;
          const clearDeadline = Date.now() + 135000;
          let step = 0;
          let deathsDuringClear = 0;
          const blockedShots = new Map();
          let lastDiag = null;
          let lastTargetId = null;
          let chaseStallCount = 0;
          let lastTargetDist = Infinity;

          while (Date.now() < clearDeadline) {
            const cur = await client.requireState();
            lastDiag = {
              wave: cur.wave,
              kills: cur.kills,
              bots: cur.bots.length,
              feathers: cur.player.feathers,
              deaths: deathsDuringClear,
            };
            if (cur.wave >= 2 && cur.isIntermission && cur.perkDraftActive && cur.bots.length === 0) {
              reachedWave2Intermission = true;
              break;
            }
            if (cur.screen === 'dead') {
              deathsDuringClear++;
              blockedShots.clear();
              chaseStallCount = 0;
              await client.pressKey('KeyR');
              await client.waitFrames(4);
              continue;
            }

            const alive = (cur.bots || []).filter((b) => !b.isDead);
            if (alive.length === 0) {
              await client.waitMs(140);
              continue;
            }
            alive.sort((a, b) => dist2D(cur.player, a) - dist2D(cur.player, b));
            const targetBot = alive[0];
            const dist = dist2D(cur.player, targetBot);

            if (targetBot.id === lastTargetId && dist >= lastTargetDist - 0.5) {
              chaseStallCount++;
            } else {
              lastTargetId = targetBot.id;
              chaseStallCount = 0;
            }
            lastTargetDist = dist;

            // Emergency evade if low health or swarmed in RUSH
            if (cur.player.feathers <= 1 && dist < 5.0) {
              await client.pressKey('Space');
              await client.keyDown('KeyS');
              await client.waitMs(240);
              await client.keyUp('KeyS');
            }

            const prevFails = blockedShots.get(targetBot.id) || 0;
            if (dist <= 2.9) {
              // Instant Quick-Shiv (0 Fizz cost) + hop back to avoid trading hits
              await aimAtBotTorso(client, cal, targetBot.id, { maxIter: 2, tol: 0.25, leadSpeed: 0 });
              await client.pressKey('KeyF');
              await client.keyDown('KeyS');
              await client.waitMs(140);
              await client.keyUp('KeyS');
            } else if (cur.combatState === 'LOADED' && dist <= 26.0 && prevFails < 2) {
              if (cur.weaponSlot === 'shiv') {
                await client.pressKey('KeyQ');
              }
              const preKills = cur.kills;
              const aimed = await aimAtBotTorso(client, cal, targetBot.id, {
                maxIter: 4,
                tol: 0.025,
                leadSpeed: 54,
              });
              if (aimed && aimed.state.combatState === 'LOADED') {
                await client.clickFire();
                await client.waitMs(125);
                const afterShot = await client.requireState();
                const stillAlive = afterShot.bots.some((b) => b.id === targetBot.id && !b.isDead);
                if (stillAlive && afterShot.kills === preKills) {
                  blockedShots.set(targetBot.id, prevFails + 1);
                }
              }
            } else if (cur.combatState === 'RUSH') {
              // Kite safely during 2.5s Rush reload instead of diving into multi-bot packs
              const evadeKey = step % 2 === 0 ? 'KeyA' : 'KeyD';
              await client.keyDown('KeyS');
              await client.keyDown(evadeKey);
              if (step % 3 === 0) await client.pressKey('Space');
              await client.waitMs(240);
              await client.keyUp(evadeKey);
              await client.keyUp('KeyS');
            } else if (chaseStallCount >= 3) {
              // Route via open central cross-streets (x=0 or z=0) + jump-flap to bypass buildings
              chaseStallCount = 0;
              blockedShots.set(targetBot.id, 0);
              const viaPoint =
                Math.abs(cur.player.x) > Math.abs(cur.player.z)
                  ? { x: 0, y: 0, z: targetBot.z * 0.4 }
                  : { x: targetBot.x * 0.4, y: 0, z: 0 };
              await client.pressKey('Space');
              await client.waitMs(120);
              await client.pressKey('Space');
              await steerTowardPosition(client, cal, viaPoint, 4.0, 1200);
            } else {
              // Close distance along open path (shiv stance +20% speed)
              if (cur.weaponSlot !== 'shiv') {
                await client.pressKey('KeyQ');
              }
              if (step % 3 === 0) await client.pressKey('ShiftLeft');
              await steerTowardBot(client, cal, targetBot.id, prevFails >= 2 ? 2.5 : 14.0, 900);
              if (prevFails >= 2) blockedShots.set(targetBot.id, 0);
            }
            step++;
          }

          assert(reachedWave2Intermission, `Failed to clear Wave 1 & Wave 2 into Wave 2 checkpoint intermission (${JSON.stringify(lastDiag)})`);

          // Verify zero enemies spawn while awaiting [1] perk pick
          const intermission0 = await client.requireState();
          const hudDraft = await client.readHud();
          assert(intermission0.isIntermission === true, `Expected isIntermission === true, got ${intermission0.isIntermission}`);
          assert(intermission0.bots.length === 0, `Expected bots.length === 0 during intermission, got ${intermission0.bots.length}`);
          assert(intermission0.checkpointWave === 2, `Expected checkpointWave === 2, got ${intermission0.checkpointWave}`);
          assert(hudDraft.perkDraft?.visible && hudDraft.perkDraft.cardCount === 3, 'Expected #perk-draft-banner with 3 perk cards');

          await client.waitMs(1200);
          const intermissionHold = await client.requireState();
          assert(
            intermissionHold.isIntermission === true && intermissionHold.bots.length === 0,
            'Enemies spawned before [1]/[2]/[3] perk selection!'
          );

          // Pick perk [1] -> transitions to Wave 3 with perk active
          await client.pressKey('Digit1');
          await client.waitFrames(4);
          const wave3Start = await client.requireState();
          assert(wave3Start.wave === 3, `Expected Wave 3 after Digit1 perk pick, got ${wave3Start.wave}`);
          assert(wave3Start.activePerks.length >= 1, 'Expected selected Wave 2 perk in activePerks');
          assert(wave3Start.perkDraftActive === false, 'Expected perkDraftActive === false after Digit1');

          // Wait past 1.5s grace period so Wave 3 bots begin trickle-spawning
          const w3Deadline = Date.now() + 4000;
          let wave3Bots = await client.requireState();
          while ((wave3Bots.bots.length === 0 || wave3Bots.isIntermission) && Date.now() < w3Deadline) {
            await client.waitMs(150);
            wave3Bots = await client.requireState();
          }
          assert(wave3Bots.bots.length >= 1 && !wave3Bots.isIntermission, 'Expected Wave 3 perimeter spawns after grace period');

          // Die in Wave 3 and verify [R] checkpoint retry resumes at Wave 3 with Wave 2 perk intact
          const deathDeadline = Date.now() + 26000;
          let sawDead = false;
          while (Date.now() < deathDeadline) {
            const cur = await client.requireState();
            if (cur.screen === 'dead' || cur.player.feathers <= 0) {
              sawDead = true;
              break;
            }
            const nearest = findNearestAliveBot(cur);
            if (nearest && nearest.distance > 2.2) {
              await steerTowardBot(client, cal, nearest.bot.id, 1.9, 1200);
            } else {
              await client.waitMs(120);
            }
          }
          assert(sawDead, 'Player did not reach death screen in Wave 3 to test checkpoint retry');
          const deathHud = await client.readHud();
          assert(deathHud.deathScreen?.visible, 'Expected #death-screen visible');

          await client.pressKey('KeyR');
          await client.waitFrames(4);
          const retried = await client.requireState();
          assert(retried.screen === 'playing' && retried.wave === 3, `Expected checkpoint retry at Wave 3, got screen=${retried.screen}, wave=${retried.wave}`);
          assert(retried.checkpointWave === 2, `Expected checkpointWave === 2 preserved, got ${retried.checkpointWave}`);
          assert(retried.activePerks.length >= 1, 'Expected Wave 2 perk preserved after checkpoint retry');
          client.assertNoErrors();
          return {
            checkpointWave: retried.checkpointWave,
            activePerks: retried.activePerks,
            waveAfterRetry: retried.wave,
          };
        });
      },
    },
  ];
}
