# CORKED — Gameplay, World & Rebrand Plan (v3 Multi-Agent Blueprint)

> **Official Rebrand:** **DOVE -> CORKED** (percussive, chaotic street-pigeon popgun identity).
> **Scope:** Complete gameplay, 4-district real-world city architecture, bullet-time + pigeon-plane ballistics, roguelite Fizz Perks, enemy silhouette contrast, HUD de-duplication, and **CORKED** visual/UI rebrand.
> **Execution Model:** Built for `phased-autopilot` / `/teamwork` parallel execution. **Strict disjoint file ownership** is enforced in Phase 1 so 4 agents can work simultaneously with zero merge conflicts.

---

## 1. Locked-In Design Pillars & Root-Cause Fixes

| Pillar / Issue | Root Cause in Current Codebase | Locked-In **CORKED** v3 Fix |
| :--- | :--- | :--- |
| **1. Rebrand to `CORKED`** | `"DOVE"` (`index.html`, `AlleyTextures.ts` labels, `WeaponViewmodel.ts` / menus) sounds peaceful and slow—opposite of sneaker pigeons blasting champagne corks. | Rebrand all player-facing UI (`<title>`, `.title-wordmark`, pause/death headers, bottle labels, shop signs, `public/favicon.svg`, `package.json` metadata) to **CORKED**. *(Preserve internal `window.__DOVE_STATE__` E2E hook so Playwright tests stay unbroken.)* |
| **2. Single Clean Health Display** | `index.html` (`#bottom-left-hud`, L75–97) and `HUD.ts` render **both** `#feathers-display` (3 feather SVGs + `3/3`) and `#feather-health-bar` (segmented bar) stacked together. | Delete `#feather-health-bar` & `#feather-bar-segments` completely across HTML/CSS/TS. Keep the iconic **3-Feather SVG** indicator + add a center-reticle **Focus Slow-Mo** arc. |
| **3. 4-District Real City (Kill the "Backrooms" Feel)** | `AlleyLevel.ts` builds a symmetrical cardinal box bowl around `(0,0,0)` with wall-to-wall indoor-style brick, blank 90° corridors, and `addTavernSign` floating on empty walls (`y = 3.85–4.5m`). | Expand into an **Asymmetric 4-District Mediterranean City** (*Piazza Navona Fountain & Café Hub*, *Campo Open-Air Market*, *Venetian Canal & Arched Bridge*, *Terracotta Rooftop & Clothesline Terraces*) with raised sidewalks/curbs, real storefronts under every sign, landmark sightlines, and **District Heat-Zone Spawning**. |
| **4. True Bullet-Time + Mid-Air Hang** | `focusSlowMoScale` is `0.55` (barely slowed) for `1.8s` (minus `0.42s` Railgun charge), and `Player.ts` (L1138) applies **100% unscaled gravity (`24.0 m/s²`)**, dropping airborne players to the ground before they can aim. | Drop `focusSlowMoScale` to **`0.24`**, extend duration to **`3.0s`**, and add **Bullet-Time Air Hang** (`focusAirGravityScale: 0.18`, clamped fall speed) while holding `RMB` airborne. |
| **5. Effortless "Pigeon-Level" Aiming** | Camera eye height is `1.25m` (`3–5m` elevated), while `Bot.ts` hitboxes (`1.22m`) center at `y ≈ 0.61m`.<br>• `Snap-Pop` (`0` bounces) dies instantly on slightly low floor hits and sails over heads when aimed level.<br>• `Railgun` floor-skims too high (`0.80m`) and returns early in `CorkProjectile.ts` (L1892, L2283) **before** `computeMagnetizedBounceDir` (0° magnetism on skims!).<br>• Wall bounces preserve `velocity.y`, climbing into the sky (`y > 2.5m`) after 1–2 rebounds. | • Lower `railgunFloorSkimHeight` to **`0.58m`** (pigeon center-of-mass) and apply horizontal bounce magnetism *after* floor-skimming.<br>• Add **Pigeon-Plane Horizon Leveling** on wall rebounds so vertical drift gently pulls toward `y = 0.60m` when grounded targets are ahead.<br>• Give `Snap-Pop` (`LMB`) **1 shallow floor-graze skip** (`normal.y > 0.7`) at `y = 0.58m` instead of deleting the cork on bricks. |
| **6. Eye-Level Trick-Shot Bumpers & Fizz Refund Economy** | Tavern signs sit at `y = 3.85–4.5m` (forcing eyes *away* from ankle-high bots), and 1-target Railgun bank shots drain 100% Fizz with 0 refund. | • Place **Street-Level Bank Bumpers (`y = 1.0–1.7m`)**—angled brass bistro menu boards & parked scooter mirrors—right on alley corners inside horizontal pigeon sightlines.<br>• Refund **50% Fizz** (+Focus bonus) on *any* `1+` bounce Railgun kill, and **100% Fizz** on **Sign/Bumper ricochet kills** or `2+` collaterals. |
| **7. High-Contrast Enemy Role Silhouettes** | In shadowed alleys, Runners, Lobbers, and Enforcers read as nearly identical dark charcoal spheres until `RMB` Infrared is held. | Upgrade `Bot.ts` non-thermal geometry/materials with high-contrast street attire: **Runner** (bright courier cap + vibrant vest/sneakers), **Lobber** (crisp white baker toque/apron + glowing fizz-jar arc), **Enforcer** (gleaming brass centurion crest + broad shoulders), **Sniper** (bright rooftop beret/visor glint + pre-lock laser beam). |
| **8. Between-Wave Roguelite "Fizz Perks"** | `Player.ts` already implements `weaponUpgrades` (`snapPopFireRateMult`, `snapPopSpreadCount`, `railgunBoreMult`, `focusRechargeMult`), and nothing in `GameApp.ts` uses it. | Wire up a mandatory, zero-friction (`1` / `2` / `3` keyboard-selectable, pointer-lock stays active!) **3-Card "Fizz Perk" Draft** every 2 waves (*Split-Cork Scatter*, *Wide-Bore Railgun*, *Bouncy Snap-Pop*, *Volatile Coolers*, *Extended Bullet-Time*). |

