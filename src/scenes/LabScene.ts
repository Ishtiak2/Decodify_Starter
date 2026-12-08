import Phaser from 'phaser';
import { GAME, SCENES } from '@/config/game';
import { resolveTheme } from '@/config/theme';
import { aiAvailable, askJson } from '@/ai/client';
import {
  buildAndValidate,
  isLevelPlan,
  planPrompt,
  randomPlan,
  type LevelPlan,
} from '@/ai/levelgen';
import { audio } from '@/core/audio';
import { createBackground } from '@/core/background';
import { NEON } from '@/core/textures';
import { registerLevel } from '@/levels/worlds';
import { gameState } from '@/systems/GameState';
import { Button } from '@/ui/Button';
import type { LevelDef } from '@/types';

const CACHE_KEY = 'decodify.lab.v1';

const SYSTEM =
  'You are ORACLE, level designer for the platformer Decodify. You output only JSON plans; ' +
  'the game builds and validates the actual map from your plan.';

/**
 * Glitch Lab: AI-designed levels.
 *
 * Gemini (or any OpenAI-compatible model) designs a level *plan* from a seed
 * and difficulty. The game builds the map from fixed building blocks,
 * validates it, retries the AI once with the validator's errors, caches the
 * last good level, and falls back to a seeded offline generator. The lab
 * always produces a playable level, online or not.
 */
export class LabScene extends Phaser.Scene {
  private seed = 1;
  private difficulty = 1;
  private online = false;
  private busy = false;
  private status!: Phaser.GameObjects.Text;
  private seedText!: Phaser.GameObjects.Text;
  private diffText!: Phaser.GameObjects.Text;
  private preview?: Phaser.GameObjects.Graphics;

  constructor() {
    super(SCENES.LAB);
  }

  create(): void {
    this.busy = false;
    this.seed = Math.floor(Math.random() * 9000) + 1000;
    createBackground(this, resolveTheme('void'), GAME.WIDTH);
    audio.attach(this);
    audio.playMusic('lab');

    this.add
      .text(GAME.WIDTH / 2, 48, 'GLITCH LAB', {
        fontFamily: GAME.MONO,
        fontSize: '40px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setShadow(0, 0, NEON.magenta, 16, false, true);
    this.add
      .text(GAME.WIDTH / 2, 84, 'ORACLE designs a brand-new sector from a seed. Every level is checked before you play it.', {
        fontFamily: GAME.MONO,
        fontSize: '12px',
        color: '#c9d6ff',
      })
      .setOrigin(0.5);

    this.seedText = this.add
      .text(GAME.WIDTH / 2 - 150, 130, '', { fontFamily: GAME.MONO, fontSize: '18px', color: NEON.yellow })
      .setOrigin(0.5);
    this.diffText = this.add
      .text(GAME.WIDTH / 2 + 150, 130, '', { fontFamily: GAME.MONO, fontSize: '18px', color: NEON.cyan })
      .setOrigin(0.5);
    this.add
      .text(GAME.WIDTH / 2 - 150, 154, '↑↓ change   N new random', { fontFamily: GAME.MONO, fontSize: '10px', color: '#8a93b0' })
      .setOrigin(0.5);
    this.add
      .text(GAME.WIDTH / 2 + 150, 154, '← → difficulty', { fontFamily: GAME.MONO, fontSize: '10px', color: '#8a93b0' })
      .setOrigin(0.5);
    this.refreshLabels();

    new Button(this, GAME.WIDTH / 2, 206, 'GENERATE & PLAY', {
      primary: true,
      width: 320,
      onClick: () => void this.generate(),
    });
    const cached = this.cached();
    if (cached) {
      new Button(this, GAME.WIDTH / 2, 260, `Replay last: ${cached.name}`, {
        width: 320,
        onClick: () => this.play(cached),
      });
    }

    this.status = this.add
      .text(GAME.WIDTH / 2, 312, 'Checking ORACLE link...', {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        color: '#9fb4cc',
        align: 'center',
        wordWrap: { width: 760 },
      })
      .setOrigin(0.5);

    void aiAvailable().then((online) => {
      this.online = online;
      if (!this.busy) {
        this.status.setText(
          online
            ? 'ORACLE ONLINE: Gemini will design the level.'
            : 'ORACLE OFFLINE: using the built-in seeded generator (same seed = same level).',
        );
        this.status.setColor(online ? NEON.green : '#9fb4cc');
      }
    });

    this.add
      .text(GAME.WIDTH / 2, GAME.HEIGHT - 24, 'ENTER generate   C replay last   ESC back', {
        fontFamily: GAME.MONO,
        fontSize: '12px',
        color: '#c9d6e8',
      })
      .setOrigin(0.5);

    const kb = this.input.keyboard;
    kb?.on('keydown', () => audio.unlock());
    kb?.on('keydown-UP', () => this.changeSeed(1));
    kb?.on('keydown-DOWN', () => this.changeSeed(-1));
    kb?.on('keydown-LEFT', () => this.changeDifficulty(-1));
    kb?.on('keydown-RIGHT', () => this.changeDifficulty(1));
    kb?.on('keydown-N', () => {
      this.seed = Math.floor(Math.random() * 9000) + 1000;
      this.refreshLabels();
    });
    kb?.on('keydown-ENTER', () => void this.generate());
    kb?.on('keydown-C', () => {
      const last = this.cached();
      if (last) this.play(last);
    });
    kb?.on('keydown-ESC', () => this.scene.start(SCENES.TITLE));
  }

  private refreshLabels(): void {
    this.seedText.setText(`SEED ${this.seed}`);
    this.diffText.setText(`DIFFICULTY ${'■'.repeat(this.difficulty)}${'□'.repeat(3 - this.difficulty)}`);
  }

  private changeSeed(d: number): void {
    if (this.busy) return;
    this.seed = Math.max(1, this.seed + d);
    audio.play('select');
    this.refreshLabels();
  }

  private changeDifficulty(d: number): void {
    if (this.busy) return;
    this.difficulty = Phaser.Math.Clamp(this.difficulty + d, 1, 3);
    audio.play('select');
    this.refreshLabels();
  }

  private async generate(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    audio.play('confirm');
    const id = `lab-${this.seed}-${this.difficulty}`;
    let level: LevelDef | null = null;
    let source = 'offline generator';

    if (this.online) {
      this.status.setText('ORACLE is designing your sector...').setColor(NEON.cyan);
      this.pulse();
      let prompt = planPrompt(this.seed, this.difficulty);
      for (let attempt = 0; attempt < 2 && !level; attempt++) {
        const plan = await askJson<LevelPlan>(prompt, isLevelPlan, { system: SYSTEM, temperature: 0.8 });
        if (!this.scene.isActive()) return;
        if (!plan) {
          prompt += ' Your last reply was not valid JSON in the required shape. Reply with the JSON object only.';
          continue;
        }
        const { level: built, errors } = buildAndValidate(plan, id, this.seed);
        if (errors.length === 0) {
          level = built;
          source = 'Gemini';
        } else {
          prompt += ` The level failed validation: ${errors.slice(0, 3).join('; ')}. Fix the plan.`;
        }
      }
    }

    if (!level) {
      const { level: built, errors } = buildAndValidate(randomPlan(this.seed, this.difficulty), id, this.seed);
      // The offline generator is unit-tested to always validate, but never trust blindly.
      if (errors.length > 0) {
        this.status.setText('Could not build a level. Try another seed.').setColor(NEON.red);
        this.busy = false;
        return;
      }
      level = built;
    }

    this.status.setText(`"${level.name}" ready (${source}). Loading...`).setColor(NEON.green);
    this.drawPreview(level);
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(level));
    } catch {
      // ignore
    }
    this.time.delayedCall(1100, () => this.play(level as LevelDef));
  }

