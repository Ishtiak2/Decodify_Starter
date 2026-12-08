import Phaser from 'phaser';
import { seededRandom } from '@/utils/math';

/**
 * Decodify's art is **generated at runtime** with the canvas API, in a
 * neon "corrupted city" style. No downloads, no licences, nothing to break.
 *
 * Optional PNG packs in `public/assets/` can replace any key: see
 * `src/core/assets.ts`. If a file is missing, these drawings are used.
 */

export const TEX = {
  hero: 'hero',
  walker: 'walker',
  npc: 'npc',
  coin: 'coin',
  goal: 'goal',
  spring: 'spring',
  spike: 'spike',
  platform: 'platform',
  particle: 'particle',
  tileGrass: 'tile-grass',
  tileDirt: 'tile-dirt',
  tileOneway: 'tile-oneway',
  // Decodify additions
  tileCorrupt: 'tile-corrupt',
  blockRed: 'block-red',
  blockBlue: 'block-blue',
  blockOff: 'block-off',
  switcher: 'switch',
  beacon: 'beacon',
  crawler: 'crawler',
  drone: 'drone',
  fragment: 'fragment',
  life: 'life',
  boss: 'boss',
  bossShot: 'boss-shot',
  oracle: 'oracle',
  npcKernel: 'npc-kernel',
  spark: 'spark',
  dashOrb: 'dash-orb',
} as const;

/** Shared neon palette, also used by scenes for UI colour. */
export const NEON = {
  ink: '#07060f',
  night: '#0d0b1f',
  panel: '#171a33',
  panelLight: '#242a4d',
  cyan: '#2ef2ff',
  magenta: '#ff2fd6',
  yellow: '#ffe14d',
  green: '#5dff9b',
  red: '#ff3b5c',
  blue: '#3d7bff',
  purple: '#8a5cff',
  white: '#f2f6ff',
} as const;

/** The hero sheet is 8 frames of 32×32, laid out left to right. */
export const HERO_FRAME_SIZE = 32;
export const HERO_FRAME_COUNT = 8;

type Ctx = CanvasRenderingContext2D;

function makeCanvas(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  draw: (ctx: Ctx) => void,
): void {
  if (scene.textures.exists(key)) return;
  const texture = scene.textures.createCanvas(key, width, height);
  if (!texture) return;
  const ctx = texture.getContext();
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  texture.refresh();
}

