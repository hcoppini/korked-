export function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= 2 * Math.PI;
  while (r < -Math.PI) r += 2 * Math.PI;
  return r;
}

export function dist2D(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function dist3D(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function findNearestAliveBot(state, excludeIds = new Set()) {
  const bots = (state.bots || []).filter((b) => !b.isDead && !excludeIds.has(b.id));
  if (bots.length === 0) return null;
  let best = null;
  let bestDist = Infinity;
  for (const b of bots) {
    const d = dist3D(state.player, { x: b.x, y: b.y, z: b.z });
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  return { bot: best, distance: bestDist };
}

/**
 * Empirically calibrates mouse delta -> (yaw, pitch) gain and direction convention
 * using ONLY read-only window.__DOVE_STATE__.
 * Also returns the empirical forward vector convention in XZ from yaw.
 */
export async function calibrateControls(client) {
  const s0 = await client.requireState();
  await client.moveLook(40, 0, 2);
  const s1 = await client.requireState();
  const dyaw = wrapAngle(s1.player.yaw - s0.player.yaw);

  await client.moveLook(0, 25, 2);
  const s2 = await client.requireState();
  const dpitch = s2.player.pitch - s1.player.pitch;

  // Restore roughly
  await client.moveLook(-40, -25, 2);

  const yawPerPx = Math.abs(dyaw) > 1e-5 ? dyaw / 40 : -0.0022;
  const pitchPerPx = Math.abs(dpitch) > 1e-5 ? dpitch / 25 : -0.0022;

  // Empirically determine yaw -> forward vector mapping by testing current yaw=s3.player.yaw
  // Standard Three.js YXZ: forward = (-sin(yaw), 0, -cos(yaw))
  // Wait: let's measure forward direction on KeyW pulse!
  const beforeWalk = await client.requireState();
  await client.keyDown('KeyW');
  await client.waitMs(140);
  await client.keyUp('KeyW');
  await client.waitMs(40);
  const afterWalk = await client.requireState();

  const walkDx = afterWalk.player.x - beforeWalk.player.x;
  const walkDz = afterWalk.player.z - beforeWalk.player.z;
  const walkDist = Math.hypot(walkDx, walkDz);

  // Measure angle offset between Math.atan2(-walkDx, -walkDz) and player.yaw
  let yawConvention = 'three-neg-z';
  if (walkDist > 0.05) {
    const threeNegZ = { x: -Math.sin(beforeWalk.player.yaw), z: -Math.cos(beforeWalk.player.yaw) };
    const dotNegZ = (walkDx * threeNegZ.x + walkDz * threeNegZ.z) / walkDist;
    if (dotNegZ < 0.5) {
      const altPosZ = { x: Math.sin(beforeWalk.player.yaw), z: Math.cos(beforeWalk.player.yaw) };
      const dotPosZ = (walkDx * altPosZ.x + walkDz * altPosZ.z) / walkDist;
      if (dotPosZ > dotNegZ) yawConvention = 'pos-z';
    }
  }

  return {
    yawPerPx,
    pitchPerPx,
    yawConvention,
  };
}

export function computeDesiredYawPitch(player, targetPoint, yawConvention = 'three-neg-z') {
  const eyeY = player.y;
  const dx = targetPoint.x - player.x;
  const dy = targetPoint.y - eyeY;
  const dz = targetPoint.z - player.z;
  const horiz = Math.max(0.001, Math.hypot(dx, dz));

  const desiredYaw =
    yawConvention === 'pos-z' ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz);
  const desiredPitch = Math.atan2(dy, horiz);
  return { desiredYaw, desiredPitch };
}

export async function aimAtPoint(client, cal, targetPoint, opts = {}) {
  const maxIter = opts.maxIter ?? 8;
  const tol = opts.tol ?? 0.025;
  const eyeHeightOffset = opts.eyeHeightOffset ?? 0;

  for (let i = 0; i < maxIter; i++) {
    const s = await client.requireState();
    const dx = targetPoint.x - s.player.x;
    const dy = targetPoint.y - (s.player.y + eyeHeightOffset);
    const dz = targetPoint.z - s.player.z;
    const horiz = Math.max(0.001, Math.hypot(dx, dz));
    const desiredYaw =
      cal.yawConvention === 'pos-z' ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz);
    const desiredPitch = Math.max(-1.45, Math.min(1.45, Math.atan2(dy, horiz)));

    const errYaw = wrapAngle(desiredYaw - s.player.yaw);
    const errPitch = desiredPitch - s.player.pitch;

    if (Math.abs(errYaw) <= tol && Math.abs(errPitch) <= tol) {
      return s;
    }

    // Clamp per-step pixel move below 90px to respect the 120px spike clamp
    const rawMoveX = errYaw / cal.yawPerPx;
    const rawMoveY = errPitch / cal.pitchPerPx;
    const stepX = Math.max(-85, Math.min(85, rawMoveX));
    const stepY = Math.max(-85, Math.min(85, rawMoveY));
    await client.moveLook(stepX, stepY, 3);
  }
  return client.requireState();
}

export async function aimAtBotTorso(client, cal, botId = null, opts = {}) {
  const maxIter = opts.maxIter ?? 7;
  const leadSpeed = opts.leadSpeed ?? 0;
  const fast = opts.fast ?? true;
  let prevBot = null;
  let prevTime = 0;

  if (leadSpeed > 0) {
    const sInit = await client.requireState();
    const bInit = botId
      ? sInit.bots.find((b) => b.id === botId && !b.isDead)
      : findNearestAliveBot(sInit)?.bot;
    if (!bInit) return null;
    prevBot = { x: bInit.x, z: bInit.z };
    prevTime = Date.now();
    await client.waitMs(40);
  }

  for (let i = 0; i < maxIter; i++) {
    const s = await client.requireState();
    const now = Date.now();
    const bot = botId
      ? s.bots.find((b) => b.id === botId && !b.isDead)
      : findNearestAliveBot(s)?.bot;
    if (!bot) return null;

    let leadX = bot.x;
    let leadZ = bot.z;
    if (leadSpeed > 0 && prevBot && now > prevTime) {
      const dtSec = Math.max(0.016, (now - prevTime) / 1000);
      let bvx = (bot.x - prevBot.x) / dtSec;
      let bvz = (bot.z - prevBot.z) / dtSec;
      const spd = Math.hypot(bvx, bvz);
      if (spd > 4.5) {
        bvx = (bvx / spd) * 4.5;
        bvz = (bvz / spd) * 4.5;
      }
      const rawHoriz = Math.hypot(bot.x - s.player.x, bot.z - s.player.z);
      const flightTime = Math.min(0.35, rawHoriz / leadSpeed);
      leadX += bvx * flightTime;
      leadZ += bvz * flightTime;
    }
    prevBot = { x: bot.x, z: bot.z };
    prevTime = now;

    const target = { x: leadX, y: bot.y + 0.72, z: leadZ };
    const dx = target.x - s.player.x;
    const dy = target.y - (s.player.y + (opts.eyeHeightOffset ?? 0));
    const dz = target.z - s.player.z;
    const horiz = Math.max(0.001, Math.hypot(dx, dz));
    const desiredYaw =
      cal.yawConvention === 'pos-z' ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz);
    const desiredPitch = Math.max(-1.45, Math.min(1.45, Math.atan2(dy, horiz)));

    const errYaw = wrapAngle(desiredYaw - s.player.yaw);
    const errPitch = desiredPitch - s.player.pitch;
    if (Math.abs(errYaw) <= (opts.tol ?? 0.025) && Math.abs(errPitch) <= (opts.tol ?? 0.035)) {
      return { state: s, bot };
    }

    const stepX = Math.max(-112, Math.min(112, errYaw / cal.yawPerPx));
    const stepY = Math.max(-112, Math.min(112, errPitch / cal.pitchPerPx));
    await client.moveLook(stepX, stepY, fast ? 1 : 2, fast ? 1 : 2);
  }
  const finalState = await client.requireState();
  const finalBot = botId
    ? finalState.bots.find((b) => b.id === botId && !b.isDead)
    : findNearestAliveBot(finalState)?.bot;
  return finalBot ? { state: finalState, bot: finalBot } : null;
}