  private pulse(): void {
    this.tweens.add({ targets: this.status, alpha: 0.4, duration: 400, yoyo: true, repeat: -1 });
  }

  /** A tiny minimap of the generated level. */
  private drawPreview(level: LevelDef): void {
    this.tweens.killTweensOf(this.status);
    this.status.setAlpha(1);
    this.preview?.destroy();
    const g = this.add.graphics();
    this.preview = g;
    const w = level.map[0]?.length ?? 1;
    const scale = Math.min(4, 820 / w);
    const ox = GAME.WIDTH / 2 - (w * scale) / 2;
    const oy = 350;
    const colors: Record<string, number> = { '#': 0x2ef2ff, '=': 0xff2fd6, '^': 0xff3b5c, S: 0x5dff9b, C: 0xff2fd6, R: 0xff3b5c, B: 0x3d7bff };
    level.map.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const c = colors[row[x] ?? '.'];
        if (c === undefined) continue;
        g.fillStyle(c, row[x] === '#' ? 0.35 : 0.9);
        g.fillRect(ox + x * scale, oy + y * scale, scale, scale);
      }
    });
    for (const o of level.objects ?? []) {
      const color = o.type === 'coin' ? 0xffe14d : o.type === 'goal' ? 0x5dff9b : o.type.startsWith('enemy') ? 0xff3b5c : 0xffffff;
      g.fillStyle(color, 1);
      g.fillRect(ox + o.x * scale, oy + o.y * scale, scale, scale);
    }
  }

  private cached(): LevelDef | null {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const level = JSON.parse(raw) as LevelDef;
      return typeof level?.id === 'string' && Array.isArray(level.map) ? level : null;
    } catch {
      return null;
    }
  }

  private play(level: LevelDef): void {
    registerLevel(level);
    gameState.startRun(level.id);
    this.scene.start(SCENES.GAME, { levelId: level.id });
  }
}
