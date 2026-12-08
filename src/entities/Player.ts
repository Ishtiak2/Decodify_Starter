import Phaser from 'phaser';
import { DEPTH } from '@/config/game';
import { TUNING } from '@/config/physics';
import { audio } from '@/core/audio';
import { bus } from '@/core/EventBus';
import { input } from '@/systems/InputManager';
import { approach } from '@/utils/math';
import type { PlayerSpec } from '@/content/player';

export const PLAYER_ANIM = {
  idle: 'player-idle',
  run: 'player-run',
  jump: 'player-jump',
  fall: 'player-fall',
  hurt: 'player-hurt',
} as const;

/**
 * The reference character controller.
 *
 * The feel comes from four things working together:
 *   1. acceleration toward a target speed (not instant velocity)
 *   2. a variable-height jump (release early to cut the jump)
 *   3. coyote time (jump shortly after leaving a ledge)
 *   4. a jump buffer (press slightly before landing)
 *
 * All numbers live in src/config/physics.ts and are live-editable with `~`.
 *
 * Want your own hero? Subclass this in src/content/player.ts and override
 * `update()` — see docs/EXTENDING.md.
 */
export class Player extends Phaser.Physics.Arcade.Sprite {
  declare body: Phaser.Physics.Arcade.Body;

  readonly spec: PlayerSpec;
  dead = false;

  private coyote = 0;
  private buffer = 0;
  private jumpCutDone = true;
  private invulnUntil = 0;
  private facing = 1;

  /* Glitch Dash ---------------------------------------------------------- */
  /** Set by the level (`"abilities": ["dash"]`). */
  canDash = false;
  private dashReady = true;
  /** Remaining dash time, counted in game-loop delta so slow frames don't shorten it. */
  private dashLeft = 0;
  private nextGhostAt = 0;
  private wasOnGround = true;
  /** Spring launches may exceed the normal fall-speed cap for a moment. */
  private springUntil = 0;
  private lastFallSpeed = 0;

  static readonly DASH_MS = 190;
  static readonly DASH_SPEED = 640;

  constructor(scene: Phaser.Scene, x: number, y: number, spec: PlayerSpec) {
    super(scene, x, y, spec.texture, spec.anims.idle[0] ?? 0);
    this.spec = spec;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.setDepth(DEPTH.player);
    if (spec.originY !== undefined) this.setOrigin(0.5, spec.originY);
    this.body.setSize(spec.body.width, spec.body.height);
    this.body.setOffset(spec.body.offsetX, spec.body.offsetY);
    this.body.setCollideWorldBounds(false);
    this.play(PLAYER_ANIM.idle);
  }

  /** Facing direction: 1 = right, -1 = left. */
  get direction(): number {
    return this.facing;
  }

  isInvulnerable(time: number): boolean {
    return time < this.invulnUntil || this.dashing;
  }

  /** True during a Glitch Dash: phases through corrupted blocks, hurts enemies. */
  get dashing(): boolean {
    return this.dashLeft > 0;
  }

  enableDash(enabled: boolean): void {
    this.canDash = enabled;
    this.dashReady = true;
    bus.emit('dash:changed', { ready: true, enabled });
  }

  private startDash(): void {
    this.dashReady = false;
    this.dashLeft = Player.DASH_MS;
    this.body.setAllowGravity(false);
    this.body.setVelocity(this.facing * Player.DASH_SPEED, 0);
    this.jumpCutDone = true;
    audio.play('dash');
    this.emit('dash', this.facing);
    bus.emit('dash:changed', { ready: false, enabled: true });
  }

  private endDash(): void {
    this.dashLeft = 0;
    this.body.setAllowGravity(true);
    this.body.setVelocityX(this.body.velocity.x * 0.45);
  }

