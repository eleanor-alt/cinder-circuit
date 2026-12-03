// Everything the eye sees: the dusk desert, the asphalt, the cars, the HUD
// and every screen. One canvas, no images: the track, the cars and the
// scenery are all drawn from the same numbers the physics uses, so what you
// see is what you drive on.
//
// The camera follows the player's car with a little look-ahead and pulls
// back slightly as speed rises, so fast straights show more of the road.

import {
  ASPHALT, ASPHALT_EDGE, CARS, CURB_RED, CURB_WHITE, GROUND, RACE_LAPS,
  TRACK_WIDTH, VIEW_HEIGHT, VIEW_WIDTH,
} from './config.js';
import { createRandom, range } from './random.js';
import {
  SAMPLE_COUNT, curvatureAt, headingAt, normalAt, pointAt,
  trackBounds,
} from './track.js';
import {
  PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING, PHASE_TITLE,
  formatTime, playerLap, playerPosition,
} from './race.js';

const MINIMAP_WIDTH = 210;
const MINIMAP_HEIGHT = 150;
const MINIMAP_MARGIN = 18;

// Scrub and rocks scattered once, deterministically, so the desert never
// shifts between visits.
const scenery = (() => {
  const random = createRandom(20261202);
  const bounds = trackBounds();
  const items = [];
  for (let i = 0; i < 420; i += 1) {
    items.push({
      x: range(random, bounds.minX, bounds.maxX),
      y: range(random, bounds.minY, bounds.maxY),
      size: range(random, 2, 6),
      kind: random() < 0.75 ? 'scrub' : 'rock',
    });
  }
  return items;
})();

/** Pixels per second shown as km/h on the speedometer. */
function kmh(speed) {
  return Math.round(Math.abs(speed) * 0.45);
}

/** The three car cards on the title screen, for clicks and drawing alike. */
export function carCardRects() {
  const width = 300;
  const height = 210;
  const gap = 36;
  const total = width * 3 + gap * 2;
  const top = 400;
  const left = (VIEW_WIDTH - total) / 2;
  return CARS.slice(0, 3).map((car, index) => ({
    car,
    x: left + index * (width + gap),
    y: top,
    width,
    height,
  }));
}

/** A dark rounded panel, the HUD's workhorse. */
function panel(ctx, x, y, width, height, alpha = 0.72) {
  ctx.save();
  ctx.fillStyle = `rgba(16, 12, 10, ${alpha})`;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 12);
  ctx.fill();
  ctx.restore();
}

