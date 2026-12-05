// Drift-free chronometer + Web Audio API 10s pre-minute roll beeper
// 100% static / offline / GitHub Pages & Android PWA compatible

export class AudioBeeper {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  /**
   * Play a synthesized Oblivion-style HUD beep.
   * @param {'countdown'|'minute'|'test'} kind
   */
  beep(kind = 'countdown') {
    if (this.muted && kind !== 'test') return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (kind === 'minute') {
      // Distinct crisp two-tone chime on exact minute roll (01:00, 02:00, ...)
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1046.5, now); // C6
      osc.frequency.setValueAtTime(1318.5, now + 0.09); // E6
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.24, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    } else {
      // Crisp 880Hz tactical countdown pulse (10s..1s before minute roll)
      osc.type = 'sine';
      osc.frequency.setValueAtTime(kind === 'test' ? 987.77 : 880, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.18, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    }

    return true;
  }
}

/**
 * Pure helper determining beep & pre-roll state for any elapsed whole second.
 * Beeps at 10 seconds before each minute roll: seconds 50, 51, ..., 59
 * and chimes on the exact minute roll: seconds 60, 120, 180, ...
 */
export function evaluateMinuteRollSignal(wholeSeconds) {
  if (wholeSeconds <= 0) {
    return { inPreRoll: false, secondsToRoll: 60, beepKind: null, minuteCount: 0 };
  }
  const secInMinute = wholeSeconds % 60;
  const minuteCount = Math.floor(wholeSeconds / 60);

  if (secInMinute === 0) {
    return { inPreRoll: false, secondsToRoll: 0, beepKind: 'minute', minuteCount };
  }
  if (secInMinute >= 50) {
    return {
      inPreRoll: true,
      secondsToRoll: 60 - secInMinute,
      beepKind: 'countdown',
      minuteCount
    };
  }
  return {
    inPreRoll: false,
    secondsToRoll: 60 - secInMinute,
    beepKind: null,
    minuteCount
  };
}

export function formatChronoMs(ms) {
  const safe = Math.max(0, Math.floor(ms));
  const totalSec = Math.floor(safe / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const tenths = Math.floor((safe % 1000) / 100);
  return {
    text: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`,
    wholeSeconds: totalSec,
    secInMinute: secs,
    minuteProgress: (safe % 60000) / 60000
  };
}

export class SessionChronometer {
  constructor({ onTick, onSignal, beeper }) {
    this.onTick = onTick;
    this.onSignal = onSignal;
    this.beeper = beeper || new AudioBeeper();
    this.running = false;
    this.accumulatedMs = 0;
    this.startedAt = 0;
    this.lastBeepedSecond = 0;
    this.rafId = null;
    this.intervalId = null;
    this.wakeLock = null;
  }

  getElapsedMs() {
    if (!this.running) return this.accumulatedMs;
    return this.accumulatedMs + (performance.now() - this.startedAt);
  }

  async requestWakeLock() {
    try {
      if ('wakeLock' in navigator && !this.wakeLock) {
        this.wakeLock = await navigator.wakeLock.request('screen');
        this.wakeLock.addEventListener('release', () => {
          this.wakeLock = null;
        });
      }
    } catch {
      // Silent fallback if unsupported or denied
    }
  }

  releaseWakeLock() {
    try {
      if (this.wakeLock) {
        this.wakeLock.release().catch(() => {});
        this.wakeLock = null;
      }
    } catch {
      // ignore
    }
  }

  start() {
    if (this.running) return;
    this.beeper.ensureContext();
    this.running = true;
    this.startedAt = performance.now();
    this.requestWakeLock();
    this._scheduleLoop();
    this._tick();
  }

  stop() {
    if (!this.running) return;
    this.accumulatedMs = this.getElapsedMs();
    this.running = false;
    this._clearLoop();
    this.releaseWakeLock();
    this._tick();
  }

  reset() {
    this.running = false;
    this.accumulatedMs = 0;
    this.startedAt = 0;
    this.lastBeepedSecond = 0;
    this._clearLoop();
    this.releaseWakeLock();
    this._tick();
  }

  /**
   * Utility for testing or jumping to a specific elapsed time (ms).
   */
  setElapsedMs(ms) {
    const clamped = Math.max(0, Number(ms) || 0);
    this.accumulatedMs = clamped;
    if (this.running) {
      this.startedAt = performance.now();
    }
    this.lastBeepedSecond = Math.floor(clamped / 1000) - 1;
    this._tick();
  }

  _scheduleLoop() {
    this._clearLoop();
    // Use both rAF (smooth visual ring) and 200ms interval fallback (keeps beeps firing even in backgrounded tabs)
    const frame = () => {
      if (!this.running) return;
      this._tick();
      this.rafId = requestAnimationFrame(frame);
    };
    this.rafId = requestAnimationFrame(frame);
    this.intervalId = setInterval(() => {
      if (this.running) this._tick();
    }, 200);
  }

  _clearLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  _tick() {
    const elapsedMs = this.getElapsedMs();
    const formatted = formatChronoMs(elapsedMs);
    const signal = evaluateMinuteRollSignal(formatted.wholeSeconds);

    if (this.running && formatted.wholeSeconds > this.lastBeepedSecond) {
      // Catch up cleanly if a tick skipped a second
      for (let s = Math.max(1, this.lastBeepedSecond + 1); s <= formatted.wholeSeconds; s++) {
        const sig = evaluateMinuteRollSignal(s);
        if (sig.beepKind) {
          this.beeper.beep(sig.beepKind);
          if (this.onSignal) this.onSignal({ second: s, ...sig });
        }
      }
      this.lastBeepedSecond = formatted.wholeSeconds;
    }

    if (this.onTick) {
      this.onTick({
        running: this.running,
        elapsedMs,
        ...formatted,
        ...signal
      });
    }
  }
}
