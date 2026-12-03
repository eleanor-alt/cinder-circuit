// The staged scenes behind ?shot=start|play|end. Each one plays the real
// rules forward from a fresh race for a fixed amount of game time, steered by
// an autopilot that drives the player's car the way a careful player would:
// brake for the bend ahead, hold the racing line, never cut the grass. The
// frame is therefore what a real game really looks like, and the same seed
// always gives the same frame.
//
// start: the title screen, cars on the grid behind the lamps.
// play:  mid-race, lap 2, the field still bunched after the first lap.
// end:   the results screen after a full three-lap race.

import { STEP } from './config.js';
import { cornerSpeedAt, driveRival } from './car.js';
import {
  PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING, PHASE_TITLE,
  startCountdown, stepRace,
} from './race.js';

const SAMPLE = STEP;
const PLAY_SECONDS = 48;
const END_LIMIT_SECONDS = 600;

/**
 * Drive the player's car like a careful player: aim at the racing line a
 * little way ahead, brake when the bend ahead wants less speed than the car
 * carries, and never steer across the grass to cut a corner.
 */
export function autopilot(race) {
  const player = race.cars[race.playerIndex];
  const rival = driveRival(player, 0, SAMPLE);
  // The rival driver aims at its own line offset; the player instead holds
  // the racing line itself, so rebuild the steering from the track.
  const targetSpeed = cornerSpeedAt(player.sample, player.def);
  const throttle = player.speed < targetSpeed ? 1 : 0;
  const brake = player.speed > targetSpeed + 30 ? 0.9 : 0;
  return { throttle, brake, steer: rival.steer };
}

/**
 * Stage `name` in `race` and return the phase to draw. The race is reset
 * first; the play and end scenes then run forward under the autopilot.
 */
export function stageShot(name, race) {
  if (name !== 'play' && name !== 'end') {
    race.phase = PHASE_TITLE;
    return { phase: PHASE_TITLE };
  }

  startCountdown(race);
  // Run the countdown through without drawing it.
  while (race.phase === PHASE_COUNTDOWN) {
    stepRace(race, { throttle: 0, brake: 0, steer: 0 }, SAMPLE);
  }

  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  const steps = Math.floor(limit / SAMPLE);
  for (let index = 0; index < steps; index += 1) {
    if (race.phase !== PHASE_RACING) break;
    stepRace(race, autopilot(race), SAMPLE);
  }
  return { phase: race.phase === PHASE_FINISHED ? PHASE_FINISHED : PHASE_RACING };
}

/** The scenes the kit's shots.json asks for, in order. */
export const SHOT_NAMES = ['start', 'play', 'end'];
