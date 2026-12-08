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
  private bg: Phaser.GameObjects.Rectangle;
  private labelText: Phaser.GameObjects.Text;
  private normal: number;
  private hover: number;

  constructor(scene: Phaser.Scene, x: number, y: number, label: string, options: ButtonOptions) {
    super(scene, x, y);

    const width = options.width ?? 240;
    const height = options.height ?? 46;
    this.normal = options.primary ? 0x5a1a6e : 0x161a33;
    this.hover = options.primary ? 0x8a2aa0 : 0x26305a;

    this.bg = scene.add.rectangle(0, 0, width, height, this.normal, 0.95).setOrigin(0.5);
    this.bg.setStrokeStyle(2, options.primary ? 0xff2fd6 : 0x2ef2ff, 0.7);

    this.labelText = scene.add
      .text(0, 0, label, {
        fontFamily: GAME.MONO,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#f2f6ff',
      })
      .setOrigin(0.5);

    this.add([this.bg, this.labelText]);
    this.setSize(width, height);
    this.setInteractive({ useHandCursor: true });

    this.on('pointerover', () => {
      this.bg.setFillStyle(this.hover);
      audio.play('select');
    });
    this.on('pointerout', () => this.bg.setFillStyle(this.normal));
    this.on('pointerdown', () => {
      this.bg.setFillStyle(this.normal);
      audio.unlock();
      audio.play('confirm');
      options.onClick();
    });

    scene.add.existing(this);
  }

  setSelected(selected: boolean): void {
    this.bg.setFillStyle(selected ? this.hover : this.normal);
    this.bg.setStrokeStyle(selected ? 3 : 2, selected ? 0xffe14d : 0x2ef2ff, selected ? 1 : 0.7);
  }
}
