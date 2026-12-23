export type RpgSoundId =
  | 'vote'
  | 'move'
  | 'power'
  | 'chat_send'
  | 'chat_receive'
  | 'challenge_start'
  | 'challenge_pass'
  | 'challenge_fail'
  | 'silence_hit'
  | 'silence_pass'
  | 'silence_fail'
  | 'ending_good'
  | 'ending_bad'
  | 'defeat'
  | 'teacher_join'
  | 'teacher_start'
  | 'teacher_alert'
  | 'teacher_pause'
  | 'teacher_finish';

export interface ToneStep {
  wave: OscillatorType;
  freqStart: number;
  freqEnd?: number;
  delaySec: number;
  durationSec: number;
  gain: number;
}

export const SOUND_MUTE_STORAGE_KEY = 'je_rpg_sound_muted_v1';

const SOUND_RECIPES: Record<RpgSoundId, ToneStep[]> = {
  vote: [
    { wave: 'triangle', freqStart: 520, freqEnd: 620, delaySec: 0, durationSec: 0.065, gain: 0.09 },
  ],
  move: [
    { wave: 'sine', freqStart: 360, freqEnd: 420, delaySec: 0, durationSec: 0.09, gain: 0.1 },
    { wave: 'sine', freqStart: 480, freqEnd: 560, delaySec: 0.08, durationSec: 0.11, gain: 0.1 },
  ],
  power: [
    { wave: 'sine', freqStart: 523.25, delaySec: 0, durationSec: 0.24, gain: 0.08 },
    { wave: 'triangle', freqStart: 659.25, delaySec: 0.05, durationSec: 0.24, gain: 0.07 },
    { wave: 'sine', freqStart: 783.99, freqEnd: 1046.5, delaySec: 0.1, durationSec: 0.28, gain: 0.07 },
  ],
  chat_send: [
    { wave: 'sine', freqStart: 640, freqEnd: 820, delaySec: 0, durationSec: 0.06, gain: 0.06 },
  ],
  chat_receive: [
    { wave: 'sine', freqStart: 740, delaySec: 0, durationSec: 0.08, gain: 0.065 },
    { wave: 'sine', freqStart: 980, delaySec: 0.06, durationSec: 0.09, gain: 0.055 },
  ],
  challenge_start: [
    { wave: 'triangle', freqStart: 330, delaySec: 0, durationSec: 0.14, gain: 0.1 },
    { wave: 'sawtooth', freqStart: 277.18, freqEnd: 246.94, delaySec: 0.13, durationSec: 0.22, gain: 0.055 },
  ],
  challenge_pass: [
    { wave: 'triangle', freqStart: 523.25, delaySec: 0, durationSec: 0.12, gain: 0.1 },
    { wave: 'triangle', freqStart: 659.25, delaySec: 0.09, durationSec: 0.12, gain: 0.1 },
    { wave: 'sine', freqStart: 783.99, delaySec: 0.18, durationSec: 0.24, gain: 0.11 },
  ],
  challenge_fail: [
    { wave: 'sawtooth', freqStart: 220, freqEnd: 145, delaySec: 0, durationSec: 0.18, gain: 0.06 },
    { wave: 'sawtooth', freqStart: 175, freqEnd: 110, delaySec: 0.12, durationSec: 0.24, gain: 0.055 },
  ],
  silence_hit: [
    { wave: 'sine', freqStart: 680, freqEnd: 880, delaySec: 0, durationSec: 0.05, gain: 0.08 },
  ],
  silence_pass: [
    { wave: 'sine', freqStart: 587.33, delaySec: 0, durationSec: 0.1, gain: 0.1 },
    { wave: 'sine', freqStart: 880, delaySec: 0.08, durationSec: 0.2, gain: 0.11 },
  ],
  silence_fail: [
    { wave: 'square', freqStart: 260, freqEnd: 190, delaySec: 0, durationSec: 0.14, gain: 0.05 },
    { wave: 'square', freqStart: 210, freqEnd: 130, delaySec: 0.14, durationSec: 0.22, gain: 0.05 },
  ],
  ending_good: [
    { wave: 'triangle', freqStart: 523.25, delaySec: 0, durationSec: 0.16, gain: 0.09 },
    { wave: 'triangle', freqStart: 659.25, delaySec: 0.11, durationSec: 0.16, gain: 0.09 },
    { wave: 'triangle', freqStart: 783.99, delaySec: 0.22, durationSec: 0.16, gain: 0.09 },
    { wave: 'sine', freqStart: 1046.5, delaySec: 0.33, durationSec: 0.42, gain: 0.1 },
  ],
  ending_bad: [
    { wave: 'triangle', freqStart: 392, freqEnd: 349.23, delaySec: 0, durationSec: 0.2, gain: 0.085 },
    { wave: 'triangle', freqStart: 329.63, freqEnd: 261.63, delaySec: 0.2, durationSec: 0.35, gain: 0.08 },
  ],
  defeat: [
    { wave: 'sawtooth', freqStart: 196, freqEnd: 110, delaySec: 0, durationSec: 0.45, gain: 0.06 },
    { wave: 'triangle', freqStart: 146.83, freqEnd: 82.41, delaySec: 0.12, durationSec: 0.55, gain: 0.07 },
  ],
  teacher_join: [
    { wave: 'sine', freqStart: 587.33, delaySec: 0, durationSec: 0.09, gain: 0.075 },
    { wave: 'sine', freqStart: 880, delaySec: 0.07, durationSec: 0.12, gain: 0.065 },
  ],
  teacher_start: [
    { wave: 'triangle', freqStart: 440, delaySec: 0, durationSec: 0.11, gain: 0.09 },
    { wave: 'triangle', freqStart: 554.37, delaySec: 0.09, durationSec: 0.11, gain: 0.09 },
    { wave: 'triangle', freqStart: 659.25, delaySec: 0.18, durationSec: 0.22, gain: 0.1 },
  ],
  teacher_alert: [
    { wave: 'square', freqStart: 780, delaySec: 0, durationSec: 0.08, gain: 0.05 },
    { wave: 'square', freqStart: 580, delaySec: 0.1, durationSec: 0.12, gain: 0.05 },
  ],
  teacher_pause: [
    { wave: 'sine', freqStart: 420, freqEnd: 340, delaySec: 0, durationSec: 0.09, gain: 0.075 },
  ],
  teacher_finish: [
    { wave: 'sine', freqStart: 523.25, delaySec: 0, durationSec: 0.14, gain: 0.09 },
    { wave: 'sine', freqStart: 659.25, delaySec: 0.1, durationSec: 0.14, gain: 0.09 },
    { wave: 'sine', freqStart: 783.99, delaySec: 0.2, durationSec: 0.14, gain: 0.09 },
    { wave: 'sine', freqStart: 1046.5, delaySec: 0.3, durationSec: 0.36, gain: 0.1 },
  ],
};

