# Plan 2 — Paris Gold-Standard Arena Template & Authentic Pigeon Roster

> **Instance:** 2 of 4 (Wave 1 — runs in parallel with Plans 1 and 3)
> **Workspace:** `C:\Users\heito\Desktop\dove`
> **Stack:** Three.js + TypeScript + Vite

## Objective
Turn **World 1 (Paris)** into a 10/10 gold-standard arena template—tighter scale, constant action, dual-playstyle layout (movement-demon outer circuit + tactical inner cover pockets), unmistakable Parisian identity—and replace red/blue placeholder pigeons with authentic gray plaza pigeons and crisp white v2 shotgunners.

---

## Strict File Ownership
**ONLY edit these files** (do NOT edit any files owned by Plans 1, 3, or 4):
- `src/game/world/ParisMapBlueprint.ts`
- `src/game/world/AlleyTextures.ts`
- `src/game/entities/Bot.ts`
- `src/game/types/WorldTypes.ts`

*(Read `AlleyLevel.ts`, `VeniceMapBlueprint.ts`, and `GameConfig.ts` for reference, but do NOT modify them.)*

---

## Detailed Implementation Plan

### 1. Shrink & Rebuild Paris as the Concentric Dual-Playstyle Template
**Files:** `src/game/world/ParisMapBlueprint.ts`, `src/game/types/WorldTypes.ts`

1. **Tighter Arena Footprint (~25–35% smaller):**
   - Currently `PARIS_MAP_BLUEPRINT` is a `19x19` grid (`tileSize: 4`, `halfSize: 38` → 76m × 76m) with a 3-tile-wide (12m) central `METRO_PIT` that creates huge empty zones.
   - Tighten Paris to a **compact, high-action grid** (e.g., `gridSize: 15`, `tileSize: 3.6`, `halfSize: 27` → ~54m × 54m, or `15x15` with `tileSize: 4`, `halfSize: 30` with tighter perimeter framing). Update `gridToWorldX` / `gridToWorldZ` accordingly so center `(7, 7)` maps to `(0, 0)`.
2. **Concentric Dual-Playstyle Layout:**
   - **Outer Ring (The Circuit — Movement Demons):**
     * A continuous, unobstructed perimeter loop around the plaza.
     * Smooth elevation changes via `STAIR_N/S/E/W` (rendered as smooth ramps by Plan 1), jumpable 1–2 tile canal/Seine channels, and well-placed `MARKET_AWNING` bounce-lines so high-speed players can chain momentum nonstop without dead ends.
   - **Inner / Mid-Ring (Cover Pockets — Tactical Players):**
     * Deliberate hard/soft cover clusters (`CREPE_CART`, café bistro terraces, stone balustrades, `WELLHEAD`/fountain centerpiece, and `LOGGIA_BALCONY` archways) with clean peek angles and partial sightline breaks so methodical players can hold positions and bait flocks without being exposed 360°.
   - **3–4 Radial Cut-Through Lanes:**
     * Clean sightlines linking the inner cover pockets directly to the outer circuit so players can seamlessly switch between kiting the loop and ducking into cover.
3. **Export Reusable Template Metadata (`WorldTypes.ts`, `ParisMapBlueprint.ts`):**
   - Add optional metadata fields to `WorldGridBlueprint` in `WorldTypes.ts` (all optional so existing `VeniceMapBlueprint` and `CathedralMapBlueprint` keep compiling without edits!):
     * `landmark?: { name: string; position: { x: number; y: number; z: number }; flyInStart: { x: number; y: number; z: number }; flyInLookAt: { x: number; y: number; z: number } }`
     * `templateMetrics?: { innerCoverRadius: number; outerCircuitRadius: number; jumpableChannelWidth: number }`
   - Populate `landmark` on `PARIS_MAP_BLUEPRINT` pointing at the Eiffel Tower / Montmartre skyline so Instance 4's Intro Fly-In camera can read it directly.

---

### 2. Unmistakable Paris Visual Identity
**Files:** `src/game/world/ParisMapBlueprint.ts`, `src/game/world/AlleyTextures.ts`

