import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { audio } from '@/core/audio';
import { bus } from '@/core/EventBus';
import { TEX } from '@/core/textures';
import { Enemy } from '@/entities/Enemy';
import type { GameScene } from '@/scenes/GameScene';

type BossState = 'intro' | 'hover' | 'slam' | 'stunned' | 'rise' | 'dead';

/**
 * NULL, the final boss.
 *
 * Loop: hover above the arena and fire data shots -> slam down -> sit stunned
 * (the only time it can be stomped or dashed) -> rise. Each hit makes it
 * faster; below half health it fires spreads.
 */
export class NullBoss extends Enemy {
  readonly maxHp = 6;
  hp = 6;
  private mode: BossState = 'intro';
  private stateUntil = 0;
  private nextShotAt = 0;
  private shotsLeft = 3;
  private readonly hoverY: number;
  private readonly floorLimit: number;

  constructor(scene: GameScene, x: number, y: number) {
    super(scene, x, y, TEX.boss, 0);
    scene.groups.enemies.add(this);
    this.body.setAllowGravity(false);
    this.body.setSize(46, 46);
    this.body.setOffset(9, 9);
    this.setDepth(DEPTH.enemies + 1);
    this.hoverY = y;
    this.floorLimit = y + 420;
    this.points = 2000;
    this.stateUntil = scene.time.now + 1600;
    this.setAlpha(0);
    scene.tweens.add({ targets: this, alpha: 1, duration: 900 });
    audio.play('boss-intro');
    // Let the HUD (launched in the same frame) subscribe first.
    scene.time.delayedCall(200, () => bus.emit('boss:health', { hp: this.hp, max: this.maxHp }));
  }

  override get vulnerable(): boolean {
    return this.alive && this.mode === 'stunned';
  }

  private get rage(): number {
    return 1 + (this.maxHp - this.hp) * 0.15;
  }

  protected tick(time: number): void {
    const scene = this.scene as GameScene;
    const player = scene.player;
    if (!player) return;

    switch (this.mode) {
      case 'intro':
        this.setVelocity(0, 0);
        if (time > this.stateUntil) this.enter('hover', time);
        break;

      case 'hover': {
        const tx = player.x;
        this.setVelocity(
          Phaser.Math.Clamp((tx - this.x) * 1.6, -160 * this.rage, 160 * this.rage),
          (this.hoverY + Math.sin(time / 300) * 12 - this.y) * 4,
        );
        if (time > this.nextShotAt && !player.dead) {
          this.fire(player.x, player.y);
          this.shotsLeft -= 1;
          this.nextShotAt = time + 1200 / this.rage;
        }
        if (this.shotsLeft <= 0 && (Math.abs(player.x - this.x) < 60 || time > this.stateUntil)) {
          this.enter('slam', time);
        }
        break;
      }

      case 'slam':
        this.setVelocity(0, 620);
        if (this.body.blocked.down || this.y > this.floorLimit) {
          scene.cameras.main.shake(220, 0.012);
          audio.crunch();
          scene.events.emit('boss-slam', this.x, this.body.bottom);
          this.enter('stunned', time);
        }
        break;

      case 'stunned':
        this.setVelocity(0, 0);
        this.setAlpha(0.65 + 0.35 * Math.sin(time / 40));
        if (time > this.stateUntil) this.enter('rise', time);
        break;

      case 'rise':
        this.setVelocity(0, -260);
        if (this.y <= this.hoverY) this.enter('hover', time);
        break;

      case 'dead':
        this.setVelocity(0, 0);
        break;
    }
  }

  private enter(state: BossState, time: number): void {
    this.mode = state;
    this.setAlpha(1);
    if (state === 'hover') {
      this.shotsLeft = this.hp <= 3 ? 4 : 3;
      this.nextShotAt = time + 600;
      // Slam anyway if the player keeps away for too long.
      this.stateUntil = time + 4200 / this.rage;
      this.setFrame(this.hp <= 3 ? 1 : 0);
    }
    if (state === 'stunned') {
      this.stateUntil = time + 1700 / Math.sqrt(this.rage);
      this.setFrame(0);
    }
  }

  private fire(tx: number, ty: number): void {
    const scene = this.scene as GameScene;
    const angle = Phaser.Math.Angle.Between(this.x, this.y, tx, ty);
    const spread = this.hp <= 3 ? [-0.3, 0, 0.3] : [0];
    for (const offset of spread) {
      const shot = scene.physics.add.image(this.x, this.y + 10, TEX.bossShot);
      scene.groups.bossShots.add(shot);
      const body = shot.body as Phaser.Physics.Arcade.Body;
      body.setAllowGravity(false);
      body.setCircle(5, 3, 3);
      const speed = 230 * this.rage;
      body.setVelocity(Math.cos(angle + offset) * speed, Math.sin(angle + offset) * speed);
      shot.setDepth(DEPTH.effects);
      scene.time.delayedCall(4000, () => shot.destroy());
    }
    audio.play('boss-shot');
  }

  override hit(): boolean {
    if (!this.vulnerable) return false;
    this.hp -= 1;
    bus.emit('boss:health', { hp: this.hp, max: this.maxHp });
    audio.play('boss-hit');
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(90, () => this.clearTint());

    if (this.hp <= 0) {
      this.mode = 'dead';
      this.alive = false;
      this.body.checkCollision.none = true;
      const scene = this.scene as GameScene;
      scene.cameras.main.shake(600, 0.02);
      scene.cameras.main.flash(400, 255, 47, 214);
      this.scene.tweens.add({
        targets: this,
        angle: 720,
        scale: 0.1,
        alpha: 0,
        duration: 1400,
        ease: 'Cubic.easeIn',
        onComplete: () => {
          bus.emit('boss:defeated', { levelId: scene.levelDef.id });
          this.destroy();
        },
      });
      return true;
    }
    this.enter('rise', this.scene.time.now);
    return false;
  }
}
