// A small synth: no samples, everything is made in the browser.
import { STEPS } from './formations.js';

const NOTES = [659.25, 587.33, 493.88, 440]; // E5 D5 B4 A4
const BASS = [110, 110, 110, 110, 87.31, 87.31, 87.31, 87.31, 130.81, 130.81, 130.81, 130.81, 98, 98, 98, 98];
export const BPM = 104;

export function createSequencer(pattern, onStep) {
  let ctx, out, send, noise, timer = 0, next = 0, step = 0, playing = false;
  const queue = [];

  function setup() {
    ctx = new AudioContext();
    out = ctx.createDynamicsCompressor();
    const master = ctx.createGain(); master.gain.value = 0.55;
    out.connect(master).connect(ctx.destination);
    const delay = ctx.createDelay(1); delay.delayTime.value = (60 / BPM) * 0.75;
    const fb = ctx.createGain(); fb.gain.value = 0.38;
    const lp = ctx.createBiquadFilter(); lp.frequency.value = 2400;
    send = ctx.createGain(); send.gain.value = 0.32;
    send.connect(delay).connect(lp).connect(fb).connect(delay); lp.connect(out);
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const env = (t, peak, len) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    return g;
  };
  const tone = (type, f, t, peak, len, cut) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    const g = env(t, peak, len), q = ctx.createBiquadFilter();
    q.frequency.setValueAtTime(cut, t); q.frequency.exponentialRampToValueAtTime(Math.max(120, cut * 0.25), t + len);
    o.connect(q).connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.05);
    return { o, g };
  };
  const hiss = (t, peak, len, type, f) => {
    const s = ctx.createBufferSource(); s.buffer = noise;
    const q = ctx.createBiquadFilter(); q.type = type; q.frequency.value = f;
    s.connect(q).connect(env(t, peak, len)).connect(out); s.start(t); s.stop(t + len + 0.02);
  };
  function voice(track, s, t) {
    if (track < 4) tone('triangle', NOTES[track], t, 0.22, 0.5, 3800).g.connect(send);
    else if (track === 4) tone('sawtooth', BASS[s], t, 0.34, 0.3, 900);
    else if (track === 5) hiss(t, 0.11, 0.05, 'highpass', 8000);
    else if (track === 6) { hiss(t, 0.3, 0.17, 'bandpass', 1900); tone('triangle', 190, t, 0.22, 0.1, 2000); }
    else { const { o } = tone('sine', 150, t, 0.95, 0.34, 4000); o.frequency.exponentialRampToValueAtTime(44, t + 0.12); }
  }
  function schedule() {
    while (next < ctx.currentTime + 0.12) {
      pattern.forEach((row, tr) => row[step] && voice(tr, step, next));
      queue.push({ step, at: next });
      next += (60 / BPM / 4) * (step % 2 ? 0.92 : 1.08); // a touch of swing
      step = (step + 1) % STEPS;
    }
  }
  return {
    get playing() { return playing; },
    async toggle() {
      if (!ctx) setup();
      playing = !playing;
      clearInterval(timer); queue.length = 0;
      if (playing) { await ctx.resume(); next = ctx.currentTime + 0.06; step = 0; timer = setInterval(schedule, 25); }
      return playing;
    },
    // Called each frame so the pads move with what you hear, not with the scheduler.
    sync() { while (queue.length && queue[0].at <= ctx.currentTime) onStep(queue.shift().step); },
    preview(track, s) { if (!ctx) setup(); ctx.resume(); voice(track, s, ctx.currentTime + 0.01); },
  };
}
