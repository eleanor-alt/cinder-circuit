// The race itself: the grid, the countdown lights, the laps, the positions
// and the clock. The cars live in car.js; this file decides what a lap means
// and when the race is over.
//
// A lap counts when a car crosses the start line having passed the far side
// of the circuit first, so cutting across the infield can never fake one.
// Positions come from total race distance: laps completed times the lap
// length plus distance around the current lap.

import {
  CARS, COUNTDOWN_STEP, MAX_PARTICLES, MAX_SKIDS, RACE_LAPS,
} from './config.js';
import { createCar, driveRival, separateCars, stepCar } from './car.js';
import {
  SAMPLE_COUNT, TRACK_LENGTH, headingAt, pointAt, sAt,
} from './track.js';

export const PHASE_TITLE = 'title';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

/** Grid slots, in track samples behind the start line, staggered two by two. */
const GRID_SAMPLES_BEHIND = [10, 10, 26, 26];
const GRID_LATERAL = [-26, 26, -26, 26];

/** Format a millisecond time as M:SS.mmm. */
export function formatTime(milliseconds) {
  if (milliseconds === null || milliseconds === undefined) return '--:--.---';
  const total = Math.max(0, Math.round(milliseconds));
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** A race that has not started yet: the player picks a car on the title screen. */
export function createRace(random, playerCarId) {
  const playerDef = CARS.find((car) => car.id === playerCarId) ?? CARS[1];
  const rivalDefs = CARS.filter((car) => car.id !== playerDef.id);
  // Shuffle the rivals so the grid order is never the same twice.
  for (let i = rivalDefs.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [rivalDefs[i], rivalDefs[j]] = [rivalDefs[j], rivalDefs[i]];
  }

  const cars = [];
  const startSample = 0;
  const defs = [playerDef, ...rivalDefs];
  for (let slot = 0; slot < defs.length; slot += 1) {
    const gridIndex = (startSample - GRID_SAMPLES_BEHIND[slot] + SAMPLE_COUNT) % SAMPLE_COUNT;
    const lateral = GRID_LATERAL[slot];
    const car = createCar(defs[slot], gridIndex, lateral);
    car.lapStartDistance = sAt(gridIndex);
    cars.push(car);
  }

  return {
    phase: PHASE_TITLE,
    cars,
    playerIndex: 0,
    playerDef,
    countdown: 0,
    countdownLamp: 0,
    raceTime: 0,
    lapStartTime: 0,
    lapTimes: [],
    bestLap: null,
    positions: [0, 1, 2, 3],
    results: null,
    skids: [],
    particles: [],
    // The player's last lap distance, for spotting the start-line crossing.
    previousDistance: cars[0].lapDistance,
    message: '',
    messageTime: 0,
  };
}

/** Total race distance of a car, for positions: laps plus lap distance. */
export function totalProgress(car) {
  return car.lap * TRACK_LENGTH + car.lapDistance;
}

/** The player's car. */
export function playerCar(race) {
  return race.cars[race.playerIndex];
}

/** A one-line notice shown over the track for a few seconds. */
export function announce(race, message) {
  race.message = message;
  race.messageTime = 3;
}

/** Leave the title screen: line the cars up and light the countdown. */
export function startCountdown(race) {
  for (const car of race.cars) {
    car.speed = 0;
    car.vx = 0;
    car.vy = 0;
    car.lap = 0;
    car.finished = false;
    car.finishTime = null;
    car.passedHalfway = false;
    car.awaitingStart = true;
  }
  race.phase = PHASE_COUNTDOWN;
  race.countdown = 0;
  race.countdownLamp = 0;
  race.raceTime = 0;
  race.lapStartTime = 0;
  race.lapTimes = [];
  race.bestLap = null;
  race.results = null;
  race.previousDistance = playerCar(race).lapDistance;
}

/** The race is on: green light, clock running. */
function goGreen(race) {
  race.phase = PHASE_RACING;
  race.raceTime = 0;
  race.lapStartTime = 0;
  announce(race, 'GO!');
}

/** Record a finished race: positions and times for the results screen. */
function finishRace(race) {
  race.phase = PHASE_FINISHED;
  const ordered = [...race.cars].sort((a, b) => totalProgress(b) - totalProgress(a));
  race.results = ordered.map((car, place) => ({
    place: place + 1,
    name: car.def.name,
    number: car.def.number,
    color: car.def.color,
    time: car.finishTime,
    lap: car.lap + 1,
    isPlayer: car === playerCar(race),
    bestLap: car === playerCar(race) ? race.bestLap : null,
  }));
}

/** One car crosses the start line: count the lap, or finish the race. */
function crossStartLine(race, car, now) {
  if (!car.passedHalfway) return;
  car.passedHalfway = false;
  car.lap += 1;
  if (car === playerCar(race)) {
    const lapTime = now - race.lapStartTime;
    race.lapTimes.push(lapTime);
    if (race.bestLap === null || lapTime < race.bestLap) race.bestLap = lapTime;
    race.lapStartTime = now;
    if (car.lap >= RACE_LAPS) {
      car.finished = true;
      car.finishTime = now;
    } else {
      announce(race, car.lap === RACE_LAPS - 1 ? 'Final lap!' : `Lap ${car.lap + 1}`);
    }
  } else if (car.lap >= RACE_LAPS) {
    car.finished = true;
    car.finishTime = now;
  }
}

/** Recompute the running order from total race distance. */
function updatePositions(race) {
  race.positions = race.cars
    .map((car, index) => index)
    .sort((a, b) => totalProgress(race.cars[b]) - totalProgress(race.cars[a]));
}

/** Drop a fading skid segment and a puff of dust behind a sliding car. */
function leaveMarks(race, car, beforeX, beforeY) {
  if (car.drifting) {
    race.skids.push({
      x1: beforeX, y1: beforeY, x2: car.x, y2: car.y, alpha: 0.55,
    });
    if (race.skids.length > MAX_SKIDS) race.skids.splice(0, race.skids.length - MAX_SKIDS);
  }
  if (car.offTrack && Math.abs(car.speed) > 120) {
    race.particles.push({
      x: car.x, y: car.y, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60,
      size: 5 + Math.random() * 7, life: 0.7, maxLife: 0.7,
    });
    if (race.particles.length > MAX_PARTICLES) race.particles.splice(0, race.particles.length - MAX_PARTICLES);
  }
}

/**
 * Advance the race by `dt` seconds. `controls` drives the player's car;
 * rivals drive themselves. During the countdown the cars hold still.
 */
export function stepRace(race, controls, dt) {
  if (race.phase === PHASE_COUNTDOWN) {
    race.countdown += dt;
    const lamp = Math.min(3, Math.floor(race.countdown / COUNTDOWN_STEP));
    race.countdownLamp = lamp;
    if (race.countdown >= COUNTDOWN_STEP * 4) goGreen(race);
    return;
  }
  if (race.phase !== PHASE_RACING) return;

  race.raceTime += dt;
  if (race.messageTime > 0) race.messageTime -= dt;

  const player = playerCar(race);
  const playerProgress = totalProgress(player);

  for (let index = 0; index < race.cars.length; index += 1) {
    const car = race.cars[index];
    if (car.finished) continue;
    const beforeX = car.x;
    const beforeY = car.y;
    const previous = car.lapDistance;
    const drive = index === race.playerIndex
      ? controls
      : driveRival(car, playerProgress, dt);
    // A finished player coasts; a lapped rival keeps racing to the flag.
    stepCar(car, drive, dt);
    leaveMarks(race, car, beforeX, beforeY);
    // The far side of the lap arms the start-line crossing: only a forward
    // pass through the halfway mark arms it, so the grid's position behind
    // the line never counts as a lap.
    if (previous < TRACK_LENGTH * 0.55 && car.lapDistance >= TRACK_LENGTH * 0.55) {
      car.passedHalfway = true;
    }
    // Crossing the line means the lap distance wrapped from high to low.
    if (previous > TRACK_LENGTH * 0.75 && car.lapDistance < TRACK_LENGTH * 0.25) {
      if (car.awaitingStart) {
        // The first crossing only begins lap 1: restart the lap clock here.
        car.awaitingStart = false;
        if (car === player) race.lapStartTime = race.raceTime * 1000;
      } else {
        crossStartLine(race, car, race.raceTime * 1000);
      }
    }
  }

  // Cars bump each other instead of driving through.
  for (let a = 0; a < race.cars.length; a += 1) {
    for (let b = a + 1; b < race.cars.length; b += 1) {
      separateCars(race.cars[a], race.cars[b]);
    }
  }

  // Skid marks and dust fade.
  for (const skid of race.skids) skid.alpha -= dt * 0.08;
  race.skids = race.skids.filter((skid) => skid.alpha > 0.02);
  for (const particle of race.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.life -= dt;
  }
  race.particles = race.particles.filter((particle) => particle.life > 0);

  updatePositions(race);

  // The race ends when the player takes the flag; rivals behind keep their
  // places from the distance they had covered.
  if (player.finished) {
    for (const car of race.cars) {
      if (!car.finished) {
        car.finished = true;
        car.finishTime = null;
      }
    }
    finishRace(race);
  }
}

/** The player's current lap, 1-based, capped at the race length. */
export function playerLap(race) {
  return Math.min(playerCar(race).lap + 1, RACE_LAPS);
}

/** The player's position, 1-based. */
export function playerPosition(race) {
  return race.positions.indexOf(race.playerIndex) + 1;
}

/** The grid's starting point and heading, for the camera on the title screen. */
export function gridSpot() {
  return { x: pointAt(0)[0], y: pointAt(0)[1], angle: headingAt(0) };
}
