import Phaser from 'phaser';
import { GAME, SCENES } from '@/config/game';
import { resolveTheme } from '@/config/theme';
import { audio } from '@/core/audio';
import { createBackground } from '@/core/background';
import { NEON } from '@/core/textures';
import { WORLDS, type World } from '@/levels/worlds';
import { save } from '@/systems/SaveManager';
import { gameState } from '@/systems/GameState';
import type { LevelDef } from '@/types';

interface Card {
  level: LevelDef;
  container: Phaser.GameObjects.Container;
  frame: Phaser.GameObjects.Rectangle;
  locked: boolean;
  row: number;
}

/**
 * Level select: one row per world, cards show stars, key fragment and best
 * time. Layout adapts to any number of worlds and levels.
 *
 * Judges: press U to unlock everything.
 */
export class LevelSelectScene extends Phaser.Scene {
  private cards: Card[] = [];
  private selected = 0;

  constructor() {
    super(SCENES.LEVEL_SELECT);
  }

  create(): void {
    this.cards = [];
    createBackground(this, resolveTheme('rooftops'), GAME.WIDTH);
    audio.attach(this);
    audio.playMusic('title');

    this.add
      .text(GAME.WIDTH / 2, 42, 'SELECT SECTOR', {
        fontFamily: GAME.MONO,
        fontSize: '34px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setShadow(0, 0, NEON.magenta, 14, false, true);

    this.add
      .text(
        GAME.WIDTH / 2,
        76,
        `★ ${save.totalStars()} stars    ◆ ${save.fragmentCount()} key fragments    clear a sector to unlock the next`,
        { fontFamily: GAME.MONO, fontSize: '12px', color: '#c9d6ff' },
      )
      .setOrigin(0.5);

    const top = 104;
    const available = GAME.HEIGHT - top - 50;
    const rowH = Math.min(132, available / Math.max(1, WORLDS.length));
    const cardH = Math.min(96, rowH - 34);

    WORLDS.forEach((world, row) => {
      const y = top + row * rowH;
      this.add
        .text(60, y + 2, `WORLD ${world.id}  ·  ${world.name.toUpperCase()}`, {
          fontFamily: GAME.MONO,
          fontSize: '12px',
          fontStyle: 'bold',
          color: NEON.yellow,
        })
        .setOrigin(0, 0);
      world.levels.forEach((level, i) => this.createCard(world, level, i, y + 24 + cardH / 2, cardH, row));
    });

    this.add
      .text(
        GAME.WIDTH / 2,
        GAME.HEIGHT - 22,
        '←→↑↓ select   ENTER play   1-9 quick play   U unlock all   G glitch lab   ESC back',
        { fontFamily: GAME.MONO, fontSize: '12px', color: '#c9d6ff' },
      )
      .setOrigin(0.5);

    // Start on the first unlocked level the player hasn't cleared yet.
    const firstNew = this.cards.findIndex((c) => !c.locked && !save.bestFor(c.level.id));
    this.select(firstNew >= 0 ? firstNew : 0, true);

    const kb = this.input.keyboard;
    kb?.on('keydown', () => audio.unlock());
    kb?.on('keydown-LEFT', () => this.move(-1));
    kb?.on('keydown-RIGHT', () => this.move(1));
    kb?.on('keydown-A', () => this.move(-1));
    kb?.on('keydown-D', () => this.move(1));
    kb?.on('keydown-UP', () => this.moveRow(-1));
    kb?.on('keydown-DOWN', () => this.moveRow(1));
    kb?.on('keydown-ENTER', () => this.startSelected());
    kb?.on('keydown-SPACE', () => this.startSelected());
    kb?.on('keydown-U', () => {
      save.unlockAll(WORLDS.flatMap((w) => w.levels.map((l) => l.id)));
      this.scene.restart();
    });
    kb?.on('keydown-G', () => this.scene.start(SCENES.LAB));
    kb?.on('keydown-ESC', () => this.scene.start(SCENES.TITLE));
    kb?.on('keydown', (event: KeyboardEvent) => {
      const match = /^Digit([1-9])$/.exec(event.code);
      if (!match) return;
      const index = Number(match[1]) - 1;
      if (index < this.cards.length) {
        this.select(index);
        this.startSelected();
      }
    });
  }

  private createCard(world: World, level: LevelDef, localIndex: number, y: number, height: number, row: number): void {
    const unlocked = save.isUnlocked(level.id);
    const count = world.levels.length;
    const width = Math.min(260, (GAME.WIDTH - 140) / count - 20);
    const gap = 24;
    const total = count * width + (count - 1) * gap;
    const x = GAME.WIDTH / 2 - total / 2 + width / 2 + localIndex * (width + gap);

    const frame = this.add.rectangle(0, 0, width, height, 0x0d0b1f, 0.92).setOrigin(0.5);
    frame.setStrokeStyle(2, 0x2ef2ff, 0.3);

    const id = this.add
      .text(-width / 2 + 10, -height / 2 + 8, level.id, {
        fontFamily: GAME.MONO,
        fontSize: '11px',
        color: '#8a93b0',
      })
      .setOrigin(0, 0);

    const name = this.add
      .text(0, -height / 2 + 34, unlocked ? level.name : '▒▒▒▒▒▒', {
        fontFamily: GAME.MONO,
        fontSize: '16px',
        fontStyle: 'bold',
        color: unlocked ? '#ffffff' : '#5a6088',
        align: 'center',
        wordWrap: { width: width - 20 },
      })
      .setOrigin(0.5);

    const stats = save.statsFor(level.id);
    const stars = stats?.stars ?? 0;
    const starText = this.add
      .text(0, height / 2 - 34, '★'.repeat(stars) + '☆'.repeat(3 - stars), {
        fontFamily: GAME.FONT,
        fontSize: '16px',
        color: stars > 0 ? NEON.yellow : '#3a4270',
      })
      .setOrigin(0.5);

    const time = stats?.timeMs ? `${(stats.timeMs / 1000).toFixed(1)}s` : '';
    const info = this.add
      .text(0, height / 2 - 14, unlocked ? `${stats?.fragment ? '◆ ' : ''}${time || 'PLAY'}` : 'LOCKED', {
        fontFamily: GAME.MONO,
        fontSize: '11px',
        fontStyle: 'bold',
        color: unlocked ? (stats?.fragment ? NEON.magenta : NEON.green) : '#c98a8a',
      })
      .setOrigin(0.5);

    const container = this.add.container(x, y, [frame, id, name, starText, info]);
    container.setSize(width, height);
    container.setInteractive({ useHandCursor: true });

    const cardIndex = this.cards.length;
    container.on('pointerover', () => this.select(cardIndex));
    container.on('pointerdown', () => {
      audio.unlock();
      this.select(cardIndex);
      this.startSelected();
    });

    this.cards.push({ level, container, frame, locked: !unlocked, row });
  }

  private select(index: number, silent = false): void {
    if (this.cards.length === 0) return;
    const next = (index + this.cards.length) % this.cards.length;
    if (next !== this.selected && !silent) audio.play('select');
    this.selected = next;
    this.cards.forEach((card, i) => {
      const active = i === this.selected;
      card.frame.setStrokeStyle(active ? 3 : 2, active ? 0xff2fd6 : 0x2ef2ff, active ? 1 : 0.3);
      card.frame.setFillStyle(active ? 0x1d1440 : 0x0d0b1f, 0.94);
      card.container.setScale(active ? 1.04 : 1);
    });
  }

  private move(delta: number): void {
    this.select(this.selected + delta);
  }

  private moveRow(delta: number): void {
    const current = this.cards[this.selected];
    if (!current) return;
    const targetRow = current.row + delta;
    const rowCards = this.cards.map((c, i) => ({ c, i })).filter(({ c }) => c.row === targetRow);
    if (rowCards.length === 0) return;
    const col = this.cards.filter((c, i) => c.row === current.row && i < this.selected).length;
    this.select(rowCards[Math.min(col, rowCards.length - 1)]?.i ?? this.selected);
  }

  private startSelected(): void {
    const card = this.cards[this.selected];
    if (!card) return;

    if (card.locked) {
      this.cameras.main.shake(120, 0.004);
      audio.play('hurt');
      return;
    }

    audio.play('confirm');
    gameState.startRun(card.level.id);
    this.scene.start(SCENES.GAME, { levelId: card.level.id });
  }
}
