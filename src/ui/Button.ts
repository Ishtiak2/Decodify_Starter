import Phaser from 'phaser';
import { GAME } from '@/config/game';
import { audio } from '@/core/audio';

export interface ButtonOptions {
  width?: number;
  height?: number;
  primary?: boolean;
  onClick: () => void;
}

/**
 * A small labelled button used by the menus. Box + text in a container, with
 * hover/press feedback. Nothing fancy — easy to restyle.
 */
export class Button extends Phaser.GameObjects.Container {
  private bg: Phaser.GameObjects.Graphics;
  private labelText: Phaser.GameObjects.Text;
  private readonly bw: number;
  private readonly bh: number;
  private readonly normal: number;
  private readonly hover: number;
  private readonly edge: number;
  private hovered = false;
  private selected = false;

  constructor(scene: Phaser.Scene, x: number, y: number, label: string, options: ButtonOptions) {
    super(scene, x, y);

    this.bw = options.width ?? 240;
    this.bh = options.height ?? 46;
    this.normal = options.primary ? 0x5a1a6e : 0x161a33;
    this.hover = options.primary ? 0x8a2aa0 : 0x26305a;
    this.edge = options.primary ? 0xff2fd6 : 0x2ef2ff;

    this.bg = scene.add.graphics();
    this.labelText = scene.add
      .text(0, 0, label, {
        fontFamily: GAME.MONO,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#f2f6ff',
      })
      .setOrigin(0.5);

    this.add([this.bg, this.labelText]);
    this.setSize(this.bw, this.bh);
    this.setInteractive({ useHandCursor: true });
    this.redraw();

    this.on('pointerover', () => {
      this.hovered = true;
      this.redraw();
      this.pop(1.05);
      audio.play('select');
    });
    this.on('pointerout', () => {
      this.hovered = false;
      this.redraw();
      this.pop(this.selected ? 1.04 : 1);
    });
    this.on('pointerdown', () => {
      audio.unlock();
      audio.play('confirm');
      // Quick squash, then spring back.
      this.scene.tweens.add({ targets: this, scale: 0.95, duration: 60, yoyo: true, ease: 'Quad.easeOut' });
      options.onClick();
    });

    scene.add.existing(this);
  }

  setSelected(selected: boolean): void {
    if (this.selected === selected) return;
    this.selected = selected;
    this.redraw();
    this.pop(selected ? 1.04 : 1);
  }

  /** Rounded, softly shadowed panel; brighter when hovered or selected. */
  private redraw(): void {
    const lit = this.hovered || this.selected;
    const g = this.bg;
    const r = 10;
    g.clear();
    g.fillStyle(0x000000, 0.28);
    g.fillRoundedRect(-this.bw / 2 + 2, -this.bh / 2 + 4, this.bw, this.bh, r);
    g.fillStyle(lit ? this.hover : this.normal, 0.94);
    g.fillRoundedRect(-this.bw / 2, -this.bh / 2, this.bw, this.bh, r);
    g.fillStyle(0xffffff, lit ? 0.1 : 0.05);
    g.fillRoundedRect(-this.bw / 2 + 3, -this.bh / 2 + 3, this.bw - 6, this.bh / 2 - 3, { tl: r - 3, tr: r - 3, bl: 0, br: 0 });
    g.lineStyle(this.selected ? 2.5 : 1.5, this.selected ? 0xffe14d : this.edge, lit ? 1 : 0.65);
    g.strokeRoundedRect(-this.bw / 2, -this.bh / 2, this.bw, this.bh, r);
  }

  private pop(scale: number): void {
    this.scene.tweens.killTweensOf(this);
    this.scene.tweens.add({ targets: this, scale, duration: 160, ease: 'Back.easeOut' });
  }
}
