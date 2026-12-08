import { bus } from '@/core/EventBus';

/**
 * Run state that must survive a scene restart: lives, coins, score.
 *
 * Kept as a module singleton on purpose — restarting the GameScene (death,
 * retry) should not wipe the run.
 */
class GameState {
  lives = 3;
  /** Coins collected across the whole run (shown in the HUD). */
  coins = 0;
  score = 0;
  /** Coins collected in the current level (saved as the level best). */
  levelCoins = 0;
  currentLevelId = '';
  /** Run score when the current level was entered (for per-level bests). */
  levelStartScore = 0;

  /**
   * Snapshot taken on level entry and at every checkpoint. Dying restores it,
   * so re-collecting respawned coins can never farm score.
   */
  private checkpoint = { coins: 0, score: 0, levelCoins: 0 };
  /** Spawn indices of objects already used up (collected, defeated). */
  private consumed = new Set<number>();
  private checkpointConsumed = new Set<number>();
  /** Respawn position (tiles) of the last checkpoint, if any. */
  checkpointPos: { x: number; y: number } | null = null;
  private checkpointPosSaved: { x: number; y: number } | null = null;
  /** Deaths in the current level (for ORACLE and the results screen). */
  deaths = 0;
  /** Where the player died in this level, in tiles (for adaptive hints). */
  deathSpots: Array<{ x: number; y: number }> = [];
  /** Milliseconds spent in the level, kept across respawns. */
  levelTimeMs = 0;
  fragmentFound = false;
  private fragmentAtCheckpoint = false;
  private timeAtCheckpoint = 0;
  /** Lives cap for pickups. */
  readonly maxLives = 5;
  /** Snapshot taken on level entry. Restarting the level restores it. */
  private levelEntry = { coins: 0, score: 0 };

  /** Score earned inside the current level only. */
  get levelScore(): number {
    return Math.max(0, this.score - this.levelStartScore);
  }

  startRun(levelId: string): void {
    this.lives = 3;
    this.coins = 0;
    this.score = 0;
    this.startLevel(levelId);
  }

  /** Entering a new level keeps lives/score, resets per-level counters. */
  startLevel(levelId: string): void {
    this.currentLevelId = levelId;
    this.levelCoins = 0;
    this.levelStartScore = this.score;
    this.levelEntry = { coins: this.coins, score: this.score };
    this.consumed.clear();
    this.checkpointPos = null;
    this.deaths = 0;
    this.deathSpots = [];
    this.levelTimeMs = 0;
    this.fragmentFound = false;
    this.saveCheckpoint();
  }

  consume(index: number | undefined): void {
    if (index !== undefined) this.consumed.add(index);
  }

  isConsumed(index: number): boolean {
    return this.consumed.has(index);
  }

  recordDeath(x: number, y: number): void {
    this.deaths += 1;
    this.deathSpots.push({ x, y });
  }

  /** How many deaths happened within ~3 tiles of this spot. */
  deathsNear(x: number, y: number): number {
    return this.deathSpots.filter((d) => Math.abs(d.x - x) <= 3 && Math.abs(d.y - y) <= 3).length;
  }

  gainLife(): boolean {
    if (this.lives >= this.maxLives) return false;
    this.lives += 1;
    bus.emit('lives:changed', { lives: this.lives });
    return true;
  }

  /** Remember the current counters; a death rolls back to this point. */
  saveCheckpoint(pos?: { x: number; y: number }): void {
    this.checkpoint = { coins: this.coins, score: this.score, levelCoins: this.levelCoins };
    this.checkpointConsumed = new Set(this.consumed);
    if (pos) this.checkpointPos = pos;
    this.checkpointPosSaved = this.checkpointPos;
    this.fragmentAtCheckpoint = this.fragmentFound;
    this.timeAtCheckpoint = this.levelTimeMs;
  }

  /** After a death: coins and score go back to the last checkpoint. */
  restoreCheckpoint(): void {
    this.coins = this.checkpoint.coins;
    this.score = this.checkpoint.score;
    this.levelCoins = this.checkpoint.levelCoins;
    this.consumed = new Set(this.checkpointConsumed);
    this.checkpointPos = this.checkpointPosSaved;
    this.fragmentFound = this.fragmentAtCheckpoint;
    this.emitAll();
  }

  /** Manual restart: everything earned in this level is discarded. */
  restartLevel(): void {
    this.coins = this.levelEntry.coins;
    this.score = this.levelEntry.score;
    this.levelCoins = 0;
    this.consumed.clear();
    this.checkpointPos = null;
    this.levelTimeMs = 0;
    this.fragmentFound = false;
    this.saveCheckpoint();
    this.emitAll();
  }

  private emitAll(): void {
    bus.emit('coins:changed', { coins: this.coins });
    bus.emit('score:changed', { score: this.score });
  }

  addCoin(): void {
    this.coins += 1;
    this.levelCoins += 1;
    this.addScore(10);
    bus.emit('coins:changed', { coins: this.coins });
  }

  addScore(points: number): void {
    this.score += points;
    bus.emit('score:changed', { score: this.score });
  }

  /** Returns true when the player still has lives left. */
  loseLife(): boolean {
    this.lives = Math.max(0, this.lives - 1);
    bus.emit('lives:changed', { lives: this.lives });
    return this.lives > 0;
  }

  reset(): void {
    this.lives = 3;
    this.coins = 0;
    this.score = 0;
    this.levelCoins = 0;
    this.levelStartScore = 0;
    this.currentLevelId = '';
    this.checkpoint = { coins: 0, score: 0, levelCoins: 0 };
    this.levelEntry = { coins: 0, score: 0 };
  }
}

export const gameState = new GameState();