function rounded(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function circle(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.closePath();
}

function px(ctx: Ctx, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function glow(ctx: Ctx, color: string, blur: number, fn: () => void): void {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  fn();
  ctx.restore();
}

/* ------------------------------------------------------------------ tiles */

/** Inner metal panel with faint circuit traces. */
function drawPanel(ctx: Ctx, seed: number): void {
  px(ctx, 0, 0, 32, 32, NEON.panel);
  px(ctx, 0, 0, 32, 1, '#20254a');
  px(ctx, 0, 0, 1, 32, '#20254a');
  px(ctx, 31, 0, 1, 32, '#0e1024');
  px(ctx, 0, 31, 32, 1, '#0e1024');

  const rand = seededRandom(seed);
  ctx.strokeStyle = 'rgba(46, 242, 255, 0.12)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    const x = 4 + Math.floor(rand() * 24);
    const y = 4 + Math.floor(rand() * 24);
    ctx.beginPath();
    ctx.moveTo(x + 0.5, y + 0.5);
    ctx.lineTo(x + 0.5, y + 6.5);
    ctx.lineTo(x + 6.5, y + 6.5);
    ctx.stroke();
    px(ctx, x + 5, y + 5, 3, 3, 'rgba(46, 242, 255, 0.22)');
  }
  // rivets
  px(ctx, 3, 3, 2, 2, '#2c3360');
  px(ctx, 27, 27, 2, 2, '#2c3360');
}

function drawDirt(ctx: Ctx): void {
  drawPanel(ctx, 7);
}

/** A solid tile with open air above: neon edge strip on top. */
function drawGrassTop(ctx: Ctx): void {
  drawPanel(ctx, 11);
  px(ctx, 0, 0, 32, 6, NEON.panelLight);
  glow(ctx, NEON.cyan, 6, () => px(ctx, 0, 0, 32, 2, NEON.cyan));
  px(ctx, 0, 2, 32, 1, 'rgba(46, 242, 255, 0.45)');
  for (let x = 2; x < 32; x += 8) px(ctx, x, 4, 4, 1, 'rgba(255, 47, 214, 0.55)');
}

/** Hologram bridge: stand on it, jump up through it, hold Down to drop. */
function drawOneway(ctx: Ctx): void {
  glow(ctx, NEON.magenta, 6, () => px(ctx, 0, 1, 32, 3, NEON.magenta));
  px(ctx, 0, 4, 32, 4, 'rgba(255, 47, 214, 0.28)');
  for (let x = 1; x < 32; x += 4) px(ctx, x, 8, 2, 2, 'rgba(255, 47, 214, 0.35)');
}

/** Corrupted block: solid, unless you Glitch Dash through it. */
function drawCorrupt(ctx: Ctx): void {
  const rand = seededRandom(99);
  px(ctx, 0, 0, 32, 32, '#2a0f2f');
  for (let i = 0; i < 40; i++) {
    const c = rand() < 0.5 ? 'rgba(255, 47, 214, 0.6)' : 'rgba(46, 242, 255, 0.45)';
    px(ctx, Math.floor(rand() * 30), Math.floor(rand() * 30), 2 + Math.floor(rand() * 5), 1, c);
  }
  ctx.strokeStyle = NEON.magenta;
  ctx.setLineDash([3, 2]);
  ctx.strokeRect(0.5, 0.5, 31, 31);
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = 'bold 10px monospace';
  ctx.fillText('ERR', 7, 20);
}

function drawFirewallBlock(ctx: Ctx, color: string, solid: boolean): void {
  if (solid) {
    px(ctx, 0, 0, 32, 32, color);
    px(ctx, 2, 2, 28, 28, 'rgba(0,0,0,0.35)');
    glow(ctx, color, 6, () => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, 30, 30);
    });
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    for (let i = -32; i < 32; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 32);
      ctx.lineTo(i + 32, 0);
      ctx.stroke();
    }
  } else {
    ctx.strokeStyle = 'rgba(242,246,255,0.35)';
    ctx.setLineDash([2, 3]);
    ctx.strokeRect(1.5, 1.5, 29, 29);
    ctx.setLineDash([]);
  }
}

function drawSpike(ctx: Ctx): void {
  // laser emitters with red energy spikes
  px(ctx, 0, 26, 32, 6, '#2a1020');
  px(ctx, 0, 26, 32, 1, NEON.red);
  glow(ctx, NEON.red, 8, () => {
    ctx.fillStyle = NEON.red;
    for (let i = 0; i < 4; i++) {
      const x = i * 8;
      ctx.beginPath();
      ctx.moveTo(x + 1, 26);
      ctx.lineTo(x + 4, 13);
      ctx.lineTo(x + 7, 26);
      ctx.closePath();
      ctx.fill();
    }
  });
  ctx.fillStyle = '#ffd1da';
  for (let i = 0; i < 4; i++) px(ctx, i * 8 + 3, 18, 2, 7, '#ffd1da');
}

function drawSpring(ctx: Ctx): void {
  // jump pad
  px(ctx, 3, 26, 26, 6, '#1b2040');
  glow(ctx, NEON.green, 10, () => {
    rounded(ctx, 2, 18, 28, 8, 3);
    ctx.fillStyle = NEON.green;
    ctx.fill();
  });
  ctx.fillStyle = NEON.ink;
  ctx.beginPath();
  ctx.moveTo(10, 24);
  ctx.lineTo(16, 19);
  ctx.lineTo(22, 24);
  ctx.closePath();
  ctx.fill();
}

