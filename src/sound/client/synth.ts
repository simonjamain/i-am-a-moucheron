// Procedural sounds of the game: every effect is synthesised, no audio file. Each sound is a
// recipe: its length, its catalogue level and the sample it plays at each instant.

/** What a recipe reads at each sample. */
interface Instant {
  /** Seconds since the start. */
  t: number;
  /** Fraction of the sound played, 0 to 1. */
  u: number;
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
const strike = ({ t, u }: Instant) => Math.min(1, t / 0.004) * (1 - u) ** 2;
const flat = () => 1;
const siren = ({ t }: Instant, duration: number) => Math.min(1, t / 0.15, (duration - t) / 0.4);
/** Notes played one after the other over the sound. */
const melody =
  (notes: readonly number[]) =>
  ({ t, u }: Instant) =>
    Math.sin(t * TAU * notes[Math.min(notes.length - 1, Math.floor(u * notes.length))]) * 0.45;
const knock =
  (frequency: number) =>
  ({ t, low }: Instant) =>
    low * 2.3 + Math.sin(t * frequency * TAU) * Math.exp(-t * 12) * 0.6;
const chime =
  (frequency: (t: number) => number) =>
  ({ t }: Instant) =>
    Math.sin(t * frequency(t) * TAU) * 0.3 + Math.sin(t * 330 * TAU) * 0.18;

const recipes = {
  alarm: {
    duration: 3.2,
    level: 0.3,
    envelope: siren,
    // The siren swells in and out: its envelope is in the sample, and applied again.
    sample: (instant, duration) => {
      const phase = TAU * 440 * instant.t - (160 / 0.45) * Math.cos(TAU * 0.45 * instant.t);
      return (Math.sin(phase) * 0.55 + Math.sin(phase * 2) * 0.18) * siren(instant, duration);
    },
  },
  ambience: {
    duration: 4,
    level: 0.035,
    envelope: flat,
    sample: ({ t, low }) =>
      low * 0.2 + Math.sin(t * TAU * 60) * 0.12 + Math.sin(t * TAU * 120) * 0.04,
  },
  board: { duration: 0.55, level: 0.2, sample: melody([330, 440, 550]) },
  exit: { duration: 0.35, level: 0.17, sample: melody([440, 330]) },
  clear: { duration: 1.1, level: 0.24, sample: melody([440, 550, 660]) },
  defeat: { duration: 1.5, level: 0.25, sample: melody([330, 260, 180]) },
  dollar: {
    duration: 0.26,
    level: 0.2,
    envelope: ({ t, u }) => Math.min(1, t / 0.003) * (1 - u) ** 0.65,
    sample: ({ t, u }) => {
      const frequency = [1046.5, 1318.5, 1568, 2093][Math.min(3, Math.floor(u * 4))];
      return Math.sin(TAU * frequency * t) * 0.55 + Math.sin(2 * TAU * frequency * t) * 0.14;
    },
  },
  confirm: { duration: 0.18, level: 0.16, sample: melody([880]) },
  ricochet: {
    duration: 0.28,
    level: 0.19,
    sample: ({ t, noise }) => Math.sin(TAU * (1700 * t - 1600 * t * t)) * 0.45 + noise * 0.1,
  },
  tick: { duration: 0.1, level: 0.14, sample: melody([880]) },
  flak: {
    duration: 0.45,
    level: 0.38,
    sample: ({ t, low }) =>
      low * 2 * Math.exp(-t * 9) + Math.sin(TAU * 55 * t) * 0.45 * Math.exp(-t * 8),
  },
  dive: {
    duration: 1,
    level: 0.22,
    envelope: flat,
    sample: ({ t, low }) =>
      0.4 * Math.sin(TAU * 420 * t) + 0.2 * Math.sin(TAU * 840 * t) + low * 0.2,
  },
  engine: {
    duration: 1,
    level: 0.16,
    envelope: flat,
    sample: ({ t, low }) =>
      0.3 * Math.sin(t * 80 * TAU) +
      0.18 * Math.sin(t * 160 * TAU) +
      low * 0.7 * (0.7 + 0.3 * Math.sin(t * 24 * TAU)),
  },
  insect: {
    duration: 1,
    level: 0.12,
    envelope: flat,
    sample: ({ t, low }) =>
      0.3 * Math.sin(t * 210 * TAU) + 0.12 * Math.sin(t * 420 * TAU) + low * 0.25,
  },
  // Air rubbing along stalling wings: hissing noise, fluttering at whole hertz (seamless 1 s loop).
  airflow: {
    duration: 1,
    level: 0.2,
    envelope: flat,
    sample: ({ t, noise, low }) =>
      0.55 * (noise - low) * (0.72 + 0.28 * Math.sin(t * 7 * TAU)) +
      0.3 * low * (0.6 + 0.4 * Math.sin(t * 3 * TAU)),
  },
  shot: {
    duration: 0.13,
    level: 0.28,
    sample: ({ t, noise }) =>
      noise * 0.55 * Math.exp(-t * 35) +
      Math.sin(t * (180 - 280 * t) * TAU) * 0.4 * Math.exp(-t * 25),
  },
  // Seamless 1 s loop of twelve rounds (the Gatling's 12 rounds/s): one voice for a whole burst.
  gatling: {
    duration: 1,
    level: 0.24,
    envelope: flat,
    sample: ({ t, noise, low }) => {
      // Every component repeats at k/12 s, so the loop is seamless at any rate multiple of 12.
      const round = t % (1 / 12);
      const attack = Math.min(1, round / 0.0008);
      return (
        0.6 *
        (attack *
          (noise * 0.6 * Math.exp(-round * 110) +
            Math.sin(TAU * 95 * round) * 0.7 * Math.exp(-round * 45) +
            Math.sin(TAU * 1650 * round) * 0.16 * Math.exp(-round * 60)) +
          Math.sin(t * 48 * TAU) * 0.14 +
          Math.sin(t * 132 * TAU) * 0.07 +
          low * 0.25 * (0.6 + 0.4 * Math.sin(t * 12 * TAU)))
      );
    },
  },
  impact: { duration: 0.24, level: 0.35, sample: knock(65) },
  crash: { duration: 0.8, level: 0.4, sample: knock(42) },
  step: {
    duration: 0.1,
    level: 0.11,
    sample: ({ t, low }) => low * 1.7 + Math.sin(t * 100 * TAU) * Math.exp(-t * 40) * 0.25,
  },
  paper: {
    duration: 0.28,
    level: 0.17,
    sample: ({ t, noise, low }) => (noise - low) * 0.32 * (0.5 + 0.5 * Math.sin(t * 47)),
  },
  fall: {
    duration: 4,
    level: 0.22,
    envelope: ({ t }, duration) => Math.min(1, t / 0.06) * Math.min(1, (duration - t) * 3),
    sample: ({ t, u, low }) => {
      const frequency = 800 * (1 - u) ** 1.6 + 80;
      return (
        0.4 * Math.sin(TAU * (800 * t - 90 * t * t)) +
        0.15 * Math.sin(TAU * frequency * t) +
        low * 0.35
      );
    },
  },
  stamp: {
    duration: 0.22,
    level: 0.24,
    sample: ({ t, noise }) =>
      Math.sin(t * 340 * TAU) * Math.exp(-t * 35) * 0.35 +
      noise * 0.35 * Math.exp(-t * 28) +
      Math.sin(t * 90 * TAU) * 0.4,
  },
  spawn: { duration: 0.7, level: 0.18, sample: chime((t) => 260 + 140 * t) },
  wave: { duration: 0.8, level: 0.17, sample: chime(() => 220) },
  dash: {
    duration: 0.18,
    level: 0.13,
    sample: ({ u, low }) => low * 1.7 * Math.sin(Math.PI * u),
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
  const instant: Instant = { t: 0, u: 0, noise: 0, low: 0 };
  for (let sampleIndex = 0; sampleIndex < samples.length; sampleIndex++) {
    instant.t = sampleIndex / sampleRate;
    instant.u = sampleIndex / samples.length;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    instant.noise = seed / 2147483648 - 1;
    instant.low += 0.08 * (instant.noise - instant.low);
    const value = recipe.sample(instant, recipe.duration) * envelope(instant, recipe.duration);
    samples[sampleIndex] = clamp(value, -0.95, 0.95);
  }
  return samples;
}
