import { registerEntity } from '@/core/Registry';
import { Coin } from '@/entities/Coin';
import { Goal } from '@/entities/Goal';
import { MovingPlatform } from '@/entities/MovingPlatform';
import { Npc } from '@/entities/Npc';
import { Walker } from '@/entities/enemies/Walker';
import { CeilingBug } from '@/entities/enemies/CeilingBug';
import { Drone } from '@/entities/enemies/Drone';
import { NullBoss } from '@/entities/enemies/NullBoss';
import { Checkpoint } from '@/entities/Checkpoint';
import { FirewallSwitch } from '@/entities/Switch';
import { Pickup } from '@/entities/Pickup';
import { TEX } from '@/core/textures';

/**
 * ┌──────────────────────────────────────────────────────────────────┐
 * │  YOUR GAME LIVES HERE                                            │
 * └──────────────────────────────────────────────────────────────────┘
 *
 * Every object in a level JSON is created by a factory registered below.
 * `"type": "coin"` in JSON -> the coin factory -> `new Coin(...)`.
 *
 * The built-ins are registered first. Add your own in the PARTICIPANT ZONE.
 *
 * The factory receives pixel coordinates (the level loader has already
 * converted the tile position for you).
 */

/* ------------------------------------------------------------ built-ins */

registerEntity('coin', (scene, spec) => new Coin(scene, spec.x, spec.y));

registerEntity('enemy.walker', (scene, spec) => new Walker(scene, spec.x, spec.y));

registerEntity('goal', (scene, spec) => new Goal(scene, spec.x, spec.y, spec.locked === true));

registerEntity('platform.moving', (scene, spec) => {
  return new MovingPlatform(scene, spec.x, spec.y, {
    dx: Number(spec.dx ?? 0),
    dy: Number(spec.dy ?? 0),
    speed: Number(spec.speed ?? 80),
  });
});

registerEntity('npc.keeper', (scene, spec) => {
  return new Npc(scene, spec.x, spec.y, {
    name: String(spec.name ?? 'Keeper'),
    lines: Array.isArray(spec.lines) ? spec.lines.map(String) : [],
    // Optional: `"texture": "npc-smith"` in level JSON after preloading
    // `assets/npc-smith.png`. See docs/CHARACTERS.md.
    texture: typeof spec.texture === 'string' ? spec.texture : undefined,
  });
});

/* -------------------------------------------------- DECODIFY CAST ___ */

// Enemies
registerEntity('enemy.bug', (scene, spec) => new Walker(scene, spec.x, spec.y));
registerEntity('enemy.ceilingbug', (scene, spec) => new CeilingBug(scene, spec.x, spec.y));
registerEntity(
  'enemy.drone',
  (scene, spec) => new Drone(scene, spec.x, spec.y, Number(spec.range ?? 2)),
);
registerEntity('boss.null', (scene, spec) => new NullBoss(scene, spec.x, spec.y));

// Level furniture
registerEntity('checkpoint', (scene, spec) => new Checkpoint(scene, spec.x, spec.y));
registerEntity('switch', (scene, spec) => new FirewallSwitch(scene, spec.x, spec.y));
registerEntity('fragment', (scene, spec) => new Pickup(scene, spec.x, spec.y, 'fragment'));
registerEntity('life', (scene, spec) => new Pickup(scene, spec.x, spec.y, 'life'));

// Characters
const lines = (spec: { lines?: unknown; [key: string]: unknown }, fallback: string[]) =>
  Array.isArray(spec.lines) ? spec.lines.map(String) : fallback;

registerEntity('npc.patch', (scene, spec) => {
  return new Npc(scene, spec.x, spec.y, {
    name: 'PATCH',
    lines: lines(spec, ['Bzzt. Still works. Mostly.']),
  });
});

registerEntity('npc.kernel', (scene, spec) => {
  return new Npc(scene, spec.x, spec.y, {
    name: 'KERNEL',
    texture: TEX.npcKernel,
    lines: lines(spec, ['Access requires authorisation.']),
  });
});

/** ORACLE in the world: a floating eye. Its lines can be rewritten by Gemini. */
registerEntity('npc.oracle', (scene, spec) => {
  const npc = new Npc(scene, spec.x, spec.y, {
    name: 'ORACLE',
    texture: TEX.oracle,
    lines: lines(spec, ['I see you, courier.']),
  });
  npc.setData('oracle', true);
  scene.tweens.add({
    targets: npc,
    y: npc.y - 6,
    duration: 1100,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });
  return npc;
});

/* ------------------------------------------------- PARTICIPANT ZONE ___ */

// TODO(workshop): register your NPC here (challenge 1).
// TODO(workshop): register your enemy here (challenge 2).
// TODO(workshop): register your collectible here (challenge 6).
//
// One line each. The walkthroughs are in docs/CHALLENGES.md.
//
// Pattern:
//   import { MyThing } from '@/entities/MyThing';
//   registerEntity('my.thing', (scene, spec) => new MyThing(scene, spec.x, spec.y));

/**
 * A second NPC type. Copy this pattern for your own characters.
 *
 *   import { Npc } from '@/entities/Npc';
 *
 *   registerEntity('npc.smith', (scene, spec) =>
 *     new Npc(scene, spec.x, spec.y, {
 *       name: 'Smith',
 *       lines: ['I fix things.', 'Mostly things I broke.'],
 *     }),
 *   );
 *
 * Then in any level JSON:
 *
 *   { "type": "npc.smith", "x": 12, "y": 13 }
 */

/**
 * Your first enemy. Copy `Walker` (src/entities/enemies/Walker.ts) to a new
 * file, change how it moves, then register it here.
 *
 *   import { MySlime } from '@/entities/enemies/MySlime';
 *   registerEntity('enemy.slime', (scene, spec) => new MySlime(scene, spec.x, spec.y));
 */

// Nothing else needed: importing this file runs the registrations.
