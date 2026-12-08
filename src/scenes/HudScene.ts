import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { bus } from '@/core/EventBus';
import { NEON, TEX } from '@/core/textures';
import { oracle } from '@/ai/oracle';
import { getLevel } from '@/levels/worlds';
import { gameState } from '@/systems/GameState';
import { TouchControls } from '@/ui/TouchControls';
import type { GameScene } from '@/scenes/GameScene';

/**
 * Heads-up display, running as a parallel scene above the game.
 *
 * It listens to the event bus rather than reaching into GameScene, so it
 * stays replaceable. Shows bits, score, lives, timer, dash charge, key
 * fragment, boss health, the AI badge and ORACLE's messages.
 */
export class HudScene extends Phaser.Scene {
  private coinsText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private timeText!: Phaser.GameObjects.Text;
  private hearts: Phaser.GameObjects.Image[] = [];
  private fragmentIcon!: Phaser.GameObjects.Image;
  private dashPip?: Phaser.GameObjects.Container;
  private dashFill?: Phaser.GameObjects.Rectangle;
  private aiBadge!: Phaser.GameObjects.Text;
  private toast!: Phaser.GameObjects.Text;
  private oraclePanel!: Phaser.GameObjects.Container;
  private oracleText!: Phaser.GameObjects.Text;
  private oracleTag!: Phaser.GameObjects.Text;
  private oracleHideTimer?: Phaser.Time.TimerEvent;
  private typeTimer?: Phaser.Time.TimerEvent;
  private bossBar?: Phaser.GameObjects.Container;
  private bossFill?: Phaser.GameObjects.Rectangle;
  private touch?: TouchControls;
  private unsubscribers: Array<() => void> = [];
  private levelId = '';
  private totalCoins = 0;

  constructor() {
    super(SCENES.HUD);
  }

  create(data: { levelId?: string }): void {
    this.levelId = data.levelId ?? gameState.currentLevelId;
    const level = getLevel(this.levelId);
    this.totalCoins = (level?.objects ?? []).filter((o) => o.type === 'coin').length;
    this.hearts = [];

    // --- top bar ---------------------------------------------------------
    const bar = this.add.graphics().setDepth(DEPTH.hud - 1);
    bar.fillStyle(0x07060f, 0.72);
    bar.fillRect(0, 0, GAME.WIDTH, 50);
    bar.fillStyle(0x2ef2ff, 0.7);
    bar.fillRect(0, 50, GAME.WIDTH, 1);
    bar.fillStyle(0xff2fd6, 0.35);
    bar.fillRect(0, 51, GAME.WIDTH, 1);

    this.add.image(26, 25, TEX.coin).setDepth(DEPTH.hud);
    this.coinsText = this.text(44, 25, '', 18, NEON.yellow).setOrigin(0, 0.5);
    this.scoreText = this.text(150, 25, '', 14, NEON.white, true).setOrigin(0, 0.5);

    this.add
      .text(GAME.WIDTH / 2, 14, level ? `${level.id}  ·  ${level.name.toUpperCase()}` : '', {
        fontFamily: GAME.MONO,
        fontSize: '14px',
        fontStyle: 'bold',
        color: NEON.cyan,
      })
      .setOrigin(0.5, 0)
      .setDepth(DEPTH.hud)
      .setShadow(0, 0, NEON.cyan, 6, false, true);
    this.timeText = this.text(GAME.WIDTH / 2, 36, '', 12, '#9fb4cc', true).setOrigin(0.5);

    const heartsX = GAME.WIDTH - 290;
    for (let i = 0; i < gameState.maxLives; i++) {
      this.hearts.push(this.add.image(heartsX + i * 22, 25, TEX.life).setScale(0.75).setDepth(DEPTH.hud));
    }

    this.fragmentIcon = this.add
      .image(GAME.WIDTH - 148, 25, TEX.fragment)
      .setDepth(DEPTH.hud)
      .setAlpha(0.2);

    this.aiBadge = this.add
      .text(GAME.WIDTH - 82, 25, 'AI …', {
        fontFamily: GAME.MONO,
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#9fb4cc',
        backgroundColor: '#1a1f3a',
        padding: { x: 5, y: 3 },
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud);
    this.setAiBadge(oracle.online);

    this.add
      .text(GAME.WIDTH - 24, 25, '❚❚', { fontFamily: GAME.MONO, fontSize: '16px', color: '#ffffff' })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.pauseGame());

    // --- dash charge ---------------------------------------------------------
    if (level?.abilities?.includes('dash')) {
      const bg = this.add.rectangle(0, 0, 70, 8, 0x1a1f3a).setOrigin(0, 0.5);
      this.dashFill = this.add.rectangle(0, 0, 70, 8, 0x2ef2ff).setOrigin(0, 0.5);
      const label = this.add
        .text(0, -12, 'DASH [SHIFT]', { fontFamily: GAME.MONO, fontSize: '9px', color: NEON.cyan })
        .setOrigin(0, 0.5);
      this.dashPip = this.add.container(GAME.WIDTH - 96, 72, [bg, this.dashFill, label]).setDepth(DEPTH.hud);
    }

    // --- toast ------------------------------------------------------------
    this.toast = this.add
      .text(GAME.WIDTH / 2, GAME.HEIGHT - 44, '', {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        color: '#ffffff',
        backgroundColor: '#07060fcc',
        padding: { x: 14, y: 8 },
        align: 'center',
        wordWrap: { width: 640 },
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.hud)
      .setAlpha(0);

    this.buildOraclePanel();
    this.refreshStats();

    this.unsubscribers.push(
      bus.on('coins:changed', () => this.refreshStats(true)),
      bus.on('score:changed', () => this.refreshStats()),
      bus.on('lives:changed', () => this.refreshStats()),
      bus.on('toast', ({ text }) => this.showToast(text)),
      bus.on('oracle:say', ({ text, source }) => this.showOracle(text, source ?? 'authored')),
      bus.on('ai:status', ({ online }) => this.setAiBadge(online)),
      bus.on('fragment:collected', () => this.lightFragment()),
      bus.on('dash:changed', ({ ready }) => this.setDash(ready)),
      bus.on('boss:health', ({ hp, max }) => this.setBoss(hp, max)),
    );
    if (gameState.fragmentFound) this.fragmentIcon.setAlpha(1);

    if (level?.hint) {
      this.time.delayedCall(600, () => this.showToast(level.hint ?? ''));
    }

    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) {
      this.touch = new TouchControls(this);
    }

    this.events.once('shutdown', () => {
      this.unsubscribers.forEach((off) => off());
      this.unsubscribers = [];
      this.touch?.destroy();
      this.touch = undefined;
      this.bossBar = undefined;
    });
  }

