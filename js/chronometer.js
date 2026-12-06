// Guided Hold & Rest Interval Timer + Web Audio API HUD Cues
// Pure client-side ES module (GitHub Pages & offline Android PWA compatible)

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
   * Play distinct Oblivion HUD synthesized cues.
   * @param {'countdown'|'holdComplete'|'go'|'sessionComplete'|'test'} kind
   */
  beep(kind = 'countdown') {
    if (this.muted && kind !== 'test') return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;

    const now = ctx.currentTime;
    const playTone = (freq, startOffset, dur, type = 'sine', peak = 0.2) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peak, now + startOffset + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.02);
    };

    if (kind === 'holdComplete') {
      // Warm rising two-tone chime (Hold done!)
      playTone(880, 0, 0.12, 'triangle', 0.22);
      playTone(1318.5, 0.11, 0.2, 'triangle', 0.24);
    } else if (kind === 'go') {
      // Crisp bright GO cue (Prep / Rest finished!)
      playTone(1046.5, 0, 0.09, 'sine', 0.22);
      playTone(1567.98, 0.09, 0.18, 'triangle', 0.24);
    } else if (kind === 'sessionComplete') {
      // 3-note completion arpeggio
      playTone(1046.5, 0, 0.12, 'triangle', 0.22);
      playTone(1318.5, 0.12, 0.12, 'triangle', 0.22);
      playTone(1567.98, 0.24, 0.28, 'triangle', 0.26);
    } else {
      // Crisp tactical countdown pulse (final 5s or 3s)
      playTone(kind === 'test' ? 987.77 : 880, 0, 0.1, 'sine', 0.18);
    }

    return true;
  }
}

/**
 * Parse hold/flow duration in seconds from a target string like "30s hold", "45s flow", "1m hold", "1:30".
 * Returns null for purely rep-based targets like "6–8 controlled reps".
 */
export function parseHoldSecondsFromTarget(targetStr) {
  const s = String(targetStr || '').trim().toLowerCase();
  if (!s) return null;

  // MM:SS format (e.g., "1:30")
  const colonMatch = s.match(/(\d+)\s*:\s*(\d{1,2})/);
  if (colonMatch) {
    const secs = parseInt(colonMatch[1], 10) * 60 + parseInt(colonMatch[2], 10);
    return secs > 0 ? secs : null;
  }

  // Seconds format (e.g., "30s", "45 sec", "40 seconds")
  const secMatch = s.match(/(\d+)\s*(?:s|sec|secs|second|seconds)\b/);
  if (secMatch) {
    const secs = parseInt(secMatch[1], 10);
    return secs > 0 ? secs : null;
  }

  // Minutes format (e.g., "1m", "2 min")
  const minMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)\b/);
  if (minMatch) {
    const secs = Math.round(parseFloat(minMatch[1]) * 60);
    return secs > 0 ? secs : null;
  }

  return null;
}

/**
 * Warning beep window: final 5 seconds, automatically clamped to 3s for phases <= 10s (e.g. 5s prep or 10s set rest).
 */
export function getWarningWindowSeconds(phaseDurationSec) {
  return phaseDurationSec <= 10 ? 3 : 5;
}