/**
 * Empirically discovers a 90° wall by walking forward along a cardinal direction
 * until movement normal to the wall stalls.
 * Returns { wallPoint, normal } where normal points back into the playable corridor.
 */
export async function discoverCardinalWall(client, cal) {
  // Prefer West (-X -> esplanade_west 23m bankWall) first, avoiding central plaza fountain straight ahead (-Z)
  const cardinals = [Math.PI / 2, -Math.PI / 2, Math.PI, 0];
  for (const targetYaw of cardinals) {
    const s0 = await client.requireState();
    const fakeTarget =
      cal.yawConvention === 'pos-z'
        ? { x: s0.player.x + Math.sin(targetYaw) * 20, y: s0.player.y, z: s0.player.z + Math.cos(targetYaw) * 20 }
        : { x: s0.player.x - Math.sin(targetYaw) * 20, y: s0.player.y, z: s0.player.z - Math.cos(targetYaw) * 20 };

    await aimAtPoint(client, cal, fakeTarget, { maxIter: 8, tol: 0.015 });

    const fwdDir =
      cal.yawConvention === 'pos-z'
        ? { x: Math.sin(targetYaw), z: Math.cos(targetYaw) }
        : { x: -Math.sin(targetYaw), z: -Math.cos(targetYaw) };

    await client.keyDown('KeyW');
    let blocked = false;
    let stallCount = 0;
    let last = await client.requireState();
    for (let step = 0; step < 32; step++) {
      if (step === 2 || step === 10) {
        await client.pressKey('ShiftLeft'); // Slide boost outruns Wave 1 Runners & reaches wall fast
      }
      await client.waitFrames(2);
      await client.waitMs(75);
      const cur = await client.requireState();
      if (!cur.active) {
        await client.keyUp('KeyW');
        return null;
      }
      const fwdMoved =
        (cur.player.x - last.player.x) * fwdDir.x +
        (cur.player.z - last.player.z) * fwdDir.z;
      const walkedDistFromCenter = Math.hypot(cur.player.x, cur.player.z - 7.5);
      if (step >= 3 && fwdMoved < 0.04 && walkedDistFromCenter > 4.0) {
        stallCount++;
        if (stallCount >= 2) {
          blocked = true;
          last = cur;
          break;
        }
      } else {
        stallCount = 0;
      }
      last = cur;
    }
    await client.keyUp('KeyW');
    await client.waitMs(60);

    if (blocked) {
      const fwd =
        cal.yawConvention === 'pos-z'
          ? { x: Math.sin(last.player.yaw), z: Math.cos(last.player.yaw) }
          : { x: -Math.sin(last.player.yaw), z: -Math.cos(last.player.yaw) };
      // Snap inward normal to nearest 90° axis
      const normal =
        Math.abs(fwd.x) >= Math.abs(fwd.z)
          ? { x: fwd.x > 0 ? -1 : 1, z: 0 }
          : { x: 0, z: fwd.z > 0 ? -1 : 1 };
      const wallPoint = {
        x: last.player.x - normal.x * 0.45,
        y: 1.0,
        z: last.player.z - normal.z * 0.45,
      };
      return { wallPoint, normal };
    }
  }
  return null;
}

