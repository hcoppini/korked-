import {
  aimAtBotTorso,
  aimAtPoint,
  discoverCardinalWall,
  dist2D,
  findNearestAliveBot,
  fireRailgunAtPoint,
  fireWhiffToEnterRush,
  steerTowardBot,
  steerTowardPosition,
  waitForCombatState,
} from './aimController.mjs';

export async function waitForLoaded(client, timeoutMs = 6000) {
  return waitForCombatState(client, 'LOADED', timeoutMs);
}

async function waitForLoadedEvading(client, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  let step = 0;
  while (Date.now() < deadline) {
    const s = await client.requireState();
    if (s.combatState === 'LOADED') return s;
    if (s.screen === 'dead') {
      await client.pressKey('KeyR');
      await client.waitFrames(3);
      continue;
    }
    if (step % 2 === 0) await client.pressKey('Space');
    const key = step % 2 === 0 ? 'KeyA' : 'KeyD';
    await client.keyDown(key);
    await client.waitMs(220);
    await client.keyUp(key);
    step++;
  }
  throw new Error("Timed out waiting for combatState === 'LOADED'");
}

export async function shootDirectAtBot(client, cal, opts = {}) {
  const maxAttempts = opts.maxAttempts ?? 6;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await waitForLoadedEvading(client, 6000);
    let sBefore = await client.requireState();
    const pickTarget = (st) => {
      if (opts.botId) {
        const b = st.bots.find((x) => x.id === opts.botId && !x.isDead);
        return b ? { bot: b, distance: dist2D(st.player, b) } : null;
      }
      // Prefer approaching Runners or nearest alive bot
      const alive = (st.bots || []).filter((b) => !b.isDead);
      if (alive.length === 0) return null;
      alive.sort((a, b) => dist2D(st.player, a) - dist2D(st.player, b));
      return { bot: alive[0], distance: dist2D(st.player, alive[0]) };
    };

    let targetInfo = pickTarget(sBefore);
    if (!targetInfo) {
      await client.waitMs(350);
      continue;
    }

    // Approach within Snap-Pop direct LoS distance (<= 7.5m) from 34m+ perimeter gate spawns
    if (targetInfo.distance > 7.5) {
      await steerTowardBot(client, cal, targetInfo.bot.id, 6.0, opts.botId ? 5200 : 4800);
      sBefore = await client.requireState();
      targetInfo = pickTarget(sBefore);
      if (!targetInfo) continue;
    }

    const aimed = await aimAtBotTorso(client, cal, targetInfo.bot.id, {
      maxIter: 6,
      tol: 0.025,
      leadSpeed: 54,
    });
    if (!aimed) continue;
    if (dist2D(aimed.state.player, aimed.bot) > 15.0) continue;

    const preShotState = aimed.state;
    const preBot = preShotState.bots.find((b) => b.id === aimed.bot.id);
    const preKills = preShotState.kills;
    const preBankKills = preShotState.bankKills;
    const preEvents = preShotState.audio.eventsPlayed;

    await client.clickFire();

    // Poll up to 450ms for Snap-Pop direct hit or miss
    const deadline = Date.now() + 450;
    while (Date.now() < deadline) {
      await client.waitMs(45);
      const cur = await client.requireState();
      const postBot = cur.bots.find((b) => b.id === aimed.bot.id);
      const bankKilled = cur.bankKills > preBankKills;
      const killed = !bankKilled && (cur.kills > preKills || !postBot || postBot.isDead);
      const armorBroken = Boolean(postBot && preBot && postBot.feathers < preBot.feathers);
      if (killed || armorBroken) {
        return {
          hit: true,
          killed,
          armorBroken,
          botId: aimed.bot.id,
          preState: preShotState,
          postState: cur,
          preBot,
          postBot: postBot || null,
          audioEventsDelta: cur.audio.eventsPlayed - preEvents,
        };
      }
      if (bankKilled) {
        break;
      }
      if (cur.combatState === 'RUSH' && cur.activeCorks === 0) {
        break;
      }
    }
    await client.waitMs(110);
  }
  return { hit: false, killed: false, armorBroken: false };
}

