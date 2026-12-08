import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { createEntity } from '@/core/Registry';
import { TEX } from '@/core/textures';
import { levelHeight, levelWidth, kindForChar } from '@/data/legend';
import { Spring } from '@/entities/Spring';
import { Spikes } from '@/entities/Spikes';
import { tileCenter } from '@/utils/math';
import { gameState } from '@/systems/GameState';
import { Checkpoint } from '@/entities/Checkpoint';
import type { GameScene } from '@/scenes/GameScene';
import type { Goal } from '@/entities/Goal';
import type { LevelDef, TileKind } from '@/types';

/**
 * Turns a level definition into a playable world.
 *
 * Responsibilities:
 *  - draw tiles
 *  - build *merged* static bodies for solid and one-way runs
 *  - place objects through the entity registry
 *  - answer `isSolidAt()` for enemies and other systems
 *
 * It knows nothing about the player, HUD, or scoring.
 */
export class LevelManager {
  readonly tileSize: number;
  readonly widthTiles: number;
  readonly heightTiles: number;
  readonly widthPx: number;
  readonly heightPx: number;

  readonly solids: Phaser.Physics.Arcade.StaticGroup;
  readonly oneways: Phaser.Physics.Arcade.StaticGroup;
  /** Corrupted blocks: solid unless the player is Glitch Dashing. */
  readonly corrupts: Phaser.Physics.Arcade.StaticGroup;
  /** Firewall blocks, toggled by switches. */
  readonly firewallRed: Phaser.Physics.Arcade.StaticGroup;
  readonly firewallBlue: Phaser.Physics.Arcade.StaticGroup;
  firewallPhase: 'red' | 'blue' = 'red';

  goal?: Goal;
  /** Data bits placed in this level (for the "all bits" star). */
  totalCoins = 0;
  hasFragment = false;

  private solidGrid = new Set<string>();
  private corruptGrid = new Set<string>();
  private redGrid = new Set<string>();
  private blueGrid = new Set<string>();
  private spawned: Phaser.GameObjects.GameObject[] = [];

  constructor(
    private scene: GameScene,
    private def: LevelDef,
  ) {
    this.tileSize = def.tileSize ?? GAME.TILE_SIZE;
    this.widthTiles = levelWidth(def);
    this.heightTiles = levelHeight(def);
    this.widthPx = this.widthTiles * this.tileSize;
    this.heightPx = this.heightTiles * this.tileSize;

    this.solids = scene.physics.add.staticGroup();
    this.oneways = scene.physics.add.staticGroup();
    this.corrupts = scene.physics.add.staticGroup();
    this.firewallRed = scene.physics.add.staticGroup();
    this.firewallBlue = scene.physics.add.staticGroup();
  }

  build(): void {
    this.buildTiles();
    this.buildBodies();
    this.spawnObjects();

    this.scene.physics.world.setBounds(0, 0, this.widthPx, this.heightPx);
  }

  /** Tile coordinates -> centre of that tile, in pixels. */
  tileToWorld(tx: number, ty: number): { x: number; y: number } {
    return { x: tileCenter(tx, this.tileSize), y: tileCenter(ty, this.tileSize) };
  }

  /** Is the tile under this world position solid? Used for ledge detection. */
  isSolidAt(px: number, py: number): boolean {
    const col = Math.floor(px / this.tileSize);
    const row = Math.floor(py / this.tileSize);
    const key = `${col},${row}`;
    if (this.solidGrid.has(key) || this.corruptGrid.has(key)) return true;
    return this.firewallPhase === 'red' ? this.redGrid.has(key) : this.blueGrid.has(key);
  }

  /** Flip every firewall block. Returns the new phase. */
  toggleFirewall(): 'red' | 'blue' {
    this.setFirewall(this.firewallPhase === 'red' ? 'blue' : 'red');
    return this.firewallPhase;
  }

  setFirewall(phase: 'red' | 'blue'): void {
    this.firewallPhase = phase;
    const apply = (group: Phaser.Physics.Arcade.StaticGroup, on: boolean, tex: string) => {
      for (const child of group.getChildren()) {
        const image = child as Phaser.Physics.Arcade.Image;
        (image.body as Phaser.Physics.Arcade.StaticBody).enable = on;
        image.setTexture(on ? tex : TEX.blockOff);
      }
    };
    apply(this.firewallRed, phase === 'red', TEX.blockRed);
    apply(this.firewallBlue, phase === 'blue', TEX.blockBlue);
  }

  private kindAt(x: number, y: number): TileKind | null {
    const row = this.def.map[y];
    if (!row) return null;
    const char = row[x] ?? '.';
    return kindForChar(this.def, char);
  }