  private spawnGhost(): void {
    const ghost = this.scene.add
      .image(this.x, this.y, this.texture.key, this.frame.name)
      .setFlipX(this.flipX)
      .setTint(0x2ef2ff)
      .setAlpha(0.6)
      .setDepth(this.depth - 1)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: ghost,
      alpha: 0,
      duration: 260,
      onComplete: () => ghost.destroy(),
    });
  }

  override update(time: number, delta: number): void {
    if (this.dead) return;

    const dt = Math.min(delta, 40) / 1000;
    const onGround = this.body.blocked.down;

    // Terminal velocity is enforced here so the tuning panel can change it.
    this.body.setMaxVelocity(
      Math.max(TUNING.maxRun * 2.2, Player.DASH_SPEED),
      time < this.springUntil ? Math.max(TUNING.maxFall, TUNING.springVelocity) : TUNING.maxFall,
    );

    // --- landing feedback -------------------------------------------------
    if (onGround && !this.wasOnGround && this.lastFallSpeed > 260) {
      this.emit('land', this.lastFallSpeed);
      audio.play('land');
    }
    this.wasOnGround = onGround;
    this.lastFallSpeed = this.body.velocity.y;

    // --- Glitch Dash --------------------------------------------------------
    if (this.dashing) {
      this.dashLeft -= delta;
      if (this.dashLeft <= 0) {
        this.endDash();
      } else {
        this.body.setVelocity(this.facing * Player.DASH_SPEED, 0);
        if (time >= this.nextGhostAt) {
          this.spawnGhost();
          this.nextGhostAt = time + 28;
        }
        input.consumeJump();
        return;
      }
    }
    if (onGround && !this.dashReady && this.canDash) {
      this.dashReady = true;
      bus.emit('dash:changed', { ready: true, enabled: true });
    }
    const wantsDash = input.consumeDash();
    if (wantsDash && this.canDash && this.dashReady) {
      const dirNow = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      if (dirNow !== 0) {
        this.facing = dirNow;
        this.setFlipX(dirNow < 0);
      }
      this.startDash();
      return;
    }

    // --- coyote time + jump buffer -------------------------------------
    this.coyote = onGround ? TUNING.coyoteMs : Math.max(0, this.coyote - delta);
    if (input.consumeJump()) this.buffer = TUNING.jumpBufferMs;
    else this.buffer = Math.max(0, this.buffer - delta);

    // --- horizontal movement -------------------------------------------
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const target = dir * TUNING.maxRun;
    const accel = onGround ? (dir !== 0 ? TUNING.runAccel : TUNING.runDecel) : TUNING.airAccel;
    this.body.setVelocityX(approach(this.body.velocity.x, target, accel * dt));

    if (dir !== 0) {
      this.facing = dir;
      this.setFlipX(dir < 0);
    }

    // --- jump ------------------------------------------------------------
    // A grounded jump wins. If there is no coyote time left, the subclass gets
    // a chance to spend the press on an air jump instead.
    if (this.buffer > 0) {
      if (this.coyote > 0) {
        this.body.setVelocityY(-TUNING.jumpVelocity);
        this.buffer = 0;
        this.coyote = 0;
        this.jumpCutDone = false;
        audio.play('jump');
        this.emit('jump');
      } else if (this.tryAirJump()) {
        this.buffer = 0;
        this.jumpCutDone = false;
        audio.play('jump', { pitch: 1.3 });
        this.emit('jump');
      }
    }

    // Release early => shorter hop. Only cut once per jump.
    if (!input.jumpHeld && !this.jumpCutDone && this.body.velocity.y < 0) {
      this.body.setVelocityY(this.body.velocity.y * TUNING.jumpCut);
      this.jumpCutDone = true;
    }

    // --- animation -------------------------------------------------------
    const vx = Math.abs(this.body.velocity.x);
    if (!onGround) {
      this.play(this.body.velocity.y < 0 ? PLAYER_ANIM.jump : PLAYER_ANIM.fall, true);
    } else if (vx > 18) {
      this.play(PLAYER_ANIM.run, true);
    } else {
      this.play(PLAYER_ANIM.idle, true);
    }

    // --- invulnerability blink -------------------------------------------
    this.setAlpha(this.isInvulnerable(time) ? 0.45 + 0.25 * Math.sin(time / 55) : 1);
  }

  /** A stomp bounce. Refills the jump so chaining feels good. */
  bounce(strength = TUNING.stompBounce): void {
    this.body.setVelocityY(-strength);
    this.jumpCutDone = true;
  }

  /**
   * Extension hook for extra air jumps.
   *
   * The default does nothing. Override it in a `Player` subclass, apply your
   * own upward velocity, and return `true` when you have handled the press.
   * See docs/CHALLENGES.md, challenge 8.
   */
  protected tryAirJump(): boolean {
    return false;
  }

  springBounce(): void {
    this.body.setVelocityY(-TUNING.springVelocity);
    // Starter bug: this was `false`, so the variable-jump cut shrank every
    // spring launch to ~45% unless Jump happened to be held.
    this.jumpCutDone = true;
    this.springUntil = this.scene.time.now + 600;
  }

  /**
   * Take a hit. Returns false when still invulnerable (nothing happened).
   */
  hurt(fromX: number, time: number): boolean {
    if (this.dead || this.isInvulnerable(time)) return false;

    this.invulnUntil = time + TUNING.invulnMs;
    const away = this.x < fromX ? -1 : 1;
    this.body.setVelocity(away * TUNING.knockbackX, -TUNING.knockbackY);
    this.play(PLAYER_ANIM.hurt, true);

    this.setTint(0xff8a8a);
    this.scene.time.delayedCall(150, () => this.clearTint());
    return true;
  }

  /** Death animation. The scene decides when to restart. */
  kill(): void {
    if (this.dead) return;
    this.dead = true;
    this.dashLeft = 0;
    this.body.checkCollision.none = true;
    this.body.setVelocity(0, -260);
    this.body.setAllowGravity(true);
    this.play(PLAYER_ANIM.hurt, true);
    this.setTint(0xff6b6b);
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      y: this.y - 48,
      duration: 550,
      delay: 120,
    });
  }
}
