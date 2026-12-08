import type Phaser from 'phaser';

/**
 * Optional asset packs.
 *
 * Drop files into `src/assets/` and they are picked up automatically at build
 * time (Vite's import.meta.glob only lists files that exist, so a missing
 * file is never a 404 or a console error):
 *
 *   src/assets/audio/sfx/<key>.ogg|mp3|wav    -> replaces synth sound <key>
 *   src/assets/audio/music/<key>.ogg|mp3      -> replaces synth track <key>
 *   src/assets/images/<texture-key>.png        -> replaces a generated texture
 *
 * Sound keys are listed in src/core/audio.ts (jump, coin, dash, world1, ...).
 * Texture keys are in TEX (src/core/textures.ts). Strips (hero, walker,
 * crawler, drone) must keep the same frame size and order as the generated
 * art (or update STRIPS below). Credit every pack in README.md.
 */

const sfx = import.meta.glob('../assets/audio/sfx/*.{ogg,mp3,wav}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const music = import.meta.glob('../assets/audio/music/*.{ogg,mp3}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const images = import.meta.glob('../assets/images/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const name = (path: string) => path.split('/').pop()?.replace(/\.[^.]+$/, '') ?? path;

/** Strips: frame size of each replaceable spritesheet. */
const STRIPS: Record<string, { w: number; h: number }> = {
  hero: { w: 32, h: 64 }, // MV Platformer Male sheet, see content/player.ts FILE_HERO_SPEC
  walker: { w: 32, h: 32 },
  crawler: { w: 32, h: 32 },
  drone: { w: 56, h: 52 }, // Warped City drone, 4 frames
  beacon: { w: 32, h: 32 },
  switch: { w: 32, h: 32 },
  boss: { w: 64, h: 64 },
};

/** True when a file in src/assets/images replaces the generated texture `key`. */
export const hasImage = (key: string): boolean => imageOverrides.has(key);

/** Keys of image overrides, loaded under `<key>` + '-file'. */
export const imageOverrides = new Set(Object.keys(images).map(name));

export function preloadOptionalAssets(scene: Phaser.Scene): void {
  for (const [path, url] of Object.entries(sfx)) scene.load.audio(`sfx-${name(path)}`, url);
  for (const [path, url] of Object.entries(music)) scene.load.audio(`music-${name(path)}`, url);
  for (const [path, url] of Object.entries(images)) {
    const key = name(path);
    const size = STRIPS[key];
    if (size) scene.load.spritesheet(`${key}-file`, url, { frameWidth: size.w, frameHeight: size.h });
    else scene.load.image(`${key}-file`, url);
  }
}

/**
 * After loading, swap generated textures for file textures with the same key.
 * Called once in PreloadScene.create(), before any sprite exists.
 */
export function applyImageOverrides(scene: Phaser.Scene): void {
  for (const key of imageOverrides) {
    const fileKey = `${key}-file`;
    if (!scene.textures.exists(fileKey)) continue;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    scene.textures.renameTexture(fileKey, key);
  }
}
