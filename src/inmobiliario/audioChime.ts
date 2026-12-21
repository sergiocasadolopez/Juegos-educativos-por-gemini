let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playTone(
  frequency: number,
  durationSec: number,
  gainPeak = 0.08,
  type: OscillatorType = 'sine',
  delaySec = 0,
): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  } catch {
    // Ignore audio playback errors when blocked by browser policy
  }
}

export function playWarningChime(remainingSec: number): void {
  if (remainingSec === 10) {
    playTone(660, 0.16, 0.07, 'sine', 0);
    playTone(880, 0.22, 0.07, 'sine', 0.14);
  } else if (remainingSec <= 3 && remainingSec >= 1) {
    playTone(520, 0.12, 0.06, 'triangle', 0);
  }
}

export function playTurnLockedChime(): void {
  playTone(440, 0.18, 0.08, 'triangle', 0);
  playTone(330, 0.28, 0.08, 'triangle', 0.15);
}

export function playTurnResolvedChime(): void {
  playTone(523.25, 0.15, 0.06, 'sine', 0);
  playTone(659.25, 0.15, 0.06, 'sine', 0.1);
  playTone(783.99, 0.28, 0.06, 'sine', 0.2);
}
