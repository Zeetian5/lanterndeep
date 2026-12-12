// Lanterndeep's rules and state: one keeper, one lantern, a moon gate that
// only opens for three gathered shards, and wraiths that make a wrong turn
// cost a heart. This module knows nothing about canvas or the DOM; the
// renderer reads the state it advances, and input only sets intentions.

import { createRandom } from './random.js';
import { DIRECTIONS, canStep, distanceField, farthestCell, findPath, generateMaze } from './maze.js';

/** Depth palettes: the garden deepens and changes its light as you descend. */
export const DEPTHS = [
  { name: 'Mossgate', floor: '#27544a', floorAlt: '#2f6355', wall: '#356b58', wallTop: '#5da37e', moss: '#7fc46a', glow: '#ffd98a', sky: '#0a1f1c' },
  { name: 'Violet Hollow', floor: '#3a3058', floorAlt: '#443869', wall: '#54447e', wallTop: '#8268c2', moss: '#b79ced', glow: '#ffe3a3', sky: '#140f26' },
  { name: 'Emberdeep', floor: '#4e332a', floorAlt: '#5c3d31', wall: '#6e4634', wallTop: '#ad7355', moss: '#e8a15c', glow: '#ffcf87', sky: '#211009' },
  { name: 'Frostroot', floor: '#2a475c', floorAlt: '#33566e', wall: '#3f6884', wallTop: '#74a3c2', moss: '#a8d8ea', glow: '#ffe9b0', sky: '#0b1a26' },
];

/** How a level is sized and stocked; depth is 1-based and endless. */
export function levelRecipe(depth) {
  const cols = Math.min(15 + depth * 2, 31);
  const rows = Math.min(11 + depth * 2, 23);
  return {
    cols,
    rows,
    shards: 3,
    wraiths: Math.min(1 + Math.floor(depth / 2), 5),
    wraithSpeed: Math.min(2.15 + depth * 0.16, 3.6),
    braid: Math.min(0.28 + depth * 0.03, 0.55),
    parSeconds: Math.round(cols * rows * 0.62),
  };
}

const PLAYER_SPEED = 4.6; // cells per second
const DASH_SPEED = 7.4;
const FLARE_COOLDOWN = 9; // seconds between lantern flares

/** A fresh run: depth 1, three hearts, nothing gathered yet. */
export function createWorld(seed = 20261212) {
  const world = {
    seed,
    screen: 'title', // title | playing | paused | levelComplete | gameOver | victory
    depth: 1,
    hearts: 3,
    score: 0,
    totalTime: 0,
    totalMoves: 0,
    bestTimes: {},
    events: [], // sound/particle cues the shell drains each frame
    time: 0,
  };
  startLevel(world, 1);
  return world;
}

/** Build the maze for a depth and place keeper, shards, gate and wraiths. */
export function startLevel(world, depth) {
  const recipe = levelRecipe(depth);
  const random = createRandom(world.seed + depth * 7919);
  const maze = generateMaze(recipe.cols, recipe.rows, random, recipe.braid);
  const start = { x: 0, y: recipe.rows - 1 };
  const gate = farthestCell(maze, start.x, start.y);
  const fromStart = distanceField(maze, start.x, start.y);
  const shards = placeShards(maze, fromStart, gate, recipe.shards, random);
  const wraiths = placeWraiths(maze, fromStart, recipe, random);

  world.depth = depth;
  world.recipe = recipe;
  world.palette = DEPTHS[(depth - 1) % DEPTHS.length];
  world.maze = maze;
  world.start = start;
  world.gate = { x: gate.x, y: gate.y };
  world.shards = shards;
  world.wraiths = wraiths;
  world.player = {
    x: start.x, y: start.y, cellX: start.x, cellY: start.y,
    dir: null, queuedDir: null, path: [], facing: 1, moving: false,
    dashing: false, stamina: 1, invulnerable: 0, stepPhase: 0,
  };
  world.explored = new Set();
  world.levelTime = 0;
  world.levelMoves = 0;
  world.flareCooldown = 0;
  world.flareFlash = 0;
  world.shake = 0;
  world.message = `Depth ${depth} — ${world.palette.name}. Gather ${recipe.shards} moon shards.`;
  world.messageTime = 4;
  revealAround(world, start.x, start.y, 3);
  return world;
}

