import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { seededRandom } from '@/utils/math';
import type { SceneryName, Theme } from '@/types';

const VIGNETTE = 'fx-vignette';

/**
 * Painted nature backdrop: a soft gradient sky, sun or moon with a glow,
 * drifting clouds, layered mountains, rolling hills, pine forest and mist,
 * each layer on its own parallax depth. Everything is painted once into
 * canvas textures at load time, so there are no image files to ship.
 *
 * Each world picks a mood through `theme.scenery` (dawn, sunset, forest,
 * storm, night).
 */

interface Palette {
  skyTop: string;
  skyLow: string;
  /** Sun or moon colour, or null for an overcast sky. */
  sun: string | null;
  sunGlow: string;
  sunX: number;
  sunY: number;
  sunR: number;
  cloud: string;
  cloudAlpha: number;
  stars: boolean;
  far: string; // distant mountains
  snow: string | null;
  mid: string; // hills
  near: string; // forest
  mist: string;
}

const PALETTES: Record<SceneryName, Palette> = {
  dawn: {
    skyTop: '#5d8fd0',
    skyLow: '#f8d9b0',
    sun: '#fff3c4',
    sunGlow: 'rgba(255,214,150,0.45)',
    sunX: 0.72,
    sunY: 0.36,
    sunR: 34,
    cloud: '#ffffff',
    cloudAlpha: 0.75,
    stars: false,
    far: '#8698c0',
    snow: '#eef2fa',
    mid: '#5c8a67',
    near: '#2e5a3c',
    mist: 'rgba(255,240,220,0.35)',
  },
  sunset: {
    skyTop: '#2d3a78',
    skyLow: '#f6966a',
    sun: '#ffd27a',
    sunGlow: 'rgba(255,150,90,0.5)',
    sunX: 0.3,
    sunY: 0.55,
    sunR: 48,
    cloud: '#ffb4a0',
    cloudAlpha: 0.6,
    stars: false,
    far: '#6b5689',
    snow: '#f2c4c8',
    mid: '#6a4660',
    near: '#36243d',
    mist: 'rgba(255,170,140,0.3)',
  },
  forest: {
    skyTop: '#8fb9b0',
    skyLow: '#e6f0e0',
    sun: '#fffbe8',
    sunGlow: 'rgba(255,255,230,0.5)',
    sunX: 0.6,
    sunY: 0.22,
    sunR: 26,
    cloud: '#ffffff',
    cloudAlpha: 0.55,
    stars: false,
    far: '#7c9d90',
    snow: null,
    mid: '#46745d',
    near: '#203f30',
    mist: 'rgba(235,245,235,0.55)',
  },
  storm: {
    skyTop: '#2f3742',
    skyLow: '#7d8896',
    sun: null,
    sunGlow: 'rgba(0,0,0,0)',
    sunX: 0.5,
    sunY: 0.3,
    sunR: 0,
    cloud: '#4a5361',
    cloudAlpha: 0.85,
    stars: false,
    far: '#535d6b',
    snow: '#9aa4b0',
    mid: '#3a434e',
    near: '#232a31',
    mist: 'rgba(160,170,185,0.35)',
  },
  night: {
    skyTop: '#0b1230',
    skyLow: '#2c3a6a',
    sun: '#f3f1e0',
    sunGlow: 'rgba(200,210,255,0.25)',
    sunX: 0.78,
    sunY: 0.22,
    sunR: 26,
    cloud: '#3a4776',
    cloudAlpha: 0.5,
    stars: true,
    far: '#26325c',
    snow: '#8f9cc8',
    mid: '#1b2547',
    near: '#0f1630',
    mist: 'rgba(120,140,200,0.2)',
  },
};

/** Width of one repeat of a parallax layer, in texture pixels. */
const TILE_W = 1024;