function drawPlatform(ctx: Ctx): void {
  rounded(ctx, 0, 3, 96, 14, 4);
  ctx.fillStyle = NEON.panelLight;
  ctx.fill();
  glow(ctx, NEON.cyan, 6, () => px(ctx, 2, 3, 92, 2, NEON.cyan));
  for (let x = 10; x < 90; x += 16) px(ctx, x, 9, 8, 2, 'rgba(46,242,255,0.35)');
  // thrusters
  glow(ctx, NEON.magenta, 8, () => {
    px(ctx, 12, 17, 10, 4, NEON.magenta);
    px(ctx, 74, 17, 10, 4, NEON.magenta);
  });
}

/** Data bit: a spinning yellow chip. */
function drawCoin(ctx: Ctx): void {
  glow(ctx, NEON.yellow, 8, () => {
    ctx.fillStyle = NEON.yellow;
    ctx.beginPath();
    ctx.moveTo(12, 2);
    ctx.lineTo(21, 7);
    ctx.lineTo(21, 17);
    ctx.lineTo(12, 22);
    ctx.lineTo(3, 17);
    ctx.lineTo(3, 7);
    ctx.closePath();
    ctx.fill();
  });
  ctx.fillStyle = '#7a5a00';
  ctx.font = 'bold 11px monospace';
  ctx.fillText('1', 9, 16);
  px(ctx, 6, 7, 3, 2, 'rgba(255,255,255,0.8)');
}

/** Commit terminal: the level exit. */
function drawGoal(ctx: Ctx): void {
  px(ctx, 6, 20, 20, 76, '#1b2040');
  px(ctx, 4, 88, 24, 8, NEON.panelLight);
  glow(ctx, NEON.green, 10, () => {
    ctx.strokeStyle = NEON.green;
    ctx.lineWidth = 2;
    ctx.strokeRect(7, 21, 18, 74);
  });
  px(ctx, 9, 26, 14, 16, '#0b2a1d');
  ctx.fillStyle = NEON.green;
  ctx.font = 'bold 8px monospace';
  ctx.fillText('>_', 10, 37);
  for (let y = 48; y < 84; y += 6) px(ctx, 10, y, 12, 2, 'rgba(93,255,155,0.45)');
  // antenna + beacon
  px(ctx, 15, 4, 2, 16, NEON.panelLight);
  glow(ctx, NEON.green, 12, () => {
    circle(ctx, 16, 5, 4);
    ctx.fillStyle = NEON.green;
    ctx.fill();
  });
}

/** PATCH, the maintenance bot. */
function drawNpc(ctx: Ctx): void {
  rounded(ctx, 6, 8, 20, 18, 5);
  ctx.fillStyle = '#3a4270';
  ctx.fill();
  px(ctx, 9, 12, 14, 7, NEON.ink);
  glow(ctx, NEON.cyan, 6, () => {
    px(ctx, 11, 14, 3, 3, NEON.cyan);
    px(ctx, 18, 14, 3, 3, NEON.cyan);
  });
  px(ctx, 15, 3, 2, 5, '#3a4270');
  glow(ctx, NEON.yellow, 6, () => px(ctx, 14, 1, 4, 3, NEON.yellow));
  px(ctx, 9, 26, 5, 5, '#262c52');
  px(ctx, 18, 26, 5, 5, '#262c52');
  px(ctx, 6, 22, 20, 2, NEON.yellow);
}

/** KERNEL, the gatekeeper: taller, red visor. */
function drawKernel(ctx: Ctx): void {
  rounded(ctx, 5, 4, 22, 24, 3);
  ctx.fillStyle = '#4a2440';
  ctx.fill();
  px(ctx, 8, 9, 16, 5, NEON.ink);
  glow(ctx, NEON.red, 6, () => px(ctx, 9, 10, 14, 3, NEON.red));
  px(ctx, 8, 18, 16, 2, '#7a3a66');
  px(ctx, 8, 22, 16, 2, '#7a3a66');
  px(ctx, 8, 28, 6, 4, '#2c1426');
  px(ctx, 18, 28, 6, 4, '#2c1426');
}

