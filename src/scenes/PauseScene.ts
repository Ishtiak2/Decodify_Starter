import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { audio } from '@/core/audio';
import { NEON } from '@/core/textures';
import { Button } from '@/ui/Button';
import { input } from '@/systems/InputManager';
import { gameState } from '@/systems/GameState';

/** Pause overlay. Runs above the frozen game scene. */
export class PauseScene extends Phaser.Scene {
  private levelId = '1-1';
  private soundLabel!: Phaser.GameObjects.Text;

  constructor() {
    super(SCENES.PAUSE);
  }

  create(data: { levelId?: string }): void {
    this.levelId = data.levelId ?? '1-1';
    input.clearTransient();
    audio.attach(this);

    this.add
      .rectangle(0, 0, GAME.WIDTH, GAME.HEIGHT, 0x05040c, 0.78)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(DEPTH.overlay - 1);

    this.add
      .text(GAME.WIDTH / 2, 100, 'PAUSED', {
        fontFamily: GAME.MONO,
        fontSize: '48px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay)
      .setShadow(0, 0, NEON.cyan, 14, false, true);

    const t = gameState.levelTimeMs / 1000;
    this.add
      .text(GAME.WIDTH / 2, 146, `time ${t.toFixed(1)}s   ·   deaths ${gameState.deaths}   ·   lives ${gameState.lives}`, {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        color: '#9fb4cc',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    new Button(this, GAME.WIDTH / 2, 206, 'Resume', { primary: true, onClick: () => this.resume() }).setDepth(DEPTH.overlay);
    new Button(this, GAME.WIDTH / 2, 262, 'Restart level', { onClick: () => this.restart() }).setDepth(DEPTH.overlay);
    new Button(this, GAME.WIDTH / 2, 318, 'Quit to sector select', { onClick: () => this.quit() }).setDepth(DEPTH.overlay);

    // Sound controls
    this.soundLabel = this.add
      .text(GAME.WIDTH / 2, 380, '', { fontFamily: GAME.MONO, fontSize: '13px', color: NEON.white })
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);
    this.refreshSound();

    this.add
      .text(
        GAME.WIDTH / 2,
        440,
        'ESC/P resume   R restart   Q quit   M mute   [ ] ambience   - = sfx',
        { fontFamily: GAME.MONO, fontSize: '12px', color: '#c9d6e8' },
      )
      .setOrigin(0.5)
      .setDepth(DEPTH.overlay);

    const kb = this.input.keyboard;
    kb?.on('keydown-ESC', () => this.resume());
    kb?.on('keydown-P', () => this.resume());
    kb?.on('keydown-R', () => this.restart());
    kb?.on('keydown-Q', () => this.quit());
    kb?.on('keydown-M', () => {
      audio.toggleMute();
      this.refreshSound();
    });
    kb?.on('keydown-OPEN_BRACKET', () => this.adjust('music', -0.1));
    kb?.on('keydown-CLOSED_BRACKET', () => this.adjust('music', 0.1));
    kb?.on('keydown-MINUS', () => this.adjust('sfx', -0.1));
    kb?.on('keydown-PLUS', () => this.adjust('sfx', 0.1));
  }

  private adjust(which: 'music' | 'sfx', delta: number): void {
    if (which === 'music') audio.setMusicVolume(audio.musicVolume + delta);
    else {
      audio.setSfxVolume(audio.sfxVolume + delta);
      audio.play('coin');
    }
    this.refreshSound();
  }

  private refreshSound(): void {
    const bar = (v: number) => '█'.repeat(Math.round(v * 10)).padEnd(10, '░');
    this.soundLabel.setText(
      audio.muted
        ? 'SOUND MUTED (M)'
        : `music ${bar(audio.musicVolume)}    sfx ${bar(audio.sfxVolume)}`,
    );
  }

  private resume(): void {
    this.scene.resume(SCENES.GAME);
    this.scene.stop();
  }

  private restart(): void {
    const manager = this.scene.manager;
    manager.stop(SCENES.PAUSE);
    manager.stop(SCENES.HUD);
    manager.stop(SCENES.GAME);
    manager.start(SCENES.GAME, { levelId: this.levelId, mode: 'restart' });
  }

  private quit(): void {
    const manager = this.scene.manager;
    manager.stop(SCENES.PAUSE);
    manager.stop(SCENES.HUD);
    manager.stop(SCENES.GAME);
    manager.start(SCENES.LEVEL_SELECT);
  }
}
