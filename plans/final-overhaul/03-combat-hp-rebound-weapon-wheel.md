# Plan 03 — DOOM-Style HP Bars, Rebound Scaling, Headshots & Slow-Mo Weapon Wheel

## Objective
Shift core combat from 1-hit-kill to a punchy **DOOM-style health & rebound-scaling loop** with **headshot/weakpoint multipliers**, **expanded weapons**, and a **radial Weapon Wheel with single-player slow-motion**.

## Exclusively Owned Files
- `src/game/types/CombatTypes.ts`
- `src/game/entities/Bot.ts`
- `src/game/entities/CorkProjectile.ts`
- `src/game/entities/Player.ts`
- `src/game/ui/HUD.ts`
- `src/game/GameApp.ts`

## Technical Requirements

### 1. Shared Types Update (`src/game/types/CombatTypes.ts`)
Implement the exact shared contracts from `00-shared-contracts-and-runbook.md`:
- Expand `WeaponSlot` to include `'popgun' | 'scatter' | 'seltzer' | 'glacier' | 'prism' | 'archangel' | 'shiv'`.
- Expand `HitMeta` (`damage`, `isHeadshot`, `isWeakpoint`, `statusEffect`) and `DamageResult` (`damageDealt`, `remainingHp`, `maxHp`, `isHeadshot`, `isWeakpoint`, `frozen`).
- Export `getReboundDamageMultiplier(bounceCount: number)`.
- Add `PlumageId`, `HeadwearId`, and optional `plumage`/`headwear` fields to `WardrobeLoadout`.

### 2. Per-Bird Health Bars & Headshot Multipliers (`Bot.ts`, `CorkProjectile.ts`, `HUD.ts`)
- **Health Pool per Role (DOOM-style pacing):**
  - `runner`: `60 HP` (2 direct hits or 1 banked shot / 1 headshot)
  - `lobber`: `90 HP`
  - `sniper`: `75 HP`
  - `enforcer`: `160 HP` (plus armor)
- **World-Space / Screen-Projected HP Bars:**
  - Show a crisp, minimal health bar above damaged birds (hidden when full HP to avoid clutter; flashes white/red on damage; displays a blue frost overlay when frozen).
- **Headshot Detection:**
  - Tag each bot's head mesh/hitbox with `userData.isHeadshot = true` (or check hit height relative to bot head center).
  - Headshots deal **`2.0x` damage**, trigger a distinct crisp crit hitmarker + sound cue, and burst extra feathers.
- **Rebound Damage Scaling:**
  - Base Popgun direct hit = `35 dmg`.
  - Apply `getReboundDamageMultiplier(bounceCount)`:
    - 0 bounces (direct): `35 dmg` (`1.0x`)
    - 1 bounce: `61 dmg` (`1.75x`) — one-shots a Runner!
    - 2 bounces: `88 dmg` (`2.5x`)
    - 3+ bounces: `122 dmg` (`3.5x`)
  - Visual/audio escalation per bounce: projectile trail intensifies/changes color and bounce pitch climbs so players *feel* the power ramp.

### 3. New Weapons & Radial Weapon Wheel (`Player.ts`, `HUD.ts`, `GameApp.ts`)
- **New Weapons to Round Out the Arsenal:**
  - `scatter` (**Fizz Scattergun**): Fires 5–6 short-range bouncy pellets (`16 dmg` each, scales with rebounds). Great for close-quarters Paris alleys.
  - `seltzer` (**Burst Seltzer**): Fires a crisp 3-round high-velocity burst (`22 dmg` per bolt) for precision headshots.
  - Keep `popgun`, `glacier`, `prism`, `archangel` (unlocked on Archangel defeat), and `shiv` in the wheel.
- **Radial Weapon Wheel (`HUD.ts` + `GameApp.ts`):**
  - Hold **`Q`** or **`Tab`** to open a sleek radial weapon wheel centered on the reticle; move mouse toward a wedge and release to equip (also support instant `1–7` keys and mouse scroll).
  - **Single-Player Slow-Mo:** While the wheel is open in single-player, smoothly lerp `worldTimeScale` down to **`0.22x`** with a subtle vignette/desaturation pulse, and smoothly restore to `1.0x` on release.
  - **Multiplayer Safety:** When in multiplayer (`isMultiplayerActive`), the weapon wheel opens in **real-time (`1.0x` time scale)**—never slow down time in MP.
- **Hit Feedback & Damage Numbers:**
  - Add punchy reticle hitmarkers (white = normal, gold = headshot/weakpoint crit, cyan = banked rebound hit, red = kill) and optional crisp floating damage popups.

## Verification Checklist
1. `npm run build` passes with 0 errors.
2. Regular birds survive 1 direct body shot from Popgun, die to 1 banked rebound shot or 1 headshot, and show clean HP bars when damaged.
3. Holding `Q`/`Tab` opens the radial weapon wheel, slows time in SP, stays `1.0x` in MP, and switches weapons reliably.

---

## Copy-Paste Prompt for Instance 3

```text
You are Instance 3 working in parallel on the Dove / CORKED project.
Read `plans/final-overhaul/00-shared-contracts-and-runbook.md` and `plans/final-overhaul/03-combat-hp-rebound-weapon-wheel.md`.

STRICT FILE OWNERSHIP: Only edit `src/game/types/CombatTypes.ts`, `src/game/entities/Bot.ts`, `src/game/entities/CorkProjectile.ts`, `src/game/entities/Player.ts`, `src/game/ui/HUD.ts`, and `src/game/GameApp.ts`. Do NOT edit map blueprints, `BossBot.ts`, `WeaponViewmodel.ts`, or `server/*` / `multiplayer/*` files.

Your task:
1. Update `CombatTypes.ts` with the exact shared contracts from `00-shared-contracts-and-runbook.md` (`WeaponSlot`, `HitMeta`, `DamageResult`, `getReboundDamageMultiplier`, `PlumageId`, `HeadwearId`).
2. Implement DOOM-style per-bird HP bars in `Bot.ts` & `HUD.ts` (runner 60, sniper 75, lobber 90, enforcer 160), visible once damaged, plus freeze-state support.
3. Implement rebound damage scaling (`1.0x -> 1.75x -> 2.5x -> 3.5x`) and `2.0x` headshot / boss-weakpoint detection in `CorkProjectile.ts` & `Bot.ts`, with escalating bounce trail VFX, crit hitmarkers, and floating damage popups.
4. Add two new weapons (`scatter` Fizz Scattergun and `seltzer` Burst Seltzer) alongside `popgun`, `glacier`, `prism`, `archangel`, and `shiv`.
5. Replace/upgrade the weapon selector with a Radial Weapon Wheel (hold `Q` or `Tab`) that slows time to `0.22x` in single-player and stays `1.0x` real-time in multiplayer, while keeping `1–7` / scroll quick-swap working.
6. Run `npm run build` and verify zero TypeScript/build errors.
```
