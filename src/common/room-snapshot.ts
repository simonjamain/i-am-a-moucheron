// What a room's snapshot holds: built by the server (`Game.roomSnapshot`, `Game.snapshot`),
// read by every client. The server checks what it builds against these types; a client reads
// them as they are once the wire's patches and roster are applied (src/engine/net/snapshot-wire.ts).
import type { Balance } from './balance.ts';
import type { Preparation } from '../waves/preparation.ts';
import type { EquipmentStation } from '../economy/equipment.ts';
import type { Bank } from '../economy/bank.ts';
import type { Parcel } from '../economy/delivery.ts';
import type { GroundDefenseSnapshot } from '../defenses/ground-defense-state.ts';
import type { GroundPose } from '../waves/waves.ts';
import type { Launch } from '../combat/ordnance.ts';
import type { Pilot } from '../player/pilot.ts';
import type { VehicleRecord } from '../vehicles/room-vehicle.ts';
import type { ArenaWire } from '../purgatory/purgatory-queue.ts';
import type { ArenaSnapshot, WalkBodyView } from '../office/walk-arena.ts';
import type { WaveEnemy } from '../waves/waves.ts';

/** A vehicle as snapshots send it: its seats as a list, without the server's bookkeeping. */
export type SnapshotVehicleRecord = Omit<
  VehicleRecord,
  'shots' | 'updated' | 'seats' | 'contacts' | 'contactPosition' | 'contactWave'
> & { seats: { vehicle: string; seat: string; pilot: string }[]; [field: string]: any };

/** A player waiting in the purgatory's queue, with their body there. */
export interface SnapshotSoul {
  id: number;
  kind: 'player';
  entity: string;
  name: string;
  /** Forms signed at the desk. */
  paper: number;
  /** Holds the VIP lane pass. */
  vip: boolean;
  hp: number;
  body: WalkBodyView;
}

/** Damage a player dealt to another, shown by the target's client. */
export interface DamageEvent {
  id: number;
  target: string;
  shooter: string;
  amount: number;
  at: number;
}

/** The room's part of a snapshot: the same for every player (shared for a moment). */
export interface RoomState {
  code: string;
  balance: Balance;
  lab?: { enabled: true };
  balanceRevision: number;
  rosterRevision: number;
  /** The players allowed to change the room's balance. */
  balanceOwner: string[];
  wave: number;
  started: number;
  phase: 'prep' | 'combat' | 'lost';
  infestation: number;
  mission_started: number;
  next_wave_at: number;
  preparation: Preparation | null;
  groundNavigationActive: boolean;
  dollars: number;
  bank: Bank;
  rewardCount: number;
  /** Fixed guns and installations of the base, by station index. */
  equipment: EquipmentStation[];
  groundDefense: GroundDefenseSnapshot;
  /** Ground insects' poses by roster index. */
  groundAgents: Record<number, GroundPose>;
  deliveries: Parcel[];
  /** Installations bought and not placed yet, by shop item. */
  pendingInstallations: Record<string, number>;
  purchases: { token: string; item: string; owner: string; price: number }[];
  initialStation: {
    x: number;
    y: number;
    z: number;
    slot: number;
    kind: string;
    name: string;
    free: boolean;
  };
  /** Roster indices of the insects killed this wave. */
  kills: number[];
  pilots: Pilot[];
  vehicles: SnapshotVehicleRecord[];
  seatRequests: Record<string, any>[];
  effects: Record<string, any>[];
  ordnance: Launch[];
  difficulty: number;
  enemyDamage: Record<number, number>;
  layout: string;
  mapScale: { numerator: number; denominator: number };
  /** Insects in the wave's roster. */
  total: number;
  /** Roster indices of the insects that reached the bin. */
  arrived: number[];
  leaked: number;
  leakedPower: number;
  now: number;
  sentAt: number;
  souls: SnapshotSoul[];
  arena: ArenaWire;
  base: ArenaSnapshot & { epoch: string };
  staff: Record<string, { hp: number; down: boolean }>;
  damage: DamageEvent[];
}

/** A snapshot as a reply carries it: the room's part, the roster when it changed, the time. */
export interface RoomSnapshot extends RoomState {
  /** The whole roster, or only its new insects (`rosterAdd`), when the client's is stale. */
  roster?: WaveEnemy[];
  rosterAdd?: WaveEnemy[];
  /** Client clock (ms) of its arrival, set by the client. */
  receivedAt?: number;
}
