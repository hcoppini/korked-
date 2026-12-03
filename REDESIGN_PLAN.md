# CORKED — Gameplay Pacing, Checkpoints, Perimeter Spawning & 18-Perk Overhaul Plan (v4)

> **Baseline:** Built directly on top of commit `3207ed3` (`CORKED v3`).
> **Scope:** Fix immediate wave overwhelm, stop enemies from pecking the player during skill selection, add Death Checkpoints every 2 waves, unlock Anytime Toothpick Melee (even with full Fizz), and expand the roguelite pool from 5 stat boosts to **18 creative, toy-like, build-defining skills** across 4 playstyles.
> **Execution Model:** Strict multi-agent `phased-autopilot` / `/teamwork` layout with **zero file overlap** in Phase 1.

---

## 1. Root-Cause Diagnosis of Current v3 Pain Points

| Pain Point Experienced | Exact Bug / Cause in `GameApp.ts` & `Player.ts` | Locked-In v4 Solution |
| :--- | :--- | :--- |
| **1. "I can't even select the skill points and I'm already being pecked"** | In `GameApp.ts` (L2319–2322), `this.startPerkDraft()` and `this.startWave(this.wave + 1, true)` are called **on the exact same frame**! Wave 3 spawns 6 birds while the perk banner just opened, and dying resets you all the way to Wave 1 with 0 perks. | • **Safe Breather Gate:** On even waves (`wave % 2 === 0`), **halt `startWave(wave + 1)` completely** while `isAwaitingPerkPick` is true. Zero bots exist on the map while you read and pick `[1]/[2]/[3]`, followed by a `1.5s` "GET READY" beat.<br>• **Death Checkpoints Every 2 Waves:** Clearing Wave 2, 4, 6, 8... saves a **Checkpoint** (wave + unlocked perks). Dying lets you press `[R]` to **Retry from Checkpoint** with all your perks intact (or start a Fresh Run). |
| **2. "Chaos is immediate and overwhelming — birds should appear from map borders"** | In `GameApp.ts` (L957–978, L1084), `pickArchitecturalSpawn` prioritizes **`12m–34m` close-range spawns** AND gives a `+0.55` score bonus to **`dotFwd < 0.45` (spawning behind your back!)**, dropping **5–6 birds in 1 instant frame** (`spawnPack`). At `10 m/s`, Runners peck your spine `1.2s` after spawning. | • **Delete Rear-Ambush & Close-Band Logic:** Remove `sideOrRearBonus` and `12m–34m` close spawning.<br>• **All-Around Outer Perimeter Trickle:** Add dedicated **Outer Border Spawns (`45m–58m` from center)** along all 4 map edges (N, S, E, W). Replace instant 6-bird frame dumps with a **Staggered Trickle Timer (`1` bird every `0.80s–1.15s`)** rotating around all 4 outer borders so you watch flocks stream down the streets from afar. |
| **3. "Can't use melee when I still have ammo"** | When `fizzPressure > 0`, `Player.ts` hides the Toothpick completely, gives zero UI indication of melee, has no weapon-swap key, and locks `KeyF`/`KeyE` behind a sluggish `1.25s` cooldown. | • **Voluntary Shiv Stance (`Q` or `Mouse Wheel`):** Toggle between **Popgun** and **Toothpick Shiv** anytime—even at 100% Fizz! Holding the Shiv grants **+20% CS-style Knife-Sprint Speed** and lets `LMB` slash/lunge freely without spending Fizz (`RMB` or `Q` flips instantly back to Popgun).<br>• **Crisp Offhand Quick-Shiv (`F` / `V` / `E` / `MMB` / `Mouse4`):** Instant `0.42s` offhand olive-toothpick slash & parry while keeping the Popgun equipped, with a clear HUD badge. |
| **4. "Skills every 2 waves are boring"** | `FIZZ_PERK_CATALOG` (`CombatTypes.ts`, L37–68) only has 5 basic `%` stat multipliers (`+spread`, `+bore`, `+bounces`, `+recharge`, `+radius`) that repeat constantly and don't add new mechanics. | Replace/expand into an **18-Perk Build-Defining Catalog** (6+ full non-repeating drafts covering 12+ waves!) spanning **Ballistics**, **Toothpick Melee/Parry**, **Aerial/Movement Tech**, and **Fizzy Chain-Reaction Toys**. |

---

## 2. The 18 Creative Skills Catalog (Every 2 Waves — Non-Repeating Drafts)

Every draft deals **3 distinct non-owned perks** (ideally mixing categories so the player always sees wild variedad):

