// What a room's snapshot holds: built by the server (`Game.roomSnapshot`, `Game.snapshot`),
// read by every client. The server checks what it builds against these types; a client reads
// them as they are once the wire's patches and roster are applied (src/engine/net/snapshot-wire.ts).
import type { Balance } from './balance.ts';
import type { Preparation } from '../mechanics/waves/preparation.components.ts';
import type { EquipmentStation } from '../mechanics/shop/shop.rules.ts';
import type { Bank } from '../mechanics/bank/bank.rules.ts';
import type { Parcel } from '../mechanics/delivery/delivery.components.ts';
import type { GroundDefenseSnapshot } from '../mechanics/buildable/ground-defense.rules.ts';
import type { GroundPose } from '../mechanics/waves/waves.rules.ts';
import type { Launch } from '../mechanics/heavy-gun/ordnance.components.ts';
import type { Pilot, PilotState } from '../mechanics/player/pilot.components.ts';
import type { SeatRequest, VehicleRecord } from '../mechanics/vehicle/room-vehicle.components.ts';
import type { VehicleType } from '../catalog/vehicles.ts';
import type { ArenaWire } from '../mechanics/purgatory-queue/purgatory-queue.rules.ts';
import type { ArenaSnapshot, WalkBodyView } from '../mechanics/walking/walk-arena.components.ts';
import type { WaveEnemy } from '../mechanics/waves/waves.rules.ts';

/** A vehicle as snapshots send it. */
/** What every effect of the room carries: its number, where and when (server ms) it happened. */
interface EffectBase {
  id: number;
  p: number[];
  at: number;
  /** The shot that caused it, if any: a client that showed it already skips it. */
  shot?: string;
}
/** A visible event every player of the room shows once (kept 15 s). */
export type RoomEffect =
  | (EffectBase & { kind: 'blast' | 'piercing'; shot: string; shooter?: string; radius?: number })
  | (EffectBase & {
      kind: 'sentry-shot';
      sentry: string;
      target: number[];
      /** An exact-cadence turret's burst: its kind and its rounds so far. */
      turret?: string;
      shots?: number;
    })
  | (EffectBase & { kind: 'crash'; vehicle: string; type: VehicleType; q: number[]; v: number[] });

/** The server's answer to `join`: who the player is, where it starts, and the room. */
export interface JoinReply {
  id: string;
  /** Kept by the browser to resume this player after a reload. */
  resumeKey?: string;
  resumed?: boolean;
  state: PilotState;
  snapshot: RoomSnapshot;
}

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
  vehicles: VehicleRecord[];
  seatRequests: SeatRequest[];
  effects: RoomEffect[];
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
