// Sound, synthesised with WebAudio and nothing else: no audio files ship
// with the game. An engine hum whose pitch follows the player's speed, a
// beep for each countdown lamp, a higher beep for green, and a little
// three-note flourish at the flag. The audio context only starts after a
// gesture (a key press or click), as browsers require.

export function createAudio() {
  let context = null;
  let engineOscillator = null;
  let engineGain = null;
  let muted = false;

  /** Build the context on first use (called from a key or click handler). */
  function ensure() {
    if (context !== null) return true;
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      engineOscillator = context.createOscillator();
      engineOscillator.type = 'sawtooth';
      engineOscillator.frequency.value = 60;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      engineOscillator.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(context.destination);
      engineOscillator.start();
      return true;
    } catch {
      return false;
    }
  }

  /** A short beep: `frequency` in Hz, `length` in seconds, `when` from now. */
  function beep(frequency, length, when = 0, volume = 0.16) {
    if (context === null || muted) return;
    const start = context.currentTime + when;
    const oscillator = context.createOscillator();
    oscillator.type = 'square';
    oscillator.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + length);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + length + 0.02);
  }

  return {
    /** Call from any user gesture so later sounds are allowed to play. */
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
    },
    /** The engine hum follows speed 0..1 and the muted flag. */
    engine(speed01, racing) {
      if (context === null || engineOscillator === null || engineGain === null) return;
      const target = muted || !racing ? 0 : 0.035 + speed01 * 0.05;
      engineGain.gain.setTargetAtTime(target, context.currentTime, 0.08);
      engineOscillator.frequency.setTargetAtTime(58 + speed01 * 190, context.currentTime, 0.06);
    },
    /** One lamp of the countdown. */
    countBeep() {
      beep(440, 0.14);
    },
    /** The green light. */
    goBeep() {
      beep(880, 0.3);
    },
    /** The chequered flag: three rising notes. */
    fanfare() {
      beep(523, 0.14, 0);
      beep(659, 0.14, 0.14);
      beep(784, 0.32, 0.28);
    },
    /** Flip the mute; returns the new state. */
    toggleMute() {
      muted = !muted;
      if (engineGain !== null && context !== null) {
        engineGain.gain.setTargetAtTime(0, context.currentTime, 0.02);
      }
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
