# CORKED — Venice Redesign, European Worlds & Roguelite Boss Blueprint

> **Purpose:** Complete gameplay & technical implementation spec ready for phased execution (`phased-autopilot`).
> **Core North Star:** High-speed first-person pigeon parkour where **panic-kiting hordes into bottlenecks and triggering massive chain-reaction vaporizations** stays thrilling across a tight 3-World roguelite campaign—built cleanly for Browser Monetization (Rewarded-Ad Revive) and future Co-op / PvP Multiplayer.

---

## 1. Core Gameplay Overhaul Summary

| System | Current v4 Problem | New Target Design |
| :--- | :--- | :--- |
| **Map Layout & Scale** | `124m × 124m` blind-coded square with dead flat space, snagging stall corners, and random sign positions. | **`76m × 76m` Blueprint-Driven Arenas** built on a strict `4m` modular grid with **Figure-8 flow**, zero dead ends, and smooth `0m–2.2m` "butter walls" (all decorative balconies/shutters placed above `2.5m`). |
| **Sign-Spam vs. Kiting** | Infinite-refund stationary sign camping (`1,042` banks from one spot). | **3 Distinct Target Props:**<br>1. **Glass Chandeliers / Lanterns:** Massive shatter-jackpot + **15s broken cooldown** (forces map rotation).<br>2. **Wrought-Iron Guild Signs:** Clean angled ricochet mirrors.<br>3. **Bronze Bells:** Sonic knockback ring (punts crowds into canals/hazards). |
| **Wave Scaling** | Concurrent enemy cap freezes at `16` on Wave 5; Wave 20+ just spawns 100+ slow trickle birds. | **Tight 12-Wave Worlds (~8 min/World):** Fast waves (`30–45s`), scaling concurrent cap (`12 -> 28`), Wave 6 Mini-Boss Breed, Wave 12 World Boss Breed. |
| **Enemy Readability** | Static 4-bot loop forever; bosses are just slightly bigger regular bots. | **Common Flock = Street Rock Doves in Prop Gear** (Gondolier straw hats + oar-vaults, Plague-Mask snipers, Espresso-pot armor). **ALL Rare Pigeon Species = Exclusive Bosses.** |
| **Perk Bloat** | Uncapped stacking turns Wave 20 into passive auto-win soup. | **4 Active Perk Slots (Cap):** Once full, drafts let you **Swap** a slot or **Upgrade (Rank II Gold)** an owned perk. |
| **Boss Rewards** | None. | ***Metal Gear Rising* Option A — Swappable Boss Bottles (`[1]`, `[2]`, `[3]`):** Defeating a World Boss awards its **Elemental Bottle** as an active weapon slot for mid-fight weapon-swap combos. |
| **Death & Monetization** | Free checkpoint every 2 waves removes all tension and ad-revive value. | **True Roguelite Run + Ad-Reward Revive:** Permadeath run across 3 Worlds. Dying offers **1 "Second Uncork" Revive** via a clean `RewardedAdAdapter` (Poki/CrazyGames SDK ready; blasts nearby bots back + restores Feathers), then Fresh Run with meta-unlocks. Defeating a World Boss permanently unlocks its **World Shortcut Gondola/Metro** & PvP plumage skin. |
| **Multiplayer Readiness** | `RMB` slows global world clock (`0.24x`), impossible in Co-op/PvP; floating bottle has no wings. | **Personal Wing-Brake Hover:** `RMB` airborne flares wings to cut *personal* fall speed by `85%` without touching world time. Add **1st-Person Feathered Wings** + **3rd-Person Pigeon Rig** with readable states. |

---

## 2. The 3 European Pigeon-Capital Worlds (36 Waves Total)

Each World runs **12 fast waves** (`Waves 1–5` Escalation → `Wave 6` Rare Breed Mini-Boss → `Waves 7–11` Swarm + World Hazard → `Wave 12` Legendary Breed Boss + Boss Bottle Drop).

