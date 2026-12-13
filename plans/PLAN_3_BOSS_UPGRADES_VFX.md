# Plan 3 — Multi-Phase Environmental Boss (Ice Pigeon) & Gold-Tier Upgrade Clarity

> **Instance:** 3 of 4 (Wave 1 — runs in parallel with Plans 1 and 2)
> **Workspace:** `C:\Users\heito\Desktop\dove`
> **Stack:** Three.js + TypeScript + Vite

## Objective
Transform bosses from 1–2 shot pushovers into menacing **multi-phase duels that physically freeze and transform the arena** (starting with the Ice Pigeon), and make **Gold-tier (Rank 2) upgrades** unmistakably clear in both upgrade cards and active gameplay feedback.

---

## Strict File Ownership
**ONLY edit these files** (do NOT edit any files owned by Plans 1, 2, or 4):
- `src/game/entities/BossBot.ts`
- `src/game/world/VeniceWater.ts`
- `src/game/vfx/ParticleSystem.ts`
- `src/game/ui/HUD.ts`
- `src/game/types/CombatTypes.ts`
- `src/game/types/EffectsTypes.ts`
- `src/engine/audio/AudioSynth.ts`

*(Read `GameApp.ts` and `GameConfig.ts` for context, but do NOT modify them.)*

---

## Detailed Implementation Plan

### 1. Multi-Phase Ice Pigeon Boss & Damage Gating
**Files:** `src/game/entities/BossBot.ts`, `src/game/types/CombatTypes.ts`

1. **Fix Boss One-Shotting (Damage Gating + Scaling):**
   - In `BossBot.ts` (`onHit` / `getBaseHitDamage`), enforce a **per-hit damage cap** equal to `Math.round(this.maxHp * 0.14)` (max ~14% of max HP per single shot/proc) so even stacked Gold-tier Railgun builds cannot delete a boss in 1–2 hits.
   - Raise `ice_pigeon` `maxHp` (e.g., `1800`–`2200`) and ensure `jacobin` / other bosses have enough HP + the same per-hit cap so every boss feels like a dedicated 25–45s duel.
   - Add brief **phase-transition invulnerability** (`phaseTransitionTimer = 1.6s`) when crossing 50% HP so a burst can never skip Phase 2.
2. **Ice Pigeon 2-Phase Environmental Duel (`BossBot.ts`):**
   - Extend `BossUpdateCallbacks` with an optional callback:
     ```ts
     onEnvironmentShift?: (state: 'freeze' | 'blizzard' | 'thaw', bossPos: THREE.Vector3) => void;
     ```
   - **Arrival:** On spawn / intro start, fire `onEnvironmentShift?.('freeze', this.position)` so the arena sky turns icy, canals freeze, and snow begins falling.
   - **Phase 1 (100% → 50% HP):**
     * Telegraphed **Icicle Volley** (3–5 fan-spread `glacier_cryo` / `boss_spear` projectiles with a clear 0.55s glowing ice windup).
     * **Frost Swoop** (short airborne dash + landing frost burst).
   - **Phase Transition (50% HP):**
     * Trigger invulnerability (`1.6s`), emit a radial **Frost Knockback Shockwave** (`onGroundWave`), fire `onEnvironmentShift?.('blizzard', this.position)` to intensify snowfall, and spawn **3–4 temporary Ice Pillar meshes** around the boss (providing temporary cover/hazards that shatter when the boss dies or is hit by heavy shots).
   - **Phase 2 (50% → 0% HP):**
     * Faster icicle volleys (tighter telegraph, wider spread).
     * **Expanding Ground Frost-Ring** (`onGroundWave`) that forces the player to jump/glide over the freezing wave.
   - **Defeat:** Shatter ice pillars and fire `onEnvironmentShift?.('thaw', this.position)` so the arena thaws back to normal.
3. **Clean Scripted Boss Intro Target (`BossBot.ts`):**
   - Export `public getBossIntroTarget(): { bossPos: THREE.Vector3; cameraPos: THREE.Vector3; lookAt: THREE.Vector3 }` on `BossBot`.
   - Compute a dramatic hero-angle camera position ~9–11m in front of and slightly below the boss looking cleanly at the boss's torso/head, so Instance 4 can replace the sloppy upward camera yank.

---

### 2. Frozen Canal Shader, Snowstorm VFX & Boss/Gold Audio
**Files:** `src/game/world/VeniceWater.ts`, `src/game/vfx/ParticleSystem.ts`, `src/game/types/EffectsTypes.ts`, `src/engine/audio/AudioSynth.ts`