/** ORACLE: a floating holographic eye. */
function drawOracle(ctx: Ctx): void {
  glow(ctx, NEON.cyan, 10, () => {
    ctx.strokeStyle = NEON.cyan;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(16, 16, 13, 8, 0, 0, Math.PI * 2);
    ctx.stroke();
  });
  circle(ctx, 16, 16, 5);
  ctx.fillStyle = NEON.magenta;
  ctx.fill();
  circle(ctx, 16, 16, 2);
  ctx.fillStyle = NEON.white;
  ctx.fill();
  px(ctx, 15, 0, 2, 4, 'rgba(46,242,255,0.6)');
  px(ctx, 15, 28, 2, 4, 'rgba(46,242,255,0.6)');
}

/** Glitch bug (walker): 2 frames. */
function drawWalker(ctx: Ctx): void {
  const frame = (ox: number, leg: number) => {
    rounded(ctx, ox + 4, 10, 24, 16, 7);
    ctx.fillStyle = '#3b1240';
    ctx.fill();
    ctx.strokeStyle = NEON.magenta;
    ctx.lineWidth = 1;
    ctx.stroke();
    px(ctx, ox + 15, 10, 2, 16, 'rgba(255,47,214,0.5)');
    glow(ctx, NEON.red, 6, () => {
      px(ctx, ox + 7, 15, 4, 4, NEON.red);
    });
    px(ctx, ox + 8, 16, 2, 2, NEON.white);
    // antennae
    px(ctx, ox + 5, 6, 2, 5, NEON.magenta);
    px(ctx, ox + 3, 5, 3, 2, NEON.magenta);
    // legs
    ctx.fillStyle = '#8a2a7a';
    for (let i = 0; i < 3; i++) {
      const x = ox + 8 + i * 7;
      const off = (i + leg) % 2 === 0 ? 0 : 2;
      ctx.fillRect(x - off, 26, 2, 5);
    }
  };
  frame(0, 0);
  frame(32, 1);
}

/** Bug crawler: hugs walls and ceilings. 2 frames. */
function drawCrawler(ctx: Ctx): void {
  const frame = (ox: number, leg: number) => {
    ctx.fillStyle = '#123a2a';
    ctx.beginPath();
    ctx.ellipse(ox + 16, 20, 12, 9, 0, Math.PI, 0);
    ctx.fill();
    px(ctx, ox + 4, 20, 24, 4, '#0b2a1d');
    glow(ctx, NEON.green, 8, () => {
      ctx.strokeStyle = NEON.green;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(ox + 16, 20, 12, 9, 0, Math.PI, 0);
      ctx.stroke();
    });
    for (let i = 0; i < 4; i++) {
      const x = ox + 6 + i * 6;
      px(ctx, x, 24 + ((i + leg) % 2), 2, 6, NEON.green);
    }
    px(ctx, ox + 11, 15, 3, 3, NEON.red);
    px(ctx, ox + 18, 15, 3, 3, NEON.red);
  };
  frame(0, 0);
  frame(32, 1);
}

/** Packet drone: hovering, 2 frames (propeller). */
function drawDrone(ctx: Ctx): void {
  const frame = (ox: number, f: number) => {
    rounded(ctx, ox + 6, 10, 20, 14, 5);
    ctx.fillStyle = '#2b2f5c';
    ctx.fill();
    glow(ctx, NEON.yellow, 8, () => {
      circle(ctx, ox + 16, 17, 4);
      ctx.fillStyle = NEON.yellow;
      ctx.fill();
    });
    px(ctx, ox + 15, 16, 2, 2, NEON.ink);
    px(ctx, ox + 15, 5, 2, 5, '#4a4f86');
    const w = f === 0 ? 20 : 10;
    px(ctx, ox + 16 - w / 2, 4, w, 2, NEON.cyan);
    px(ctx, ox + 8, 24, 3, 4, '#4a4f86');
    px(ctx, ox + 21, 24, 3, 4, '#4a4f86');
  };
  frame(0, 0);
  frame(32, 1);
}