### World 1: VENICE — *Rialto Canal & Market* (Waves 1–12)
* **Palette & Surfaces (`512×512` `.webp` textures):** Sunlit Venetian terracotta, peeling ochre plaster over brick, dark grey *masegni* flagstones with **bright white Istrian stone canal-edge strips** (subconscious jump warning), herringbone brick market floor, shimmering emerald Grand Canal.
* **Figure-8 Arena Layout (`76m × 76m`):**
  * **Center Spine — Grand Canal (`12m` wide):** Knocking street doves into the water = instant **Canal Splash Kill**. Grounded bots *must* funnel over bridges, packing 15–25 chasers into tight killzones.
  * **Center Crossing — *Ponte di Rialto*:** Stepped white Istrian stone arch bridge with covered side arcades, central vaulted peak, and a **Murano Glass Chandelier** hung directly inside the main arch.
  * **North Crossing — Bobbing Gondola Chain:** Player-only parkour bounce shortcut across the water.
  * **South Crossing — Cargo Barge Footbridge:** Low crossing stocked with explosive Prosecco Kegs.
  * **West Bank — *Mercato di Rialto*:** Two clean lanes of flush market stalls with red/white striped bounce awnings leading up to a 2nd-floor Gothic loggia balcony.
  * **East Bank — *Calli* Labyrinth & Wellhead *Campo*:** Smooth `6m`-wide parallel plaster corridors engineered for multi-bounce pinball shots around 90° L-corners.
* **Wave 6 Mini-Boss — *The Jacobin ("Il Capo")*:** Huge white feathered mob-boss hood that blocks frontal shots; demands wall-bank shots behind its collar or aerial dive-bombs.
* **Wave 12 World Boss — *The Ice Pigeon*:**
  * **Phase 1:** Flash-freezes the Grand Canal into a **`2x`-speed low-friction ice highway** underneath Rialto Bridge; raises **angled Glacier Mirror Pillars** (bank Railgun corks off its own ice walls to hit its back weakspot!). Frost fans chill your bottle (halving passive Fizz regen until you land a melee kill or bank shot).
  * **Phase 2 (40% HP):** Slams and shatters canal ice plates back into freezing water hazards while summoning fodder packs for chain-shatter fuel.
  * **MGR Boss Bottle Drop (`[2]` Slot) — *Glacier Cuvée*:** Fires pressurized Cryo- bursts that flash-freeze clusters of birds/surfaces for `3.5s`. Quick-swap to `[1]` Popgun/Railgun or `Q` Shiv to **shatter frozen groups into ricocheting ice shrapnel**.

### World 2: PARIS — *Montmartre Bistro Plaza & Metro Rooftops* (Waves 13–24)
* **Palette & Hazards:** Golden-dusk Parisian Haussmann limestone, cobalt-blue zinc mansard rooftops, wrought-iron café terraces, Art Nouveau Metro Pit entrance (train wind-gust updrafts + knockback hazard), exploding Crêpe/Champagne carts.
* **Wave 18 Mini-Boss — *The English Pouter*:** Inflates an enormous pressurized chest; popping its chest at peak inhale triggers massive arena shockwaves.
* **Wave 24 World Boss — *The Nicobar* (or *Victoria Crowned*):** Iridescent stained-glass/prism plumage; refracts laser beams across café mirrors and splits into prism decoys until shattered via chandelier/bank angles.
* **MGR Boss Bottle Drop (`[3]` Slot) — *Prism / Royale Cuvée*:** Refracting triple-beam corks that chain-arc between carbonated targets.

