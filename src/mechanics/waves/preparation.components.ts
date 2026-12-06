// The next wave as the room announces it during the preparation: its groups of insects,
// drawn by the clients' forecast (src/mechanics/waves/wave-forecast.view.ts).
import type { EnemyType } from './waves.rules.ts';

/**
 * One announced group of the wave: insects of the same type, portal, route and start. The
 * client reads a subset (`ForecastGroup` in src/mechanics/waves/wave-forecast.view.ts).
 */
export interface PreparedGroup {
  type: EnemyType;
  portalIndex: number;
  routeSeed?: number;
  branch?: unknown;
  approach?: string;
  ground: boolean;
  spawn: number;
  count: number;
}

/** The next wave, announced before it starts. */
export interface Preparation {
  id: string;
  wave: number;
  power: number;
  players: number;
  groups: PreparedGroup[];
}
