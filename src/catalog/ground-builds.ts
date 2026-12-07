import { BARRICADE } from '../elements/defenses/barricade/barricade.recipe.ts';
import { SUGAR } from '../elements/defenses/sugar/sugar.recipe.ts';
import { STICKY_TAPE } from '../elements/defenses/sticky-tape/sticky-tape.recipe.ts';
import { SENTRY } from '../elements/defenses/sentry/sentry.recipe.ts';
import { ANTITANK } from '../elements/defenses/antitank/antitank.recipe.ts';
import { groundBuildOf, type GroundBuild } from '../mechanics/buildable/buildable.rules.ts';

/** What players build on the floor and on furniture, in build-wheel order, from the recipes. */
export const GROUND_BUILDS: Readonly<Record<string, GroundBuild>> = Object.freeze(
  Object.fromEntries(
    Object.entries({
      barricade: BARRICADE,
      sugar: SUGAR,
      sticky: STICKY_TAPE,
      sentry: SENTRY,
      antitank: ANTITANK,
    }).map(([kind, recipe]) => [kind, groundBuildOf(kind, recipe)]),
  ),
);
export const groundBuild = (kind: unknown): GroundBuild | undefined =>
  typeof kind === 'string' && Object.hasOwn(GROUND_BUILDS, kind) ? GROUND_BUILDS[kind] : undefined;
/** Ground insects cannot cross a standing construction of this kind. */
export const blocksWalkers = (kind: string): boolean => !!groundBuild(kind)?.blocksWalkers;