export function getAllSoundIds(): RpgSoundId[] {
  return Object.keys(SOUND_RECIPES) as RpgSoundId[];
}

export function getSoundRecipe(id: RpgSoundId): readonly ToneStep[] {
  return SOUND_RECIPES[id];
}

export function loadSoundMuted(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(SOUND_MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveSoundMuted(muted: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(SOUND_MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage quota/access errors
  }
}

let cachedCtx: AudioContext | null = null;
let mutedState: boolean | null = null;

function isMuted(): boolean {
  if (mutedState === null) mutedState = loadSoundMuted();
  return mutedState;
}

export function setSoundMuted(muted: boolean): void {
  mutedState = muted;
  saveSoundMuted(muted);
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!cachedCtx || cachedCtx.state === 'closed') {
    cachedCtx = new Ctor();
  }
  if (cachedCtx.state === 'suspended') {
    void cachedCtx.resume().catch(() => {});
  }
  return cachedCtx;
}

export function playRpgSound(id: RpgSoundId, force = false): boolean {
  if (!force && isMuted()) return false;
  const recipe = SOUND_RECIPES[id];
  if (!recipe || recipe.length === 0) return false;
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    const now = ctx.currentTime;
    for (const step of recipe) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = step.wave;
      const t0 = now + step.delaySec;
      const t1 = t0 + step.durationSec;
      osc.frequency.setValueAtTime(step.freqStart, t0);
      if (step.freqEnd && step.freqEnd !== step.freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, step.freqEnd), t1);
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(step.gain, t0 + Math.min(0.015, step.durationSec * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, t1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t1 + 0.02);
    }
    return true;
  } catch {
    return false;
  }
}