### Archetype I — Trick-Shot & Popgun Ballistics (5 Perks)
1. **`shrapnel_vintage` — SHRAPNEL VINTAGE:** Every Railgun or wall-bank kill bursts the victim into **3 ricocheting mini-corks** in a radial fan.
2. **`pinball_wizard` — PINBALL WIZARD:** Every wall bounce grows your cork **+25% larger, +15% faster, and +4° more magnetic**, raising max Railgun bounces from 5 to **8**.
3. **`double_tap_uncork` — DOUBLE-TAP UNCORK:** `Snap-Pop` (`LMB`) fires a **2-cork V-split burst** with **+2 wall bounces**, turning hipfire into a hallway ricochet scattergun.
4. **`corkscrew_drill` — CORKSCREW DRILL:** Charged Railgun shots **drill straight through Enforcer/Boss armor** (1-shot kill instead of armor-clang) and blast a `5m` pressure cone behind them.
5. **`tavern_jackpot` — TAVERN JACKPOT:** Banking off any **Tavern Sign or Street Bumper** splits your shot into **2 homing gold corks** that seek the nearest birds + emits a `5m` brass stun ring.

### Archetype II — Toothpick Shiv, Quick-Melee & Parry (5 Perks — All Usable With Full Ammo!)
6. **`olive_skewer_dash` — OLIVE SKEWER DASH:** Toothpick lunges (`Q` stance `LMB` or Quick-Shiv `F`/`V`/`MMB`) dash **2x farther (`16m/s` burst)**, pierce through multiple birds in a line, and **instantly reset melee cooldown on kill**.
7. **`sonic_uncork_parry` — SONIC UNCORK PARRY:** Any Toothpick swing unleashes a wide `4.8m` sonic cone that **deflects ALL enemy orbs & sniper bolts at once**, turning them into `2x`-speed explosive homing seekers.
8. **`throwing_toothpicks` — THROWING TOOTHPICKS:** Using Quick-Shiv (`F`/`V`/`MMB`) or Shiv `LMB` with no enemy in melee reach **hurls a spectral Olive-Toothpick javelin (`18m` range)** that skewers a bird and drops a Fizz-refill crumb.
9. **`vampiric_aperitivo` — VAMPIRIC APERITIVO:** Every **3rd melee or parry kill** restores **+1 Feather** (up to **4/3 Gold Overheal Feather**!) and grants `3.0s` of Overdrive sprint speed without draining Fizz.
10. **`whirlwind_corkscrew` — WHIRLWIND CORKSCREW:** Triggering Melee while **Sliding or Airborne** performs a **`360°` spinning feather-blade slash (`3.8m` radius)** that shreds surrounding Runners and parries rear projectiles.

### Archetype III — Pigeon Movement, Aerial & Slam Tech (4 Perks)
11. **`meteor_dive_bomb` — METEOR DIVE-BOMB:** Pressing Crouch/Slide while airborne (`y > 1.8m`) **slams straight into the cobblestones**, erupting a fizzy geyser (`5.5m` radius) that launches nearby birds helplessly into the sky for easy slow-mo airshots.
12. **`breadcrumb_decoy` — EXPLOSIVE BAGUETTE DECOY:** Sliding drops a steaming **Golden Baguette** (`6s` cooldown) that taunts nearby pigeons into swarming it for `2.2s` before **detonating like a Fizz Cooler**.
13. **`jet_fizz_afterburner` — JET-FIZZ AFTERBURNER:** Grants **+2 extra mid-air pigeon flaps (3 total)**; every air-flap or awning bounce vents a pressurized fizzy blast downward that pops any bird directly underneath you.
14. **`time_freeze_hang` — CHRONO PERCH:** Holding `RMB` while airborne slows time to a near-standstill (**`0.12x` scale**), highlights enemy weakspots, and **refunds +0.9s of Bullet-Time per mid-air kill**.

### Archetype IV — Crowd Chaos, Traps & Chain Reactions (4 Perks)
15. **`contagious_carbonation` — CONTAGIOUS CARBONATION:** Birds hit by `Snap-Pop` or melee become **Over-Pressurized**; when killed, they **explode in a `4.5m` fizzy pop** that chains to adjacent birds.
16. **`fizz_orb_vortex` — FIZZ-ORB BLACK HOLE:** Shooting an enemy's green orb in mid-air (Orb Nuke) spawns a **`2.0s` Gravity Fizz Vortex** that sucks nearby birds into a tight clump before detonating.
17. **`express_coolers` — KEG DELIVERY:** Fizz Coolers respawn **3x faster (`4s`)** with **+60% blast radius**, and every **4th kill drops a live Mini Fizz Keg** at the victim's feet.
18. **`golden_flock_frenzy` — GOLDEN RESERVE:** Golden Feathers pull in from **3x distance** and grant **`3.5s` of Bottomless Fizz (`0%` Snap-Pop cost + faster fire rate)** on pickup.

