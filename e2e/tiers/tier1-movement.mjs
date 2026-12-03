import {
  calibrateControls,
  discoverCardinalWall,
  dist2D,
  fireWhiffToEnterRush,
  wrapAngle,
} from '../lib/aimController.mjs';
import { assert, withDoveClient } from '../lib/doveClient.mjs';
import { diffPngBuffers } from '../lib/pngProbe.mjs';

export function getTier1MovementCases(ctx) {
  return [
    {
      id: 'T1-MOV-01',
      tier: 'tier1',
      area: 'movement',
      features: ['F-MOV-02'],
      name: 'Ground acceleration on KeyW and crisp deceleration on release',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const s0 = await client.requireState();
          await client.keyDown('KeyW');
          let peakSpeed = 0;
          for (let i = 0; i < 6; i++) {
            await client.waitMs(90);
            const cur = await client.requireState();
            const spd = Math.hypot(cur.player.vx, cur.player.vz);
            if (spd > peakSpeed) peakSpeed = spd;
          }
          const sHeld = await client.requireState();
          await client.keyUp('KeyW');
          await client.waitMs(420);
          const sStop = await client.requireState();
          const stopSpeed = Math.hypot(sStop.player.vx, sStop.player.vz);
          const moved = dist2D(s0.player, sHeld.player);

          assert(peakSpeed > 3.0, `Expected ground speed > 3.0 u/s, got ${peakSpeed.toFixed(2)}`);
          assert(moved > 0.5, `Expected displacement > 0.5m during KeyW, got ${moved.toFixed(2)}`);
          assert(stopSpeed < 0.5, `Expected crisp deceleration < 0.5 u/s within 420ms, got ${stopSpeed.toFixed(2)}`);
          client.assertNoErrors();
          return { peakSpeed: Number(peakSpeed.toFixed(2)), stopSpeed: Number(stopSpeed.toFixed(2)), moved: Number(moved.toFixed(2)) };
        });
      },
    },
    {
      id: 'T1-MOV-02',
      tier: 'tier1',
      area: 'movement',
      features: ['F-MOV-02'],
      name: 'Directional WASD axes and normalized diagonal speed (no sqrt(2) exploit)',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const measureKeys = async (keys, ms = 420) => {
            const start = await client.requireState();
            for (const k of keys) await client.keyDown(k);
            let maxSpd = 0;
            for (let i = 0; i < 4; i++) {
              await client.waitMs(Math.floor(ms / 4));
              const cur = await client.requireState();
              const spd = Math.hypot(cur.player.vx, cur.player.vz);
              if (spd > maxSpd) maxSpd = spd;
            }
            const end = await client.requireState();
            for (const k of keys) await client.keyUp(k);
            await client.waitMs(260);
            return { start, end, maxSpd, disp: dist2D(start.player, end.player) };
          };

          const w = await measureKeys(['KeyW']);
          const s = await measureKeys(['KeyS']);
          const d = await measureKeys(['KeyD']);
          const a = await measureKeys(['KeyA']);
          const wd = await measureKeys(['KeyW', 'KeyD']);

          assert(w.maxSpd > 3.0 && s.maxSpd > 3.0, `Expected W/S speed > 3.0, got W=${w.maxSpd.toFixed(2)}, S=${s.maxSpd.toFixed(2)}`);
          assert(a.maxSpd > 3.0 && d.maxSpd > 3.0, `Expected A/D speed > 3.0, got A=${a.maxSpd.toFixed(2)}, D=${d.maxSpd.toFixed(2)}`);
          assert(
            wd.maxSpd <= w.maxSpd * 1.08,
            `Diagonal W+D speed (${wd.maxSpd.toFixed(2)}) exceeds normalized bound 1.08 * W (${(w.maxSpd * 1.08).toFixed(2)})`
          );

          // Verify W and S move in roughly opposite horizontal directions
          const wVec = { x: w.end.player.x - w.start.player.x, z: w.end.player.z - w.start.player.z };
          const sVec = { x: s.end.player.x - s.start.player.x, z: s.end.player.z - s.start.player.z };
          const dotWS = wVec.x * sVec.x + wVec.z * sVec.z;
          assert(dotWS < 0, `Expected KeyW and KeyS to move in opposite directions, dot=${dotWS.toFixed(2)}`);

          client.assertNoErrors();
          return {
            wSpeed: Number(w.maxSpd.toFixed(2)),
            wdSpeed: Number(wd.maxSpd.toFixed(2)),
            ratio: Number((wd.maxSpd / Math.max(0.1, w.maxSpd)).toFixed(3)),
          };
        });
      },
    },
    {
      id: 'T1-MOV-03',
      tier: 'tier1',
      area: 'movement',
      features: ['F-MOV-03'],
      name: 'Ground Space jump sets vy > 0, isGrounded=false, raises y, plays jump cue',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          const s0 = await client.requireState();
          assert(s0.player.isGrounded === true, 'Player should start grounded');
          const eventsBefore = s0.audio.eventsPlayed;

          await client.pressKey('Space');
          await client.waitMs(80);
          const s1 = await client.requireState();

          assert(s1.player.vy > 0, `Expected player.vy > 0 after jump, got ${s1.player.vy}`);
          assert(s1.player.isGrounded === false, 'Expected player.isGrounded === false mid-jump');
          assert(s1.player.y > s0.player.y + 0.05, `Expected y rise, got ${s0.player.y} -> ${s1.player.y}`);
          assert(
            s1.audio.eventsPlayed > eventsBefore,
            `Expected audio.eventsPlayed increment on jump (${eventsBefore} -> ${s1.audio.eventsPlayed})`
          );
          client.assertNoErrors();
          return { vy: Number(s1.player.vy.toFixed(2)), dy: Number((s1.player.y - s0.player.y).toFixed(2)), cue: s1.audio.lastCue };
        });
      },
    },
    {
      id: 'T1-MOV-04',
      tier: 'tier1',
      area: 'movement',
      features: ['F-MOV-03'],
      name: 'Mid-air pigeon flap impulse & landing audio cue',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();
          await client.pressKey('Space');
          let beforeFlap = await client.requireState();
          for (let i = 0; i < 16; i++) {
            await client.waitMs(55);
            beforeFlap = await client.requireState();
            if (!beforeFlap.player.isGrounded && beforeFlap.player.vy <= 0.5) break;
          }
          assert(beforeFlap.player.isGrounded === false, 'Expected player to be airborne before flap');
          const eventsBeforeFlap = beforeFlap.audio.eventsPlayed;

          await client.pressKey('Space');
          await client.waitFrames(1);
          const afterFlap = await client.requireState();
          assert(
            afterFlap.player.vy > beforeFlap.player.vy + 2.0 && afterFlap.player.vy > 0,
            `Expected upward flap impulse: vy ${beforeFlap.player.vy.toFixed(2)} -> ${afterFlap.player.vy.toFixed(2)}`
          );
          assert(
            afterFlap.audio.eventsPlayed > eventsBeforeFlap,
            'Expected flap audio event to increment eventsPlayed'
          );

          // Wait to land back on ground
          const eventsBeforeLand = afterFlap.audio.eventsPlayed;
          let landed = null;
          for (let i = 0; i < 30; i++) {
            await client.waitMs(80);
            const cur = await client.requireState();
            if (cur.player.isGrounded) {
              landed = cur;
              break;
            }
          }
          assert(landed && landed.player.isGrounded === true, 'Player did not land within 2.4s');
          assert(
            landed.audio.eventsPlayed > eventsBeforeLand,
            `Expected land audio event after touchdown (${eventsBeforeLand} -> ${landed.audio.eventsPlayed})`
          );
          client.assertNoErrors();
          return { vyAfterFlap: Number(afterFlap.player.vy.toFixed(2)), landCue: landed.audio.lastCue };
        });
      },
    },
    {
      id: 'T1-MOV-05',
      tier: 'tier1',
      area: 'movement',
      features: ['F-MOV-04'],
      name: 'Procedural head-bob & waddle present while walking and decays on idle',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame();

          // Stationary baseline viewmodel/camera region diff
          const idleA = await client.screenshotCanvas();
          await client.waitMs(150);
          const idleB = await client.screenshotCanvas();
          const idleDiff = diffPngBuffers(idleA, idleB, { x0: 0.55, y0: 0.55, x1: 0.98, y1: 0.98 });

          // Walk forward and sample frames for viewmodel/camera bob
          await client.keyDown('KeyW');
          await client.waitMs(180);
          const walkFrames = [];
          for (let i = 0; i < 6; i++) {
            walkFrames.push(await client.screenshotCanvas());
            await client.waitMs(95);
          }
          await client.keyUp('KeyW');

          let maxWalkVmDiff = 0;
          for (let i = 1; i < walkFrames.length; i++) {
            const d = diffPngBuffers(walkFrames[i - 1], walkFrames[i], { x0: 0.55, y0: 0.55, x1: 0.98, y1: 0.98 });
            if (d.meanAbsDiff > maxWalkVmDiff) maxWalkVmDiff = d.meanAbsDiff;
          }

          // Wait for decay to idle
          await client.waitMs(450);
          const settledA = await client.screenshotCanvas();
          await client.waitMs(140);
          const settledB = await client.screenshotCanvas();
          const settledDiff = diffPngBuffers(settledA, settledB, { x0: 0.55, y0: 0.55, x1: 0.98, y1: 0.98 });

          assert(
            maxWalkVmDiff > idleDiff.meanAbsDiff + 0.5 && maxWalkVmDiff > 1.2,
            `Expected noticeable head-bob/waddle oscillation during KeyW (walk=${maxWalkVmDiff.toFixed(2)} vs idle=${idleDiff.meanAbsDiff.toFixed(2)})`
          );
          assert(
            settledDiff.meanAbsDiff < maxWalkVmDiff,
            `Expected bob to decay after stopping (settled=${settledDiff.meanAbsDiff.toFixed(2)} vs walk=${maxWalkVmDiff.toFixed(2)})`
          );
          client.assertNoErrors();
          return {
            idleDiff: Number(idleDiff.meanAbsDiff.toFixed(2)),
            walkDiff: Number(maxWalkVmDiff.toFixed(2)),
            settledDiff: Number(settledDiff.meanAbsDiff.toFixed(2)),
          };
        });
      },
    },
    {
      id: 'T1-MOV-06',
      tier: 'tier1',
      area: 'movement',
      features: ['F-MOV-05'],
      name: 'Toothpick Overdrive Rush boosts speed ~1.38x and kicks FOV from 92 to ~101',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);

          // Strafe West (-X) into open piazza lane away from central fountain
          await client.keyDown('KeyA');
          let normalMax = 0;
          for (let i = 0; i < 6; i++) {
            await client.waitMs(90);
            const cur = await client.requireState();
            normalMax = Math.max(normalMax, Math.hypot(cur.player.vx, cur.player.vz));
          }
          await client.keyUp('KeyA');
          const normalFov = (await client.requireState()).player.fov;
          await client.waitMs(250);

          // Enter Rush via sky Snap-Pop drain
          const rushStart = await fireWhiffToEnterRush(client, cal);
          assert(rushStart.combatState === 'RUSH' && rushStart.player.isRushActive === true, 'Expected RUSH state');

          await client.keyDown('KeyD');
          let rushMax = 0;
          let peakFov = rushStart.player.fov;
          for (let i = 0; i < 6; i++) {
            await client.waitMs(90);
            const cur = await client.requireState();
            if (!cur.player.isRushActive) break;
            rushMax = Math.max(rushMax, Math.hypot(cur.player.vx, cur.player.vz));
            peakFov = Math.max(peakFov, cur.player.fov);
          }
          await client.keyUp('KeyD');

          const ratio = rushMax / Math.max(0.1, normalMax);
          assert(normalFov >= 90 && normalFov <= 94, `Expected baseline FOV ~92, got ${normalFov}`);
          assert(peakFov >= 99, `Expected Rush FOV ~101 (>=99), got ${peakFov}`);
          assert(
            ratio >= 1.28 && ratio <= 1.50,
            `Expected Rush speed ~1.38x normal (${normalMax.toFixed(2)} -> ${rushMax.toFixed(2)}, ratio=${ratio.toFixed(2)})`
          );
          client.assertNoErrors();
          return { normalMax: Number(normalMax.toFixed(2)), rushMax: Number(rushMax.toFixed(2)), ratio: Number(ratio.toFixed(3)), peakFov: Number(peakFov.toFixed(1)) };
        });
      },
    },
    {
      id: 'T1-MOV-07',
      tier: 'tier1',
      area: 'movement',
      features: ['F-MOV-06'],
      name: 'Wall collision blocks normal penetration and allows smooth tangential sliding',
      async run() {
        await ctx.ensurePreviewServer();
        return withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
          await client.enterGame({ skipWarmup: false });
          const cal = await calibrateControls(client);
          const wall = await discoverCardinalWall(client, cal);
          assert(wall !== null, 'Could not discover an arena wall via movement collision');

          // Press forward into wall for 600ms -> should not cross wall
          const atWall = await client.requireState();
          await client.keyDown('KeyW');
          await client.waitMs(600);
          const afterPush = await client.requireState();
          await client.keyUp('KeyW');

          const normalMove =
            (afterPush.player.x - atWall.player.x) * wall.normal.x +
            (afterPush.player.z - atWall.player.z) * wall.normal.z;
          assert(
            Math.abs(normalMove) < 0.25,
            `Player penetrated wall along normal: ${normalMove.toFixed(3)}m`
          );

          // Now strafe tangentially along the wall (KeyW + KeyD)
          await client.keyDown('KeyW');
          await client.keyDown('KeyD');
          await client.waitMs(600);
          const afterSlide = await client.requireState();
          await client.keyUp('KeyD');
          await client.keyUp('KeyW');

          const tangent = { x: -wall.normal.z, z: wall.normal.x };
          const tangentMove = Math.abs(
            (afterSlide.player.x - afterPush.player.x) * tangent.x +
              (afterSlide.player.z - afterPush.player.z) * tangent.z
          );
          assert(
            tangentMove > 0.8,
            `Expected smooth tangential slide > 0.8m along wall, got ${tangentMove.toFixed(2)}m`
          );
          client.assertNoErrors();
          return { normalMove: Number(normalMove.toFixed(3)), tangentMove: Number(tangentMove.toFixed(2)) };
        });
      },
    },
    {
      id: 'T1-MOV-08',
      tier: 'tier1',
      area: 'movement',
      features: ['F-MOV-01'],
      name: 'Sensitivity slider in #settings-drawer scales mouse look yaw delta proportionally',
      async run() {
        await ctx.ensurePreviewServer();
        const runWithSens = async (targetNorm) =>
          withDoveClient(ctx.browser, ctx.baseUrl, async (client) => {
            await client.openSettingsDrawer();
            const hud = await client.readHud();
            assert(hud.sensitivityControl?.exists && hud.sensitivityControl?.visible, 'Sensitivity slider missing/hidden in #settings-drawer');

            await client.page.evaluate((norm) => {
              const el = document.getElementById('sensitivity-slider');
              const min = Number.parseFloat(el.min || '0.2');
              const max = Number.parseFloat(el.max || '2.0');
              el.value = String(min + (max - min) * norm);
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
            }, targetNorm);
            await client.closeSettingsDrawer();

            await client.enterGame();
            const s0 = await client.requireState();
            await client.moveLook(100, 0, 4);
            const s1 = await client.requireState();
            client.assertNoErrors();
            return Math.abs(wrapAngle(s1.player.yaw - s0.player.yaw));
          });

        const lowDelta = await runWithSens(0.05);
        const highDelta = await runWithSens(0.95);
        assert(
          highDelta > lowDelta * 1.5,
          `Expected high sensitivity delta (${highDelta.toFixed(3)}) > 1.5 * low (${lowDelta.toFixed(3)})`
        );
        return { lowDelta: Number(lowDelta.toFixed(4)), highDelta: Number(highDelta.toFixed(4)) };
      },
    },
  ];
}
