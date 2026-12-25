/**
 * Web Audio API Egyptian Ahwa (قهوة بلدي) background music & subtle SFX engine.
 *
 * Synthesizes a warm, zero-dependency Egyptian café atmosphere:
 * - Plucked Oud melody in Maqam Hijaz on D (filtered triangle/sawtooth + subtle vibrato & warm room echo)
 * - Gentle Darbuka / Tabla percussion on a classic Maksoum / Baladi 4/4 groove (Dum / Tak / Ka)
 * - Soft harmonic D-A drone pad for cozy café warmth
 */

const STORAGE_KEY = 'ahwa_cyber_kings_muted';
const TARGET_MASTER_GAIN = 0.25;
const FADE_SECONDS = 0.5;

// Tempo: 94 BPM (relaxing Baladi / Maksoum groove)
const BPM = 94;
const SIXTEENTH_SEC = 60 / BPM / 4;
const LOOKAHEAD_MS = 60;
const SCHEDULE_AHEAD_SEC = 0.18;

export type AhwaSfxType = 'coin' | 'serve' | 'click' | 'win';

// Maqam Hijaz on D frequencies (Hz)
const NOTE = {
  D3: 146.83,
  A3: 220.0,
  Bb3: 233.08,
  C4: 261.63,
  D4: 293.66,
  Eb4: 311.13,
  Fs4: 369.99,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  C5: 523.25,
  D5: 587.33,
  Eb5: 622.25,
  Fs5: 739.99,
  A5: 880.0,
  D6: 1174.66,
  E6: 1318.51,
  B5: 987.77,
} as const;

interface OudNoteEvent {
  /** Step index inside the 128-step (8-bar) cycle */
  step: number;
  /** Fundamental frequency in Hz */
  freq: number;
  /** Duration in 16th-note steps */
  len: number;
  /** Velocity multiplier (0..1) */
  vel?: number;
}

/**
 * 8-bar (128 sixteenth-note steps) Maqam Hijaz Oud melody.
 * Crafted as 4 cozy 2-bar phrases with breathing room like a live café Oud player.
 */
const OUD_MELODY: readonly OudNoteEvent[] = [
  // Phrase A (Bars 1-2, steps 0..31): Classic Hijaz ascent & answer
  { step: 0, freq: NOTE.D4, len: 3, vel: 0.9 },
  { step: 3, freq: NOTE.Eb4, len: 1, vel: 0.72 },
  { step: 4, freq: NOTE.Fs4, len: 4, vel: 0.95 },
  { step: 8, freq: NOTE.G4, len: 2, vel: 0.85 },
  { step: 10, freq: NOTE.A4, len: 4, vel: 1.0 },
  { step: 14, freq: NOTE.G4, len: 2, vel: 0.78 },

  { step: 16, freq: NOTE.Fs4, len: 3, vel: 0.9 },
  { step: 19, freq: NOTE.G4, len: 1, vel: 0.72 },
  { step: 20, freq: NOTE.Fs4, len: 2, vel: 0.85 },
  { step: 22, freq: NOTE.Eb4, len: 2, vel: 0.82 },
  { step: 24, freq: NOTE.D4, len: 6, vel: 0.92 },

  // Phrase B (Bars 3-4, steps 32..63): Upper Hijaz flourish
  { step: 32, freq: NOTE.Fs4, len: 2, vel: 0.82 },
  { step: 34, freq: NOTE.G4, len: 2, vel: 0.86 },
  { step: 36, freq: NOTE.A4, len: 4, vel: 0.98 },
  { step: 40, freq: NOTE.Bb4, len: 2, vel: 0.9 },
  { step: 42, freq: NOTE.A4, len: 2, vel: 0.84 },
  { step: 44, freq: NOTE.G4, len: 4, vel: 0.88 },

  { step: 48, freq: NOTE.Fs4, len: 2, vel: 0.86 },
  { step: 50, freq: NOTE.G4, len: 2, vel: 0.82 },
  { step: 52, freq: NOTE.A4, len: 2, vel: 0.9 },
  { step: 54, freq: NOTE.Fs4, len: 2, vel: 0.84 },
  { step: 56, freq: NOTE.Eb4, len: 2, vel: 0.82 },
  { step: 58, freq: NOTE.D4, len: 5, vel: 0.92 },

  // Phrase C (Bars 5-6, steps 64..95): Expressive taqsim-style lift & descent
  { step: 64, freq: NOTE.A4, len: 3, vel: 0.92 },
  { step: 67, freq: NOTE.Bb4, len: 1, vel: 0.78 },
  { step: 68, freq: NOTE.C5, len: 2, vel: 0.88 },
  { step: 70, freq: NOTE.D5, len: 4, vel: 1.0 },
  { step: 74, freq: NOTE.C5, len: 2, vel: 0.82 },
  { step: 76, freq: NOTE.Bb4, len: 4, vel: 0.88 },

  { step: 80, freq: NOTE.A4, len: 3, vel: 0.92 },
  { step: 83, freq: NOTE.G4, len: 1, vel: 0.74 },
  { step: 84, freq: NOTE.Fs4, len: 2, vel: 0.88 },
  { step: 86, freq: NOTE.G4, len: 2, vel: 0.84 },
  { step: 88, freq: NOTE.A4, len: 6, vel: 0.95 },

  // Phrase D (Bars 7-8, steps 96..127): Warm resolving cadence to tonic D4
  { step: 96, freq: NOTE.G4, len: 2, vel: 0.85 },
  { step: 98, freq: NOTE.Fs4, len: 2, vel: 0.88 },
  { step: 100, freq: NOTE.Eb4, len: 2, vel: 0.84 },
  { step: 102, freq: NOTE.D4, len: 2, vel: 0.86 },
  { step: 104, freq: NOTE.C4, len: 2, vel: 0.76 },
  { step: 106, freq: NOTE.Eb4, len: 2, vel: 0.82 },
  { step: 108, freq: NOTE.Fs4, len: 4, vel: 0.9 },

  { step: 112, freq: NOTE.Eb4, len: 2, vel: 0.82 },
  { step: 114, freq: NOTE.D4, len: 2, vel: 0.84 },
  { step: 116, freq: NOTE.A3, len: 2, vel: 0.75 },
  { step: 118, freq: NOTE.D4, len: 8, vel: 0.94 },
];