---

## 3. Parallel Multi-Agent Execution Graph

```text
PHASE 0: Shared Contracts, 18-Perk Catalog & Spawn/Checkpoint Config (1 Agent)
   └── GameConfig.ts, CombatTypes.ts, WorldTypes.ts
          │
          ▼
PHASE 1: Simultaneous Core Systems (4 Parallel Agents — ZERO File Overlap)
   ├── [Agent 1A: Border Spawns]  ──> AlleyLevel.ts
   ├── [Agent 1B: Toy Ballistics] ──> CorkProjectile.ts
   ├── [Agent 1C: Melee & Moves]  ──> Player.ts, WeaponViewmodel.ts, InputManager.ts, Bot.ts
   └── [Agent 1D: Checkpoint HUD] ──> index.html, style.css, HUD.ts
          │
          ▼
PHASE 2: Master Loop — Safe Intermission, Checkpoints, Trickle & 18 Perks (1 Agent)
   └── GameApp.ts, AudioSynth.ts
          │
          ▼
PHASE 3: Build & Playwright E2E Verification (1 Agent)
   └── e2e/tiers/*.mjs -> npm run build && node e2e/run.mjs
```

---

## Phase 0 — Shared Types, 18-Perk Catalog & Config Constants

* **Owned Files:**
  * `src/game/config/GameConfig.ts`
  * `src/game/types/CombatTypes.ts`
  * `src/game/types/WorldTypes.ts`
* **Tasks:**
  1. **18-Perk Catalog & Active Set (`CombatTypes.ts`):**
     * Expand `FizzPerkId` union and `FIZZ_PERK_CATALOG` to all **18 perks** above, adding `category: 'BALLISTICS' | 'SHIV' | 'AERIAL' | 'CHAOS'` on `FizzPerkCard`.
     * Add `WeaponSlot = 'popgun' | 'shiv'` and expose `weaponSlot`, `checkpointWave`, and `isIntermission` on `DoveDebugSnapshot` / HUD state.
     * Add `'thrown_shiv'` and `'shrapnel'` to `CorkMode` if helpful for visual/damage distinction.
  2. **Perimeter Trickle & Anytime Melee Config (`GameConfig.ts`):**
     * Add `bots.perimeterMinRadius: 44.0`, `bots.perimeterMinPlayerDist: 34.0`, `bots.trickleIntervalSec: 0.88`, `bots.waveStartGraceSec: 1.5`.
     * Set `player.quickShivCooldown: 0.42` (down from `1.25s`), `player.shivStanceSpeedMul: 1.20` (+20% knife-out movement speed), and `player.maxOverhealFeathers: 4`.
  3. **Outer Border Gate Tagging (`WorldTypes.ts`):**
     * Add `BorderEdge = 'north' | 'south' | 'east' | 'west'` and `PerimeterGateSpawn { pos: THREE.Vector3; edge: BorderEdge; inwardYaw: number }` on `ColliderSet` (`perimeterGates?: PerimeterGateSpawn[]`).
* **Verification:** `npx tsc --noEmit` passes with 0 errors.

---

## Phase 1 — Simultaneous 4-Agent Implementation (`parallel()`)

> **Strict File Boundary Rule:** Each Phase 1 agent edits ONLY its **Owned Files**. Zero cross-lane edits.

### Agent 1A — Outer Map Border Spawns & Sightline Funnels
* **Owned Files:** `src/game/world/AlleyLevel.ts`
* **Tasks:**
  1. **Build 16–20 Unobstructed Outer Perimeter Gate Spawns (`perimeterGates`):**
     * Distribute 4–5 outer street/arch entry spawns along **each of the 4 outer map borders** (`north`, `south`, `east`, `west` at `45m–58m` from `(0,0,0)`) with clear walking paths leading straight into the districts so birds visibly march in from the horizon instead of popping out of middle-of-map doorways behind the player.
  2. **Outer Rooftop Sniper Perches:**
     * Ensure Sniper perches prioritize outer perimeter rooflines (`36m+` from center) overlooking the approaches so Snipers never spawn right above the player's head.

