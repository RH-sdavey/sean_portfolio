// Every shape the 1,750 pads can take.
import { COLS, ROWS } from './pads.js';

const HALF_FOV = Math.tan((16 * Math.PI) / 180);
const fit = (width, aspect) => width / (2 * HALF_FOV * aspect);
const gx = (i) => (i % COLS) - (COLS - 1) / 2;
const gz = (i) => Math.floor(i / COLS) - (ROWS - 1) / 2;

/* ---------- The open field ---------- */
export const field = {
  wave: 0.42, speed: 0.38, spark: 0.75, touch: 0.35, sway: 0.4,
  place: (i) => ({ x: gx(i), y: 0, z: gz(i), lit: 0 }),
  camera: (a) => (a > 1
    ? { pos: [0, 14, 33], look: [0, 0, 0], shift: [0, 0.35] }
    : { pos: [0, 18, 38], look: [0, 0, 0], shift: [0, 0.3] }),
};

/* ---------- Career timeline: 70 columns of time, 5 disciplines, 5 rows each ---------- */
export const LANES = ['Infrastructure', 'Quality', 'Software', 'Agile delivery', 'Cloud platform'];
export const T0 = 2016, T1 = 2027, TCOLS = 70;
export const laneZ = (lane) => (lane - 2) * 6.9;
export const yearX = (y) => ((y - T0) / (T1 - T0)) * TCOLS - TCOLS / 2;

// How much of my focus each discipline had, from 0 to 1, at points in time. Edit these to reshape the rows.
const FOCUS = [
  [[2016, 0.6], [2016.7, 1], [2017.8, 1], [2018.4, 0.6], [2019, 0.3], [2024, 0.2], [2025, 0.4], [2026, 0.65], [2026.8, 1], [2027, 1]],
  [[2018, 0.5], [2018.4, 1], [2019.1, 1], [2020, 0.6], [2021, 0.2], [2025, 0.2], [2026, 0.6], [2026.8, 1], [2027, 1]],
  [[2018, 0.3], [2019, 0.65], [2019.4, 1], [2020, 0.9], [2021, 0.45], [2022.3, 0.35], [2023.2, 0.45], [2025, 0.65], [2026, 0.8], [2026.8, 1], [2027, 1]],
  [[2019, 0.5], [2019.8, 0.8], [2020.4, 1], [2022.2, 1], [2023.2, 0.75], [2024.2, 0.4], [2025, 0.4], [2026, 0.65], [2026.8, 1], [2027, 1]],
  [[2020, 0.3], [2021, 0.55], [2022, 0.75], [2023, 0.8], [2025, 0.8], [2026, 0.85], [2026.8, 1], [2027, 1]],
];
function focus(lane, year) {
  const k = FOCUS[lane], n = k.findIndex(([y]) => y > year);
  if (n < 1) return k.at(n ? -1 : 0)[1];
  const [y0, a] = k[n - 1], [y1, b] = k[n], t = (year - y0) / (y1 - y0);
  return a + (b - a) * t * t * (3 - 2 * t);
}

// When Vivicta became its own company, 2 September 2025.
export const SPLIT = 2025.67;
// The crescendo: from then on every discipline climbs together, and peaks now.
const rise = (year) => { const t = Math.max(0, Math.min(1, (year - SPLIT) / 1.25)); return t * t * (3 - 2 * t); };

export function career(roles, active) {
  const finale = active === roles.length - 1;
  const cell = (year, lane) => {
    let v = 0;
    roles.forEach((r, n) => {
      if (n > active || year >= r.to || !(year >= r.lanes.get(lane))) return;
      v = n === active ? 1 : 0.38;
    });
    return v;
  };
  return {
    wave: 0, sway: 0.5, tower: true, sheen: finale,
    place(i) {
      const c = i % TCOLS, r = Math.floor(i / TCOLS), lane = Math.floor(r / 5);
      const year = T0 + ((c + 0.5) / TCOLS) * (T1 - T0), on = cell(year, lane);
      // Rows fill from the front. The last one is partly lit, so the edge reads as a curve.
      const level = focus(lane, year), edge = Math.max(0, Math.min(1, level * 5 - (4 - (r % 5))));
      const fill = on && edge > 0.2 ? edge : 0, peak = on === 1 && finale ? rise(year) : 0;
      return {
        x: c - (TCOLS - 1) / 2, z: laneZ(lane) + (r % 5) - 2,
        y: fill ? 0.1 + level * (on === 1 ? 1.35 : 0.6) * (0.5 + fill / 2) + peak * 2.3 * fill : -0.25,
        lit: fill && on * (0.45 + 0.55 * level) * (0.4 + 0.6 * fill) + peak * 0.16 * fill,
      };
    },
    camera(a) {
      if (a > 1) {
        // Wide windows must not let the rows outgrow the height. In a short one, tilt back and step away so the rows leave room for the text below.
        const s = Math.max(0, Math.min(1, (880 - innerHeight) / 340));
        const d = fit(88 + 14 * s, Math.min(a, 1.62));
        return { pos: [0, d * (0.7 - 0.14 * s), d * (0.71 + 0.11 * s)], look: [0, 0, 0], shift: [0, -0.135 - 0.005 * s] };
      }
      const role = roles[active], mid = (yearX(role.from) + yearX(role.to)) / 2;
      const d = fit(a > 0.5 ? 44 : 39, Math.min(a, 0.47)), x = Math.max(-18, Math.min(18, mid));
      return { pos: [x, d * 0.9, d * 0.42], look: [x, 0, 0], shift: [0, -0.19] };
    },
  };
}