/** Shards sit in far corners of the route graph, never on the gate's doorstep. */
function placeShards(maze, fromStart, gate, count, random) {
  const candidates = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const d = fromStart[y * maze.cols + x];
      if (d < 8) continue;
      if (Math.abs(x - gate.x) + Math.abs(y - gate.y) < 3) continue;
      candidates.push({ x, y, d });
    }
  }
  candidates.sort((a, b) => b.d - a.d);
  const shards = [];
  for (const c of candidates) {
    if (shards.length >= count) break;
    if (shards.some((s) => Math.abs(s.x - c.x) + Math.abs(s.y - c.y) < 6)) continue;
    shards.push({ x: c.x, y: c.y, taken: false, phase: random.range(0, Math.PI * 2) });
  }
  return shards;
}

/** Wraiths wake far from the keeper, spread across the maze's far half. */
function placeWraiths(maze, fromStart, recipe, random) {
  const far = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (fromStart[y * maze.cols + x] > maze.cols * 0.9) far.push({ x, y });
    }
  }
  random.shuffle(far);
  const wraiths = [];
  for (const spot of far) {
    if (wraiths.length >= recipe.wraiths) break;
    if (wraiths.some((w) => Math.abs(w.x - spot.x) + Math.abs(w.y - spot.y) < 7)) continue;
    wraiths.push({
      x: spot.x, y: spot.y, cellX: spot.x, cellY: spot.y,
      target: null, path: [], stunned: 0, phase: random.range(0, Math.PI * 2),
      speed: recipe.wraithSpeed * random.range(0.92, 1.08),
    });
  }
  return wraiths;
}

/** Mark cells within radius as seen: this is the map filling in as you go. */
export function revealAround(world, cx, cy, radius) {
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (x < 0 || y < 0 || x >= world.maze.cols || y >= world.maze.rows) continue;
      if ((x - cx) ** 2 + (y - cy) ** 2 <= radius * radius + 1) {
        world.explored.add(y * world.maze.cols + x);
      }
    }
  }
}

export function shardsHeld(world) {
  return world.shards.filter((s) => s.taken).length;
}

export function gateOpen(world) {
  return shardsHeld(world) >= world.recipe.shards;
}

/** Intent from input: hold a direction (keyboard) … */
export function setDirection(world, dirName) {
  const dir = DIRECTIONS.find((d) => d.name === dirName) ?? null;
  world.player.queuedDir = dir;
  if (dir) world.player.path = [];
}

/** … or click a corridor and let the keeper walk the route (mouse). */
export function walkTo(world, tx, ty) {
  const p = world.player;
  const path = findPath(world.maze, p.cellX, p.cellY, tx, ty);
  if (path) {
    p.path = path;
    p.queuedDir = null;
  }
}

/** Lantern flare: stuns nearby wraiths and inks a wide circle onto the map. */
export function flare(world) {
  if (world.screen !== 'playing' || world.flareCooldown > 0) return false;
  world.flareCooldown = FLARE_COOLDOWN;
  world.flareFlash = 0.55;
  revealAround(world, world.player.cellX, world.player.cellY, 7);
  for (const w of world.wraiths) {
    const d = Math.hypot(w.x - world.player.x, w.y - world.player.y);
    if (d < 6) w.stunned = Math.max(w.stunned, 3.2);
  }
  world.events.push({ type: 'flare', x: world.player.x, y: world.player.y });
  return true;
}

