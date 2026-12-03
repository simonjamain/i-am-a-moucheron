// A room's record on the server, its players and its vehicles: what the room's systems
// (src/app/server/room-schedule.ts) and commands read and write, and what its snapshots copy.
import { DEFAULT_BALANCE } from '../../common/balance.ts';
import { newBank } from '../../economy/bank.ts';
import { newGroundDefense, groundFlow } from '../../defenses/ground-defense-state.ts';
import { setActiveLayout, DEFAULT_LAYOUT_ID } from '../../office/layouts.ts';
import { OFFICE_LAYOUT } from '../../office/layout.ts';
import { STAFF_HP } from '../../purgatory/purgatory-queue.ts';
import { openRoomWorld } from './room-schedule.ts';
import type { WavePlan } from '../../waves/waves.ts';
import type { Arena } from '../../office/walk-arena.ts';
import type { VehicleType } from '../../vehicles/fleet.ts';
import type { EcsVehicleHost } from '../../vehicles/server/ecs-host.ts';
import type { Game } from './game.ts';
import { randomUUID } from 'node:crypto';

/** A player's motion and what its client last sent (merged as received: an open record). */
export const initialState = () => ({
  p: [OFFICE_LAYOUT.base.originX, OFFICE_LAYOUT.base.departureY, OFFICE_LAYOUT.base.originZ - 8],
  q: [0, 0, 0, 1],
  v: [0, 0, -12],
  hp: 100,
  wing: 1,
  engine: 1,
  fire: false,
});
export type PilotState = ReturnType<typeof initialState> & Record<string, any>;

/** A player of the room. */
export interface Pilot {
  id: string;
  /** The player's number in the room's motion batches. */
  motionIndex: number;
  bedId: number | null | undefined;
  room: string;
  name: string;
  appearance: string;
  bay: number;
  colorSequence: number;
  /** Server clock (ms) of the last message from its client. */
  seen: number;
  life: 'alive' | 'dead' | string;
  mode: 'foot' | 'flight' | 'crew' | 'turret' | string;
  health: number;
  /** Bumped at each death: a command of a former life is refused. */
  incarnation: number;
  /** Bumped at each change of post: a command for a former post is refused. */
  occupation: number;
  board_paper: number;
  vehicle_id: string | null;
  seat: string | null;
  state: PilotState;
}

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

/** A vehicle of the room. */
export interface RoomVehicle {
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
  [field: string]: any;
}

export function newRoom(code: string, now: number, layout: string = DEFAULT_LAYOUT_ID) {
  setActiveLayout(layout);
  return {
    code,
    layout,
    // The room's ECS world (src/app/server/room-schedule.ts).
    world: openRoomWorld(),
    ecsHost: null as EcsVehicleHost | null,
    advancedAt: now,
    balance: { ...DEFAULT_BALANCE },
    lab: { enabled: false } as { enabled: boolean; [field: string]: any },
    balanceRevision: 0,
    rosterRevision: 0,
    balanceOwnerToken: null as string | null,
    plan: null as WavePlan | null,
    upcomingPlan: null as WavePlan | null,
    preparation: null as Record<string, any> | null,
    created: now,
    touched: now,
    wave: 0,
    started: 0,
    phase: 'prep' as 'prep' | 'combat' | 'lost',
    infestation: 0,
    mission_started: 0,
    next_wave_at: 0,
    dollars: 0,
    rewardCount: 0,
    bank: newBank(),
    pilots: new Map<string, Pilot>(),
    // Last motion index given (see Game.motionIndex).
    motionSequence: 0,
    vehicles: new Map<string, RoomVehicle>(),
    requests: new Map<string, any>(),
    orders: new Map<string, any>(),
    playerColors: new Map<string, number>(),
    playerSequence: 0,
    purchases: new Map<string, any>(),
    bedContracts: new Map<string, number | null | undefined>(),
    identityTokens: new Map<string, string>(),
    hits: new Set<string>(),
    kills: new Set<number>(),
    enemyDamage: {} as Record<number, number>,
    equipment: [] as any[],
    groundDefense: newGroundDefense(),
    groundDefenseOrders: new Map<string, unknown>(),
    sentryClock: 0,
    groundEnabled: false,
    groundWave: -1,
    groundAt: 0,
    groundNavigation: null as ReturnType<typeof groundFlow> | null,
    groundNavRevision: -1,
    groundBaitFlows: new Map<string, ReturnType<typeof groundFlow> | null>(),
    effects: [] as Record<string, any>[],
    ordnanceShots: new Set<string>(),
    fixedDcaShots: new Set<string>(),
    /** Launch time (ms) of each rapid DCA round, by shot id. */
    rapidDcaShots: new Map<string, number>(),
    damageEvents: [] as {
      id: number;
      target: string;
      shooter: string;
      amount: number;
      at: number;
    }[],
    damageSeq: 0,
    enemyHits: new Set<string>(),
    sequence: 0,
    soulSeq: 0,
    effectSeq: 0,
    // Its arena fields are set on its first use (Game.base).
    base: { epoch: randomUUID() } as Arena & { epoch: string; [field: string]: any },
    // Its arena fields are set on its first use (Game.arena).
    purgatory: { epoch: randomUUID() } as Arena & { epoch: string; [field: string]: any },
    // Saint Pierre and the VIP guard (docs/purgatory-sky.md): alive at their posts.
    staff: {
      saint: { hp: STAFF_HP, down: false },
      vipGuard: { hp: STAFF_HP, down: false },
    } as Record<string, { hp: number; down: boolean }>,
  };
}

/** A room, with the fields some of its steps add along the way. */
export type Room = ReturnType<typeof newRoom> & {
  /** When the room last handed out a free starter, by vehicle type. */
  starterAt?: Record<string, number>;
  contactFrameCache?: Record<string, any>;
  lastPaidServiceAt?: number;
  debugEnemySeq?: number;
  /** The last sync snapshot, shared by the room's players for a moment (Game.snapshot). */
  sharedSnapshot?: { at: number; key: string; room: ReturnType<Game['roomSnapshot']> } | null;
  /** Rewards earned below one dollar, carried to the next (Game.reward). */
  rewardFraction?: number;
};

/** The vehicle the player is aboard, if any. */
export const vehicleOf = (room: Room, pilot: Pilot): RoomVehicle | undefined =>
  pilot.vehicle_id === null ? undefined : room.vehicles.get(pilot.vehicle_id);
