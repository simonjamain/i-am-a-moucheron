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

/** The heavy weapons' last use, for the clients' reload gauges and the next shots. */
export interface VehicleArmament {
  /** Last shot by lane (ms). */
  lastHeavy: Partial<Record<string, number>>;
  /** The helicopter's next rocket rail (-1 or 1). */
  rocketSide?: number;
  /** Fuse distance of the next proximity shell (metres). */
  proximity?: number;
  /** The copilot's occupation when they fired the missile in flight. */
  missileOccupation?: number;
  nextMissileAt?: number;
}

/** A vehicle of the room as snapshots send it (the server's record: src/vehicles/server/room-vehicles.ts). */
export interface VehicleRecord extends VehicleArmament {
  id: string;
  origin: string;
  room: string;
  type: VehicleType;
  created: number;
  state: VehicleMotionState;
  /** Ready to take off from its pad (0: it left it). */
  ready: number;
  supplies: {
    fuel: number;
    ammo: Record<string, number>;
    sequence: number;
    revision: number;
    servicing?: boolean;
  };
  seats: { vehicle: string; seat: string; pilot: string }[];
}
