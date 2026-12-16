# Plan 04 — Viewmodel Overhaul, Cosmetics & Multiplayer Rework

## Objective
Upgrade the first-person **wing/hand & weapon models** to match the player pigeon, build a rewarding **pigeon customization system** (including the Archangel **Broken Halo** unlock), and rework **Multiplayer** from sloppy 1-hit-kill into a tight, skill-based HP + rebound arena shooter.

## Exclusively Owned Files
- `src/game/combat/WeaponViewmodel.ts`
- `src/shared/MultiplayerTypes.ts`
- `server/MatchEngine.ts`
- `server/RoomManager.ts`
- `src/game/multiplayer/MultiplayerClient.ts`
- `src/game/multiplayer/MultiplayerController.ts`
- `src/game/multiplayer/RemotePlayer.ts`
- `src/game/ui/MultiplayerUI.ts`

## Technical Requirements

### 1. First-Person Viewmodel & Boss Weapon Overhaul (`WeaponViewmodel.ts`)
- **Cohesive Pigeon Wing/Hand Model:**
  - Replace the sloppy primitive wing/hand geometry with a stylized, faceted low-poly pigeon wing/talon grip that **matches the player pigeon's plumage colorway** (`street_grey`, `ivory_dove`, `paris_indigo`, `nicobar_prism`, `obsidian_crow`), complete with layered primary feathers, articulated talon fingers gripping the bottle neck, and crisp recoil/reload/equip animations.
- **High-Craft Boss Drop & New Weapon Models:**
  - `glacier`: Frosted faceted crystal bottle encased in jagged ice shards with swirling cold mist/glowing cyan core.
  - `prism`: Iridescent multi-faceted crystal carafe inspired by The Nicobar's plumage, refracting rainbow specular highlights.
  - `archangel`: Ornate white-marble & brushed-gold reliquary cannon ringed by a miniature spinning **broken golden halo** around the barrel.
  - `scatter` & `seltzer`: Distinct silhouettes (double-barrel stubby magnum bottle for Scatter; sleek pressurized chrome siphon for Seltzer).
- **Cosmetic Bling Polish:**
  - Upgrade `wingBling` models (rings, cuffs, charms) so they wrap cleanly around the redesigned wing/wrist without clipping.

### 2. Pigeon Customization & Archangel Reward (`RemotePlayer.ts`, `MultiplayerUI.ts`, `MultiplayerTypes.ts`)
- Extend `MpWardrobeSync` with `plumage?: PlumageId` and `headwear?: HeadwearId` (matching `00-shared-contracts-and-runbook.md`).
- Render player customization visibly on every `RemotePlayer.ts` pigeon mesh:
  - **Plumage skins:** Street Grey, Ivory Dove, Paris Indigo, Nicobar Prism, Obsidian Crow.
  - **Headwear:** None, Parisian Beret, Street Crown, and **Broken Halo** (a floating, tilted, cracked golden halo with subtle glow—unlocked by defeating the Archangel in campaign; display locked state with "Defeat The Archangel" hint in the MP lobby customization drawer).
- Add a clean **Pigeon Customization** section directly inside `MultiplayerUI.ts` (lobby screen) so players can pick plumage, headwear, and weapon finishes before readying up.

### 3. Multiplayer Combat Rework (`server/MatchEngine.ts`, `MultiplayerController.ts`, `MultiplayerTypes.ts`)
- **Replace 1-in-the-Chamber Instant Death with HP + Rebound Arena Combat:**
  - Give every MP player **`100 HP`** (`hp` and `maxHp` synced in `MpPlayerInfo` and `MpPlayerTransform`).
  - Remove the frustrating forced 1-cork-only chamber lock; give players crisp, repeatable fire cadence + access to their equipped weapons (`popgun`, `scatter`, `seltzer`, `shiv` — keep OP `archangel` disabled in competitive MP for balance).
  - **Damage & Rebound Scaling (Authoritative on Server):**
    - `combat:hit` includes `weaponSlot`, `bounceCount`, `isHeadshot`, and `hitX/Y/Z`.
    - Server computes damage using the shared rebound multiplier (`1.0x / 1.75x / 2.5x / 3.5x`) and `2.0x` headshot multiplier, emits a new `combat:damage` event (for hitmarkers, floating damage, and enemy HP bar updates), and only triggers `combat:kill` when `hp <= 0`.
  - **Better Aim & Feel:**
    - Improve projectile velocity, client-side visual alignment from muzzle to crosshair ray, and fair cylinder + head sphere hitboxes on `RemotePlayer.ts` so shots actually land where you aim.
    - Add brief spawn protection (`1.5s`) and clear kill-feed tags (`HEADSHOT`, `BANK x2`, etc.).

## Verification Checklist
1. `npm run build` and `npx tsc --noEmit -p server/tsconfig.json` both pass with 0 errors.
2. `WeaponViewmodel.ts` supports all 7 `WeaponSlot` variants (`popgun`, `scatter`, `seltzer`, `glacier`, `prism`, `archangel`, `shiv`) with a matching faceted pigeon wing/talon grip.
3. Server `MatchEngine.ts` tracks `100 HP` per player, applies rebound + headshot damage scaling, and broadcasts `combat:damage` + `combat:kill` cleanly.

---

## Copy-Paste Prompt for Instance 4

```text
You are Instance 4 working in parallel on the Dove / CORKED project.
Read `plans/final-overhaul/00-shared-contracts-and-runbook.md` and `plans/final-overhaul/04-viewmodel-cosmetics-multiplayer.md`.

STRICT FILE OWNERSHIP: Only edit `src/game/combat/WeaponViewmodel.ts`, `src/shared/MultiplayerTypes.ts`, `server/MatchEngine.ts`, `server/RoomManager.ts`, `src/game/multiplayer/MultiplayerClient.ts`, `src/game/multiplayer/MultiplayerController.ts`, `src/game/multiplayer/RemotePlayer.ts`, and `src/game/ui/MultiplayerUI.ts`. Do NOT edit `GameApp.ts`, `CombatTypes.ts`, `Bot.ts`, `BossBot.ts`, or map blueprints.

Your task:
1. Overhaul `WeaponViewmodel.ts`:
   - Rebuild the first-person wing/hand model as a clean faceted low-poly pigeon wing & talon grip that matches the player's plumage colorway.
   - Build bespoke, high-craft models for `glacier` (jagged ice crystal bottle), `prism` (iridescent Nicobar crystal carafe), `archangel` (white-and-gold cannon with spinning broken halo), `scatter`, and `seltzer`.
   - Polish `wingBling` attachments so they fit cleanly on the new wing/wrist.
2. Add Pigeon Customization (`plumage` + `headwear` including the Archangel-unlocked `broken_halo`) across `MultiplayerTypes.ts`, `RemotePlayer.ts`, and `MultiplayerUI.ts` lobby UI.
3. Rework Multiplayer combat across `server/MatchEngine.ts`, `MultiplayerTypes.ts`, `MultiplayerClient.ts`, `MultiplayerController.ts`, and `RemotePlayer.ts`:
   - Replace 1-in-the-chamber instant-kill with `100 HP` per player, rebound damage scaling (`1.0x -> 1.75x -> 2.5x -> 3.5x`), `2.0x` headshots, `combat:damage` events, enemy HP bars on `RemotePlayer`, improved projectile aim/hitbox alignment, and `1.5s` spawn protection.
4. Verify with `npm run build` and `npx tsc --noEmit -p server/tsconfig.json`.
```
