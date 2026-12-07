// What a player taking a manned gun (anti-aircraft post, heavy gun) is told and starts with.
// The texts are shown to the player.

export interface MannedPost {
  /** Aim pitch when the player takes the post (radians). */
  readonly startPitch: number;
  /** Shown instead of the post's own name when the player takes it. */
  readonly title?: string;
  /** Its controls, shown when the player takes it. */
  readonly controls: string;
  /** What its magazine holds, as the HUD counts it. */
  readonly rounds: string;
  /** A time fuse, set with the wheel or [ ] (its controls panel is shown). */
  readonly timeFuse?: true;
  /** A proximity fuse, set with the wheel. */
  readonly proximityFuse?: true;
}
const ANTI_AIRCRAFT: MannedPost = {
  startPitch: 0.2,
  controls: 'Molette / [ ] : fusée · Clic : obus',
  rounds: 'Obus',
  timeFuse: true,
};
const MANNED_POSTS: Readonly<Record<string, MannedPost>> = Object.freeze({
  dca: ANTI_AIRCRAFT,
  dcaRapid: { startPitch: 0.2, controls: 'Clic : balles', rounds: 'Balles' },
  dcaHeavy: {
    startPitch: 0.2,
    controls: 'Molette : proximité · Clic : obus',
    rounds: 'Obus',
    proximityFuse: true,
  },
  antitank: {
    startPitch: 0.05,
    title: 'Canon lourd',
    controls: 'Souris : pointer (lent) · Clic : obus',
    rounds: 'Obus',
  },
});
/** The post of that kind; an unknown kind is told as the anti-aircraft gun, without its fuse. */
export const mannedPost = (kind: string | undefined): MannedPost =>
  (kind !== undefined && Object.hasOwn(MANNED_POSTS, kind) && MANNED_POSTS[kind]) || {
    ...ANTI_AIRCRAFT,
    timeFuse: undefined,
  };
