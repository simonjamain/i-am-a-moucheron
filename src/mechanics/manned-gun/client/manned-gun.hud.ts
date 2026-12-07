// A manned gun's HUD (anti-aircraft posts, anti-materiel gun), from its recipe: its command
// help and the two rails src/app/client/hud.ts shows while a player serves it.
import { fuseOf, mannedGun } from '../manned-gun.rules.ts';
import { rangeReadout } from '../../heavy-gun/fuse.input.ts';
import { MAP } from '../../../common/scale.ts';
import { formatDistance, wholeCount } from '../../../common/units.ts';

/** What the gun of that station kind fires, as the HUD counts it. */
export const roundsLabel = (kind: string | undefined): string =>
  mannedGun(kind)?.rounds === 'bullets' ? 'Balles' : 'Obus';

/** The controls of the post: aim, its fuse if the player sets one, fire. */
export function mannedGunHints(kind: string | undefined): string[] {
  const fuse = fuseOf(kind);
  return [
    'Souris : viser',
    ...(fuse === 'time'
      ? ['Maj/Ctrl, [ ] ou molette : fusée']
      : fuse === 'proximity'
        ? ['Molette : proximité']
        : []),
    `Clic : ${roundsLabel(kind).toLowerCase()}`,
  ];
}

/** What a station's rails show besides its kind. */
export interface StationPanelContext {
  rounds: number;
  ready: boolean;
  /** Time fuse setting of the light flak, in its own units (rangeReadout). */
  range: number;
  /** Proximity fuse setting (reference metres). */
  proximity: number;
  health: string;
}
/** A station's two rails; `readout` draws the time fuse's gauge. */
export interface StationPanel {
  scope: string;
  left: string[];
  right: string[];
  readout?: { metres: number; fraction: number };
}

/** The rails of the station a player serves: its fuse (or the aim) left, its rounds right. */
export function stationPanel(kind: string, context: StationPanelContext): StationPanel {
  const fuse = fuseOf(kind);
  const readout = fuse === 'time' ? rangeReadout(context.range) : undefined;
  const left = readout
    ? ['FUSÉE', formatDistance(MAP.metres(readout.metres)), context.health]
    : fuse === 'proximity'
      ? ['PROXIMITÉ', formatDistance(MAP.metres(context.proximity)), context.health]
      : ['VISÉE', context.health];
  const right = [
    roundsLabel(kind).toUpperCase(),
    `${wholeCount(context.rounds)}/${mannedGun(kind)?.ammo ?? 0}`,
    context.ready ? 'Prêt' : 'Recharge',
  ];
  return { scope: kind, left, right, ...(readout && { readout }) };
}
