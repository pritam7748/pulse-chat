let ringInterval: number | null = null;

function getAudioCtx(): AudioContext | null {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    return Ctx ? new Ctx() : null;
  } catch {
    return null;
  }
}

export function playMessageSound(): void {
  try {
    const audio = new Audio('./sounds/pulse_msg.wav');
    audio.volume = 0.85;
    const p = audio.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => playMessageSynthFallback());
    }
    return;
  } catch {
    playMessageSynthFallback();
  }
}

function playMessageSynthFallback(): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const notes = [
      { freq: 659.25, delay: 0.0, dur: 0.22 },
      { freq: 830.61, delay: 0.09, dur: 0.24 },
      { freq: 987.77, delay: 0.18, dur: 0.36 },
    ];
    notes.forEach((n) => {
      const start = ctx.currentTime + n.delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + n.dur + 0.02);
    });
  } catch {
    // Ignore autoplay restriction
  }
}

function playRingBurst(isIncoming: boolean): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const freqs = isIncoming ? [587.33, 783.99, 987.77] : [440, 480];
    freqs.forEach((f, idx) => {
      const start = ctx.currentTime + idx * (isIncoming ? 0.11 : 0.0);
      const dur = isIncoming ? 0.22 : 0.45;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isIncoming ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(
        isIncoming ? 0.16 : 0.08,
        start + 0.02,
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    });
  } catch {
    // Ignore
  }
}

export function startRingtone(isIncoming: boolean): void {
  stopRingtone();
  playRingBurst(isIncoming);
  ringInterval = window.setInterval(
    () => playRingBurst(isIncoming),
    isIncoming ? 1600 : 2400,
  );
}

export function stopRingtone(): void {
  if (ringInterval !== null) {
    window.clearInterval(ringInterval);
    ringInterval = null;
  }
}
