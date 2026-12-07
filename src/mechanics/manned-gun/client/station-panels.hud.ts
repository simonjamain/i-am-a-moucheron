// The equipment HUD of each manned station (fixed AA guns, anti-materiel howitzer): the two
// rails src/app/client/hud.ts shows while a player serves it.
import { HEAVY } from '../../magazine/armament.rules.ts';
import { PROJECTILES } from '../../projectile/projectiles.rules.ts';
import { rangeReadout } from '../../heavy-gun/fuse.input.ts';
import { MAP } from '../../../common/scale.ts';
import { formatDistance, wholeCount } from '../../../common/units.ts';
import { FIXED_DCA } from '../../../catalog/fixed-flak.ts';
import { FORTIFICATIONS } from '../../../catalog/fortifications.ts';

/** What a station's rails show besides its kind. */
export interface StationPanelContext {
  rounds: number;
  ready: boolean;
  /** Fuse distance of the light flak, in its own units (rangeReadout). */
  range: number;
  /** Proximity fuse of the heavy flak (reference metres). */
  proximity: number;
  health: string;
}
/** A station's two rails; `readout` draws the light flak's fuse gauge. */
export interface StationPanel {
  scope: string;
  left: string[];
  right: string[];
  readout?: { metres: number; fraction: number };
}

const antitank = ({ rounds, ready, health }: StationPanelContext): StationPanel => ({
  scope: 'antitank',
  left: ['CANON LOURD', 'Élévation −5° à +40°', 'Pointage 45°/s', health],
  right: [
    'ARMEMENT',
    ready ? 'PRÊT' : 'RECHARGE',
    `Obus ${wholeCount(rounds)}/${FORTIFICATIONS.antitank.ammo}`,
    `Impact : ${FORTIFICATIONS.antitank.damage} dégâts · rayon ${formatDistance(HEAVY.antitank.radius)}`,
  ],
});

const rapidFlak = ({ rounds, health }: StationPanelContext): StationPanel => ({
  scope: 'dcaRapid',
  left: ['DCA HAUTE CADENCE', health],
  right: ['ARMEMENT', `Balles ${wholeCount(rounds)}/${FIXED_DCA.dcaRapid.ammo}`, '4 mitrailleuses'],
});

const heavyFlak = ({ rounds, ready, proximity, health }: StationPanelContext): StationPanel => ({
  scope: 'dcaHeavy',
  left: ['FLAK LOURD', 'PROXIMITÉ', formatDistance(MAP.metres(proximity)), 'Molette', health],
  right: [
    'ARMEMENT',
    ready ? 'PRÊT' : 'RECHARGE',
    `Obus ${wholeCount(rounds)}/${FIXED_DCA.dcaHeavy.ammo}`,
    `Souffle : ${formatDistance(HEAVY.dcaHeavy.radius)}`,
  ],
});

const lightFlak = ({ rounds, ready, range, health }: StationPanelContext): StationPanel => {
  const readout = rangeReadout(range);
  return {
    scope: 'dca',
    left: ['FUSÉE', formatDistance(MAP.metres(readout.metres)), 'Shift + / Ctrl −', health],
    right: [
      'ARMEMENT',
      ready ? 'PRÊT' : 'RECHARGE',
      `Obus ${wholeCount(rounds)}/${FIXED_DCA.dca.ammo}`,
      `Impact direct : ${PROJECTILES.flak.damage} dégâts`,
    ],
    readout,
  };
};

const STATION_PANELS: Readonly<Record<string, (context: StationPanelContext) => StationPanel>> = {
  antitank,
  dcaRapid: rapidFlak,
  dcaHeavy: heavyFlak,
  dca: lightFlak,
};

/** The rails of the station kind a player serves (the light flak's for an unknown kind). */
export const stationPanel = (station: string, context: StationPanelContext): StationPanel =>
  ((Object.hasOwn(STATION_PANELS, station) && STATION_PANELS[station]) || lightFlak)(context);
