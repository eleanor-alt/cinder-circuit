// Cinder Circuit — every number that shapes the game lives here, so tuning the
// race means editing this file and nowhere else. Distances are world pixels,
// speeds are world pixels per second, angles are radians.

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;

// Fixed-step physics: the world advances in 1/60 s slices.
export const STEP = 1 / 60;

// A race is this many laps of the circuit.
export const RACE_LAPS = 3;

// The circuit's centreline, as control points for a closed Catmull-Rom loop.
// y grows downwards. The start/finish straight runs along the bottom, then a
// tight right-hand hairpin ("Cinder Hairpin"), a flick through the Ember
// Esses, and a long sweeping left carousel ("Sunset Carousel") back home.
export const TRACK_POINTS = [
  [300, 1400], [760, 1430], [1240, 1410], [1680, 1360],
  [2030, 1290], [2260, 1080], [2280, 800], [2100, 600],
  [1820, 560], [1580, 700], [1380, 560], [1080, 430],
  [720, 430], [460, 520], [320, 760], [280, 1080],
];
export const TRACK_WIDTH = 116;
export const TRACK_SAMPLES_PER_SEGMENT = 24;

// The four cars of the field. Each one is a different silhouette with its own
// handling: top speed, acceleration, grip and braking. The player picks one
// of the first three on the title screen; the rivals take the rest.
export const CARS = [
  {
    id: 'vela', name: 'Vela', tagline: 'Fast, loose, fearless',
    color: '#ff5a3c', dark: '#a92c16', number: 7,
    topSpeed: 640, accel: 430, brake: 760, grip: 2.4, steer: 2.55,
    shape: 'wedge',
  },
  {
    id: 'kestrel', name: 'Kestrel', tagline: 'Balanced all-rounder',
    color: '#ffc233', dark: '#a87a08', number: 12,
    topSpeed: 590, accel: 480, brake: 820, grip: 3.4, steer: 2.9,
    shape: 'hatch',
  },
  {
    id: 'mammoth', name: 'Mammoth', tagline: 'Grips like glue',
    color: '#3fa7ff', dark: '#155a9e', number: 23,
    topSpeed: 545, accel: 520, brake: 900, grip: 4.6, steer: 3.15,
    shape: 'longtail',
  },
  {
    id: 'wisp', name: 'Wisp', tagline: 'Featherweight flyer',
    color: '#b46bff', dark: '#6d28b8', number: 44,
    topSpeed: 615, accel: 460, brake: 780, grip: 2.9, steer: 2.75,
    shape: 'openwheel',
  },
];

// Rivals always fill the grid: the player takes one car, the other three race.
export const RIVAL_IDS = ['vela', 'kestrel', 'mammoth', 'wisp'];

// Off the asphalt the car loses drive and slides: the price of missing a
// braking point.
export const OFFTRACK_TOP_SPEED = 250;
export const OFFTRACK_ACCEL = 170;
export const OFFTRACK_GRIP = 1.1;

// A nudge between cars costs a little speed and pushes both apart.
export const CAR_RADIUS = 20;
export const COLLISION_SLOWDOWN = 0.82;

// The countdown lights, in seconds per lamp.
export const COUNTDOWN_STEP = 0.8;

// How far ahead, in track metres, a rival looks for its next steering target.
export const AI_LOOKAHEAD_MIN = 90;
export const AI_LOOKAHEAD_PER_SPEED = 0.28;

// A rival far behind the player gets a little extra pace, and one far ahead
// eases off, so the field stays close for a whole race.
export const RUBBER_BAND_MAX = 46;

// Skid marks and dust fade away; the cap keeps the arrays small.
export const MAX_SKIDS = 700;
export const MAX_PARTICLES = 240;

// The best lap is remembered between visits.
export const BEST_LAP_KEY = 'cinder-circuit-best-lap-ms';

// Colours of the dusk desert the circuit sits in.
export const GROUND = {
  sandLight: '#e8a35c',
  sand: '#d98d43',
  sandDark: '#c47a33',
  scrub: '#8a6d2f',
  rock: '#7d5a34',
};
export const ASPHALT = '#3a3a40';
export const ASPHALT_EDGE = '#f2ede2';
export const CURB_RED = '#d23b2e';
export const CURB_WHITE = '#f5f1e6';