---

## 2. Parallel Multi-Agent Execution Graph

```text
PHASE 0: Shared Contracts, Perk Definitions & Tuning Constants (1 Agent — Fast Lock)
   └── GameConfig.ts, WorldTypes.ts, CombatTypes.ts
          │
          ▼
PHASE 1: Simultaneous Core Redesign (4 Parallel Agents — ZERO File Overlap)
   ├── [Agent 1A: City Architect] ──> AlleyLevel.ts, AlleyTextures.ts
   ├── [Agent 1B: Ballistics]     ──> CorkProjectile.ts
   ├── [Agent 1C: Player & Bots]  ──> Player.ts, Bot.ts, BotSteering.ts, WeaponViewmodel.ts
   └── [Agent 1D: Brand & HUD]    ──> index.html, style.css, HUD.ts, public/favicon.svg, package.json
          │
          ▼
PHASE 2: Master Loop, Heat-Zone Spawns, Bank Economy & Perks (1 Agent)
   └── GameApp.ts, AudioSynth.ts
          │
          ▼
PHASE 3: Build Audit & Playwright E2E Verification (1 Agent)
   └── e2e/tiers/*.mjs (additive v3 checks) -> npm run build && node e2e/run.mjs
```

---

## Phase 0 — Shared Types, Perk Catalog & Tuning Config (Sequential Prerequisite)

* **Goal:** Lock every shared constant and TypeScript interface upfront so Phase 1 agents never touch the same shared files.
* **Owned Files:**
  * `src/game/config/GameConfig.ts`
  * `src/game/types/WorldTypes.ts`
  * `src/game/types/CombatTypes.ts`