/** Advance the whole game by dt seconds. */
export function updateWorld(world, dt, input = {}) {
  world.time += dt;
  if (world.messageTime > 0) world.messageTime -= dt;
  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 2.4);
  if (world.flareFlash > 0) world.flareFlash -= dt;
  if (world.screen !== 'playing') return world;

  world.levelTime += dt;
  world.totalTime += dt;
  if (world.flareCooldown > 0) world.flareCooldown -= dt;
  const p = world.player;
  if (p.invulnerable > 0) p.invulnerable -= dt;
  p.dashing = Boolean(input.dash) && p.stamina > 0.02 && p.moving;
  p.stamina = clamp(p.stamina + (p.dashing ? -dt * 0.42 : dt * 0.3), 0, 1);

  stepKeeper(world, dt);
  for (const wraith of world.wraiths) stepWraith(world, wraith, dt);
  checkPickups(world);
  checkWraithTouch(world);
  return world;
}

/** Smooth cell-to-cell movement; turns are taken at cell centres. */
function stepKeeper(world, dt) {
  const p = world.player;
  const speed = p.dashing ? DASH_SPEED : PLAYER_SPEED;
  let budget = speed * dt;
  p.moving = false;
  while (budget > 0) {
    if (!p.dir) {
      p.dir = nextKeeperDirection(world);
      if (!p.dir) break;
    }
    const targetX = p.cellX + p.dir.dx;
    const targetY = p.cellY + p.dir.dy;
    const remaining = Math.abs(targetX - p.x) + Math.abs(targetY - p.y);
    const step = Math.min(budget, remaining);
    p.x += p.dir.dx * step;
    p.y += p.dir.dy * step;
    p.stepPhase += step * 2.2;
    p.moving = true;
    if (p.dir.dx !== 0) p.facing = p.dir.dx;
    budget -= step;
    if (step >= remaining - 1e-9) {
      p.cellX = targetX;
      p.cellY = targetY;
      p.x = targetX;
      p.y = targetY;
      world.levelMoves++;
      world.totalMoves++;
      revealAround(world, p.cellX, p.cellY, 3);
      world.events.push({ type: 'step', x: p.x, y: p.y, dashing: p.dashing });
      const wanted = nextKeeperDirection(world);
      p.dir = wanted && canStep(world.maze, p.cellX, p.cellY, wanted) ? wanted : null;
      if (p.path.length && p.path[0].x === p.cellX && p.path[0].y === p.cellY) p.path.shift();
    } else {
      break;
    }
  }
}

/** The direction the keeper wants next: held key first, then clicked route. */
function nextKeeperDirection(world) {
  const p = world.player;
  if (p.queuedDir && canStep(world.maze, p.cellX, p.cellY, p.queuedDir)) return p.queuedDir;
  while (p.path.length && p.path[0].x === p.cellX && p.path[0].y === p.cellY) p.path.shift();
  if (p.path.length) {
    const next = p.path[0];
    return DIRECTIONS.find((d) => p.cellX + d.dx === next.x && p.cellY + d.dy === next.y) ?? null;
  }
  if (p.dir && canStep(world.maze, p.cellX, p.cellY, p.dir)) return p.dir;
  return null;
}

/** Wraiths hunt by corridor distance when close, drift on patrol when far. */
function stepWraith(world, w, dt) {
  if (w.stunned > 0) {
    w.stunned -= dt;
    return;
  }
  const p = world.player;
  if (!w.target || (w.cellX === w.target.x && w.cellY === w.target.y)) {
    const dist = distanceField(world.maze, p.cellX, p.cellY);
    const myDist = dist[w.cellY * world.maze.cols + w.cellX];
    if (myDist >= 0 && myDist <= 9) {
      w.path = findPath(world.maze, w.cellX, w.cellY, p.cellX, p.cellY) ?? [];
      w.target = { x: p.cellX, y: p.cellY };
    } else {
      const random = createRandom((world.seed ^ (w.cellX * 131 + w.cellY * 17 + Math.floor(world.time * 2))) >>> 0);
      w.target = { x: random.int(world.maze.cols), y: random.int(world.maze.rows) };
      w.path = findPath(world.maze, w.cellX, w.cellY, w.target.x, w.target.y) ?? [];
    }
  }
  let budget = w.speed * dt;
  while (budget > 0 && w.path.length) {
    const next = w.path[0];
    const remaining = Math.abs(next.x - w.x) + Math.abs(next.y - w.y);
    const step = Math.min(budget, remaining);
    if (remaining > 0) {
      w.x += ((next.x - w.x) / remaining) * step;
      w.y += ((next.y - w.y) / remaining) * step;
    }
    budget -= step;
    if (step >= remaining - 1e-9) {
      w.cellX = next.x;
      w.cellY = next.y;
      w.x = next.x;
      w.y = next.y;
      w.path.shift();
      // Re-aim at the keeper every few cells so the hunt feels alive.
      if (w.path.length % 3 === 0) w.target = null;
    } else break;
  }
}

