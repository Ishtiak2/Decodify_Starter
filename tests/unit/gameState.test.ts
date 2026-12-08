import { beforeEach, describe, expect, it } from 'vitest';
import { gameState } from '@/systems/GameState';

describe('GameState checkpoints (score-farming fix)', () => {
  beforeEach(() => gameState.startRun('1-1'));

  it('rolls bits, score and collected pickups back to the last checkpoint on death', () => {
    gameState.addCoin();
    gameState.consume(3);
    gameState.saveCheckpoint({ x: 10, y: 13 });
    gameState.addCoin();
    gameState.consume(4);
    gameState.addScore(100);

    gameState.restoreCheckpoint();

    expect(gameState.coins).toBe(1);
    expect(gameState.score).toBe(10);
    expect(gameState.isConsumed(3)).toBe(true);
    expect(gameState.isConsumed(4)).toBe(false);
    expect(gameState.checkpointPos).toEqual({ x: 10, y: 13 });
  });

  it('a manual restart discards everything earned in the level', () => {
    gameState.addScore(500);
    gameState.startLevel('1-2');
    gameState.addCoin();
    gameState.saveCheckpoint({ x: 5, y: 5 });
    gameState.restartLevel();
    expect(gameState.score).toBe(500);
    expect(gameState.levelCoins).toBe(0);
    expect(gameState.checkpointPos).toBeNull();
  });

  it('reports the per-level score, not the run total', () => {
    gameState.addScore(300);
    gameState.startLevel('1-2');
    gameState.addScore(120);
    expect(gameState.levelScore).toBe(120);
  });

  it('counts deaths near the same spot for adaptive hints', () => {
    gameState.recordDeath(20, 13);
    gameState.recordDeath(21, 13);
    gameState.recordDeath(60, 13);
    expect(gameState.deathsNear(20, 13)).toBe(2);
  });

  it('caps extra lives', () => {
    for (let i = 0; i < 10; i++) gameState.gainLife();
    expect(gameState.lives).toBe(gameState.maxLives);
  });
});
