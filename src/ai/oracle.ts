import { aiAvailable, ask } from '@/ai/client';
import { bus } from '@/core/EventBus';
import { gameState } from '@/systems/GameState';
import type { LevelDef, RunResult } from '@/types';

/**
 * ORACLE: the city's shattered guardian AI, and Decodify's AI feature.
 *
 * Every line ORACLE says has an authored fallback that is shown *immediately*.
 * When an AI gateway is online (see src/ai/client.ts), ORACLE also asks the
 * model for a line that reacts to what the player actually did (deaths,
 * where they died, time, bits) and swaps it in when it arrives.
 *
 * Guarantees, whatever the model does:
 *   - the game loop never waits on a request;
 *   - replies are trimmed, single-line, length-capped and stripped of quotes;
 *   - a reply for an old level or old death is dropped (request tokens);
 *   - at most one request in flight, and a cooldown between requests.
 */

const SYSTEM = [
  'You are ORACLE, the fractured guardian AI of Neo-Dhaka, a neon city whose operating system',
  '(the Source) was corrupted by a virus called NULL. You speak to BYTE, a young male courier-hacker (he/him),',
  'inside a 2D platformer called Decodify. Voice: warm, witty, a little glitchy, never cruel.',
  'Reply with ONE line of at most 18 words. No quotes, no emojis, no markdown, no stage directions.',
].join(' ');

const MAX_LEN = 140;
const COOLDOWN_MS = 6000;

const DEATH_QUIPS = [
  'Rebooting BYTE... memory intact. Mostly.',
  'That was a bug. Not you. Probably.',
  'Error logged. Try again, courier.',
  'Respawn complete. NULL is laughing in hexadecimal.',
  'Every crash teaches the system something.',
];

const GENERIC_HINTS: Array<{ test: (near: string) => boolean; text: string }> = [
  { test: (n) => n.includes('spike'), text: 'Hint: laser spikes only hurt from above. Wait, then jump late and long.' },
  { test: (n) => n.includes('corrupt'), text: 'Hint: tap Shift mid-jump to Glitch Dash through corrupted ERR blocks.' },
  { test: (n) => n.includes('firewall'), text: 'Hint: a switch flips red and blue walls. Look for the one you skipped.' },
  { test: (n) => n.includes('gap'), text: 'Hint: hold Jump for full height, and keep running as you leave the edge.' },
  { test: (n) => n.includes('drone'), text: 'Hint: drones dive when you pass under. Bait them, then stomp on the way up.' },
  { test: (n) => n.includes('boss'), text: 'Hint: NULL is only weak after it slams down. Stomp or dash it then.' },
  { test: () => true, text: 'Hint: slow down here. Watch the pattern once before you commit.' },
];

class Oracle {
  private token = 0;
  private inFlight = false;
  private lastRequestAt = -Infinity;
  online = false;

  constructor() {
    void aiAvailable().then((online) => {
      this.online = online;
      bus.emit('ai:status', { online });
    });
  }

  say(text: string, source: 'ai' | 'authored' = 'authored'): void {
    bus.emit('oracle:say', { text, source });
  }

  /** Level start: authored line now, personalised AI line when it arrives. */
  levelStart(def: LevelDef): void {
    const token = ++this.token;
    const authored = def.oracle?.[0] ?? `Sector ${def.id}: ${def.name}. Stay sharp, courier.`;
    this.say(authored);

    const later = def.oracle?.slice(1) ?? [];
    later.forEach((line, i) => {
      setTimeout(() => {
        if (token === this.token) this.say(line);
      }, 7000 * (i + 1));
    });

    this.request(
      token,
      [
        `BYTE just entered sector ${def.id} "${def.name}".`,
        def.blurb ? `What happens here: ${def.blurb}.` : '',
        `Run so far: ${gameState.score} score, ${gameState.lives} lives left.`,
        'Greet BYTE and tease what is ahead in this sector.',
      ].join(' '),
    );
  }

  /** After a death: quip, or a targeted hint if BYTE keeps dying in one spot. */
  afterDeath(def: LevelDef): void {
    const token = ++this.token;
    const spot = gameState.deathSpots[gameState.deathSpots.length - 1];
    if (!spot) return;
    const repeats = gameState.deathsNear(spot.x, spot.y);
    const near = describeSurroundings(def, spot.x, spot.y);

    if (repeats >= 3) {
      const fallback = GENERIC_HINTS.find((h) => h.test(near))?.text ?? GENERIC_HINTS[0].text;
      this.say(fallback);
      this.request(
        token,
        [
          `BYTE has died ${repeats} times at the same place in sector "${def.name}".`,
          `Around that spot: ${near}.`,
          def.hint ? `The designer's tip for this level: ${def.hint}` : '',
          'Give ONE concrete, practical hint for getting past that exact spot. Start with "Hint:".',
        ].join(' '),
      );
      return;
    }

    this.say(DEATH_QUIPS[gameState.deaths % DEATH_QUIPS.length] ?? DEATH_QUIPS[0]);
    if (gameState.deaths % 2 === 0) {
      this.request(
        token,
        `BYTE just died (death number ${gameState.deaths} in "${def.name}") near: ${near}. ` +
          'Say something encouraging and funny.',
      );
    }
  }

