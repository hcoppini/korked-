# Plan 4: Elaborate Trash Wardrobe (Weapon Skins + Wing Bling)

## Goal
Upgrade the Trash Wardrobe from 3 basic bottle color tints (`rosso`, `oro`, `verde`) into a funny, rewarding trash-craft cosmetic system with distinct weapon variants and first-person wing accessories.

## Owned Files
- `src/game/types/CombatTypes.ts` (expand `WardrobeFinish` / wardrobe item types)
- `src/game/config/GameConfig.ts` (wardrobe catalog/metadata)
- `src/game/combat/WeaponViewmodel.ts` (trash-craft weapon meshes/materials + wing accessory slot)
- `src/game/ui/HUD.ts` (wardrobe drawer UI tabs & equip state)

> **Sequence Note:** Run **after Plan 3** so weapon skins and wing accessories attach directly to the new single-wing `WeaponViewmodel.ts` rig.

## Execution Steps

### 1. Expand Wardrobe Data Model (`CombatTypes.ts`, `GameConfig.ts`)
- Replace/extend `WardrobeFinish` to support 3 cosmetic categories:
  - **Popgun Variants:** e.g., Classic Glass Bottle, Crushed Soda Can (dented aluminum + pull-tab sight), Taped Street Bottle (duct-tape wraps), Fancy Champagne Cork-Cannon (foil neck + wire cage).
  - **Toothpick / Shiv Variants:** e.g., Classic Toothpick, Rusty Tin-Can Shiv, Pretzel-Stick Shiv, Bent Fork Prong.
  - **Wing Bling (on the visible weapon-holding wing):** e.g., None, Bottle-Cap Ring, Rubber-Band Bracelet, Bread-Crust Charm, Foil Cuff.

### 2. Visual Variants in First-Person (`WeaponViewmodel.ts`)
- Build lightweight, clean procedural geometry/materials for each Popgun, Shiv, and Wing Bling option.
- Ensure switching items in the wardrobe immediately updates the first-person viewmodel without leaking Three.js geometries/materials.

### 3. Wardrobe Drawer UI (`HUD.ts`)
- Organize `wardrobe-drawer` into clean tabs/sections (**Popgun**, **Shiv**, **Wing Bling**) with clear selected/equipped states.
- Persist selected loadout cleanly (e.g. `localStorage`) and keep unlock hooks clean for future Poki/CrazyGames coin or rewarded-ad integration.

## Verification
- Run `npm run build` to confirm zero TypeScript/build errors.
- Open the Trash Wardrobe in-game, equip items across all 3 categories, and confirm each variant renders cleanly on the one-wing viewmodel in first-person.