export async function engageWithToothpick(client, cal, opts = {}) {
  const targetKills = opts.expectKill ?? false;
  const maxStabs = opts.maxStabs ?? 3;

  for (let round = 0; round < 3; round++) {
    let s = await client.requireState();
    if (s.screen === 'dead') {
      await client.pressKey('KeyR');
      await client.waitFrames(3);
      s = await client.requireState();
    }
    if (s.combatState !== 'RUSH') {
      await waitForLoaded(client, 6000);
      const preApproach = await client.requireState();
      const closeTarget = findNearestAliveBot(preApproach);
      if (closeTarget && dist2D(preApproach.player, closeTarget.bot) > 3.2) {
        await steerTowardBot(client, cal, closeTarget.bot.id, 2.8, 5200);
      }
      s = await fireWhiffToEnterRush(client, cal);
    }

    const nearest = findNearestAliveBot(s);
    if (!nearest) {
      await client.waitMs(300);
      continue;
    }

    // Sprint within Toothpick reach (< 2.3m) tracking live bot while Rush is active
    if (dist2D(s.player, nearest.bot) > 2.3) {
      await steerTowardBot(client, cal, nearest.bot.id, 2.1, 800);
    }

    for (let stab = 0; stab < maxStabs; stab++) {
      const cur = await client.requireState();
      if (cur.screen === 'dead' || cur.combatState !== 'RUSH') break;
      const liveNearest = findNearestAliveBot(cur);
      const targetId =
        cur.bots.some((b) => b.id === nearest.bot.id && !b.isDead)
          ? nearest.bot.id
          : liveNearest?.bot.id;
      if (!targetId) break;
      const aimed = await aimAtBotTorso(client, cal, targetId, {
        maxIter: 2,
        tol: 0.28,
        leadSpeed: 0,
      });
      if (!aimed || aimed.state.screen === 'dead' || aimed.state.combatState !== 'RUSH') break;
      if (dist2D(aimed.state.player, aimed.bot) > 2.65) {
        await steerTowardBot(client, cal, aimed.bot.id, 1.9, 550);
        const reaimed = await aimAtBotTorso(client, cal, aimed.bot.id, {
          maxIter: 2,
          tol: 0.28,
          leadSpeed: 0,
        });
        if (!reaimed || reaimed.state.screen === 'dead' || reaimed.state.combatState !== 'RUSH') break;
      }

      const preState = await client.requireState();
      if (preState.screen === 'dead' || preState.combatState !== 'RUSH') break;
      const preBot = preState.bots.find((b) => b.id === targetId);
      await client.keyDown('KeyW');
      await client.clickFire();
      await client.waitMs(90);
      await client.keyUp('KeyW');
      await client.waitMs(40);
      const postState = await client.requireState();
      if (postState.screen === 'dead') break;
      const postBot = postState.bots.find((b) => b.id === targetId);

      const killedByUs = postState.kills > preState.kills;
      const killed = killedByUs || !postBot || postBot.isDead;
      const armorBroken = Boolean(postBot && preBot && postBot.feathers < preBot.feathers);

      if ((targetKills && killedByUs) || (!targetKills && (killed || armorBroken))) {
        return {
          hit: true,
          killed: killedByUs || killed,
          armorBroken,
          preState,
          postState,
          preBot,
          postBot: postBot || null,
        };
      }

      // Respect 0.42s toothpick cooldown before second stab
      await client.waitMs(350);
    }
  }
  return { hit: false, killed: false, armorBroken: false };
}

