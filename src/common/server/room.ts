// A room's record on the server, its players and its vehicles: what the room's systems
// (src/app/server/room-schedule.ts) and commands read and write, and what its snapshots copy.
// Its ECS world and the shape of its systems are here too, for the domains' systems.
import { DEFAULT_BALANCE } from '../balance.ts';
import { newBank } from '../../mechanics/bank/bank.rules.ts';
import { newGroundDefense, groundFlow } from '../../mechanics/buildable/ground-defense.rules.ts';
import { setActiveLayout, DEFAULT_LAYOUT_ID } from '../../world/office/office-layouts.rules.ts';
import { STAFF_HP } from '../../mechanics/purgatory-queue/purgatory-queue.rules.ts';
import {
  FixedStep,
  clear,
  createGameWorld,
  type GameWorld,
  type System,
} from '../../engine/ecs/ecs.ts';
import type { SwarmPose, WaveEnemy, WavePlan } from '../../mechanics/waves/waves.rules.ts';
import { newArena } from '../../mechanics/walking/walk-arena.components.ts';
import type { EcsVehicleHost } from '../../mechanics/vehicle/server/parked-vehicles.system.ts';
import type { RoomEffect } from '../room-snapshot.ts';
import type { Preparation } from '../../mechanics/waves/preparation.components.ts';
import type { SeatRequest } from '../../mechanics/vehicle/room-vehicle.components.ts';
import type { Purchase } from '../../mechanics/shop/shop.rules.ts';
import { randomUUID } from 'node:crypto';

/**
 * What a room's systems read: the room's rules (what the system asks of src/app/server/game.ts,
 * declared by the system), the room's record and the server clock (ms).
 */
export interface RoomTick<Rules = unknown> {
  game: Rules;
  room: Room;
  now: number;
}
/** A system of the room's step (src/app/server/room-schedule.ts orders them). */
export type RoomSystem<Rules = unknown> = System<RoomTick<Rules>>;

/**
 * Entities a room may hold at once: vehicles, structures, walking insects, and above all the
 * purgatory's queue, which grows by several hundred souls a wave (docs/purgatory-queue.md).
 */
const ROOM_CAPACITY = 8192;
/** Entities kept free for the game itself once the queue fills the room. */
const QUEUE_HEADROOM = 1024;
export const openRoomWorld = (): GameWorld => createGameWorld(ROOM_CAPACITY);
/** Whether the room can take one more soul in its queue without starving the rest of the game. */
export const queueHasRoom = (world: GameWorld): boolean =>
  world.size < world.capacity - QUEUE_HEADROOM;
/** A room closes or restarts: its hosted vehicles and entities leave the process. */
export function closeRoomWorld(room: { world: GameWorld; ecsHost?: { dispose(): void } | null }) {
  room.ecsHost?.dispose();
  room.ecsHost = null;
  clear(room.world);
}

/** A room's step: its systems always advance by this much, whatever the commands' rhythm. */
export const ROOM_STEP_SECONDS = 1 / 30;
/** A room left behind (no player connected, a stalled server) catches up half a second at most. */
export const ROOM_CATCH_UP_STEPS = 15;

/**
 * The room's clock. A room is born one step old: its first advance runs a step, which builds what
 * its snapshots read (the base, the purgatory, the starter vehicles).
 */
function roomClock(now: number): FixedStep {
  const clock = new FixedStep(ROOM_STEP_SECONDS, ROOM_CATCH_UP_STEPS);
  // A whole millisecond count: Date.now() is too large for a fraction to survive the subtraction.
  clock.due(now - Math.ceil(ROOM_STEP_SECONDS * 1000));
  return clock;
}

export function newRoom(code: string, now: number, layout: string = DEFAULT_LAYOUT_ID) {
  setActiveLayout(layout);
  return {
    code,
    layout,
    // The room's ECS world (src/app/server/room-schedule.ts).
    world: openRoomWorld(),
    ecsHost: null as EcsVehicleHost | null,
    clock: roomClock(now),
    balance: { ...DEFAULT_BALANCE },
    lab: { enabled: false } as { enabled: boolean },
    balanceRevision: 0,
    rosterRevision: 0,
    balanceOwnerToken: null as string | null,
    plan: null as WavePlan | null,
    upcomingPlan: null as WavePlan | null,
    preparation: null as Preparation | null,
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
    requests: new Map<string, SeatRequest>(),
    playerColors: new Map<string, number>(),
    playerSequence: 0,
    purchases: new Map<string, Purchase>(),
    bedContracts: new Map<string, number | null | undefined>(),
    identityTokens: new Map<string, string>(),
    hits: new Set<string>(),
    kills: new Set<number>(),
    enemyDamage: {} as Record<number, number>,
    groundDefense: newGroundDefense(),
    groundDefenseOrders: new Map<string, unknown>(),
    sentryClock: 0,
    groundEnabled: false,
    groundWave: -1,
    groundAt: 0,
    groundNavigation: null as ReturnType<typeof groundFlow> | null,
    groundNavRevision: -1,
    groundBaitFlows: new Map<string, ReturnType<typeof groundFlow> | null>(),
    effects: [] as RoomEffect[],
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
    // The office deck's and the purgatory's arenas; their bodies are walkers of the world.
    base: newArena(randomUUID()),
    purgatory: newArena(randomUUID()),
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
  /** The insects' poses vehicle contacts last used, and what they were computed for. */
  contactFrameCache?: {
    roster: WaveEnemy[];
    revision: number;
    wave: number;
    started: number;
    agents: number;
    at: number;
    frames: (SwarmPose | null)[];
  };
  lastPaidServiceAt?: number;
  debugEnemySeq?: number;
  /** Rewards earned below one dollar, carried to the next (Game.reward). */
  rewardFraction?: number;
};
