// Maze generation and route-finding. A maze is a grid of cells; each cell
// stores a wall bitmask (N=1, E=2, S=4, W=8). Generation carves a spanning
// tree with a recursive backtracker, then braids loops back in so a wrong
// turn is a choice with a cost, never a dead end you must simply retrace.

export const NORTH = 1;
export const EAST = 2;
export const SOUTH = 4;
export const WEST = 8;

export const DIRECTIONS = [
  { dx: 0, dy: -1, wall: NORTH, opposite: SOUTH, name: 'north' },
  { dx: 1, dy: 0, wall: EAST, opposite: WEST, name: 'east' },
  { dx: 0, dy: 1, wall: SOUTH, opposite: NORTH, name: 'south' },
  { dx: -1, dy: 0, wall: WEST, opposite: EAST, name: 'west' },
];

/**
 * Carve a cols x rows maze. `braid` is the share of dead ends that get a
 * loop knocked through them (0 = perfect maze, 1 = no dead ends at all).
 */
export function generateMaze(cols, rows, random, braid = 0.35) {
  const walls = new Uint8Array(cols * rows).fill(15);
  const visited = new Uint8Array(cols * rows);
  const stack = [[0, 0]];
  visited[0] = 1;
  while (stack.length > 0) {
    const [x, y] = stack[stack.length - 1];
    const options = DIRECTIONS.filter((d) => {
      const nx = x + d.dx;
      const ny = y + d.dy;
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && !visited[ny * cols + nx];
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const d = random.pick(options);
    const nx = x + d.dx;
    const ny = y + d.dy;
    walls[y * cols + x] &= ~d.wall;
    walls[ny * cols + nx] &= ~d.opposite;
    visited[ny * cols + nx] = 1;
    stack.push([nx, ny]);
  }
  braidDeadEnds(walls, cols, rows, random, braid);
  return { cols, rows, walls };
}

/** Knock a second opening through some dead ends, making loops to flee along. */
function braidDeadEnds(walls, cols, rows, random, braid) {
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const cell = walls[y * cols + x];
      const openings = DIRECTIONS.filter((d) => !(cell & d.wall)).length;
      if (openings !== 1 || random.next() > braid) continue;
      const closed = DIRECTIONS.filter((d) => {
        const nx = x + d.dx;
        const ny = y + d.dy;
        return (cell & d.wall) && nx >= 0 && ny >= 0 && nx < cols && ny < rows;
      });
      if (closed.length === 0) continue;
      const d = random.pick(closed);
      walls[y * cols + x] &= ~d.wall;
      walls[(y + d.dy) * cols + (x + d.dx)] &= ~d.opposite;
    }
  }
}

/** True when a step from (x, y) in direction d is not blocked by a wall. */
export function canStep(maze, x, y, d) {
  const nx = x + d.dx;
  const ny = y + d.dy;
  if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) return false;
  return !(maze.walls[y * maze.cols + x] & d.wall);
}

/** Breadth-first distances from (sx, sy) to every cell; -1 where unreachable. */
export function distanceField(maze, sx, sy) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [[sx, sy]];
  dist[sy * maze.cols + sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const d of DIRECTIONS) {
      if (!canStep(maze, x, y, d)) continue;
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (dist[ny * maze.cols + nx] !== -1) continue;
      dist[ny * maze.cols + nx] = dist[y * maze.cols + x] + 1;
      queue.push([nx, ny]);
    }
  }
  return dist;
}

/** Shortest cell path from (sx, sy) to (tx, ty), start excluded, target included. */
export function findPath(maze, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [];
  const dist = distanceField(maze, tx, ty);
  if (dist[sy * maze.cols + sx] < 0) return null;
  const path = [];
  let x = sx;
  let y = sy;
  while (x !== tx || y !== ty) {
    const here = dist[y * maze.cols + x];
    const step = DIRECTIONS.find(
      (d) => canStep(maze, x, y, d) && dist[(y + d.dy) * maze.cols + (x + d.dx)] === here - 1,
    );
    if (!step) return null;
    x += step.dx;
    y += step.dy;
    path.push({ x, y });
  }
  return path;
}

/** The cell farthest (by corridor distance) from (sx, sy): where the gate goes. */
export function farthestCell(maze, sx, sy) {
  const dist = distanceField(maze, sx, sy);
  let best = { x: sx, y: sy, dist: 0 };
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const d = dist[y * maze.cols + x];
      if (d > best.dist) best = { x, y, dist: d };
    }
  }
  return best;
}
