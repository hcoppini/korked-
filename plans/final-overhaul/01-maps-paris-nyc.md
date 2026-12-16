# Plan 01 — Paris & NYC Architectural Overhaul

## Objective
Eliminate uncanny, unplayable map geometry in **Paris** and **New York City** so every building follows believable architectural logic, passages have clean player clearance, and zero props float in mid-air.

## Exclusively Owned Files
- `src/game/world/ParisMapBlueprint.ts`
- `src/game/world/ParisPrefabs.ts`
- `src/game/world/NewYorkMapBlueprint.ts`
- `src/game/world/AlleyLevel.ts` *(ONLY Paris/NYC building, ladder, stair, billboard, sign, and bell placement logic — do NOT edit combat, boss, or player systems)*

## Technical Requirements

### 1. Paris Architectural & Layout Cleanup
- **Ladder Placement Rules (Zero Uncanny Ladders):**
  - Enforce **at most 1 ladder per building block**, placed strictly on blank stone/brick side-walls or dedicated service/fire-escape shafts.
  - **Hard ban:** No ladder may intersect, overlap, or pass in front of any window mesh, balcony railing, or doorway.
  - Ensure the top of every ladder terminates cleanly onto a walkable roof terrace or balcony landing with clear exit space (no railing blocking the top).
- **Stairways & Passages (Zero Crammed/Blocked Paths):**
  - Audit all `STAIR_N / S / E / W` placements and adjacent walls/props.
  - Enforce minimum navigable clearance of **≥ 2.5m width** and **≥ 2.6m headroom** on all alleys, stair approaches, and bistro walkways so the player never gets wedged or blocked.
  - Remove redundant/awkward stairs that dead-end into walls or choke main streets.
- **Realistic Haussmann Paris Logic:**
  - Align building facades into cohesive Parisian blocks (ground-floor storefronts/arcades, middle-floor cream limestone with aligned wrought-iron balconies, zinc mansard roofs).
  - Keep boulevards open with clear sightlines and intentional flank alleys rather than random pillar/stair clutter.

### 2. New York City (NYC) Prop & Architecture Polish
- **Zero Floating Props:**
  - Audit all `bronze_bell`, `guild_sign`, billboard, neon sign, water tower, and HVAC placements in `NewYorkMapBlueprint.ts` and `AlleyLevel.ts`.
  - Remove any misplaced/floating bells on NYC rooftops (or anchor them strictly to a real supporting frame/tower).
  - Every billboard and neon sign must have visible structural steel struts/brackets physically connected to a roof parapet or building facade.
- **Rooftop Navigation:**
  - Verify skybridges, steam vents, and rooftop ledges align flush with building edges with zero floating gaps or clipping collisions.

## Verification Checklist
1. Run `npm run build` — must pass with 0 TypeScript/Vite errors.
2. Add or run a quick geometry/placement audit (e.g., logging/asserting in a small verification script or check) confirming:
   - No Paris building has >1 ladder and no ladder bounding box intersects any window/door bounding box.
   - No NYC billboard, sign, or bell has an unsupported floating Y-offset.
   - All stair tiles have open entry and exit tiles.

---

## Copy-Paste Prompt for Instance 1

```text
You are Instance 1 working in parallel on the Dove / CORKED project.
Read `plans/final-overhaul/00-shared-contracts-and-runbook.md` and `plans/final-overhaul/01-maps-paris-nyc.md`.

STRICT FILE OWNERSHIP: Only edit `src/game/world/ParisMapBlueprint.ts`, `src/game/world/ParisPrefabs.ts`, `src/game/world/NewYorkMapBlueprint.ts`, and the Paris/NYC layout & prop placement sections of `src/game/world/AlleyLevel.ts`. Do NOT touch combat, boss, HUD, or multiplayer files.

Your task:
1. Audit `ParisMapBlueprint.ts`, `ParisPrefabs.ts`, and `AlleyLevel.ts` for Paris:
   - Fix all irrational ladders: max 1 ladder per building, strictly on blank side-walls/service shafts, NEVER intersecting windows, doors, or railings, with clean top landings.
   - Fix crammed/blocked stairways and alleys: ensure ≥ 2.5m navigable width and unobstructed entry/exit on every stair.
   - Refine Haussmann building cohesion (storefronts, aligned limestone facades/balconies, mansard roofs, believable Parisian street grid).
2. Audit `NewYorkMapBlueprint.ts` and `AlleyLevel.ts` for NYC:
   - Eliminate all floating bells, floating billboards, and awkward signs.
   - Attach every billboard/sign to a roof parapet or facade with visible structural support struts/brackets.
3. Verify with `npm run build` and summarize every architectural/prop fix you made.
```