export async function waitForCombatState(client, targetState, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const s = await client.requireState();
    if (s.combatState === targetState) return s;
    await client.waitMs(60);
  }
  throw new Error(`Timed out waiting for combatState === '${targetState}'`);
}

export async function steerTowardPosition(client, cal, targetPos, stopDist = 2.0, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;
  let lastProgressCheck = Date.now();
  let lastPos = (await client.requireState()).player;
  let unstickCount = 0;
  await client.keyDown('KeyW');
  try {
    while (Date.now() < deadline) {
      const s = await client.requireState();
      if (dist2D(s.player, targetPos) <= stopDist) return s;
      const now = Date.now();
      if (now - lastProgressCheck >= 180) {
        if (dist2D(s.player, lastPos) < 0.08) {
          await client.keyUp('KeyW');
          await client.keyDown('KeyS');
          await client.waitMs(140);
          await client.keyUp('KeyS');
          const strafeKey = unstickCount++ % 2 === 0 ? 'KeyD' : 'KeyA';
          await client.keyDown(strafeKey);
          await client.waitMs(380);
          await client.keyUp(strafeKey);
          await client.keyDown('KeyW');
        }
        lastPos = (await client.requireState()).player;
        lastProgressCheck = Date.now();
      }
      const dx = targetPos.x - s.player.x;
      const dz = targetPos.z - s.player.z;
      const desiredYaw = cal.yawConvention === 'pos-z' ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz);
      const errYaw = wrapAngle(desiredYaw - s.player.yaw);
      if (Math.abs(errYaw) > 0.08) {
        const stepX = Math.max(-75, Math.min(75, errYaw / cal.yawPerPx));
        await client.moveLook(stepX, 0, 2);
      } else {
        await client.waitMs(60);
      }
    }
  } finally {
    await client.keyUp('KeyW');
  }
  return client.requireState();
}