  /** Results screen comment. Calls back with the authored line, then maybe AI. */
  commentOnResult(result: RunResult, levelName: string, onLine: (line: string, source: 'ai' | 'authored') => void): () => void {
    const token = ++this.token;
    const authored = authoredResultLine(result);
    onLine(authored, 'authored');
    if (!this.online) return () => undefined;

    let cancelled = false;
    void ask(
      [
        result.outcome === 'complete'
          ? `BYTE cleared "${levelName}" in ${result.time ?? '?'} s with ${result.levelCoins}/${result.totalCoins} data bits, ${result.deaths ?? 0} deaths and ${result.stars ?? 0}/3 stars.`
          : `BYTE ran out of lives in "${levelName}" after ${result.deaths ?? 0} deaths.`,
        result.fragment ? 'He found the hidden key fragment.' : '',
        'React to this result in character.',
      ].join(' '),
      { system: SYSTEM, temperature: 0.9 },
    ).then((text) => {
      const line = clean(text);
      if (!cancelled && line && token === this.token) onLine(line, 'ai');
    });
    return () => {
      cancelled = true;
    };
  }

  private request(token: number, prompt: string): void {
    if (!this.online || this.inFlight) return;
    const now = Date.now();
    if (now - this.lastRequestAt < COOLDOWN_MS) return;
    this.lastRequestAt = now;
    this.inFlight = true;

    void ask(prompt, { system: SYSTEM, temperature: 0.9 })
      .then((text) => {
        const line = clean(text);
        // Drop replies that arrive after the player moved on.
        if (line && token === this.token) this.say(line, 'ai');
      })
      .finally(() => {
        this.inFlight = false;
      });
  }
}

/** Make a model reply safe to show: one short line, no quotes or markdown. */
export function clean(text: string | null): string | null {
  if (!text) return null;
  const line = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!line) return null;
  let out = line.replace(/[*_`#>]/g, '').replace(/^["'“”]+|["'“”]+$/g, '').trim();
  out = out.replace(/^ORACLE\s*:\s*/i, '');
  if (out.length < 2) return null;
  if (out.length > MAX_LEN) out = `${out.slice(0, MAX_LEN - 1).trimEnd()}…`;
  return out;
}

/** Plain-language summary of the map around a tile, for hints. */
export function describeSurroundings(def: LevelDef, tx: number, ty: number): string {
  const found = new Set<string>();
  for (let y = ty - 3; y <= ty + 3; y++) {
    const row = def.map[y];
    if (!row) continue;
    for (let x = tx - 4; x <= tx + 4; x++) {
      const kind = def.legend[row[x] ?? '.'];
      if (kind === 'spike') found.add('laser spikes');
      if (kind === 'corrupt') found.add('corrupted blocks');
      if (kind === 'red' || kind === 'blue') found.add('firewall blocks');
      if (kind === 'spring') found.add('a jump pad');
    }
  }
  if (ty >= def.map.length - 1) found.add('a bottomless gap');
  for (const object of def.objects ?? []) {
    if (Math.abs(object.x - tx) > 5 || Math.abs(object.y - ty) > 5) continue;
    if (object.type === 'enemy.drone') found.add('a diving drone');
    if (object.type.includes('bug') || object.type === 'enemy.walker') found.add('a bug enemy');
    if (object.type === 'boss.null') found.add('the NULL boss');
    if (object.type === 'platform.moving') found.add('a moving platform');
  }
  return found.size > 0 ? [...found].join(', ') : 'open ground';
}

function authoredResultLine(result: RunResult): string {
  if (result.outcome !== 'complete') return 'Signal lost. But NULL never deletes a courier for good. Again?';
  if ((result.stars ?? 0) >= 3) return 'Flawless decode. Even NULL is taking notes.';
  if ((result.deaths ?? 0) === 0) return 'Not a single crash. The Source remembers you.';
  if ((result.levelCoins ?? 0) < (result.totalCoins ?? 0)) return 'Sector restored. A few data bits still hum in the dark...';
  return 'Sector decoded. One step closer to the core.';
}

export const oracle = new Oracle();
