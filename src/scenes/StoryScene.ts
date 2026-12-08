import Phaser from 'phaser';
import { GAME, SCENES } from '@/config/game';
import { resolveTheme } from '@/config/theme';
import { audio } from '@/core/audio';
import { createBackground } from '@/core/background';
import { NEON } from '@/core/textures';
import { ask, aiAvailable } from '@/ai/client';
import { clean } from '@/ai/oracle';
import { save } from '@/systems/SaveManager';

interface StoryData {
  kind?: 'intro' | 'ending';
  next?: string;
  /** For the ending: run stats that ORACLE's final line can mention. */
  summary?: string;
}

const INTRO = [
  'NEO-DHAKA, 2099.\n\nThe whole city runs on one operating system:\nthe SOURCE.',
  'One night, a virus called NULL rewrote it.\n\nStreetlights turned to static.\nBridges turned to broken code.',
  'The city guardian, ORACLE, was shattered\ninto a thousand flickering fragments.',
  'You are BYTE, a courier-hacker,\ncarrying the last working DECODER.',
  'Collect data bits. Light the save beacons.\nReach each commit terminal to decode a sector.',
  'And somewhere at the core...\nNULL is waiting.',
];

const ENDING = [
  'NULL dissolves into a cloud of harmless zeros.',
  'One by one, the lights of Neo-Dhaka flicker back on.',
  'ORACLE pulls its fragments together.\nFor the first time in a long time, it smiles.',
];

/**
 * Story panels with a typewriter effect. ENTER/SPACE/click advances,
 * ESC skips. The ending adds one final ORACLE line, written live by the AI
 * when online, with an authored fallback.
 */
export class StoryScene extends Phaser.Scene {
  private panels: string[] = [];
  private index = 0;
  private body!: Phaser.GameObjects.Text;
  private typing?: Phaser.Time.TimerEvent;
  private full = '';
  private nextScene: string = SCENES.LEVEL_SELECT;

  constructor() {
    super(SCENES.STORY);
  }

  create(data: StoryData): void {
    const ending = data.kind === 'ending';
    this.nextScene = data.next ?? SCENES.LEVEL_SELECT;
    this.panels = [...(ending ? ENDING : INTRO)];
    this.index = 0;
    createBackground(this, resolveTheme(ending ? 'streets' : 'void'), GAME.WIDTH);
    audio.attach(this);
    audio.playMusic(ending ? 'title' : 'lab');

    this.add.rectangle(GAME.WIDTH / 2, GAME.HEIGHT / 2, 760, 260, 0x07060f, 0.82).setStrokeStyle(2, 0x2ef2ff, 0.6);
    this.body = this.add
      .text(GAME.WIDTH / 2, GAME.HEIGHT / 2, '', {
        fontFamily: GAME.MONO,
        fontSize: '20px',
        color: NEON.white,
        align: 'center',
        lineSpacing: 8,
      })
      .setOrigin(0.5);

    this.add
      .text(GAME.WIDTH / 2, GAME.HEIGHT - 40, 'ENTER  next        ESC  skip', {
        fontFamily: GAME.MONO,
        fontSize: '12px',
        color: '#8a93b0',
      })
      .setOrigin(0.5);

    if (ending) {
      const authored = 'ORACLE: "Thank you, BYTE. The Source is yours to protect now."';
      this.panels.push(authored);
      const last = this.panels.length - 1;
      void aiAvailable().then((online) => {
        if (!online) return;
        void ask(
          `BYTE has defeated NULL and restored the city. ${data.summary ?? ''} ` +
            'As ORACLE, say a heartfelt, slightly funny final thank-you to BYTE in one line (max 22 words).',
          { system: 'You are ORACLE, the restored guardian AI of Neo-Dhaka in the game Decodify.' },
        ).then((text) => {
          const line = clean(text);
          if (line && this.scene.isActive()) {
            this.panels[last] = `ORACLE: "${line}"`;
            if (this.index === last) this.show(last);
          }
        });
      });
    } else {
      save.markIntroSeen();
    }

    this.show(0);
    const advance = () => {
      audio.unlock();
      this.advance();
    };
    this.input.keyboard?.on('keydown-ENTER', advance);
    this.input.keyboard?.on('keydown-SPACE', advance);
    this.input.on('pointerdown', advance);
    this.input.keyboard?.on('keydown-ESC', () => this.finish());
  }

  private show(i: number): void {
    this.typing?.remove();
    this.full = this.panels[i] ?? '';
    this.body.setText('');
    let n = 0;
    this.typing = this.time.addEvent({
      delay: 24,
      repeat: Math.max(0, this.full.length - 1),
      callback: () => {
        n += 1;
        this.body.setText(this.full.slice(0, n));
        if (n % 3 === 0) audio.play('select');
      },
    });
  }

  private advance(): void {
    // First press completes the current panel, the next one moves on.
    if (this.body.text.length < this.full.length) {
      this.typing?.remove();
      this.body.setText(this.full);
      return;
    }
    this.index += 1;
    if (this.index >= this.panels.length) this.finish();
    else this.show(this.index);
  }

  private finish(): void {
    this.cameras.main.fadeOut(200, 0, 0, 0);
    this.time.delayedCall(210, () => this.scene.start(this.nextScene));
  }
}
