import { TEX } from '@/core/textures';
import { Enemy } from '@/entities/Enemy';
import type { GameScene } from '@/scenes/GameScene';

/**
 * Ceiling Bug: clings upside-down to a ceiling and patrols it. When BYTE
 * passes underneath, it lets go and drops, then hunts along the floor.
 *
 * Place it in the empty tile directly under a ceiling.
 */
export class CeilingBug extends Enemy {
  private dir = -1;
  private clinging = true;

  constructor(scene: GameScene, x: number, y: number) {
    super(scene, x, y, TEX.crawler, 0);
    scene.groups.enemies.add(this);
    this.body.setSize(24, 18);
    this.body.setOffset(4, 12);
    this.body.setAllowGravity(false);
    this.setFlipY(true);
    this.points = 150;
    this.speed = 55;
    this.play('crawler-walk');
  }

  protected tick(): void {
    const scene = this.scene as GameScene;
    const level = scene.level;
    const player = scene.player;
    if (!level || !player) return;

    if (this.clinging) {
      // Patrol the ceiling: turn where the ceiling ends or at walls.
      const aheadX = this.x + this.dir * (this.body.halfWidth + 4);
      const ceilingY = this.body.top - 6;
      if (!level.isSolidAt(aheadX, ceilingY) || level.isSolidAt(aheadX, this.y)) this.dir *= -1;
      this.setVelocity(this.dir * this.speed, 0);
      this.setFlipX(this.dir > 0);

      const below = player.y > this.y && player.y - this.y < 260;
      if (below && Math.abs(player.x - this.x) < 26 && !player.dead) this.drop();
      return;
    }

    // On the floor: chase the player, turn at walls and ledges.
    if (this.body.blocked.down) {
      const want = player.x < this.x ? -1 : 1;
      if (Math.abs(player.x - this.x) > 8) this.dir = want;
      if (this.body.blocked.left) this.dir = 1;
      if (this.body.blocked.right) this.dir = -1;
      const aheadX = this.x + this.dir * (this.body.halfWidth + 4);
      if (!level.isSolidAt(aheadX, this.body.bottom + 4)) this.dir *= -1;
      this.setVelocityX(this.dir * this.speed * 1.4);
      this.setFlipX(this.dir > 0);
    }
  }

  private drop(): void {
    this.clinging = false;
    this.setFlipY(false);
    this.body.setOffset(4, 2);
    this.body.setAllowGravity(true);
    this.setVelocity(0, 60);
    this.scene.tweens.add({ targets: this, angle: { from: -20, to: 0 }, duration: 200 });
  }
}
