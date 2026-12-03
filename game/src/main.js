// Boot and the one loop: input is read every frame, the race advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four phases: title,
// countdown, racing and finished, plus a pause that freezes the race.
//
// ?seed=N fixes the rivals' grid order. ?shot=start|play|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.

import { BEST_LAP_KEY, CARS, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING, PHASE_TITLE,
  createRace, playerCar, startCountdown, stepRace,
} from './race.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { carCardRects, createRenderer } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const audio = createAudio();

/** The player's car choice, remembered between visits. */
function readCarChoice() {
  try {
    const saved = window.localStorage.getItem('cinder-circuit-car');
    if (saved !== null && CARS.some((car) => car.id === saved)) return saved;
  } catch {
    // Storage can be off: the default car is used instead.
  }
  return 'kestrel';
}

function saveCarChoice(id) {
  try {
    window.localStorage.setItem('cinder-circuit-car', id);
  } catch {
    // Storage can be off: the choice then lasts this visit only.
  }
}

function readBestLap() {
  try {
    const saved = Number.parseInt(window.localStorage.getItem(BEST_LAP_KEY) ?? '', 10);
    return Number.isInteger(saved) && saved > 0 ? saved : null;
  } catch {
    return null;
  }
}

function saveBestLap(milliseconds) {
  try {
    const previous = readBestLap();
    if (previous === null || milliseconds < previous) {
      window.localStorage.setItem(BEST_LAP_KEY, String(Math.round(milliseconds)));
    }
  } catch {
    // Storage can be off: the best lap then lasts this visit only.
  }
}

let race = createRace(createRandom(seed), readCarChoice());
let bestLap = readBestLap();
race.paused = false;

function runShot(name) {
  const scene = stageShot(name, race);
  let painted = 0;
  function paint() {
    const renderer = createRenderer(canvas);
    renderer.draw(race, bestLap);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  const renderer = createRenderer(canvas);
  let accumulator = 0;
  let last = performance.now();
  let lastLamp = 0;

  function announce(message) {
    status.textContent = message;
  }

  /** Back to the title screen with a fresh grid and the same car choice. */
  function backToTitle() {
    race = createRace(createRandom(Math.floor(Math.random() * 4294967296)), race.playerDef.id);
    race.paused = false;
    announce('Cinder Circuit. Pick a car, then press Space to race.');
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (race.phase === PHASE_TITLE) {
      const picked = input.pickedCar();
      if (picked !== null) {
        const car = CARS[picked];
        race.playerDef = car;
        saveCarChoice(car.id);
        race = createRace(createRandom(Math.floor(Math.random() * 4294967296)), car.id);
        race.paused = false;
      }
      const mouse = input.takeMouse();
      if (mouse.clicked) {
        for (const card of carCardRects()) {
          if (mouse.x >= card.x && mouse.x <= card.x + card.width && mouse.y >= card.y && mouse.y <= card.y + card.height) {
            race.playerDef = card.car;
            saveCarChoice(card.car.id);
            race = createRace(createRandom(Math.floor(Math.random() * 4294967296)), card.car.id);
            race.paused = false;
            break;
          }
        }
      }
      if (actions & ACTION_CONFIRM) {
        audio.unlock();
        startCountdown(race);
        announce('Lights out soon. Hold Up to accelerate on green.');
      }
      return;
    }
    if (actions & ACTION_RESTART && (race.phase === PHASE_FINISHED || race.phase === PHASE_RACING)) {
      backToTitle();
      return;
    }
    if (actions & ACTION_PAUSE && race.phase === PHASE_RACING) {
      race.paused = !race.paused;
      announce(race.paused ? 'Paused.' : 'Racing.');
    } else if (actions & ACTION_CONFIRM && race.phase === PHASE_RACING && race.paused) {
      race.paused = false;
      announce('Racing.');
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();

    // Countdown beeps: one per lamp, a higher one for green.
    if (race.phase === PHASE_COUNTDOWN && race.countdownLamp !== lastLamp) {
      lastLamp = race.countdownLamp;
      audio.countBeep();
    }

    if (!race.paused) {
      while (accumulator >= STEP) {
        if (race.phase === PHASE_COUNTDOWN || race.phase === PHASE_RACING) {
          stepRace(race, input.driving(), STEP);
        }
        accumulator -= STEP;
        if (race.phase === PHASE_FINISHED) break;
      }
    } else {
      accumulator = 0;
    }

    if (race.phase === PHASE_RACING && race.countdownLamp >= 3 && lastLamp === 3) {
      audio.goBeep();
      lastLamp = 4;
    }
    if (race.phase === PHASE_FINISHED && race.results !== null && !race.fanfarePlayed) {
      race.fanfarePlayed = true;
      audio.fanfare();
      if (race.bestLap !== null) {
        const best = race.bestLap;
        if (bestLap === null || best < bestLap) bestLap = best;
        saveBestLap(best);
      }
    }

    const player = playerCar(race);
    audio.engine(Math.min(1, Math.abs(player.speed) / 620), race.phase === PHASE_RACING && !race.paused);
    renderer.draw(race, bestLap);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && race.phase === PHASE_RACING) {
      race.paused = true;
      announce('Paused.');
    }
  });

  announce('Cinder Circuit. Pick a car, then press Space to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
