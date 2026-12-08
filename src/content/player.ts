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
 * Ansimuz's Warped City hero (CC0), built into src/assets/images/hero.png:
 * 18 frames of 64×56, feet on the bottom row.
 *   0-3 idle | 4-11 run | 12-16 jump | 17 hurt
 * The body bottom sits 13px below the sprite origin, the same as the 32px
 * code-drawn hero, so levels and spawn points need no change.
 */
const FILE_HERO_SPEC: PlayerSpec = {
  texture: 'hero',
  body: { width: 16, height: 26, offsetX: 24, offsetY: 28 },
  anims: {
    idle: [0, 1, 2, 3],
    run: [4, 5, 6, 7, 8, 9, 10, 11],
    jump: [13],
    fall: [15],
    hurt: [17],
  },
  runFrameRate: 14,
  idleFrameRate: 6,
  // body bottom 2px above the frame bottom (feet overlap the tile's top edge)
  originY: (54 - 13) / 56,
  titleScale: 2.2,
};

export const PLAYER_SPEC: PlayerSpec = hasImage('hero') ? FILE_HERO_SPEC : CODE_HERO_SPEC;

/** Swap this for your own subclass to change how the hero moves. */
export function createPlayer(scene: GameScene, x: number, y: number): Player {
  // TODO(workshop): return your own Player subclass here (challenge 8).
  return new Player(scene, x, y, PLAYER_SPEC);
}