  override update(): void {
    const t = gameState.levelTimeMs / 1000;
    const m = Math.floor(t / 60);
    const s = (t % 60).toFixed(1).padStart(4, '0');
    this.timeText.setText(`${m}:${s}`);
  }

  private text(x: number, y: number, value: string, size: number, color: string, mono = false) {
    return this.add
      .text(x, y, value, {
        fontFamily: mono ? GAME.MONO : GAME.FONT,
        fontSize: `${size}px`,
        fontStyle: 'bold',
        color,
      })
      .setDepth(DEPTH.hud);
  }

  private refreshStats(pulse = false): void {
    this.coinsText.setText(`${gameState.levelCoins}/${this.totalCoins}`);
    this.scoreText.setText(`SCORE ${String(gameState.score).padStart(6, '0')}`);
    this.hearts.forEach((heart, i) => {
      const filled = i < gameState.lives;
      heart.setAlpha(filled ? 1 : 0.15).setVisible(i < Math.max(3, gameState.lives));
    });
    if (pulse) {
      this.tweens.killTweensOf(this.coinsText);
      this.coinsText.setScale(1.3);
      this.tweens.add({ targets: this.coinsText, scale: 1, duration: 160 });
    }
  }

  private setAiBadge(online: boolean): void {
    this.aiBadge
      .setText(online ? 'AI ONLINE' : 'AI OFFLINE')
      .setColor(online ? NEON.green : '#8a93b0')
      .setBackgroundColor(online ? '#0b2a1d' : '#1a1f3a');
  }

  private lightFragment(): void {
    this.fragmentIcon.setAlpha(1).setScale(2);
    this.tweens.add({ targets: this.fragmentIcon, scale: 1, duration: 400, ease: 'Back.easeOut' });
  }

  private setDash(ready: boolean): void {
    if (!this.dashFill) return;
    this.tweens.killTweensOf(this.dashFill);
    if (ready) {
      this.dashFill.width = 70;
      this.dashFill.setFillStyle(0x2ef2ff);
    } else {
      this.dashFill.width = 0;
      this.dashFill.setFillStyle(0x3a4270);
    }
  }

