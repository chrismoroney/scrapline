// All sound is synthesised, so there are no audio files to download.
let ctx;
let out;
let noise;
let muted = false;

/** Must be called from a tap: iOS keeps audio locked until then. */
export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    out = ctx.createDynamicsCompressor();
    out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
export const setMuted = (m) => (muted = m);

function env(vol, len, delay) {
  const g = ctx.createGain();
  const t = ctx.currentTime + delay;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0005, t + len);
  g.connect(out);
  return [g, t];
}
function hiss(vol, len, freq, type = 'lowpass', delay = 0) {
  const [g, t] = env(vol, len, delay);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.25), t + len);
  const s = ctx.createBufferSource();
  s.buffer = noise;
  s.connect(f).connect(g);
  s.start(t, Math.random() * 0.4, len);
}
function tone(vol, len, from, to, type = 'square', delay = 0) {
  const [g, t] = env(vol, len, delay);
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + len);
  o.connect(g);
  o.start(t);
  o.stop(t + len);
}

const sounds = {
  shot0: () => { hiss(0.4, 0.14, 3800); tone(0.28, 0.09, 190, 55, 'triangle'); },
  shot1: () => { hiss(0.8, 0.34, 2400); tone(0.55, 0.2, 130, 38, 'triangle'); },
  empty: () => tone(0.12, 0.04, 900, 600),
  reload: () => { hiss(0.2, 0.05, 2600, 'bandpass'); hiss(0.25, 0.06, 1700, 'bandpass', 0.35); },
  ready: () => { hiss(0.3, 0.05, 3200, 'bandpass'); tone(0.08, 0.05, 500, 760); },
  hit: () => tone(0.13, 0.05, 1500, 1100),
  head: () => { tone(0.15, 0.07, 2100, 2600); tone(0.1, 0.1, 3100, 2900, 'sine'); },
  kill: () => { hiss(0.45, 0.4, 1500); tone(0.24, 0.3, 340, 50, 'sawtooth'); },
  hurt: () => { tone(0.35, 0.2, 140, 60, 'sawtooth'); hiss(0.25, 0.12, 900); },
  zap: () => tone(0.1, 0.16, 880, 260, 'sawtooth'),
  jump: () => tone(0.07, 0.12, 190, 310, 'sine'),
  heal: () => [520, 660, 880].forEach((f, i) => tone(0.11, 0.14, f, f, 'triangle', i * 0.07)),
  wave: () => [220, 220, 330].forEach((f, i) => tone(0.14, 0.24, f, f, 'sawtooth', i * 0.17)),
  over: () => [300, 220, 140].forEach((f, i) => tone(0.18, 0.4, f, f * 0.9, 'sawtooth', i * 0.24)),
};
export function play(name) {
  if (ctx?.state === 'running' && !muted) sounds[name]();
}
