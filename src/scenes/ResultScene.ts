import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { resolveTheme } from '@/config/theme';
import { audio } from '@/core/audio';
import { createBackground } from '@/core/background';
import { bus } from '@/core/EventBus';
import { NEON, TEX } from '@/core/textures';
import { oracle } from '@/ai/oracle';
import { getLevel, nextLevel } from '@/levels/worlds';
import { gameState } from '@/systems/GameState';
import { save } from '@/systems/SaveManager';
import { Button } from '@/ui/Button';
import type { RunResult } from '@/types';

/** End-of-level / game-over screen with stars and an ORACLE comment. */
export class ResultScene extends Phaser.Scene {
  private result!: RunResult;
  private cancelComment?: () => void;

  constructor() {
    super(SCENES.RESULT);
  }

  create(data: RunResult): void {
    this.result = data;
    const complete = data.outcome === 'complete';
    const level = getLevel(data.levelId);
    const next = nextLevel(data.levelId);
    // A completed final level (no next, a boss level) goes to the ending.
    const finale = complete && !next && (level?.world ?? 0) < 9;
    const best = save.bestFor(data.levelId);
    audio.attach(this);
    audio.stopMusic();

    createBackground(this, resolveTheme(complete ? 'streets' : 'core'), GAME.WIDTH);
    this.add.rectangle(0, 0, GAME.WIDTH, GAME.HEIGHT, 0x05040c, 0.6).setOrigin(0).setDepth(DEPTH.background + 1);

    this.add
      .text(GAME.WIDTH / 2, 70, complete ? 'SECTOR DECODED' : 'SIGNAL LOST', {
        fontFamily: GAME.MONO,
        fontSize: '46px',
        fontStyle: 'bold',
        color: complete ? NEON.green : NEON.red,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay)
      .setShadow(0, 0, complete ? NEON.green : NEON.red, 16, false, true);

    this.add
      .text(GAME.WIDTH / 2, 112, `${data.levelId}  ·  ${level?.name ?? ''}`, {
        fontFamily: GAME.MONO,
        fontSize: '16px',
        color: '#eaf3ff',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    // Stars pop in one by one.
    if (complete) {
      const stars = data.stars ?? 0;
      for (let i = 0; i < 3; i++) {
        const star = this.add
          .text(GAME.WIDTH / 2 + (i - 1) * 56, 160, '★', {
            fontFamily: GAME.FONT,
            fontSize: '46px',
            color: i < stars ? NEON.yellow : '#2a2f55',
          })
          .setOrigin(0.5)
          .setDepth(DEPTH.overlay)
          .setScale(0);
        this.tweens.add({
          targets: star,
          scale: 1,
          delay: 300 + i * 260,
          duration: 260,
          ease: 'Back.easeOut',
          onStart: () => {
            if (i < stars) audio.play('coin', { pitch: 1 + i * 0.25 });
          },
        });
      }
      const labels = ['all bits', 'key fragment', `under ${level?.parTime ?? 90}s`];
      this.add
        .text(GAME.WIDTH / 2, 196, labels.join('   ·   '), {
          fontFamily: GAME.MONO,
          fontSize: '11px',
          color: '#8a93b0',
        })
        .setOrigin(0.5)
        .setDepth(DEPTH.overlay);
    }

    const lines = complete
      ? [
          `data bits     ${data.levelCoins ?? 0}/${data.totalCoins ?? 0}`,
          `time          ${(data.time ?? 0).toFixed(1)}s`,
          `deaths        ${data.deaths ?? 0}`,
          `level score   ${data.levelScore ?? 0}`,
          `run score     ${data.score}`,
        ]
      : [`data bits     ${data.levelCoins ?? 0}`, `deaths        ${data.deaths ?? 0}`, `run score     ${data.score}`];

    this.add
      .text(GAME.WIDTH / 2 - 120, 220, lines.join('\n'), {
        fontFamily: GAME.MONO,
        fontSize: '14px',
        color: '#dbe7ff',
        lineSpacing: 6,
      })
      .setDepth(DEPTH.overlay);

    if (data.fragment) {
      this.add.image(GAME.WIDTH / 2 + 150, 240, TEX.fragment).setDepth(DEPTH.overlay).setScale(1.4);
    }
    if (complete && best) {
      this.add
        .text(GAME.WIDTH / 2, 350, `best: ${best.coins} bits  ·  ${best.score} pts`, {
          fontFamily: GAME.MONO,
          fontSize: '11px',
          color: '#9fb4cc',
        })
        .setOrigin(0.5)
        .setDepth(DEPTH.overlay);
    }

    // ORACLE's comment: authored now, AI version if/when it arrives.
    const comment = this.add
      .text(GAME.WIDTH / 2, 378, '', {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        color: NEON.cyan,
        align: 'center',
        wordWrap: { width: 760 },
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);
    this.cancelComment = oracle.commentOnResult(data, level?.name ?? data.levelId, (line, source) => {
      comment.setText(`ORACLE${source === 'ai' ? ' ◆' : ''}: ${line}`);
      if (source === 'ai') audio.play('oracle');
    });

    if (complete && next) {
      new Button(this, GAME.WIDTH / 2 - 135, 434, `Next: ${next.name}`, {
        primary: true,
        width: 250,
        onClick: () => this.startNext(next.id),
      }).setDepth(DEPTH.overlay);
      new Button(this, GAME.WIDTH / 2 + 135, 434, 'Retry', { width: 250, onClick: () => this.retry() }).setDepth(
        DEPTH.overlay,
      );
    } else if (finale) {
      new Button(this, GAME.WIDTH / 2, 434, 'Watch the ending', {
        primary: true,
        width: 280,
        onClick: () => this.ending(),
      }).setDepth(DEPTH.overlay);
    } else {
      new Button(this, GAME.WIDTH / 2 - 135, 434, complete ? 'Sector select' : 'Try again', {
        primary: !complete,
        width: 250,
        onClick: () => (complete ? this.toSelect() : this.retry()),
      }).setDepth(DEPTH.overlay);
      new Button(this, GAME.WIDTH / 2 + 135, 434, 'Sector select', {
        width: 250,
        onClick: () => this.toSelect(),
      }).setDepth(DEPTH.overlay);
    }

    this.add
      .text(
        GAME.WIDTH / 2,
        GAME.HEIGHT - 26,
        complete && next
          ? 'ENTER next      R retry      ESC sector select'
          : finale
            ? 'ENTER ending      R retry      ESC sector select'
            : 'ENTER / ESC sector select      R retry',
        { fontFamily: GAME.MONO, fontSize: '12px', color: '#c9d6e8' },
      )
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    this.input.keyboard?.on('keydown-ENTER', () => {
      if (complete && next) this.startNext(next.id);
      else if (finale) this.ending();
      else this.toSelect();
    });
    this.input.keyboard?.on('keydown-ESC', () => this.toSelect());
    this.input.keyboard?.on('keydown-R', () => this.retry());
    this.events.once('shutdown', () => this.cancelComment?.());
  }

  private startNext(levelId: string): void {
    gameState.startLevel(levelId);
    this.scene.start(SCENES.GAME, { levelId });
  }

  private retry(): void {
    // After a win, replay the level with the counters it started with.
    // After a game over, start a fresh run from this level.
    if (this.result.outcome === 'complete') {
      this.scene.start(SCENES.GAME, { levelId: this.result.levelId, mode: 'restart' });
      return;
    }
    gameState.startRun(this.result.levelId);
    this.scene.start(SCENES.GAME, { levelId: this.result.levelId });
  }

  private ending(): void {
    const summary = `Final score ${this.result.score}, ${save.totalStars()} stars, ${save.fragmentCount()} key fragments.`;
    gameState.reset();
    this.scene.start(SCENES.STORY, { kind: 'ending', next: SCENES.TITLE, summary });
  }

  private toSelect(): void {
    bus.emit('toast', { text: '' });
    gameState.reset();
    this.scene.start(SCENES.LEVEL_SELECT);
  }
}