  private setBoss(hp: number, max: number): void {
    if (!this.bossBar) {
      const bg = this.add.rectangle(0, 0, 404, 18, 0x07060f, 0.85).setStrokeStyle(2, 0xff2fd6);
      this.bossFill = this.add.rectangle(-200, 0, 400, 12, 0xff2fd6).setOrigin(0, 0.5);
      const label = this.add
        .text(-212, 0, 'NULL', {
          fontFamily: GAME.MONO,
          fontSize: '13px',
          fontStyle: 'bold',
          color: NEON.magenta,
        })
        .setOrigin(1, 0.5);
      this.bossBar = this.add
        .container(GAME.WIDTH / 2, GAME.HEIGHT - 16, [bg, this.bossFill, label])
        .setDepth(DEPTH.hud);
    }
    if (this.bossFill) {
      this.tweens.add({ targets: this.bossFill, width: Math.max(0, (hp / max) * 400), duration: 250 });
    }
    if (hp <= 0) this.tweens.add({ targets: this.bossBar, alpha: 0, delay: 800, duration: 600 });
  }

  /* ------------------------------------------------------------- ORACLE */

  private buildOraclePanel(): void {
    const w = 440;
    const bg = this.add.graphics();
    bg.fillStyle(0x07060f, 0.7);
    bg.fillRoundedRect(0, 0, w, 64, 8);
    bg.lineStyle(1, 0x2ef2ff, 0.7);
    bg.strokeRoundedRect(0, 0, w, 64, 8);
    const icon = this.add.image(32, 32, TEX.oracle).setScale(1.3);
    this.tweens.add({ targets: icon, y: 29, duration: 900, yoyo: true, repeat: -1 });
    const name = this.add.text(60, 8, 'ORACLE', {
      fontFamily: GAME.MONO,
      fontSize: '11px',
      fontStyle: 'bold',
      color: NEON.cyan,
    });
    this.oracleTag = this.add.text(118, 8, '', {
      fontFamily: GAME.MONO,
      fontSize: '9px',
      color: NEON.green,
    });
    this.oracleText = this.add.text(60, 24, '', {
      fontFamily: GAME.MONO,
      fontSize: '12px',
      color: NEON.white,
      wordWrap: { width: w - 72 },
      lineSpacing: 2,
    });
    this.oraclePanel = this.add
      .container(16, 86, [bg, icon, name, this.oracleTag, this.oracleText])
      .setDepth(DEPTH.hud)
      .setAlpha(0);
  }

  private showOracle(text: string, source: 'ai' | 'authored'): void {
    this.oracleHideTimer?.remove();
    this.typeTimer?.remove();
    this.oracleTag.setText(source === 'ai' ? '◆ LIVE (GEMINI)' : '');
    this.oracleText.setText('');
    this.tweens.killTweensOf(this.oraclePanel);
    // Slide in from the left if hidden, otherwise just stay put.
    if (this.oraclePanel.alpha < 0.05) this.oraclePanel.setX(-12);
    this.tweens.add({ targets: this.oraclePanel, alpha: 1, x: 16, duration: 260, ease: 'Cubic.easeOut' });

    let i = 0;
    this.typeTimer = this.time.addEvent({
      delay: 22,
      repeat: text.length - 1,
      callback: () => {
        i += 1;
        this.oracleText.setText(text.slice(0, i));
      },
    });

    this.oracleHideTimer = this.time.delayedCall(4500 + text.length * 35, () => {
      this.tweens.add({ targets: this.oraclePanel, alpha: 0, x: 4, duration: 450, ease: 'Sine.easeIn' });
    });
  }

  private showToast(text: string): void {
    this.tweens.killTweensOf(this.toast);
    if (!text) {
      this.toast.setAlpha(0);
      return;
    }
    this.toast.setText(text).setAlpha(0);
    this.tweens.add({
      targets: this.toast,
      alpha: 1,
      duration: 180,
      onComplete: () => {
        this.tweens.add({ targets: this.toast, alpha: 0, delay: 4200, duration: 400 });
      },
    });
  }

  private pauseGame(): void {
    const game = this.scene.get(SCENES.GAME) as GameScene | null;
    game?.pauseGame();
  }
}