/** Shards, and the gate itself once every shard is held. */
function checkPickups(world) {
  const p = world.player;
  for (const shard of world.shards) {
    if (shard.taken) continue;
    if (Math.hypot(shard.x - p.x, shard.y - p.y) < 0.45) {
      shard.taken = true;
      world.score += 250;
      world.events.push({ type: 'shard', x: shard.x, y: shard.y });
      const held = shardsHeld(world);
      world.message = gateOpen(world)
        ? 'The moon gate is open — run for the light!'
        : `Moon shard ${held} of ${world.recipe.shards}. The gate still sleeps.`;
      world.messageTime = 3.4;
      if (gateOpen(world)) revealAround(world, world.gate.x, world.gate.y, 2);
    }
  }
  if (gateOpen(world) && p.cellX === world.gate.x && p.cellY === world.gate.y) {
    completeLevel(world);
  }
}

/** A wraith's touch costs a heart and throws the keeper back. */
function checkWraithTouch(world) {
  const p = world.player;
  if (p.invulnerable > 0) return;
  for (const w of world.wraiths) {
    if (w.stunned > 0) continue;
    if (Math.hypot(w.x - p.x, w.y - p.y) < 0.52) {
      world.hearts--;
      p.invulnerable = 1.6;
      world.shake = 1;
      world.events.push({ type: 'hurt', x: p.x, y: p.y });
      // Knock the keeper back along the corridor they came from.
      if (p.dir && canStep(world.maze, p.cellX, p.cellY, oppositeOf(p.dir))) {
        const back = oppositeOf(p.dir);
        p.cellX += back.dx;
        p.cellY += back.dy;
        p.x = p.cellX;
        p.y = p.cellY;
      }
      p.dir = null;
      p.path = [];
      if (world.hearts <= 0) {
        world.screen = 'gameOver';
        world.events.push({ type: 'gameOver' });
      } else {
        world.message = `A wraith brushes past — ${world.hearts} ${world.hearts === 1 ? 'heart' : 'hearts'} left.`;
        world.messageTime = 3;
      }
      return;
    }
  }
}

function oppositeOf(dir) {
  return DIRECTIONS.find((d) => d.dx === -dir.dx && d.dy === -dir.dy);
}

/** Through the gate: score the run against par and bank the best time. */
function completeLevel(world) {
  const par = world.recipe.parSeconds;
  const timeBonus = Math.max(0, Math.round((par - world.levelTime) * 12));
  const heartBonus = world.hearts * 150;
  world.lastRun = {
    depth: world.depth,
    time: world.levelTime,
    moves: world.levelMoves,
    par,
    timeBonus,
    heartBonus,
    shards: shardsHeld(world),
  };
  world.score += 500 + timeBonus + heartBonus;
  const best = world.bestTimes[world.depth];
  if (!best || world.levelTime < best) world.bestTimes[world.depth] = world.levelTime;
  world.screen = world.depth >= 8 ? 'victory' : 'levelComplete';
  world.events.push({ type: 'gate', x: world.gate.x, y: world.gate.y });
}

/** Begin a run from the title screen. */
export function startRun(world) {
  world.hearts = 3;
  world.score = 0;
  world.totalTime = 0;
  world.totalMoves = 0;
  startLevel(world, 1);
  world.screen = 'playing';
  return world;
}

/** Descend to the next depth after a completed level. */
export function nextDepth(world) {
  if (world.hearts < 3) world.hearts++;
  startLevel(world, world.depth + 1);
  world.screen = 'playing';
  return world;
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
