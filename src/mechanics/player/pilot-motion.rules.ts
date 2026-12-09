// A player's own motion as its client reports it every 50 ms: checked field by field by the
// server, before it keeps and relays it, and by each client that receives it
// (docs/trust-model.md: robustness, no anti-cheat). A missing field takes its rest value; a
// malformed walking body refuses the whole.
import { finiteArray, isFields, validGround } from '../../engine/net/network.ts';
import { isInteger, isVector } from '../../engine/net/received.ts';
import type { PilotState } from './pilot.components.ts';

/** The guided missile a player steers: the others draw it where it really flies. */
export interface MissileMotion {
  shot: string;
  p: number[];
  v: number[];
}
/** What a player's client sends of its own motion: what the server keeps, and its missile. */
export interface PilotMotion extends PilotState {
  missile: MissileMotion | null;
}

const idOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 && value.length <= 80 ? value : null;

function checkedMissile(value: unknown): MissileMotion | null {
  if (!isFields(value)) return null;
  const { shot, p, v } = value;
  return typeof shot === 'string' && shot.length <= 120 && finiteArray(p, 3) && finiteArray(v, 3)
    ? { shot, p: [...p], v: [...v] }
    : null;
}

/** The player motion in `value`, or null when it is not an object or its body is malformed. */
export function checkedPilotMotion(value: unknown): PilotMotion | null {
  if (!isFields(value)) return null;
  const { ground, rounds, skids, turretDirection } = value;
  if (ground !== undefined && ground !== null && !validGround(ground)) return null;
  return {
    vehicle: idOrNull(value.vehicle),
    seat: idOrNull(value.seat),
    fire: value.fire === true,
    rounds: isInteger(rounds) && rounds >= 0 ? Math.min(rounds, 2 ** 31 - 1) : 0,
    skids: Array.isArray(skids)
      ? skids.filter((skid: unknown) => isVector(skid, 8)).slice(0, 8)
      : [],
    turretDirection: isVector(turretDirection) ? [...turretDirection] : [0, 0.3, -1],
    ground: ground ? structuredClone(ground) : null,
    missile: checkedMissile(value.missile),
  };
}