const OUD_BY_STEP = new Map<number, OudNoteEvent>();
for (const ev of OUD_MELODY) {
  OUD_BY_STEP.set(ev.step, ev);
}

const TOTAL_CYCLE_STEPS = 128;

/**
 * Classic Egyptian Maksoum 16-step pattern (D-T- -T D-T-):
 *   0: D, 2: T, 6: T, 8: D, 10: k, 12: T, 14: k
 * Bar 4 / Bar 8 alternate subtly with Baladi (D D - T D - T -) for organic feel.
 */
type TablaHit = 'D' | 'T' | 'k' | null;

const MAKSOUM_BAR: readonly TablaHit[] = [
  'D', null, 'T', null,
  null, null, 'T', null,
  'D', null, 'k', null,
  'T', null, 'k', null,
];

const BALADI_BAR: readonly TablaHit[] = [
  'D', null, 'D', null,
  null, null, 'T', null,
  'D', null, null, null,
  'T', null, 'k', 'k',
];

// ── Module singleton state ────────────────────────────────────────────────────

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let musicBus: GainNode | null = null;
let oudEchoInput: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

let muted: boolean = readInitialMuted();
let isLoopRunning = false;
let schedulerTimer: number | null = null;
let fadeStopTimer: number | null = null;
let nextStepTime = 0;
let currentStep = 0;

let gestureListenersAttached = false;
let hasUserGesture = false;

const subscribers = new Set<(muted: boolean) => void>();

// ── Persistence & Subscriptions ───────────────────────────────────────────────

function readInitialMuted(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function persistMuted(value: boolean): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, value ? 'true' : 'false');
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function notifySubscribers(): void {
  for (const fn of subscribers) {
    try {
      fn(muted);
    } catch {
      // Never let one listener break others
    }
  }
}

export function isMuted(): boolean {
  return muted;
}

