# Decodify: Restore the Source

**Neo-Dhaka, 2099.** The whole city runs on one operating system, the *Source*. A virus called **NULL** has rewritten it, and the city's guardian AI, **ORACLE**, is in pieces. You are **BYTE**, a courier-hacker with the last working Decoder. Run, jump and Glitch Dash through three corrupted worlds, collect data bits, light save beacons, and reach the commit terminals to decode every sector. ORACLE talks to you along the way, live, through Gemini. With no AI available, it falls back to written lines.

Built on the Decode December 2026 **Decodify** starter (Phaser 3 + TypeScript + Vite) for the Online Preliminary Hackathon.

## Quick start

```bash
npm install
npm run dev        # open the printed URL
npm run check      # identity, secret scan, validate, typecheck, tests, build
```

Node 22.12+ required. On Windows PowerShell use `npm.cmd` if scripts are blocked.

**Judges:** on Sector Select press **`U`** to unlock every level. **`G`** opens the Glitch Lab (AI levels).

## What changed (summary)

| Area | Change |
| :--- | :--- |
| **Identity** | Neon cyberpunk rework: story, cast (BYTE, ORACLE, PATCH, KERNEL, NULL), 3 worlds, new title, story, sector select, HUD, pause and results screens. Painted nature backdrops per world (dawn, sunset, misty forest, storm, night), drone from Ansimuz's CC0 Warped City pack, sound effects from Kenney's CC0 packs, natural ambience instead of music, and everything else drawn or synthesised in code. |
| **Levels** | 6 levels in 3 worlds (2 reworked, 4 new), plus endless AI-generated Glitch Lab levels. |
| **Mechanics** | Glitch Dash, corrupted blocks, firewall switches (red/blue blocks), save beacons (checkpoints), drop-through platforms, key fragments, extra lives, star ratings, run timer. |
| **Enemies** | Ceiling Bug, Packet Drone, NULL (3-phase boss). The starter Walker is now a glitch bug. |
| **AI (bonus)** | ORACLE: reactive Gemini dialogue and adaptive hints. Glitch Lab: a Gemini level designer with validation, a retry, a cache and an offline generator. The API key stays on the server side and never reaches the browser. |
| **Juice** | Hit-stop, screen shake, particles, landing dust, dash afterimages, pop-up score text, glitch logo, painted parallax nature (clouds, mountains, forest, mist), scene fade-ins, animated rounded buttons and a sliding ORACLE panel. |
| **Audio** | 17 Kenney sound effects plus synth fallbacks. No music: each world has recorded nature ambience (night forest, forest rain, thunderstorm), with a live-generated fallback. `M` mutes, and volume is set in the pause menu. Optional audio files override the synth. |
| **Fixes** | See [Bugs fixed](#bugs-fixed-from-the-starter). |
| **Tests** | New `tests/unit/levelgen.test.ts`: 300 generated levels validate, the generator is deterministic, hostile AI replies get clamped, and ORACLE output is sanitised. The existing unit and E2E tests still pass. |

## Controls

| Action | Keys |
| :--- | :--- |
| Move | `A` / `D` or Left / Right |
| Jump (hold for height) | `Space`, `W`, `Z` or Up |
| Drop through hologram floors | `S` or Down |
| **Glitch Dash** (worlds 2 and 3) | `Shift`, `X` or `K` |
| Pause | `Esc` or `P` |
| Restart level | `R` |
| Mute | `M` |
| Ambience / SFX volume (pause menu) | `[` `]` / `-` `=` |
| Unlock all levels (Sector Select) | `U` |
| Glitch Lab (Title or Sector Select) | `G` |
| Story (Title) | `S` |
| Tuning panel | `` ` `` (backtick) |
| Erase saved progress | `R` twice on the title screen |

Touch devices get on-screen Left, Right, Jump and Dash buttons.

## Worlds and levels

| Level | Name | What it teaches |
| :--- | :--- | :--- |
| 1-1 | **Wake Up** | Moving, jumping, data bits, stomping, hologram bridges, a fragment on a climb |
| 1-2 | **Rooftop Run** | Moving platforms, jump pads, drop-through floors, diving drones, two checkpoints |
| 2-1 | **The Data Mines** | **Glitch Dash**: walls of corrupted ERR blocks, dash gaps, Ceiling Bugs under low roofs |
| 2-2 | **Stack Overflow** | A vertical climb: one-way floors, a jump pad, dash walls, a drone guarding the top |
| 3-1 | **Firewall Core** | **Firewall switches**: a blue bridge over spikes, a blue wall, a switch-on-a-pillar puzzle, drone gauntlets |
| 3-2 | **NULL** | Boss: dodge aimed shots, wait for the slam, then stomp or dash the stunned core. Six hits, and it speeds up and fires spreads |
| ∞ | **Glitch Lab** | AI or seeded random sectors, with any seed and difficulty 1 to 3 |

Every level has a hidden **key fragment** and **3 stars**: all bits, fragment, and under par time. Beating NULL plays the ending.

## Custom mechanics and entities

All of these are registered in `src/content/index.ts` and placed from level JSON.

- **Glitch Dash** (`src/entities/Player.ts`): a 190 ms burst at 640 px/s with no gravity and afterimages. You're invulnerable while dashing, dashing into an enemy deletes it, you phase through corrupted blocks, and it recharges on landing. Enabled per level with `"abilities": ["dash"]`.
- **Corrupted blocks** (tile kind `corrupt`): flickering ERR walls. They're solid unless you're dashing, through a collider process callback.
- **Firewall blocks** (tile kinds `red` and `blue`) and **switches** (`switch`): a switch flips every red and blue block. Walkers treat active blocks as ground, and the switch re-arms only after you step off. If a block switches on inside the player, the player gets nudged out.
- **Save beacons** (`checkpoint`): respawn point. Bits, score, collected pickups and defeated enemies roll back to the moment you lit the beacon.
- **Ceiling Bug** (`enemy.ceilingbug`): patrols a ceiling upside down, drops when you pass under, then chases you on the floor.
- **Packet Drone** (`enemy.drone`): hovers in a figure-eight, dives when you're underneath, then climbs back.
- **NULL** (`boss.null`): a boss state machine (intro, hover and shoot, slam, stunned, rise). Only the stunned state takes damage. Rage scales with damage taken, and the level's terminal (`"locked": true`) opens on defeat.
- **Pickups**: `fragment` (+250, one per level) and `life` (+1 up to 5).
- **NPCs**: `npc.patch`, `npc.kernel`, `npc.oracle` (a floating eye).

## AI integration (Gemini, optional)

### What the AI does
1. **ORACLE, reactive dialogue and adaptive hints** (`src/ai/oracle.ts`). At level start, after deaths, and on the results and ending screens, the game sends ORACLE a short summary of what you actually did: level, deaths, time, bits, and a plain-language description of the tiles around where you died. If you die 3 times in the same spot, ORACLE gives a concrete hint for that spot. Lines written by Gemini are tagged `◆ LIVE (GEMINI)` in the HUD.
2. **Glitch Lab, an AI level designer** (`src/ai/levelgen.ts`, `src/scenes/LabScene.ts`). Gemini returns a JSON **plan**: name, theme, ORACLE intro lines, and an ordered list of segments such as gap, spikes, corrupt wall, firewall, drone or spring. The game builds the map from fixed, known-jumpable stamps, clamps every number, and runs `validateLevel`. If validation fails, it retries once with the errors. The last good level is cached for instant replay.

**What the model decides vs. what the game guarantees:** the model decides what the level is about and what ORACLE says. The game guarantees every map is rectangular, finishable and validated, and that every line is short, single-line and sanitised.

### Setup (key stays on the server side)
Create `.env.local` in the project root. Git already ignores it.

```dotenv
GEMINI_API_KEY=your-key-from-aistudio.google.com
FREELLMAPI_URL=https://generativelanguage.googleapis.com/v1beta/openai
VITE_AI_BASE_URL=/llm
VITE_AI_MODEL=gemini-3.6-flash
```

`vite.config.ts` adds the `Authorization` header **inside the dev proxy**. The key is never a `VITE_` variable, so it never ends up in the browser or in `dist/`. With the dev server running, `http://localhost:5173/llm/models` lists the models your key can use. Any OpenAI-compatible `/v1` gateway also works, including FreeLLMAPI: set `FREELLMAPI_URL=http://localhost:3001`, `VITE_AI_BASE_URL=/llm/v1`, `VITE_AI_MODEL=auto` and `AI_API_KEY=<unified key>`.

### Offline behaviour (judges run without a key)
- At startup the game asks the dev server's `/__ai_status` endpoint whether any gateway is configured. If none is, it makes **no AI network requests at all**, so there are no failed requests and no console errors. The HUD shows **AI OFFLINE**.
- ORACLE always shows its written line first. A model reply only replaces it if it arrives in time, passes `clean()`, and still belongs to the current level or death (request tokens). Requests have a 25 s timeout, one request at a time, and a cooldown.
- Glitch Lab falls back to `randomPlan(seed, difficulty)`, a deterministic generator (same seed, same level) that is unit-tested to validate across 300 seeds.
- The game loop never waits on the AI. A static production build has no proxy, so AI stays off unless you build with `VITE_AI_ENABLED=1`.
- To demo this, delete `.env.local`, restart `npm run dev`, and play from Title to the NULL ending.

## Bugs fixed from the starter

1. **Score farming:** dying respawned every coin without rolling back score, so points could be farmed. Checkpoint snapshots now restore bits, score, pickups and defeated enemies.
2. **Wrong per-level bests:** the saved "best score" was the cumulative run score. It now stores the level's own score.
3. **Last life lost to an enemy** had no death animation, and the player stayed controllable. It's now a real death.
4. **Inconsistent restarts:** `R`, Pause > Restart and Result > Retry did different things to lives and score. All restarts now behave the same, and Retry after a game over starts a fresh run.
5. **Drop-through** on one-way platforms was in the controls list but not implemented. It now works with Down or S.
6. **Spring launches were cut to about 45%** unless Jump was held, because the variable-jump cut applied to springs. Jump pads now always launch fully.
7. **Pause during death or finish:** the HUD pause button skipped the guard and could open Pause over the transition.
8. **Level select overflowed** with more than one world. The layout now adapts to any number of worlds.
9. **API key exposure:** `VITE_AI_API_KEY` would ship the key in the public JS bundle. The key now lives on the server side in the proxy.
10. **Boss and HUD event race:** events emitted while the HUD was still launching were lost. They're now emitted after the HUD subscribes.

## Project map (new and changed files)

```text
src/ai/oracle.ts          ORACLE: authored-first dialogue, Gemini lines, hints, sanitising
src/ai/levelgen.ts        Glitch Lab plan -> level builder, guards, offline generator, prompt
src/ai/client.ts          + aiAvailable(): status check with zero network when unconfigured
src/core/audio.ts         WebAudio synth SFX, mute/volume, file overrides
src/core/ambience.ts      generated natural ambience per world (rain, wind, drips, thunder)
src/core/assets.ts        optional asset files via import.meta.glob (missing = no 404)
src/core/textures.ts      neon art: BYTE, tiles, ERR/firewall blocks, enemies, NULL, pickups
src/core/background.ts    skyline parallax, stars, code rain, scanlines, vignette
src/entities/             Checkpoint, Switch, Pickup, enemies/CeilingBug, Drone, NullBoss
src/scenes/               Story, Lab (new); Title, Select, Game, HUD, Pause, Result reworked
src/levels/world1..3/     6 levels
tests/unit/levelgen.test.ts
vite.config.ts            server-side key injection + /__ai_status
```

## Asset credits

- **Hero (BYTE):** the adventurer from the "maleBase" platformer sprite pack (32×64 frames, OpenGameArt), saved as `src/assets/images/hero.png`. Check the original page for the author and license.
- **Packet Drone:** [Warped City](https://ansimuz.itch.io/warped-city) by Luis Zuno (Ansimuz), CC0, packed into a strip in `src/assets/images/drone.png`.
- **Sound effects:** [Digital Audio](https://kenney.nl/assets/digital-audio) and [Sci-Fi Sounds](https://kenney.nl/assets/sci-fi-sounds) by Kenney, CC0. Trimmed and mapped to game events in `src/assets/audio/sfx/`.
- **Everything else:** original. The painted nature backgrounds, tiles, enemies, NULL, ORACLE, UI and effects are drawn in code (`src/core/textures.ts`, `src/core/background.ts`). The landing sound is synthesised with the Web Audio API (`src/core/audio.ts`).
- **Ambience (no music):** recorded nature sounds from [Mixkit](https://mixkit.co/free-sound-effects/) (Mixkit Sound Effects Free License): *Forest at night* (title, World 1, Glitch Lab), *Thunderstorm and clear rain* (World 2), *Thunderstorm in the forest* (World 3 and the boss), *Storm wind* (dash) and *Storm coming whoosh* (boss entrance). Trimmed and crossfaded into seamless loops. If a file is missing, `src/core/ambience.ts` generates rain, wind and thunder live instead.
- **Fonts:** system fonts only.
- **Swapping assets:** files in `src/assets/audio/sfx/<key>.ogg`, `src/assets/audio/music/<key>.ogg` and `src/assets/images/<texture-key>.png` replace the built-in version with the same key. Delete a file and the code-drawn or synth version comes back.

## Deploy (Vercel, with live AI)

The repo is ready for Vercel: `vercel.json` builds with Vite and `api/llm.js` is a small Edge Function that adds the Gemini key on the server, the same job the Vite proxy does in dev. The key never reaches the browser.

In Vercel > Project > Settings > Environment Variables, set `GEMINI_API_KEY`, `VITE_AI_ENABLED=1`, `VITE_AI_BASE_URL=/llm`, `VITE_AI_MODEL` and `AI_MODEL` (the same model name), then redeploy. Without the key the deployed game runs fully offline.

## Scripts

| Command | What it does |
| :--- | :--- |
| `npm run dev` | Vite dev server with the `/llm` AI proxy |
| `npm run check` | Identity check, secret scan, `validate`, `typecheck`, `test`, `build` |
| `npm run build` / `npm run preview` | Production build, then serve it |
| `npm test` | Vitest unit tests |
| `npm run test:e2e` | Playwright smoke tests (`npx playwright install chromium` once) |
| `npm run validate` | Validate every level JSON |

## Deploying (optional)

`vite.config.ts` sets `base: './'`, so `dist/` works on Vercel, Netlify or GitHub Pages. The hosted build runs fully in offline AI mode. Never commit `.env.local`, and never put real keys in `VITE_` variables.