export async function attemptBankShotKill(client, cal, opts = {}) {
  const maxAttempts = opts.maxAttempts ?? 6;
  // Position ~2.5m east of the 23m esplanade_west bankWall (or discover wall dynamically)
  let wall = { wallPoint: { x: -14.5, y: 1.0, z: 2.0 }, normal: { x: 1, z: 0 } };
  const sInit = await client.requireState();
  if (Math.abs(sInit.player.x) > 20 || Math.abs(sInit.player.z) > 20) {
    const discovered = await discoverCardinalWall(client, cal);
    if (discovered) wall = discovered;
  }

  // Step to ~2.5m from wall along inward normal (with jump to evade chasing Runners)
  const backTarget = {
    x: wall.wallPoint.x + wall.normal.x * 2.5,
    y: 0,
    z: wall.wallPoint.z + wall.normal.z * 2.5,
  };
  await client.pressKey('Space');
  await steerTowardPosition(client, cal, backTarget, 1.2, 2200);

  let waitForPlazaBotSteps = 0;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let s = await client.requireState();
    if (s.screen === 'dead') {
      await client.pressKey('KeyR');
      await client.waitFrames(3);
      await steerTowardPosition(client, cal, backTarget, 1.0, 2200);
    }
    await waitForLoaded(client, 6000);
    s = await client.requireState();
    const aliveBots = (s.bots || []).filter((b) => !b.isDead);
    if (aliveBots.length === 0) {
      await client.waitMs(350);
      continue;
    }

    // Prefer bots on the playable side of the wall plane within 28m
    let chosenBot = null;
    let mirrorAimPoint = null;
    for (const bot of aliveBots) {
      const signedDist =
        (bot.x - wall.wallPoint.x) * wall.normal.x + (bot.z - wall.wallPoint.z) * wall.normal.z;
      if (signedDist <= 0.6) continue;

      const bTorso = { x: bot.x, y: bot.y + 0.75, z: bot.z };
      const bMirror = {
        x: bTorso.x - 2 * signedDist * wall.normal.x,
        y: bTorso.y,
        z: bTorso.z - 2 * signedDist * wall.normal.z,
      };

      const pHead = { x: s.player.x, y: s.player.y, z: s.player.z };
      const pSigned =
        (pHead.x - wall.wallPoint.x) * wall.normal.x + (pHead.z - wall.wallPoint.z) * wall.normal.z;
      const denom =
        (bMirror.x - pHead.x) * wall.normal.x + (bMirror.z - pHead.z) * wall.normal.z;
      if (Math.abs(denom) < 0.1) continue;
      const t = -pSigned / denom;
      if (t <= 0.05 || t >= 0.95) continue;

      const hitOnWall = {
        x: pHead.x + t * (bMirror.x - pHead.x),
        y: pHead.y + t * (bMirror.y - pHead.y),
        z: pHead.z + t * (bMirror.z - pHead.z),
      };

      const totalDist =
        Math.hypot(hitOnWall.x - pHead.x, hitOnWall.z - pHead.z) +
        Math.hypot(bTorso.x - hitOnWall.x, bTorso.z - hitOnWall.z);
      if (totalDist < 32) {
        chosenBot = bot;
        mirrorAimPoint = hitOnWall;
        break;
      }
    }

    if (!mirrorAimPoint) {
      if (waitForPlazaBotSteps < 14) {
        waitForPlazaBotSteps++;
        attempt--;
        await client.waitMs(320);
        continue;
      }
      const nearest = findNearestAliveBot(s);
      if (!nearest) continue;
      chosenBot = nearest.bot;
      const angleOffsets = [0.42, -0.42, 0.58, -0.58];
      const off = angleOffsets[attempt % angleOffsets.length];
      const dx = chosenBot.x - s.player.x;
      const dz = chosenBot.z - s.player.z;
      const cos = Math.cos(off);
      const sin = Math.sin(off);
      mirrorAimPoint = {
        x: s.player.x + (dx * cos - dz * sin),
        y: chosenBot.y + 0.75,
        z: s.player.z + (dx * sin + dz * cos),
      };
    }

    // In CORKED v3 Survival mode, wall-bounce bank shots use the charged Railgun (RMB + LMB)
    const pre = await fireRailgunAtPoint(client, cal, mirrorAimPoint, {
      chargeMs: 260,
      minCharge: 0.24,
      maxIter: 7,
      tol: 0.03,
    });

    const deadline = Date.now() + 2600;
    while (Date.now() < deadline) {
      await client.waitMs(50);
      const cur = await client.requireState();
      if (cur.bankKills > pre.bankKills && cur.combatState === 'LOADED' && cur.player.hasCork) {
        return { success: true, pre, post: cur, bot: chosenBot };
      }
      if (cur.combatState === 'LOADED' && cur.activeCorks === 0) break;
    }
  }

  return { success: false };
}
