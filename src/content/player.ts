import { Player } from '@/entities/Player';
import type { GameScene } from '@/scenes/GameScene';
import { hasImage } from '@/core/assets';

/**
 * ┌──────────────────────────────────────────────────────────────────┐
 * │  YOUR CHARACTER LIVES HERE                                       │
 * └──────────────────────────────────────────────────────────────────┘
 *
 * The hero sheet is 8 frames of 32×32 in this order:
 *
 *   0 idle | 1 2 3 4 run | 5 jump | 6 fall | 7 hurt
 *
 * To use your own art:
 *   1. draw/save a PNG with that exact layout (256×32)
 *   2. load it in PreloadScene:  this.load.spritesheet('my-hero', 'assets/hero.png', { frameWidth: 32, frameHeight: 32 })
 *   3. set `texture: 'my-hero'` below
 *
 * To change abilities, subclass Player and return it from `createPlayer`.
 * docs/EXTENDING.md walks through both.
 */
export interface PlayerSpec {
  texture: string;
  body: { width: number; height: number; offsetX: number; offsetY: number };
  anims: {
    idle: number[];
    run: number[];
    jump: number[];
    fall: number[];
    hurt: number[];
  };
  runFrameRate: number;
  /** Vertical origin. Default 0.5; tall sheets set it so the feet line up with the 32px grid. */
  originY?: number;
  /** Frame rate of the idle loop. */
  idleFrameRate?: number;
  /** Scale used for the big hero on the title screen. */
  titleScale?: number;
}

const CODE_HERO_SPEC: PlayerSpec = {
  // TODO(workshop): change this to your own spritesheet key (challenge 4).
  texture: 'hero',
  body: { width: 16, height: 24, offsetX: 8, offsetY: 5 },
  anims: {
    idle: [0],
    run: [1, 2, 3, 4],
    jump: [5],
    fall: [6],
    hurt: [7],
  },
  runFrameRate: 12,
};

/**
 * "MV Platformer Male" adventurer sheet (OpenGameArt), saved as
 * src/assets/images/hero.png: 10 columns of 32×64, first two rows.
 *   row 0: 0 idle | 1-6 walk | 7-9 crouch
 *   row 1: 10 stand | 11-12 hurt | 13-16 hurt low/crouch | 17-19 jump
 * The body bottom sits 13px below the sprite origin, the same as the 32px
 * code-drawn hero, so levels and spawn points need no change.
 */
const FILE_HERO_SPEC: PlayerSpec = {
  texture: 'hero',
  body: { width: 14, height: 26, offsetX: 9, offsetY: 36 },
  anims: {
    idle: [0, 10],
    run: [1, 2, 3, 4, 5, 6],
    jump: [17],
    fall: [19],
    hurt: [11],
  },
  runFrameRate: 12,
  idleFrameRate: 1.5,
  // body bottom 2px above the frame bottom (feet overlap the tile's top edge)
  originY: (62 - 13) / 64,
  titleScale: 3,
};

export const PLAYER_SPEC: PlayerSpec = hasImage('hero') ? FILE_HERO_SPEC : CODE_HERO_SPEC;

/** Swap this for your own subclass to change how the hero moves. */
export function createPlayer(scene: GameScene, x: number, y: number): Player {
  // TODO(workshop): return your own Player subclass here (challenge 8).
  return new Player(scene, x, y, PLAYER_SPEC);
}
