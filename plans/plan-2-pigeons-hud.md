# Plan 2: Naked Color-Coded Pigeons & Birds-Left HUD Counter

## Goal
Strip visual clutter off basic enemy pigeons so combat readability is instant at high speed, and add clear wave progress tracking so waves never stall on hidden stragglers.

## Owned Files
- `src/game/entities/Bot.ts`
- `src/game/ui/HUD.ts` (strictly the wave/birds-remaining counter and straggler indicator)
- `src/game/GameApp.ts` (strictly passing remaining bird count/positions to HUD)

> **Boundary Note:** Do NOT modify map/world files (Plan 1), `WeaponViewmodel.ts` or `BossBot.ts` cutscenes (Plan 3), or the wardrobe drawer in `HUD.ts` (Plan 4).

## Execution Steps

### 1. Return Basic Pigeons to Naked, Color-Coded Silhouettes (`Bot.ts`)
- Remove the overcomplicated clothing and bolted-on props from standard enemy roles:
  - Remove Moka-pot armor on Enforcers.
  - Remove gondolier hats/vests/oars on Runners.
  - Remove caps/waistcoats/aprons/shakers on Lobbers.
  - Remove shoes/extra clutter on basic pigeons.
- Differentiate basic roles cleanly by **plumage color + body silhouette**:
  - **Basic:** Classic grey/slate pigeon with subtle iridescent neck ring.
  - **Runner:** Slightly sleeker/smaller pigeon with bright crimson/orange accent plumage so rushers read immediately.
  - **Lobber:** Distinct cool teal or amber-bellied pigeon.
  - **Enforcer (Heavy):** Make it a **very fat, round, chubby pigeon** (noticeably wider/rounder body scale and heavier waddle) instead of wearing armor.
- **Keep Sniper Distinctive:** Retain a sharp dark-navy/black silhouette, visible laser sight, and scope glint/monocle so snipers remain unmistakable across the arena.

### 2. Birds-Left Counter & Straggler Locator (`HUD.ts`, `GameApp.ts`)
- Add a crisp, unmistakable **`X LEFT`** bird counter on the HUD during active waves (kept updated as bots spawn and die).
- When **≤ 3 birds remain**, show subtle screen-edge directional pips (or a soft pulsing indicator) pointing toward the remaining birds so waves never stall on a straggler behind a building.

## Verification
- Run `npm run build` to confirm zero TypeScript/build errors.
- Start a wave in Venice and verify:
  - Every enemy role is distinguishable in <0.5s by color/fatness (and Sniper by silhouette/laser).
  - The `X LEFT` counter decrements accurately on each kill, and straggler indicators appear for the final ≤ 3 birds.
