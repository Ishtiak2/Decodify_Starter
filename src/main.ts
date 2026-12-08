import Phaser from 'phaser';
// Side-effect import: registers every entity type used by level JSON.
import '@/content';

import { GAME } from '@/config/game';
import { TUNING } from '@/config/physics';
import { BootScene, PreloadScene, TitleScene } from '@/scenes/BootScene';
import { GameScene } from '@/scenes/GameScene';
import { HudScene } from '@/scenes/HudScene';
import { LevelSelectScene } from '@/scenes/LevelSelectScene';
import { PauseScene } from '@/scenes/PauseScene';
import { ResultScene } from '@/scenes/ResultScene';
import { StoryScene } from '@/scenes/StoryScene';
import { LabScene } from '@/scenes/LabScene';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME.WIDTH,
  height: GAME.HEIGHT,
  backgroundColor: '#07060f',
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: TUNING.gravity },
      // Flip this to true to see every collision body. Very useful.
      debug: false,
    },
  },
  scene: [
    BootScene,
    PreloadScene,
    TitleScene,
    LevelSelectScene,
    GameScene,
    HudScene,
    PauseScene,
    ResultScene,
    StoryScene,
    LabScene,
  ],
};

const game = new Phaser.Game(config);

/**
 * Smooth scene changes: every full-screen scene fades in from black when it
 * starts. Overlays (HUD, pause) appear instantly so they never lag input.
 */
const FADE_SCENES = new Set(['Title', 'LevelSelect', 'Game', 'Result', 'Story', 'Lab']);
game.events.once(Phaser.Core.Events.READY, () => {
  for (const scene of game.scene.scenes) {
    if (!FADE_SCENES.has(scene.sys.settings.key)) continue;
    scene.events.on(Phaser.Scenes.Events.CREATE, () => scene.cameras.main.fadeIn(320, 6, 8, 16));
  }
});

declare global {
  interface Window {
    /** Exposed for Playwright and for poking at the game in devtools. */
    __DECODIFY__?: Phaser.Game;
  }
}

window.__DECODIFY__ = game;

export default game;
