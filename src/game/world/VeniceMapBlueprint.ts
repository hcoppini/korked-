import type {
  GridTileCode,
  WorldGridBlueprint,
  WorldPropPlacement,
} from '../types/WorldTypes.js';

export function gridToWorldX(gx: number): number {
  return (gx - 17.5) * 4;
}

export function gridToWorldZ(gz: number): number {
  return (gz - 17.5) * 4;
}

const W: GridTileCode = 'CALLE_WALL';
const P: GridTileCode = 'CORNER_PILLAR';
const F: GridTileCode = 'CAMPO_FLOOR';
const Z: GridTileCode = 'MARBLE_PLAZA';
const D: GridTileCode = 'DEEP_CANAL';
const Q: GridTileCode = 'WADING_QUAY';
const S: GridTileCode = 'CANAL_STEP';
const R: GridTileCode = 'RIALTO_BRIDGE';
const A: GridTileCode = 'ARCH_CHANDELIER';
const G: GridTileCode = 'GONDOLA_PAD';
const B: GridTileCode = 'BARGE_BRIDGE';
const M: GridTileCode = 'MARKET_AWNING';
const L: GridTileCode = 'LOGGIA_BALCONY';
const T: GridTileCode = 'ROOF_TERRACE';
const N: GridTileCode = 'STAIR_N';
const U: GridTileCode = 'STAIR_S';
const E: GridTileCode = 'STAIR_E';
const K: GridTileCode = 'STAIR_W';
const H: GridTileCode = 'WELLHEAD';

/**
 * 36x36 Venice Grand Canal & Rialto Arena (144m x 144m, 4m per tile, halfSize = 72m)
 * Columns: gx = 0..35 (cols 1..36 left-to-right)
 * Rows:    gz = 0..35 (rows 1..36 top-to-bottom)
 * World tile center: x = (gx - 17.5) * 4, z = (gz - 17.5) * 4
 *
 * Key features:
 * - Main streets & alleys >= 2-3 tiles (8m-12m) wide with solid stone walls (W) & corner pillars (P)
 * - Deep Canal (D) vs. Wading Quay (Q/S) water zones
 * - Ponte di Rialto (R/A), Gondola Pad (G), and Cargo Barge Bridge (B) crossings
 * - Campo San Giacomo di Rialto (Z), Loggia (L/T), Ruga dei Orefi, Calle della Sicurta, Campo Erberia
 * - Market Awnings (M), Guild Signs, Bronze Bells, and Prosecco Kegs at marked grid zones
 */
