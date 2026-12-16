// Tiny synthesized sound effects. No audio files; the context starts on first input.
let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

export function unlockAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return;
  }
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  try { ctx = new AudioContext(); } catch { ctx = null; }
}

function tone(freq, { at = 0, dur = 0.08, type = 'square', gain = 0.06, slide = 0 } = {}) {
  if (muted || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  amp.gain.setValueAtTime(gain, t);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export const sfx = {
  move() { tone(520, { dur: 0.03, gain: 0.025 }); },
  rotate() { tone(700, { dur: 0.04, gain: 0.03, type: 'triangle' }); },
  lock() { tone(140, { dur: 0.09, type: 'triangle', gain: 0.12, slide: -60 }); },
  drop() { tone(220, { dur: 0.12, type: 'triangle', gain: 0.14, slide: -150 }); },
  hold() { tone(330, { dur: 0.06, type: 'sine', gain: 0.08 }); tone(440, { at: 0.05, dur: 0.06, type: 'sine', gain: 0.08 }); },
  clear(lines, combo) {
    const base = 392 * 2 ** (Math.min(combo - 1, 8) / 12);
    const steps = [0, 4, 7, 12, 16].slice(0, lines + 1);
    steps.forEach((semi, i) => tone(base * 2 ** (semi / 12), { at: i * 0.055, dur: 0.1, type: 'square', gain: 0.05 }));
  },
  honeypot() { [0, 7, 12, 19].forEach((semi, i) => tone(880 * 2 ** (semi / 12), { at: 0.25 + i * 0.05, dur: 0.12, type: 'sine', gain: 0.06 })); },
  crack() { tone(300, { dur: 0.45, type: 'sawtooth', gain: 0.1, slide: -240 }); tone(90, { dur: 0.3, type: 'square', gain: 0.08 }); },
  wallet() { [0, 4, 7, 12, 7, 12].forEach((semi, i) => tone(523 * 2 ** (semi / 12), { at: i * 0.09, dur: 0.14, type: 'triangle', gain: 0.09 })); },
  over() { [0, -3, -7, -12].forEach((semi, i) => tone(330 * 2 ** (semi / 12), { at: i * 0.16, dur: 0.22, type: 'triangle', gain: 0.1 })); },
};