/** Text with a soft shadow so it reads over the desert and the asphalt. */
function text(ctx, value, x, y, size, color, align = 'left', weight = 700) {
  ctx.save();
  ctx.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillText(value, x + 2, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
  ctx.restore();
}

/** The desert floor: a warm gradient, scrub, rocks and long dusk shadows. */
function drawGround(ctx, camera) {
  const gradient = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
  gradient.addColorStop(0, GROUND.sandLight);
  gradient.addColorStop(0.55, GROUND.sand);
  gradient.addColorStop(1, GROUND.sandDark);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  ctx.save();
  ctx.translate(-camera.x, -camera.y);
  ctx.scale(camera.zoom, camera.zoom);
  for (const item of scenery) {
    if (item.kind === 'scrub') {
      ctx.fillStyle = GROUND.scrub;
      ctx.beginPath();
      ctx.arc(item.x, item.y, item.size, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = GROUND.rock;
      ctx.beginPath();
      ctx.arc(item.x, item.y, item.size * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** The asphalt ribbon, its edge lines, corner curbs and the chequered line. */
function drawTrack(ctx, camera) {
  ctx.save();
  ctx.translate(-camera.x, -camera.y);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // The ribbon itself.
  ctx.beginPath();
  for (let i = 0; i <= SAMPLE_COUNT; i += 1) {
    const [x, y] = pointAt(i);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = ASPHALT;
  ctx.lineWidth = TRACK_WIDTH;
  ctx.stroke();

  // Red and white curbs where the track bends hard.
  for (let i = 0; i < SAMPLE_COUNT; i += 6) {
    if (Math.abs(curvatureAt(i)) < 0.00045) continue;
    const [x, y] = pointAt(i);
    const normal = normalAt(i);
    const side = curvatureAt(i) > 0 ? -1 : 1;
    const edge = TRACK_WIDTH / 2 + 7;
    ctx.fillStyle = Math.floor(i / 6) % 2 === 0 ? CURB_RED : CURB_WHITE;
    ctx.beginPath();
    ctx.arc(x + normal[0] * side * edge, y + normal[1] * side * edge, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // White edge lines and a dashed centre line.
  ctx.beginPath();
  for (let i = 0; i <= SAMPLE_COUNT; i += 1) {
    const [x, y] = pointAt(i);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = ASPHALT_EDGE;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.save();
  ctx.setLineDash([26, 34]);
  ctx.beginPath();
  for (let i = 0; i <= SAMPLE_COUNT; i += 1) {
    const [x, y] = pointAt(i);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = 'rgba(242, 237, 226, 0.5)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // The chequered start/finish line across the straight.
  const start = pointAt(0);
  const normal = normalAt(0);
  const heading = headingAt(0);
  ctx.save();
  ctx.translate(start[0], start[1]);
  ctx.rotate(heading);
  const rows = 2;
  const cols = 8;
  const cell = TRACK_WIDTH / cols;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#111111' : '#f5f1e6';
      ctx.fillRect(-7 + row * 7, -TRACK_WIDTH / 2 + col * cell, 7, cell);
    }
  }
  ctx.restore();

  ctx.restore();
}

/** Skid marks and dust puffs left behind by the cars. */
function drawMarks(ctx, race, camera) {
  ctx.save();
  ctx.translate(-camera.x, -camera.y);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.lineCap = 'round';
  for (const skid of race.skids) {
    ctx.strokeStyle = `rgba(20, 16, 14, ${skid.alpha})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(skid.x1, skid.y1);
    ctx.lineTo(skid.x2, skid.y2);
    ctx.stroke();
  }
  for (const particle of race.particles) {
    const fade = particle.life / particle.maxLife;
    ctx.fillStyle = `rgba(214, 178, 128, ${0.55 * fade})`;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size * (1.6 - fade * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** One car, drawn from above: body, glass, wheels and its number. */
export function drawCar(ctx, car) {
  const def = car.def;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  ctx.scale(1, 1);

  // Shadow on the ground.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.ellipse(3, 4, 24, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  // Wheels: four dark blocks, splayed out on the open-wheeler.
  const wheelOut = def.shape === 'openwheel' ? 15 : 11;
  const wheelFront = def.shape === 'longtail' ? 15 : 13;
  ctx.fillStyle = '#16130f';
  for (const [wx, wy] of [[wheelFront, -wheelOut], [wheelFront, wheelOut], [-wheelFront, -wheelOut], [-wheelFront, wheelOut]]) {
    ctx.fillRect(wx - 6, wy - 4, 12, 8);
  }

  // The body: each shape reads differently from above.
  ctx.fillStyle = def.color;
  ctx.strokeStyle = def.dark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (def.shape === 'wedge') {
    ctx.moveTo(24, 0);
    ctx.lineTo(10, -11);
    ctx.lineTo(-20, -10);
    ctx.lineTo(-22, 10);
    ctx.lineTo(10, 11);
    ctx.closePath();
  } else if (def.shape === 'hatch') {
    ctx.roundRect(-22, -12, 44, 24, 7);
  } else if (def.shape === 'longtail') {
    ctx.moveTo(26, -8);
    ctx.lineTo(18, -12);
    ctx.lineTo(-24, -12);
    ctx.lineTo(-26, -8);
    ctx.lineTo(-26, 8);
    ctx.lineTo(-24, 12);
    ctx.lineTo(18, 12);
    ctx.lineTo(26, 8);
    ctx.closePath();
  } else {
    // openwheel: a narrow dart with a fin.
    ctx.moveTo(24, 0);
    ctx.lineTo(6, -7);
    ctx.lineTo(-18, -7);
    ctx.lineTo(-22, 0);
    ctx.lineTo(-18, 7);
    ctx.lineTo(6, 7);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();

  // Spoiler on the long tail and the wedge.
  if (def.shape === 'longtail' || def.shape === 'wedge') {
    ctx.fillStyle = def.dark;
    ctx.fillRect(-24, -14, 5, 28);
  }

  // Windshield and roof.
  ctx.fillStyle = 'rgba(20, 30, 46, 0.9)';
  if (def.shape === 'openwheel') {
    ctx.beginPath();
    ctx.arc(2, 0, 5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.roundRect(2, -8, 12, 16, 3);
    ctx.fill();
  }

  // The number, big on the roof so the field reads at a glance.
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(def.number), -8, 0.5);

  ctx.restore();
}

/** The minimap: the whole circuit with a dot per car, bottom right. */
function drawMinimap(ctx, race) {
  const bounds = trackBounds();
  const scaleX = MINIMAP_WIDTH / (bounds.maxX - bounds.minX);
  const scaleY = MINIMAP_HEIGHT / (bounds.maxY - bounds.minY);
  const scale = Math.min(scaleX, scaleY);
  const originX = VIEW_WIDTH - MINIMAP_WIDTH - MINIMAP_MARGIN;
  const originY = VIEW_HEIGHT - MINIMAP_HEIGHT - MINIMAP_MARGIN;

  panel(ctx, originX - 10, originY - 10, MINIMAP_WIDTH + 20, MINIMAP_HEIGHT + 20, 0.6);
  ctx.save();
  ctx.translate(originX, originY);
  ctx.scale(scale, scale);
  ctx.translate(-bounds.minX, -bounds.minY);
  ctx.beginPath();
  for (let i = 0; i <= SAMPLE_COUNT; i += 8) {
    const [x, y] = pointAt(i);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = 'rgba(242, 237, 226, 0.85)';
  ctx.lineWidth = 10 / scale;
  ctx.stroke();
  for (const car of race.cars) {
    ctx.fillStyle = car.def.color;
    ctx.beginPath();
    ctx.arc(car.x, car.y, 6 / scale, 0, Math.PI * 2);
    ctx.fill();
    if (car === race.cars[race.playerIndex]) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5 / scale;
      ctx.beginPath();
      ctx.arc(car.x, car.y, 11 / scale, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** The HUD: lap, speed, position and times, kept off the road. */
function drawHud(ctx, race) {
  const player = race.cars[race.playerIndex];
  const lap = playerLap(race);
  const position = playerPosition(race);

  panel(ctx, 18, 16, 190, 64);
  text(ctx, 'LAP', 34, 34, 13, '#ffb35c', 'left', 700);
  text(ctx, `${lap} / ${RACE_LAPS}`, 34, 60, 30, '#ffffff', 'left', 800);

  panel(ctx, VIEW_WIDTH / 2 - 120, 16, 240, 64);
  text(ctx, `${kmh(player.speed)}`, VIEW_WIDTH / 2, 52, 40, '#ffffff', 'center', 800);
  text(ctx, 'km/h', VIEW_WIDTH / 2 + 72, 60, 13, '#ffb35c', 'left', 700);

  panel(ctx, VIEW_WIDTH - 208, 16, 190, 64);
  text(ctx, `P${position} / 4`, VIEW_WIDTH - 34, 40, 26, '#ffffff', 'right', 800);
  text(ctx, formatTime(race.raceTime * 1000), VIEW_WIDTH - 34, 64, 14, '#e8ddc8', 'right', 600);
  if (race.bestLap !== null) {
    text(ctx, `BEST ${formatTime(race.bestLap)}`, VIEW_WIDTH - 34, 92, 13, '#8fe388', 'right', 700);
  }

  text(ctx, `${player.def.name}  ·  M mute  ·  P pause`, 20, VIEW_HEIGHT - 18, 13, 'rgba(255,255,255,0.75)', 'left', 600);
  drawMinimap(ctx, race);

  if (race.messageTime > 0 && race.message) {
    text(ctx, race.message, VIEW_WIDTH / 2, 108, 34, '#ffffff', 'center', 800);
  }
}

/** The countdown lamps over the start straight. */
function drawCountdown(ctx, race) {
  const lamps = 3;
  const size = 26;
  const gap = 18;
  const total = lamps * size * 2 + (lamps - 1) * gap;
  const left = (VIEW_WIDTH - total) / 2;
  const top = 110;
  panel(ctx, left - 24, top - 20, total + 48, 92);
  for (let i = 0; i < lamps; i += 1) {
    const lit = race.countdownLamp > i;
    ctx.fillStyle = lit ? '#ff2e1f' : 'rgba(255, 255, 255, 0.18)';
    ctx.beginPath();
    ctx.arc(left + size + i * (size * 2 + gap), top + 26, size, 0, Math.PI * 2);
    ctx.fill();
    if (lit) {
      ctx.fillStyle = 'rgba(255, 46, 31, 0.35)';
      ctx.beginPath();
      ctx.arc(left + size + i * (size * 2 + gap), top + 26, size + 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  text(ctx, race.countdownLamp >= 3 ? 'GET READY' : 'LIGHTS OUT IN…', VIEW_WIDTH / 2, top + 68, 13, '#e8ddc8', 'center', 700);
}

/** The title screen: the game, its cars and how to drive them. */
function drawTitle(ctx, race) {
  ctx.fillStyle = 'rgba(24, 10, 6, 0.55)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  text(ctx, 'CINDER CIRCUIT', VIEW_WIDTH / 2, 108, 72, '#ffd9a0', 'center', 800);
  text(ctx, 'A sunset grand prix  ·  three laps  ·  brake late, win early', VIEW_WIDTH / 2, 168, 20, '#ffffff', 'center', 600);
  text(ctx, 'Pick your car — each one drives differently', VIEW_WIDTH / 2, 356, 22, '#ffd9a0', 'center', 700);

  for (const card of carCardRects()) {
    const selected = race.playerDef.id === card.car.id;
    panel(ctx, card.x, card.y, card.width, card.height, selected ? 0.92 : 0.6);
    if (selected) {
      ctx.save();
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(card.x, card.y, card.width, card.height, 12);
      ctx.stroke();
      ctx.restore();
    }
    text(ctx, `${card.car.number}`, card.x + 22, card.y + 30, 26, card.car.color, 'left', 800);
    text(ctx, card.car.name.toUpperCase(), card.x + 22, card.y + 62, 24, '#ffffff', 'left', 800);
    text(ctx, card.car.tagline, card.x + 22, card.y + 90, 14, '#e8ddc8', 'left', 600);
    const stats = [
      ['SPEED', card.car.topSpeed / 640],
      ['ACCEL', card.car.accel / 520],
      ['GRIP', card.car.grip / 4.6],
    ];
    stats.forEach(([label, value], index) => {
      const y = card.y + 122 + index * 24;
      text(ctx, label, card.x + 22, y, 12, '#ffb35c', 'left', 700);
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(card.x + 92, y - 6, 170, 10);
      ctx.fillStyle = card.car.color;
      ctx.fillRect(card.x + 92, y - 6, 170 * value, 10);
    });
    text(ctx, `Press ${CARS.indexOf(card.car) + 1} or click`, card.x + 22, card.y + card.height - 18, 13, '#b9ac96', 'left', 600);
  }

  text(ctx, 'SPACE to race   ·   ↑ accelerate   ↓ brake   ← → steer', VIEW_WIDTH / 2, 662, 18, '#ffffff', 'center', 600);
}

/** The results screen: the order, the times and the best lap. */
function drawResults(ctx, race) {
  ctx.fillStyle = 'rgba(24, 10, 6, 0.85)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  const playerResult = race.results.find((row) => row.isPlayer);
  text(ctx, playerResult.place === 1 ? 'YOU WIN THE CINDER CIRCUIT' : `P${playerResult.place} — RACE OVER`, VIEW_WIDTH / 2, 96, 44, '#ffd9a0', 'center', 800);
  if (race.bestLap !== null) {
    text(ctx, `Your best lap ${formatTime(race.bestLap)}`, VIEW_WIDTH / 2, 140, 20, '#8fe388', 'center', 700);
  }

  const panelWidth = 560;
  const panelTop = 178;
  const rowHeight = 52;
  panel(ctx, (VIEW_WIDTH - panelWidth) / 2, panelTop, panelWidth, race.results.length * rowHeight + 24, 0.88);
  race.results.forEach((row, index) => {
    const y = panelTop + 40 + index * rowHeight;
    text(ctx, `P${row.place}`, (VIEW_WIDTH - panelWidth) / 2 + 28, y, 22, '#ffffff', 'left', 800);
    ctx.fillStyle = row.color;
    ctx.beginPath();
    ctx.arc((VIEW_WIDTH - panelWidth) / 2 + 118, y, 11, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, `#${row.number} ${row.name}${row.isPlayer ? '  —  YOU' : ''}`, (VIEW_WIDTH - panelWidth) / 2 + 142, y, 20, row.isPlayer ? '#ffd23e' : '#ffffff', 'left', 700);
    text(ctx, row.time === null ? `Lap ${row.lap}` : formatTime(row.time), (VIEW_WIDTH + panelWidth) / 2 - 28, y, 18, '#e8ddc8', 'right', 600);
  });

  text(ctx, 'R to race again   ·   1-3 to change car', VIEW_WIDTH / 2, panelTop + race.results.length * rowHeight + 64, 18, '#ffffff', 'center', 600);
}

/** Speed lines at the screen's edge when the player is flat out. */
function drawSpeedLines(ctx, player) {
  const speed01 = Math.min(1, Math.abs(player.speed) / 620);
  if (speed01 < 0.72) return;
  ctx.save();
  ctx.strokeStyle = `rgba(255, 255, 255, ${(speed01 - 0.72) * 1.4})`;
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i += 1) {
    const y = ((i * 137 + Math.floor(performance.now() / 16) * 30) % 760) - 20;
    const length = 40 + speed01 * 90;
    ctx.beginPath();
    ctx.moveTo(6, y);
    ctx.lineTo(6 + length, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(VIEW_WIDTH - 6, y + 40);
    ctx.lineTo(VIEW_WIDTH - 6 - length, y + 40);
    ctx.stroke();
  }
  ctx.restore();
}

/** Build the renderer for `canvas` and return its draw function. */
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  /** The camera that keeps the player's car framed with a look-ahead. */
  function cameraFor(race) {
    const player = race.cars[race.playerIndex];
    const speed01 = Math.min(1, Math.abs(player.speed) / 620);
    const zoom = 0.86 - speed01 * 0.14;
    const lookAhead = 130 + speed01 * 120;
    const centreX = player.x + Math.cos(player.angle) * lookAhead;
    const centreY = player.y + Math.sin(player.angle) * lookAhead;
    return {
      zoom,
      x: centreX - VIEW_WIDTH / 2 / zoom,
      y: centreY - VIEW_HEIGHT / 2 / zoom,
    };
  }

  return {
    /** Paint `race` in its current phase. */
    draw(race, bestLapMs) {
      ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
      const camera = cameraFor(race);
      drawGround(ctx, camera);
      drawTrack(ctx, camera);
      drawMarks(ctx, race, camera);

      // The cars, backmarkers first so the leaders paint on top.
      ctx.save();
      ctx.translate(-camera.x, -camera.y);
      ctx.scale(camera.zoom, camera.zoom);
      const order = [...race.cars].sort((a, b) => a.sample - b.sample);
      for (const car of order) drawCar(ctx, car);
      ctx.restore();

      const player = race.cars[race.playerIndex];
      if (race.phase === PHASE_TITLE) {
        drawTitle(ctx, race);
      } else if (race.phase === PHASE_FINISHED) {
        drawResults(ctx, race);
      } else {
        drawHud(ctx, race);
        if (race.phase === PHASE_COUNTDOWN) drawCountdown(ctx, race);
        if (race.phase === PHASE_RACING) drawSpeedLines(ctx, player);
      }
      if (race.phase === PHASE_RACING && race.paused) {
        ctx.fillStyle = 'rgba(24, 10, 6, 0.55)';
        ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
        text(ctx, 'PAUSED', VIEW_WIDTH / 2, VIEW_HEIGHT / 2 - 20, 48, '#ffffff', 'center', 800);
        text(ctx, 'P or Space to keep racing', VIEW_WIDTH / 2, VIEW_HEIGHT / 2 + 30, 18, '#e8ddc8', 'center', 600);
      }
      if (bestLapMs !== null && race.phase === PHASE_TITLE) {
        text(ctx, `Best lap so far: ${formatTime(bestLapMs)}`, VIEW_WIDTH / 2, 318, 16, '#8fe388', 'center', 700);
      }
    },
  };
}