const VENICE_TILES: readonly (readonly GridTileCode[])[] = [
  // gx:0  1  2  3  4  5  6  7  8  9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35
  /* 0*/[W, W, W, W, F, F, W, W, W, W, W, F, F, F, F, F, F, F, Q, Q, Q, Q, Q, Q, Q, Q, Q, Q, Q, D, D, D, D, D, D, D],
  /* 1*/[W, W, W, F, F, P, F, F, W, W, F, F, F, F, F, F, F, F, F, Q, Q, Q, Q, Q, Q, Q, Q, Q, Q, D, D, D, D, D, D, D],
  /* 2*/[W, W, L, L, E, F, F, F, F, F, F, F, F, F, F, F, F, F, F, F, Q, Q, Q, Q, Q, Q, Q, Q, Q, D, D, D, D, D, D, D],
  /* 3*/[W, W, L, L, E, F, F, F, F, F, F, F, F, F, F, F, F, F, F, F, F, Q, Q, Q, Q, Q, Q, Q, Q, D, D, D, D, D, D, D],
  /* 4*/[W, W, L, L, F, F, F, F, F, F, F, M, M, F, F, F, F, F, F, F, F, F, Q, Q, Q, Q, Q, Q, Q, D, D, D, D, D, D, D],
  /* 5*/[W, W, W, F, F, F, F, F, F, F, P, F, F, F, F, F, F, F, F, F, F, F, F, Q, Q, Q, Q, Q, Q, D, D, D, D, D, D, D],
  /* 6*/[W, W, W, F, F, F, F, F, F, F, W, W, F, F, F, M, F, W, W, G, G, G, F, F, Q, Q, Q, Q, Q, D, D, D, D, D, D, D],
  /* 7*/[W, W, W, F, F, F, F, F, F, F, W, W, F, F, F, M, F, W, W, G, G, G, F, F, S, Q, Q, Q, Q, D, D, D, D, D, D, D],
  /* 8*/[W, W, F, F, F, F, F, F, F, M, M, F, F, F, F, F, F, W, W, F, F, F, F, F, S, Q, Q, Q, Q, D, D, D, D, D, D, D],
  /* 9*/[W, W, F, F, F, F, F, F, F, F, F, F, P, F, F, F, P, W, W, F, F, F, F, F, F, S, Q, Q, Q, D, D, D, D, D, D, D],
  /*10*/[W, W, F, F, F, F, F, M, M, M, F, F, F, F, F, F, F, M, M, F, F, F, F, F, F, S, Q, Q, Q, D, D, D, D, D, D, D],
  /*11*/[W, W, F, F, F, F, F, F, F, F, F, F, F, F, F, F, F, F, F, F, F, F, M, F, F, F, S, Q, Q, D, D, D, D, D, D, D],
  /*12*/[W, F, F, F, F, F, F, F, F, P, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, P, F, M, F, F, F, S, Q, Q, D, D, D, D, D, D, D],
  /*13*/[W, M, M, M, P, F, F, F, F, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, F, F, F, F, F, F, S, Q, D, D, D, D, D, D, D],
  /*14*/[W, F, F, F, F, F, F, F, M, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, F, F, F, F, M, F, S, Q, D, D, D, D, D, D, D],
  /*15*/[W, M, F, F, F, F, F, F, M, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, S, Q, F, F, M, F, S, Q, D, D, D, D, D, D, D],
  /*16*/[W, M, F, F, F, F, F, F, M, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, S, Q, F, F, F, F, S, Q, D, D, D, D, D, D, D],
  /*17*/[W, M, F, F, F, F, F, F, F, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, F, F, F, S, Q, D, D, D, D, D, D, D],
  /*18*/[W, F, F, F, F, F, F, F, M, Z, Z, Z, Z, Z, Z, H, H, Z, Z, Z, Z, Z, Z, Z, F, F, F, S, Q, D, D, D, D, D, D, D],
  /*19*/[W, M, F, F, F, F, F, F, M, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, F, F, F, S, Q, D, D, D, D, D, D, D],
  /*20*/[W, M, F, F, F, F, F, F, M, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, S, Q, D, D, D, D, Q, Q, D, D, D, D, D, D, D],
  /*21*/[W, M, F, F, F, F, F, F, F, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, S, R, R, R, R, R, R, R, R, R, R, R, R, R, F],
  /*22*/[W, F, F, F, F, F, F, F, F, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, F, R, R, R, R, R, R, A, R, R, R, R, R, R, F],
  /*23*/[W, F, F, F, F, F, F, F, F, P, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, P, F, R, R, R, R, R, R, R, R, R, R, R, R, R, F],
  /*24*/[W, F, F, F, U, U, F, F, F, F, F, F, F, M, M, M, F, F, F, F, F, F, F, F, D, D, D, D, D, G, G, G, D, D, D, D],
  /*25*/[W, F, F, F, U, U, F, F, F, F, F, P, F, F, F, F, F, F, F, F, F, F, F, F, D, D, D, D, D, D, D, D, D, D, D, D],
  /*26*/[W, L, L, L, L, L, L, L, F, F, M, F, F, F, F, F, F, F, F, F, F, F, F, F, D, D, D, D, D, D, D, D, D, D, D, D],
  /*27*/[W, L, L, L, L, L, L, L, F, M, F, F, F, F, F, F, F, F, F, F, F, P, F, B, B, B, D, D, D, D, D, D, D, D, D, D],
  /*28*/[W, L, L, L, L, L, L, L, K, K, M, F, F, F, F, F, F, F, F, F, F, M, F, B, B, B, D, D, D, D, D, D, D, D, D, D],
  /*29*/[W, L, L, L, L, L, L, L, K, K, F, F, T, T, T, T, T, T, T, T, T, M, F, B, B, B, D, D, D, D, D, D, D, D, D, D],
  /*30*/[W, L, L, L, L, L, L, L, K, K, F, F, T, T, T, T, T, T, T, T, T, M, F, B, B, B, D, D, D, D, D, D, D, D, D, D],
  /*31*/[W, L, L, L, L, L, L, L, L, L, L, F, T, T, T, T, T, T, T, T, T, F, F, B, B, B, D, D, D, D, D, D, D, D, D, D],
  /*32*/[W, L, L, L, L, L, L, L, L, L, L, F, T, T, T, T, T, T, T, T, T, F, F, B, B, B, Q, Q, D, D, D, D, D, D, D, D],
  /*33*/[W, L, L, L, L, L, L, L, L, L, L, F, T, T, P, M, M, M, M, T, P, F, F, F, F, Q, Q, Q, D, D, D, D, D, D, D, D],
  /*34*/[W, W, W, W, N, N, N, N, W, W, W, F, N, N, N, N, N, N, N, N, N, F, F, F, Q, Q, Q, Q, D, D, D, D, D, D, D, D],
  /*35*/[W, W, W, W, F, F, F, F, W, W, W, F, F, F, F, F, F, F, F, F, F, F, F, F, Q, Q, Q, Q, D, D, D, D, D, D, D, D],
];

