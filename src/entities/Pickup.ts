import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { TEX } from '@/core/textures';
import type { GameScene } from '@/scenes/GameScene';

export type PickupKind = 'fragment' | 'life';

/**
 * Non-score pickups: the hidden key fragment (one per level) and the rare
 * extra life. They have their own group and handler in GameScene.
 */
export class Pickup extends Phaser.Physics.Arcade.Image {
  declare body: Phaser.Physics.Arcade.Body;

  collected = false;

  constructor(
    scene: GameScene,
    x: number,
    y: number,
    readonly kind: PickupKind,
  ) {
    super(scene, x, y, kind === 'fragment' ? TEX.fragment : TEX.life);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setDepth(DEPTH.items);
    scene.groups.pickups.add(this);
    this.body.setAllowGravity(false);
    this.body.setSize(18, 18);

    scene.tweens.add({
      targets: this,
      y: y - 6,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    if (kind === 'fragment') {
      scene.tweens.add({ targets: this, angle: 360, duration: 3000, repeat: -1 });
    }
  }

  collect(): boolean {
    if (this.collected) return false;
    this.collected = true;
    this.body.enable = false;
    this.scene.tweens.killTweensOf(this);
    this.scene.tweens.add({
      targets: this,
      y: this.y - 30,
      alpha: 0,
      scale: 2.2,
      duration: 380,
      onComplete: () => this.destroy(),
    });
    return true;
  }
}
