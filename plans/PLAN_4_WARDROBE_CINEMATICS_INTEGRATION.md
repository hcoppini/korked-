# Plan 4 — Multiplayer-Ready Wardrobe Split, Premium Cinematics & Final Integration

> **Instance:** 4 of 4 (Wave 2 — run AFTER Plans 1, 2, and 3 have completed and passed `npm run build`)
> **Workspace:** `C:\Users\heito\Desktop\dove`
> **Stack:** Three.js + TypeScript + Vite

## Objective
Fix all first-person Trash Wardrobe clipping using a **multiplayer-ready two-layer model split**, replace the sloppy boss camera with a proper scripted intro, add the **Intro Fly-In** and **Anime World-Transition** cutscenes, and cleanly wire Plans 1, 2, and 3 together in `GameApp.ts`.

---

## Strict File Ownership
**ONLY edit these files** (only touch another file if fixing a trivial type mismatch from Plans 1–3):
- `src/game/combat/WeaponViewmodel.ts`
- `src/engine/renderer/Renderer.ts`
- `src/game/GameApp.ts`

*(First read the updated exports in `Player.ts`, `BotSteering.ts`, `AlleyLevel.ts`, `ParisMapBlueprint.ts`, `BossBot.ts`, `VeniceWater.ts`, `ParticleSystem.ts`, `HUD.ts`, and `AudioSynth.ts` so every hook matches the exact signatures from Plans 1–3.)*

---

## Detailed Implementation Plan

### 1. Multiplayer-Ready Two-Layer Trash Wardrobe Split
**Files:** `src/game/combat/WeaponViewmodel.ts`, `src/engine/renderer/Renderer.ts`, `src/game/GameApp.ts`

1. **Root Cause of Current Clipping:**
   - Wardrobe items (`wingBling`, bottle/shiv attachments, and body/wing geometry) are currently colliding with the champagne bottle / shiv viewmodel or poking into the bottom-left screen corner.
2. **Clean Two-Layer FPS Split (Future Multiplayer-Ready):**
   - **First-Person Viewmodel (`WeaponViewmodel.ts`):**
     * Keep the first-person viewmodel strictly clean: render the equipped `popgun` / `shiv` variant and clean FP hands/wings with **tight, non-clipping offsets**.
     * Remove or reposition any oversized `wingBling` / body meshes that clip into the bottle, shiv, or screen corners in first-person.
   - **Third-Person Player World Model (`WeaponViewmodel.ts` or helper method called by `GameApp.ts`):**
     * Build/expose a dedicated **3rd-Person Player Pigeon Rig** (`createPlayerWorldModel(loadout: WardrobeLoadout)`) that wears the player's full **Trash Wardrobe** (`popgun`, `shiv`, `wingBling`) cleanly on its body/wings.
     * During active first-person gameplay, hide the local player's 3rd-person world model from the local FP camera (using `.visible = false` or Three.js camera layers in `Renderer.ts`), while keeping the rig **100% ready to be rendered for remote players in future multiplayer**.
     * During **Intro Fly-In**, **World Transitions**, **Death Cam**, and **Title Diorama**, show the 3rd-person pigeon rig so the player actually sees and enjoys their Trash Wardrobe drip!

---

### 2. Premium Intro Fly-In Cutscene (2.5–3s, Skippable)
**Files:** `src/game/GameApp.ts`

1. **Sequence:**
   - When a run starts (or enters a new world), trigger a smooth **2.5–3.0s skippable fly-in** (pressing `Space`, `LMB`, or `Esc` skips immediately into gameplay):
     * Camera starts high near the city's signature landmark (reading `PARIS_MAP_BLUEPRINT.landmark` for Paris—swooping past the Eiffel Tower—with sensible fallbacks for Venice/Cathedral).
     * Smooth ease-in-out spline/lerp swoops down over the arena (letting the player read the Outer Circuit + Inner Cover layout) and lands behind/into the player's **3rd-person pigeon rig** (showing their Trash Wardrobe), then seamlessly snaps into first-person control.
   - Lock combat/damage during the fly-in so the player can never take unfair damage before control starts.

---

### 3. Proper Scripted Boss Intro & Environmental Freeze/Thaw Wiring
**Files:** `src/game/GameApp.ts`, `src/engine/renderer/Renderer.ts`

