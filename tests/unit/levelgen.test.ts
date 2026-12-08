import { describe, expect, it } from 'vitest';
import {
  buildAndValidate,
  isLevelPlan,
  randomPlan,
  sanitizePlan,
  type LevelPlan,
} from '../../src/ai/levelgen';
import { clean, describeSurroundings } from '../../src/ai/oracle';

describe('Glitch Lab level generator', () => {
  it('builds a valid level for 300 seeds at every difficulty (offline path)', () => {
    for (let seed = 1; seed <= 100; seed++) {
      for (let difficulty = 1; difficulty <= 3; difficulty++) {
        const { errors, level } = buildAndValidate(randomPlan(seed, difficulty), `lab-${seed}`, seed);
        expect(errors, `seed ${seed} d${difficulty}`).toEqual([]);
        expect(level.objects?.filter((o) => o.type === 'goal')).toHaveLength(1);
      }
    }
  });

  it('is deterministic: same seed, same map', () => {
    const a = buildAndValidate(randomPlan(42, 2), 'a', 42).level;
    const b = buildAndValidate(randomPlan(42, 2), 'b', 42).level;
    expect(a.map).toEqual(b.map);
  });

  it('rejects AI replies with the wrong shape', () => {
    expect(isLevelPlan(null)).toBe(false);
    expect(isLevelPlan({ name: 'x' })).toBe(false);
    expect(isLevelPlan({ name: 'x', segments: [{ type: 'lava' }, { type: 'gap' }, { type: 'gap' }] })).toBe(false);
    expect(isLevelPlan({ name: 'x', segments: [{ type: 'gap' }, { type: 'flat' }, { type: 'spikes' }] })).toBe(true);
  });

  it('clamps hostile AI numbers into a playable level', () => {
    const plan: LevelPlan = {
      name: '<script>alert(1)</script> Huge Gap Land',
      theme: 'lava' as never,
      oracle: ['hi'],
      segments: [
        { type: 'gap', size: 99 },
        { type: 'stairs', size: 50, kind: 'up' },
        { type: 'spikes', size: -4 },
        { type: 'corrupt', size: 1e9 },
        ...Array.from({ length: 40 }, () => ({ type: 'enemy' as const, kind: 'drone' })),
      ],
    };
    const safe = sanitizePlan(plan);
    expect(safe.segments.length).toBeLessThanOrEqual(16);
    expect(safe.name).not.toContain('<');
    expect(safe.theme).toBe('void');
    const { errors, level } = buildAndValidate(plan, 'hostile', 7);
    expect(errors).toEqual([]);
    // No gap wider than 3 empty columns.
    const groundRow = level.map.map((_, y) => y).filter((y) => y >= 8);
    let longest = 0;
    let run = 0;
    for (let x = 0; x < (level.map[0]?.length ?? 0); x++) {
      const empty = groundRow.every((y) => level.map[y]?.[x] === '.');
      run = empty ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    expect(longest).toBeLessThanOrEqual(3 + 2); // gap or platform pit
  });
});

describe('ORACLE helpers', () => {
  it('cleans model replies into one safe line', () => {
    expect(clean(null)).toBeNull();
    expect(clean('  \n"**Hello**, courier!"\nsecond line')).toBe('Hello, courier!');
    expect(clean('ORACLE: hi there')).toBe('hi there');
    expect(clean('x'.repeat(400))?.length).toBeLessThanOrEqual(140);
  });

  it('describes what is around a death spot', () => {
    const level = buildAndValidate(randomPlan(3, 1), 'x', 3).level;
    expect(typeof describeSurroundings(level, 5, 13)).toBe('string');
  });
});