* **Tasks:**
  1. **Bullet-Time & Mid-Air Hang Tuning (`GameConfig.player`):**
     * Set `focusSlowMoScale: 0.24` (down from `0.55`) and `focusSlowMoDuration: 3.0` (up from `1.8`).
     * Add `focusAirGravityScale: 0.18` and `focusAirMaxFallSpeed: -1.8`.
  2. **Pigeon-Plane Ballistics & Bank Refund Tuning (`GameConfig.combat`):**
     * Set `railgunFloorSkimHeight: 0.58` (down from `0.8`).
     * Add `snapPopFloorGrazes: 1`, ` snapPopBonusBounces: 0` (upgradable via perk), `wallBounceVerticalDamping: 0.35`, and `pigeonPlaneTargetY: 0.60`.
     * Add `bankKillFizzRefund: 50`, `signKillFizzRefund: 100`, and `coolerPerkBlastMult: 1.0`.
  3. **4-District City Metadata (`WorldTypes.ts` & `GameConfig.arena`):**
     * Expand `arena.halfSize` to `62.0` (adjusting canal boundary/updraft X coordinates proportionally).
     * Add `DistrictId = 'plaza' | 'market' | 'canal' | 'rooftops'` and `DistrictAnchor` / `DistrictZone` interfaces on `ColliderSet` (`districts?: DistrictZone[]`, `isStreetBumper?: boolean` on `ColliderRegisterOptions`).
  4. **Roguelite Fizz Perks & Reticle State (`CombatTypes.ts` & `GameConfig.weaponUpgrades`):**
     * Extend `WeaponUpgradeStats` with `snapPopBonusBounces: number` and `coolerBlastMult: number`.
     * Define `FizzPerkId = 'split_cork' | 'wide_bore' | 'bouncy_snap' | 'hyper_focus' | 'volatile_coolers'` and `FizzPerkCard { id: FizzPerkId; title: string; desc: string; badge: string }`.
     * Ensure `CombatState` carries `focusSlowMoRatio: number` for the HUD reticle arc.
* **Verification:** `npx tsc --noEmit` passes with 0 errors.

---

## Phase 1 — Simultaneous 4-Agent Core Implementation (`parallel()`)

> **Strict File Boundary Rule:** Each Phase 1 agent may ONLY read/edit its listed **Owned Files**. Zero cross-lane edits.

### Agent 1A — 4-District City Architect & Street-Level Bumpers
* **Owned Files:** `src/game/world/AlleyLevel.ts`, `src/game/world/AlleyTextures.ts`
* **Tasks:**
  1. **Build the 4 Connected Real-World Districts:**
     * **Central Fountain & Café Hub (`plaza`):** Sunlit travertine piazza with stepped central fountain, asymmetric outdoor bistro seating clusters, bounce-pad café umbrellas, Vespa-style parked scooters, and flower planters.
     * **Campo Open-Air Market (`market`):** Bustling tight lanes with angled wooden market stalls, striped canvas canopies, stacked produce/bread crates, and Fizz Coolers positioned for multi-kill chain pops.
     * **Venetian Canal & Arched Stone Bridge (`canal`):** Sunken water channel crossed by a stepped Roman stone bridge, waterside parapets, updraft air vents, clotheslines, and flanking balcony walkways.
     * **Terracotta Rooftops & Pergola Terraces (`rooftops`):** Walkable low-rise roofs connected via awning bounce chains, wooden pergolas, and chimney cover.
  2. **Eliminate Every "Backrooms" Artifact:**
     * Add **raised stone sidewalks & curbs** (`0.12m` step-smooth walkable trim) bordering streets so corridors read as outdoor European streets, never warehouse hallways.
     * **Ground every Tavern Sign:** Every hanging sign (`CORKED` vintage bottle crests / trattoria emblems in `AlleyTextures.ts`) must sit directly above a real storefront (recessed door, shutters, menu chalkboards, or awning). Zero signs floating on blank walls.
     * **Add Street-Level Trick-Shot Bumpers (`y = 1.0–1.7m`):** Place angled **Brass Bistro Menu Boards** and **Polished Scooter Mirrors** (`isTavernSign: true`, `isStreetBumper: true`, `65°` bounce magnetism) on key street corners right at pigeon combat height.
     * Frame every alley exit with a clear **visual landmark** (fountain spire, market clocktower, canal bridge arch).
  3. **Export `DistrictZone` Anchors:** Tag all ground spawns, doorway spawns, and sniper perches with their `DistrictId`.