export const VENICE_PROPS: readonly WorldPropPlacement[] = [
  // 4 Murano Glass Chandelier targets (Ponte di Rialto arch, Campo San Giacomo, Calle della Sicurta, Loggia Plaza)
  { id: 'venice_chandelier_rialto', kind: 'chandelier', gx: 28, gz: 22, y: 5.5 },
  { id: 'venice_chandelier_campo', kind: 'chandelier', gx: 15, gz: 18, y: 5.2 },
  { id: 'venice_chandelier_sicurta', kind: 'chandelier', gx: 14, gz: 8, y: 5.0 },
  { id: 'venice_chandelier_loggia', kind: 'chandelier', gx: 11, gz: 26, y: 5.2 },

  // 9 angled wrought-iron Guild Sign ricochet mirrors at marked blueprint cyan chevrons
  { id: 'venice_sign_nw_loggia', kind: 'guild_sign', gx: 5, gz: 1, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'venice_sign_ruga', kind: 'guild_sign', gx: 10, gz: 5, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'venice_sign_west_street', kind: 'guild_sign', gx: 1, gz: 18, y: 2.2, yaw: Math.PI * 0.5 },
  { id: 'venice_sign_campo_nw', kind: 'guild_sign', gx: 9, gz: 12, y: 2.2, yaw: Math.PI * 0.25 },
  { id: 'venice_sign_campo_ne', kind: 'guild_sign', gx: 20, gz: 12, y: 2.2, yaw: -Math.PI * 0.25 },
  { id: 'venice_sign_campo_w', kind: 'guild_sign', gx: 8, gz: 18, y: 2.2, yaw: Math.PI * 0.5 },
  { id: 'venice_sign_loggia_ne', kind: 'guild_sign', gx: 9, gz: 26, y: 2.2, yaw: -Math.PI * 0.75 },
  { id: 'venice_sign_terrace_sw', kind: 'guild_sign', gx: 14, gz: 33, y: 2.8, yaw: Math.PI * 0.75 },
  { id: 'venice_sign_terrace_se', kind: 'guild_sign', gx: 20, gz: 33, y: 2.8, yaw: -Math.PI * 0.75 },

  // 4 Bronze Bell sonic knockback bells at marked blueprint gold bell zones
  { id: 'venice_bell_sicurta', kind: 'bronze_bell', gx: 13, gz: 10, y: 1.8 },
  { id: 'venice_bell_campo_n', kind: 'bronze_bell', gx: 14, gz: 11, y: 1.8 },
  { id: 'venice_bell_terrace', kind: 'bronze_bell', gx: 14, gz: 29, y: 3.4 },
  { id: 'venice_bell_rialto', kind: 'bronze_bell', gx: 27, gz: 22, y: 2.4 },

  // 7 Prosecco Kegs (fizz_cooler) at marked blueprint red keg zones
  { id: 'venice_keg_nw_alley', kind: 'fizz_cooler', gx: 3, gz: 12, y: 0.0 },
  { id: 'venice_keg_west_campo_n', kind: 'fizz_cooler', gx: 6, gz: 13, y: 0.0 },
  { id: 'venice_keg_sicurta', kind: 'fizz_cooler', gx: 15, gz: 10, y: 0.0 },
  { id: 'venice_keg_campo_ne', kind: 'fizz_cooler', gx: 18, gz: 13, y: 0.0 },
  { id: 'venice_keg_west_campo_s', kind: 'fizz_cooler', gx: 6, gz: 20, y: 0.0 },
  { id: 'venice_keg_loggia_n', kind: 'fizz_cooler', gx: 2, gz: 23, y: 0.0 },
  { id: 'venice_keg_terrace', kind: 'fizz_cooler', gx: 14, gz: 30, y: 2.8 },
];

