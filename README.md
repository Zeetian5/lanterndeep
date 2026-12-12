# Lanterndeep

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Zeetian5/lanterndeep/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Zeetian5/lanterndeep/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

An entry to the [make.fun best maze game bounty](https://make.fun/bounty/best-maze-game-20261212-1200).

A lantern-lit maze of moss, moonlight and wraiths. You are the keeper of a
sunken stone garden: gather **three moon shards** to wake the chained moon
gate, then run for the light — while wraiths hunt you by corridor and every
wrong turn can cost a heart. Eight depths, each larger, darker and more
hunted than the last; the map inks itself in as you explore, and every run
is timed and counted against par.

No build step, no dependencies, no network. Serve the `game/` folder with
any static file server (or `node serve.ts`) and play in desktop Chrome.

## Controls

| Action | Keys / mouse |
| --- | --- |
| Move | WASD / arrow keys, or click a corridor to walk there |
| Dash | Hold Shift (stamina drains) |
| Lantern flare | Space — stuns wraiths, inks the map around you |
| Pause | P or Esc |
| Help | H |
| Restart depth | R |
| Mute | M |

## How a depth works

- The maze is carved fresh from a seed each depth, with loops braided in so
  fleeing is a route choice, not a retrace.
- Moon shards sit in the far corners of the route graph; the gate waits at
  the corridor-farthest cell, chained until every shard is held.
- Wraiths patrol when far and hunt by corridor distance when close. A touch
  costs a heart and throws you back; three hearts, one regained per depth.
- Score rewards beating par, keeping hearts, and descending. Best times
  per depth are kept on the panel.

## Layout

- `game/` — the playable game: `index.html` plus ES modules in `game/src/`
  (`maze.js` generation and routes, `world.js` rules, `render.js` drawing,
  `input.js`, `audio.js` synthesised WebAudio, `shots.js` screenshot scenes)
- `screenshots/` — four renders of the game itself, cover first
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json`, refusing any screenshot that breaks
  the harness gate (long side ≤ 1280, short side ≥ 480, ≤ 256 KiB)
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged
