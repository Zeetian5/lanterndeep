// Screenshot staging: each scene is reached by actually playing the game
// with scripted intentions (walk to a shard, flare at a wraith, step
// through the gate), so every screenshot is a real render of real state —
// the explored map, clock and move count are earned, never painted on.

import { flare, nextDepth, startLevel, startRun, updateWorld, walkTo } from './world.js';

const DT = 1 / 60;

/** Walk the keeper to a cell, stepping the world until arrival. */
function walkAndWait(world, tx, ty, maxSeconds = 40) {
  walkTo(world, tx, ty);
  for (let t = 0; t < maxSeconds && world.screen === 'playing'; t += DT) {
    world.player.invulnerable = Math.max(world.player.invulnerable, 0.2);
    updateWorld(world, DT, {});
    if (world.player.cellX === tx && world.player.cellY === ty && !world.player.dir) break;
  }
  world.player.invulnerable = 0;
}

/** Let time pass in the world (wraiths drift, lantern flickers). */
function idle(world, seconds) {
  for (let t = 0; t < seconds; t += DT) updateWorld(world, DT, {});
}

/** Collect the first n shards by walking to each in turn. */
function collectShards(world, n) {
  for (const shard of world.shards.slice(0, n)) {
    walkAndWait(world, shard.x, shard.y);
  }
}

/**
 * Stage one named scene on a fresh world. Returns the screen to draw.
 * Scenes: cover (mid-hunt, two shards held), flare (wraiths stunned),
 * title (menu over the garden), gate (level-complete summary).
 */
export function stageShot(name, world) {
  if (name === 'title') {
    startLevel(world, 1);
    world.screen = 'title';
    // A little explored ground behind the menu, as if returning.
    collectShardsQuietly(world);
    world.screen = 'title';
    idle(world, 0.4);
    return world;
  }
  if (name === 'cover') {
    startRun(world);
    nextDepth(world); // depth 2, Violet Hollow
    collectShards(world, 2);
    const third = world.shards[2];
    // Walk toward the last shard and stop with it in lantern range, then
    // let a hunting wraith close to the edge of the light.
    walkToward(world, third.x, third.y, 4);
    bringWraithNear(world, 4);
    idle(world, 0.7);
    world.message = 'Two shards held — one more wakes the gate';
    world.messageTime = 9;
    return world;
  }
  if (name === 'flare') {
    startRun(world);
    nextDepth(world);
    nextDepth(world);
    nextDepth(world); // depth 4, Frostroot
    collectShards(world, 1);
    // Settle near the maze's heart, draw a wraith close, then flare it still.
    walkToward(world, Math.floor(world.maze.cols / 2), Math.floor(world.maze.rows / 2), 2);
    bringWraithNear(world, 3);
    flare(world);
    idle(world, 0.12);
    world.message = 'Lantern flare — wraiths stunned, map inked';
    world.messageTime = 9;
    return world;
  }
  if (name === 'gate') {
    startRun(world);
    nextDepth(world);
    collectShards(world, 3);
    walkAndWait(world, world.gate.x, world.gate.y);
    idle(world, 0.3);
    return world;
  }
  throw new Error(`unknown shot scene: ${name}`);
}

/** Walk toward a cell, stopping once within stopDist cells of it. */
function walkToward(world, tx, ty, stopDist) {
  walkTo(world, tx, ty);
  for (let t = 0; t < 40 && world.screen === 'playing'; t += DT) {
    world.player.invulnerable = Math.max(world.player.invulnerable, 0.2);
    updateWorld(world, DT, {});
    const d = Math.abs(world.player.cellX - tx) + Math.abs(world.player.cellY - ty);
    if (d <= stopDist && world.player.dir) {
      // Finish the current cell, then halt mid-corridor.
      world.player.path = [];
      world.player.queuedDir = null;
      if (d <= stopDist - 1) break;
    }
    if (!world.player.dir && !world.player.path.length) break;
  }
  world.player.invulnerable = 0;
  world.player.dir = null;
  world.player.path = [];
  world.player.x = world.player.cellX;
  world.player.y = world.player.cellY;
}

/** Place the nearest wraith a few corridors away, hunting. */
function bringWraithNear(world, dist) {
  const wraith = world.wraiths[0];
  if (!wraith) return;
  const p = world.player;
  const spots = [
    [p.cellX + dist, p.cellY], [p.cellX - dist, p.cellY],
    [p.cellX, p.cellY + dist], [p.cellX, p.cellY - dist],
    [p.cellX + dist - 1, p.cellY + 1], [p.cellX - dist + 1, p.cellY - 1],
  ];
  const spot = spots.find(([x, y]) => x >= 0 && y >= 0 && x < world.maze.cols && y < world.maze.rows);
  if (!spot) return;
  wraith.x = wraith.cellX = spot[0];
  wraith.y = wraith.cellY = spot[1];
  wraith.path = [];
  wraith.target = null;
  wraith.stunned = 0;
}

/** Explore a little without leaving the title screen's backdrop empty. */
function collectShardsQuietly(world) {
  world.screen = 'playing';
  const shard = world.shards[0];
  walkAndWait(world, shard.x, shard.y);
  world.screen = 'title';
}