### Agent 1B — Ballistic Toys: Shrapnel, Pinball Growth, Drill, Thrown Shiv & Jackpot
* **Owned Files:** `src/game/entities/CorkProjectile.ts`
* **Tasks:**
  1. **`pinball_wizard` Scaling:** Support `pinballGrowth?: boolean` (`maxBounces = 8`; each wall bounce scales mesh & collision radius `+25%`, speed `+15%`, and bounce magnetism `+4°`).
  2. **`corkscrew_drill` Armor Piercing:** Support `pierceArmor?: boolean` on Railgun corks (bypasses Enforcer/Boss armor clang for an instant drill kill and fires `onDrillShockwave(hitPoint, dir)`).
  3. **`thrown_shiv` Mode:** Lightweight olive-toothpick javelin visual + fast straight/slight-arc flight (`58 m/s`, `18m` range) for the *Throwing Toothpicks* perk.
  4. **`shrapnel_vintage` & `tavern_jackpot` Hooks:** Support spawning compact 2-bounce mini-corks (`mode: 'shrapnel'`) and split-homing gold corks off Tavern Sign / Street Bumper impacts.

### Agent 1C — Anytime Melee (`Q` Stance + Offhand Quick-Shiv), Aerial Slam & Bot Reactions
* **Owned Files:** `src/game/entities/Player.ts`, `src/game/combat/WeaponViewmodel.ts`, `src/engine/input/InputManager.ts`, `src/game/entities/Bot.ts`
* **Tasks:**
  1. **Anytime Melee System (`Player.ts` + `WeaponViewmodel.ts` + `InputManager.ts`):**
     * **Weapon Stance Toggle (`KeyQ` + Mouse Wheel Scroll in `InputManager.ts`):** Toggle `weaponSlot` between `'popgun'` and `'shiv'` at **any Fizz %**! While `'shiv'` is equipped, grant `shivStanceSpeedMul` (`1.20x` sprint speed), show the Toothpick viewmodel cleanly, and make `LMB` perform rapid `0.42s` Toothpick slashes/lunges without spending Fizz (`RMB` immediately charges Railgun and auto-swaps back to `'popgun'`).
     * **Instant Offhand Quick-Shiv (`KeyF`, `KeyV`, `KeyE`, `Middle Mouse`, `Mouse4`):** Works at `0.42s` cooldown even while holding the Popgun, playing a snappy off-hand toothpick slash/parry across the screen in `WeaponViewmodel.ts`.
  2. **Player Movement & Melee Perk Hooks (`Player.ts`):**
     * *Olive Skewer Dash:* `2x` lunge impulse + `resetShivCooldown()` method called by `GameApp` on melee kill.
     * *Whirlwind Corkscrew:* Trigger `isWhirlwind: true` on `onToothpickStab` when sliding or airborne.
     * *Meteor Dive-Bomb:* Pressing Slide/Crouch while airborne (`footY > 1.6m`) triggers a fast downward slam (`velocity.y = -28`) and fires `events.onDiveBombSlam(pos)` on landing.
     * *Jet-Fizz Afterburner:* `+2` `maxAirFlaps` + `events.onAfterburnerBlast(pos)` on air-flap/awning bounce.
     * *Chrono Perch (`time_freeze_hang`):* Drop airborne Focus Slow-Mo scale to `0.12` while holding `RMB`.
     * *Golden Reserve (`golden_flock_frenzy`):* `bottomlessFizzTimer` (`0` Snap-Pop Fizz cost while active).
  3. **Bot Crowd-Control & Status Hooks (`Bot.ts`):**
     * Add `launchAirborne(velY: number)` (pops grounded bots into the air for *Meteor Dive-Bomb* airshots!).
     * Add `setDecoyTarget(pos: THREE.Vector3 | null)` (steers nearby bots toward *Explosive Baguette Decoy*).
     * Add `isCarbonated: boolean` visual fizz-swell tint (*Contagious Carbonation*) and `bypassArmor` support in `onHit` (*Corkscrew Drill*).

### Agent 1D — Safe Checkpoint Perk UI, Checkpoint Retry Death Screen & Stance HUD
* **Owned Files:** `index.html`, `src/style.css`, `src/game/ui/HUD.ts`
* **Tasks:**
  1. **Safe, Untimed Checkpoint Perk Draft (`index.html`, `style.css`, `HUD.ts`):**
     * Upgrade `#perk-draft-banner` header to **`CHECKPOINT SAVED // PICK 1 SKILL ([1] [2] [3] or CLICK)`**—remove the 8-second panic auto-pick timer bar! Allow **both** `[1]/[2]/[3]` keys AND direct card clicks (if pointer is unlocked) while showing the perk's archetype badge (`BALLISTICS`, `SHIV`, `AERIAL`, `CHAOS`) and icons/pills of perks already owned in this run.
  2. **Death Screen Checkpoint Continuation (`#death-screen`):**
     * Add primary button **`RETRY CHECKPOINT — WAVE X [R]`** (hidden only if `checkpointWave === 0`, in which case `[R]` restarts Wave 1) alongside secondary button **`FRESH RUN (WAVE 1)`**.
  3. **Anytime Melee & Stance Indicator:**
     * Add a clean, minimal weapon stance pill (`[Q] POPGUN / SHIV (+20% SPD)` + `[F / V / MMB] QUICK-SHIV`) so players immediately see they can melee and knife-sprint with full ammo.

