import { TEX } from '@/core/textures';
import { Enemy } from '@/entities/Enemy';
import type { GameScene } from '@/scenes/GameScene';

/**
 * Packet Drone: hovers in a figure-eight around its post. When BYTE walks
 * underneath, it locks on and dives, then climbs back to its post.
 */
export class Drone extends Enemy {
  private readonly homeX: number;
  private readonly homeY: number;
  private mode: 'hover' | 'dive' | 'return' = 'hover';
  private cooldownUntil = 0;
  private readonly range: number;

  constructor(scene: GameScene, x: number, y: number, rangeTiles = 2) {
    super(scene, x, y, TEX.drone, 0);
    scene.groups.enemies.add(this);
    this.body.setAllowGravity(false);
    if (this.width > 32) {
      // Warped City drone sheet (56×52): hitbox around the hull.
      this.body.setSize(26, 30);
      this.body.setOffset(15, 10);
    } else {
      this.body.setSize(22, 18);
      this.body.setOffset(5, 8);
    }
    this.homeX = x;
    this.homeY = y;
    this.range = rangeTiles * 32;
    this.points = 200;
    this.play('drone-fly');
  }

  protected tick(time: number): void {
    const player = (this.scene as GameScene).player;
    if (!player) return;

    if (this.mode === 'hover') {
      const tx = this.homeX + Math.sin(time / 900) * this.range;
      const ty = this.homeY + Math.sin(time / 450) * 10;
      this.setVelocity((tx - this.x) * 4, (ty - this.y) * 4);
      this.setFlipX(player.x > this.x);
      const dx = Math.abs(player.x - this.x);
      const dy = player.y - this.y;
      if (time > this.cooldownUntil && dx < 40 && dy > 30 && dy < 260 && !player.dead) {
        this.mode = 'dive';
        this.setTint(0xff6b8a);
      }
      return;
    }

    if (this.mode === 'dive') {
      this.setVelocity(0, 380);
      if (this.body.blocked.down || this.y > this.homeY + 280) {
        this.mode = 'return';
        this.clearTint();
      }
      return;
    }

    // return
    this.setVelocity((this.homeX - this.x) * 3, -160);
    if (this.y <= this.homeY + 4) {
      this.mode = 'hover';
      this.cooldownUntil = time + 1400;
    }
  }
}
