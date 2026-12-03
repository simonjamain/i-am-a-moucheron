// A vehicle of a room, as the server keeps it and its snapshots send it.
import type { VehicleType } from './fleet.ts';

/** The motion and condition of a vehicle, as its driver or the room's physics last set it. */
export interface VehicleMotionState {
  p: number[];
  q: number[];
  v: number[];
  omega?: number[];
  hp: number;
  landed?: boolean;
  [field: string]: any;
}

/** A vehicle of the room: its known fields. */
export interface VehicleRecord {
  id: string;
  origin: string;
  room: string;
  type: VehicleType;
  state: VehicleMotionState;
  /** Ready to take off from its pad (0: it left it). */
  ready: number;
  created: number;
  updated: number;
  /** Player id by seat name. */
  seats: Map<string, string>;
  shots: Set<string>;
  supplies: {
    fuel: number;
    ammo: Record<string, number>;
    sequence: number;
    revision: number;
    servicing?: boolean;
  };
  /** Simulated by the room's physics while nobody drives it (src/vehicles/server/ecs-host.ts). */
  hosted?: boolean;
  settleUntil?: number;
  airSince?: number | null;
  /** Insects touched at the last step (roster indices), the wave and the position then. */
  contacts?: number[];
  contactWave?: number;
  contactPosition?: number[];
  statLost?: boolean;
  crashEmitted?: boolean;
  retiredAt?: number;
  nextMissileAt?: number;
}

/** A vehicle of the room, with the fields its steps add along the way. */
export interface RoomVehicle extends VehicleRecord {
  [field: string]: any;
}
