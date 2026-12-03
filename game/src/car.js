// One car on the circuit: its physics, its place on the lap, and — for the
// rivals — the steering that keeps it on the racing line.
//
// The model is arcade, not simulation: speed is a scalar along the heading,
// steering turns the heading faster the slower the car goes, and the velocity
// vector is pulled toward the heading each step. The pull is the grip: strong
// grip means the car goes where it points, weak grip means the tail steps out
// and the car drifts, leaving skid marks behind it.

import {
  CAR_RADIUS, OFFTRACK_ACCEL, OFFTRACK_GRIP, OFFTRACK_TOP_SPEED, TRACK_WIDTH,
} from './config.js';
import {
  AI_LOOKAHEAD_MIN, AI_LOOKAHEAD_PER_SPEED, RUBBER_BAND_MAX,
} from './config.js';
import {
  curvatureAt, headingAt, nearestSample, normalAt, pointAt, racingOffsetAt, sAt, SAMPLE_SPACING, TRACK_LENGTH,
} from './track.js';

/** Keep an angle inside (-PI, PI]. */
export function wrapAngle(angle) {
  while (angle > Math.PI) angle -= 2 * Math.PI;
  while (angle <= -Math.PI) angle += 2 * Math.PI;
  return angle;
}

/** A car fresh on the grid, facing along the track at sample `gridIndex`. */
export function createCar(def, gridIndex, lateral) {
  const point = pointAt(gridIndex);
  const heading = headingAt(gridIndex);
  const normal = normalAt(gridIndex);
  return {
    def,
    x: point[0] + normal[0] * lateral,
    y: point[1] + normal[1] * lateral,
    vx: 0,
    vy: 0,
    angle: heading,
    speed: 0,
    sample: gridIndex,
    lapDistance: sAt(gridIndex),
    lap: 0,
    lapStartDistance: 0,
    finished: false,
    finishTime: null,
    offTrack: false,
    drifting: false,
    lateral,
    // Lap counting needs the car to pass the far side before a wrap counts.
    passedHalfway: false,
    // The first start-line crossing only begins lap 1; it is not a lap.
    awaitingStart: true,
    // AI only: how far this rival sits from the racing line.
    lineOffset: lateral,
    throttle: 0,
    brake: 0,
    steer: 0,
  };
}

/**
 * One physics step for `car`. `controls` is { throttle 0..1, brake 0..1,
 * steer -1..1 }. Returns true while the car is sliding sideways hard enough
 * to leave a mark.
 */
export function stepCar(car, controls, dt) {
  const probe = nearestSample(car.x, car.y, car.sample);
  car.sample = probe.index;
  car.lapDistance = probe.s;
  car.offTrack = probe.distance > TRACK_WIDTH / 2;

  const def = car.def;
  const topSpeed = car.offTrack ? OFFTRACK_TOP_SPEED : def.topSpeed;
  const accel = car.offTrack ? OFFTRACK_ACCEL : def.accel;

  // Steering bites less as speed rises, and not at all when standing still.
  const speedFactor = Math.min(1, Math.abs(car.speed) / 140);
  const steerRate = def.steer * speedFactor * (car.speed < 0 ? -1 : 1);
  car.angle += controls.steer * steerRate * dt;

  // Drive along the heading, brake against it, and cap the speed.
  if (controls.throttle > 0) car.speed += accel * controls.throttle * dt;
  if (controls.brake > 0) {
    car.speed -= def.brake * controls.brake * dt;
    if (car.speed < -120) car.speed = -120;
  }
  // Rolling drag, and a little extra when coasting.
  car.speed -= car.speed * 0.22 * dt;
  if (controls.throttle === 0 && controls.brake === 0) car.speed -= car.speed * 0.35 * dt;
  if (car.speed > topSpeed) car.speed = topSpeed;

  // The velocity chases the heading: grip decides how fast it catches up.
  const grip = car.offTrack ? OFFTRACK_GRIP : def.grip;
  const targetVx = Math.cos(car.angle) * car.speed;
  const targetVy = Math.sin(car.angle) * car.speed;
  const blend = Math.min(1, grip * dt);
  const beforeVx = car.vx;
  const beforeVy = car.vy;
  car.vx += (targetVx - car.vx) * blend;
  car.vy += (targetVy - car.vy) * blend;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // How sideways the car is travelling: the drift that leaves skid marks.
  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  const lateralSpeed = Math.abs(-car.vx * forwardY + car.vy * forwardX);
  car.drifting = lateralSpeed > 150 && Math.abs(car.speed) > 260;
  return car.drifting;
}

/** The speed a rival should carry into the bend ahead of sample `index`. */
export function cornerSpeedAt(index, def) {
  let worst = 0;
  for (let ahead = 0; ahead < 26; ahead += 1) {
    worst = Math.max(worst, Math.abs(curvatureAt(index + ahead)));
  }
  // A straight lets the car run flat out; a hairpin wants about a third of it.
  const corner = 1 / (1 + worst * 5200);
  return def.topSpeed * (0.32 + 0.68 * corner);
}

/**
 * Drive a rival: aim at a point up the racing line, brake for the bend
 * ahead, and ease off or push on so the field stays close to the player.
 * `playerProgress` is the player's total race distance, for rubber-banding.
 */
export function driveRival(car, playerProgress, dt) {
  const lookahead = AI_LOOKAHEAD_MIN + Math.abs(car.speed) * AI_LOOKAHEAD_PER_SPEED;
  const aheadIndex = car.sample + Math.round(lookahead / SAMPLE_SPACING);
  const target = pointAt(aheadIndex);
  const normal = normalAt(aheadIndex);
  const offset = racingOffsetAt(aheadIndex) + car.lineOffset * 0.4;
  const aimX = target[0] + normal[0] * offset;
  const aimY = target[1] + normal[1] * offset;

  const wantAngle = Math.atan2(aimY - car.y, aimX - car.x);
  const turn = wrapAngle(wantAngle - car.angle);
  car.steer = Math.max(-1, Math.min(1, turn * 2.4));

  // Rubber-band: a rival a long way back gets pace, one a long way ahead
  // lifts, so the field never strings out.
  const totalProgress = car.lap * TRACK_LENGTH + car.lapDistance;
  const gap = playerProgress - totalProgress;
  const band = Math.max(-RUBBER_BAND_MAX, Math.min(RUBBER_BAND_MAX, gap * 0.12));

  const targetSpeed = Math.min(cornerSpeedAt(car.sample, car.def) + band, car.def.topSpeed);
  if (car.speed < targetSpeed) {
    car.throttle = 1;
    car.brake = 0;
  } else if (car.speed > targetSpeed + 40) {
    car.throttle = 0;
    car.brake = 0.85;
  } else {
    car.throttle = 0.25;
    car.brake = 0;
  }
  return { throttle: car.throttle, brake: car.brake, steer: car.steer };
}

/** Push two overlapping cars apart and scrub a little of their speed. */
export function separateCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distance = Math.hypot(dx, dy);
  const min = CAR_RADIUS * 2;
  if (distance === 0 || distance >= min) return false;
  const push = (min - distance) / 2;
  const nx = dx / distance;
  const ny = dy / distance;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  a.speed *= 0.94;
  b.speed *= 0.94;
  return true;
}
