import Phaser from 'phaser';
import { GAME, SCENES } from '@/config/game';
import { loadTuningOverrides } from '@/config/physics';
import { resolveTheme } from '@/config/theme';
import { registerAnimations } from '@/core/animations';
import { applyImageOverrides, preloadOptionalAssets } from '@/core/assets';
import { audio } from '@/core/audio';
import { createBackground } from '@/core/background';
import { bus } from '@/core/EventBus';
import { createGameTextures, NEON } from '@/core/textures';
import { oracle } from '@/ai/oracle';
import { PLAYER_SPEC } from '@/content/player';
import { save } from '@/systems/SaveManager';
import { Button } from '@/ui/Button';

/**
 * Boot: build the generated art and restore tuning, then move on.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENES.BOOT);
  }

  create(): void {
    loadTuningOverrides();
    createGameTextures(this);
    this.scene.start(SCENES.PRELOAD);
  }
}

/**
 * Preload: optional files from `src/assets/` (see src/core/assets.ts). With no
 * files present this scene is instant.
 */
export class PreloadScene extends Phaser.Scene {
  constructor() {
    super(SCENES.PRELOAD);
  }

  preload(): void {
    const bar = this.add.rectangle(GAME.WIDTH / 2 - 150, GAME.HEIGHT / 2, 0, 6, 0x2ef2ff).setOrigin(0, 0.5);
    this.load.on('progress', (p: number) => (bar.width = 300 * p));
    preloadOptionalAssets(this);
  }

  create(): void {
    applyImageOverrides(this);
    // Animations are registered after preload so file sprites exist by now.
    registerAnimations(this, PLAYER_SPEC);
    this.scene.start(SCENES.TITLE);
  }
}

export class TitleScene extends Phaser.Scene {
  private resetArmed = false;
  private footer!: Phaser.GameObjects.Text;
  private buttons: Button[] = [];
  private selected = 0;

  constructor() {
    super(SCENES.TITLE);
  }

  create(): void {
    createBackground(this, resolveTheme('streets'), GAME.WIDTH);
    audio.attach(this);
    this.buttons = [];
    this.selected = 0;

    const cx = GAME.WIDTH / 2;

    // Glitch logo: three offset copies (magenta, cyan, white).
    const style = {
      fontFamily: GAME.MONO,
      fontSize: '76px',
      fontStyle: 'bold',
      color: '#ffffff',
    };
    const magenta = this.add.text(cx - 3, 120, 'DECODIFY', { ...style, color: NEON.magenta }).setOrigin(0.5).setAlpha(0.8);
    const cyan = this.add.text(cx + 3, 120, 'DECODIFY', { ...style, color: NEON.cyan }).setOrigin(0.5).setAlpha(0.8);
    const logo = this.add
      .text(cx, 120, 'DECODIFY', style)
      .setOrigin(0.5)
      .setShadow(0, 0, NEON.magenta, 18, false, true);
    this.time.addEvent({
      delay: 120,
      loop: true,
      callback: () => {
        const glitch = Math.random() < 0.12;
        magenta.x = cx - 3 + (glitch ? Phaser.Math.Between(-10, 10) : 0);
        cyan.x = cx + 3 + (glitch ? Phaser.Math.Between(-10, 10) : 0);
        logo.setAlpha(glitch ? 0.75 : 1);
      },
    });

    this.add
      .text(cx, 178, 'R E S T O R E   T H E   S O U R C E', {
        fontFamily: GAME.MONO,
        fontSize: '16px',
        color: NEON.yellow,
      })
      .setOrigin(0.5);

    const hero = this.add.sprite(cx - 250, 300, PLAYER_SPEC.texture, 0).setScale(PLAYER_SPEC.titleScale ?? 3);
    hero.play('player-run');
    this.tweens.add({ targets: hero, y: 290, duration: 300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const eye = this.add.image(cx + 250, 290, 'oracle').setScale(3);
    this.tweens.add({ targets: eye, y: 276, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    const items: Array<[string, () => void, boolean]> = [
      ['PLAY', () => this.play(), true],
      ['STORY', () => this.story(), false],
      ['GLITCH LAB  (AI LEVELS)', () => this.lab(), false],
    ];
    items.forEach(([label, onClick, primary], i) => {
      const b = new Button(this, cx, 262 + i * 56, label, { onClick, primary, width: 300 });
      b.on('pointerover', () => this.select(i));
      this.buttons.push(b);
    });
    this.select(0);

    this.add
      .text(cx, 440, 'A/D move   SPACE jump   SHIFT dash   S/↓ drop   ESC pause   M mute', {
        fontFamily: GAME.MONO,
        fontSize: '12px',
        color: '#c9d6ff',
      })
      .setOrigin(0.5);

    const ai = this.add
      .text(cx, 470, oracle.online ? 'ORACLE: ONLINE (Gemini)' : 'ORACLE: offline mode, authored content', {
        fontFamily: GAME.MONO,
        fontSize: '11px',
        color: oracle.online ? NEON.green : '#8a93b0',
      })
      .setOrigin(0.5);
    const off = bus.on('ai:status', ({ online }) =>
      ai
        .setText(online ? 'ORACLE: ONLINE (Gemini)' : 'ORACLE: offline mode, authored content')
        .setColor(online ? NEON.green : '#8a93b0'),
    );
    this.events.once('shutdown', off);

    this.footer = this.add
      .text(cx, GAME.HEIGHT - 24, this.footerText(), {
        fontFamily: GAME.MONO,
        fontSize: '11px',
        color: '#8a93b0',
      })
      .setOrigin(0.5);

    const kb = this.input.keyboard;
    kb?.on('keydown', () => {
      audio.unlock();
      audio.playMusic('title');
    });
    this.input.on('pointerdown', () => {
      audio.unlock();
      audio.playMusic('title');
    });
    kb?.on('keydown-UP', () => this.select(this.selected - 1));
    kb?.on('keydown-DOWN', () => this.select(this.selected + 1));
    kb?.on('keydown-ENTER', () => this.activate());
    kb?.on('keydown-SPACE', () => this.activate());
    kb?.on('keydown-S', () => this.story());
    kb?.on('keydown-G', () => this.lab());
    kb?.on('keydown-M', () => audio.toggleMute());
    kb?.on('keydown-R', () => this.resetProgress());
  }

  private footerText(): string {
    const frags = save.fragmentCount();
    const stars = save.totalStars();
    return `★ ${stars}   ◆ ${frags} fragments   ·   Decode December 2026   ·   R twice erases progress`;
  }

  private select(index: number): void {
    const n = this.buttons.length;
    this.selected = (index + n) % n;
    this.buttons.forEach((b, i) => b.setSelected(i === this.selected));
  }

  private activate(): void {
    audio.play('confirm');
    if (this.selected === 1) this.story();
    else if (this.selected === 2) this.lab();
    else this.play();
  }

  private play(): void {
    this.scene.start(SCENES.LEVEL_SELECT);
  }

  private story(): void {
    this.scene.start(SCENES.STORY, { kind: 'intro', next: SCENES.LEVEL_SELECT });
  }

  private lab(): void {
    this.scene.start(SCENES.LAB);
  }

  private resetProgress(): void {
    if (!this.resetArmed) {
      this.resetArmed = true;
      this.footer.setText('Press R again to erase saved progress').setColor('#ff8aa0');
      this.time.delayedCall(2500, () => {
        this.resetArmed = false;
        this.footer.setText(this.footerText()).setColor('#8a93b0');
      });
      return;
    }

    save.reset();
    this.resetArmed = false;
    this.footer.setText('Progress erased.').setColor(NEON.green);
  }
}