### Agent 1B — Pigeon-Plane Ballistics, Floor-Skim Magnetism & Snap-Graze
* **Owned Files:** `src/game/entities/CorkProjectile.ts`
* **Tasks:**
  1. **Fix Railgun Floor-Skim Height & Restore Magnetism:**
     * Skim at `GameConfig.combat.railgunFloorSkimHeight` (`0.58m`, dead-center on `1.22m` bots).
     * Fix both `previewTrajectory` and `handleWallImpact` so floor-skimming **does NOT skip horizontal target magnetism**—steer horizontal `(x, z)` toward valid targets within `bounceMagnetismDeg` while keeping `velocity.y = 0`.
  2. **Pigeon-Plane Pitch Leveling on Vertical Wall Rebounds:**
     * When bouncing off vertical walls (`Math.abs(wallNormal.y) < 0.25`), damp vertical `velocity.y` by `wallBounceVerticalDamping` and gently nudge pitch toward `pigeonPlaneTargetY` (`0.60m`) whenever live grounded targets exist along the rebound cone—eliminating shots that climb above the flock after 1–2 bounces.
  3. **Forgiving `Snap-Pop` Floor-Graze + Perk Bounce Support:**
     * Give `mode === 'snap'` `GameConfig.combat.snapPopFloorGrazes` (`1`) shallow floor-graze skip (`wallNormal.y > 0.7 && velocity.y < 0`), flattening into a `0.58m` horizontal skim instead of vanishing on the bricks.
     * Respect dynamic `maxBounces` passed via options so the *Bouncy Snap-Pop* perk (`snapPopBonusBounces`) allows wall bank shots on `LMB`.
  4. **1:1 Trajectory Preview Parity:** Keep `previewTrajectory` completely synchronized with live projectile physics so gold lock-on lines are 100% accurate.

### Agent 1C — Bullet-Time Air Hang, Upgrade Hooks & High-Contrast Bot Silhouettes
* **Owned Files:** `src/game/entities/Player.ts`, `src/game/entities/Bot.ts`, `src/game/ai/BotSteering.ts`, `src/game/combat/WeaponViewmodel.ts`
* **Tasks:**
  1. **True Bullet-Time + Airborne Aim Hang (`Player.ts`):**
     * Use `focusSlowMoScale` (`0.24`) and `focusSlowMoDuration` (`3.0s`).
     * While `isInfraredActive && focusSlowMoRemaining > 0 && !isGrounded`, scale downward gravity by `focusAirGravityScale` (`0.18`) and clamp fall velocity to `focusAirMaxFallSpeed` (`-1.8 m/s`) so players hang cinematically in mid-air after awning bounces while lining up Railgun bank shots.
     * Support new `WeaponUpgradeStats` fields (`snapPopBonusBounces`, `coolerBlastMult`) in `applyWeaponUpgrade()` / `resetWeaponUpgrades()`, and expose `focusSlowMoRatio` in `getCombatState()`.
  2. **High-Contrast Non-Thermal Role Silhouettes (`Bot.ts`):**
     * Give each flock archetype unmistakable visual contrast at `25m+` without needing `RMB` Infrared:
       * **Runner:** Bright yellow/coral street courier cap + high-contrast vest & sneakers.
       * **Lobber:** Crisp white baker toque & apron + bright fizzy-green bottle glow during windup.
       * **Enforcer:** Gleaming gold/brass Roman centurion plume + wider armored shoulder trim.
       * **Sniper:** Crimson/cobalt rooftop beret + bright lens glint & clearer pre-shot sightline.
  3. **`CORKED` Bottle Viewmodel Polish (`WeaponViewmodel.ts`) & Curb-Safe Steering (`BotSteering.ts`):**
     * Update bottle label styling/accents to match **CORKED** vintage fizz branding, and ensure bot steering smoothly clears café clusters and curbs.

