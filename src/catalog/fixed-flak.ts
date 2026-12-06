import { PROJECTILES } from '../mechanics/projectile/projectiles.rules.ts';
import { LIGHT_FLAK } from '../elements/defenses/light-flak/light-flak.recipe.ts';
import { RAPID_FLAK } from '../elements/defenses/rapid-flak/rapid-flak.recipe.ts';
import { HEAVY_FLAK } from '../elements/defenses/heavy-flak/heavy-flak.recipe.ts';

// Damage of one round of the high-rate DCA (the Spitfire's guns do 75).
export const RAPID_DCA_DAMAGE = PROJECTILES.rapidDca.damage;
// The fixed anti-aircraft posts, each described by its recipe in src/elements/defenses/.
// `rounds`: what it fires, machine-gun bullets in bursts or shells.
export const FIXED_DCA = Object.freeze({
  dca: LIGHT_FLAK,
  dcaRapid: RAPID_FLAK,
  dcaHeavy: HEAVY_FLAK,
});
export type FixedDcaKind = keyof typeof FIXED_DCA;
export const isFixedDca = (kind: unknown): kind is FixedDcaKind =>
  Object.hasOwn(FIXED_DCA, kind as PropertyKey);
/** A fixed DCA firing machine-gun bullets in bursts (the high-rate one), not shells. */
export const firesBullets = (kind: unknown): boolean =>
  isFixedDca(kind) && FIXED_DCA[kind].rounds === 'bullets';
