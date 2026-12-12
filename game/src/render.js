// Lanterndeep's renderer: a lantern-lit stone garden drawn on one canvas.
// The play view follows the keeper through textured mossy walls; the right
// panel carries the run's clock, move count, hearts, shards and the map
// that inks itself in as corridors are explored. Everything is drawn from
// the world state each frame — no images, no fonts to load, no network.

import { cellHash } from './random.js';
import { EAST, NORTH } from './maze.js';
import { formatTime, gateOpen, shardsHeld } from './world.js';

export const VIEW_W = 1280;
export const VIEW_H = 800;
const PANEL_X = 876;
const TILE = 46;

const INK = '#f3ead2';
const INK_DIM = '#c9bb96';
const GOLD = '#ffd98a';
const CYAN = '#8fe8ff';

/** Clickable menu buttons per screen, shared with input handling. */
export function buttonRects(screen) {
  if (screen === 'title') {
    return [
      { id: 'play', label: '▶  Begin the descent', x: 440, y: 512, w: 400, h: 62 },
      { id: 'help', label: 'How to play', x: 490, y: 590, w: 300, h: 48 },
    ];
  }
  if (screen === 'levelComplete') {
    return [{ id: 'next', label: 'Descend deeper  ▼', x: 268, y: 542, w: 340, h: 56 }];
  }
  if (screen === 'gameOver' || screen === 'victory') {
    return [{ id: 'again', label: '↻  Light the lantern again', x: 258, y: 540, w: 360, h: 56 }];
  }
  if (screen === 'paused') {
    return [
      { id: 'resume', label: 'Resume', x: 490, y: 470, w: 300, h: 54 },
      { id: 'restart', label: 'Restart depth', x: 490, y: 538, w: 300, h: 54 },
      { id: 'title', label: 'Back to title', x: 490, y: 606, w: 300, h: 54 },
    ];
  }
  return [];
}