1. **Replace the Sloppy Upward Camera Yank:**
   - Remove the existing boss intro logic that aggressively forces the player's FP pitch upward.
   - Instead, when a boss spawns, run a **2.2–2.6s scripted camera pan/dolly** using `boss.getBossIntroTarget()` (`cameraPos` → `lookAt`) that cleanly frames the boss's actual arrival spot, plays `audioSynth.playBossArrivalFrost()`, and displays the Boss Name Card on `HUD`.
   - Smoothly lerp the camera back to the player's eyes and keep the HUD's **Boss Health Bar + Off-Screen Directional Indicator** active so the player always knows where the boss is.
2. **Environmental Freeze / Blizzard / Thaw (`GameApp.ts`, `Renderer.ts`):**
   - Wire `BossBot`'s `onEnvironmentShift(state, bossPos)` callback:
     * `'freeze'`: Smoothly lerp `Renderer` sky/fog/sun lighting toward an icy winter-blue palette, ramp `VeniceWater` `setFreezeAmount(1.0)`, and call `particles.setSnowIntensity(0.6)`.
     * `'blizzard'`: Intensify cold fog slightly, call `particles.setSnowIntensity(1.0)`, and play `audioSynth.playIceShatter()`.
     * `'thaw'`: Smoothly restore the active world's normal `atmosphere` colors, ramp `setFreezeAmount(0.0)`, and call `particles.setSnowIntensity(0)`.

---

### 4. Anime World-Transition Cutscene (~3s, Skippable)
**Files:** `src/game/GameApp.ts`

1. **Sequence (Between Worlds):**
   - When clearing a world's boss and transitioning to the next city, play a punchy, clippable ~3s sequence:
     * **Beat 1 (0.0–1.0s — Lock-In):** Close-up camera on the player's **3rd-person pigeon** (wearing their Trash Wardrobe). Swap/overlay sharp **anime-style determined eyes** + subtle radial speed-lines overlay.
     * **Beat 2 (1.0–2.0s — Launch):** Pigeon crouches, blasts off vertically/diagonally into the sky with a feather + fizz trail burst while the screen flashes/wipes into the next city's sky.
     * **Beat 3 (2.0–3.0s — Dramatic Landing):** Camera tracks the pigeon plummeting into the new arena, slamming down into a superhero landing shockwave + brief camera shake, then snaps straight into first-person control.

---

### 5. Final Integration of Plans 1, 2, and 3
**Files:** `src/game/GameApp.ts`

1. **Wire Plan 1 (Water & Movement):**
   - Track `lastPlayerHitTimeSec` on bots whenever hit by player corks, shiv, explosions, or bells.
   - In the water-hazard loop, check Plan 1's `shouldTriggerCanalDunk(...)`: only kill + award `CANAL DUNK` if recently knocked back by the player; otherwise safely hop/eject the bot back to `getNearestDryBankPoint(...)`.
2. **Wire Plan 2 (Paris Landmark & Tighter Waves):**
   - Mount `createParisLandmarkGroup()` when loading the `paris` world (and dispose it cleanly on world switch).
   - Ensure Paris wave spawn pacing uses the tighter arena bounds so action starts immediately.
3. **Wire Plan 3 (Boss HUD & Gold Proc Feedback):**
   - Update `hud.updateBossHud(...)` every frame while a boss is alive (including screen-space projection for the directional boss indicator).
   - Whenever a Rank 2 (Gold) perk procs in combat, trigger `particles.emitGoldProcBurst(...)`, `audioSynth.playGoldUpgradeProc()`, and `hud.showGoldProcFlash(perk.badge)`.

---

## Verification Checklist
1. `npm run build` — **0 TypeScript errors, 0 Vite build errors.**
2. `node e2e/run.mjs` — **Full E2E suite passes.**
3. Confirm in code review:
   - Zero first-person wardrobe clipping with all `popgun`, `shiv`, and `wingBling` combinations.
   - Intro Fly-In, Boss Intro, and Anime World Transition are all skippable and cleanly restore pointer-lock / player control.
   - Ice Pigeon freezes the sky/water/snow on arrival and thaws cleanly on death.
