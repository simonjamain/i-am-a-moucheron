import { ANTITANK } from '../elements/defenses/antitank/antitank.recipe.ts';

// Manned engineer structures, built from a Castor (docs/gameplay.md, « Défenses terrestres »).
export const FORTIFICATIONS = Object.freeze({
  antitank: ANTITANK,
});
export type FortificationKind = keyof typeof FORTIFICATIONS;
export const isFortification = (kind: unknown): kind is FortificationKind =>
  Object.hasOwn(FORTIFICATIONS, kind as PropertyKey);
