import { SAVE_KEY } from '@/config/game';

/** Minimal storage interface so the save system is testable in Node. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface BestEntry {
  coins: number;
  score: number;
}

export interface LevelStats {
  /** Best star count, 0 to 3. */
  stars: number;
  /** Fastest clear in ms. */
  timeMs: number;
  /** Key fragment found at least once. */
  fragment: boolean;
}

export interface SaveData {
  version: 1;
  /** Level ids the player may enter. */
  unlocked: string[];
  /** Personal bests per level id. */
  best: Record<string, BestEntry>;
  /** Stars, best times and fragments per level id (optional, added later). */
  stats?: Record<string, LevelStats>;
  /** True once the story intro has been seen. */
  seenIntro?: boolean;
}

const DEFAULT_UNLOCKED = ['1-1'];

function defaultSave(): SaveData {
  return { version: 1, unlocked: [...DEFAULT_UNLOCKED], best: {} };
}

function detectStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined') return null;
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

/**
 * Progress persistence. Deliberately boring: one JSON blob, one version field.
 *
 * If you add fields later, bump `version` and extend `migrate()` so old saves
 * keep working instead of silently resetting a participant's progress.
 */
export class SaveManager {
  private data: SaveData;

  constructor(private storage: StorageLike | null = detectStorage()) {
    this.data = this.load();
  }

  private load(): SaveData {
    if (!this.storage) return defaultSave();
    try {
      const raw = this.storage.getItem(SAVE_KEY);
      if (!raw) return defaultSave();
      return this.migrate(JSON.parse(raw) as Partial<SaveData>);
    } catch {
      return defaultSave();
    }
  }

  private migrate(raw: Partial<SaveData>): SaveData {
    if (raw.version !== 1) return defaultSave();
    return {
      version: 1,
      unlocked:
        Array.isArray(raw.unlocked) && raw.unlocked.length > 0
          ? [...new Set([...DEFAULT_UNLOCKED, ...raw.unlocked])]
          : [...DEFAULT_UNLOCKED],
      best: raw.best && typeof raw.best === 'object' ? raw.best : {},
      stats: raw.stats && typeof raw.stats === 'object' ? raw.stats : {},
      seenIntro: raw.seenIntro === true,
    };
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      // Private mode / quota — progress simply will not persist.
    }
  }

  get snapshot(): SaveData {
    return {
      version: this.data.version,
      unlocked: [...this.data.unlocked],
      best: { ...this.data.best },
      stats: { ...(this.data.stats ?? {}) },
      seenIntro: this.data.seenIntro,
    };
  }

  isUnlocked(levelId: string): boolean {
    return this.data.unlocked.includes(levelId);
  }

  unlock(levelId: string): void {
    if (this.isUnlocked(levelId)) return;
    this.data.unlocked.push(levelId);
    this.persist();
  }

  /** Unlock every provided level id (used by the Level Select judge shortcut). */
  unlockAll(levelIds: string[]): void {
    let changed = false;
    for (const id of levelIds) {
      if (!this.isUnlocked(id)) {
        this.data.unlocked.push(id);
        changed = true;
      }
    }
    if (changed) this.persist();
  }

  bestFor(levelId: string): BestEntry | undefined {
    return this.data.best[levelId];
  }

  recordBest(levelId: string, entry: BestEntry): void {
    const previous = this.data.best[levelId];
    this.data.best[levelId] = {
      coins: Math.max(previous?.coins ?? 0, entry.coins),
      score: Math.max(previous?.score ?? 0, entry.score),
    };
    this.persist();
  }

  statsFor(levelId: string): LevelStats | undefined {
    return this.data.stats?.[levelId];
  }

  recordStats(levelId: string, entry: LevelStats): void {
    const stats = (this.data.stats ??= {});
    const previous = stats[levelId];
    stats[levelId] = {
      stars: Math.max(previous?.stars ?? 0, entry.stars),
      timeMs: previous?.timeMs ? Math.min(previous.timeMs, entry.timeMs) : entry.timeMs,
      fragment: Boolean(previous?.fragment || entry.fragment),
    };
    this.persist();
  }

  /** Number of key fragments found across all levels. */
  fragmentCount(): number {
    return Object.values(this.data.stats ?? {}).filter((s) => s.fragment).length;
  }

  totalStars(): number {
    return Object.values(this.data.stats ?? {}).reduce((sum, s) => sum + s.stars, 0);
  }

  get seenIntro(): boolean {
    return this.data.seenIntro === true;
  }

  markIntroSeen(): void {
    this.data.seenIntro = true;
    this.persist();
  }

  reset(): void {
    this.data = defaultSave();
    this.persist();
  }
}

export const save = new SaveManager();
