import { seededRandom } from '../utils/math';
import { validateLevel } from '../utils/validateLevel';
import type { LevelDef, SpawnSpec, ThemeName } from '../types';

/**
 * Glitch Lab level building, Phaser-free so it is unit-tested in Node.
 *
 * The split of responsibilities is the whole design:
 *   - the AI (or the offline seeded generator) decides a *plan*: a name, a
 *     theme, ORACLE lines and an ordered list of segments;
 *   - this file turns any plan into a map using fixed, known-good building
 *     blocks, clamps every number, and runs the level validator.
 *
 * So the model chooses what the level is about; the game guarantees it is
 * rectangular, reachable and finishable.
 */

export type SegmentType =
  | 'flat'
  | 'gap'
  | 'spikes'
  | 'stairs'
  | 'platforms'
  | 'corrupt'
  | 'enemy'
  | 'spring'
  | 'firewall';

export interface Segment {
  type: SegmentType;
  /** Size knob, meaning depends on the type. Always clamped. */
  size?: number;
  /** For `enemy`: bug, drone or ceilingbug. For `stairs`: up or down. */
  kind?: string;
}

export interface LevelPlan {
  name: string;
  theme: ThemeName;
  oracle: string[];
  segments: Segment[];
}

const SEGMENT_TYPES: SegmentType[] = [
  'flat',
  'gap',
  'spikes',
  'stairs',
  'platforms',
  'corrupt',
  'enemy',
  'spring',
  'firewall',
];
const THEMES: ThemeName[] = ['streets', 'rooftops', 'mines', 'core', 'void'];
const HEIGHT = 17;
const MAX_SEGMENTS = 16;

/** Type guard for an AI reply. Unknown extra fields are ignored. */
export function isLevelPlan(value: unknown): value is LevelPlan {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  if (typeof v.name !== 'string' || v.name.trim() === '') return false;
  if (!Array.isArray(v.segments) || v.segments.length < 3) return false;
  return v.segments.every(
    (s) =>
      typeof s === 'object' &&
      s !== null &&
      SEGMENT_TYPES.includes((s as Segment).type) &&
      ((s as Segment).size === undefined || typeof (s as Segment).size === 'number'),
  );
}

