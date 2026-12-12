// Keyboard and mouse intentions for Lanterndeep. Input never moves the
// keeper itself: it records which direction is held, where a click wants
// to walk, and which menu button is under the cursor; the world decides.

const KEY_DIRECTIONS = {
  ArrowUp: 'north', KeyW: 'north',
  ArrowRight: 'east', KeyD: 'east',
  ArrowDown: 'south', KeyS: 'south',
  ArrowLeft: 'west', KeyA: 'west',
};

/**
 * Wire listeners on window/canvas. Handlers receive semantic actions:
 * direction(name|null), walkTo(cellX, cellY), flare, pause, help, restart,
 * mute, button(id), hover(id|null). `cellAt(px, py)` maps canvas pixels to
 * a maze cell (or null outside the play view), supplied by the shell.
 */
export function createInput(canvas, handlers, cellAt) {
  const held = [];
  let dash = false;

  function currentDirection() {
    return held.length ? held[held.length - 1] : null;
  }

  window.addEventListener('keydown', (event) => {
    handlers.unlockAudio();
    const dir = KEY_DIRECTIONS[event.code];
    if (dir) {
      event.preventDefault();
      if (!held.includes(dir)) held.push(dir);
      handlers.direction(currentDirection());
      return;
    }
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') dash = true;
    if (event.code === 'Space') {
      event.preventDefault();
      handlers.flare();
    }
    if (event.code === 'KeyP' || event.code === 'Escape') handlers.pause();
    if (event.code === 'KeyH') handlers.help();
    if (event.code === 'KeyR') handlers.restart();
    if (event.code === 'KeyM') handlers.mute();
    if (event.code === 'Enter') handlers.confirm();
  });

  window.addEventListener('keyup', (event) => {
    const dir = KEY_DIRECTIONS[event.code];
    if (dir) {
      const i = held.indexOf(dir);
      if (i >= 0) held.splice(i, 1);
      handlers.direction(currentDirection());
    }
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') dash = false;
  });

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  canvas.addEventListener('pointerdown', (event) => {
    handlers.unlockAudio();
    const point = canvasPoint(event);
    const button = handlers.buttonAt(point.x, point.y);
    if (button) {
      handlers.button(button);
      return;
    }
    const cell = cellAt(point.x, point.y);
    if (cell) handlers.walkTo(cell.x, cell.y);
    else handlers.dismissHelp();
  });

  canvas.addEventListener('pointermove', (event) => {
    const point = canvasPoint(event);
    handlers.hover(handlers.buttonAt(point.x, point.y));
  });

  return {
    get dash() {
      return dash;
    },
    releaseAll() {
      held.length = 0;
      dash = false;
      handlers.direction(null);
    },
  };
}
