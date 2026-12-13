// Tiny synthesized sound: no audio files, everything is oscillators + noise.
let ctx = null;
export function ensureAudio() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}
function noise(dur, gain = 0.08, freq = 900, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = gain;
  src.connect(filter).connect(g).connect(ctx.destination);
  src.start(t0);
}
export const sfx = {
  cast() { noise(0.35, 0.05, 1600); tone(500, 0.3, 'sine', 0.04, 900); },
  splash(big = false) { noise(big ? 0.5 : 0.25, big ? 0.16 : 0.09, 700); },
  bite() { tone(880, 0.12, 'triangle', 0.14); tone(1174, 0.16, 'triangle', 0.14, null, 0.1); },
  reelTick() { tone(1400 + Math.random() * 400, 0.03, 'square', 0.015); },
  snap() { noise(0.12, 0.14, 3000); tone(300, 0.25, 'sawtooth', 0.05, 90); },
  coin() { tone(1318, 0.1, 'triangle', 0.1); tone(1760, 0.22, 'triangle', 0.1, null, 0.08); },
  catchFish(rarity = 0) {
    const base = [523, 587, 659, 784, 1046][rarity] || 523;
    [0, 4, 7, 12].forEach((semi, i) =>
      tone(base * Math.pow(2, semi / 12), 0.28, 'triangle', 0.11, null, i * 0.09));
    if (rarity >= 3) tone(base * 2, 0.6, 'sine', 0.1, null, 0.4);
  },
  upgrade() { tone(659, 0.12, 'triangle', 0.1); tone(988, 0.25, 'triangle', 0.1, null, 0.1); },
};