/** NULL, the boss. 64×64, 2 frames (calm / angry). */
function drawBoss(ctx: Ctx): void {
  const frame = (ox: number, angry: boolean) => {
    const rand = seededRandom(angry ? 5 : 3);
    const core = angry ? NEON.red : NEON.magenta;
    glow(ctx, core, 16, () => {
      ctx.fillStyle = '#12061a';
      ctx.beginPath();
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const r = 24 + rand() * 7;
        const x = ox + 32 + Math.cos(a) * r;
        const y = 32 + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = core;
      ctx.lineWidth = 2;
      ctx.stroke();
    });
    for (let i = 0; i < 18; i++) {
      px(ctx, ox + 12 + rand() * 40, 12 + rand() * 40, 3 + rand() * 6, 1, 'rgba(46,242,255,0.5)');
    }
    glow(ctx, core, 12, () => {
      circle(ctx, ox + 32, 30, 9);
      ctx.fillStyle = core;
      ctx.fill();
    });
    circle(ctx, ox + 32, 30, 4);
    ctx.fillStyle = NEON.white;
    ctx.fill();
    ctx.fillStyle = NEON.white;
    ctx.font = 'bold 9px monospace';
    ctx.fillText('NULL', ox + 21, 52);
  };
  frame(0, false);
  frame(64, true);
}

/** Save beacon: 2 frames, off and on. */
function drawBeacon(ctx: Ctx): void {
  const frame = (ox: number, on: boolean) => {
    const c = on ? NEON.green : '#5a6088';
    px(ctx, ox + 14, 8, 4, 22, '#2c3360');
    px(ctx, ox + 8, 28, 16, 4, '#2c3360');
    glow(ctx, c, on ? 12 : 0, () => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(ox + 16, 1);
      ctx.lineTo(ox + 23, 9);
      ctx.lineTo(ox + 16, 15);
      ctx.lineTo(ox + 9, 9);
      ctx.closePath();
      ctx.fill();
    });
  };
  frame(0, false);
  frame(32, true);
}

/** Firewall switch: 2 frames (red active / blue active). */
function drawSwitch(ctx: Ctx): void {
  const frame = (ox: number, color: string) => {
    px(ctx, ox + 4, 22, 24, 10, '#2c3360');
    glow(ctx, color, 10, () => {
      rounded(ctx, ox + 8, 12, 16, 12, 4);
      ctx.fillStyle = color;
      ctx.fill();
    });
    px(ctx, ox + 12, 16, 8, 3, 'rgba(255,255,255,0.7)');
  };
  frame(0, NEON.red);
  frame(32, NEON.blue);
}

/** Key fragment: rare magenta shard. */
function drawFragment(ctx: Ctx): void {
  glow(ctx, NEON.magenta, 10, () => {
    ctx.fillStyle = NEON.magenta;
    ctx.beginPath();
    ctx.moveTo(12, 1);
    ctx.lineTo(21, 12);
    ctx.lineTo(12, 23);
    ctx.lineTo(3, 12);
    ctx.closePath();
    ctx.fill();
  });
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath();
  ctx.moveTo(12, 4);
  ctx.lineTo(16, 12);
  ctx.lineTo(12, 12);
  ctx.closePath();
  ctx.fill();
}

/** Extra life. */
function drawLife(ctx: Ctx): void {
  glow(ctx, NEON.red, 8, () => {
    ctx.fillStyle = NEON.red;
    ctx.beginPath();
    ctx.moveTo(12, 21);
    ctx.bezierCurveTo(-2, 11, 4, 0, 12, 7);
    ctx.bezierCurveTo(20, 0, 26, 11, 12, 21);
    ctx.fill();
  });
  px(ctx, 7, 7, 3, 2, 'rgba(255,255,255,0.8)');
}

