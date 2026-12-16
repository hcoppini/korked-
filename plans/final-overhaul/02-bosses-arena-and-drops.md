# Plan 02 — Boss Redesigns, Arena Transformations & Boss Drops

## Objective
Turn every boss fight into a true spectacle with **faceted low-poly boss redesigns**, **full-map arena transformations**, **boss weakpoints**, and **signature boss weapon drops** (including an OP Archangel reward for infinite mode).

## Exclusively Owned Files
- `src/game/entities/BossBot.ts`
- `src/game/vfx/ParticleSystem.ts`
- `src/game/world/BossArenaEffects.ts` *(NEW — keeps `AlleyLevel.ts` conflict-free)*
- `src/game/combat/BossDropAbilities.ts` *(NEW — clean modular drop behaviors for integration)*

## Visual Reference
- **The Nicobar Concept Sheet:** `C:/Users/heito/.gemini/antigravity-cli/brain/f8618f32-1f2a-4b05-890a-9609feb2d77b/.user_uploaded/uploaded_media_1797446433820.jpg`
  - Faceted low-poly flat-shaded plumage, iridescent rainbow-teal/violet/gold neck hackles (spiky layered feathers), armored golden talons, faceted tail plumes, fierce amber eyes.

## Technical Requirements

### 1. Faceted Low-Poly Boss Redesigns (`BossBot.ts`)
Upgrade all 3 boss 3D procedural meshes to match the high-craft faceted low-poly art direction:
- **The Nicobar (World 2: Paris):**
  - Build faceted low-poly body & wing geometry (`flatShading: true` + vertex/iridescent color variation), layered spiky **Iridescent Neck Hackles**, **Armored Talons**, and **Faceted Tail Plumes**.
  - **Weakpoint:** Glowing iridescent **Chest Prism / Neck Hackle Core** (`userData.isWeakpoint = true`) taking `2.0x` crit damage with distinct shatter sparks.
- **Ice Pigeon / Glacier Sovereign (World 1: Venice):**
  - Faceted crystalline ice-armored pigeon with translucent frost crest, jagged ice wingtips, and glowing cyan core.
  - **Weakpoint:** Exposed **Frozen Heart Core** (`userData.isWeakpoint = true`).
- **The Archangel (World 3: NYC):**
  - Majestic faceted white-and-gold seraphic pigeon with layered articulated wing blades and a rotating **Cracked Golden Halo** above its head.
  - **Weakpoint:** The **Cracked Halo / Radiant Chest Crest** (`userData.isWeakpoint = true`).

### 2. Full-Map Boss Arena Transformations (`src/game/world/BossArenaEffects.ts`)
Implement `BossArenaEffects` matching `IBossArenaEffects` in `00-shared-contracts-and-runbook.md`:
- **`'ice_freeze'` (Ice Pigeon):**
  - Freezes the entire map: shifts fog/lighting to arctic blue, spawns frost-sheet overlays & rising ice-crystal pillars around the arena, lowers ground friction (`groundFrictionMult = 0.35`) for an ice-rink feel, and periodically drops telegraphed falling icicle hazards.
  - Boss attacks: Freezing shard volleys + frost-nova ring that slows/chills on hit.
- **`'nicobar_prism'` (The Nicobar):**
  - Shifts sky/lighting to a twilight prismatic sheen, erupts glowing floating crystal prism pylons around rooftops that reflect light beams.
  - Boss attacks: Prismatic crystal barrages that **ricochet off walls/pylons** and fan out into multi-colored bolts.
- **`'archangel_divine'` (The Archangel):**
  - Shifts sky to dramatic golden-storm rays with descending vertical light pillars (telegraphed orbital beams).
  - Boss attacks: Sweeping golden divine lances + spinning halo chakrams.

### 3. Signature Boss Weapon Drop Behaviors (`src/game/combat/BossDropAbilities.ts`)
Create clean, self-contained helper modules for the 3 boss drops:
- **Glacier / Ice Bottle (`glacier`):**
  - Hits apply a **Freeze Stun** (`1.8s` frozen solid in a translucent ice-block mesh spawned via `ParticleSystem`, halting movement/attacks).
  - Killing a frozen bird shatters it into **4–5 radial AoE ice shards** that damage and chill nearby birds.
- **Nicobar Prism Bottle (`prism`):**
  - Fires crystalline prism bolts.
  - **Core mechanic:** Every wall rebound spawns **+1 additional colorful crystal shard** (cycling rainbow hues: cyan, magenta, gold, emerald) fanned slightly from the reflection vector (capped at e.g. 6 spawned shards per shot to protect FPS).
- **Archangel Drop (`archangel` — OP Infinite Mode Reward):**
  - Fires a piercing **Divine Halo Beam / Auto-Ricocheting Golden Chakram** that deals massive damage, chains/ricochets toward nearby birds automatically, and detonates a golden shockwave on kill.
  - Defeating the Archangel also emits a clear unlock flag/callback for the **`broken_halo`** multiplayer headwear cosmetic.

## Verification Checklist
1. `npm run build` passes cleanly.
2. All 3 boss meshes have distinct faceted silhouettes, animated wings/hackles, and tagged `userData.isWeakpoint = true` hitboxes.
3. `BossArenaEffects` cleanly toggles on/off and disposes all geometries/materials with zero leaks.

---

## Copy-Paste Prompt for Instance 2

```text
You are Instance 2 working in parallel on the Dove / CORKED project.
Read `plans/final-overhaul/00-shared-contracts-and-runbook.md` and `plans/final-overhaul/02-bosses-arena-and-drops.md`.
Also inspect the Nicobar concept art image at:
`C:/Users/heito/.gemini/antigravity-cli/brain/f8618f32-1f2a-4b05-890a-9609feb2d77b/.user_uploaded/uploaded_media_1797446433820.jpg`

STRICT FILE OWNERSHIP: Only edit `src/game/entities/BossBot.ts` and `src/game/vfx/ParticleSystem.ts`, and create `src/game/world/BossArenaEffects.ts` and `src/game/combat/BossDropAbilities.ts`. Do NOT edit `AlleyLevel.ts`, `GameApp.ts`, `CombatTypes.ts`, `HUD.ts`, or multiplayer files.

Your task:
1. Redesign all 3 boss models in `BossBot.ts` in the faceted low-poly style of the Nicobar concept sheet (flat-shaded faceted plumage, iridescent spiky neck hackles, armored talons, faceted tail plumes for Nicobar; crystalline frost-armored Ice Pigeon; seraphic gold-and-white Archangel with rotating cracked halo).
2. Add explicit `userData.isWeakpoint = true` hitboxes on each boss (2.0x crit targets) and upgrade each boss's attack patterns (Ice freezing projectiles/nova, Nicobar ricocheting prism barrages, Archangel divine lances/chakrams).
3. Build `src/game/world/BossArenaEffects.ts` implementing `IBossArenaEffects` so Ice Pigeon freezes the entire map (ice rink friction + frost pillars + icicle hazards), Nicobar spawns prismatic crystal pylons & lighting shift, and Archangel triggers golden sky beams.
4. Build `src/game/combat/BossDropAbilities.ts` and matching VFX in `ParticleSystem.ts`:
   - Ice Bottle: 1.8s freeze-block stun + AoE ice shard shatter on kill.
   - Nicobar Prism: crystal shots where every rebound spawns +1 colorful prism shard projectile.
   - Archangel Drop: OP infinite-mode divine piercing/auto-ricochet weapon + `broken_halo` unlock helper.
5. Run `npm run build` and verify zero errors.
```
