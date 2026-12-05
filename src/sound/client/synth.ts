// Procedural sounds of the game: every effect is synthesised, no audio file. Each sound is a
// recipe: its length, its catalogue level and the sample it plays at each instant.

/** What a recipe reads at each sample. */
interface Instant {
  /** Seconds since the start. */
  seconds: number;
  /** Fraction of the sound played, 0 to 1. */
  progress: number;
  /** White noise in [-1, 1], and the same noise low-passed. */
  noise: number;
  low: number;
}
interface Recipe {
  readonly duration: number;
  readonly level: number;
  /** The sample before its envelope. */
  readonly sample: (instant: Instant, duration: number) => number;
  /** Gain over time; a strike that decays when not given. */
  readonly envelope?: (instant: Instant, duration: number) => number;
}

const TAU = 2 * Math.PI;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
/** A short attack, then a quadratic decay (the one-shot sounds). */
const strike = ({ seconds, progress }: Instant) =>
  Math.min(1, seconds / 0.004) * (1 - progress) ** 2;
const flat = () => 1;
const siren = ({ seconds }: Instant, duration: number) =>
  Math.min(1, seconds / 0.15, (duration - seconds) / 0.4);
/** Notes played one after the other over the sound. */
const melody =
  (notes: readonly number[]) =>
  ({ seconds, progress }: Instant) =>
    Math.sin(
      seconds * TAU * notes[Math.min(notes.length - 1, Math.floor(progress * notes.length))],
    ) * 0.45;
const knock =
  (frequency: number) =>
  ({ seconds, low }: Instant) =>
    low * 2.3 + Math.sin(seconds * frequency * TAU) * Math.exp(-seconds * 12) * 0.6;
const chime =
  (frequency: (seconds: number) => number) =>
  ({ seconds }: Instant) =>
    Math.sin(seconds * frequency(seconds) * TAU) * 0.3 + Math.sin(seconds * 330 * TAU) * 0.18;

