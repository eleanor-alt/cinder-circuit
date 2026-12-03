// A tiny seeded random generator (mulberry32) so a ?seed= run always deals the
// same race: the same rivals, the same dust, the same screenshots.
export function createRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number in [min, max) from `random`. */
export function range(random, min, max) {
  return min + random() * (max - min);
}

/** Pick one element of `items` from `random`. */
export function pick(random, items) {
  return items[Math.floor(random() * items.length)];
}
