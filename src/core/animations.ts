import Phaser from 'phaser';
import { TEX } from '@/core/textures';
import type { PlayerSpec } from '@/content/player';

/**
 * Animation definitions, built from the player spec so that swapping the hero
 * sheet is a data change rather than a code change.
 */
export function registerAnimations(scene: Phaser.Scene, spec: PlayerSpec): void {
  const frames = (indices: number[]) => indices.map((frame) => ({ key: spec.texture, frame }));

  create(scene, 'player-idle', frames(spec.anims.idle), spec.idleFrameRate ?? 3, -1);
  create(scene, 'player-run', frames(spec.anims.run), spec.runFrameRate, -1);
  create(scene, 'player-jump', frames(spec.anims.jump), 1, 0);
  create(scene, 'player-fall', frames(spec.anims.fall), 1, 0);
  create(scene, 'player-hurt', frames(spec.anims.hurt), 1, 0);

  create(
    scene,
    'walker-walk',
    [
      { key: TEX.walker, frame: 0 },
      { key: TEX.walker, frame: 1 },
    ],
    6,
    -1,
  );
  create(
    scene,
    'crawler-walk',
    [
      { key: TEX.crawler, frame: 0 },
      { key: TEX.crawler, frame: 1 },
    ],
    8,
    -1,
  );
  // The code-drawn drone has 2 frames, the Warped City sheet has 4.
  const droneFrames = Math.max(2, scene.textures.get(TEX.drone).frameTotal - 1);
  create(
    scene,
    'drone-fly',
    Array.from({ length: droneFrames }, (_, frame) => ({ key: TEX.drone, frame })),
    droneFrames > 2 ? 10 : 14,
    -1,
  );
}

function create(
  scene: Phaser.Scene,
  key: string,
  frames: Phaser.Types.Animations.AnimationFrame[],
  frameRate: number,
  repeat: number,
): void {
  if (scene.anims.exists(key)) return;
  scene.anims.create({ key, frames, frameRate, repeat });
}
