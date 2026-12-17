// Sound: synthesized effects plus looping CC0 chiptune music (see assets/MUSIC-LICENSE.txt).
// Everything runs through one master gain, so the mute button silences both.
let ctx = null;
let master = null;
let sfxBus = null;
let musicBus = null;
let muted = false;

const TRACKS = {
  main: './assets/confrontation.m4a',
  fast: './assets/as-fast-as-you-can.m4a',
};
const MUSIC_LEVEL = 0.32;
const buffers = new Map();
let wantedTrack = null;
let playing = null; // { name, source, gain }

let unlocked = false; // True once the player has tapped or pressed a key.

function setSession(type) {
  try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* Older Safari. */ }
}

export function setMuted(value) {
  muted = value;
  if (muted) {
    // Let go of the phone's audio so music or a podcast from another app keeps playing.
    stopPlaying(0);
    if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
    setSession('ambient');
  } else if (unlocked) {
    unlockAudio();
  }
  if (master && ctx) master.gain.value = muted ? 0 : 1;
}
export function isMuted() { return muted; }

export function unlockAudio() {
  unlocked = true;
  // While muted, never start or resume audio: on iPhone that would pause other apps' sound.
  if (muted) return;
  // iOS: let Web Audio play even when the ring/silent switch is on silent.
  setSession('playback');
  if (!ctx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    try { ctx = new AudioContext(); } catch { ctx = null; return; }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(ctx.destination);
    sfxBus = ctx.createGain();
    sfxBus.connect(master);
    musicBus = ctx.createGain();
    musicBus.gain.value = MUSIC_LEVEL;
    musicBus.connect(master);
    ctx.addEventListener?.('statechange', syncMusic);
  }
  if (ctx.state !== 'running') ctx.resume().then(syncMusic, () => {});
  else syncMusic();
}

// Resume audio on any gesture: iOS only allows it from touchend/click, not pointerdown.
for (const type of ['pointerdown', 'touchend', 'click', 'keydown']) {
  document.addEventListener(type, () => { if (ctx) unlockAudio(); }, { capture: true, passive: true });
}

async function loadTrack(name) {
  if (buffers.has(name)) return buffers.get(name);
  const promise = (async () => {
    const response = await fetch(TRACKS[name]);
    if (!response.ok) throw new Error(`Music ${response.status}`);
    const data = await response.arrayBuffer();
    return new Promise((resolve, reject) => ctx.decodeAudioData(data, resolve, reject));
  })();
  buffers.set(name, promise);
  promise.catch(() => buffers.delete(name));
  return promise;
}

function stopPlaying(fade = 0.4) {
  if (!playing) return;
  const { source, gain } = playing;
  playing = null;
  const t = ctx.currentTime;
  gain.gain.cancelScheduledValues(t);
  gain.gain.setValueAtTime(gain.gain.value, t);
  gain.gain.linearRampToValueAtTime(0, t + fade);
  try { source.stop(t + fade + 0.05); } catch { /* Already stopped. */ }
}

async function syncMusic() {
  if (!ctx) return;
  const target = muted || ctx.state !== 'running' ? null : wantedTrack;
  if (playing?.name === target) return;
  stopPlaying();
  if (!target) return;
  let buffer;
  try { buffer = await loadTrack(target); } catch { return; }
  const stillWanted = !muted && ctx.state === 'running' && wantedTrack === target;
  if (!stillWanted || playing) return;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.6);
  source.connect(gain).connect(musicBus);
  source.start();
  playing = { name: target, source, gain };
}

/** Choose the background track: 'main', 'fast', or null for silence. */
export function setMusic(name) {
  if (wantedTrack === name) return;
  wantedTrack = name;
  syncMusic();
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
  osc.connect(amp).connect(sfxBus);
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
  crack() { tone(300, { dur: 0.45, type: 'sawtooth', gain: 0.1, slide: -240 }); tone(90, { dur: 0.3, type: 'square', gain: 0.08 }); },
  attack() { tone(70, { dur: 0.35, type: 'sawtooth', gain: 0.1, slide: 90 }); tone(196, { at: 0.12, dur: 0.1, type: 'square', gain: 0.06 }); tone(185, { at: 0.24, dur: 0.14, type: 'square', gain: 0.06 }); },
  airdrop() { [0, 5, 9, 12, 17].forEach((semi, i) => tone(660 * 2 ** (semi / 12), { at: i * 0.06, dur: 0.1, type: 'triangle', gain: 0.07 })); },
  wallet() { [0, 4, 7, 12, 7, 12].forEach((semi, i) => tone(523 * 2 ** (semi / 12), { at: i * 0.09, dur: 0.14, type: 'triangle', gain: 0.09 })); },
  over() { [0, -3, -7, -12].forEach((semi, i) => tone(330 * 2 ** (semi / 12), { at: i * 0.16, dur: 0.22, type: 'triangle', gain: 0.1 })); },
};
