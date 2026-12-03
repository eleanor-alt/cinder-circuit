// Keyboard and mouse: the only controls the game needs. Arrow keys or WASD
// drive, Space or a click confirms, P pauses, M mutes, R restarts, and 1-3
// pick a car on the title screen. Held keys are read every frame; one-shot
// actions (confirm, pause, ...) are queued and taken once.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;

const KEY_ACTIONS = {
  Space: ACTION_CONFIRM,
  Enter: ACTION_CONFIRM,
  KeyP: ACTION_PAUSE,
  Escape: ACTION_PAUSE,
  KeyR: ACTION_RESTART,
  KeyM: ACTION_MUTE,
};

/** Start listening on `element` (the canvas) and the window. */
export function createInput(element) {
  const keys = new Set();
  let actions = 0;
  let mouse = { x: 0, y: 0, clicked: false };

  function onKeyDown(event) {
    if (event.repeat) return;
    keys.add(event.code);
    const action = KEY_ACTIONS[event.code];
    if (action !== undefined) {
      actions |= action;
      event.preventDefault();
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onMouseMove(event) {
    const rect = element.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * element.width;
    mouse.y = ((event.clientY - rect.top) / rect.height) * element.height;
  }

  function onMouseDown(event) {
    onMouseMove(event);
    mouse.clicked = true;
    actions |= ACTION_CONFIRM;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  element.addEventListener('mousemove', onMouseMove);
  element.addEventListener('mousedown', onMouseDown);

  function held(code) {
    return keys.has(code);
  }

  return {
    /** Driving controls for this frame: throttle, brake and steer, each -1..1. */
    driving() {
      const throttle = held('ArrowUp') || held('KeyW') ? 1 : 0;
      const brake = held('ArrowDown') || held('KeyS') ? 1 : 0;
      const left = held('ArrowLeft') || held('KeyA') ? 1 : 0;
      const right = held('ArrowRight') || held('KeyD') ? 1 : 0;
      return { throttle, brake, steer: right - left };
    },
    /** The car the title screen's number keys (1-3) just picked, or null. */
    pickedCar() {
      for (let index = 0; index < 3; index += 1) {
        if (held(`Digit${index + 1}`) || held(`Numpad${index + 1}`)) return index;
      }
      return null;
    },
    /** One-shot actions since the last take, then cleared. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The mouse position in canvas pixels, and whether it just clicked. */
    takeMouse() {
      const taken = mouse;
      mouse = { x: taken.x, y: taken.y, clicked: false };
      return taken;
    },
  };
}
