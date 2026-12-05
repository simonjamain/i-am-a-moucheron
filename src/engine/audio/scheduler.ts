// Pure voice allocation: which logical sounds deserve a real voice this tick.
// No Web Audio here, so the policy is testable on plain objects.
import type { SoundState } from './types.ts';

export interface Candidate {
  /** Creation order: lower = older. */
  readonly id: number;
  readonly state: Exclude<SoundState, 'ended'>;
  readonly loop: boolean;
  readonly score: number;
}

export type Target = 'real' | 'virtual' | 'ended';

/** Where a candidate goes when it does not get (or keep) a voice. */
export const withoutVoice = (candidate: Candidate): Target =>
  candidate.loop ? 'virtual' : 'ended';

/**
 * Returns the target state of every candidate: the `slots` best scores get a
 * real voice. A score that is not above `minScore` (NaN included) never does.
 * Ties keep a playing voice first, then the oldest sound. Sorts in place.
 */
export function schedule(
  candidates: Candidate[],
  slots: number,
  minScore: number,
): Map<Candidate, Target> {
  const rank = (candidate: Candidate) => (candidate.score > minScore ? candidate.score : -Infinity);
  candidates.sort((first, second) => {
    const firstRank = rank(first),
      secondRank = rank(second);
    if (firstRank !== secondRank) return secondRank - firstRank;
    return (
      (first.state === 'real' ? 0 : 1) - (second.state === 'real' ? 0 : 1) || first.id - second.id
    );
  });
  const targets = new Map<Candidate, Target>();
  let used = 0;
  for (const candidate of candidates) {
    if (rank(candidate) > -Infinity && used < slots) {
      used++;
      targets.set(candidate, 'real');
    } else targets.set(candidate, withoutVoice(candidate));
  }
  return targets;
}
