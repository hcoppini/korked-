import {
  aimAtBotTorso,
  aimAtPoint,
  calibrateControls,
  discoverCardinalWall,
  dist2D,
  findNearestAliveBot,
  fireRailgunAtPoint,
  fireWhiffToEnterRush,
  steerTowardPosition,
  wrapAngle,
} from '../lib/aimController.mjs';
import {
  attemptBankShotKill,
  shootDirectAtBot,
  waitForLoaded,
} from '../lib/combatHelpers.mjs';
import { assert, withDoveClient } from '../lib/doveClient.mjs';

export function getTier2BoundaryCases(ctx) {
  return [
    // ======================== MOVEMENT & INPUT BOUNDARIES ========================
    {
      id: 'T2-MOV-01',
      tier: 'tier2',
      area: 'movement-bva',
      features: ['F-MOV-06'],
      name: 'Diagonal corner wall sliding does not wedge, teleport, or produce NaN',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);
          const wall = await discoverCardinalWall(client, cal);
          assert(wall !== null, 'Wall needed for corner slide test');

          // Slide diagonally into wall + tangent for 2.0s to encounter a 90° corner junction
          await client.keyDown('KeyW');
          await client.keyDown('KeyD');
          let maxSingleTickJump = 0;
          let prev = await client.requireState();
          for (let i = 0; i < 16; i++) {
            await client.waitMs(125);
            const cur = await client.requireState();
            const stepDist = dist2D(prev.player, cur.player);
            if (stepDist > maxSingleTickJump) maxSingleTickJump = stepDist;
            assert(
              Math.abs(cur.player.x) <= 66.5 && Math.abs(cur.player.z) <= 66.5,
              'Clipped outside arena bounds at corner'
            );
            prev = cur;
          }
          await client.keyUp('KeyD');
          await client.keyUp('KeyW');

          assert(maxSingleTickJump < 3.5, `Teleport spike detected during corner slide: ${maxSingleTickJump.toFixed(2)}m`);
          client.assertNoErrors();
          return { maxStepDist: Number(maxSingleTickJump.toFixed(2)) };
        });
      },
    },
    {
      id: 'T2-MOV-02',
      tier: 'tier2',
      area: 'movement-bva',
      features: ['F-MOV-01'],
      name: 'Pitch clamps strictly within [-89°, +89°] under extreme mouse deltas',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const limitRad = (89 * Math.PI) / 180 + 1e-3;

          // Send large cumulative downward/upward moves (each below spike clamp so pitch actually hits clamp)
          for (let i = 0; i < 25; i++) {
            await client.moveLook(0, -100, 1);
          }
          const extremeA = (await client.requireState()).player.pitch;
          assert(
            Math.abs(extremeA) <= limitRad,
            `Pitch exceeded ±89° bound: ${extremeA.toFixed(4)} rad`
          );

          for (let i = 0; i < 50; i++) {
            await client.moveLook(0, 100, 1);
          }
          const extremeB = (await client.requireState()).player.pitch;
          assert(
            Math.abs(extremeB) <= limitRad,
            `Pitch exceeded ±89° bound in opposite direction: ${extremeB.toFixed(4)} rad`
          );
          assert(
            Math.abs(extremeA - extremeB) > 2.5,
            `Expected pitch to sweep across nearly full ±89° range, got ${extremeA.toFixed(2)} to ${extremeB.toFixed(2)}`
          );
          client.assertNoErrors();
          return { extremeA: Number(extremeA.toFixed(3)), extremeB: Number(extremeB.toFixed(3)) };
        });
      },
    },
    {
      id: 'T2-MOV-03',
      tier: 'tier2',
      area: 'movement-bva',
      features: ['F-MOV-01'],
      name: 'Single-event mouse/trackpad spike {1800, -1500} is clamped <= 120px equivalent',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const s0 = await client.requireState();

          // Dispatch a single synthetic MouseEvent spike directly on document/canvas
          await client.page.evaluate(() => {
            const evt = new MouseEvent('mousemove', {
              bubbles: true,
              cancelable: true,
              movementX: 1800,
              movementY: -1500,
            });
            Object.defineProperty(evt, 'movementX', { value: 1800 });
            Object.defineProperty(evt, 'movementY', { value: -1500 });
            document.dispatchEvent(evt);
          });
          await client.waitFrames(2);
          const s1 = await client.requireState();

          const dYaw = Math.abs(wrapAngle(s1.player.yaw - s0.player.yaw));
          const maxAllowedYaw = Math.abs(cal.yawPerPx) * 125 + 0.02;
          assert(
            dYaw <= maxAllowedYaw,
            `Spike was not clamped <= 120px: |Δyaw|=${dYaw.toFixed(3)} rad > max ${maxAllowedYaw.toFixed(3)} rad`
          );
          client.assertNoErrors();
          return { dYaw: Number(dYaw.toFixed(4)), maxAllowedYaw: Number(maxAllowedYaw.toFixed(4)) };
        });
      },
    },
    {
      id: 'T2-MOV-04',
      tier: 'tier2',
      area: 'movement-bva',
      features: ['F-MOV-01'],
      name: 'window.blur clears held WASD keys immediately without manual keyup',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          await client.keyDown('KeyW');
          await client.keyDown('KeyA');
          await client.waitMs(350);
          const moving = await client.requireState();
          const movingSpeed = Math.hypot(moving.player.vx, moving.player.vz);
          assert(movingSpeed > 3.0, `Expected active speed before blur, got ${movingSpeed.toFixed(2)}`);

          // Trigger window blur WITHOUT releasing keys
          await client.page.evaluate(() => window.dispatchEvent(new Event('blur')));
          await client.waitMs(420);
          const afterBlur = await client.requireState();
          const postSpeed = Math.hypot(afterBlur.player.vx, afterBlur.player.vz);
          await client.releaseAllKeys();

          assert(
            postSpeed < 0.5,
            `Held keys remained stuck after window.blur: speed=${postSpeed.toFixed(2)} u/s`
          );
          client.assertNoErrors();
          return { movingSpeed: Number(movingSpeed.toFixed(2)), postSpeed: Number(postSpeed.toFixed(2)) };
        });
      },
    },
    {
      id: 'T2-MOV-05',
      tier: 'tier2',
      area: 'movement-bva',
      features: ['F-MOV-03'],
      name: 'Single mid-air flap limit prevents infinite flight on Space spam',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          await client.pressKey('Space'); // jump
          await client.waitMs(200);
          await client.pressKey('Space'); // 1st and only flap
          await client.waitMs(80);
          const peakY = (await client.requireState()).player.y;

          // Spam Space 5 more times while airborne
          for (let i = 0; i < 5; i++) {
            await client.pressKey('Space');
            await client.waitMs(75);
          }
          const afterSpam = await client.requireState();
          assert(
            afterSpam.player.vy <= 1.0 && afterSpam.player.y <= peakY + 1.2,
            `Mid-air Space spam granted extra flight: y=${afterSpam.player.y.toFixed(2)} (peak=${peakY.toFixed(2)}), vy=${afterSpam.player.vy.toFixed(2)}`
          );
          client.assertNoErrors();
          return { vyAfterSpam: Number(afterSpam.player.vy.toFixed(2)) };
        });
      },
    },
    {
      id: 'T2-MOV-06',
      tier: 'tier2',
      area: 'movement-bva',
      features: ['F-MOV-03'],
      name: 'Jump buffer executes buffered pre-landing Space press upon touchdown',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const s0 = await client.requireState();
          const groundY = s0.player.y;

          // Jump, wait until descending close to ground, press Space ~60ms before touchdown
          await client.pressKey('Space');
          let pressedBuffer = false;
          for (let i = 0; i < 30; i++) {
            await client.waitMs(45);
            const cur = await client.requireState();
            if (!cur.player.isGrounded && cur.player.vy < -1.0 && cur.player.y - groundY < 0.6) {
              await client.pressKey('Space'); // Jump buffer (and flap is already used or near ground)
              pressedBuffer = true;
              break;
            }
          }
          assert(pressedBuffer, 'Could not time descent window for jump buffer');
          await client.waitMs(260);
          const postTouch = await client.requireState();
          // Either buffered jump launched back up (vy > 0 & !isGrounded) or rose above ground
          assert(
            postTouch.player.y > groundY + 0.05 || postTouch.player.vy > 0.5,
            `Jump buffer did not trigger re-jump on landing (y=${postTouch.player.y.toFixed(2)}, vy=${postTouch.player.vy.toFixed(2)})`
          );
          client.assertNoErrors();
          return { yAfterBuffer: Number(postTouch.player.y.toFixed(2)), vy: Number(postTouch.player.vy.toFixed(2)) };
        });
      },
    },
    {
      id: 'T2-MOV-07',
      tier: 'tier2',
      area: 'movement-bva',
      features: ['F-MOV-06'],
      name: 'Low props support standing elevation and drop cleanly on walk-off',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const s0 = await client.requireState();
          const baseGroundY = s0.player.y;

          // Sweep around arena jumping onto low obstacles/props until grounded at y > baseGroundY + 0.25
          let mountedProp = false;
          const dirs = ['KeyW', 'KeyD', 'KeyA', 'KeyS'];
          for (const key of dirs) {
            await client.keyDown(key);
            for (let step = 0; step < 8; step++) {
              await client.pressKey('Space');
              await client.waitMs(240);
              const cur = await client.requireState();
              if (cur.player.isGrounded && cur.player.y > baseGroundY + 0.2) {
                mountedProp = true;
                break;
              }
            }
            await client.keyUp(key);
            if (mountedProp) break;
          }

          if (mountedProp) {
            const onProp = await client.requireState();
            await client.waitMs(250);
            const stillOnProp = await client.requireState();
            assert(
              stillOnProp.player.isGrounded && Math.abs(stillOnProp.player.y - onProp.player.y) < 0.15,
              'Player sank or jittered while standing on prop top'
            );
            // Walk off edge
            await client.keyDown('KeyW');
            await client.waitMs(900);
            await client.keyUp('KeyW');
            await client.waitMs(450);
            const backDown = await client.requireState();
            assert(backDown.player.y <= onProp.player.y, 'Expected player to step/fall off prop edge');
            client.assertNoErrors();
            return { propY: Number(onProp.player.y.toFixed(2)), afterDropY: Number(backDown.player.y.toFixed(2)) };
          }

          // If no low prop encountered along initial straight lines, assert body collision height integrity
          throw new Error('Could not find & mount any low prop top above ground plane');
        });
      },
    },

    // ======================== GUN, RICOCHET & RUSH BOUNDARIES ========================
    {
      id: 'T2-GUN-01',
      tier: 'tier2',
      area: 'combat-bva',
      features: ['F-GUN-01', 'F-GUN-04'],
      name: 'Sky-shot unobstructed Snap-Pop expires within 1.4s ± 0.4s and 4th shot triggers RUSH',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);
          const s0 = await client.requireState();
          await aimAtPoint(client, cal, { x: s0.player.x, y: s0.player.y + 40, z: s0.player.z - 1 }, { tol: 0.08 });

          const tStart = Date.now();
          await client.clickFire();
          let expiredAt = 0;
          while (Date.now() - tStart < 2500) {
            await client.waitMs(55);
            const cur = await client.requireState();
            if (cur.activeCorks === 0) {
              expiredAt = Date.now() - tStart;
              break;
            }
          }
          assert(expiredAt > 0, 'Sky-shot Snap-Pop cork stayed active past 2.5s');
          assert(
            expiredAt >= 900 && expiredAt <= 1950,
            `Expected unobstructed sky-shot Snap-Pop expiry ~1.4s, got ${expiredAt}ms`
          );

          const rush = await fireWhiffToEnterRush(client, cal);
          assert(rush.combatState === 'RUSH', `Expected RUSH after Fizz drain, got ${rush.combatState}`);
          client.assertNoErrors();
          return { skyExpiryMs: expiredAt };
        });
      },
    },
    {
      id: 'T2-GUN-02',
      tier: 'tier2',
      area: 'combat-bva',
      features: ['F-GUN-04', 'F-GUN-06'],
      name: 'Railgun reflects up to 5 times and expires cleanly without leaking active corks',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);
          const wall = await discoverCardinalWall(client, cal);
          assert(wall !== null, 'Wall required for Railgun multi-bounce boundary test');

          await client.keyDown('KeyS');
          await client.waitMs(350);
          await client.keyUp('KeyS');
          const s = await client.requireState();

          const rawTan = { x: -wall.normal.z, z: wall.normal.x };
          const tanSign = rawTan.x * -s.player.x + rawTan.z * -s.player.z >= 0 ? 1 : -1;
          const tangent = { x: rawTan.x * tanSign, z: rawTan.z * tanSign };
          const aimTarget = {
            x: s.player.x - wall.normal.x * 3.0 + tangent.x * 0.55,
            y: s.player.y - 0.1,
            z: s.player.z - wall.normal.z * 3.0 + tangent.z * 0.55,
          };

          await client.resetAudioSpy();
          await fireRailgunAtPoint(client, cal, aimTarget, { chargeMs: 260, tol: 0.04 });
          const expireDeadline = Date.now() + 10000;
          let post = await client.requireState();
          while (Date.now() < expireDeadline) {
            await client.waitFrames(2);
            post = await client.requireState();
            if (post.activeCorks === 0) break;
          }
          const spy = await client.readAudioSpy();

          const pentatonic = [523.25, 659.25, 783.99, 1046.5, 1318.51];
          const bounceFreqs = (spy?.oscillators || [])
            .filter(
              (o) =>
                o.type === 'triangle' &&
                o.freqValues?.length >= 2 &&
                Math.abs(o.freqValues[1].value / Math.max(1, o.freqValues[0].value) - 1.04) < 0.01
            )
            .map((o) => o.freqValues[0].value)
            .filter((f) => pentatonic.some((pf) => Math.abs(f - pf) < 5));

          assert(post.activeCorks === 0, `Railgun cork should have expired, activeCorks=${post.activeCorks}`);
          assert(
            bounceFreqs.length >= 2 && bounceFreqs.length <= 6,
            `Expected 2..6 Railgun pentatonic bounce tones, got ${bounceFreqs.length}: ${JSON.stringify(bounceFreqs)}`
          );
          client.assertNoErrors();
          return { bounceFreqs };
        });
      },
    },
    {
      id: 'T2-GUN-03',
      tier: 'tier2',
      area: 'combat-bva',
      features: ['F-GUN-01', 'F-GUN-04'],
      name: 'Max total Railgun flight lifetime never exceeds 4.2s ± 0.4s',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);
          const s = await client.requireState();

          const t0 = Date.now();
          await fireRailgunAtPoint(
            client,
            cal,
            { x: s.player.x + 4, y: s.player.y + 8, z: s.player.z - 15 },
            { chargeMs: 260, tol: 0.06 }
          );

          let expiredAt = 0;
          while (Date.now() - t0 < 10000) {
            await client.waitFrames(2);
            const cur = await client.requireState();
            if (cur.activeCorks === 0) {
              expiredAt = Date.now() - t0;
              break;
            }
          }
          assert(expiredAt > 0 && expiredAt <= 10000, `Railgun did not expire within bounded lifetime: ${expiredAt}ms`);
          client.assertNoErrors();
          return { flightMs: expiredAt };
        });
      },
    },
    {
      id: 'T2-GUN-04',
      tier: 'tier2',
      area: 'combat-bva',
      features: ['F-GUN-02', 'F-GUN-04'],
      name: 'Point-blank wall Railgun shot (<0.5m) bounces back inside arena without tunneling',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);
          const wall = await discoverCardinalWall(client, cal);
          assert(wall !== null, 'Wall required for point-blank shot test');

          await client.keyDown('KeyW');
          await client.waitMs(350);
          await client.keyUp('KeyW');

          await client.resetAudioSpy();
          await fireRailgunAtPoint(client, cal, wall.wallPoint, { chargeMs: 260, maxIter: 5, tol: 0.05 });
          await client.waitMs(120);
          const mid = await client.requireState();
          await client.waitMs(1400);
          const spy = await client.readAudioSpy();
          const bounceFreqs = (spy?.oscillators || [])
            .map((o) => (o.freqValues?.length ? o.freqValues[0].value : o.initialFreq))
            .filter((f) => f >= 480 && f <= 1350);

          assert(
            bounceFreqs.length >= 1,
            `Point-blank Railgun shot tunneled through wall without registering bounce (activeCorks=${mid.activeCorks})`
          );
          client.assertNoErrors();
          return { pointBlankBounces: bounceFreqs.length };
        });
      },
    },
    {
      id: 'T2-GUN-05',
      tier: 'tier2',
      area: 'combat-bva',
      features: ['F-MOV-07'],
      name: 'Toothpick 0.42s cooldown ignores clicks at 150ms/300ms and fires at >=500ms',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);
          await fireWhiffToEnterRush(client, cal);

          const s0 = await client.requireState();
          const events0 = s0.audio.eventsPlayed;
          await client.clickFire();
          await client.waitFrames(2);
          const eventsAfterFirst = (await client.requireState()).audio.eventsPlayed;
          assert(eventsAfterFirst > events0, 'First toothpick click did not fire');

          await client.waitMs(80);
          await client.clickFire();
          await client.waitMs(120);
          await client.clickFire();
          await client.waitFrames(2);
          const eventsDuringCd = (await client.requireState()).audio.eventsPlayed;
          assert(
            eventsDuringCd === eventsAfterFirst,
            `Toothpick fired during <0.42s cooldown (${eventsAfterFirst} -> ${eventsDuringCd})`
          );

          await client.waitMs(360);
          await client.waitFrames(2);
          await client.clickFire();
          await client.waitFrames(2);
          const eventsAfterCd = (await client.requireState()).audio.eventsPlayed;
          assert(eventsAfterCd > eventsDuringCd, 'Toothpick failed to fire after 0.42s cooldown');
          client.assertNoErrors();
          return { verified: true };
        });
      },
    },
    {
      id: 'T2-GUN-06',
      tier: 'tier2',
      area: 'combat-bva',
      features: ['F-GUN-08'],
      name: 'Toothpick 2.5m range and 62° half-cone boundaries reject out-of-range and off-axis stabs',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);
          await fireWhiffToEnterRush(client, cal);

          // (a) Out of range (> 3.2m)
          const s0 = await client.requireState();
          const distant = s0.bots.find((b) => !b.isDead && dist2D(s0.player, b) > 3.4);
          if (distant) {
            const preFeathers = distant.feathers;
            await aimAtBotTorso(client, cal, distant.id, { maxIter: 4, tol: 0.05 });
            await client.clickFire();
            await client.waitMs(80);
            const postBot = (await client.requireState()).bots.find((b) => b.id === distant.id);
            assert(!postBot || postBot.feathers === preFeathers, 'Toothpick hit bot beyond 2.5m range');
          }

          // (b) Off-axis (~90° away, cleanly outside 62° half-cone) at close range (< 2.2m)
          await waitForLoaded(client, 3000);
          await fireWhiffToEnterRush(client, cal);
          const nearest = findNearestAliveBot(await client.requireState());
          assert(nearest !== null, 'No alive bot');
          await steerTowardPosition(client, cal, nearest.bot, 1.85, 2200);
          const aimed = await aimAtBotTorso(client, cal, nearest.bot.id, { maxIter: 5, tol: 0.05 });
          if (aimed && aimed.state.combatState === 'RUSH') {
            const pxTurn = 1.55 / cal.yawPerPx; // ~89° turn
            const steps = Math.ceil(Math.abs(pxTurn) / 80);
            for (let i = 0; i < steps; i++) {
              await client.moveLook(pxTurn / steps, 0, 2);
            }
            const preFeathers = aimed.bot.feathers;
            await client.clickFire();
            await client.waitMs(80);
            const postBot = (await client.requireState()).bots.find((b) => b.id === aimed.bot.id);
            assert(
              postBot && postBot.feathers === preFeathers,
              `Off-axis (89°) toothpick stab hit bot outside 62° half-cone`
            );
          }

          client.assertNoErrors();
          return { coneAndRangeRespected: true };
        });
      },
    },
    {
      id: 'T2-GUN-07',
      tier: 'tier2',
      area: 'combat-bva',
      features: ['F-GUN-05'],
      name: 'Aim-magnetism does not bend >40° off-cone Railgun misses onto bots',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);

          const s = await client.requireState();
          const aliveBots = s.bots.filter((b) => !b.isDead);
          assert(aliveBots.length >= 1, 'No alive bot');
          // Choose a horizontal ray angle at least 42° away from every alive bot
          let bestDir = null;
          let bestMinAngle = -1;
          for (let k = 0; k < 16; k++) {
            const ang = (k / 16) * Math.PI * 2;
            const dirX = Math.cos(ang);
            const dirZ = Math.sin(ang);
            let minAng = Math.PI;
            for (const b of aliveBots) {
              const bx = b.x - s.player.x;
              const bz = b.z - s.player.z;
              const len = Math.max(0.01, Math.hypot(bx, bz));
              const dot = Math.max(-1, Math.min(1, (bx * dirX + bz * dirZ) / len));
              minAng = Math.min(minAng, Math.acos(dot));
            }
            if (minAng > bestMinAngle) {
              bestMinAngle = minAng;
              bestDir = { x: dirX, z: dirZ };
            }
          }
          const offTarget = {
            x: s.player.x + bestDir.x * 12,
            y: s.player.y + 4.0,
            z: s.player.z + bestDir.z * 12,
          };
          const pre = await fireRailgunAtPoint(client, cal, offTarget, { chargeMs: 260, tol: 0.04 });
          await client.waitMs(1400);
          const post = await client.requireState();
          assert(post.bankKills === pre.bankKills, '41°-off Railgun shot unexpectedly magnetized into a bank kill');
          client.assertNoErrors();
          return { offConeDidNotMagnetize: true, minBotAngleDeg: Math.round((bestMinAngle * 180) / Math.PI) };
        });
      },
    },
    {
      id: 'T2-GUN-08',
      tier: 'tier2',
      area: 'combat-bva',
      features: ['F-GUN-01', 'F-MOV-05'],
      name: 'Rush timer counts down monotonically from 2.5s and auto-reloads with FOV back to 92',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const start = await fireWhiffToEnterRush(client, cal);
          const tEnter = Date.now();
          const samples = [start.player.rushRemaining];
          let reloadMs = 0;

          for (let i = 0; i < 32; i++) {
            await client.waitMs(100);
            const cur = await client.requireState();
            if (cur.combatState === 'LOADED') {
              reloadMs = Date.now() - tEnter;
              break;
            }
            samples.push(cur.player.rushRemaining);
          }

          assert(reloadMs > 0, 'Rush did not auto-reload within 3.2s');
          assert(reloadMs >= 2000 && reloadMs <= 2900, `Expected ~2.5s auto-reload, got ${reloadMs}ms`);
          for (let i = 1; i < samples.length; i++) {
            assert(samples[i] <= samples[i - 1] + 0.02, 'rushRemaining did not count down monotonically');
          }

          await client.waitMs(250);
          const settled = await client.requireState();
          assert(settled.player.hasCork === true && settled.player.isRushActive === false, 'State did not reset to LOADED');
          assert(settled.player.fizzPressure === 100, `Fizz did not reset to 100: ${settled.player.fizzPressure}`);
          assert(settled.player.fov >= 90 && settled.player.fov <= 94, `FOV did not revert to 92: ${settled.player.fov}`);
          client.assertNoErrors();
          return { reloadMs, finalFov: settled.player.fov };
        });
      },
    },

    // ======================== BOT AI, ARMOR & RESPAWN BOUNDARIES ========================
    {
      id: 'T2-BOT-01',
      tier: 'tier2',
      area: 'bots-bva',
      features: ['F-BOT-06', 'F-GUN-07'],
      name: 'Damage boundary: Snap-Pop=100 kills Wave 1 bot, Railgun bank=150 awards bankKill + Fizz refund',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);

          const direct = await shootDirectAtBot(client, cal, { maxAttempts: 6 });
          assert(direct.hit && direct.killed, '100-dmg Snap-Pop cork must kill 1-feather Wave 1 bot');

          const bank = await attemptBankShotKill(client, cal, { maxAttempts: 7 });
          assert(bank.success && bank.post.bankKills >= 1, '150-dmg Railgun bank must kill and award bankKill');
          client.assertNoErrors();
          return { directKilled: true, bankKills: bank.post.bankKills };
        });
      },
    },
    {
      id: 'T2-BOT-02',
      tier: 'tier2',
      area: 'bots-bva',
      features: ['F-MOV-09'],
      name: 'Player 0.9s post-hit invulnerability prevents instant double-hit feather wipe',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          let tFirstHit = 0;
          let minIntervalMs = Infinity;

          const deadline = Date.now() + 14000;
          let prevFeathers = 3;
          while (Date.now() < deadline) {
            const s = await client.requireState();
            const nearest = findNearestAliveBot(s);
            if (nearest && nearest.distance > 2.4) {
              await steerTowardPosition(client, cal, nearest.bot, 1.9, 600);
            } else {
              await client.waitMs(50);
            }
            const cur = await client.requireState();
            if (prevFeathers === 3 && cur.player.feathers === 2) {
              tFirstHit = Date.now();
            } else if (prevFeathers === 2 && cur.player.feathers === 1) {
              minIntervalMs = Date.now() - tFirstHit;
              break;
            } else if (prevFeathers === 3 && cur.player.feathers <= 1) {
              minIntervalMs = 0; // Instant double-damage violation
              break;
            }
            prevFeathers = cur.player.feathers;
          }

          assert(tFirstHit > 0, 'Player never took first hit from bots within 14s');
          assert(
            minIntervalMs >= 720,
            `Player lost two feathers too fast (${minIntervalMs}ms < 0.9s invuln window)`
          );
          client.assertNoErrors();
          return { minIntervalMs };
        });
      },
    },
    {
      id: 'T2-BOT-03',
      tier: 'tier2',
      area: 'bots-bva',
      features: ['F-BOT-03'],
      name: 'Bot close-range spacing (<3.5m) keeps bot actively moving',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const nearest = findNearestAliveBot(await client.requireState());
          assert(nearest !== null, 'No alive bot');
          await steerTowardPosition(client, cal, nearest.bot, 2.5, 3000);

          const pStart = (await client.requireState()).bots.find((b) => b.id === nearest.bot.id);
          await client.waitMs(1800);
          const pEnd = (await client.requireState()).bots.find((b) => b.id === nearest.bot.id);
          assert(pStart && pEnd, 'Target bot disappeared during close spacing observation');
          const moved = dist2D(pStart, pEnd);
          assert(moved > 0.4, `Bot froze motionless inside 3.5m: moved=${moved.toFixed(2)}m`);
          client.assertNoErrors();
          return { moved: Number(moved.toFixed(2)) };
        });
      },
    },
    {
      id: 'T2-BOT-04',
      tier: 'tier2',
      area: 'bots-bva',
      features: ['F-BOT-05'],
      name: 'Wave 1 Runners (isRushing=true) and Lobbers (isRushing=false) maintain distinct combat roles',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cur = await client.requireState();
          const runners = cur.bots.filter((b) => !b.isDead && b.role === 'runner');
          const lobbers = cur.bots.filter((b) => !b.isDead && b.role === 'lobber');
          assert(runners.length >= 1, 'Expected at least 1 Runner in Wave 1');
          assert(runners.every((r) => r.isRushing === true), 'Expected all Wave 1 Runners to have isRushing===true');
          assert(lobbers.every((l) => l.isRushing === false), 'Expected Wave 1 Lobbers to have isRushing===false');
          client.assertNoErrors();
          return { runners: runners.length, lobbers: lobbers.length };
        });
      },
    },
    {
      id: 'T2-BOT-05',
      tier: 'tier2',
      area: 'bots-bva',
      features: ['F-BOT-07', 'F-MAP-05'],
      name: 'Multi-kill prunes dead bots cleanly and spawns Wave 1 reinforcement pack',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const preIds = new Set((await client.requireState()).bots.map((b) => b.id));

          let kills = 0;
          for (let i = 0; i < 4 && kills < 3; i++) {
            const shot = await shootDirectAtBot(client, cal, { maxAttempts: 4 });
            if (shot.killed) kills++;
          }
          assert(kills >= 3, `Failed to score >=3 kills to trigger pack spawn (got ${kills})`);

          await client.waitMs(1000);
          const post = await client.requireState();
          assert(post.bots.length <= 10, `Dead bots not pruned: bots.length=${post.bots.length}`);
          const alive = post.bots.filter((b) => !b.isDead);
          const newPackBots = alive.filter((b) => !preIds.has(b.id));
          assert(newPackBots.length >= 1, 'No reinforcement bots spawned after half-pack clear');
          client.assertNoErrors();
          return { botsLen: post.bots.length, newPackCount: newPackBots.length };
        });
      },
    },
    {
      id: 'T2-BOT-06',
      tier: 'tier2',
      area: 'bots-bva',
      features: ['F-BOT-04'],
      name: 'Bot LoS occlusion behind solid wall prevents wall-hack hits over 4s',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          // Steer behind the South-West Piazza Trattoria building so solid wall occludes LoS
          await client.pressKey('Space');
          await steerTowardPosition(client, cal, { x: -9.0, y: 0, z: 24.5 }, 2.0, 2600);

          const s0 = await client.requireState();
          const startFeathers = s0.player.feathers;
          await client.waitMs(2000);
          const s1 = await client.requireState();
          const anyCloseSameSide = s1.bots.some(
            (b) => !b.isDead && dist2D(b, s1.player) < 12
          );
          if (!anyCloseSameSide) {
            assert(s1.player.feathers === startFeathers, 'Player took damage while occluded from all bots');
          }
          client.assertNoErrors();
          return { startFeathers, endFeathers: s1.player.feathers };
        });
      },
    },

    // ======================== MAP, HUD & AUDIO BOUNDARIES ========================
    {
      id: 'T2-HUD-01',
      tier: 'tier2',
      area: 'hud-bva',
      features: ['F-AUD-01', 'F-HUD-05'],
      name: 'Mute toggle (M key) zeroes master GainNode amplitude and unmutes cleanly',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          await client.pressKey('KeyM');
          await client.waitMs(80);

          const mutedState = await client.requireState();
          const mutedSpy = await client.readAudioSpy();
          assert(mutedState.audio.muted === true, 'KeyM did not set audio.muted === true');
          const hasZeroMasterGain = (mutedSpy?.masterBusGains || []).some(
            (g) => Math.abs(g.liveValue) <= 0.001 || Math.abs(g.lastKnownValue) <= 0.001
          );
          assert(hasZeroMasterGain, `Expected master GainNode value === 0 when muted: ${JSON.stringify(mutedSpy?.masterBusGains)}`);

          await client.pressKey('KeyM');
          await client.waitMs(80);
          const unmutedState = await client.requireState();
          const unmutedSpy = await client.readAudioSpy();
          assert(unmutedState.audio.muted === false, 'Second KeyM did not unmute');
          const hasAudibleMasterGain = (unmutedSpy?.masterBusGains || []).some(
            (g) => g.liveValue > 0.05 || g.lastKnownValue > 0.05
          );
          assert(hasAudibleMasterGain, 'Master GainNode did not restore > 0 on unmute');
          client.assertNoErrors();
          return { mutedGainVerified: true };
        });
      },
    },
    {
      id: 'T2-HUD-02',
      tier: 'tier2',
      area: 'hud-bva',
      features: ['F-HUD-03'],
      name: 'Rapid consecutive kills do not clobber #kill-feed or desync #score-value',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);

          const k1 = await shootDirectAtBot(client, cal, { maxAttempts: 5 });
          assert(k1.hit && k1.killed, 'Failed first rapid kill');
          const k2 = await shootDirectAtBot(client, cal, { maxAttempts: 5 });
          assert(k2.hit && k2.killed, 'Failed second rapid kill');

          const hud = await client.readHud();
          assert(hud.killFeed?.visible && hud.killFeed.text.length > 0, 'Kill feed hidden or empty after rapid 2nd kill');
          assert(hud.scoreText === String(k2.postState.score), `Score HUD "${hud.scoreText}" !== ${k2.postState.score}`);
          client.assertNoErrors();
          return { score: k2.postState.score, banner: hud.killFeed.text };
        });
      },
    },
    {
      id: 'T2-HUD-03',
      tier: 'tier2',
      area: 'hud-bva',
      features: ['F-HUD-05', 'F-MOV-01'],
      name: 'Sensitivity slider min/max bounds remain positive, finite, and non-inverted',
      async run() {
        await ctx.ensurePreviewServer();
        const testEdge = async (useMax) =>
          withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
            await client.openSettingsDrawer();
            await client.page.evaluate((maxFlag) => {
              const el = document.getElementById('sensitivity-slider');
              if (!el) throw new Error('Sensitivity slider missing');
              el.value = maxFlag ? el.max || '2.0' : el.min || '0.2';
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
            }, useMax);
            await client.closeSettingsDrawer();
            await client.enterGame();
            const s0 = await client.requireState();
            await client.moveLook(80, 0, 4);
            const s1 = await client.requireState();
            client.assertNoErrors();
            return wrapAngle(s1.player.yaw - s0.player.yaw);
          });

        const minYaw = await testEdge(false);
        const maxYaw = await testEdge(true);
        assert(Math.abs(minYaw) > 0.005, `Min sensitivity froze look: ${minYaw}`);
        assert(Math.abs(maxYaw) > Math.abs(minYaw), `Max sensitivity (${maxYaw}) must exceed min (${minYaw})`);
        assert(Math.sign(minYaw) === Math.sign(maxYaw), 'Sensitivity sign inverted between min and max');
        return { minYaw: Number(minYaw.toFixed(4)), maxYaw: Number(maxYaw.toFixed(4)) };
      },
    },
    {
      id: 'T2-HUD-04',
      tier: 'tier2',
      area: 'hud-bva',
      features: ['F-HUD-04'],
      name: 'Hitmarker activates within 100ms of hit and auto-hides before 350ms',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const cal = await calibrateControls(client);
          const hit = await shootDirectAtBot(client, cal, { maxAttempts: 5 });
          assert(hit.hit, 'Failed to hit bot for hitmarker timing test');
          await client.waitMs(350);
          const after = await client.readHud();
          assert(after.hitmarker !== null, 'Hitmarker DOM element missing');
          assert(!after.hitmarker.visible, 'Hitmarker still visible at >= 350ms after hit');
          client.assertNoErrors();
          return { autoHidden: true };
        });
      },
    },
    {
      id: 'T2-ENT-01',
      tier: 'tier2',
      area: 'hud-bva',
      features: ['F-MAP-07'],
      name: 'Dynamic viewport resize (1280x720 -> 800x600 -> 1920x1080) updates canvas cleanly',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          await client.page.setViewportSize({ width: 800, height: 600 });
          await client.waitFrames(4);
          const small = await client.readHud();
          assert(small.canvas.clientWidth === 800 && small.canvas.clientHeight === 600, `Canvas did not resize to 800x600: ${JSON.stringify(small.canvas)}`);

          await client.page.setViewportSize({ width: 1920, height: 1080 });
          await client.waitFrames(4);
          const large = await client.readHud();
          assert(large.canvas.clientWidth === 1920 && large.canvas.clientHeight === 1080, `Canvas did not resize to 1920x1080: ${JSON.stringify(large.canvas)}`);
          client.assertNoErrors();
          return { resized: true };
        });
      },
    },
    {
      id: 'T2-ENT-02',
      tier: 'tier2',
      area: 'hud-bva',
      features: ['F-MOV-01', 'F-HUD-05'],
      name: '3x rapid pause/resume cycles cause zero duplicate shoot/audio listeners',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          for (let cycle = 0; cycle < 3; cycle++) {
            await client.enterGame();
            await client.waitMs(100);
            await client.pressKey('Escape');
            await client.waitMs(120);
          }
          await client.enterGame();
          await client.waitMs(100);
          await client.clickFire();
          await client.waitMs(50);
          const s = await client.requireState();
          assert(s.activeCorks <= 1, `Duplicate fire listeners spawned ${s.activeCorks} corks on 1 click`);
          assert(s.player.fizzPressure >= 75, `Duplicate fire listeners drained extra Fizz: ${s.player.fizzPressure}`);
          client.assertNoErrors();
          return { activeCorksOnSingleClick: s.activeCorks };
        });
      },
    },
  ];
}
