import Phaser from 'phaser';
import { DEPTH, GAME, SCENES } from '@/config/game';
import { TUNING } from '@/config/physics';
import { resolveTheme } from '@/config/theme';
import { audio, type MusicKey } from '@/core/audio';
import { createBackground } from '@/core/background';
import { bus } from '@/core/EventBus';
import { TEX } from '@/core/textures';
import { createPlayer } from '@/content/player';
import { oracle } from '@/ai/oracle';
import type { Checkpoint } from '@/entities/Checkpoint';
import type { Coin } from '@/entities/Coin';
import type { Enemy } from '@/entities/Enemy';
import type { MovingPlatform } from '@/entities/MovingPlatform';
import type { Npc } from '@/entities/Npc';
import type { Pickup } from '@/entities/Pickup';
import type { Player } from '@/entities/Player';
import type { Spring } from '@/entities/Spring';
import type { FirewallSwitch } from '@/entities/Switch';
import { getLevel, nextLevel } from '@/levels/worlds';
import { gameState } from '@/systems/GameState';
import { input } from '@/systems/InputManager';
import { LevelManager } from '@/systems/LevelManager';
import { save } from '@/systems/SaveManager';
import { TuningPanel } from '@/ui/TuningPanel';
import type { LevelDef, RunResult } from '@/types';

export interface WorldGroups {
  coins: Phaser.Physics.Arcade.Group;
  enemies: Phaser.Physics.Arcade.Group;
  npcs: Phaser.Physics.Arcade.StaticGroup;
  springs: Phaser.Physics.Arcade.StaticGroup;
  hazards: Phaser.Physics.Arcade.StaticGroup;
  platforms: Phaser.Physics.Arcade.Group;
  checkpoints: Phaser.Physics.Arcade.StaticGroup;
  switches: Phaser.Physics.Arcade.StaticGroup;
  pickups: Phaser.Physics.Arcade.Group;
  bossShots: Phaser.Physics.Arcade.Group;
}

/**
 * How the level is being entered:
 *  - `enter`   first time this level in the run (default)
 *  - `respawn` after a death: counters roll back to the last checkpoint
 *  - `restart` manual restart: counters roll back to level entry
 */
export type LevelEntryMode = 'enter' | 'respawn' | 'restart';

export interface GameSceneData {
  levelId?: string;
  mode?: LevelEntryMode;
}

/**
 * The level scene: builds the world, owns the player, and resolves every
 * interaction (collect, stomp, dash, hurt, bounce, switch, checkpoint, finish).
 */
export class GameScene extends Phaser.Scene {
  groups!: WorldGroups;
  level!: LevelManager;
  player!: Player;
  levelDef!: LevelDef;

  private finished = false;
  private dying = false;
  private tuning?: TuningPanel;
  private platformPrev = new Map<MovingPlatform, { x: number; y: number }>();
  private hitstopUntil = 0;
  private unsubscribers: Array<() => void> = [];

  constructor() {
    super(SCENES.GAME);
  }