export function subscribeAudio(fn: (isMutedState: boolean) => void): () => void {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

// ── AudioContext & Bus Initialization ─────────────────────────────────────────

function getAudioContextCtor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & { webkitAudioContext?: new () => AudioContext };
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

function ensureAudioGraph(): AudioContext | null {
  if (audioCtx) return audioCtx;

  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;

  const ctx = new Ctor();

  // Gentle compressor prevents any harsh peaks
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -14;
  compressor.knee.value = 18;
  compressor.ratio.value = 3;
  compressor.attack.value = 0.01;
  compressor.release.value = 0.2;

  const master = ctx.createGain();
  master.gain.value = 0.0001;

  const bus = ctx.createGain();
  bus.gain.value = 1.0;

  // Warm café room slap-echo for the Oud
  const echoIn = ctx.createGain();
  echoIn.gain.value = 0.18;

  const delay = ctx.createDelay(0.5);
  delay.delayTime.value = 0.21;

  const echoFilter = ctx.createBiquadFilter();
  echoFilter.type = 'lowpass';
  echoFilter.frequency.value = 1150;

  const echoFeedback = ctx.createGain();
  echoFeedback.gain.value = 0.24;

  echoIn.connect(delay);
  delay.connect(echoFilter);
  echoFilter.connect(bus);
  echoFilter.connect(echoFeedback);
  echoFeedback.connect(delay);

  bus.connect(master);
  master.connect(compressor);
  compressor.connect(ctx.destination);

  // Pre-build a 1-second white noise buffer for Darbuka Tak/Ka transients
  const sampleRate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, sampleRate, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }

  audioCtx = ctx;
  masterGain = master;
  musicBus = bus;
  oudEchoInput = echoIn;
  noiseBuffer = buffer;

  return ctx;
}

// ── Synthesis Voices ──────────────────────────────────────────────────────────

/**
 * Plucked Egyptian Oud voice:
 * Warm triangle + soft detuned sawtooth through a decaying lowpass filter,
 * with subtle vibrato on sustained notes and a touch of room echo.
 */
function playOudNote(time: number, freq: number, durationSec: number, velocity = 0.9): void {
  if (!audioCtx || !musicBus || !oudEchoInput) return;

  const ctx = audioCtx;
  const oscMain = ctx.createOscillator();
  const oscBody = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  const bodyMix = ctx.createGain();

  oscMain.type = 'triangle';
  oscMain.frequency.setValueAtTime(freq, time);

  // Subtle second string harmonic (oud courses are paired strings)
  oscBody.type = 'sawtooth';
  oscBody.frequency.setValueAtTime(freq, time);
  oscBody.detune.setValueAtTime(3.5, time);
  bodyMix.gain.value = 0.24;

  // Plucked string brightness decay
  filter.type = 'lowpass';
  filter.Q.value = 2.2;
  filter.frequency.setValueAtTime(Math.min(2600, freq * 5.2), time);
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(420, freq * 1.55),
    time + Math.min(0.42, durationSec * 0.85),
  );

  // Gentle vibrato on held notes
  let lfo: OscillatorNode | null = null;
  if (durationSec >= 0.42) {
    lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(5.1, time);
    lfoGain.gain.setValueAtTime(0.01, time);
    lfoGain.gain.linearRampToValueAtTime(5.5, time + 0.22);
    lfo.connect(lfoGain);
    lfoGain.connect(oscMain.detune);
    lfoGain.connect(oscBody.detune);
    lfo.start(time);
    lfo.stop(time + durationSec + 0.12);
  }

  // Smooth pluck envelope (no clicks)
  const peakGain = 0.26 * velocity;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(peakGain, time + 0.01);
  gain.gain.exponentialRampToValueAtTime(peakGain * 0.42, time + 0.14);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + durationSec + 0.1);

  oscMain.connect(filter);
  oscBody.connect(bodyMix);
  bodyMix.connect(filter);
  filter.connect(gain);

  gain.connect(musicBus);
  gain.connect(oudEchoInput);

  const stopAt = time + durationSec + 0.14;
  oscMain.start(time);
  oscBody.start(time);
  oscMain.stop(stopAt);
  oscBody.stop(stopAt);
}

/**
 * Darbuka / Tabla voice:
 * - 'D' (Dum): warm resonant sub-thump
 * - 'T' (Tak): crisp soft rim slap
 * - 'k' (Ka): light ghost tap
 */
