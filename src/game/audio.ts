/**
 * All game audio, synthesised at runtime with the Web Audio API.
 *
 * There are no sound files here for the same reason paint.ts ships no tile
 * images: mismatched assets are a liability, and the whole soundtrack costs
 * fewer bytes as code than a single second of MP3 would. Three looping themes,
 * one per region, a victory fanfare for saving the princess, plus the buzzer
 * for a rejected answer.
 *
 * Two rules this module has to respect:
 *
 * 1. **Nothing touches the AudioContext until a user gesture.** Browsers start
 *    it suspended and Chrome logs a warning if you construct one on load, so
 *    the context is built lazily on the first key press or tap.
 * 2. **Scheduling never rides on requestAnimationFrame.** rAF is throttled hard
 *    in a background tab, which would stall the sequencer mid-bar. The lookahead
 *    scheduler below runs on its own interval and queues notes ahead of time, so
 *    playback stays sample-accurate regardless of what the render loop is doing.
 */

/** Concert A, the reference the equal-tempered scale is derived from. */
const A4_MIDI = 69;
const A4_HZ = 440;

/** MIDI note number -> frequency in Hz. */
const hz = (midi: number) => A4_HZ * 2 ** ((midi - A4_MIDI) / 12);

/** A step with no note. Arrays stay rectangular, which keeps them readable. */
const REST = -1;

interface Theme {
  bpm: number;
  /** One entry per eighth note. Both arrays share a length so a step indexes both. */
  lead: number[];
  bass: number[];
  leadWave: OscillatorType;
  bassWave: OscillatorType;
}

/**
 * One theme per region, keyed by level id.
 *
 * They are deliberately sparse and slow-moving. This is a puzzle game with no
 * timer -- a player may sit on one clue for minutes, and a busy loop that would
 * be fine in an action game becomes unbearable at that timescale.
 */
const THEMES: Record<number, Theme> = {
  // The Crystal Vault -- A minor pentatonic, bell-like and unhurried.
  1: {
    bpm: 84,
    leadWave: "triangle",
    bassWave: "sine",
    lead: [
      69, REST, 76, REST, 81, REST, 79, 76,
      74, REST, 72, REST, 74, REST, 76, REST,
    ],
    bass: [
      45, REST, REST, REST, 52, REST, REST, REST,
      41, REST, REST, REST, 45, REST, REST, REST,
    ],
  },
  // The Ember Wastes -- D phrygian, lower and tenser, a semitone rub on the 2nd.
  2: {
    bpm: 96,
    leadWave: "square",
    bassWave: "triangle",
    lead: [
      62, REST, 63, 65, REST, 62, REST, 60,
      62, REST, 69, REST, 67, 65, 63, REST,
    ],
    bass: [
      38, REST, REST, REST, 38, REST, 36, REST,
      43, REST, REST, REST, 41, REST, REST, REST,
    ],
  },
  // The Overgrowth -- G major pentatonic, warmer and rounder.
  3: {
    bpm: 90,
    leadWave: "triangle",
    bassWave: "sine",
    lead: [
      67, REST, 71, REST, 74, 76, 74, REST,
      71, REST, 69, REST, 67, REST, 69, 71,
    ],
    bass: [
      43, REST, REST, REST, 50, REST, REST, REST,
      48, REST, REST, REST, 43, REST, REST, REST,
    ],
  },
};

/**
 * The princess-saved fanfare. Overrides whichever regional theme was playing
 * the instant the run finishes, and stays up until the player leaves the
 * final StageCleared screen -- brighter and faster than any region theme so
 * it reads as a reward rather than a fourth area.
 */
const VICTORY_THEME: Theme = {
  bpm: 132,
  leadWave: "square",
  bassWave: "triangle",
  lead: [
    72, 76, 79, 84, 79, 76, 72, REST,
    74, 77, 81, 86, 81, 77, 74, REST,
  ],
  bass: [
    48, REST, 55, REST, 48, REST, 55, REST,
    50, REST, 57, REST, 50, REST, 57, REST,
  ],
};

/** How far ahead notes are queued, and how often the queue is topped up. */
const SCHEDULE_AHEAD_S = 0.15;
const LOOKAHEAD_MS = 25;

const MUSIC_GAIN = 0.16;
const SFX_GAIN = 0.5;
/** Music drops to this while a question is open so it does not fight reading. */
const DUCK_GAIN = 0.35;

const STORAGE_KEY = "crossword-adventure:muted";

/** Read the persisted mute preference. Safe to call during SSR. */
export function storedMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    // Private-mode Safari throws on localStorage access. Silence is not worth
    // taking the game down for.
    return false;
  }
}

type ContextCtor = typeof AudioContext;