/**
 * BYTE: hooded courier-hacker with a glowing visor and a magenta scarf.
 * Frames: 0 idle | 1-4 run | 5 jump | 6 fall | 7 hurt.
 */
function drawHero(ctx: Ctx): void {
  const coat = '#2a3170';
  const coatDark = '#1a1f4d';
  const hood = '#353d8a';
  const scarf = NEON.magenta;
  const boot = '#0e1024';

  for (let index = 0; index < HERO_FRAME_COUNT; index++) {
    const ox = index * HERO_FRAME_SIZE;
    const isRun = index >= 1 && index <= 4;
    const phase = isRun ? index - 1 : 0;
    const bob = isRun && phase % 2 === 1 ? 1 : 0;
    const hurt = index === 7;

    let footA = 26;
    let footB = 26;
    let offA = -6;
    let offB = 2;
    if (isRun) {
      const swing = [0, 3, 0, -3][phase] ?? 0;
      const lift = [0, 2, 0, 2][phase] ?? 0;
      offA = -5 + swing;
      offB = 1 - swing;
      footA = 26 - (phase % 2 === 1 ? lift : 0);
      footB = 26 - (phase % 2 === 1 ? 0 : 1);
    } else if (index === 5) {
      footA = 23;
      footB = 24;
      offA = -5;
      offB = 1;
    } else if (index === 6 || hurt) {
      offA = -8;
      offB = 4;
    }

    // boots
    px(ctx, ox + 16 + offA, footA, 6, 5, boot);
    px(ctx, ox + 16 + offB, footB, 6, 5, boot);
    px(ctx, ox + 16 + offA, footA + 4, 6, 1, NEON.cyan);
    px(ctx, ox + 16 + offB, footB + 4, 6, 1, NEON.cyan);

    // coat
    rounded(ctx, ox + 9, 13 + bob, 14, 14, 4);
    ctx.fillStyle = coat;
    ctx.fill();
    px(ctx, ox + 9, 23 + bob, 14, 4, coatDark);
    px(ctx, ox + 15, 15 + bob, 2, 10, coatDark);

    // scarf (flows back)
    const flow = isRun || index === 5 || index === 6 ? 4 : 1;
    px(ctx, ox + 9, 12 + bob, 14, 3, scarf);
    px(ctx, ox + 5 - flow, 13 + bob, 5 + flow, 2, scarf);
    px(ctx, ox + 3 - flow, 15 + bob, 3, 2, scarf);

    // hood + head
    rounded(ctx, ox + 8, 2 + bob, 16, 12, 6);
    ctx.fillStyle = hood;
    ctx.fill();

    // visor
    if (hurt) {
      px(ctx, ox + 12, 7 + bob, 11, 4, NEON.ink);
      px(ctx, ox + 13, 8 + bob, 2, 2, NEON.red);
      px(ctx, ox + 19, 8 + bob, 2, 2, NEON.red);
    } else {
      px(ctx, ox + 12, 6 + bob, 11, 5, NEON.ink);
      glow(ctx, NEON.cyan, 6, () => px(ctx, ox + 13, 7 + bob, 9, 2, NEON.cyan));
      px(ctx, ox + 19, 9 + bob, 3, 1, 'rgba(46,242,255,0.6)');
    }

    // arm
    if (index === 5) {
      px(ctx, ox + 22, 6 + bob, 3, 8, coat);
    } else {
      const armSwing = isRun ? ([2, 0, -2, 0][phase] ?? 0) : 0;
      px(ctx, ox + 21 + armSwing, 15 + bob, 3, 7, coat);
      px(ctx, ox + 21 + armSwing, 21 + bob, 3, 2, NEON.cyan);
    }
  }
}

/* ------------------------------------------------------------------- entry */