### World 3 (Final Act): CATHEDRAL PLAZA — *Grand Duomo / Basilica Rooftops* (Waves 25–36)
* **Palette & Hazards:** Stormy sky parting into blinding golden sunbeams, black-and-white marble checkerboard plaza, gothic flying buttresses, giant swinging cathedral bells, bottomless rooftop drop-offs.
* **Wave 30 Mini-Boss — *Twin Roller / Tumbler Elites*:** Acrobat breeds that mid-air backflip out of direct crosshairs.
* **Wave 36 Final Boss — *The Archangel*:**
  * Dark bronze plumage, **radiant floating Halo**, and **6-wing Golden Light Extensions**.
  * **Holy Attacks:** Sweeping orbital pillars of divine light (jump/slide waves), spinning Golden Halo chakrams, and rapid golden spear volleys you **Toothpick-Parry** straight back into its Halo to force an aerial stagger.
  * **Victory Unlock:** **Archangel Plumage + Divine Bottle** for Endless / NG+ Heat & PvP flex.

---

## 3. Weapon Combo, Viewmodel & Perk Slot Spec

### A. Active Arsenal (`[1]`–`[3]` + `[Q]` / `[F]`)
* **`[1]` Classic Prosecco Popgun:** Crisp `LMB` Snap-Pops + `RMB` Charged Railgun (with **Wing-Brake Hover** when held mid-air).
* **`[2]` Glacier Cuvée *(Unlocked W1 Boss)*:** Shared or dedicated Frost-Fizz gauge; primes crowds for mass shatter combos.
* **`[3]` Prism Royale *(Unlocked W2 Boss)*:** High-refraction beam/prism launcher.
* **`[Q]` Shiv Stance (`+20%` Move Speed) & `[F / V / MMB]` Quick-Shiv:** Instant olive-toothpick slash & projectile parry at any ammo level.
* **1st-Person Pigeon Viewmodel:** Right feathered wing gripping the bottle neck; left wing popping the wire cage on reload, fanning open at screen edges during Wing-Glide, slapping orbs on Parry, and twirling the Toothpick in `Q` stance.

### B. 4-Slot Capped Perk System
* HUD displays **4 Perk Slots** cleanly at bottom/top corner.
* Drafts trigger after **Wave 3, Wave 6 (Mini-Boss guaranteed Rare/Upgrade), Wave 9** in each World.
* When `< 4` perks owned: pick 1 of 3 to fill a slot.
* When `4 / 4` slots full: cards allow **SWAP** (choose which of your 4 slots to replace) or **AWAKEN (Tier II Gold)** if rolling an upgrade to an equipped perk.

### C. Roguelite Loop & Rewarded-Ad Revive Architecture
* **Remove** free 2-wave checkpoints.
* **Death Flow (`PLUCKED` Screen):**
  1. **Primary CTA (Once per Run):** `WATCH AD FOR SECOND UNCORK [REVIVE]` (wired through `src/engine/ads/RewardedAdService.ts` supporting Poki / CrazyGames / AdSense H5 Games callbacks + local dev simulated 2s banner). On success: blasts a `10m` golden feather shockwave clearing immediate melee crowd, restores `3/3` Feathers + `100%` Fizz, and resumes the current wave.
  2. **Secondary CTA:** `FRESH RUN (WORLD 1)` — converts run score/boss kills into permanent **Breadcrumbs / Crowns** for unlocking World Shortcuts (start directly at Paris or Cathedral once beaten, minus earlier Boss Bottles unless earned) and cosmetic PvP plumage/bottles.

---

## 4. Phased Implementation Roadmap (Zero-Overlap Execution Plan)

> **Rule for Map Generation:** Never write raw freestyle `(x, y, z)` coordinates. Phase 1 defines a strict **2D Grid Map Matrix (`19 × 19` tiles at `4m` per tile = `76m × 76m`)** where every tile (`CANAL`, `RIALTO_BRIDGE`, `GONDOLA_PAD`, `MARKET_AWNING`, `CALLE_WALL`, `CAMPO_FLOOR`, `ARCH_CHANDELIER`) stamps tested, flush modular geometry and auto-registers colliders, smooth `0–2.2m` walls, and target hooks.

