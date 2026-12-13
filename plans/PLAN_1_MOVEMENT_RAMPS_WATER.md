# Plan 1 — Movement Physics, Smooth Ramps, Sealed Colliders & Smart Water

> **Instance:** 1 of 4 (Wave 1 — runs in parallel with Plans 2 and 3)
> **Workspace:** `C:\Users\heito\Desktop\dove`
> **Stack:** Three.js + TypeScript + Vite

## Objective
Make movement feel buttery and controlled like ULTRAKILL, eliminate all flying/OOB/clipping exploits, replace blocky stairs with smooth sloped ramps, and stop water hazards from passively killing >50% of enemy waves.

---

## Strict File Ownership
**ONLY edit these files** (do NOT edit any files owned by Plans 2, 3, or 4):
- `src/game/entities/Player.ts`
- `src/game/ai/BotSteering.ts`
- `src/game/world/AlleyLevel.ts`
- `src/game/config/GameConfig.ts`

*(Read other files freely for context, but never modify them.)*

---

## Detailed Implementation Plan

### 1. Fix Glide, Shift+Glide Flying & Awning Bounce Exploits
**Files:** `src/game/entities/Player.ts`, `src/game/config/GameConfig.ts`

1. **Audit current glide & air-brake logic in `Player.ts`:**
   - Locate where `isGliding`, `wingGlideGravity`, `wingGlideMaxFallSpeed`, `isWingBraking`, and Shift/Slide/Air-Dodge inputs interact with `this.velocity.y`.
   - **Rule:** Gliding must **never** add upward velocity or reset `vy > 0`. When gliding is active and `velocity.y < 0`, strictly clamp fall speed to `Math.max(velocity.y, GameConfig.player.wingGlideMaxFallSpeed)` (e.g., `-2.2` to `-1.8` m/s). When `velocity.y > 0`, apply normal gravity so gliding never sustains upward lift.
   - Fix the **Shift + Glide** interaction so holding Shift (slide/air-dodge/sprint) while gliding cannot grant extra vertical lift or infinite air-time.
2. **Cap Awning Bounce Impulse (`GameConfig.ts` & `Player.ts`):**
   - `GameConfig.player.awningBounceVelY` is currently `18.2`, which launches players way above rooflines and out of the arena.
   - Lower `awningBounceVelY` to a controlled value (e.g., `11.5`–`12.5`) and enforce a hard vertical velocity ceiling (`maxUpwardVelY`, e.g., `14.0`) + diminishing returns on `consecutiveAwningBounces` so bouncing off awnings feels snappy for circuit movement without escaping the map.
3. **Arena Perimeter & Ceiling Containment (`Player.ts` & `GameConfig.ts`):**
   - Enforce a soft-to-hard arena containment boundary using `colliderSet.halfSize ?? GameConfig.arena.halfSize` and a lower `safetyCeilingY` (e.g., `18.0`–`20.0`) so players are smoothly pushed back inside the arena and cannot escape over perimeter walls.

---

### 2. Replace Blocky Stairs with Smooth Continuous Ramps & Seal Interior Colliders
**Files:** `src/game/world/AlleyLevel.ts`, `src/game/entities/Player.ts`, `src/game/ai/BotSteering.ts`

1. **Smooth Sloped Ramps (`AlleyLevel.ts`):**
   - Locate all `STAIR_N`, `STAIR_S`, `STAIR_E`, `STAIR_W`, `CANAL_STEP`, and `RIALTO_BRIDGE` stepped-stair builders in `AlleyLevel.ts`.
   - Replace multi-step stair meshes and stepped AABB colliders with **single continuous sloped ramp planes** (clean low-poly inclined wedge/plane geometry).
   - Store ramp slope metadata on the ramp collider (e.g., `isRamp: true`, `rampAxis: 'x' | 'z'`, `rampDir: 1 | -1`, `minY`, `maxY` on `userData` / `ArenaBox` without breaking existing `ArenaBox` fields) OR compute smooth ramp elevation in `Player.ts` and `BotSteering.ts` so walking/sliding up and down ramps has zero vertical jitter.
2. **Seal Hollow Roofs, Bridge Undersides & Awnings (`AlleyLevel.ts`):**
   - Ensure every bridge deck, arch underside, roof block, and awning overhang has solid, gap-free box colliders so neither the player nor bots can clip inside or get stuck underneath geometry (fixing the Wave 97 under-ceiling clip bug).
   - Ensure underside ceilings have clean lighting/normals (avoid pitch-black unlit undersides where possible).

---

### 3. Smart Water Mechanics (Jumpable Canals & No Passive AI Suicide)
**Files:** `src/game/ai/BotSteering.ts`, `src/game/world/AlleyLevel.ts`, `src/game/entities/Player.ts`

1. **Jumpable Canals (`AlleyLevel.ts` & `Player.ts`):**
   - Ensure canal hazard zones and player jump distance (`jumpForce`, air speed, 1 air flap) allow the player to cleanly jump across standard canal crossings without needing a bridge.
2. **Stop AI Pigeons from Walking into Water (`BotSteering.ts`):**
   - Inspect `colliderSet.hazardZones` (`kind === 'canal_water'`, `'metro_updraft'`, `'rooftop_abyss'`) inside `BotSteering.ts`.
   - When a bot's steering whisker or forward probe enters a `canal_water` hazard zone:
     * If the canal is narrow (jumpable across to dry land on the far side), trigger a **bot hop/flutter jump** over the canal (expose a lightweight `wantsWaterJump?: boolean` flag or vertical velocity impulse on `BotSteering` output).
     * Otherwise, steer smoothly along/around the canal bank toward the nearest crossing instead of walking straight into the water.
3. **Skill-Based Canal Dunk Rule (Exported Contract for Plan 4):**
   - Export a clean helper/utility (e.g., `shouldTriggerCanalDunk(lastPlayerKnockbackTimeSec: number, nowSec: number): boolean` in `AlleyLevel.ts` or `BotSteering.ts`, with a `1.5` second window) and a safe-eject helper `getNearestDryBankPoint(pos, colliderSet)` so that:
     * Bots that enter water **without** recent player knockback/launch do **not** die—they bounce/flutter back onto the nearest dry bank.
     * Bots launched into water **by the player** (cork knockback, shiv, cooler blast, bell) trigger a proper `CANAL DUNK` kill.

---

## Interface Contract for Instance 4 (`GameApp.ts`)
Please keep these exports clean and documented in your final summary:
- `getNearestDryBankPoint(pos: THREE.Vector3, colliders: ColliderSet, out?: THREE.Vector3): THREE.Vector3`
- `shouldTriggerCanalDunk(lastPlayerHitSec: number, nowSec: number): boolean` (default window `1.5s`)
- Smooth ramp height query helper (e.g., `sampleRampSurfaceY(x, z, currentY, colliders)`) if used outside `Player.ts`.

---

## Verification Checklist
1. `npm run build` — **0 TypeScript errors, 0 Vite build errors.**
2. `node e2e/run.mjs` — confirm `tier1-movement.mjs` and `tier2-boundaries.mjs` pass.
3. Confirm in code review:
   - Glide never sets `vy > 0` or reduces upward gravity.
   - Awning bounce cannot exceed `safetyCeilingY`.
   - Bots steer around or hop across `canal_water` hazard zones.
