// The circuit: a closed Catmull-Rom loop through the config's control points,
// sampled into a dense polyline with a length table, so any point on the
// track can be found by distance along it and any car can be asked how far
// around the lap it is.
//
// Samples are spaced evenly by index, not by distance; `at()` and `sAt()`
// convert between sample index and metres with the cumulative table.

import { TRACK_POINTS, TRACK_SAMPLES_PER_SEGMENT, TRACK_WIDTH } from './config.js';

/** One Catmull-Rom point between p1 and p2, eased by p0 and p3. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Build the sampled centreline and its length table from the control points. */
function buildSamples() {
  const points = [];
  const count = TRACK_POINTS.length;
  for (let i = 0; i < count; i += 1) {
    const p0 = TRACK_POINTS[(i - 1 + count) % count];
    const p1 = TRACK_POINTS[i];
    const p2 = TRACK_POINTS[(i + 1) % count];
    const p3 = TRACK_POINTS[(i + 2) % count];
    for (let step = 0; step < TRACK_SAMPLES_PER_SEGMENT; step += 1) {
      points.push(catmullRom(p0, p1, p2, p3, step / TRACK_SAMPLES_PER_SEGMENT));
    }
  }
  const cumulative = [0];
  for (let i = 1; i <= points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i % points.length];
    cumulative.push(cumulative[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return { points, cumulative, total: cumulative[points.length] };
}

const { points, cumulative, total } = buildSamples();

export const TRACK_LENGTH = total;
export const SAMPLE_COUNT = points.length;
export const SAMPLE_SPACING = total / points.length;

/** Centreline point at sample `index` (wraps around the loop). */
export function pointAt(index) {
  return points[((index % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT];
}

/** Distance along the lap, in metres, of sample `index`. */
export function sAt(index) {
  const wrapped = ((index % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT;
  return cumulative[wrapped];
}

/** Heading of the centreline at sample `index`, in radians. */
export function headingAt(index) {
  const a = pointAt(index - 2);
  const b = pointAt(index + 2);
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

/** Signed curvature at sample `index`: positive bends left, negative right. */
export function curvatureAt(index) {
  const before = headingAt(index - 6);
  const after = headingAt(index + 6);
  let turn = after - before;
  while (turn > Math.PI) turn -= 2 * Math.PI;
  while (turn < -Math.PI) turn += 2 * Math.PI;
  return turn / (12 * SAMPLE_SPACING);
}

/** The racing line's lateral offset at a sample: cut toward the inside of a bend. */
export function racingOffsetAt(index) {
  const curve = curvatureAt(index);
  return Math.max(-TRACK_WIDTH * 0.26, Math.min(TRACK_WIDTH * 0.26, -curve * 2600));
}

/** Unit normal (left side) of the centreline at sample `index`. */
export function normalAt(index) {
  const heading = headingAt(index);
  return [-Math.sin(heading), Math.cos(heading)];
}

/**
 * The sample nearest (x, y), searched in a window around `hint` so a car
 * moving forward never jumps to the far side of the loop. Returns the index,
 * the distance to the centreline, and the lap distance of that sample.
 */
export function nearestSample(x, y, hint) {
  const window = 48;
  let bestIndex = hint;
  let bestDistance = Infinity;
  for (let offset = -window; offset <= window; offset += 1) {
    const index = hint + offset;
    const p = pointAt(index);
    const distance = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  }
  return {
    index: ((bestIndex % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT,
    distance: Math.sqrt(bestDistance),
    s: sAt(bestIndex),
  };
}

/** True when (x, y) is on the asphalt (within half the track width). */
export function onTrack(x, y, hint) {
  return nearestSample(x, y, hint).distance <= TRACK_WIDTH / 2;
}

/** The world-space bounds of the whole circuit, for the camera and minimap. */
export function trackBounds() {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const margin = TRACK_WIDTH;
  return { minX: minX - margin, minY: minY - margin, maxX: maxX + margin, maxY: maxY + margin };
}
