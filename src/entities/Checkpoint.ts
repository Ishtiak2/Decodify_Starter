import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { TEX } from '@/core/textures';
import type { GameScene } from '@/scenes/GameScene';

/**
 * Save beacon. Touch it and a death respawns you here, with your bits and
 * score rolled back to this moment (so respawned pickups can't be farmed).
 */
export class Checkpoint extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.StaticBody;

  active_ = false;
  readonly tileX: number;
  readonly tileY: number;

  constructor(scene: GameScene, x: number, y: number) {
    super(scene, x, y, TEX.beacon, 0);
    this.tileX = Math.floor(x / GAME.TILE_SIZE);
    this.tileY = Math.floor(y / GAME.TILE_SIZE);
    scene.add.existing(this);
    scene.physics.add.existing(this, true);
    this.setDepth(DEPTH.items);
    this.body.setSize(20, 30);
    scene.groups.checkpoints.add(this);
  }

  /** Light the beacon. Returns false if it was already lit. */
  activate(): boolean {
    if (this.active_) return false;
    this.active_ = true;
    this.setFrame(1);
    this.scene.tweens.add({ targets: this, scaleY: 1.25, duration: 90, yoyo: true });
    return true;
  }

  /** Shown already lit when you respawn at it. */
  setLit(): void {
    this.active_ = true;
    this.setFrame(1);
  }
}
