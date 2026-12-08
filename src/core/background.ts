import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { seededRandom } from '@/utils/math';
import type { Theme } from '@/types';

const SCANLINES = 'fx-scanlines';
const VIGNETTE = 'fx-vignette';

/**
 * Neo-Dhaka at night: gradient sky, stars, two parallax skylines with lit
 * windows and neon signs, falling code rain, plus scanlines and a vignette
 * pinned to the camera. All generated, no assets.
 */
export function createBackground(scene: Phaser.Scene, theme: Theme, widthPx: number): void {
  const W = GAME.WIDTH;
  const H = GAME.HEIGHT;
  scene.cameras.main.setBackgroundColor(theme.sky);

  // --- sky gradient + stars (fixed) --------------------------------------
  const sky = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH.background);
  const low = theme.skyLow ?? theme.sky;
  sky.fillGradientStyle(theme.sky, theme.sky, low, low, 1);
  sky.fillRect(0, 0, W, H);

  const rand = seededRandom(widthPx + 17);
  sky.fillStyle(0xffffff, 0.6);
  for (let i = 0; i < 70; i++) {
    sky.fillRect(Math.floor(rand() * W), Math.floor(rand() * H * 0.55), 1, 1);
  }

  // Big moon / data-sun.
  sky.fillStyle(theme.cloud, 0.35);
  sky.fillCircle(W - 170, 120, 70);
  sky.fillStyle(theme.accent, 0.12);
  sky.fillCircle(W - 170, 120, 96);
  for (let y = 80; y < 170; y += 9) {
    sky.fillStyle(theme.sky, 0.55);
    sky.fillRect(W - 250, y, 160, 3);
  }

  const lights = theme.lights ?? [theme.accent];

  // --- skylines ------------------------------------------------------------
  if (scene.textures.exists('bg-far') && scene.textures.exists('bg-near')) {
    imageSkyline(scene, theme, widthPx);
  } else {
    skyline(scene, theme.hillFar, lights, 0.15, widthPx * 0.15 + W, 150, 300, 0.35, 3, DEPTH.hills);
    skyline(scene, theme.hillNear, lights, 0.35, widthPx * 0.35 + W, 90, 220, 0.75, 9, DEPTH.hills + 1);
  }

  // --- code rain -----------------------------------------------------------
  const rain = theme.rain ?? 0.3;
  const columns = Math.round(6 + rain * 18);
  for (let i = 0; i < columns; i++) {
    const glyphs = Array.from({ length: 8 }, () => (rand() < 0.5 ? '0' : '1')).join('\n');
    const text = scene.add
      .text(rand() * W, -160, glyphs, {
        fontFamily: GAME.MONO,
        fontSize: '12px',
        color: Phaser.Display.Color.IntegerToColor(theme.accent).rgba,
      })
      .setScrollFactor(0)
      .setAlpha(0.08 + rand() * 0.14)
      .setDepth(DEPTH.clouds);
    scene.tweens.add({
      targets: text,
      y: H + 20,
      duration: 4000 + rand() * 6000,
      delay: rand() * 5000,
      repeat: -1,
    });
  }

  // --- screen overlays ---------------------------------------------------
  ensureOverlayTextures(scene);
  scene.add
    .image(0, 0, SCANLINES)
    .setOrigin(0)
    .setScrollFactor(0)
    .setDepth(DEPTH.hud - 2)
    .setAlpha(0.35);
  scene.add
    .image(0, 0, VIGNETTE)
    .setOrigin(0)
    .setScrollFactor(0)
    .setDepth(DEPTH.hud - 3);
}

/** Tint the Warped City layers toward the theme accent so each world reads differently. */
function layerTint(accent: number): number {
  const mix = (shift: number) => Math.round(((accent >> shift) & 0xff) * 0.5 + 200 * 0.5) << shift;
  return mix(16) | mix(8) | mix(0);
}

/**
 * Ansimuz's Warped City parallax layers (CC0), drawn at 2x and repeated
 * across the level. Used when src/assets/images/bg-*.png exist.
 */
function imageSkyline(scene: Phaser.Scene, theme: Theme, widthPx: number): void {
  const W = GAME.WIDTH;
  const H = GAME.HEIGHT;
  const tint = layerTint(theme.accent);
  const layers: Array<[string, number, number, number]> = [
    // key, scroll factor, scale, alpha
    ['bg-far', 0.08, 2.25, 0.45],
    ['bg-mid', 0.2, 2, 0.5],
    ['bg-near', 0.4, 2, 0.42],
  ];
  layers.forEach(([key, scroll, scale, alpha], i) => {
    if (!scene.textures.exists(key)) return;
    const src = scene.textures.get(key).getSourceImage();
    const width = (widthPx * scroll + W + 64) / scale;
    scene.add
      .tileSprite(0, H, width, src.height, key)
      .setOrigin(0, 1)
      .setScale(scale)
      .setScrollFactor(scroll, 0)
      .setTint(tint)
      .setAlpha(alpha)
      .setDepth(DEPTH.hills + i);
  });
}

function skyline(
  scene: Phaser.Scene,
  color: number,
  lights: number[],
  scroll: number,
  width: number,
  minH: number,
  maxH: number,
  windowAlpha: number,
  seed: number,
  depth: number,
): void {
  const g = scene.add.graphics().setScrollFactor(scroll, 0).setDepth(depth);
  const rand = seededRandom(seed);
  const H = GAME.HEIGHT;
  let x = -40;
  while (x < width + 200) {
    const w = 40 + Math.floor(rand() * 70);
    const h = minH + Math.floor(rand() * (maxH - minH));
    const top = H - h;
    g.fillStyle(color, 1);
    g.fillRect(x, top, w, h);
    // antenna
    if (rand() < 0.3) g.fillRect(x + w / 2 - 1, top - 24, 2, 24);

    // windows
    for (let wy = top + 10; wy < H - 10; wy += 12) {
      for (let wx = x + 6; wx < x + w - 8; wx += 10) {
        if (rand() < 0.28) {
          const c = lights[Math.floor(rand() * lights.length)] ?? 0xffffff;
          g.fillStyle(c, windowAlpha * (0.3 + rand() * 0.5));
          g.fillRect(wx, wy, 4, 5);
        }
      }
    }
    // neon sign strip
    if (rand() < 0.35) {
      const c = lights[Math.floor(rand() * lights.length)] ?? 0xffffff;
      g.fillStyle(c, windowAlpha);
      g.fillRect(x + 4, top + 16 + Math.floor(rand() * 30), w - 8, 3);
    }
    x += w + 4 + Math.floor(rand() * 14);
  }
}

function ensureOverlayTextures(scene: Phaser.Scene): void {
  const W = GAME.WIDTH;
  const H = GAME.HEIGHT;
  if (!scene.textures.exists(SCANLINES)) {
    const tex = scene.textures.createCanvas(SCANLINES, W, H);
    if (tex) {
      const ctx = tex.getContext();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
      tex.refresh();
    }
  }
  if (!scene.textures.exists(VIGNETTE)) {
    const tex = scene.textures.createCanvas(VIGNETTE, W, H);
    if (tex) {
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.6)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      tex.refresh();
    }
  }
}