  create(data: GameSceneData): void {
    const levelId = data.levelId ?? gameState.currentLevelId;
    const def = getLevel(levelId);
    if (!def) {
      this.scene.start(SCENES.LEVEL_SELECT);
      return;
    }

    this.levelDef = def;
    this.finished = false;
    this.dying = false;
    this.hitstopUntil = 0;
    this.platformPrev.clear();
    const mode = data.mode ?? 'enter';
    if (mode === 'respawn' && gameState.currentLevelId === def.id) gameState.restoreCheckpoint();
    else if (mode === 'restart' && gameState.currentLevelId === def.id) gameState.restartLevel();
    else gameState.startLevel(def.id);
    input.clearTransient();
    this.physics.world.timeScale = 1;

    this.physics.world.gravity.y = TUNING.gravity;

    const theme = resolveTheme(def.theme);
    createBackground(this, theme, (def.map[0]?.length ?? 0) * GAME.TILE_SIZE);

    this.groups = {
      coins: this.physics.add.group({ allowGravity: false }),
      enemies: this.physics.add.group(),
      npcs: this.physics.add.staticGroup(),
      springs: this.physics.add.staticGroup(),
      hazards: this.physics.add.staticGroup(),
      platforms: this.physics.add.group({ allowGravity: false }),
      checkpoints: this.physics.add.staticGroup(),
      switches: this.physics.add.staticGroup(),
      pickups: this.physics.add.group({ allowGravity: false }),
      bossShots: this.physics.add.group({ allowGravity: false }),
    };

    this.level = new LevelManager(this, def);
    this.level.build();

    const start = gameState.checkpointPos ?? def.playerStart;
    const spawn = this.level.tileToWorld(start.x, start.y);
    this.player = createPlayer(this, spawn.x, spawn.y);
    this.player.enableDash(def.abilities?.includes('dash') ?? false);
    this.bindPlayerFx();

    this.setupCamera();
    this.setupCollisions();

    // Music: per level, else per world.
    audio.attach(this);
    audio.playMusic((def.music as MusicKey | undefined) ?? worldMusic(def.world));

    // HUD is a parallel scene so it never scrolls or fades with the camera.
    this.scene.launch(SCENES.HUD, { levelId: def.id });
    this.scene.bringToTop(SCENES.HUD);

    bus.emit('level:started', {
      levelId: def.id,
      name: def.name,
      hint: def.hint,
      lives: gameState.lives,
      coins: gameState.coins,
      score: gameState.score,
    });

    // ORACLE greets you on a fresh entry; after a death it may offer a hint.
    // (Delayed a moment so the HUD scene, launched above, is listening.)
    this.time.delayedCall(250, () => {
      if (mode === 'enter' || mode === 'restart') oracle.levelStart(def);
      else oracle.afterDeath(def);
    });

    this.unsubscribers.push(
      bus.on('boss:defeated', () => {
        this.level.goal?.unlock();
        oracle.say('NULL is gone. The commit terminal is open. Go!', 'authored');
      }),
    );

    this.bindKeys();

    this.events.once('shutdown', () => {
      this.scene.stop(SCENES.HUD);
      this.tuning?.destroy();
      this.tuning = undefined;
      this.unsubscribers.forEach((off) => off());
      this.unsubscribers = [];
    });
  }

  override update(time: number, delta: number): void {
    if (!this.level || !this.player) return;

    this.physics.world.gravity.y = TUNING.gravity;

    // Hit-stop: freeze physics for a few frames on big impacts.
    if (this.hitstopUntil > 0) {
      if (time < this.hitstopUntil) return;
      this.hitstopUntil = 0;
      this.physics.world.resume();
    }

    if (this.finished || this.dying) return;

    if (!this.scene.isPaused()) gameState.levelTimeMs += delta;

    this.player.update(time, delta);
    this.carryRiders();

    if (this.player.y > this.level.heightPx + 120) this.killPlayer();
  }

  /* ------------------------------------------------------------- setup */

