import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { TEX } from '@/core/textures';
import type { GameScene } from '@/scenes/GameScene';

/**
 * The exit. Its origin is at the bottom so it always stands on the floor of
 * the tile it was placed in.
 */
export class Goal extends Phaser.Physics.Arcade.Image {
  declare body: Phaser.Physics.Arcade.StaticBody;

  /** A locked terminal (boss levels) ignores the player until unlocked. */
  locked = false;

  constructor(scene: GameScene, x: number, y: number, locked = false) {
    super(scene, x, y, TEX.goal);
    this.locked = locked;
    if (locked) this.setAlpha(0.25).setTint(0x666688);
    this.setOrigin(0.5, 1);
    this.y = y + GAME.TILE_SIZE / 2;
    this.setDepth(DEPTH.items);
    scene.add.existing(this);
    scene.physics.add.existing(this, true);

    scene.tweens.add({
      targets: this,
      scaleX: 1.04,
      duration: 1200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  unlock(): void {
    if (!this.locked) return;
    this.locked = false;
    this.clearTint();
    this.scene.tweens.add({ targets: this, alpha: 1, duration: 600 });
  }
}