  private buildTiles(): void {
    for (let y = 0; y < this.heightTiles; y++) {
      for (let x = 0; x < this.widthTiles; x++) {
        const kind = this.kindAt(x, y);
        if (!kind) continue;

        const px = tileCenter(x, this.tileSize);
        const py = tileCenter(y, this.tileSize);

        switch (kind) {
          case 'solid': {
            this.solidGrid.add(`${x},${y}`);
            const exposedTop = this.kindAt(x, y - 1) !== 'solid';
            this.scene.add
              .image(px, py, exposedTop ? TEX.tileGrass : TEX.tileDirt)
              .setDepth(DEPTH.tiles);
            break;
          }
          case 'oneway':
            this.scene.add.image(px, py, TEX.tileOneway).setDepth(DEPTH.oneway);
            break;
          case 'corrupt': {
            this.corruptGrid.add(`${x},${y}`);
            const img = this.scene.add.image(px, py, TEX.tileCorrupt).setDepth(DEPTH.tiles);
            // A little flicker so corrupted blocks read as "unstable".
            this.scene.tweens.add({
              targets: img,
              alpha: { from: 1, to: 0.65 },
              duration: 90 + ((x * 7 + y * 13) % 5) * 40,
              yoyo: true,
              repeat: -1,
              repeatDelay: 600 + ((x * 31 + y) % 7) * 250,
            });
            break;
          }
          case 'red':
          case 'blue': {
            (kind === 'red' ? this.redGrid : this.blueGrid).add(`${x},${y}`);
            const block = this.scene.physics.add.staticImage(px, py, TEX.blockOff);
            block.setDepth(DEPTH.tiles);
            (kind === 'red' ? this.firewallRed : this.firewallBlue).add(block);
            break;
          }
          case 'spike':
            this.spawned.push(new Spikes(this.scene, px, py));
            break;
          case 'spring':
            this.spawned.push(new Spring(this.scene, px, py));
            break;
        }
      }
    }
  }

  /**
   * One body per contiguous run of tiles, not one per tile. Fewer bodies means
   * fewer collision checks and no "catching" on seams between tiles.
   */
  private buildBodies(): void {
    for (let y = 0; y < this.heightTiles; y++) {
      this.buildRunsInRow(y, 'solid', false);
      this.buildRunsInRow(y, 'oneway', true);
      this.buildRunsInRow(y, 'corrupt', false);
    }
    this.setFirewall('red');
  }

  private buildRunsInRow(y: number, kind: TileKind, oneWay: boolean): void {
    let runStart = -1;

    const close = (endExclusive: number) => {
      if (runStart < 0) return;
      const count = endExclusive - runStart;
      const width = count * this.tileSize;
      const cx = runStart * this.tileSize + width / 2;
      const cy = y * this.tileSize + this.tileSize / 2;

      const rect = this.scene.add.rectangle(cx, cy, width, this.tileSize, 0x000000, 0);
      this.scene.physics.add.existing(rect, true);
      const body = rect.body as Phaser.Physics.Arcade.StaticBody;
      if (oneWay) {
        // Only the top face collides: jump up through it, stand on top.
        body.checkCollision.down = false;
        body.checkCollision.left = false;
        body.checkCollision.right = false;
        this.oneways.add(rect);
      } else if (kind === 'corrupt') {
        this.corrupts.add(rect);
      } else {
        this.solids.add(rect);
      }
      runStart = -1;
    };

    for (let x = 0; x <= this.widthTiles; x++) {
      const matches = x < this.widthTiles && this.kindAt(x, y) === kind;
      if (matches && runStart < 0) runStart = x;
      if (!matches) close(x);
    }
  }

  private spawnObjects(): void {
    const consumable = new Set(['coin', 'fragment', 'life']);
    (this.def.objects ?? []).forEach((spec, index) => {
      if (spec.type === 'coin') this.totalCoins += 1;
      if (spec.type === 'fragment') this.hasFragment = true;

      // Already collected / defeated before the last checkpoint: stay gone.
      const usable = consumable.has(spec.type) || spec.type.startsWith('enemy.');
      if (usable && gameState.isConsumed(index)) return;

      const world = {
        ...spec,
        x: tileCenter(spec.x, this.tileSize),
        y: tileCenter(spec.y, this.tileSize),
      };

      const object = createEntity(this.scene, world);
      if (!object) return;
      object.setData('spawnIndex', index);
      this.spawned.push(object);

      if (spec.type === 'goal') this.goal = object as Goal;
      if (object instanceof Checkpoint) {
        const cp = gameState.checkpointPos;
        if (cp && cp.x === spec.x && cp.y === spec.y) object.setLit();
      }
    });
  }
}