/* ---------- Pictures: the pads as a 50 x 35 display ---------- */
function bitmap(draw) {
  const c = document.createElement('canvas');
  c.width = COLS; c.height = ROWS;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = g.strokeStyle = '#fff';
  g.lineCap = g.lineJoin = 'round';
  draw(g);
  const d = g.getImageData(0, 0, COLS, ROWS).data;
  return Float32Array.from({ length: COLS * ROWS }, (_, i) => (d[i * 4 + 3] > 110 ? d[i * 4] / 255 : 0));
}

function picture(draw, cam) {
  let bits;
  return {
    wave: 0.1,
    place(i) {
      bits ??= bitmap(draw);
      const v = bits[i];
      return { x: gx(i), y: v ? 0.35 + v * 0.95 : -0.2, z: gz(i), lit: v };
    },
    camera: cam,
  };
}
const beside = (a) => {
  if (a > 1) { const d = fit(50 / 0.56, a); return { pos: [4, d * 0.83, d * 0.56], look: [0, 0, 0], shift: [0.2, 0] }; }
  const d = fit(56, a); return { pos: [0, d * 0.86, d * 0.5], look: [0, 0, 0], shift: [0, -0.22] };
};

// A dashboard: bar chart, ring chart and a table. The bars are passed in so they can move.
export const dashboard = (bars) => picture((g) => {
  const box = (tone, ...r) => { g.fillStyle = tone; g.fillRect(...r); };
  bars.forEach((h, n) => box(n === bars.length - 1 ? '#fff' : '#8c8c8c', 2 + n * 4, 16 - h, 3, h));
  box('#5a5a5a', 2, 17, 27, 1);
  const ring = [['#fff', 0, 0.52], ['#8c8c8c', 0.56, 0.8], ['#505050', 0.84, 0.96]];
  g.lineWidth = 4;
  for (const [tone, from, to] of ring) {
    g.strokeStyle = tone; g.beginPath(); g.arc(40.5, 9.5, 5.5, (from - 0.25) * Math.PI * 2, (to - 0.25) * Math.PI * 2); g.stroke();
  }
  const cols = [[2, 14], [18, 8], [28, 8], [38, 10]];
  for (const [x, w] of cols) box('#fff', x, 21, w, 2);
  [[14, 6, 4, 10], [10, 8, 7, 4], [12, 5, 8, 7]].forEach((row, r) => row.forEach((w, c) => box(c === 3 ? '#a8a8a8' : '#5a5a5a', cols[c][0], 25 + r * 3, w, 2)));
}, beside);

// A release pipeline: commit, three parallel checks, an approval, then deploy. Stages light up in turn.
export const pipeline = (step) => picture((g) => {
  const tone = (k) => (step > 3 || k === step ? '#fff' : k < step ? '#8c8c8c' : '#484848');
  const wire = (k, ...boxes) => { g.fillStyle = step > k ? '#8c8c8c' : '#303030'; for (const b of boxes) g.fillRect(...b); };
  wire(0, [9, 16, 4, 2], [13, 5, 2, 24], [15, 5, 3, 2], [15, 16, 3, 2], [15, 27, 3, 2]);
  wire(1, [25, 5, 2, 2], [25, 16, 2, 2], [25, 27, 2, 2], [27, 5, 2, 24], [29, 16, 2, 2]);
  wire(2, [38, 16, 3, 2]);
  g.fillStyle = tone(0); g.fillRect(2, 13, 7, 8);
  g.fillStyle = tone(1); for (const y of [2, 13, 24]) g.fillRect(18, y, 7, 8);
  g.fillStyle = tone(2); g.beginPath(); g.moveTo(34.5, 11.5); g.lineTo(40, 17); g.lineTo(34.5, 22.5); g.lineTo(29, 17); g.closePath(); g.fill();
  g.fillStyle = tone(3); g.fillRect(41, 12, 8, 10);
}, beside);