1. **Parisian Architectural Textures (`AlleyTextures.ts`):**
   - Add/upgrade procedural canvas textures for Paris:
     * **Haussmann Cream Limestone Facades** with subtle carved stonework, tall French shuttered windows, and crisp **wrought-iron balcony railings**.
     * **Slate Mansard Roofs** with dormer window accents.
     * **Parisian Café Bistro Trim** (classic deep red & forest green striped awning textures + gold bistro lettering).
     * **Smooth Ramp Step-Line Texture** (subtle painted/beveled step lines on a flat UV plane so smooth ramps still read cleanly as walkways/steps).
     * **Parisian Cobblestone** (warm gray-taupe fan/grid paving).
2. **Iconic Skyline & Street-Level Landmarks (`ParisMapBlueprint.ts`):**
   - Export a clean builder helper `createParisLandmarkGroup(): THREE.Group` from `ParisMapBlueprint.ts` (so Instance 4 / `GameApp.ts` can mount it cleanly into the Paris scene with one call, without needing to edit `AlleyLevel.ts`):
     * **Towering Eiffel Tower Silhouette** positioned outside the playable perimeter on the horizon (clean low-poly lattice tiers + spire + warm evening glow) so the player recognizes Paris in under 0.5 seconds.
     * **Parisian Street Props:** Classic dark-green Morris/Wallace-style streetlamps, bistro awning trim, and Seine stone parapet accents.
   - Tune `PARIS_MAP_BLUEPRINT.atmosphere` for a rich, iconic Parisian golden-hour / sunset-twilight mood (warm rose-gold sky, soft lavender-amber fog, crisp sun contrast) instead of flat muddy brown.

---

### 3. Authentic Plaza Pigeons & White v2 Shotgunners
**Files:** `src/game/entities/Bot.ts`

1. **Basic Pigeons → Authentic Gray Plaza Pigeons:**
   - Replace the bright red/blue placeholder body colors on basic bots (`runner` / basic flock) with authentic **urban plaza pigeon plumage**:
     * Slate-gray body (`#7c8590` / `#68717c`),
     * Darker charcoal wingtips & tail band (`#2f353d`),
     * Subtle **white wing smears / speckles** (`#e5e7eb`) and a faint iridescent emerald/violet neck sheen (`#3f7d6b` / `#6b4c7a`),
     * Distinct orange-yellow eyes and pale beak cere so they have personality up close.
2. **Shotgunner Pigeons → Crisp White v2 Doves/Pigeons:**
   - Style the shotgunner/lobber/spread-shot archetype as **crisp bright white pigeons** (`#f4f6f8` body, `#dfe4ea` wing shading, subtle warm-gold/red accent band) matching the v2 look.
   - This gives instant visual readability in combat: dangerous shotgunners immediately pop out against the gray plaza flock.
3. **Tighter Combat Pressure (`Bot.ts`):**
   - Increase base engagement responsiveness and reduce idle hesitation/wandering delays so waves feel energetic and threatening rather than empty and passive.
   - Keep `Bot` health/hitbox/damage APIs 100% backward-compatible with `ProjectileTarget`.

---

## Interface Contract for Instance 4 (`GameApp.ts`)
Please keep these exports clean and documented in your final summary:
- `PARIS_MAP_BLUEPRINT.landmark` (`flyInStart`, `flyInLookAt`, `position`) for the Paris Intro Fly-In camera.
- `createParisLandmarkGroup(): THREE.Group` exported from `src/game/world/ParisMapBlueprint.ts` for mounting the Eiffel Tower skyline + Parisian backdrop.

---

## Verification Checklist
1. `npm run build` — **0 TypeScript errors, 0 Vite build errors.**
2. `node e2e/run.mjs` — confirm `tier1-map-bots-hud.mjs` and `tier1-combat.mjs` pass.
3. Confirm in code review:
   - `VeniceMapBlueprint.ts` and `CathedralMapBlueprint.ts` still compile untouched.
   - Paris has both an unobstructed outer circuit and inner cover pockets.
   - Basic pigeons are gray with white smears; shotgunners are crisp white.