### Phase 1 — Venice Rialto Grid Blueprint, `.webp` Texture Pipeline & Shatter Targets
* **Scope:** Replace Rome square with the `76m × 76m` **Venice Rialto Figure-8 Arena**, procedural/WebP Venetian surface materials (Istrian white canal trim, *masegni* stone, brick/plaster, shimmering canal water), Canal Splash Kills, Gondola bounce pads, and 15s-cooldown shattering **Murano Chandeliers** + **Bridge Bells**.
* **Target Files:** `src/game/world/VeniceMapBlueprint.ts` *(new 2D grid matrix)*, `src/game/world/AlleyLevel.ts`, `src/game/world/AlleyTextures.ts`, `src/game/types/WorldTypes.ts`.
* **Verify:** Top-down orthographic map audit + `npm run build` + zero-snag perimeter/bridge walk test.

### Phase 2 — Multiplayer-Safe Wing-Brake, 1st-Person Pigeon Wings & 3rd-Person Flock Outfits
* **Scope:** Swap global `RMB` world slow-mo to multiplayer-safe **Personal Wing-Brake Hover**; add **1st-person pigeon wings** gripping/uncorking the bottle & twirling the toothpick in `WeaponViewmodel.ts`; update common flock `Bot.ts` to standard Street Rock Doves wearing distinct role props (Gondolier Hat, Plague Mask, Espresso Helmet).
* **Target Files:** `src/game/entities/Player.ts`, `src/game/combat/WeaponViewmodel.ts`, `src/game/entities/Bot.ts`, `src/game/config/GameConfig.ts`.
* **Verify:** `npx tsc --noEmit` + E2E movement/hover & viewmodel checks.

### Phase 3 — 12-Wave Pacing, 4-Slot Perk Cap (Swap/Awaken) & Rewarded-Ad Revive
* **Scope:** Retune wave spawner to punchy 12-wave Worlds with scaling concurrent caps (`12 -> 28`); replace infinite 2-wave checkpoints with **1-per-run Rewarded-Ad Revive (`RewardedAdService.ts`)**; implement the **4-Slot Perk HUD + Swap/Awaken Draft UI**.
* **Target Files:** `src/game/GameApp.ts`, `src/game/ui/HUD.ts`, `src/engine/ads/RewardedAdService.ts` *(new)*, `index.html`, `src/style.css`.
* **Verify:** Full 12-wave pacing simulation, 5th-perk Swap UI test, and Ad-Revive flow test.

### Phase 4 — Rare Pigeon Boss Framework, *Ice Pigeon* (W1 Boss) & Swappable *Glacier Cuvée* (`[2]`)
* **Scope:** Build modular Boss state machine + Boss HP bar; implement Wave 6 **Jacobin Mini-Boss** and Wave 12 **Ice Pigeon Boss** (Grand Canal freeze phase, angled Glacier Mirror ricochet pillars, Bottle-Chill mechanic); add `[1]`/`[2]` weapon-slot switching and the **Glacier Cuvée** freeze-shatter combo bottle.
* **Target Files:** `src/game/entities/BossBot.ts` *(new)*, `src/game/entities/CorkProjectile.ts`, `src/game/types/CombatTypes.ts`, `src/game/GameApp.ts`.
* **Verify:** Defeat Ice Pigeon -> canal freezes/shatters -> `[2]` Glacier Cuvée unlocks and shatters frozen packs.

### Phase 5 — World 2 (Paris), World 3 (Cathedral) & Final Boss (*The Archangel*)
* **Scope:** Add `ParisMapBlueprint.ts` + *Nicobar/Prism Boss* (`[3]` *Prism Royale* bottle) and `CathedralMapBlueprint.ts` + **The Archangel Final Boss** (Halo + 6 Golden Wing Extensions, orbital light beams, parriable golden spears, Halo chakrams) + World-Shortcut progression saves.
* **Target Files:** `src/game/world/ParisMapBlueprint.ts` *(new)*, `src/game/world/CathedralMapBlueprint.ts` *(new)*, `src/game/entities/BossBot.ts`, `src/game/GameApp.ts`.
* **Verify:** Full 3-World transition test + `npm run build && node e2e/run.mjs`.