export const bowl = picture((g) => {
  g.beginPath(); g.arc(25, 18, 14, 0, Math.PI); g.fill();
  g.fillRect(8, 17, 34, 3);
  g.fillRect(19, 31, 12, 2);
  g.lineWidth = 2.2; g.strokeStyle = '#999';
  for (const x of [17, 25, 33]) { g.beginPath(); g.moveTo(x, 13.5); g.bezierCurveTo(x - 4, 10, x + 4, 7, x, 2.5); g.stroke(); }
}, beside);

export const cloud = picture((g) => {
  g.fillStyle = '#8c8c8c';
  g.beginPath(); g.arc(16, 16, 7.5, 0, 7); g.arc(26, 11.5, 9.5, 0, 7); g.fill();
  g.beginPath(); g.arc(36, 16.5, 6.5, 0, 7); g.fill();
  g.fillRect(12, 15, 27, 8.5);
  g.fillStyle = '#fff';
  g.beginPath(); g.moveTo(27, 9); g.lineTo(18, 22); g.lineTo(24, 22); g.lineTo(21, 33); g.lineTo(32, 18.5); g.lineTo(26, 18.5); g.closePath(); g.fill();
}, beside);

// An abacus, ten rows of ten. Counted beads slide to the left and light up.
export const abacus = (total) => picture((g) => {
  for (let row = 0; row < 10; row++) {
    const y = 3 + row * 3, counted = Math.max(0, Math.min(10, total - row * 10));
    for (let n = 0; n < 10; n++) {
      g.fillStyle = n < counted ? '#fff' : '#4a4a4a';
      g.fillRect(n < counted ? 1 + n * 4 : 10 + n * 4, y, 3, 2);
    }
  }
}, beside);

// A hub wired to its tools, the way MCP connects a model to real systems.
export const hub = picture((g) => {
  const nodes = [[4, 4], [23, 2], [42, 4], [4, 27], [23, 29], [42, 27]];
  g.strokeStyle = '#7a7a7a'; g.lineWidth = 1.5;
  for (const [x, y] of nodes) { g.beginPath(); g.moveTo(25, 17.5); g.lineTo(x + 2, y + 2); g.stroke(); }
  g.fillStyle = '#c4c4c4';
  for (const [x, y] of nodes) g.fillRect(x, y, 4, 4);
  g.fillStyle = '#fff';
  g.beginPath(); g.roundRect(20, 13, 10, 9, 2); g.fill();
}, beside);

const GLYPHS = {
  A: ['0110', '1001', '1001', '1111', '1001', '1001'], H: ['1001', '1001', '1111', '1111', '1001', '1001'],
  O: ['0110', '1001', '1001', '1001', '1001', '0110'], J: ['0011', '0001', '0001', '0001', '1001', '0110'],
  E: ['1111', '1000', '1110', '1000', '1000', '1111'], L: ['1000', '1000', '1000', '1000', '1000', '1111'],
};
const word = (text) => picture((g) => {
  const w = text.length * 8 + (text.length - 1) * 2;
  [...text].forEach((ch, n) => GLYPHS[ch].forEach((row, y) => [...row].forEach((b, x) => {
    if (b === '1') g.fillRect(Math.round((COLS - w) / 2) + n * 10 + x * 2, 9 + y * 3, 2, 3);
  })));
}, (a) => {
  const d = fit(a > 1 ? 78 : 54, Math.min(a, 1.9));
  return { pos: [0, d * 0.72, d * 0.7], look: [0, 0, 0], shift: [0, a > 1 ? -0.14 : -0.16] };
});
export const ahoj = word('AHOJ');
export const hello = word('HELLO');

/* ---------- Sequencer: 16 steps x 8 tracks, each step a 3 x 3 block of pads ---------- */
export const STEPS = 16, TRACKS = 8;
export function stepOf(i) {
  const c = (i % COLS) - 1, r = Math.floor(i / COLS) - 2;
  if (c < 0 || c >= 48 || r < 0 || r >= 32 || r % 4 === 3) return null;
  return { step: Math.floor(c / 3), track: Math.floor(r / 4) };
}
export const sequencer = (pattern) => ({
  wave: 0, sway: 0.6,
  place(i) {
    const s = stepOf(i);
    if (!s) return { x: gx(i), y: -0.75, z: gz(i), lit: 0 };
    const c = (i % COLS) - 1;
    const on = pattern[s.track][s.step];
    const bar = Math.floor(s.step / 4) % 2 ? -0.1 : 0.25;
    return { x: gx(i) + (1 - (c % 3)) * 0.07, y: on ? 0.7 : bar, z: gz(i), lit: on ? 1 : 0 };
  },
  camera: beside,
});