/** Map a canvas point in the play view to a maze cell, or null outside it. */
export function cellAtPoint(world, px, py) {
  if (px < 0 || px >= PANEL_X || py < 0 || py >= VIEW_H) return null;
  const p = world.player;
  const mazeW = (world.maze.cols * 2 + 1) * TILE;
  const mazeH = (world.maze.rows * 2 + 1) * TILE;
  const camX = clamp((p.x * 2 + 1.5) * TILE - PANEL_X / 2, -30, Math.max(-30, mazeW - PANEL_X + 30));
  const camY = clamp((p.y * 2 + 1.5) * TILE - VIEW_H / 2, -30, Math.max(-30, mazeH - VIEW_H + 30));
  const cellX = Math.floor(((px + camX) / TILE - 1) / 2);
  const cellY = Math.floor(((py + camY) / TILE - 1) / 2);
  if (cellX < 0 || cellY < 0 || cellX >= world.maze.cols || cellY >= world.maze.rows) return null;
  return { x: cellX, y: cellY };
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const particles = [];
  const fireflies = Array.from({ length: 42 }, (_, i) => ({
    seed: i * 37.7,
    speed: 0.14 + (i % 7) * 0.03,
    size: 1.4 + (i % 3),
  }));

  function draw(world, dt = 1 / 60) {
    drainEvents(world);
    updateParticles(dt);
    const pal = world.palette;
    ctx.fillStyle = pal.sky;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    drawMazeView(world);
    drawPanel(world);
    if (world.screen === 'title') drawTitle(world);
    if (world.screen === 'levelComplete') drawRunSummary(world, 'The gate sighs shut behind you');
    if (world.screen === 'victory') drawRunSummary(world, 'Eight depths lit — the garden is yours');
    if (world.screen === 'gameOver') drawGameOver(world);
    if (world.screen === 'paused') drawPaused(world);
    if (world.helpOpen) drawHelp(world);
  }

  // ---- the maze view -----------------------------------------------------

  function cameraFor(world) {
    const p = world.player;
    const mazeW = (world.maze.cols * 2 + 1) * TILE;
    const mazeH = (world.maze.rows * 2 + 1) * TILE;
    const shakeX = world.shake > 0 ? Math.sin(world.time * 70) * 7 * world.shake : 0;
    const shakeY = world.shake > 0 ? Math.cos(world.time * 83) * 5 * world.shake : 0;
    return {
      x: clamp((p.x * 2 + 1.5) * TILE - PANEL_X / 2 + shakeX, -30, Math.max(-30, mazeW - PANEL_X + 30)),
      y: clamp((p.y * 2 + 1.5) * TILE - VIEW_H / 2 + shakeY, -30, Math.max(-30, mazeH - VIEW_H + 30)),
    };
  }

  function drawMazeView(world) {
    const cam = cameraFor(world);
    const pal = world.palette;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, PANEL_X, VIEW_H);
    ctx.clip();

    const tx0 = Math.max(0, Math.floor(cam.x / TILE));
    const ty0 = Math.max(0, Math.floor(cam.y / TILE));
    const tx1 = Math.min(world.maze.cols * 2, Math.ceil((cam.x + PANEL_X) / TILE));
    const ty1 = Math.min(world.maze.rows * 2, Math.ceil((cam.y + VIEW_H) / TILE));

    // Corridor floors first, then the raised stone walls over them.
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (isWallTile(world, tx, ty)) continue;
        drawFloorTile(world, tx, ty, tx * TILE - cam.x, ty * TILE - cam.y);
      }
    }
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (isWallTile(world, tx, ty)) drawWallTile(world, tx, ty, tx * TILE - cam.x, ty * TILE - cam.y);
      }
    }
    drawGate(world, cam);
    for (const shard of world.shards) if (!shard.taken) drawShard(world, shard, cam);
    for (const wraith of world.wraiths) drawWraith(world, wraith, cam);
    drawKeeper(world, cam);
    drawParticles(cam);
    drawFireflies(world, cam);
    drawLanternLight(world, cam);
    if (world.flareFlash > 0) {
      ctx.fillStyle = `rgba(255, 226, 160, ${(world.flareFlash * 0.32).toFixed(3)})`;
      ctx.fillRect(0, 0, PANEL_X, VIEW_H);
    }
    if (world.messageTime > 0 && world.screen === 'playing') drawMessage(world);
    ctx.restore();
    void pal;
  }

  /** Tile grid is the cell grid doubled: odd/odd is a cell, the rest is wall. */
  function isWallTile(world, tx, ty) {
    const { cols, rows, walls } = world.maze;
    if (tx < 0 || ty < 0 || tx > cols * 2 || ty > rows * 2) return true;
    const xOdd = tx % 2 === 1;
    const yOdd = ty % 2 === 1;
    if (xOdd && yOdd) return false;
    if (!xOdd && yOdd) {
      const cy = (ty - 1) / 2;
      if (tx === 0 || tx === cols * 2) return true;
      return Boolean(walls[cy * cols + (tx / 2 - 1)] & EAST);
    }
    if (xOdd && !yOdd) {
      const cx = (tx - 1) / 2;
      if (ty === 0 || ty === rows * 2) return true;
      return Boolean(walls[(ty / 2) * cols + cx] & NORTH);
    }
    // Corner pillar: stone wherever any neighbouring segment is stone.
    return (
      isWallTile(world, tx - 1, ty) || isWallTile(world, tx + 1, ty) ||
      isWallTile(world, tx, ty - 1) || isWallTile(world, tx, ty + 1)
    );
  }

  function tileExplored(world, tx, ty) {
    const cx = clamp(Math.floor(tx / 2), 0, world.maze.cols - 1);
    const cy = clamp(Math.floor(ty / 2), 0, world.maze.rows - 1);
    return world.explored.has(cy * world.maze.cols + cx);
  }

  function drawFloorTile(world, tx, ty, px, py) {
    const pal = world.palette;
    const seen = tileExplored(world, tx, ty);
    const vary = cellHash(tx, ty, world.depth);
    ctx.fillStyle = (tx + ty) % 2 === 0 ? pal.floor : pal.floorAlt;
    ctx.fillRect(px, py, TILE + 1, TILE + 1);
    // Flagstone seams and a worn speckle, fixed per stone.
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
    ctx.fillStyle = `rgba(255,255,255,${0.03 + vary * 0.05})`;
    ctx.beginPath();
    ctx.ellipse(px + 8 + vary * 30, py + 10 + cellHash(ty, tx) * 26, 7 + vary * 6, 4, vary, 0, Math.PI * 2);
    ctx.fill();
    if (!seen) {
      ctx.fillStyle = 'rgba(4,10,14,0.30)';
      ctx.fillRect(px, py, TILE + 1, TILE + 1);
    }
  }

  function drawWallTile(world, tx, ty, px, py) {
    const pal = world.palette;
    const seen = tileExplored(world, tx, ty);
    const vary = cellHash(tx, ty, 99 + world.depth);
    // Drop shadow, body, lit cap: the walls read as raised stone at a glance.
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    roundRect(px + 3, py + 7, TILE - 2, TILE - 2, 4);
    ctx.fill();
    ctx.fillStyle = pal.wall;
    roundRect(px + 1, py + 3, TILE - 2, TILE - 4, 4);
    ctx.fill();
    ctx.fillStyle = pal.wallTop;
    roundRect(px + 1, py, TILE - 2, TILE - 13, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = `rgba(255,255,255,${0.05 + vary * 0.08})`;
    roundRect(px + 4, py + 3, TILE - 14, 7, 4);
    ctx.fill();
    // Moss creeping over the cap stones.
    ctx.fillStyle = pal.moss;
    for (let i = 0; i < 3; i++) {
      const mx = px + 5 + cellHash(tx * 3 + i, ty, 7) * (TILE - 12);
      const my = py + 3 + cellHash(tx, ty * 3 + i, 11) * 12;
      ctx.globalAlpha = 0.35 + cellHash(i, tx + ty) * 0.4;
      ctx.beginPath();
      ctx.ellipse(mx, my, 4.5, 2.6, vary * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (!seen) {
      ctx.fillStyle = 'rgba(4,10,14,0.32)';
      ctx.fillRect(px, py, TILE + 1, TILE + 1);
    }
  }

  function cellCentre(cellX, cellY, cam) {
    return { x: (cellX * 2 + 1.5) * TILE - cam.x, y: (cellY * 2 + 1.5) * TILE - cam.y };
  }

  function drawGate(world, cam) {
    const { x, y } = cellCentre(world.gate.x, world.gate.y, cam);
    const open = gateOpen(world);
    const pulse = 0.5 + 0.5 * Math.sin(world.time * 2.4);
    // Halo on the floor so the way out is findable across the screen.
    const halo = ctx.createRadialGradient(x, y, 4, x, y, 86);
    halo.addColorStop(0, open ? `rgba(143,232,255,${0.5 + pulse * 0.2})` : 'rgba(143,232,255,0.16)');
    halo.addColorStop(1, 'rgba(143,232,255,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, 86, 0, Math.PI * 2);
    ctx.fill();
    // Stone arch with a crescent keystone.
    ctx.strokeStyle = '#8a7a5c';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(x, y + 16, 34, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#6d5f47';
    ctx.fillRect(x - 39, y + 12, 10, 30);
    ctx.fillRect(x + 29, y + 12, 10, 30);
    const portal = ctx.createRadialGradient(x, y + 4, 2, x, y + 4, 34);
    portal.addColorStop(0, open ? '#eafcff' : '#274b5c');
    portal.addColorStop(0.65, open ? '#57c8e8' : '#16303e');
    portal.addColorStop(1, 'rgba(20,60,80,0.15)');
    ctx.fillStyle = portal;
    ctx.beginPath();
    ctx.ellipse(x, y + 8, 27, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    if (open) {
      ctx.strokeStyle = `rgba(255,255,255,${0.55 + pulse * 0.35})`;
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 3; i++) {
        const a = world.time * 1.7 + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(x, y + 8, 10 + i * 7, a, a + 1.7);
        ctx.stroke();
      }
    } else {
      // Sealed: crossed chains and one dark pip per missing shard.
      ctx.strokeStyle = 'rgba(210,200,175,0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x - 24, y - 16);
      ctx.lineTo(x + 24, y + 30);
      ctx.moveTo(x + 24, y - 16);
      ctx.lineTo(x - 24, y + 30);
      ctx.stroke();
    }
    drawCrescent(x, y - 30, 10, open ? '#fff3c4' : '#9db8c4');
    // Shard pips above the arch: held shards burn, missing ones wait.
    for (let i = 0; i < world.recipe.shards; i++) {
      const px = x + (i - (world.recipe.shards - 1) / 2) * 22;
      drawShardGlyph(px, y - 52, 7, i < shardsHeld(world), world.time);
    }
    label(open ? 'MOON GATE — OPEN' : 'MOON GATE', x, y + 62, 13, open ? CYAN : INK_DIM);
  }

  function drawShard(world, shard, cam) {
    const { x, y } = cellCentre(shard.x, shard.y, cam);
    const bob = Math.sin(world.time * 2.6 + shard.phase) * 4;
    const glow = ctx.createRadialGradient(x, y + bob, 2, x, y + bob, 42);
    glow.addColorStop(0, 'rgba(143,232,255,0.55)');
    glow.addColorStop(1, 'rgba(143,232,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y + bob, 42, 0, Math.PI * 2);
    ctx.fill();
    drawShardGlyph(x, y + bob, 15, true, world.time + shard.phase);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(x, y + 22, 13, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawShardGlyph(x, y, size, lit, time) {
    const w = size * (0.62 + 0.16 * Math.sin(time * 3));
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(w, 0);
    ctx.lineTo(0, size);
    ctx.lineTo(-w, 0);
    ctx.closePath();
    ctx.fillStyle = lit ? '#bdf3ff' : 'rgba(90,110,120,0.55)';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(w, 0);
    ctx.lineTo(0, size * 0.25);
    ctx.lineTo(-w, 0);
    ctx.closePath();
    ctx.fillStyle = lit ? '#4fc3e8' : 'rgba(60,80,92,0.55)';
    ctx.fill();
    ctx.restore();
  }

  function drawKeeper(world, cam) {
    const p = world.player;
    const { x, y } = cellCentre(p.x, p.y, cam);
    const bob = p.moving ? Math.abs(Math.sin(p.stepPhase * Math.PI)) * 3.4 : Math.sin(world.time * 2) * 1.2;
    const blink = p.invulnerable > 0 && Math.floor(world.time * 14) % 2 === 0;
    ctx.save();
    if (blink) ctx.globalAlpha = 0.45;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(x, y + 24, 17, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cloak: a deep teal bell with a gold-trimmed hem.
    ctx.fillStyle = '#155e63';
    ctx.beginPath();
    ctx.moveTo(x, y - 26 - bob);
    ctx.quadraticCurveTo(x + 19, y - 8 - bob, x + 16, y + 22 - bob * 0.4);
    ctx.quadraticCurveTo(x, y + 27 - bob * 0.4, x - 16, y + 22 - bob * 0.4);
    ctx.quadraticCurveTo(x - 19, y - 8 - bob, x, y - 26 - bob);
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x - 15, y + 19 - bob * 0.4);
    ctx.quadraticCurveTo(x, y + 25 - bob * 0.4, x + 15, y + 19 - bob * 0.4);
    ctx.stroke();
    // Hood and face in lantern light.
    ctx.fillStyle = '#0e454b';
    ctx.beginPath();
    ctx.arc(x, y - 17 - bob, 12.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2c99a';
    ctx.beginPath();
    ctx.arc(x + p.facing * 2.5, y - 15 - bob, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#26313a';
    ctx.beginPath();
    ctx.arc(x + p.facing * 5, y - 16 - bob, 1.7, 0, Math.PI * 2);
    ctx.arc(x + p.facing * 0.5, y - 16 - bob, 1.7, 0, Math.PI * 2);
    ctx.fill();
    // The lantern, swinging from the keeper's hand.
    const swing = Math.sin(p.stepPhase * Math.PI) * (p.moving ? 6 : 2);
    const lx = x + p.facing * 20 + swing * 0.4;
    const ly = y + 4 - bob + Math.abs(swing) * 0.35;
    ctx.strokeStyle = '#8a6b3a';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x + p.facing * 9, y - 4 - bob);
    ctx.lineTo(lx, ly - 11);
    ctx.stroke();
    const flame = ctx.createRadialGradient(lx, ly, 1, lx, ly, 26);
    flame.addColorStop(0, 'rgba(255,240,190,0.95)');
    flame.addColorStop(0.4, 'rgba(255,190,90,0.55)');
    flame.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.arc(lx, ly, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5c4525';
    ctx.lineWidth = 2.6;
    roundRect(lx - 6.5, ly - 10, 13, 19, 3);
    ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.ellipse(lx, ly + 1, 3.6, 5.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawWraith(world, w, cam) {
    const { x, y } = cellCentre(w.x, w.y, cam);
    const hover = Math.sin(world.time * 3 + w.phase) * 3.5;
    const stunned = w.stunned > 0;
    ctx.save();
    ctx.globalAlpha = stunned ? 0.55 : 0.92;
    const aura = ctx.createRadialGradient(x, y + hover, 2, x, y + hover, 46);
    aura.addColorStop(0, stunned ? 'rgba(160,200,255,0.3)' : 'rgba(150,90,255,0.34)');
    aura.addColorStop(1, 'rgba(120,60,255,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(x, y + hover, 46, 0, Math.PI * 2);
    ctx.fill();
    // A tattered violet shroud with a wisp tail.
    ctx.fillStyle = stunned ? '#7d8fb5' : '#5b3a8f';
    ctx.beginPath();
    ctx.moveTo(x, y - 27 + hover);
    ctx.quadraticCurveTo(x + 17, y - 24 + hover, x + 15, y + 6 + hover);
    for (let i = 0; i < 4; i++) {
      const wx = x + 12 - i * 8;
      ctx.quadraticCurveTo(wx - 4, y + 16 + hover + Math.sin(world.time * 6 + w.phase + i) * 4, wx - 8, y + 6 + hover);
    }
    ctx.quadraticCurveTo(x - 17, y - 24 + hover, x, y - 27 + hover);
    ctx.fill();
    ctx.fillStyle = 'rgba(230,220,255,0.9)';
    ctx.beginPath();
    ctx.ellipse(x, y - 13 + hover, 10, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    const look = Math.sign(world.player.x - w.x) || 1;
    ctx.fillStyle = stunned ? '#44506e' : '#2a1450';
    if (stunned) {
      ctx.font = 'bold 11px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('× ×', x, y - 9 + hover);
    } else {
      ctx.beginPath();
      ctx.ellipse(x - 4 + look * 1.6, y - 14 + hover, 2.2, 3.4, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 4 + look * 1.6, y - 14 + hover, 2.2, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x + look * 1.6, y - 5 + hover, 2.6, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawLanternLight(world, cam) {
    const { x, y } = cellCentre(world.player.x, world.player.y, cam);
    const flicker = Math.sin(world.time * 11) * 7 + Math.sin(world.time * 23) * 4;
    const radius = 430 + flicker + (world.flareFlash > 0 ? world.flareFlash * 260 : 0);
    const dark = ctx.createRadialGradient(x, y, radius * 0.34, x, y, radius);
    dark.addColorStop(0, 'rgba(3,8,16,0)');
    dark.addColorStop(0.72, 'rgba(3,8,16,0.20)');
    dark.addColorStop(1, 'rgba(3,8,16,0.52)');
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, PANEL_X, VIEW_H);
    const warm = ctx.createRadialGradient(x, y, 6, x, y, 190);
    warm.addColorStop(0, 'rgba(255,205,110,0.12)');
    warm.addColorStop(1, 'rgba(255,205,110,0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, PANEL_X, VIEW_H);
  }

  function drawFireflies(world, cam) {
    ctx.save();
    for (const f of fireflies) {
      const fx = ((f.seed * 91 + world.time * 26 * f.speed) % (PANEL_X + 80)) - 40;
      const fy = 60 + ((f.seed * 57) % 660) + Math.sin(world.time * f.speed * 3 + f.seed) * 26;
      const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(world.time * 1.7 + f.seed));
      ctx.globalAlpha = twinkle * 0.8;
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath();
      ctx.arc(fx - (cam.x % 37), fy, f.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawMessage(world) {
    ctx.save();
    ctx.font = '600 21px Georgia, serif';
    const w = ctx.measureText(world.message).width + 44;
    ctx.fillStyle = 'rgba(8,22,26,0.82)';
    roundRect((PANEL_X - w) / 2, 22, w, 44, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,138,0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(world.message, PANEL_X / 2, 45);
    ctx.restore();
  }

  // ---- side panel: clock, count, map ------------------------------------

  function drawPanel(world) {
    const pal = world.palette;
    const grad = ctx.createLinearGradient(PANEL_X, 0, VIEW_W, 0);
    grad.addColorStop(0, '#0d2422');
    grad.addColorStop(1, '#081714');
    ctx.fillStyle = grad;
    ctx.fillRect(PANEL_X, 0, VIEW_W - PANEL_X, VIEW_H);
    ctx.fillStyle = GOLD;
    ctx.fillRect(PANEL_X, 0, 3, VIEW_H);

    const cx = PANEL_X + (VIEW_W - PANEL_X) / 2;
    label('✦ LANTERNDEEP ✦', cx, 42, 27, GOLD, 'Georgia, serif', 'bold');
    label(`Depth ${world.depth} · ${pal.name}`, cx, 72, 17, INK_DIM, 'Georgia, serif', 'italic');

    // The run, timed and counted, big enough to read at thumbnail size.
    statBox(PANEL_X + 24, 94, 168, 'TIME', formatTime(world.levelTime), `par ${formatTime(world.recipe.parSeconds)}`);
    statBox(PANEL_X + 212, 94, 168, 'MOVES', String(world.levelMoves), `score ${world.score}`);
    drawHearts(world, PANEL_X + 42, 216);
    drawShardPips(world, PANEL_X + 238, 216);
    label(gateOpen(world) ? 'Gate OPEN — run!' : 'Gather shards to open the gate', cx, 252, 16.5, gateOpen(world) ? CYAN : INK_DIM);

    drawMinimap(world, PANEL_X + 32, 272, 340, 300);
    label('Map — inks in as you explore', cx, 592, 15, INK_DIM);

    // Stamina and flare cooldown bars.
    bar(PANEL_X + 32, 612, 340, 'Dash stamina (Shift)', world.player.stamina, '#7fc46a');
    const flareReady = world.flareCooldown <= 0;
    bar(PANEL_X + 32, 652, 340, flareReady ? 'Lantern flare READY (Space)' : 'Lantern flare recharging…',
      flareReady ? 1 : 1 - world.flareCooldown / 9, '#ffd98a');

    ctx.fillStyle = INK_DIM;
    ctx.font = '15.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WASD / arrows · click a corridor to walk', cx, 716);
    ctx.fillText('Shift dash · Space flare · P pause · H help', cx, 742);
    const best = world.bestTimes[world.depth];
    if (best) label(`Best depth ${world.depth}: ${formatTime(best)}`, cx, 772, 15, GOLD);
  }

  function statBox(x, y, w, title, value, sub) {
    ctx.fillStyle = 'rgba(255,244,214,0.07)';
    roundRect(x, y, w, 92, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,138,0.4)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    label(title, x + w / 2, y + 24, 14, INK_DIM, 'system-ui, sans-serif', 'bold');
    label(value, x + w / 2, y + 60, 37, INK, 'Georgia, serif', 'bold');
    label(sub, x + w / 2, y + 82, 14.5, GOLD);
  }

  function drawHearts(world, x, y) {
    label('HEARTS', x + 34, y - 16, 13, INK_DIM, 'system-ui, sans-serif', 'bold');
    for (let i = 0; i < 3; i++) {
      drawHeart(x + i * 38, y + 8, 13, i < world.hearts);
    }
  }

  function drawHeart(x, y, size, full) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.moveTo(0, size * 0.85);
    ctx.bezierCurveTo(-size * 1.25, -size * 0.1, -size * 0.62, -size, 0, -size * 0.38);
    ctx.bezierCurveTo(size * 0.62, -size, size * 1.25, -size * 0.1, 0, size * 0.85);
    ctx.fillStyle = full ? '#ff6b7a' : 'rgba(150,140,130,0.35)';
    ctx.fill();
    if (full) {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.ellipse(-size * 0.38, -size * 0.42, size * 0.24, size * 0.15, -0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawShardPips(world, x, y) {
    label('MOON SHARDS', x + 44, y - 16, 13, INK_DIM, 'system-ui, sans-serif', 'bold');
    for (let i = 0; i < world.recipe.shards; i++) {
      drawShardGlyph(x + 12 + i * 38, y + 8, 13, i < shardsHeld(world), world.time);
    }
  }

  /** The map that fills as you go: only explored corridors are inked. */
  function drawMinimap(world, x, y, w, h) {
    const { cols, rows, walls } = world.maze;
    ctx.fillStyle = '#07120f';
    roundRect(x - 8, y - 8, w + 16, h + 16, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,138,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    const cell = Math.min(w / cols, h / rows);
    const ox = x + (w - cell * cols) / 2;
    const oy = y + (h - cell * rows) / 2;
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        if (!world.explored.has(cy * cols + cx)) continue;
        ctx.fillStyle = 'rgba(196,226,196,0.20)';
        ctx.fillRect(ox + cx * cell, oy + cy * cell, cell, cell);
      }
    }
    ctx.strokeStyle = 'rgba(226,240,214,0.92)';
    ctx.lineWidth = Math.max(1.6, cell * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        if (!world.explored.has(cy * cols + cx)) continue;
        const cellWalls = walls[cy * cols + cx];
        const px = ox + cx * cell;
        const py = oy + cy * cell;
        if (cellWalls & NORTH) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
        if (cellWalls & EAST) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
        if (cy === rows - 1) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
        if (cx === 0) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      }
    }
    ctx.stroke();
    // Shards and gate appear once their ground has been explored.
    for (const shard of world.shards) {
      if (shard.taken || !world.explored.has(shard.y * cols + shard.x)) continue;
      drawShardGlyph(ox + (shard.x + 0.5) * cell, oy + (shard.y + 0.5) * cell, cell * 0.42, true, world.time);
    }
    if (gateOpen(world) || world.explored.has(world.gate.y * cols + world.gate.x)) {
      const gx = ox + (world.gate.x + 0.5) * cell;
      const gy = oy + (world.gate.y + 0.5) * cell;
      ctx.fillStyle = CYAN;
      ctx.beginPath();
      ctx.arc(gx, gy, cell * 0.46, 0, Math.PI * 2);
      ctx.fill();
      drawCrescent(gx, gy, cell * 0.3, '#0b2b3a');
    }
    for (const wraith of world.wraiths) {
      if (!world.explored.has(wraith.cellY * cols + wraith.cellX)) continue;
      ctx.fillStyle = '#c39bff';
      ctx.beginPath();
      ctx.arc(ox + (wraith.x + 0.5) * cell, oy + (wraith.y + 0.5) * cell, cell * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    // The keeper, ringed in lantern gold.
    const px = ox + (world.player.x + 0.5) * cell;
    const py = oy + (world.player.y + 0.5) * cell;
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(px, py, cell * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff6da';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, cell * 0.58 + Math.sin(world.time * 4) * 1.2, 0, Math.PI * 2);
    ctx.stroke();
  }

  function bar(x, y, w, title, fraction, colour) {
    label(title, x, y, 14.5, INK_DIM, 'system-ui, sans-serif', 'normal', 'left');
    ctx.fillStyle = 'rgba(255,244,214,0.12)';
    roundRect(x, y + 8, w, 13, 6.5);
    ctx.fill();
    ctx.fillStyle = colour;
    if (fraction > 0.01) {
      roundRect(x, y + 8, Math.max(13, w * clamp(fraction, 0, 1)), 13, 6.5);
      ctx.fill();
    }
  }

  // ---- screens ------------------------------------------------------------

  function dimWorld(alpha = 0.62) {
    ctx.fillStyle = `rgba(4,14,16,${alpha})`;
    ctx.fillRect(0, 0, PANEL_X, VIEW_H);
  }

  function drawTitle(world) {
    dimWorld(0.55);
    const cx = PANEL_X / 2;
    drawCrescent(cx, 128, 34, '#fff3c4');
    label('LANTERNDEEP', cx, 228, 84, GOLD, 'Georgia, serif', 'bold');
    label('a maze of moss, moonlight and wraiths', cx, 272, 25, INK, 'Georgia, serif', 'italic');
    label('Gather 3 moon shards to open the moon gate. Every depth is larger,', cx, 336, 20, INK);
    label('darker, and hunted by more wraiths. Your map inks in as you explore;', cx, 366, 20, INK);
    label('your run is timed, your moves are counted, your wrong turns cost hearts.', cx, 396, 20, INK);
    drawButtons(world, 'title');
    label('WASD / arrows or click to walk · Shift dash · Space lantern flare', cx, 700, 18, INK_DIM);
    label('Eight depths to light. How fast can you descend?', cx, 732, 18, GOLD, 'Georgia, serif', 'italic');
  }

  function drawRunSummary(world, heading) {
    dimWorld(0.6);
    const run = world.lastRun ?? { depth: world.depth, time: world.levelTime, moves: world.levelMoves, par: world.recipe.parSeconds, timeBonus: 0, heartBonus: 0 };
    panelCard(238, 150, 400, 470);
    const cx = PANEL_X / 2;
    drawCrescent(cx, 216, 26, '#fff3c4');
    label(world.screen === 'victory' ? '✦ VICTORY ✦' : `Depth ${run.depth} lit!`, cx, 282, 44, GOLD, 'Georgia, serif', 'bold');
    label(heading, cx, 318, 18, INK_DIM, 'Georgia, serif', 'italic');
    summaryRow('Time', `${formatTime(run.time)}  (par ${formatTime(run.par)})`, 368);
    summaryRow('Moves', String(run.moves), 406);
    summaryRow('Time bonus', `+${run.timeBonus}`, 444);
    summaryRow('Heart bonus', `+${run.heartBonus}`, 482);
    summaryRow('Score', String(world.score), 520);
    drawButtons(world, world.screen);
  }

  function summaryRow(name, value, y) {
    label(name, 300, y, 20, INK_DIM, 'system-ui, sans-serif', 'normal', 'left');
    label(value, 576, y, 21, INK, 'Georgia, serif', 'bold', 'right');
  }

  function drawGameOver(world) {
    dimWorld(0.68);
    panelCard(238, 170, 400, 450);
    const cx = PANEL_X / 2;
    label('The lantern gutters out', cx, 268, 40, '#ff9aa5', 'Georgia, serif', 'bold');
    label(`The wraiths keep depth ${world.depth}.`, cx, 310, 20, INK, 'Georgia, serif', 'italic');
    summaryRow('Depth reached', String(world.depth), 378);
    summaryRow('Total time', formatTime(world.totalTime), 416);
    summaryRow('Total moves', String(world.totalMoves), 454);
    summaryRow('Score', String(world.score), 492);
    drawButtons(world, 'gameOver');
  }

  function drawPaused(world) {
    dimWorld(0.62);
    const cx = PANEL_X / 2;
    label('Paused', cx, 300, 56, GOLD, 'Georgia, serif', 'bold');
    label(`Depth ${world.depth} · ${formatTime(world.levelTime)} · ${world.levelMoves} moves`, cx, 348, 20, INK);
    drawButtons(world, 'paused');
  }

  function drawHelp(world) {
    dimWorld(0.72);
    panelCard(168, 120, 540, 560);
    const cx = PANEL_X / 2;
    label('How to play', cx, 182, 40, GOLD, 'Georgia, serif', 'bold');
    const lines = [
      ['Goal', 'Gather 3 moon shards, then reach the moon gate.'],
      ['Move', 'WASD / arrow keys, or click a corridor to walk there.'],
      ['Dash', 'Hold Shift — fast, but stamina drains.'],
      ['Flare', 'Space — stuns wraiths and inks the map around you.'],
      ['Wraiths', 'They hunt by corridor. A touch costs a heart.'],
      ['Map', 'Corridors ink in as you explore them.'],
      ['Score', 'Beat par, keep hearts, descend through 8 depths.'],
      ['Pause', 'P or Esc.  Restart depth: R.'],
    ];
    lines.forEach(([name, text], i) => {
      const y = 238 + i * 46;
      label(name, 216, y, 19, GOLD, 'system-ui, sans-serif', 'bold', 'left');
      label(text, 330, y, 18.5, INK, 'system-ui, sans-serif', 'normal', 'left');
    });
    label('Press H or click anywhere to return', cx, 640, 17, INK_DIM);
  }

  function panelCard(x, y, w, h) {
    ctx.fillStyle = 'rgba(10,30,30,0.94)';
    roundRect(x, y, w, h, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,138,0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawButtons(world, screen) {
    for (const b of buttonRects(screen)) {
      const hover = world.hoverButton === b.id;
      ctx.fillStyle = hover ? '#2a7d74' : '#1a5c55';
      roundRect(b.x, b.y, b.w, b.h, 16);
      ctx.fill();
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = hover ? 3 : 2;
      ctx.stroke();
      label(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, 24, '#fff6da', 'Georgia, serif', 'bold');
    }
  }

  // ---- particles & small helpers -------------------------------------------

  function drainEvents(world) {
    for (const event of world.events) {
      if (event.type === 'shard') burst(event.x, event.y, '#8fe8ff', 26, 2.6);
      if (event.type === 'flare') burst(event.x, event.y, '#ffd98a', 40, 4.2);
      if (event.type === 'hurt') burst(event.x, event.y, '#ff6b7a', 22, 2.8);
      if (event.type === 'gate') burst(event.x, event.y, '#bdf3ff', 70, 4.6);
      if (event.type === 'step' && event.dashing) burst(event.x, event.y, '#ffd98a', 2, 0.7);
    }
    world.events.length = 0;
  }

  function burst(cellX, cellY, colour, count, power) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.4 + Math.random()) * power;
      particles.push({
        x: cellX, y: cellY,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 0.7,
        life: 0.55 + Math.random() * 0.6, age: 0, colour,
        size: 2 + Math.random() * 3.4,
      });
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 2.2 * dt;
      if (p.age >= p.life) particles.splice(i, 1);
    }
  }

  function drawParticles(cam) {
    for (const p of particles) {
      const { x, y } = cellCentre(p.x, p.y, cam);
      ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc(x, y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawCrescent(x, y, radius, colour) {
    // A true crescent path (outer arc, inner arc back) so it composites
    // cleanly over any backdrop without punching through the canvas.
    ctx.save();
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x, y, radius, Math.PI * 0.32, Math.PI * 1.68, false);
    ctx.arc(x + radius * 0.52, y - radius * 0.1, radius * 0.8, Math.PI * 1.52, Math.PI * 0.48, true);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function label(text, x, y, size, colour, family = 'system-ui, sans-serif', weight = 'normal', align = 'center') {
    ctx.fillStyle = colour;
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  return { draw };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