1. **Freeze-Over Water Shader (`VeniceWater.ts`):**
   - Add a `uFreezeAmount` float uniform (`0.0` = liquid canal, `1.0` = solid crystalline frost-ice sheet) to `createVeniceWaterMaterial`.
   - When `uFreezeAmount > 0`, dampen wave vertex amplitude toward `0`, blend water color into pale glacial cyan/white ice with crisp specular frost cracks, and expose `setFreezeAmount(amount: number): void` on `VeniceWaterMaterialHandle`.
2. **Snowstorm, Frost & Gold Proc Particles (`ParticleSystem.ts`, `EffectsTypes.ts`):**
   - Add methods to `ParticleSystem` (and optional fields on `IParticleSystem` so existing mocks don't break):
     * `setSnowIntensity(intensity: number): void` (`0` = off, `0.6` = snow, `1.0` = blizzard — emits lightweight drifting/whirling snow flakes around the camera/arena).
     * `emitFrostBurst(position: THREE.Vector3, count?: number): void` (icy cyan/white shards for Ice Pigeon attacks & phase shatter).
     * `emitGoldProcBurst(position: THREE.Vector3, label?: string): void` (distinct shimmering gold spark burst when a Gold-tier upgrade triggers).
3. **Audio Cues (`AudioSynth.ts`):**
   - Add clean synthesized SFX methods:
     * `playBossArrivalFrost()` (deep sub-bass drop + shimmering crystalline wind sting).
     * `playIceShatter()` (crisp high-frequency glass/ice crack for phase shift & defeat).
     * `playGoldUpgradeProc()` (bright, unmistakable harmonic gold chime when a Rank 2 perk triggers).

---

### 3. Boss HUD & Gold-Tier (Rank 2) Upgrade Clarity
**Files:** `src/game/types/CombatTypes.ts`, `src/game/ui/HUD.ts`

1. **Gold-Tier Upgrade Metadata (`CombatTypes.ts`):**
   - Currently `FIZZ_PERK_CATALOG` only has `desc` (Rank 1) — players have zero idea what upgrading a perk to **Gold Tier (`Rank 2` / `★ II`)** actually does!
   - Add explicit Gold-tier fields to `FizzPerkCard` for all 18 perks in `FIZZ_PERK_CATALOG`:
     * `goldDesc: string` — 1 punchy, plain-English line explaining the exact Rank 2 upgrade behavior (e.g., `"GOLD ★ II: Bursts into 5 homing shrapnel corks (+65% blast radius)"`).
     * `goldDelta: string` — concise stat badge (e.g., `"+2 CORKS • HOMING"`).
2. **Upgrade Card & Active Proc HUD (`HUD.ts`):**
   - When offering a Rank 2 (Gold) upgrade in the perk draft UI, highlight the card in rich gold styling and clearly display **both** the `goldDelta` pill and `goldDesc` so the player immediately understands why picking Gold is transformative.
   - Add `showGoldProcFlash(perkBadge: string): void` on `HUD` to display a crisp, non-intrusive golden flash/tag near the reticle when a Gold-tier perk fires in combat.
3. **Boss Health Bar & Directional Indicator (`HUD.ts`):**
   - Add/upgrade a dedicated top-of-screen **Boss Health Bar** (`updateBossHud(info: BossHudState | null)`) showing:
     * Boss Title & Subtitle (e.g., `THE ICE PIGEON`),
     * Smooth HP fill bar with a clear **50% Phase Notch** and Phase 2 glow state,
     * **Directional Boss Indicator** (an arrow/chevron on the HUD edge or screen-space tracker pointing toward the boss's world position whenever the boss is off-screen, so the player never loses track of the boss).

---

## Interface Contract for Instance 4 (`GameApp.ts`)
Please keep these exports clean and documented in your final summary:
- `BossBot.getBossIntroTarget()` → `{ bossPos, cameraPos, lookAt }`
- `BossUpdateCallbacks.onEnvironmentShift(state: 'freeze' | 'blizzard' | 'thaw', bossPos)`
- `VeniceWaterMaterialHandle.setFreezeAmount(amount: number)`
- `ParticleSystem.setSnowIntensity(intensity: number)`, `emitFrostBurst(pos)`, `emitGoldProcBurst(pos)`
- `HUD.updateBossHud(...)`, `HUD.showGoldProcFlash(badge)`
- `AudioSynth.playBossArrivalFrost()`, `playIceShatter()`, `playGoldUpgradeProc()`

---

## Verification Checklist
1. `npm run build` — **0 TypeScript errors, 0 Vite build errors.**
2. `node e2e/run.mjs` — confirm `tier3-combinations.mjs` and `tier4-scenarios.mjs` pass.
3. Confirm in code review:
   - Boss cannot lose more than ~15% HP in a single hit.
   - All 18 perks in `FIZZ_PERK_CATALOG` have clear `goldDesc` and `goldDelta`.
   - `VeniceWater.ts` shaders compile cleanly with `uFreezeAmount` defaulting to `0.0`.
