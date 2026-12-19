import { createPads, COUNT } from './pads.js';
import * as F from './formations.js';
import { createSequencer } from './audio.js';

const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = $('#pads');

const roles = $$('[data-role]').map((el) => ({
  el, from: +el.dataset.from, to: +el.dataset.to, 
  // "0:2024" means discipline 0 joined this role in 2024. Without a year it starts with the role.
  lanes: new Map(el.dataset.lanes.split(' ').map((s) => { const [lane, from] = s.split(':'); return [+lane, +(from ?? el.dataset.from)]; })),
}));
const tabs = $$('.years button');

/* ---------- Music pattern: top four tracks are notes, then bass, hat, snare, kick ---------- */
const P = ['x.....x.....x...', '..x.....x.....x.', '....x.....x.....', 'x.....x...x...x.', 'x..x..x.x..x..x.', 'x.x.x.x.x.x.x.xx', '....x.......x..x', 'x.....x.x.....x.']
  .map((r) => [...r].map((c) => c === 'x'));

let pads = null, scene = '', role = -1;
const seq = createSequencer(P, (s) => {
  if (scene !== 'music') return;
  for (let i = 0; i < COUNT; i++) { const c = F.stepOf(i); if (c?.step === s) pads.bump(i, P[c.track][s] ? 7 : 1.4); }
});

/* ---------- Pressing pads ---------- */
function onPress(i, at) {
  if (scene !== 'music') { pads.ripple(at.x, at.z, scene === 'field' ? 0.45 : 0.9); return; }
  const c = F.stepOf(i);
  if (!c) return;
  const on = (P[c.track][c.step] = !P[c.track][c.step]);
  if (on) seq.preview(c.track, c.step);
  pads.setFormation(F.sequencer(P), { stagger: 0 });
}

try {
  pads = createPads(canvas, { reduced, onPress });
  document.documentElement.classList.remove('no-webgl');
} catch (e) {
  // The page starts in its plain layout (class no-webgl), so it still reads fine without the pads.
  console.warn('WebGL is unavailable, showing the page without pads.', e);
}

/* ---------- Scenes follow the scroll ---------- */
const bars = [5, 8, 6, 10, 9, 12, 13];
let stage = 0, total = 1;
const shapes = { pipeline: () => F.pipeline(reduced ? 4 : stage), dashboard: () => F.dashboard(bars), field: () => F.field, paper: () => F.field, hub: () => F.hub, bowl: () => F.bowl, cloud: () => F.cloud, abacus: () => F.abacus(reduced ? 78 : total), music: () => F.sequencer(P), ahoj: () => F.ahoj };
const sections = $$('main [data-scene]');
const careerEl = $('#career');
let sceneTimer = 0;

function setRole(n) {
  if (n === role) return;
  role = n;
  roles.forEach((r, k) => { r.el.classList.toggle('is-on', k === n); r.el.inert = !!pads && k !== n; });
  tabs.forEach((t, k) => t.setAttribute('aria-current', k === n ? 'step' : 'false'));
  if (scene === 'career' && pads) {
    pads.setFormation(F.career(roles, n), { stagger: 0.12 });
    pads.ripple((F.yearX(roles[n].from) + F.yearX(roles[n].to)) / 2, 0, 1.1);
  }
}
function careerProgress() {
  const r = careerEl.getBoundingClientRect();
  return Math.max(0, Math.min(0.9999, -r.top / (r.height - innerHeight)));
}

/* ---------- Text fades in from the bottom and out into the dark under the menu ---------- */
const clamp = (v) => Math.max(0, Math.min(1, v));
const ease = (v) => v * v * (3 - 2 * v);
const stick = $('.stick'), contact = $('#contact'), paper = $('.paper'), veil = $('.veil.high');
const blocks = $$('.hero > *, .panel .read > *, .about > div > *, .about img, .facts h2, .facts dl > div, .certs li');
const show = (el, v) => { el.style.opacity = v.toFixed(3); el.style.visibility = v < 0.01 ? 'hidden' : ''; };
function fades() {
  const vh = innerHeight, top = 78;
  const rects = blocks.map((el) => el.getBoundingClientRect());
  const c = careerEl.getBoundingClientRect(), k = contact.getBoundingClientRect(), p = paper.getBoundingClientRect();
  blocks.forEach((el, n) => {
    const r = rects[n];
    const enter = scrollY < 4 ? 1 : clamp((vh - r.top) / (vh * 0.2));
    // Tall blocks such as the photo start leaving when their top does, short ones when they reach the menu.
    // Nothing starts out faded: text near the top of the page only fades once it has moved.
    const range = Math.min(Math.max(vh * 0.17, r.height * 0.6), r.bottom + scrollY - top);
    const leave = clamp((r.bottom - top) / Math.max(1, range));
    show(el, ease(Math.min(enter, leave)));
  });
  let pinned = 0;
  // Career is tied to the pads behind it, so it stays put and only fades.
  if (pads) {
    const before = Math.max(0, c.top), after = Math.max(0, vh - c.bottom);
    stick.style.transform = `translateY(${after - before}px)`;
    pinned = ease(clamp(1 - before / (vh * 0.26)) * clamp(1 - after / (vh * 0.2)));
    show(stick, pinned);
  }
  const end = ease(clamp(1 - k.top / (vh * 0.5)));
  for (const el of contact.children) show(el, end);
  // Nothing passes under the menu while career is pinned, so its heading stays bright.
  veil.style.opacity = clamp(scrollY / 160) * (1 - pinned);
  document.documentElement.dataset.bar = p.top < 60 && p.bottom > 60 ? 'light' : 'dark';
}