/** Clean an AI plan: clamp lengths, trim text, cap the segment count. */
export function sanitizePlan(plan: LevelPlan): LevelPlan {
  const text = (s: unknown, max: number) =>
    String(s ?? '')
      .replace(/[^\p{L}\p{N} .,!?'’:;-]/gu, '')
      .trim()
      .slice(0, max);
  return {
    name: text(plan.name, 28) || 'Glitched Sector',
    theme: THEMES.includes(plan.theme) ? plan.theme : 'void',
    oracle: (Array.isArray(plan.oracle) ? plan.oracle : [])
      .map((l) => text(l, 120))
      .filter(Boolean)
      .slice(0, 3),
    segments: plan.segments.slice(0, MAX_SEGMENTS).map((s) => ({
      type: s.type,
      size: Number.isFinite(s.size) ? Math.round(s.size as number) : undefined,
      kind: typeof s.kind === 'string' ? s.kind : undefined,
    })),
  };
}

/** Offline designer: a seeded random plan. Same seed, same level. */
export function randomPlan(seed: number, difficulty: number): LevelPlan {
  const rand = seededRandom(seed * 7919 + difficulty);
  const pick = <T>(items: T[]): T => items[Math.floor(rand() * items.length)] as T;
  const names = ['Static Alley', 'Cache Canyon', 'Bitrot Bridge', 'Null Pointer Plaza', 'Kernel Panic', 'Heap Hollow', 'Packet Storm', 'Overflow Run'];
  const count = 7 + difficulty * 2;
  const pool: SegmentType[] = ['flat', 'gap', 'spikes', 'stairs', 'platforms', 'enemy', 'spring', 'corrupt', 'firewall'];
  const segments: Segment[] = [{ type: 'flat', size: 4 }];
  for (let i = 0; i < count; i++) {
    const type = pick(pool);
    segments.push({
      type,
      size: 1 + Math.floor(rand() * (1 + difficulty)),
      kind: type === 'enemy' ? pick(['bug', 'drone', 'ceilingbug']) : type === 'stairs' ? pick(['up', 'down']) : undefined,
    });
  }
  return {
    name: `${pick(names)} #${seed}`,
    theme: pick(THEMES),
    oracle: [`Seed ${seed}. A sector I have never seen... and neither have you.`],
    segments,
  };
}

/**
 * Build a playable LevelDef from any plan. Every segment is a stamp that
 * keeps the route jumpable with the default physics (gaps of at most 3
 * tiles, steps of at most 2).
 */
export function buildLevelFromPlan(plan: LevelPlan, id: string, seed: number): LevelDef {
  const rand = seededRandom(seed + 1);
  const cols: string[][] = [];
  const objects: SpawnSpec[] = [];
  let ground = 14; // row of the walkable surface
  let usesDash = false;

  const column = (top: number, fill = '#'): string[] => {
    const c = Array.from({ length: HEIGHT }, () => '.');
    for (let y = top; y < HEIGHT; y++) c[y] = fill;
    return c;
  };
  const x = () => cols.length;
  const flat = (n: number) => {
    for (let i = 0; i < n; i++) cols.push(column(ground));
  };
  const bits = (count: number, y = ground - 2) => {
    for (let i = 0; i < count; i++) objects.push({ type: 'coin', x: x() - count + i, y });
  };

  flat(5);
  const start = { x: 2, y: ground - 1 };

  for (const seg of plan.segments) {
    const size = seg.size ?? 2;
    switch (seg.type) {
      case 'flat': {
        const n = clamp(size, 2, 8);
        flat(n);
        bits(Math.min(3, n));
        break;
      }
      case 'gap': {
        const n = clamp(size, 1, 3);
        for (let i = 0; i < n; i++) cols.push(Array.from({ length: HEIGHT }, () => '.'));
        flat(3);
        objects.push({ type: 'coin', x: x() - 3 - Math.ceil(n / 2), y: ground - 3 });
        break;
      }
      case 'spikes': {
        const n = clamp(size, 1, 3);
        flat(1);
        for (let i = 0; i < n; i++) {
          const c = column(ground);
          c[ground - 1] = '^';
          cols.push(c);
        }
        flat(3);
        break;
      }
      case 'stairs': {
        const up = seg.kind !== 'down';
        const steps = clamp(size, 1, 3);
        for (let s = 0; s < steps; s++) {
          const next = up ? ground - 2 : ground + 2;
          ground = clamp(next, 8, 14);
          flat(3);
        }
        bits(2);
        break;
      }
      case 'platforms': {
        const n = clamp(size, 1, 3);
        // A pit with hologram bridges over it.
        for (let p = 0; p < n; p++) {
          for (let i = 0; i < 2; i++) cols.push(Array.from({ length: HEIGHT }, () => '.'));
          for (let i = 0; i < 3; i++) {
            const c = Array.from({ length: HEIGHT }, () => '.');
            c[ground - 1 - (p % 2)] = '=';
            cols.push(c);
          }
          objects.push({ type: 'coin', x: x() - 2, y: ground - 3 - (p % 2) });
        }
        for (let i = 0; i < 2; i++) cols.push(Array.from({ length: HEIGHT }, () => '.'));
        flat(3);
        break;
      }
      case 'corrupt': {
        usesDash = true;
        const h = clamp(size, 2, 4);
        flat(2);
        for (let i = 0; i < 2; i++) {
          const c = column(ground);
          for (let y = ground - h; y < ground; y++) c[y] = 'C';
          cols.push(c);
        }
        flat(3);
        objects.push({ type: 'coin', x: x() - 2, y: ground - 1 });
        break;
      }
      case 'firewall': {
        // A red wall with a switch in front: hit the switch, the wall drops.
        flat(2);
        objects.push({ type: 'switch', x: x() - 1, y: ground - 1 });
        flat(1);
        for (let i = 0; i < 1; i++) {
          const c = column(ground);
          for (let y = ground - 4; y < ground; y++) c[y] = 'R';
          cols.push(c);
        }
        flat(3);
        break;
      }
      case 'spring': {
        flat(1);
        const c = column(ground);
        c[ground - 1] = 'S';
        cols.push(c);
        flat(1);
        for (let i = 0; i < 4; i++) objects.push({ type: 'coin', x: x() - 2, y: ground - 4 - i * 2 });
        flat(2);
        break;
      }
      case 'enemy': {
        flat(6);
        const ex = x() - 3;
        if (seg.kind === 'drone') objects.push({ type: 'enemy.drone', x: ex, y: ground - 5 });
        else if (seg.kind === 'ceilingbug') {
          // Add a low ceiling for it to cling to.
          for (let i = 1; i <= 5; i++) {
            const col = cols[x() - i];
            if (col) col[ground - 5] = '#';
          }
          objects.push({ type: 'enemy.ceilingbug', x: ex, y: ground - 4 });
        } else objects.push({ type: 'enemy.walker', x: ex, y: ground - 1 });
        break;
      }
    }
    // Occasionally reward exploring with a checkpoint mid-level.
    if (rand() < 0.12) objects.push({ type: 'checkpoint', x: x() - 1, y: ground - 1 });
  }

  flat(6);
  objects.push({ type: 'goal', x: x() - 3, y: ground - 1 });
  flat(2);
  // Hidden fragment above the goal run.
  objects.push({ type: 'fragment', x: x() - 6, y: ground - 5 });

  const width = cols.length;
  const map: string[] = [];
  for (let y = 0; y < HEIGHT; y++) {
    let row = '';
    for (let xx = 0; xx < width; xx++) row += cols[xx]?.[y] ?? '.';
    map.push(row);
  }

  const level: LevelDef = {
    id,
    world: 9,
    name: plan.name,
    theme: plan.theme,
    playerStart: start,
    legend: { '#': 'solid', '=': 'oneway', '^': 'spike', S: 'spring', C: 'corrupt', R: 'red', B: 'blue' },
    map,
    objects: objects.filter((o) => o.x >= 0 && o.x < width && o.y >= 0 && o.y < HEIGHT),
    hint: usesDash ? 'Glitch Lab: Shift dashes through ERR blocks.' : 'Glitch Lab: a generated sector.',
    abilities: usesDash ? ['dash'] : [],
    oracle: plan.oracle.length > 0 ? plan.oracle : undefined,
    parTime: Math.round(width / 4),
    blurb: plan.segments.map((s) => s.type).join(', '),
    music: 'lab',
  };
  return level;
}

/** Build and validate. Returns the errors so the AI can be asked to retry. */
export function buildAndValidate(plan: LevelPlan, id: string, seed: number): { level: LevelDef; errors: string[] } {
  const level = buildLevelFromPlan(sanitizePlan(plan), id, seed);
  const { errors } = validateLevel(level, id);
  return { level, errors };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(v)));
}

/** The prompt that asks the AI for a plan. Exported for tests and docs. */
export function planPrompt(seed: number, difficulty: number, theme?: string, mood?: string): string {
  return [
    `Design a level for the neon cyberpunk platformer Decodify. Seed ${seed}, difficulty ${difficulty} of 3.`,
    mood ? `The player asked for: "${mood.slice(0, 80)}".` : '',
    theme ? `Preferred theme: ${theme}.` : '',
    'Return JSON: {"name": string (max 24 chars, punny, tech themed),',
    '"theme": one of "streets","rooftops","mines","core","void",',
    '"oracle": [one or two short lines ORACLE says at the start],',
    `"segments": an ordered array of ${6 + difficulty * 3} objects {"type", "size", "kind"} where type is one of`,
    'flat (size 2-8), gap (size 1-3), spikes (size 1-3), stairs (size 1-3, kind "up" or "down"),',
    'platforms (size 1-3), corrupt (size 2-4, a wall the player must dash through), firewall (a wall opened by a switch),',
    'spring, enemy (kind "bug", "drone" or "ceilingbug")}.',
    'Make it a fun difficulty curve: teach, then test, then combine. Start easy.',
  ].join(' ');
}