function playTablaHit(time: number, hit: Exclude<TablaHit, null>): void {
  if (!audioCtx || !musicBus || !noiseBuffer) return;

  const ctx = audioCtx;

  if (hit === 'D') {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, time);
    osc.frequency.exponentialRampToValueAtTime(66, time + 0.13);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.28, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(musicBus);

    osc.start(time);
    osc.stop(time + 0.24);
    return;
  }

  // 'T' (Tak) or 'k' (Ka)
  const isTak = hit === 'T';

  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;

  const bandpass = ctx.createBiquadFilter();
  bandpass.type = 'bandpass';
  bandpass.frequency.setValueAtTime(isTak ? 2400 : 3300, time);
  bandpass.Q.setValueAtTime(isTak ? 2.4 : 3.4, time);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, time);
  noiseGain.gain.linearRampToValueAtTime(isTak ? 0.11 : 0.048, time + 0.003);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, time + (isTak ? 0.075 : 0.04));

  noise.connect(bandpass);
  bandpass.connect(noiseGain);
  noiseGain.connect(musicBus);

  noise.start(time);
  noise.stop(time + 0.09);

  if (isTak) {
    // Subtle rim ping for authentic Darbuka Tak
    const ping = ctx.createOscillator();
    const pingGain = ctx.createGain();
    ping.type = 'triangle';
    ping.frequency.setValueAtTime(780, time);
    ping.frequency.exponentialRampToValueAtTime(370, time + 0.045);

    pingGain.gain.setValueAtTime(0.0001, time);
    pingGain.gain.linearRampToValueAtTime(0.055, time + 0.003);
    pingGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);

    ping.connect(pingGain);
    pingGain.connect(musicBus);

    ping.start(time);
    ping.stop(time + 0.065);
  }
}

/**
 * Warm harmonic D3 + A3 café drone pad, gently breathing every 2 bars.
 */
function playWarmDrone(time: number, durationSec: number): void {
  if (!audioCtx || !musicBus) return;

  const ctx = audioCtx;
  const oscRoot = ctx.createOscillator();
  const oscFifth = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  oscRoot.type = 'sine';
  oscRoot.frequency.setValueAtTime(NOTE.D3, time);

  oscFifth.type = 'triangle';
  oscFifth.frequency.setValueAtTime(NOTE.A3, time);

  const fifthGain = ctx.createGain();
  fifthGain.gain.value = 0.4;

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(380, time);

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(0.06, time + 0.7);
  gain.gain.setValueAtTime(0.055, time + Math.max(0.8, durationSec - 0.8));
  gain.gain.linearRampToValueAtTime(0.0001, time + durationSec + 0.15);

  oscRoot.connect(filter);
  oscFifth.connect(fifthGain);
  fifthGain.connect(filter);
  filter.connect(gain);
  gain.connect(musicBus);

  const stopAt = time + durationSec + 0.2;
  oscRoot.start(time);
  oscFifth.start(time);
  oscRoot.stop(stopAt);
  oscFifth.stop(stopAt);
}

// ── Lookahead Step Scheduler ──────────────────────────────────────────────────

function scheduleStep(step: number, time: number): void {
  const barIndex = Math.floor(step / 16); // 0..7
  const stepInBar = step % 16;

  // 1. Oud melody
  const oudEvent = OUD_BY_STEP.get(step);
  if (oudEvent) {
    playOudNote(time, oudEvent.freq, oudEvent.len * SIXTEENTH_SEC * 1.15, oudEvent.vel ?? 0.9);
  }

  // 2. Darbuka / Tabla Maksoum & Baladi groove
  const pattern = barIndex === 3 || barIndex === 7 ? BALADI_BAR : MAKSOUM_BAR;
  const hit = pattern[stepInBar];
  if (hit) {
    playTablaHit(time, hit);
  }

  // 3. Soft warm drone pad every 2 bars (32 steps)
  if (step % 32 === 0) {
    playWarmDrone(time, 32 * SIXTEENTH_SEC);
  }
}

function schedulerTick(): void {
  if (!audioCtx || !isLoopRunning || muted) return;
  if (audioCtx.state !== 'running') return;

  const now = audioCtx.currentTime;

  // If the tab was backgrounded, jump forward cleanly instead of burst-playing missed notes
  if (nextStepTime < now - 0.35) {
    nextStepTime = now + 0.05;
  }

  while (nextStepTime < now + SCHEDULE_AHEAD_SEC) {
    scheduleStep(currentStep, nextStepTime);
    nextStepTime += SIXTEENTH_SEC;
    currentStep = (currentStep + 1) % TOTAL_CYCLE_STEPS;
  }
}