export function createBackground(scene: Phaser.Scene, theme: Theme, widthPx: number): void {
  const W = GAME.WIDTH;
  const H = GAME.HEIGHT;
  const name: SceneryName = theme.scenery ?? 'dawn';
  const pal = PALETTES[name];
  scene.cameras.main.setBackgroundColor(pal.skyTop);

  // --- sky (fixed to the camera) -------------------------------------------
  scene.add.image(0, 0, skyTexture(scene, name, pal)).setOrigin(0).setScrollFactor(0).setDepth(DEPTH.background);

  // --- drifting clouds -------------------------------------------------------
  const cloudKey = cloudTexture(scene, pal);
  const rand = seededRandom(widthPx + 31);
  const count = name === 'storm' ? 9 : 6;
  for (let i = 0; i < count; i++) {
    const y = 30 + rand() * H * (name === 'storm' ? 0.35 : 0.3);
    const scale = 0.6 + rand() * 0.9;
    const cloud = scene.add
      .image(rand() * (W + 300) - 150, y, cloudKey)
      .setScrollFactor(0.04 + rand() * 0.06, 0)
      .setScale(scale, scale * (0.8 + rand() * 0.3))
      .setAlpha(pal.cloudAlpha * (0.6 + rand() * 0.4))
      .setDepth(DEPTH.background + 1);
    scene.tweens.add({
      targets: cloud,
      x: cloud.x + 160 + rand() * 160,
      duration: 40000 + rand() * 40000,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  // --- landscape layers --------------------------------------------------------
  const layers: Array<[string, number, number]> = [
    [mountainTexture(scene, name, pal), 0.08, H - 60],
    [hillTexture(scene, name, pal), 0.22, H - 10],
    [forestTexture(scene, name, pal), 0.4, H + 20],
  ];
  layers.forEach(([key, scroll, bottom], i) => {
    const tex = scene.textures.get(key).getSourceImage();
    scene.add
      .tileSprite(0, bottom, widthPx * scroll + W + 64, tex.height, key)
      .setOrigin(0, 1)
      .setScrollFactor(scroll, 0)
      .setDepth(DEPTH.hills + i * 2);
    // Mist between layers gives depth.
    scene.add
      .image(0, bottom - tex.height * 0.35, mistTexture(scene, pal))
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setAlpha(0.7 - i * 0.2)
      .setDepth(DEPTH.hills + i * 2 + 1);
  });

  // --- soft vignette -------------------------------------------------------------
  ensureVignette(scene);
  scene.add.image(0, 0, VIGNETTE).setOrigin(0).setScrollFactor(0).setDepth(DEPTH.hud - 3).setAlpha(0.6);
}

/* ---------------------------------------------------------------- painting */

function canvas(scene: Phaser.Scene, key: string, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  if (scene.textures.exists(key)) return key;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return key;
  paint(tex.getContext());
  tex.refresh();
  return key;
}

function skyTexture(scene: Phaser.Scene, name: SceneryName, pal: Palette): string {
  const W = GAME.WIDTH;
  const H = GAME.HEIGHT;
  return canvas(scene, `bg-sky-${name}`, W, H, (ctx) => {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, pal.skyTop);
    grad.addColorStop(0.75, pal.skyLow);
    grad.addColorStop(1, pal.skyLow);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    if (pal.stars) {
      const rand = seededRandom(99);
      for (let i = 0; i < 140; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.25 + rand() * 0.6})`;
        const size = rand() < 0.1 ? 2 : 1;
        ctx.fillRect(rand() * W, rand() * H * 0.6, size, size);
      }
    }

    if (pal.sun) {
      const sx = pal.sunX * W;
      const sy = pal.sunY * H;
      const glow = ctx.createRadialGradient(sx, sy, pal.sunR * 0.6, sx, sy, pal.sunR * 5);
      glow.addColorStop(0, pal.sunGlow);
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = pal.sun;
      ctx.beginPath();
      ctx.arc(sx, sy, pal.sunR, 0, Math.PI * 2);
      ctx.fill();
      if (name === 'night') {
        // Moon craters.
        ctx.fillStyle = 'rgba(180,180,200,0.35)';
        ctx.beginPath();
        ctx.arc(sx - 8, sy - 5, 6, 0, Math.PI * 2);
        ctx.arc(sx + 9, sy + 7, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

function cloudTexture(scene: Phaser.Scene, pal: Palette): string {
  return canvas(scene, `bg-cloud-${pal.cloud}`, 260, 110, (ctx) => {
    const puffs: Array<[number, number, number]> = [
      [60, 70, 34],
      [105, 52, 44],
      [155, 60, 40],
      [200, 72, 30],
      [130, 80, 36],
    ];
    const n = parseInt(pal.cloud.slice(1), 16);
    const rgb = `${(n >> 16) & 0xff},${(n >> 8) & 0xff},${n & 0xff}`;
    for (const [x, y, r] of puffs) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${rgb},0.9)`);
      g.addColorStop(0.6, `rgba(${rgb},0.6)`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** Periodic ridge height over the tile width, so layers repeat seamlessly. */
function ridge(x: number, waves: Array<[number, number, number]>): number {
  let y = 0;
  for (const [harmonic, amp, phase] of waves) y += Math.sin((x / TILE_W) * Math.PI * 2 * harmonic + phase) * amp;
  return y;
}

function mountainTexture(scene: Phaser.Scene, name: SceneryName, pal: Palette): string {
  const h = 300;
  return canvas(scene, `bg-mtn-${name}`, TILE_W, h, (ctx) => {
    const top = (x: number) => 110 - Math.abs(ridge(x, [[3, 70, 0.3], [7, 26, 1.7], [13, 10, 0.2]])) * 0.9 + 40;
    // Body with a gentle vertical shade.
    const grad = ctx.createLinearGradient(0, 30, 0, h);
    grad.addColorStop(0, pal.far);
    grad.addColorStop(1, shade(pal.far, -0.18));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= TILE_W; x += 4) ctx.lineTo(x, top(x));
    ctx.lineTo(TILE_W, h);
    ctx.fill();
    // Light side of each slope.
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let x = 0; x < TILE_W; x += 4) {
      if (top(x + 4) < top(x)) ctx.fillRect(x, top(x), 4, (h - top(x)) * 0.5);
    }
    // Snow caps on the highest peaks.
    if (pal.snow) {
      ctx.fillStyle = pal.snow;
      for (let x = 0; x < TILE_W; x += 2) {
        const y = top(x);
        if (y < 70) ctx.fillRect(x, y, 2, Math.max(2, (70 - y) * 0.6));
      }
    }
  });
}

function hillTexture(scene: Phaser.Scene, name: SceneryName, pal: Palette): string {
  const h = 220;
  return canvas(scene, `bg-hill-${name}`, TILE_W, h, (ctx) => {
    const top = (x: number) => 90 + ridge(x, [[2, 30, 1.1], [5, 14, 0.4], [9, 5, 2.2]]);
    const grad = ctx.createLinearGradient(0, 50, 0, h);
    grad.addColorStop(0, shade(pal.mid, 0.08));
    grad.addColorStop(1, shade(pal.mid, -0.2));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= TILE_W; x += 4) ctx.lineTo(x, top(x));
    ctx.lineTo(TILE_W, h);
    ctx.fill();
    // Scattered small trees on the hills.
    const rand = seededRandom(7);
    for (let i = 0; i < 46; i++) {
      const x = rand() * TILE_W;
      pine(ctx, x, top(x) + 6, 8 + rand() * 8, shade(pal.mid, -0.15));
    }
  });
}

function forestTexture(scene: Phaser.Scene, name: SceneryName, pal: Palette): string {
  const h = 260;
  return canvas(scene, `bg-forest-${name}`, TILE_W, h, (ctx) => {
    const base = (x: number) => 150 + ridge(x, [[4, 10, 0.8], [11, 4, 0.1]]);
    ctx.fillStyle = pal.near;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= TILE_W; x += 4) ctx.lineTo(x, base(x));
    ctx.lineTo(TILE_W, h);
    ctx.fill();
    const rand = seededRandom(21);
    // Two rows of pines, the back row a little lighter.
    for (const [rows, tone, size] of [
      [70, 0.08, 26],
      [55, 0, 38],
    ] as Array<[number, number, number]>) {
      for (let i = 0; i < rows; i++) {
        const x = (i / rows) * TILE_W + rand() * 14;
        const s = size * (0.7 + rand() * 0.6);
        pine(ctx, x, base(x) + 8, s, shade(pal.near, tone));
        // wrap so the seam is covered
        if (x < s) pine(ctx, x + TILE_W, base(x) + 8, s, shade(pal.near, tone));
        if (x > TILE_W - s) pine(ctx, x - TILE_W, base(x) + 8, s, shade(pal.near, tone));
      }
    }
  });
}

function pine(ctx: CanvasRenderingContext2D, x: number, groundY: number, size: number, color: string): void {
  ctx.fillStyle = color;
  const tiers = 3;
  for (let t = 0; t < tiers; t++) {
    const w = size * (0.55 - t * 0.12);
    const y = groundY - size * 0.25 - t * size * 0.28;
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.lineTo(x, y - size * 0.45);
    ctx.lineTo(x + w, y);
    ctx.fill();
  }
  ctx.fillRect(x - 1, groundY - size * 0.28, 2, size * 0.28);
}

function mistTexture(scene: Phaser.Scene, pal: Palette): string {
  const W = GAME.WIDTH;
  return canvas(scene, `bg-mist-${pal.mist}`, W, 90, (ctx) => {
    const grad = ctx.createLinearGradient(0, 0, 0, 90);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, pal.mist);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, 90);
  });
}

/** Lighten (amount > 0) or darken (amount < 0) a #rrggbb colour. */
function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(amount > 0 ? v + (255 - v) * amount : v * (1 + amount))));
  const r = f((n >> 16) & 0xff);
  const g = f((n >> 8) & 0xff);
  const b = f(n & 0xff);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

function ensureVignette(scene: Phaser.Scene): void {
  const W = GAME.WIDTH;
  const H = GAME.HEIGHT;
  if (scene.textures.exists(VIGNETTE)) return;
  const tex = scene.textures.createCanvas(VIGNETTE, W, H);
  if (!tex) return;
  const ctx = tex.getContext();
  const grad = ctx.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, H * 0.95);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  tex.refresh();
}
