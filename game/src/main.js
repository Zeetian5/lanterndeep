// Lanterndeep's shell: owns the canvas, the clock and the screens, and
// wires input intentions and sound cues to the world. The rules live in
// world.js, the drawing in render.js; this file only conducts.

import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { VIEW_H, VIEW_W, buttonRects, cellAtPoint, createRenderer } from './render.js';
import { stageShot } from './shots.js';
import {
  createWorld, flare, nextDepth, setDirection, startLevel, startRun, updateWorld, walkTo,
} from './world.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const status = document.getElementById('status');

const world = createWorld();
const renderer = createRenderer(canvas);
const audio = createAudio();
world.helpOpen = false;
world.hoverButton = null;

// Screenshot staging (?shot=cover|flare|title|gate): play the scripted
// scene, then hold it still so the maker's screenshot is that exact frame.
const shotName = new URLSearchParams(location.search).get('shot');
if (shotName) {
  stageShot(shotName, world);
  renderer.draw(world, 0);
}

function announce(text) {
  if (status) status.textContent = text;
}

function pressButton(id) {
  audio.unlock();
  audio.click();
  if (id === 'play' || id === 'again') {
    startRun(world);
    announce('Depth 1. Gather three moon shards to open the moon gate.');
  } else if (id === 'next') {
    nextDepth(world);
    announce(`Depth ${world.depth}. Gather three moon shards.`);
  } else if (id === 'help') {
    world.helpOpen = true;
  } else if (id === 'resume') {
    world.screen = 'playing';
  } else if (id === 'restart') {
    startLevel(world, world.depth);
    world.screen = 'playing';
  } else if (id === 'title') {
    world.screen = 'title';
  }
}

const input = createInput(canvas, {
  unlockAudio: () => audio.unlock(),
  direction: (name) => {
    if (world.screen === 'playing') setDirection(world, name);
  },
  walkTo: (x, y) => {
    if (world.screen === 'playing') walkTo(world, x, y);
  },
  flare: () => {
    if (flare(world)) audio.flare();
  },
  pause: () => {
    if (world.screen === 'playing') world.screen = 'paused';
    else if (world.screen === 'paused') world.screen = 'playing';
    world.helpOpen = false;
  },
  help: () => {
    world.helpOpen = !world.helpOpen;
  },
  dismissHelp: () => {
    world.helpOpen = false;
  },
  restart: () => {
    if (world.screen === 'playing' || world.screen === 'paused') {
      startLevel(world, world.depth);
      world.screen = 'playing';
    }
  },
  mute: () => announce(audio.toggleMute() ? 'Sound off' : 'Sound on'),
  confirm: () => {
    const buttons = buttonRects(world.screen);
    if (buttons.length) pressButton(buttons[0].id);
  },
  buttonAt: (x, y) => {
    if (world.helpOpen) return null;
    const hit = buttonRects(world.screen).find(
      (b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h,
    );
    return hit ? hit.id : null;
  },
  button: pressButton,
  hover: (id) => {
    world.hoverButton = id;
    canvas.style.cursor = id ? 'pointer' : 'default';
  },
}, (px, py) => cellAtPoint(world, px, py));

/** Sound cues ride the same event stream the renderer drains for sparks. */
function playEventSounds(events) {
  for (const event of events) {
    if (event.type === 'step') audio.step(event.dashing);
    else if (event.type === 'shard') audio.shard();
    else if (event.type === 'hurt') audio.hurt();
    else if (event.type === 'gate') audio.gate();
    else if (event.type === 'gameOver') audio.gameOver();
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shotName) {
    const before = world.screen;
    updateWorld(world, dt, { dash: input.dash });
    playEventSounds(world.events);
    if (world.screen !== before) {
      announce(
        world.screen === 'levelComplete' ? `Depth ${world.depth} lit.`
          : world.screen === 'gameOver' ? 'The lantern gutters out.'
            : world.screen === 'victory' ? 'Victory. Eight depths lit.'
              : '',
      );
    }
  }
  renderer.draw(world, shotName ? 0 : dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