function contextCtor(): ContextCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & { webkitAudioContext?: ContextCtor };
  return window.AudioContext ?? w.webkitAudioContext ?? null;
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;

  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private nextStepTime = 0;
  private playing = false;

  private level = 1;
  private victory = false;
  private ducked = false;
  private muted = storedMuted();
  private disposed = false;

  get isMuted() {
    return this.muted;
  }

  /**
   * Wait for a gesture, then build the context.
   *
   * Autoplay policy blocks audio started without one, and a context created
   * eagerly just sits suspended. These listeners fire once and remove themselves.
   */
  attach(target: Window = window) {
    const unlock = () => {
      target.removeEventListener("pointerdown", unlock);
      target.removeEventListener("keydown", unlock);
      target.removeEventListener("touchstart", unlock);
      this.unlock();
    };
    target.addEventListener("pointerdown", unlock);
    target.addEventListener("keydown", unlock);
    target.addEventListener("touchstart", unlock);
    this.detachUnlock = unlock;
  }

  private detachUnlock: (() => void) | null = null;

  /** Build the graph on first use, or resume it if the browser suspended it. */
  private unlock() {
    if (this.disposed) return;
    if (!this.ctx) {
      const Ctor = contextCtor();
      if (!Ctor) return; // No Web Audio: the game is silent but entirely playable.
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.ctx.destination);

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.ducked ? MUSIC_GAIN * DUCK_GAIN : MUSIC_GAIN;
      this.musicBus.connect(this.master);

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = SFX_GAIN;
      this.sfxBus.connect(this.master);
    }
    void this.ctx.resume().catch(() => undefined);
    if (this.playing) this.startScheduler();
  }

  /** Begin (or resume) the looping theme. Silent until the context exists. */
  play() {
    if (this.disposed) return;
    this.playing = true;
    this.startScheduler();
  }

  stop() {
    this.playing = false;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private startScheduler() {
    if (this.timer !== null || !this.ctx || !this.playing) return;
    this.nextStepTime = this.ctx.currentTime + 0.05;
    this.timer = setInterval(this.schedule, LOOKAHEAD_MS);
  }

  /** Switch region themes. A no-op if the level has not actually changed. */
  setLevel(level: number) {
    if (this.level === level || !THEMES[level]) return;
    this.level = level;
    // Restart the bar rather than carrying an index into an unrelated melody.
    this.step = 0;
  }

  /**
   * Switch to the victory fanfare, or back to whatever regional theme
   * `setLevel` has recorded. The engine turns this on the instant the run
   * finishes and back off when the player leaves the final StageCleared
   * screen (see `returnToTitle`).
   */
  setVictory(active: boolean) {
    if (this.victory === active) return;
    this.victory = active;
    this.step = 0;
  }

  /**
   * Duck the music while a question is open or the game is paused.
   *
   * Ducking rather than stopping: cutting the loop dead every time the player
   * bumps a gate would make 303 gates feel like 303 interruptions.
   */
  setSuspended(suspended: boolean) {
    if (this.ducked === suspended) return;
    this.ducked = suspended;
    const bus = this.musicBus;
    if (!bus || !this.ctx) return;
    const target = suspended ? MUSIC_GAIN * DUCK_GAIN : MUSIC_GAIN;
    bus.gain.cancelScheduledValues(this.ctx.currentTime);
    bus.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    try {
      window.localStorage.setItem(STORAGE_KEY, muted ? "1" : "0");
    } catch {
      // Preference simply will not persist; not worth surfacing.
    }
    if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.02);
    }
    // Unmuting is itself a gesture, so it is a fair moment to build the context.
    if (!muted) this.unlock();
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /**
   * Top up the note queue.
   *
   * Everything is scheduled against ctx.currentTime rather than played on
   * arrival, so timer jitter never reaches the output.
   */
  private readonly schedule = () => {
    const ctx = this.ctx;
    if (!ctx || !this.playing) return;
    const theme = this.victory ? VICTORY_THEME : (THEMES[this.level] ?? THEMES[1]);
    const stepDur = 60 / theme.bpm / 2; // one eighth note

    // A tab that was backgrounded long enough leaves nextStepTime in the past,
    // which would schedule a burst of catch-up notes all at once.
    if (this.nextStepTime < ctx.currentTime) this.nextStepTime = ctx.currentTime + 0.02;

    while (this.nextStepTime < ctx.currentTime + SCHEDULE_AHEAD_S) {
      const i = this.step % theme.lead.length;
      const lead = theme.lead[i];
      const bass = theme.bass[i];
      if (lead !== REST) {
        this.note(hz(lead), this.nextStepTime, stepDur * 0.9, theme.leadWave, 0.5);
      }
      if (bass !== REST) {
        // Bass sustains across the rests that follow it, which is what gives the
        // loop a floor instead of a series of blips.
        this.note(hz(bass), this.nextStepTime, stepDur * 3.6, theme.bassWave, 0.75);
      }
      this.step = (this.step + 1) % theme.lead.length;
      this.nextStepTime += stepDur;
    }
  };

  /** One enveloped note. The ramps exist to stop the oscillator clicking. */
  private note(
    frequency: number,
    at: number,
    duration: number,
    wave: OscillatorType,
    peak: number,
    bus: GainNode | null = this.musicBus,
  ) {
    const ctx = this.ctx;
    if (!ctx || !bus) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(frequency, at);

    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(peak, at + 0.012);
    // exponentialRamp cannot reach 0, hence the epsilon floor.
    env.gain.exponentialRampToValueAtTime(0.0001, at + duration);

    osc.connect(env);
    env.connect(bus);
    osc.start(at);
    osc.stop(at + duration + 0.03);
    // Nodes are one-shot; dropping the references lets them be collected.
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
  }

  /**
   * A rejected answer: two descending square blips.
   *
   * Falling rather than rising, and dissonant rather than tuned to the theme, so
   * it reads as "no" without needing to be loud about it.
   */
  wrongAnswer() {
    this.unlock(); // typing an answer is a gesture, so this is allowed to start audio
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const t = ctx.currentTime + 0.01;
    this.note(220, t, 0.13, "square", 0.32, this.sfxBus);
    this.note(165, t + 0.12, 0.22, "square", 0.32, this.sfxBus);
  }

  /** Tear down completely. The engine calls this on unmount. */
  dispose() {
    this.disposed = true;
    this.stop();
    if (this.detachUnlock) {
      window.removeEventListener("pointerdown", this.detachUnlock);
      window.removeEventListener("keydown", this.detachUnlock);
      window.removeEventListener("touchstart", this.detachUnlock);
      this.detachUnlock = null;
    }
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    void ctx?.close().catch(() => undefined);
  }
}