* **Phase 1 Verification:** `npx tsc --noEmit` passes cleanly after all 4 parallel agents complete.

---

## Phase 2 — Master Loop: Safe Checkpoints, All-Border Trickle & 18-Perk World Wiring

* **Owned Files:** `src/game/GameApp.ts`, `src/engine/audio/AudioSynth.ts`
* **Tasks:**
  1. **Fix Between-Wave Breather & Save Run Checkpoints (`GameApp.ts`):**
     * When the final bot of a wave dies (`bots.length === 0 && waveSpawnedCount >= waveTotalToSpawn`):
       * Clear any stray enemy orbs/waves immediately so the player cannot take post-wave cheap hits.
       * Restore feathers (+1 on normal waves, full heal on Frenzy/Checkpoint waves) and refill Fizz/Focus.
       * **On Even Waves (`wave % 2 === 0`):** Save `checkpointState = { wave, activePerks: [...], weaponUpgrades: {...}, score }`, set `isAwaitingPerkPick = true`, deal **3 non-owned perks** from the 18-perk pool, and **WAIT**—do NOT call `startWave(wave + 1)` until `selectPerk()` is chosen, then start a `1.5s` `waveStartGraceTimer` before the first border bird spawns!
     * Wire `retryFromCheckpoint()` on `[R]` / Primary Death Button to restore `checkpointState` and start cleanly at `checkpointState.wave + 1`.
  2. **All-Around Outer Perimeter Trickle Spawner (`GameApp.ts`):**
     * Remove instant `spawnPack(6)` wave dumps, `12m–34m` close-range preferences, and `sideOrRearBonus`.
     * Implement `updateWaveTrickleSpawner(worldDt)`: spawn **1 bird every `0.85s`** (scaling gently in high waves up to `getWaveMaxConcurrent()`), cycling evenly across **North, East, South, and West `perimeterGates`** (`>= 34m` from player) so birds enter exclusively from the outer borders of the city and march inward visibly.
  3. **Wire All 18 Perk World Interactions (`GameApp.ts` + `AudioSynth.ts`):**
     * Connect *Shrapnel Vintage* 3-cork radial bursts, *Tavern Jackpot* 2-cork homing splits + stun ring, *Sonic Uncork Parry* wide multi-orb explosive reflection, *Throwing Toothpicks* ranged javelin spawn when `onToothpickStab` hits 0 melee targets, *Vampiric Aperitivo* 3-kill feather heal/overheal, *Meteor Dive-Bomb* radial upward bot launch, *Breadcrumb Decoy* taunting baguette mesh + `2.2s` cooler explosion, *Contagious Carbonation* chain explosions, *Fizz-Orb Vortex* `2.0s` pull field, and *Keg Delivery* mini-cooler drops.

---

## Phase 3 — Build Audit & Automated Playwright E2E Verification

* **Owned Files:** `e2e/tiers/tier1-combat.mjs`, `e2e/tiers/tier1-map-bots-hud.mjs`, `e2e/tiers/tier4-scenarios.mjs`
* **Tasks:**
  1. Verify via automated Playwright E2E tests:
     * Clearing Wave 2 enters `isIntermission: true` with `bots.length === 0`—zero enemies spawn until `[1]`/`[2]`/`[3]` selects a skill, and Checkpoint Wave 2 is saved.
     * Dying on Wave 3+ allows `retryFromCheckpoint()` to resume at Wave 3 with the Wave 2 perk still active.
     * Wave spawns originate at outer perimeter gates (`distanceFromCenter >= 40m` or `distanceFromPlayer >= 30m`) via trickle rather than instant close rear packs.
     * Pressing `KeyQ` swaps to `'shiv'` stance (+20% move speed) and `KeyF` / `KeyV` fires Quick-Shiv while `fizzPressure === 100`.
  2. Run `npm run build` and `node e2e/run.mjs` — 100% green.