function startMusicLoop(): void {
  if (muted) return;
  const ctx = ensureAudioGraph();
  if (!ctx || !masterGain) return;

  if (fadeStopTimer !== null) {
    window.clearTimeout(fadeStopTimer);
    fadeStopTimer = null;
  }

  const startAfterResume = () => {
    if (muted || !audioCtx || !masterGain) return;

    const now = audioCtx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
    masterGain.gain.linearRampToValueAtTime(TARGET_MASTER_GAIN, now + FADE_SECONDS);

    if (!isLoopRunning) {
      isLoopRunning = true;
      nextStepTime = now + 0.06;
    }

    if (schedulerTimer === null) {
      schedulerTimer = window.setInterval(schedulerTick, LOOKAHEAD_MS);
    }
  };

  if (ctx.state === 'suspended') {
    void ctx.resume().then(startAfterResume).catch(() => {
      // Autoplay blocked until a valid user gesture arrives
    });
  } else {
    startAfterResume();
  }
}

function stopMusicLoopWithFade(): void {
  if (fadeStopTimer !== null) {
    window.clearTimeout(fadeStopTimer);
    fadeStopTimer = null;
  }

  if (!audioCtx || !masterGain) {
    clearSchedulerTimer();
    isLoopRunning = false;
    return;
  }

  const now = audioCtx.currentTime;
  masterGain.gain.cancelScheduledValues(now);
  masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
  masterGain.gain.linearRampToValueAtTime(0.0001, now + FADE_SECONDS);

  fadeStopTimer = window.setTimeout(() => {
    fadeStopTimer = null;
    if (muted) {
      clearSchedulerTimer();
      isLoopRunning = false;
    }
  }, Math.round(FADE_SECONDS * 1000) + 40);
}

function clearSchedulerTimer(): void {
  if (schedulerTimer !== null) {
    window.clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

function handleFirstUserGesture(): void {
  hasUserGesture = true;
  detachGestureListeners();
  if (!muted) {
    startMusicLoop();
  }
}

function detachGestureListeners(): void {
  if (!gestureListenersAttached || typeof window === 'undefined') return;
  gestureListenersAttached = false;
  window.removeEventListener('pointerdown', handleFirstUserGesture);
  window.removeEventListener('keydown', handleFirstUserGesture);
}

/**
 * Attaches one-time pointerdown/keydown listeners (idempotent across StrictMode mounts)
 * so the Egyptian Ahwa music starts gently on the user's first interaction if unmuted.
 */
export function initAudioOnFirstGesture(): void {
  if (typeof window === 'undefined') return;

  if (hasUserGesture) {
    if (!muted && !isLoopRunning) {
      startMusicLoop();
    }
    return;
  }

  if (gestureListenersAttached) return;
  gestureListenersAttached = true;

  window.addEventListener('pointerdown', handleFirstUserGesture, { passive: true });
  window.addEventListener('keydown', handleFirstUserGesture, { passive: true });
}

/**
 * Toggles mute state, persists to localStorage, notifies subscribers,
 * and smoothly fades music out or in over 0.5s.
 */
export function toggleMute(): boolean {
  hasUserGesture = true;
  detachGestureListeners();

  muted = !muted;
  persistMuted(muted);

  if (muted) {
    stopMusicLoopWithFade();
  } else {
    startMusicLoop();
  }

  notifySubscribers();
  return muted;
}

/**
 * Optional subtle Web Audio SFX helper (respects mute state).
 */
export function playSfx(type: AhwaSfxType): void {
  if (muted) return;
  const ctx = ensureAudioGraph();
  if (!ctx || !masterGain) return;

  if (ctx.state === 'suspended') {
    if (!hasUserGesture) return;
    void ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;

  if (type === 'click') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(580, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.035);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.08, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
    return;
  }

  if (type === 'coin') {
    const notes = [NOTE.B5, NOTE.E6];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.065;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(g);
      g.connect(masterGain!);
      osc.start(t);
      osc.stop(t + 0.2);
    });
    return;
  }

  if (type === 'serve') {
    const notes = [NOTE.G4, NOTE.D5];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.06;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(g);
      g.connect(masterGain!);
      osc.start(t);
      osc.stop(t + 0.18);
    });
    return;
  }

  // 'win' — celebratory Hijaz arpeggio
  const winNotes = [NOTE.D5, NOTE.Fs5, NOTE.A5, NOTE.D6];
  winNotes.forEach((freq, idx) => {
    const t = now + idx * 0.075;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.15, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    osc.connect(g);
    g.connect(masterGain!);
    osc.start(t);
    osc.stop(t + 0.28);
  });
}
