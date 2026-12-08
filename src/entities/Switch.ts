import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { TEX } from '@/core/textures';
import type { GameScene } from '@/scenes/GameScene';

/**
 * Firewall switch. Touching it flips every red and blue firewall block in the
 * level. It re-arms only after the player has stepped away, so standing on it
 * never flickers the blocks.
 */
export class FirewallSwitch extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.StaticBody;

  private armed = true;
  private touchedAt = 0;

  constructor(scene: GameScene, x: number, y: number) {
    super(scene, x, y, TEX.switcher, 0);
    scene.add.existing(this);
    scene.physics.add.existing(this, true);
    this.setDepth(DEPTH.items);
    this.body.setSize(22, 20);
    this.body.setOffset(5, 12);
    scene.groups.switches.add(this);
  }

  /** Called every frame the player overlaps. Returns true when it fires. */
  touch(time: number): boolean {
    this.touchedAt = time;
    if (!this.armed) return false;
    this.armed = false;
    this.scene.tweens.add({ targets: this, scaleY: 0.7, duration: 70, yoyo: true });
    return true;
  }

  /** Re-arm once nobody has touched it for a moment. */
  override preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    if (!this.armed && time - this.touchedAt > 250) this.armed = true;
  }

  showPhase(phase: 'red' | 'blue'): void {
    this.setFrame(phase === 'red' ? 0 : 1);
  }
}