export const VENICE_MAP_BLUEPRINT: WorldGridBlueprint = {
  id: 'venice',
  title: 'VENICE',
  subtitle: 'GRAND CANAL & RIALTO PIAZZA',
  gridSize: 36,
  tileSize: 4,
  halfSize: 72,
  tiles: VENICE_TILES,
  props: VENICE_PROPS,
  atmosphere: {
    skyColor: 0x7ec8e3,
    fogColor: 0xf4e4c1,
    fogDensity: 0.0036,
    sunColor: 0xfff1d0,
    sunIntensity: 2.25,
    hemiSky: 0xdbeafe,
    hemiGround: 0xa17c5b,
  },
};

export function validateVeniceBlueprint(
  bp: WorldGridBlueprint = VENICE_MAP_BLUEPRINT
): string[] {
  const warnings: string[] = [];
  if (bp.tiles.length !== bp.gridSize) {
    warnings.push(`Expected ${bp.gridSize} rows, got ${bp.tiles.length}`);
  }
  for (let gz = 0; gz < bp.tiles.length; gz++) {
    if (bp.tiles[gz].length !== bp.gridSize) {
      warnings.push(`Row ${gz} has ${bp.tiles[gz].length} cols (expected ${bp.gridSize})`);
    }
  }

  const isStairOrAwning = (c: GridTileCode | undefined): boolean =>
    c === 'STAIR_N' ||
    c === 'STAIR_S' ||
    c === 'STAIR_E' ||
    c === 'STAIR_W' ||
    c === 'MARKET_AWNING';

  // Verify every elevated terrace cluster has at least one adjacent stair or bounce awning
  const visited = new Set<string>();
  for (let gz = 0; gz < bp.gridSize; gz++) {
    for (let gx = 0; gx < bp.gridSize; gx++) {
      const code = bp.tiles[gz]?.[gx];
      if (code !== 'LOGGIA_BALCONY' && code !== 'ROOF_TERRACE') continue;
      const key = `${gx},${gz}`;
      if (visited.has(key)) continue;

      const queue: Array<[number, number]> = [[gx, gz]];
      visited.add(key);
      let hasAccess = false;

      while (queue.length > 0) {
        const [cx, cz] = queue.shift()!;
        const dirs = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        for (const [dx, dz] of dirs) {
          const nx = cx + dx;
          const nz = cz + dz;
          const nb = bp.tiles[nz]?.[nx];
          if (isStairOrAwning(nb)) {
            hasAccess = true;
          } else if (nb === 'LOGGIA_BALCONY' || nb === 'ROOF_TERRACE') {
            const nKey = `${nx},${nz}`;
            if (!visited.has(nKey)) {
              visited.add(nKey);
              queue.push([nx, nz]);
            }
          }
        }
      }

      if (!hasAccess) {
        warnings.push(`Elevated terrace cluster at (${gx},${gz}) lacks adjacent stair or awning`);
      }
    }
  }

  // Verify no prop spawns inside a solid wall or over deep canal water
  for (const p of bp.props) {
    const tile = bp.tiles[p.gz]?.[p.gx];
    if (tile === 'CALLE_WALL' || tile === 'CORNER_PILLAR') {
      warnings.push(`Prop ${p.id} at (${p.gx},${p.gz}) is inside a solid wall (${tile})`);
    }
    if (tile === 'DEEP_CANAL') {
      warnings.push(`Prop ${p.id} at (${p.gx},${p.gz}) is over DEEP_CANAL`);
    }
  }

  if (warnings.length > 0) {
    console.warn('[VeniceBlueprintValidation]', warnings.join('; '));
  }
  return warnings;
}