export function formatCountdownMs(ms) {
  const safe = Math.max(0, Math.ceil(ms / 100) * 100);
  const totalSec = Math.floor(safe / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const tenths = Math.floor((safe % 1000) / 100);
  return {
    text: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`,
    wholeRemainingSec: Math.ceil(Math.max(0, ms) / 1000)
  };
}

export function formatElapsedClock(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Drift-free Guided Interval & Hold Timer
 * Phases: 'idle' | 'prep' | 'hold' | 'set_rest' | 'exercise_rest' | 'rep_wait' | 'complete'
 */
export class GuidedWorkoutTimer {
  constructor({ onTick, onPhaseComplete, beeper }) {
    this.onTick = onTick;
    this.onPhaseComplete = onPhaseComplete;
    this.beeper = beeper || new AudioBeeper();

    this.phase = 'idle';
    this.running = false;
    this.phaseDurationMs = 30000;
    this.phaseElapsedMs = 0;
    this.sessionElapsedMs = 0;
    this.lastFrameAt = 0;
    this.lastBeepedRemainingSec = null;

    this.rafId = null;
    this.intervalId = null;
    this.wakeLock = null;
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
      // silent fallback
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

  /**
   * Load a phase and optionally start it immediately.
   */
  loadPhase(phase, durationSec, autoStart = false) {
    this.running = false;
    this._clearLoop();
    this.phase = phase;
    this.phaseDurationMs = Math.max(0, Math.round((Number(durationSec) || 0) * 1000));
    this.phaseElapsedMs = 0;
    this.lastBeepedRemainingSec = null;

    if (autoStart && this.phaseDurationMs > 0) {
      this.start();
    } else {
      this.emitTick();
    }
  }

  start() {
    if (this.running) return;
    if (this.phase === 'rep_wait' || this.phase === 'complete') return;
    if (this.phaseDurationMs <= 0) return;

    this.beeper.ensureContext();
    this.running = true;
    this.lastFrameAt = performance.now();
    this.requestWakeLock();
    this._scheduleLoop();
    this._step();
  }

  stop() {
    if (!this.running) return;
    this._advanceClock();
    this.running = false;
    this._clearLoop();
    this.releaseWakeLock();
    this.emitTick();
  }

  reset(defaultHoldSec = 30) {
    this.running = false;
    this.phase = 'idle';
    this.phaseDurationMs = Math.max(5, Number(defaultHoldSec) || 30) * 1000;
    this.phaseElapsedMs = 0;
    this.sessionElapsedMs = 0;
    this.lastBeepedRemainingSec = null;
    this._clearLoop();
    this.releaseWakeLock();
    this.emitTick();
  }

  skipPhase() {
    if (this.phase === 'idle' || this.phase === 'complete') return;
    const finishedPhase = this.phase;
    this._advanceClock();
    this.running = false;
    this._clearLoop();
    this.phaseElapsedMs = this.phaseDurationMs;
    this.lastBeepedRemainingSec = 0;
    if (this.onPhaseComplete) {
      this.onPhaseComplete(finishedPhase, { skipped: true });
    }
  }

  /**
   * Advance elapsed time programmatically (useful for deterministic testing).
   */
  advanceMsForTest(ms) {
    if (!this.running) return;
    this.phaseElapsedMs += ms;
    this.sessionElapsedMs += ms;
    this.lastFrameAt = performance.now();
    this._evaluateState();
  }

  _scheduleLoop() {
    this._clearLoop();
    const frame = () => {
      if (!this.running) return;
      this._step();
      this.rafId = requestAnimationFrame(frame);
    };
    this.rafId = requestAnimationFrame(frame);
    this.intervalId = setInterval(() => {
      if (this.running) this._step();
    }, 150);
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

  _advanceClock() {
    if (!this.running) return;
    const now = performance.now();
    const delta = Math.max(0, now - this.lastFrameAt);
    this.lastFrameAt = now;
    this.phaseElapsedMs += delta;
    this.sessionElapsedMs += delta;
  }

  _step() {
    this._advanceClock();
    this._evaluateState();
  }

  _evaluateState() {
    const remainingMs = Math.max(0, this.phaseDurationMs - this.phaseElapsedMs);
    const phaseDurSec = Math.round(this.phaseDurationMs / 1000);
    const warnWindow = getWarningWindowSeconds(phaseDurSec);
    const wholeRem = Math.ceil(remainingMs / 1000);

    // Emit countdown beep once per second inside the warning window (e.g., 5, 4, 3, 2, 1 or 3, 2, 1)
    if (this.running && remainingMs > 0 && wholeRem >= 1 && wholeRem <= warnWindow) {
      if (this.lastBeepedRemainingSec === null || wholeRem < this.lastBeepedRemainingSec) {
        this.beeper.beep('countdown');
        this.lastBeepedRemainingSec = wholeRem;
      }
    }

    if (this.running && remainingMs <= 0) {
      const finishedPhase = this.phase;
      this.running = false;
      this._clearLoop();
      this.emitTick();
      if (this.onPhaseComplete) {
        this.onPhaseComplete(finishedPhase, { skipped: false });
      }
      return;
    }

    this.emitTick();
  }

  getSnapshot() {
    const remainingMs = Math.max(0, this.phaseDurationMs - this.phaseElapsedMs);
    const formatted = formatCountdownMs(remainingMs);
    const phaseDurSec = Math.round(this.phaseDurationMs / 1000);
    const warnWindow = getWarningWindowSeconds(phaseDurSec);
    const inWarning = this.running && remainingMs > 0 && formatted.wholeRemainingSec <= warnWindow;
    const progress = this.phaseDurationMs > 0 ? Math.min(1, this.phaseElapsedMs / this.phaseDurationMs) : 0;

    return {
      phase: this.phase,
      running: this.running,
      phaseDurationSec: phaseDurSec,
      remainingMs,
      remainingText: formatted.text,
      wholeRemainingSec: formatted.wholeRemainingSec,
      warnWindow,
      inWarning,
      progress,
      sessionElapsedMs: this.sessionElapsedMs,
      sessionElapsedText: formatElapsedClock(this.sessionElapsedMs)
    };
  }

  emitTick() {
    if (this.onTick) {
      this.onTick(this.getSnapshot());
    }
  }
}