const recipes = {
  alarm: {
    duration: 3.2,
    level: 0.3,
    envelope: siren,
    // The siren swells in and out: its envelope is in the sample, and applied again.
    sample: (instant, duration) => {
      const phase =
        TAU * 440 * instant.seconds - (160 / 0.45) * Math.cos(TAU * 0.45 * instant.seconds);
      return (Math.sin(phase) * 0.55 + Math.sin(phase * 2) * 0.18) * siren(instant, duration);
    },
  },
  ambience: {
    duration: 4,
    level: 0.035,
    envelope: flat,
    sample: ({ seconds, low }) =>
      low * 0.2 + Math.sin(seconds * TAU * 60) * 0.12 + Math.sin(seconds * TAU * 120) * 0.04,
  },
  board: { duration: 0.55, level: 0.2, sample: melody([330, 440, 550]) },
  exit: { duration: 0.35, level: 0.17, sample: melody([440, 330]) },
  clear: { duration: 1.1, level: 0.24, sample: melody([440, 550, 660]) },
  defeat: { duration: 1.5, level: 0.25, sample: melody([330, 260, 180]) },
  dollar: {
    duration: 0.26,
    level: 0.2,
    envelope: ({ seconds, progress }) => Math.min(1, seconds / 0.003) * (1 - progress) ** 0.65,
    sample: ({ seconds, progress }) => {
      const frequency = [1046.5, 1318.5, 1568, 2093][Math.min(3, Math.floor(progress * 4))];
      return (
        Math.sin(TAU * frequency * seconds) * 0.55 + Math.sin(2 * TAU * frequency * seconds) * 0.14
      );
    },
  },
  confirm: { duration: 0.18, level: 0.16, sample: melody([880]) },
  ricochet: {
    duration: 0.28,
    level: 0.19,
    sample: ({ seconds, noise }) =>
      Math.sin(TAU * (1700 * seconds - 1600 * seconds * seconds)) * 0.45 + noise * 0.1,
  },
  tick: { duration: 0.1, level: 0.14, sample: melody([880]) },
  flak: {
    duration: 0.45,
    level: 0.38,
    sample: ({ seconds, low }) =>
      low * 2 * Math.exp(-seconds * 9) +
      Math.sin(TAU * 55 * seconds) * 0.45 * Math.exp(-seconds * 8),
  },
  dive: {
    duration: 1,
    level: 0.22,
    envelope: flat,
    sample: ({ seconds, low }) =>
      0.4 * Math.sin(TAU * 420 * seconds) + 0.2 * Math.sin(TAU * 840 * seconds) + low * 0.2,
  },
  engine: {
    duration: 1,
    level: 0.16,
    envelope: flat,
    sample: ({ seconds, low }) =>
      0.3 * Math.sin(seconds * 80 * TAU) +
      0.18 * Math.sin(seconds * 160 * TAU) +
      low * 0.7 * (0.7 + 0.3 * Math.sin(seconds * 24 * TAU)),
  },
  insect: {
    duration: 1,
    level: 0.12,
    envelope: flat,
    sample: ({ seconds, low }) =>
      0.3 * Math.sin(seconds * 210 * TAU) + 0.12 * Math.sin(seconds * 420 * TAU) + low * 0.25,
  },
  // Air rubbing along stalling wings: hissing noise, fluttering at whole hertz (seamless 1 s loop).
  airflow: {
    duration: 1,
    level: 0.2,
    envelope: flat,
    sample: ({ seconds, noise, low }) =>
      0.55 * (noise - low) * (0.72 + 0.28 * Math.sin(seconds * 7 * TAU)) +
      0.3 * low * (0.6 + 0.4 * Math.sin(seconds * 3 * TAU)),
  },
  shot: {
    duration: 0.13,
    level: 0.28,
    sample: ({ seconds, noise }) =>
      noise * 0.55 * Math.exp(-seconds * 35) +
      Math.sin(seconds * (180 - 280 * seconds) * TAU) * 0.4 * Math.exp(-seconds * 25),
  },
  // Seamless 1 s loop of twelve rounds (the Gatling's 12 rounds/s): one voice for a whole burst.
  gatling: {
    duration: 1,
    level: 0.24,
    envelope: flat,
    sample: ({ seconds, noise, low }) => {
      // Every component repeats at k/12 s, so the loop is seamless at any rate multiple of 12.
      const round = seconds % (1 / 12);
      const attack = Math.min(1, round / 0.0008);
      return (
        0.6 *
        (attack *
          (noise * 0.6 * Math.exp(-round * 110) +
            Math.sin(TAU * 95 * round) * 0.7 * Math.exp(-round * 45) +
            Math.sin(TAU * 1650 * round) * 0.16 * Math.exp(-round * 60)) +
          Math.sin(seconds * 48 * TAU) * 0.14 +
          Math.sin(seconds * 132 * TAU) * 0.07 +
          low * 0.25 * (0.6 + 0.4 * Math.sin(seconds * 12 * TAU)))
      );
    },
  },
  impact: { duration: 0.24, level: 0.35, sample: knock(65) },
  crash: { duration: 0.8, level: 0.4, sample: knock(42) },
  step: {
    duration: 0.1,
    level: 0.11,
    sample: ({ seconds, low }) =>
      low * 1.7 + Math.sin(seconds * 100 * TAU) * Math.exp(-seconds * 40) * 0.25,
  },
  paper: {
    duration: 0.28,
    level: 0.17,
    sample: ({ seconds, noise, low }) =>
      (noise - low) * 0.32 * (0.5 + 0.5 * Math.sin(seconds * 47)),
  },
  fall: {
    duration: 4,
    level: 0.22,
    envelope: ({ seconds }, duration) =>
      Math.min(1, seconds / 0.06) * Math.min(1, (duration - seconds) * 3),
    sample: ({ seconds, progress, low }) => {
      const frequency = 800 * (1 - progress) ** 1.6 + 80;
      return (
        0.4 * Math.sin(TAU * (800 * seconds - 90 * seconds * seconds)) +
        0.15 * Math.sin(TAU * frequency * seconds) +
        low * 0.35
      );
    },
  },
  stamp: {
    duration: 0.22,
    level: 0.24,
    sample: ({ seconds, noise }) =>
      Math.sin(seconds * 340 * TAU) * Math.exp(-seconds * 35) * 0.35 +
      noise * 0.35 * Math.exp(-seconds * 28) +
      Math.sin(seconds * 90 * TAU) * 0.4,
  },
  spawn: { duration: 0.7, level: 0.18, sample: chime((seconds) => 260 + 140 * seconds) },
  wave: { duration: 0.8, level: 0.17, sample: chime(() => 220) },
  dash: {
    duration: 0.18,
    level: 0.13,
    sample: ({ progress, low }) => low * 1.7 * Math.sin(Math.PI * progress),
  },
} satisfies Record<string, Recipe>;

export type SoundKind = keyof typeof recipes;
export const AUDIO_PROFILES: Readonly<Record<SoundKind, Recipe>> = recipes;

export function synthesize(kind: SoundKind, sampleRate = 24000): Float32Array<ArrayBuffer> {
  const recipe: Recipe | undefined = recipes[kind];
  if (!recipe) throw Error('Unknown sound');
  const envelope = recipe.envelope ?? strike;
  const samples = new Float32Array(Math.round(recipe.duration * sampleRate));
  let seed = 12345;
  const instant: Instant = { seconds: 0, progress: 0, noise: 0, low: 0 };
  for (let sampleIndex = 0; sampleIndex < samples.length; sampleIndex++) {
    instant.seconds = sampleIndex / sampleRate;
    instant.progress = sampleIndex / samples.length;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    instant.noise = seed / 2147483648 - 1;
    instant.low += 0.08 * (instant.noise - instant.low);
    const value = recipe.sample(instant, recipe.duration) * envelope(instant, recipe.duration);
    samples[sampleIndex] = clamp(value, -0.95, 0.95);
  }
  return samples;
}
