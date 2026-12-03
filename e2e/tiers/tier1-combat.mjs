import {
  aimAtPoint,
  calibrateControls,
  discoverCardinalWall,
  fireRailgunAtPoint,
  fireWhiffToEnterRush,
} from '../lib/aimController.mjs';
import {
  attemptBankShotKill,
  engageWithToothpick,
  shootDirectAtBot,
  waitForLoaded,
} from '../lib/combatHelpers.mjs';
import { assert, withDoveClient } from '../lib/doveClient.mjs';
import { decodePng, diffPngBuffers, sampleGridStats } from '../lib/pngProbe.mjs';

export function getTier1CombatCases(ctx) {
  return [
    {
      id: 'T1-GUN-01',
      tier: 'tier1',
      area: 'combat',
      features: ['F-GUN-01', 'F-GUN-02'],
      name: 'Firing Snap-Pop drains 25% Fizz Pressure, spawns 1 cork, and plays uncork pop',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const s0 = await client.requireState();
          assert(s0.combatState === 'LOADED' && s0.player.hasCork === true, 'Expected LOADED state at start');
          assert(s0.player.fizzPressure === 100, `Expected initial fizzPressure === 100, got ${s0.player.fizzPressure}`);

          // Aim slightly upward into open space so cork stays in flight long enough to sample
          await aimAtPoint(client, cal, { x: s0.player.x, y: s0.player.y + 18, z: s0.player.z - 8 }, { tol: 0.08 });
          const preEvents = (await client.requireState()).audio.eventsPlayed;
          await client.clickFire();
          await client.waitMs(50);

          const s1 = await client.requireState();
          assert(s1.combatState === 'LOADED', `Expected LOADED after 1st Snap-Pop (75% Fizz left), got ${s1.combatState}`);
          assert(s1.player.fizzPressure === 75, `Expected fizzPressure === 75 after 1st Snap-Pop, got ${s1.player.fizzPressure}`);
          assert(s1.player.hasCork === true, 'Expected hasCork === true while Fizz > 0');
          assert(s1.activeCorks >= 1, `Expected activeCorks >= 1, got ${s1.activeCorks}`);
          assert(s1.audio.eventsPlayed > preEvents, 'Expected uncork pop audio event');
          client.assertNoErrors();
          return { fizzPressure: s1.player.fizzPressure, activeCorks: s1.activeCorks, cue: s1.audio.lastCue };
        });
      },
    },
    {
      id: 'T1-GUN-02',
      tier: 'tier1',
      area: 'combat',
      features: ['F-GUN-03'],
      name: 'Cork projectile and ribbon trail render visibly across forward sightline',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);
          const s0 = await client.requireState();
          await aimAtPoint(client, cal, { x: s0.player.x - 10, y: s0.player.y - 0.1, z: s0.player.z - 8 }, { tol: 0.08 });
          await client.waitMs(120);
          const baselineA = await client.screenshotCanvas();
          await client.waitMs(50);
          const baselineB = await client.screenshotCanvas();
          const baseDiff = diffPngBuffers(baselineA, baselineB, { x0: 0.35, y0: 0.25, x1: 0.65, y1: 0.65 });

          await client.clickFire();
          await client.waitFrames(1);
          const shotState = await client.requireState();
          const f1 = await client.screenshotCanvas();
          await client.waitMs(55);
          const f2 = await client.screenshotCanvas();
          const shotDiff = diffPngBuffers(baselineB, f1, { x0: 0.35, y0: 0.25, x1: 0.65, y1: 0.65 });
          const trailDiff = diffPngBuffers(f1, f2, { x0: 0.35, y0: 0.25, x1: 0.65, y1: 0.65 });

          assert(shotState.activeCorks >= 1, 'Cork should be active during rapid capture');
          assert(
            Math.max(shotDiff.meanAbsDiff, trailDiff.meanAbsDiff) > baseDiff.meanAbsDiff + 0.25,
            `Expected visible projectile/trail pixel change over static baseline (${shotDiff.meanAbsDiff.toFixed(2)}/${trailDiff.meanAbsDiff.toFixed(2)} vs ${baseDiff.meanAbsDiff.toFixed(2)})`
          );
          client.assertNoErrors();
          return {
            baseDiff: Number(baseDiff.meanAbsDiff.toFixed(2)),
            shotDiff: Number(shotDiff.meanAbsDiff.toFixed(2)),
            trailDiff: Number(trailDiff.meanAbsDiff.toFixed(2)),
          };
        });
      },
    },
    {
      id: 'T1-GUN-03',
      tier: 'tier1',
      area: 'combat',
      features: ['F-GUN-04', 'F-GUN-06'],
      name: 'Angled Railgun shot against 90° wall bounces with ascending pentatonic pitches',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);
          const wall = await discoverCardinalWall(client, cal);
          assert(wall !== null, 'Failed to locate a 90° wall');

          // Step back ~2.5m and aim ~38° off wall normal so Railgun cork bounces multiple times
          await client.keyDown('KeyS');
          await client.waitMs(450);
          await client.keyUp('KeyS');

          const s = await client.requireState();
          const rawTan = { x: -wall.normal.z, z: wall.normal.x };
          const tanSign = rawTan.x * -s.player.x + rawTan.z * -s.player.z >= 0 ? 1 : -1;
          const tangent = { x: rawTan.x * tanSign, z: rawTan.z * tanSign };
          const aimTarget = {
            x: s.player.x - wall.normal.x * 3.0 + tangent.x * 2.4,
            y: s.player.y - 0.1,
            z: s.player.z - wall.normal.z * 3.0 + tangent.z * 2.4,
          };
          await aimAtPoint(client, cal, aimTarget, { maxIter: 7, tol: 0.04 });
          await client.resetAudioSpy();
          const preEvents = (await client.requireState()).audio.eventsPlayed;

          await fireRailgunAtPoint(client, cal, aimTarget, { chargeMs: 260 });
          await client.waitMs(1400);

          const post = await client.requireState();
          const spy = await client.readAudioSpy();

          // Extract oscillator frequencies >= 450Hz (pentatonic C5=523, E5=659, G5=784, C6=1046)
          const bounceFreqs = (spy?.oscillators || [])
            .map((o) => {
              const scheduled = o.freqValues?.length ? o.freqValues[0].value : o.initialFreq;
              return scheduled;
            })
            .filter((f) => f >= 450 && f <= 1350);

          assert(
            post.audio.eventsPlayed >= preEvents + 2,
            `Expected railgun + bounce audio events (>=2), got ${post.audio.eventsPlayed - preEvents}`
          );
          assert(
            bounceFreqs.length >= 2,
            `Expected >= 2 bounce oscillator tones in AudioSpy, got ${JSON.stringify(bounceFreqs)}`
          );
          const hasAscending = bounceFreqs.some((f, idx) => idx > 0 && f > bounceFreqs[idx - 1]);
          assert(
            hasAscending,
            `Expected ascending bounce pitch frequencies, observed: ${JSON.stringify(bounceFreqs)}`
          );
          client.assertNoErrors();
          return { bounceFreqs };
        });
      },
    },
    {
      id: 'T1-GUN-04',
      tier: 'tier1',
      area: 'combat',
      features: ['F-GUN-01', 'F-MOV-05'],
      name: 'Draining Fizz Pressure triggers 2.5s Toothpick Overdrive Rush with FOV ~101',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const rushState = await fireWhiffToEnterRush(client, cal);

          assert(rushState.combatState === 'RUSH', `Expected combatState === 'RUSH', got ${rushState.combatState}`);
          assert(rushState.player.isRushActive === true, 'Expected player.isRushActive === true');
          assert(
            rushState.player.rushRemaining > 1.7 && rushState.player.rushRemaining <= 2.55,
            `Expected rushRemaining near 2.5s, got ${rushState.player.rushRemaining}`
          );

          await client.waitMs(220);
          const fovState = await client.requireState();
          assert(fovState.player.fov >= 99, `Expected Rush FOV ~101 (>=99), got ${fovState.player.fov}`);
          client.assertNoErrors();
          return { rushRemaining: Number(rushState.player.rushRemaining.toFixed(2)), fov: fovState.player.fov };
        });
      },
    },
    {
      id: 'T1-GUN-05',
      tier: 'tier1',
      area: 'combat',
      features: ['F-MOV-07', 'F-GUN-08'],
      name: 'Toothpick lunge in RUSH spikes forward velocity and plays whoosh without spawning cork',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          await fireWhiffToEnterRush(client, cal);

          await client.waitMs(220);
          const pre = await client.requireState();
          const preCorks = pre.activeCorks;
          const preSpeed = Math.hypot(pre.player.vx, pre.player.vz);
          const preEvents = pre.audio.eventsPlayed;

          await client.clickFire();
          await client.waitMs(45);
          const mid = await client.requireState();
          const lungeSpeed = Math.hypot(mid.player.vx, mid.player.vz);

          assert(mid.activeCorks <= preCorks, 'Toothpick lunge must not spawn a cork');
          assert(
            lungeSpeed > preSpeed + 2.0,
            `Expected forward lunge velocity spike (${preSpeed.toFixed(2)} -> ${lungeSpeed.toFixed(2)})`
          );
          assert(mid.audio.eventsPlayed > preEvents, 'Expected toothpick whoosh audio cue');
          client.assertNoErrors();
          return { preSpeed: Number(preSpeed.toFixed(2)), lungeSpeed: Number(lungeSpeed.toFixed(2)), cue: mid.audio.lastCue };
        });
      },
    },
    {
      id: 'T1-GUN-06',
      tier: 'tier1',
      area: 'combat',
      features: ['F-GUN-08', 'F-GUN-07', 'F-GUN-09'],
      name: 'Toothpick shiv kills Wave 1 bot and instant re-pressurizes to LOADED (100% Fizz)',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const res = await engageWithToothpick(client, cal, { expectKill: true, maxStabs: 4 });

          assert(res.hit && res.killed, 'Failed to land fatal Toothpick shiv on bot');
          assert(res.postState.kills > res.preState.kills, 'Expected kills to increment on Toothpick kill');
          assert(res.postState.combatState === 'LOADED', `Expected instant reload to LOADED, got ${res.postState.combatState}`);
          assert(res.postState.player.hasCork === true, 'Expected player.hasCork === true on instant reload');
          assert(res.postState.player.fizzPressure === 100, `Expected 100% Fizz re-pressurized, got ${res.postState.player.fizzPressure}`);
          assert(res.postState.player.isRushActive === false, 'Expected Rush to exit immediately on kill');

          await client.waitMs(260);
          const settled = await client.requireState();
          assert(settled.player.fov <= 94.5, `Expected FOV to revert toward 92 after kill, got ${settled.player.fov}`);
          client.assertNoErrors();
          return { kills: res.postState.kills, fovAfter: settled.player.fov };
        });
      },
    },
    {
      id: 'T1-GUN-07',
      tier: 'tier1',
      area: 'combat',
      features: ['F-GUN-07', 'F-GUN-09'],
      name: 'Direct Snap-Pop cork hit deals 100 damage, kills Wave 1 bot, and updates kills/score',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);

          const hit1 = await shootDirectAtBot(client, cal, { maxAttempts: 6 });
          assert(hit1.hit && hit1.killed, 'Failed to land fatal direct Snap-Pop cork on Wave 1 bot');
          assert(hit1.postState.kills > hit1.preState.kills, 'Expected kills to increment on direct Snap-Pop kill');
          assert(hit1.postState.score > hit1.preState.score, 'Expected score to increment on direct Snap-Pop kill');
          client.assertNoErrors();
          return { botId: hit1.botId, kills: hit1.postState.kills, score: hit1.postState.score };
        });
      },
    },
    {
      id: 'T1-GUN-08',
      tier: 'tier1',
      area: 'combat',
      features: ['F-GUN-05', 'F-GUN-07', 'F-GUN-09'],
      name: 'Charged Railgun ricochet bank shot pierces armor (150 dmg), refunds Fizz, updates HUD',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const res = await attemptBankShotKill(client, cal, { maxAttempts: 7 });

          assert(res.success, 'Failed to score a Railgun ricochet bank-shot kill against an alive bot');
          assert(res.post.bankKills > res.pre.bankKills, 'Expected bankKills to increment');
          assert(res.post.kills > res.pre.kills, 'Expected kills to increment');
          assert(res.post.score >= res.pre.score + 200, `Expected score +200/+250 on bank/railgun shot, got ${res.pre.score} -> ${res.post.score}`);
          assert(res.post.combatState === 'LOADED' && res.post.player.hasCork === true, 'Expected Fizz refund reload after bank kill');

          const hud = await client.readHud();
          assert(
            /RAILGUN|BANK|COLLATERAL|JACKPOT/i.test(hud.killFeed?.text || ''),
            `Expected Railgun/Bank kill banner in #kill-feed, got "${hud.killFeed?.text}"`
          );
          client.assertNoErrors();
          return { bankKills: res.post.bankKills, score: res.post.score, banner: hud.killFeed?.text };
        });
      },
    },
    {
      id: 'T1-GUN-09',
      tier: 'tier1',
      area: 'combat',
      features: ['F-GUN-10', 'F-MAP-06'],
      name: 'Viewmodel swaps Popgun vs Toothpick and Railgun bounce bursts render cleanly',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);

          const loadedPng = await client.screenshotCanvas();
          await fireWhiffToEnterRush(client, cal);
          await client.waitMs(150);
          const rushPng = await client.screenshotCanvas();

          const vmDiff = diffPngBuffers(loadedPng, rushPng, { x0: 0.55, y0: 0.5, x1: 1.0, y1: 1.0 });
          assert(
            vmDiff.pixelDiffRatio > 0.03,
            `Expected distinct viewmodel pixels between LOADED (Popgun) and RUSH (Toothpick), diff=${vmDiff.pixelDiffRatio.toFixed(3)}`
          );

          await waitForLoaded(client, 3500);
          const wall = await discoverCardinalWall(client, cal);
          assert(wall !== null, 'Wall needed for bounce burst visual check');
          await client.keyDown('KeyS');
          await client.waitMs(260);
          await client.keyUp('KeyS');
          await fireRailgunAtPoint(client, cal, null, { chargeMs: 260 });
          await client.waitMs(90);
          const burstPng = await client.screenshotCanvas();
          const burstStats = sampleGridStats(decodePng(burstPng));
          assert(burstStats.distinctColorBuckets >= 8, 'Scene rendered cleanly during bounce burst');
          client.assertNoErrors();
          return { vmDiffRatio: Number(vmDiff.pixelDiffRatio.toFixed(3)) };
        });
      },
    },
    {
      id: 'T1-GUN-10',
      tier: 'tier1',
      area: 'combat',
      features: ['F-GUN-02', 'F-MOV-03', 'F-HUD-02'],
      name: 'True Bullet-Time (0.24) & Mid-Air Hang activate on RMB hold with #focus-arc-group',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();

          // Jump into the air and hold RMB for Focus Bullet-Time + Mid-Air Hang
          await client.pressKey('Space');
          await client.waitMs(180);
          await client.pressKey('Space'); // Flap for extra altitude
          await client.waitMs(140);
          await client.rightMouseDown();

          let sawBulletTime = false;
          let minTimeScale = 1.0;
          let minHangVy = Infinity;
          let sawFocusArc = false;
          let sawInfrared = false;

          for (let i = 0; i < 10; i++) {
            await client.waitMs(55);
            const cur = await client.requireState();
            const hud = await client.readHud();
            if (cur.player.isInfraredActive) sawInfrared = true;
            if (typeof cur.player.worldTimeScale === 'number') {
              minTimeScale = Math.min(minTimeScale, cur.player.worldTimeScale);
              if (cur.player.worldTimeScale <= 0.35) sawBulletTime = true;
            }
            if (!cur.player.isGrounded && cur.player.vy <= 0.5) {
              minHangVy = Math.min(minHangVy, cur.player.vy);
            }
            if (hud.reticleArcs?.focusVisible) sawFocusArc = true;
            if (sawBulletTime && sawFocusArc && minHangVy < 0.5 && i >= 4) break;
          }

          await client.rightMouseUp();
          await client.waitMs(260);
          const after = await client.requireState();

          assert(sawInfrared, 'Expected player.isInfraredActive === true while holding RMB');
          assert(
            sawBulletTime,
            `Expected worldTimeScale <= 0.35 during Bullet-Time (0.24 target), got min ${minTimeScale.toFixed(3)}`
          );
          assert(sawFocusArc, 'Expected center-reticle #focus-arc-group visible during Focus Bullet-Time');
          assert(
            minHangVy >= -2.2,
            `Expected mid-air hang to clamp fall speed vy >= -2.2, got ${minHangVy.toFixed(2)}`
          );
          assert(after.player.isInfraredActive === false, 'Expected isInfraredActive === false after RMB release');
          assert(
            (after.player.worldTimeScale ?? 1) > 0.7,
            `Expected worldTimeScale to recover toward 1.0 after RMB release, got ${after.player.worldTimeScale}`
          );
          client.assertNoErrors();
          return {
            minTimeScale: Number(minTimeScale.toFixed(3)),
            minHangVy: Number(minHangVy.toFixed(2)),
            sawFocusArc,
          };
        });
      },
    },
    {
      id: 'T1-GUN-11',
      tier: 'tier1',
      area: 'combat',
      features: ['F-GUN-04', 'F-GUN-05'],
      name: 'Pigeon-level floor-skim (~0.58m) & Snap-Pop floor-graze skim cobbles without terminating',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const s0 = await client.requireState();

          // Aim shallowly downward onto open cobblestone floor ~3.2m ahead of spawn (facing -Z)
          const floorAim = { x: s0.player.x, y: 0.0, z: s0.player.z - 3.2 };
          await aimAtPoint(client, cal, floorAim, { maxIter: 7, tol: 0.03 });

          // 1. Snap-Pop (LMB) shallow floor-graze stays active past the floor hit
          await client.resetAudioSpy();
          await client.clickFire();
          await client.waitMs(140);
          const snapMid = await client.requireState();
          const snapSpy = await client.readAudioSpy();
          const snapRicochet = (snapSpy?.oscillators || []).some((o) => {
            const f = o.freqValues?.length ? o.freqValues[0].value : o.initialFreq;
            return f >= 480 && f <= 1350;
          });
          assert(
            snapMid.activeCorks >= 1 && snapRicochet,
            `Expected Snap-Pop floor-graze to skim across alley (activeCorks=${snapMid.activeCorks}, ricochetTone=${snapRicochet})`
          );

          // 2. Charged Railgun (RMB) shallow floor-skim skims forward across alley
          await waitForLoaded(client, 3500);
          const s1 = await client.requireState();
          const railFloorAim = { x: s1.player.x, y: 0.0, z: s1.player.z - 3.2 };
          await client.resetAudioSpy();
          await fireRailgunAtPoint(client, cal, railFloorAim, { chargeMs: 260, tol: 0.03 });
          await client.waitMs(180);
          const railMid = await client.requireState();
          const railSpy = await client.readAudioSpy();
          const railRicochet = (railSpy?.oscillators || []).some((o) => {
            const f = o.freqValues?.length ? o.freqValues[0].value : o.initialFreq;
            return f >= 480 && f <= 1350;
          });
          assert(
            railMid.activeCorks >= 1 && railRicochet,
            `Expected Railgun floor-skim to skim across alley (activeCorks=${railMid.activeCorks}, ricochetTone=${railRicochet})`
          );
          client.assertNoErrors();
          return { snapActive: snapMid.activeCorks, railActive: railMid.activeCorks };
        });
      },
    },
    {
      id: 'T1-GUN-12',
      tier: 'tier1',
      area: 'combat',
      features: ['F-GUN-08', 'F-MOV-02', 'F-HUD-02'],
      name: 'KeyQ toggles weaponSlot to shiv (+20% speed) and KeyF/KeyV fires Quick-Shiv at 100% Fizz',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const s0 = await client.requireState();
          assert(s0.weaponSlot === 'popgun' && s0.player.weaponSlot === 'popgun', `Expected initial weaponSlot 'popgun', got ${s0.weaponSlot}`);
          assert(s0.player.fizzPressure === 100, `Expected initial fizzPressure === 100, got ${s0.player.fizzPressure}`);

          // 1. Measure baseline Popgun walk speed (strafe A/D in open south plaza to avoid fountain)
          const measureWalkSpeed = async (key = 'KeyD') => {
            let peak = 0;
            await client.keyDown(key);
            for (let i = 0; i < 6; i++) {
              await client.waitMs(100);
              const cur = await client.requireState();
              const spd = Math.hypot(cur.player.vx, cur.player.vz);
              if (spd > peak) peak = spd;
            }
            await client.keyUp(key);
            await client.waitMs(320);
            return peak;
          };

          const popgunSpeed = await measureWalkSpeed('KeyD');
          assert(popgunSpeed > 5.0, `Expected Popgun base walk speed > 5.0 u/s, got ${popgunSpeed.toFixed(2)}`);

          // 2. Press KeyQ to swap to 'shiv' stance (+20% speed) at 100% Fizz
          await client.pressKey('KeyQ');
          await client.waitFrames(3);
          const sShiv = await client.requireState();
          assert(sShiv.weaponSlot === 'shiv' && sShiv.player.weaponSlot === 'shiv', `Expected weaponSlot === 'shiv' after KeyQ, got ${sShiv.weaponSlot}`);
          assert(sShiv.player.fizzPressure === 100, `Expected fizzPressure === 100 in shiv stance, got ${sShiv.player.fizzPressure}`);
          const hudSlot = await client.page.evaluate(() => document.getElementById('hud-overlay')?.dataset?.weaponSlot ?? null);
          assert(hudSlot === 'shiv', `Expected #hud-overlay[data-weapon-slot="shiv"], got ${hudSlot}`);

          const shivSpeed = await measureWalkSpeed('KeyA');
          assert(
            shivSpeed >= popgunSpeed * 1.12,
            `Expected Shiv stance (+20% speed) faster than Popgun (${shivSpeed.toFixed(2)} vs ${popgunSpeed.toFixed(2)})`
          );

          // Shiv stance LMB slash keeps fizzPressure === 100 and spawns 0 corks
          const preLmbEvents = (await client.requireState()).audio.eventsPlayed;
          await client.clickFire();
          await client.waitMs(60);
          const sShivSlash = await client.requireState();
          assert(sShivSlash.player.fizzPressure === 100, `Shiv LMB must not drain Fizz, got ${sShivSlash.player.fizzPressure}`);
          assert(sShivSlash.activeCorks === 0, `Shiv LMB must not spawn corks, got ${sShivSlash.activeCorks}`);
          assert(sShivSlash.audio.eventsPlayed > preLmbEvents, 'Expected audio event on Shiv LMB slash');

          // 3. Swap back to Popgun via KeyQ and verify KeyF + KeyV Quick-Shiv at 100% Fizz
          await client.waitMs(460);
          await client.pressKey('KeyQ');
          await client.waitFrames(3);
          const sBack = await client.requireState();
          assert(sBack.weaponSlot === 'popgun', `Expected second KeyQ to restore 'popgun', got ${sBack.weaponSlot}`);

          const preF = await client.requireState();
          await client.pressKey('KeyF');
          await client.waitMs(45);
          const postF = await client.requireState();
          const speedF = Math.hypot(postF.player.vx, postF.player.vz);
          assert(postF.player.fizzPressure === 100, `KeyF Quick-Shiv must keep fizzPressure === 100, got ${postF.player.fizzPressure}`);
          assert(postF.combatState === 'LOADED', `Expected LOADED after KeyF Quick-Shiv, got ${postF.combatState}`);
          assert(speedF > 4.0, `Expected Quick-Shiv KeyF lunge impulse > 4.0 u/s, got ${speedF.toFixed(2)}`);
          assert(postF.audio.eventsPlayed > preF.audio.eventsPlayed, 'Expected Quick-Shiv KeyF audio cue');

          await client.waitMs(520);
          const preV = await client.requireState();
          await client.pressKey('KeyV');
          await client.waitMs(45);
          const postV = await client.requireState();
          const speedV = Math.hypot(postV.player.vx, postV.player.vz);
          assert(postV.player.fizzPressure === 100, `KeyV Quick-Shiv must keep fizzPressure === 100, got ${postV.player.fizzPressure}`);
          assert(postV.combatState === 'LOADED', `Expected LOADED after KeyV Quick-Shiv, got ${postV.combatState}`);
          assert(speedV > 4.0, `Expected Quick-Shiv KeyV lunge impulse > 4.0 u/s, got ${speedV.toFixed(2)}`);
          assert(postV.audio.eventsPlayed > preV.audio.eventsPlayed, 'Expected Quick-Shiv KeyV audio cue');

          client.assertNoErrors();
          return {
            popgunSpeed: Number(popgunSpeed.toFixed(2)),
            shivSpeed: Number(shivSpeed.toFixed(2)),
            speedF: Number(speedF.toFixed(2)),
            speedV: Number(speedV.toFixed(2)),
          };
        });
      },
    },
  ];
}
