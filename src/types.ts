/**
 * Shared, framework-free types.
 *
 * Everything here is data only. Nothing in this file imports Phaser, which is
 * why the level validator and the unit tests can use it in plain Node.
 */

/** The kinds of tile the level loader understands. */
export type TileKind =
  | 'solid'
  | 'oneway'
  | 'spike'
  | 'spring'
  /** Solid, but BYTE can Glitch Dash straight through it. */
  | 'corrupt'
  /** Firewall block, solid while the red phase is active. */
  | 'red'
  /** Firewall block, solid while the blue phase is active. */
  | 'blue';

/** A point in **tile** units (fractional values are allowed). */
export interface TilePoint {
  x: number;
  y: number;
}

/**
 * One thing to place in a level. `type` is looked up in the entity registry,
 * so participants add new object types without touching the loader.
 */
export interface SpawnSpec {
  type: string;
  x: number;
  y: number;
  [key: string]: unknown;
}

/**
 * A level is plain JSON: a rectangular ASCII map plus a list of objects.
 * See docs/LEVEL_FORMAT.md for a guided tour.
 */
export interface LevelDef {
  id: string;
  world: number;
  name: string;
  /** Visual theme. Defaults to `meadow`. */
  theme?: ThemeName;
  /** Optional override; defaults to GAME.TILE_SIZE (32). */
  tileSize?: number;
  /** Where the player appears, in tile units. */
  playerStart: TilePoint;
  /** Maps single characters in `map` to a tile kind. Unlisted chars are empty. */
  legend: Record<string, TileKind>;
  /** Equal-length rows of characters. */
  map: string[];
  /** Enemies, coins, NPCs, the goal, platforms… */
  objects?: SpawnSpec[];
  /** Short line shown when the level starts. */
  hint?: string;
  /** Music track for this level (synth or file). Defaults by world. */
  music?: string;
  /** Par time in seconds for the time star. */
  parTime?: number;
  /** Abilities available in this level, e.g. `["dash"]`. */
  abilities?: string[];
  /** ORACLE lines shown at level start (authored fallback for the AI). */
  oracle?: string[];
  /** Short description for the level select card and the AI. */
  blurb?: string;
}

export type ThemeName =
  | 'meadow'
  | 'cave'
  | 'dusk'
  | 'streets'
  | 'rooftops'
  | 'mines'
  | 'core'
  | 'void';

/** Theme colours + which tile textures to draw. */
export interface Theme {
  sky: number;
  hillFar: number;
  hillNear: number;
  cloud: number;
  accent: number;
  /** Bottom colour of the sky gradient (Decodify themes). */
  skyLow?: number;
  /** Window / sign light colours for the skyline. */
  lights?: number[];
  /** Density of falling code rain, 0 to 1. */
  rain?: number;
  /** Painted nature backdrop used behind the level. */
  scenery?: SceneryName;
}

export type SceneryName = 'dawn' | 'sunset' | 'forest' | 'storm' | 'night';

/** Payloads for the global event bus. Add your own events here. */
export interface GameEvents {
  'coins:changed': { coins: number };
  'lives:changed': { lives: number };
  'score:changed': { score: number };
  'level:started': {
    levelId: string;
    name: string;
    hint?: string;
    lives: number;
    coins: number;
    score: number;
  };
  'level:complete': { levelId: string; coins: number; score: number; lives: number };
  'game:over': { levelId: string; coins: number; score: number };
  toast: { text: string };
  /** ORACLE speaks in the HUD panel. `source` says whether the AI wrote it. */
  'oracle:say': { text: string; source?: 'ai' | 'authored' };
  'dash:changed': { ready: boolean; enabled: boolean };
  'fragment:collected': { levelId: string };
  'boss:health': { hp: number; max: number };
  'boss:defeated': { levelId: string };
  'firewall:changed': { phase: 'red' | 'blue' };
  'ai:status': { online: boolean };
  'tuning:changed': { key: string; value: number };
}

/** Result handed to the ResultScene. */
export interface RunResult {
  outcome: 'complete' | 'gameover';
  levelId: string;
  coins: number;
  score: number;
  lives: number;
  /** Coins collected in this level only. */
  levelCoins?: number;
  /** Score earned in this level only. */
  levelScore?: number;
  /** Seconds spent in the level. */
  time?: number;
  /** Stars earned: all bits, fragment, under par. */
  stars?: number;
  /** Deaths during the level. */
  deaths?: number;
  /** Total bits that were in the level. */
  totalCoins?: number;
  fragment?: boolean;
}
