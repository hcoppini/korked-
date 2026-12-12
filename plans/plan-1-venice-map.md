# Plan 1: Venice Map, Borders, Collision & Texture Cleanup

## Goal
Make the Venice arena (`144×144`, `halfSize: 72.0`) rock-solid to playtest:
1. Keep the `halfSize: 72.0` map size and fill the land perimeter with real palazzo/house buildings (matching the previous map's enclosed feel).
2. Reduce elevated/walkable high ground from >25% down to ~10–15% of the playable area.
3. Eliminate all invisible walls by aligning boundaries with physical buildings and a diegetic canal edge bounce/updraft.
4. Eliminate wall phasing with 100% visual-to-collider parity (`arenaBoxes`).
5. Clean up noisy procedural textures so gameplay elements (pigeons, cork trails, enemy orbs) pop against the stone floor and walls.

## Owned Files
- `src/game/world/VeniceMapBlueprint.ts`
- `src/game/world/VenicePrefabs.ts`
- `src/game/world/AlleyLevel.ts`
- `src/game/world/AlleyTextures.ts`
- `src/game/entities/Player.ts` (strictly `integrateAndCollide` / boundary / canal updraft logic)

> **Boundary Note:** Do NOT modify `Bot.ts`, `BossBot.ts`, `WeaponViewmodel.ts`, or `HUD.ts` (those are owned by Plans 2–4).

## Execution Steps

### 1. Audit & Trim Venice Layout (`VeniceMapBlueprint.ts`)
- Keep `halfSize: 72.0`.
- Ring the playable land perimeter with solid palazzo/house blocks right up to the edge so the player physically collides with architecture instead of hitting an invisible box.
- Reduce walkable high ground (terraces, stairs, walkable roofs) to **10–15%** of the arena footprint:
  - Keep the central bridge + 2–3 clear, intentional flanking balconies/awnings.
  - Convert excess terraces/roofs into non-walkable backdrop buildings or open ground-level piazza space with clean sightlines and wall-bounce corridors.

### 2. Diegetic Canal & Perimeter Borders (`Player.ts`, `AlleyLevel.ts`)
- On the canal side(s), ensure a clear visible stone quay/balustrade marks the playable edge.
- Jumping into the canal triggers a crisp water splash + immediate updraft bounce back onto the piazza.
- Ensure `boundLimit` in `Player.integrateAndCollide` sits *behind* solid perimeter palazzo walls on land sides so players never hit an invisible forcefield.

### 3. Eliminate Wall Phasing (`AlleyLevel.ts`, `Player.ts`)
- Audit every player-height wall, arcade pillar, bridge parapet, stall, and prefab in `AlleyLevel.ts` / `VenicePrefabs.ts` so every solid visual mesh has a matching `arenaBox` collider (no visual-only walls at player height).
- Inspect `Player.integrateAndCollide` for thin-wall clipping during high-speed slides, bhops, or shiv lunges (check `stepUpHeight = 0.28`, `isFloor`, and `isLowProp` exclusions).
- Add a lightweight dev toggle (e.g., `F9` key) to render wireframe debug boxes for `arenaBoxes` so collision parity can be verified visually in-game.

### 4. De-Noise Textures (`AlleyTextures.ts`)
- Reduce high-frequency visual noise and contrast on ground cobblestones and plaster walls so the arena floor reads as calm, clean Venetian stone.
- Reserve saturated colors (terracotta, ochre, teal awnings, gold trim) for landmarks, bounce walls, and jump pads.

## Verification
- Run `npm run build` (and `npx tsc --noEmit` if available) to confirm zero TypeScript/build errors.
- Launch the game and run a manual or Playwright check walking/sliding into every Venice perimeter wall, bridge, and canal edge—confirming zero wall phasing and zero invisible walls.