function update() {
  fades();
  const mid = innerHeight * 0.5;
  const now = sections.find((s) => { const r = s.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; })?.dataset.scene;
  setRole(Math.floor(careerProgress() * roles.length));
  if (now && now !== scene) {
    scene = now;
    document.documentElement.dataset.scene = scene;
    markNav();
    clearInterval(sceneTimer);
    if (scene === 'career') pads?.setFormation(F.career(roles, role));
    else if (shapes[scene]) pads?.setFormation(shapes[scene]());
    if (scene === 'ahoj' && !reduced) {
      let cz = true;
      sceneTimer = setInterval(() => { cz = !cz; pads?.setFormation(cz ? F.ahoj : F.hello); }, 3800);
    }
    if (scene === 'pipeline' && !reduced) sceneTimer = setInterval(() => { stage = (stage + 1) % 5; pads?.setFormation(F.pipeline(stage)); }, 1300);
    if (scene === 'dashboard' && !reduced) sceneTimer = setInterval(() => {
      bars.push(Math.max(4, Math.min(14, bars.at(-1) + Math.round(Math.random() * 8 - 4)))); bars.shift();
      pads?.setFormation(F.dashboard(bars));
    }, 3000);
    if (scene === 'abacus' && !reduced) sceneTimer = setInterval(() => { total = total < 100 ? total + 11 : 1; pads?.setFormation(F.abacus(total)); }, 1300);
    if (scene === 'hub' && !reduced) sceneTimer = setInterval(() => pads?.ripple(0, 0, 0.8), 2600);
    if (scene !== 'music' && seq.playing) playMusic();
  }
}

/* ---------- Menu: one lit pad slides to the section you are in ---------- */
const nav = $('.tray'), lamp = $('.lamp');
const navFor = { pipeline: 'career', dashboard: 'projects', career: 'career', hub: 'ai', bowl: 'projects', cloud: 'projects', abacus: 'projects', music: 'music', paper: 'about', ahoj: 'contact' };
function markNav() {
  const link = $(`a[href="#${navFor[scene]}"]`, nav);
  $$('a', nav).forEach((a) => (a === link ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  const show = link && link.offsetWidth;
  lamp.style.opacity = show ? 1 : 0;
  if (show) { lamp.style.width = `${link.offsetWidth}px`; lamp.style.transform = `translateX(${link.offsetLeft}px)`; }
}
addEventListener('resize', markNav);
document.fonts?.ready.then(markNav);

let queued = false;
const request = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; update(); }); } };
addEventListener('scroll', request, { passive: true });
addEventListener('resize', request);

tabs.forEach((t, n) => t.addEventListener('click', () => {
  const top = careerEl.offsetTop + ((n + 0.5) / roles.length) * (careerEl.offsetHeight - innerHeight);
  scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
}));

/* ---------- Timeline labels are HTML, pinned to the 3D lanes ---------- */
const labels = $('#labels');
const laneEls = F.LANES.map((t) => Object.assign(document.createElement('span'), { className: 'lane', textContent: t }));
const yearEls = Array.from({ length: 11 }, (_, n) => Object.assign(document.createElement('span'), { className: 'tick', textContent: 2016 + n }));
const splitEl = Object.assign(document.createElement('span'), { className: 'split', textContent: 'Vivicta becomes its own company' });
labels.append(...laneEls, ...yearEls, splitEl);
const put = (el, p) => { el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`; };
function pinLabels() {
  if (scene !== 'career') return;
  const tall = innerWidth <= innerHeight;
  laneEls.forEach((el, n) => {
    const p = pads.project(-35.4, 0.3, F.laneZ(n) - 2.6);
    if (tall) p.x = 16;
    put(el, p);
    el.classList.toggle('is-lit', roles[role].lanes.has(n));
  });
  yearEls.forEach((el, n) => put(el, pads.project(F.yearX(2016 + n) + 0.1, 0, F.laneZ(4) + 3)));
  put(splitEl, pads.project(F.yearX(F.SPLIT), 0, F.laneZ(4) + 3));
  splitEl.classList.toggle('is-on', role === roles.length - 1);
}

/* ---------- Music controls ---------- */
const playBtn = $('#play');
async function playMusic() {
  const on = await seq.toggle();
  $('span', playBtn).textContent = on ? 'Stop the beat' : 'Play the beat';
  playBtn.setAttribute('aria-pressed', on);
}
playBtn.addEventListener('click', playMusic);
$('#shuffle').addEventListener('click', () => {
  const odds = [0.2, 0.18, 0.16, 0.2, 0.4, 0.6, 0.12, 0.2];
  P.forEach((row, t) => row.forEach((_, s) => { row[s] = Math.random() < odds[t]; }));
  for (const s of [0, 8]) P[7][s] = true;
  for (const s of [4, 12]) P[6][s] = true;
  if (scene === 'music') pads?.setFormation(F.sequencer(P), { stagger: 0.25 });
});

if (pads) {
  canvas.addEventListener('click', (e) => pads.press(e.clientX, e.clientY));
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') pads.pointer(e.clientX, e.clientY); }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => pads.leave());
  pads.onFrame(() => { pinLabels(); if (seq.playing) seq.sync(); });
  if (new URLSearchParams(location.search).has('debug')) window.__pads = pads;
}
update();
document.documentElement.classList.add('ready');