### Agent 1D — `CORKED` Rebrand, Single Feather HUD, Reticle Focus Arc & Perk Draft UI
* **Owned Files:** `index.html`, `src/style.css`, `src/game/ui/HUD.ts`, `public/favicon.svg`, `package.json`
* **Tasks:**
  1. **Complete `CORKED` Brand Rollout:**
     * Update `<title>` (`CORKED — Street Pigeon Fizz FPS`), `.title-wordmark` (`CORKED`), title kicker, pause/death screen copy, `public/favicon.svg` (popping champagne cork + feather icon), and `package.json` metadata (`name` / description).
  2. **Remove Duplicate Healthbar:**
     * Remove `#feather-health-bar` and `#feather-bar-segments` from `index.html`, delete `.feather-health-bar` styles in `src/style.css`, and clean up `HUD.ts` so `#feathers-display` (the 3 crisp feather SVGs + `3/3`) is the sole, unmistakable health display with punchy break/heal/critical animations.
  3. **Center-Reticle Focus Slow-Mo Gauge:**
     * Add a sleek bottom/inner arc in `.reticle-arcs` (`index.html` + `HUD.ts`) driven by `state.focusSlowMoRatio` so players can read remaining bullet-time without looking away from their target.
  4. **Pointer-Lock-Safe 3-Card "Fizz Perk" Draft Banner:**
     * Build `#perk-draft-banner` in `index.html`, `src/style.css`, and `HUD.ts` (`showPerkDraft(cards)`, `hidePerkDraft()`) displaying `[1]`, `[2]`, `[3]` keybind badges—allowing instant keyboard selection mid-run **without unlocking the mouse pointer**.

* **Phase 1 Verification:** `npx tsc --noEmit` passes with zero errors across all 4 parallel tracks.

---

## Phase 2 — Master Loop Integration: Heat-Zones, Bank Economy & Roguelite Perks

* **Goal:** Wire all Phase 1 systems into the live wave survival loop with snappy audio/visual dopamine.
* **Owned Files:** `src/game/GameApp.ts`, `src/engine/audio/AudioSynth.ts`
* **Tasks:**
  1. **District Heat-Zone Wave Spawning (`GameApp.ts`):**
     * Detect the player's active `DistrictId` (`plaza`, `market`, `canal`, `rooftops`) and weight `75%+` of wave spawns to doorways, stalls, and perches inside the **active + immediately adjacent district** (`12m–32m` radius) so the larger map always feels bustling and zero time is wasted hunting stray bots.
  2. **Rewarding Bank-Shot Fizz Economy (`GameApp.ts` + `AudioSynth.ts`):**
     * On **any `1+` wall-bounce Railgun kill**, refund `50%` Fizz Pressure + Focus bonus + crisp ricochet chord.
     * On **Tavern Sign / Street-Level Bumper ricochet kills** or **`2+` collaterals**, refund **`100%` Fizz Pressure** + drop a Golden Feather + play a punchy brass bell *DING!* (`AudioSynth.ts`).
  3. **Mandatory Between-Wave "Fizz Perk" Draft (`GameApp.ts`):**
     * At the end of every 2nd wave (`wave % 2 === 0`), deal 3 randomized `FizzPerkCard` choices via `HUD.showPerkDraft()` and listen for `Digit1` / `Digit2` / `Digit3` (with an optional 8s auto-pick fallback if ignored) to stack upgrades via `player.applyWeaponUpgrade()`, including `coolerBlastMult` scaling on Fizz Cooler explosions.
  4. **Preserve E2E Snapshot Contract:** Keep `window.__DOVE_STATE__` intact (and optionally alias `window.__CORKED_STATE__ = window.__DOVE_STATE__`) so existing automated tests continue running cleanly.
* **Verification:** `npm run build` succeeds cleanly and gzipped bundle stays lightweight.

---

## Phase 3 — Build Audit & Automated Playwright E2E Verification

* **Owned Files:** `e2e/tiers/tier1-build-entry.mjs`, `e2e/tiers/tier1-map-bots-hud.mjs`, `e2e/tiers/tier1-combat.mjs`
* **Tasks:**
  1. Add assertions verifying:
     * `.title-wordmark` renders `CORKED` and `#feather-health-bar` no longer exists while `#feathers-display` accurately tracks health.
     * Holding `RMB` in Survival drops `worldTimeScale` toward `0.24` and slows airborne fall velocity.
     * Shallow downward `Snap-Pop` and `Railgun` shots skim cleanly at pigeon height (`~0.58m`) instead of terminating on the floor.
     * All 4 districts register valid reachable spawn anchors.
  2. Run full verification:
     * `npm run build`
     * `node e2e/run.mjs`