export async function steerTowardBot(client, cal, botId, stopDist = 2.0, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  let lastProgressCheck = Date.now();
  let lastPos = (await client.requireState()).player;
  let unstickCount = 0;
  await client.keyDown('KeyW');
  try {
    while (Date.now() < deadline) {
      const s = await client.requireState();
      const bot = s.bots.find((b) => b.id === botId && !b.isDead);
      if (!bot) return s;
      if (dist2D(s.player, bot) <= stopDist) return s;
      const now = Date.now();
      if (now - lastProgressCheck >= 180) {
        if (dist2D(s.player, lastPos) < 0.08) {
          await client.keyUp('KeyW');
          await client.keyDown('KeyS');
          await client.waitMs(140);
          await client.keyUp('KeyS');
          const strafeKey = unstickCount++ % 2 === 0 ? 'KeyD' : 'KeyA';
          await client.keyDown(strafeKey);
          await client.waitMs(380);
          await client.keyUp(strafeKey);
          await client.keyDown('KeyW');
        }
        lastPos = (await client.requireState()).player;
        lastProgressCheck = Date.now();
      }
      const dx = bot.x - s.player.x;
      const dz = bot.z - s.player.z;
      const desiredYaw = cal.yawConvention === 'pos-z' ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz);
      const errYaw = wrapAngle(desiredYaw - s.player.yaw);
      if (Math.abs(errYaw) > 0.08) {
        const stepX = Math.max(-75, Math.min(75, errYaw / cal.yawPerPx));
        await client.moveLook(stepX, 0, 2);
      } else {
        await client.waitMs(60);
      }
    }
  } finally {
    await client.keyUp('KeyW');
  }
  return client.requireState();
}

export async function fireWhiffToEnterRush(client, cal) {
  let s = await client.requireState();
  if (s.combatState === 'RUSH') return s;
  if (s.combatState === 'IN_FLIGHT') {
    return waitForCombatState(client, 'RUSH', 4000);
  }

  // Pitch up briefly (~22°) into open sky while strafing away from incoming bots, drain 4x25% Fizz, then level pitch
  const pitchUpPx = cal ? Math.round((0.38 - s.player.pitch) / cal.pitchPerPx) : -170;
  const clampedUp = Math.max(-110, Math.min(110, pitchUpPx));
  await client.moveLook(0, clampedUp, 2, 1);

  await client.keyDown('KeyA');
  const deadline = Date.now() + 4500;
  while (Date.now() < deadline) {
    s = await client.requireState();
    if (s.combatState === 'RUSH' || !s.active) break;
    if (s.combatState === 'IN_FLIGHT') {
      await client.keyUp('KeyA');
      s = await waitForCombatState(client, 'RUSH', 4000);
      break;
    }
    await client.clickFire();
    await client.waitMs(120);
  }
  await client.keyUp('KeyA');

  s = await waitForCombatState(client, 'RUSH', 2000);
  // Restore pitch back toward horizontal quickly so follow-up melee/aiming stays at torso height
  const pitchBackPx = cal ? Math.round((0 - s.player.pitch) / cal.pitchPerPx) : 170;
  const clampedBack = Math.max(-110, Math.min(110, pitchBackPx));
  await client.moveLook(0, clampedBack, 2, 1);
  return client.requireState();
}

export async function fireRailgunAtPoint(client, cal, targetPoint = null, opts = {}) {
  const chargeMs = opts.chargeMs ?? 280;
  if (targetPoint && cal) {
    await aimAtPoint(client, cal, targetPoint, {
      maxIter: opts.maxIter ?? 7,
      tol: opts.tol ?? 0.03,
    });
  }
  await client.rightMouseDown();
  const minCharge = opts.minCharge ?? 0.25;
  const deadline = Date.now() + Math.max(chargeMs, 600);
  while (Date.now() < deadline) {
    await client.waitMs(45);
    const cur = await client.requireState();
    if (cur.player.isChargingRailgun && cur.player.railgunCharge >= minCharge) {
      if (Date.now() >= deadline - Math.max(0, 600 - chargeMs)) break;
    }
  }
  const preState = await client.requireState();
  await client.clickFire();
  await client.rightMouseUp();
  await client.waitFrames(2);
  return preState;
}