export function createGameTextures(scene: Phaser.Scene): void {
  makeCanvas(scene, TEX.tileDirt, 32, 32, drawDirt);
  makeCanvas(scene, TEX.tileGrass, 32, 32, drawGrassTop);
  makeCanvas(scene, TEX.tileOneway, 32, 32, drawOneway);
  makeCanvas(scene, TEX.tileCorrupt, 32, 32, drawCorrupt);
  makeCanvas(scene, TEX.blockRed, 32, 32, (c) => drawFirewallBlock(c, NEON.red, true));
  makeCanvas(scene, TEX.blockBlue, 32, 32, (c) => drawFirewallBlock(c, NEON.blue, true));
  makeCanvas(scene, TEX.blockOff, 32, 32, (c) => drawFirewallBlock(c, NEON.white, false));
  makeCanvas(scene, TEX.spike, 32, 32, drawSpike);
  makeCanvas(scene, TEX.spring, 32, 32, drawSpring);
  makeCanvas(scene, TEX.platform, 96, 24, drawPlatform);
  makeCanvas(scene, TEX.coin, 24, 24, drawCoin);
  makeCanvas(scene, TEX.fragment, 24, 24, drawFragment);
  makeCanvas(scene, TEX.life, 24, 24, drawLife);
  makeCanvas(scene, TEX.goal, 32, 96, drawGoal);
  makeCanvas(scene, TEX.npc, 32, 32, drawNpc);
  makeCanvas(scene, TEX.npcKernel, 32, 32, drawKernel);
  makeCanvas(scene, TEX.oracle, 32, 32, drawOracle);
  makeCanvas(scene, TEX.walker, 64, 32, drawWalker);
  makeCanvas(scene, TEX.crawler, 64, 32, drawCrawler);
  makeCanvas(scene, TEX.drone, 64, 32, drawDrone);
  makeCanvas(scene, TEX.beacon, 64, 32, drawBeacon);
  makeCanvas(scene, TEX.switcher, 64, 32, drawSwitch);
  makeCanvas(scene, TEX.boss, 128, 64, drawBoss);
  makeCanvas(scene, TEX.bossShot, 16, 16, (ctx) => {
    glow(ctx, NEON.red, 8, () => {
      circle(ctx, 8, 8, 5);
      ctx.fillStyle = NEON.red;
      ctx.fill();
    });
    circle(ctx, 8, 8, 2);
    ctx.fillStyle = NEON.white;
    ctx.fill();
  });
  makeCanvas(scene, TEX.particle, 8, 8, (ctx) => {
    circle(ctx, 4, 4, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  });
  makeCanvas(scene, TEX.spark, 4, 4, (ctx) => px(ctx, 0, 0, 4, 4, '#ffffff'));
  makeCanvas(scene, TEX.dashOrb, 16, 16, (ctx) => {
    glow(ctx, NEON.cyan, 6, () => {
      circle(ctx, 8, 8, 5);
      ctx.fillStyle = NEON.cyan;
      ctx.fill();
    });
  });

  makeCanvas(scene, TEX.hero, HERO_FRAME_SIZE * HERO_FRAME_COUNT, HERO_FRAME_SIZE, drawHero);
  addStripFrames(scene, TEX.hero, HERO_FRAME_COUNT, HERO_FRAME_SIZE);
  addStripFrames(scene, TEX.walker, 2, 32);
  addStripFrames(scene, TEX.crawler, 2, 32);
  addStripFrames(scene, TEX.drone, 2, 32);
  addStripFrames(scene, TEX.beacon, 2, 32);
  addStripFrames(scene, TEX.switcher, 2, 32);
  addStripFrames(scene, TEX.boss, 2, 64);
}

function addStripFrames(scene: Phaser.Scene, key: string, count: number, size: number): void {
  const texture = scene.textures.get(key);
  if (texture.frameTotal > 1) return;
  for (let i = 0; i < count; i++) {
    texture.add(i, 0, i * size, 0, size, size);
  }
}