  private setupCamera(): void {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.level.widthPx, Math.max(this.level.heightPx, GAME.HEIGHT));
    cam.startFollow(this.player, true, 0.12, 0.12);
    cam.setDeadzone(120, 80);
    cam.setFollowOffset(-40, 20);
    cam.fadeIn(260, 0, 0, 0);
  }

  private setupCollisions(): void {
    const player = this.player;
    this.physics.add.collider(player, this.level.solids);
    // Hold Down to drop through one-way platforms.
    this.physics.add.collider(player, this.level.oneways, undefined, () => !input.down);
    this.physics.add.collider(player, this.groups.platforms);
    // Corrupted blocks only stop you when you're not Glitch Dashing.
    this.physics.add.collider(player, this.level.corrupts, undefined, () => !player.dashing);
    this.physics.add.collider(player, this.level.firewallRed);
    this.physics.add.collider(player, this.level.firewallBlue);

    const enemies = this.groups.enemies;
    for (const group of [
      this.level.solids,
      this.level.oneways,
      this.level.corrupts,
      this.level.firewallRed,
      this.level.firewallBlue,
    ]) {
      this.physics.add.collider(enemies, group);
    }
    this.physics.add.collider(enemies, this.groups.platforms);
    this.physics.add.collider(enemies, enemies);

    this.physics.add.overlap(player, this.groups.coins, (_p, object) => {
      this.handleCoin(object as Coin);
    });
    this.physics.add.overlap(player, enemies, (_p, object) => {
      this.handleEnemy(object as Enemy);
    });
    this.physics.add.overlap(player, this.groups.hazards, () => {
      if (!player.dashing) this.killPlayer();
    });
    this.physics.add.overlap(player, this.groups.springs, (_p, object) => {
      this.handleSpring(object as Spring);
    });
    this.physics.add.overlap(player, this.groups.npcs, (_p, object) => {
      (object as Npc).talk(this.time.now);
    });
    this.physics.add.overlap(player, this.groups.checkpoints, (_p, object) => {
      this.handleCheckpoint(object as Checkpoint);
    });
    this.physics.add.overlap(player, this.groups.switches, (_p, object) => {
      this.handleSwitch(object as FirewallSwitch);
    });
    this.physics.add.overlap(player, this.groups.pickups, (_p, object) => {
      this.handlePickup(object as Pickup);
    });
    this.physics.add.overlap(player, this.groups.bossShots, (_p, shot) => {
      (shot as Phaser.GameObjects.Image).destroy();
      this.hurtPlayer(player.x + (Math.random() < 0.5 ? -1 : 1));
    });
    for (const group of [this.level.solids, this.level.firewallRed, this.level.firewallBlue]) {
      this.physics.add.collider(this.groups.bossShots, group, (shot) => {
        this.burst((shot as Phaser.GameObjects.Image).x, (shot as Phaser.GameObjects.Image).y, 0xff3b5c, 4);
        (shot as Phaser.GameObjects.Image).destroy();
      });
    }

    if (this.level.goal) {
      this.physics.add.overlap(player, this.level.goal, () => {
        if (!this.level.goal?.locked) this.completeLevel();
      });
    }

    this.events.on('boss-slam', (x: number, y: number) => this.dust(x, y, 18));
  }

  private bindPlayerFx(): void {
    this.player.on('land', (speed: number) => {
      this.dust(this.player.x, this.player.body.bottom, speed > 600 ? 10 : 5);
      if (speed > 700) this.cameras.main.shake(80, 0.004);
    });
    this.player.on('jump', () => this.dust(this.player.x, this.player.body.bottom, 4));
    this.player.on('dash', () => {
      this.cameras.main.shake(60, 0.003);
      this.burst(this.player.x, this.player.y, 0x2ef2ff, 8);
    });
  }

  private bindKeys(): void {
    const kb = this.input.keyboard;
    kb?.on('keydown-ESC', () => this.pauseGame());
    kb?.on('keydown-P', () => this.pauseGame());
    kb?.on('keydown-R', () => {
      if (!this.finished && !this.dying) this.restartLevel();
    });
    kb?.on('keydown-M', () => {
      const muted = audio.toggleMute();
      bus.emit('toast', { text: muted ? 'Sound off (M)' : 'Sound on (M)' });
    });
    kb?.on('keydown-BACKTICK', () => {
      if (!this.tuning) this.tuning = new TuningPanel(this);
      this.tuning.toggle();
    });
  }

  /* ------------------------------------------------------- interaction */

  private handleCoin(coin: Coin): void {
    if (!coin.collect()) return;
    gameState.consume(coin.getData('spawnIndex') as number | undefined);
    gameState.addCoin();
    // Rising pitch for quick chains of bits.
    audio.play('coin', { pitch: 1 + Math.min(gameState.levelCoins % 8, 7) * 0.04 });
    this.burst(coin.x, coin.y, 0xffe14d, 6);
  }

  private handleEnemy(enemy: Enemy): void {
    if (!enemy.alive) return;

    const player = this.player;
    const stomping = player.body.velocity.y > 40 && player.body.bottom <= enemy.body.top + 18;

    if (stomping || player.dashing) {
      if (!enemy.vulnerable) {
        // Armoured right now (boss): bounce off harmlessly.
        if (stomping) player.bounce(TUNING.stompBounce * 1.1);
        else player.body.setVelocity(player.x < enemy.x ? -260 : 260, -260);
        return;
      }
      const defeated = enemy.hit();
      if (stomping) player.bounce();
      this.hitstop(70);
      this.cameras.main.shake(90, 0.005);
      this.burst(enemy.x, enemy.y, player.dashing ? 0x2ef2ff : 0xff2fd6, 10);
      this.popText(enemy.x, enemy.y - 20, defeated ? `+${enemy.points}` : 'HIT!');
      audio.play('stomp');
      if (defeated) {
        gameState.consume(enemy.getData('spawnIndex') as number | undefined);
        gameState.addScore(enemy.points);
      }
      return;
    }

    this.hurtPlayer(enemy.x);
  }

  /** Take one hit from something at `fromX`. The last hit is a real death. */
  private hurtPlayer(fromX: number): void {
    const player = this.player;
    if (this.dying || this.finished || player.isInvulnerable(this.time.now)) return;
    if (gameState.lives <= 1) {
      this.killPlayer();
      return;
    }
    if (!player.hurt(fromX, this.time.now)) return;
    audio.play('hurt');
    this.hitstop(60);
    this.cameras.main.shake(120, 0.006);
    this.burst(player.x, player.y, 0xff3b5c, 6);
    gameState.loseLife();
  }

  private handleSpring(spring: Spring): void {
    const player = this.player;
    if (player.body.velocity.y < -50 || !spring.canTrigger()) return;
    spring.trigger();
    player.springBounce();
    audio.play('spring');
    this.burst(spring.x, spring.y - 8, 0x5dff9b, 8);
  }

  private handleCheckpoint(checkpoint: Checkpoint): void {
    if (!checkpoint.activate()) return;
    gameState.saveCheckpoint({ x: checkpoint.tileX, y: checkpoint.tileY });
    audio.play('checkpoint');
    this.burst(checkpoint.x, checkpoint.y - 10, 0x5dff9b, 12);
    this.popText(checkpoint.x, checkpoint.y - 34, 'CHECKPOINT SAVED');
  }

  private handleSwitch(sw: FirewallSwitch): void {
    if (!sw.touch(this.time.now)) return;
    const phase = this.level.toggleFirewall();
    for (const child of this.groups.switches.getChildren()) {
      (child as FirewallSwitch).showPhase(phase);
    }
    audio.play('switch');
    this.cameras.main.flash(90, phase === 'red' ? 255 : 61, phase === 'red' ? 59 : 123, phase === 'red' ? 92 : 255);
    bus.emit('firewall:changed', { phase });

    // Never trap the player inside a block that just switched on.
    const body = this.player.body;
    if (this.level.isSolidAt(body.center.x, body.center.y)) {
      this.player.body.setVelocityY(-420);
    }
  }

  private handlePickup(pickup: Pickup): void {
    if (!pickup.collect()) return;
    gameState.consume(pickup.getData('spawnIndex') as number | undefined);
    if (pickup.kind === 'fragment') {
      gameState.fragmentFound = true;
      gameState.addScore(250);
      audio.play('fragment');
      this.popText(pickup.x, pickup.y - 20, 'KEY FRAGMENT!');
      this.burst(pickup.x, pickup.y, 0xff2fd6, 16);
      bus.emit('fragment:collected', { levelId: this.levelDef.id });
    } else {
      const gained = gameState.gainLife();
      if (!gained) gameState.addScore(100);
      audio.play('life');
      this.popText(pickup.x, pickup.y - 20, gained ? '+1 LIFE' : '+100');
      this.burst(pickup.x, pickup.y, 0xff3b5c, 12);
    }
  }

  /* ------------------------------------------------------------- state */

  private killPlayer(): void {
    if (this.dying || this.finished) return;
    this.dying = true;

    const tile = GAME.TILE_SIZE;
    gameState.recordDeath(Math.floor(this.player.x / tile), Math.floor(this.player.y / tile));
    this.player.kill();
    audio.play('die');
    const alive = gameState.loseLife();
    this.cameras.main.shake(160, 0.01);
    this.burst(this.player.x, this.player.y, 0xff3b5c, 14);

    this.time.delayedCall(820, () => {
      if (alive) {
        this.cameras.main.fadeOut(160, 0, 0, 0);
        this.time.delayedCall(170, () =>
          this.scene.restart({ levelId: this.levelDef.id, mode: 'respawn' }),
        );
      } else this.gameOver();
    });
  }

  private gameOver(): void {
    if (this.finished) return;
    this.finished = true;
    this.time.delayedCall(120, () => this.finishRun('gameover'));
  }

  /** Manual restart: same lives, counters back to level entry. */
  restartLevel(): void {
    this.scene.restart({ levelId: this.levelDef.id, mode: 'restart' });
  }

  private completeLevel(): void {
    if (this.finished || this.dying) return;
    this.finished = true;

    this.player.body.setVelocity(0, 0);
    this.player.body.enable = false;

    const stats = this.levelStats();
    save.recordBest(this.levelDef.id, {
      coins: gameState.levelCoins,
      score: gameState.levelScore,
    });
    save.recordStats(this.levelDef.id, {
      stars: stats.stars,
      timeMs: Math.round(gameState.levelTimeMs),
      fragment: gameState.fragmentFound,
    });

    const next = nextLevel(this.levelDef.id);
    if (next) save.unlock(next.id);

    bus.emit('level:complete', {
      levelId: this.levelDef.id,
      coins: gameState.levelCoins,
      score: gameState.score,
      lives: gameState.lives,
    });

    audio.play('win');
    this.burst(this.player.x, this.player.y - 24, 0x5dff9b, 24);
    this.cameras.main.flash(220, 93, 255, 155);

    this.time.delayedCall(800, () => this.finishRun('complete'));
  }

  /** Stars: all bits, fragment (or no fragment in level), under par time. */
  private levelStats(): { stars: number } {
    let stars = 0;
    if (gameState.levelCoins >= this.level.totalCoins) stars += 1;
    if (gameState.fragmentFound || !this.level.hasFragment) stars += 1;
    const par = this.levelDef.parTime ?? 90;
    if (gameState.levelTimeMs / 1000 <= par) stars += 1;
    return { stars };
  }

  private finishRun(outcome: RunResult['outcome']): void {
    this.finished = true;

    const result: RunResult = {
      outcome,
      levelId: this.levelDef.id,
      coins: gameState.coins,
      score: gameState.score,
      lives: outcome === 'gameover' ? 0 : gameState.lives,
      levelCoins: gameState.levelCoins,
      levelScore: gameState.levelScore,
      time: Math.round(gameState.levelTimeMs / 100) / 10,
      stars: outcome === 'complete' ? this.levelStats().stars : 0,
      deaths: gameState.deaths,
      totalCoins: this.level.totalCoins,
      fragment: gameState.fragmentFound,
    };

    this.scene.stop(SCENES.HUD);
    this.scene.start(SCENES.RESULT, result);
  }

  /** Public so the HUD's pause button goes through the same guard. */
  pauseGame(): void {
    if (this.finished || this.dying || !this.scene.isActive()) return;
    this.scene.pause();
    this.scene.launch(SCENES.PAUSE, { levelId: this.levelDef.id });
  }

  /* -------------------------------------------------------- platform ride */

  /**
   * Carry whoever stands on a moving platform by its per-frame motion.
   * Arcade resets body deltas after the physics step, so we remember where
   * each platform was last frame and move the rider by the difference.
   */
  private carryRiders(): void {
    const body = this.player.body;
    const seen = new Set<MovingPlatform>();

    for (const child of this.groups.platforms.getChildren()) {
      const platform = child as MovingPlatform;
      const platformBody = platform.body;
      if (!platformBody || !platformBody.enable) continue;

      seen.add(platform);
      const prev = this.platformPrev.get(platform);
      const dx = prev ? platform.x - prev.x : 0;
      const dy = prev ? platform.y - prev.y : 0;
      this.platformPrev.set(platform, { x: platform.x, y: platform.y });
      if (dx === 0 && dy === 0) continue;

      if (!body.blocked.down) continue;
      if (Math.abs(body.bottom - platformBody.top) > 8) continue;
      if (body.right <= platformBody.left || body.left >= platformBody.right) continue;

      this.player.x += dx;
      this.player.y += dy;
    }

    for (const platform of this.platformPrev.keys()) {
      if (!seen.has(platform)) this.platformPrev.delete(platform);
    }
  }

  /* ------------------------------------------------------------ effects */

  private hitstop(ms: number): void {
    this.physics.world.pause();
    this.hitstopUntil = this.time.now + ms;
  }

  burst(x: number, y: number, tint: number, quantity: number): void {
    const emitter = this.add.particles(x, y, TEX.particle, {
      speed: { min: 60, max: 220 },
      angle: { min: 200, max: 340 },
      lifespan: 460,
      gravityY: 520,
      scale: { start: 0.9, end: 0 },
      alpha: { start: 1, end: 0 },
      tint,
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    emitter.setDepth(DEPTH.effects);
    emitter.explode(quantity);
    this.time.delayedCall(700, () => emitter.destroy());
  }

  private dust(x: number, y: number, quantity: number): void {
    const emitter = this.add.particles(x, y - 2, TEX.spark, {
      speedX: { min: -90, max: 90 },
      speedY: { min: -50, max: -10 },
      lifespan: 320,
      scale: { start: 1, end: 0 },
      alpha: { start: 0.7, end: 0 },
      tint: 0x9fb4ff,
      emitting: false,
    });
    emitter.setDepth(DEPTH.effects);
    emitter.explode(quantity);
    this.time.delayedCall(500, () => emitter.destroy());
  }

  popText(x: number, y: number, text: string): void {
    const label = this.add
      .text(x, y, text, {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#07060f',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.effects + 1);
    this.tweens.add({
      targets: label,
      y: y - 28,
      alpha: 0,
      duration: 900,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy(),
    });
  }
}

function worldMusic(world: number): MusicKey {
  if (world === 2) return 'world2';
  if (world === 3) return 'world3';
  if (world >= 9) return 'lab';
  return 'world1';
}
