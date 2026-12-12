# Plan 3: One-Wing Weapon Grip & Boss Intro Cutscenes

## Goal
Ground the first-person camera by replacing the two floating wings with one visible wing physically holding the weapon, and add short, punchy boss entrance cutscenes.

## Owned Files
- `src/game/combat/WeaponViewmodel.ts`
- `src/game/entities/BossBot.ts`
- `src/game/GameApp.ts` (strictly boss intro cutscene camera/state machine)
- `src/game/ui/HUD.ts` (strictly boss intro title slam overlay)

> **Boundary Note:** Run this **before Plan 4** (or coordinate on `WeaponViewmodel.ts`), since Plan 4 attaches trash-craft skins and wing bling onto the new one-wing rig. Do NOT modify map files (Plan 1) or standard `Bot.ts` visuals (Plan 2).

## Execution Steps

### 1. Single-Wing Viewmodel (`WeaponViewmodel.ts`)
- Remove the dual floating wing groups (`leftWingGroup` and `rightWingGroup`).
- Build **one visible wing** anchored naturally from the bottom-right/side that **physically grips/cradles** the active weapon (popgun bottle or toothpick shiv).
- Expose clean attachment/material hooks on the wing and weapon groups so future wardrobe skins/accessories (Plan 4) can attach cleanly.
- Drive recoil kick, cork reload, and toothpick melee swings directly through the wing's wrist/feather animations.

### 2. Short Boss Intro Cutscenes (`GameApp.ts`, `BossBot.ts`, `HUD.ts`)
- Trigger a **1.5–2.5 second skippable cutscene** (skip on click / `Space`) when a boss spawns:
  - Temporarily pause combat input / enemy attacks.
  - Smoothly whip/tilt the camera toward the sky or a world landmark perch.
  - Boss drops/swoops in with a heavy feather burst, landing shockwave, audio sting, and bold HUD title slam (`bossName` + `bossSubtitle`).
  - Snap camera smoothly back to player control as soon as the boss lands.
- **Boss-Dependent Flavor:**
  - *Venice:* Drops from high above the canal/campanile with a splash/gust.
  - *Paris:* Slams down onto a cafe awning/streetlamp.
  - *Cathedral:* Swoops down from the upper rafters/rose window.

## Verification
- Run `npm run build` to confirm zero TypeScript/build errors.
- Verify in-game:
  - Only one wing is visible in first-person, physically holding both the popgun and toothpick shiv with working fire/melee/reload animations.
  - Triggering a boss wave plays the 1.5–2.5s entrance cutscene (and skipping works cleanly) before returning full player control.
