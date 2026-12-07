// Every character appearance's model data: the default (cowboy) bundled, the others loaded on
// demand. Literal specifiers so Vite can split them into chunks.
import type { AppearanceId } from '../../mechanics/appearance/appearance.rules.ts';
import type { CharacterData } from '../../mechanics/appearance/client/character.view.ts';

export { CHARACTER_DATA as DEFAULT_CHARACTER } from '../../elements/characters/cowboy/client/cowboy.data.ts';

export const CHARACTER_LOADERS: Partial<
  Record<AppearanceId, () => Promise<{ CHARACTER_DATA: CharacterData }>>
> = {
  frontier: () => import('../../elements/characters/frontier/client/frontier.data.ts'),
  'sky-pilot': () => import('../../elements/characters/sky-pilot/client/sky-pilot.data.ts'),
  toby: () => import('../../elements/characters/toby/client/toby.data.ts'),
  sunny: () => import('../../elements/characters/sunny/client/sunny.data.ts'),
  aviator: () => import('../../elements/characters/aviator/client/aviator.data.ts'),
  signaler: () => import('../../elements/characters/signaler/client/signaler.data.ts'),
  operator: () => import('../../elements/characters/operator/client/operator.data.ts'),
};
