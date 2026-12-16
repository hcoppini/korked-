# Final Overhaul — Shared Contracts & Parallel Runbook

This folder contains **4 independent, zero-overlap plans** designed to run simultaneously on 4 separate agent instances.

## File Ownership Matrix (Zero Merge Conflicts)

| Instance | Plan File | Exclusively Owned Files |
| :--- | :--- | :--- |
| **Instance 1** | `01-maps-paris-nyc.md` | `src/game/world/ParisMapBlueprint.ts`, `src/game/world/ParisPrefabs.ts`, `src/game/world/NewYorkMapBlueprint.ts`, `src/game/world/AlleyLevel.ts` |
| **Instance 2** | `02-bosses-arena-and-drops.md` | `src/game/entities/BossBot.ts`, `src/game/vfx/ParticleSystem.ts`, `src/game/world/BossArenaEffects.ts` *(new)*, `src/game/combat/BossDropAbilities.ts` *(new)* |
| **Instance 3** | `03-combat-hp-rebound-weapon-wheel.md` | `src/game/types/CombatTypes.ts`, `src/game/entities/Bot.ts`, `src/game/entities/CorkProjectile.ts`, `src/game/entities/Player.ts`, `src/game/ui/HUD.ts`, `src/game/GameApp.ts` |
| **Instance 4** | `04-viewmodel-cosmetics-multiplayer.md` | `src/game/combat/WeaponViewmodel.ts`, `src/shared/MultiplayerTypes.ts`, `server/MatchEngine.ts`, `server/RoomManager.ts`, `src/game/multiplayer/MultiplayerClient.ts`, `src/game/multiplayer/MultiplayerController.ts`, `src/game/multiplayer/RemotePlayer.ts`, `src/game/ui/MultiplayerUI.ts` |

> **Tip:** Even though file ownership is 100% disjoint, running each instance in its own `git worktree` (or branch) guarantees `npm run build` checks stay isolated while Instance 3 updates `CombatTypes.ts`.

---

## Shared TypeScript Contracts (Agreed Across All 4 Instances)

All instances must adhere to these exact type names and shapes so the final merge compiles cleanly:

### 1. Expanded `WeaponSlot` & `CorkMode` (`src/game/types/CombatTypes.ts`)
```ts
export type WeaponSlot =
  | 'popgun'
  | 'scatter'      // New: Fizz Scattergun (short-range spread)
  | 'seltzer'      // New: Burst Seltzer (3-round high-velocity burst)
  | 'glacier'      // Boss 1 Drop: Freeze stun + shatter shards
  | 'prism'        // Boss 2 Drop: Crystal shots, +1 colored shard per rebound
  | 'archangel'    // Boss 3 Drop: OP Infinite-mode Divine Halo Cannon
  | 'shiv';

// Additional CorkMode entries:
// | 'scatter_pellet' | 'seltzer_burst' | 'prism_shard' | 'archangel_beam' | 'boss_ice_shard' | 'boss_prism_bolt' | 'boss_divine_lance'
```

### 2. Damage, Headshot & Weakpoint Contract (`src/game/types/CombatTypes.ts`)
```ts
export interface HitMeta {
  mode?: CorkMode;
  direction?: THREE.Vector3;
  isParried?: boolean;
  damage?: number;          // Calculated final damage (base * reboundMult * critMult)
  isHeadshot?: boolean;     // 2.0x multiplier on regular birds / MP players
  isWeakpoint?: boolean;    // 2.0x multiplier on boss weakpoints
  statusEffect?: 'freeze' | 'prism_mark' | 'divine_burn';
}

export interface DamageResult {
  killed: boolean;
  armorBroken: boolean;
  armorClanged?: boolean;
  damageDealt?: number;
  remainingHp?: number;
  maxHp?: number;
  isHeadshot?: boolean;
  isWeakpoint?: boolean;
  frozen?: boolean;
}
```

### 3. Rebound Damage Scaling Formula (Shared by SP & MP)
```ts
// Bounce 0 (direct): 1.0x | Bounce 1: 1.75x | Bounce 2: 2.5x | Bounce 3+: 3.5x (cap)
export function getReboundDamageMultiplier(bounceCount: number): number {
  if (bounceCount <= 0) return 1.0;
  if (bounceCount === 1) return 1.75;
  if (bounceCount === 2) return 2.5;
  return 3.5;
}
```

### 4. Pigeon Customization & Archangel Reward (`CombatTypes.ts` & `MultiplayerTypes.ts`)
```ts
export type PlumageId = 'street_grey' | 'ivory_dove' | 'paris_indigo' | 'nicobar_prism' | 'obsidian_crow';
export type HeadwearId = 'none' | 'beret' | 'crown' | 'broken_halo'; // broken_halo unlocked by beating Archangel

export interface MpWardrobeSync {
  popgun: string;
  shiv: string;
  wingBling: string;
  plumage?: PlumageId;
  headwear?: HeadwearId;
}
```

### 5. Boss Arena Effects Hook (`src/game/world/BossArenaEffects.ts`)
```ts
export type BossArenaMode = 'none' | 'ice_freeze' | 'nicobar_prism' | 'archangel_divine';

export interface IBossArenaEffects {
  setMode(mode: BossArenaMode, scene: THREE.Scene): void;
  update(dt: number, playerPos: THREE.Vector3): { groundFrictionMult: number; hazardDamage: number };
  dispose(): void;
}
```

---

## Final Integration Prompt (Run AFTER All 4 Instances Finish)

```text
All 4 parallel overhaul tracks (Maps, Bosses/Arena, Combat/HP/WeaponWheel, and Viewmodel/Cosmetics/Multiplayer) have been implemented.
Read `plans/final-overhaul/00-shared-contracts-and-runbook.md` and perform the final integration pass:
1. Run `npm run build` and resolve any TypeScript mismatches between `CombatTypes.ts`, `BossArenaEffects.ts`, `BossDropAbilities.ts`, `WeaponViewmodel.ts`, `GameApp.ts`, and `MultiplayerTypes.ts`.
2. Wire `BossArenaEffects` into `GameApp.ts` so spawning Ice Pigeon triggers `'ice_freeze'`, Nicobar triggers `'nicobar_prism'`, Archangel triggers `'archangel_divine'`, and boss death clears it.
3. Wire `BossDropAbilities` into `CorkProjectile.ts` and `GameApp.ts` (Ice freeze stun + shatter, Prism +1 colored bullet per rebound, Archangel OP infinite-mode drop + `broken_halo` cosmetic unlock on Archangel kill).
4. Wire `MpWardrobeSync` (`plumage` & `headwear`) from local saved unlocks into `MultiplayerController.ts` and `RemotePlayer.ts`.
5. Run `npm run build` and `npx tsc --noEmit -p server/tsconfig.json` until both pass with zero errors.
```
