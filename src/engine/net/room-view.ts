// The room as Colyseus sends it to its players (docs/networking.md): a view of the ECS world,
// never a second truth. The server writes it from the room's snapshot once per patch
// (`writeRoomView`); Colyseus sends only what changed, and each client reads it back as the
// snapshot the game knows (`readRoomView`).
//
// What moves at every step (pilots' and vehicles' motion, ground insects' poses) is typed,
// column by column. What changes seldom travels as records: one JSON text per pilot, per vehicle
// and per section of the room, sent again only when it changes. Everything here is reliable: a
// patch can outgrow a datagram, which WebTransport would drop whole. Players' own motion also
// goes straight to the others, one datagram each (src/app/server/game-room.ts).
import { MapSchema, schema, t } from '@colyseus/schema';
import type { RoomSnapshot, RoomState } from '../../common/room-snapshot.ts';
import type { GroundPose, WaveEnemy } from '../../mechanics/waves/waves.rules.ts';
import type { QueueRow } from '../../mechanics/purgatory-queue/purgatory-queue.rules.ts';
import {
  MOTION_SPEC,
  motionView,
  newMotionColumns,
  readMotion,
  withoutMotion,
  writeMotion,
  type MotionColumns,
  type MotionObject,
} from './motion-fields.ts';

const Motion = motionView(MOTION_SPEC, 'Motion');

/**
 * A pilot or a vehicle: its record (JSON, without its motion), its motion's columns, and its
 * `tick`, the one number of its record that changes at every step (a pilot's `seen`, the
 * `revision` of a vehicle's supplies): out of the record, which then travels only when something
 * else changed.
 */
export const MemberView = schema(
  { record: t.string(), motion: Motion, tick: t.float64() },
  'MemberView',
);
type MemberView = InstanceType<typeof MemberView>;

/** A ground insect's pose. */
/** A unit heading of the plane as a 16-bit angle: steps of 0.0001 rad, the precision it had. */
const HEADING_STEPS = 32767 / Math.PI;
/**
 * A ground insect: its place in the [x, z] plane and its heading. The heading travels as one
 * angle instead of two floats: ground insects are the bulk of a patch during a wave.
 */
export const GroundAgentView = schema(
  {
    x: t.float32(),
    z: t.float32(),
    heading: t.int16(),
    arrived: t.boolean(),
  },
  'GroundAgentView',
);
type GroundAgentView = InstanceType<typeof GroundAgentView>;

export const RoomView = schema(
  {
    /** Server time (ms) of the snapshot the view was last written from. */
    now: t.float64(),
    /** Every other field of the room's state, one JSON text per field. */
    sections: t.map('string'),
    /** The wave's insects, one JSON text each; `rosterCore` names the wave they belong to. */
    roster: t.array('string'),
    rosterCore: t.string(),
    pilots: t.map(MemberView),
    vehicles: t.map(MemberView),
    groundAgents: t.map(GroundAgentView),
    /**
     * The `time` and `revision` of the walking arenas (`arena.time`, `base.revision`…): they
     * change at every step, their sections only when somebody walks.
     */
    ticks: t.map('number'),
    /**
     * The purgatory's queue (the arena's `queue`), one JSON row per soul, by soul id: a long
     * queue costs a patch only the rows that changed, not the whole queue.
     */
    queue: t.map('string'),
  },
  'RoomView',
);
export type RoomView = InstanceType<typeof RoomView>;

/** The fields of the room's state that are not sections. */
const TYPED = new Set(['now', 'sentAt', 'pilots', 'vehicles', 'groundAgents', 'damage', 'roster']);

/** A new, empty view. */
export function newRoomView(): RoomView {
  const view = new RoomView();
  view.now = 0;
  view.rosterCore = '';
  return view;
}

const put = <Value>(map: MapSchema<Value>, key: string, value: Value): void => {
  if (map.get(key) !== value) map.set(key, value);
};

type Member = { id: string; state: unknown };
type MemberRecord = Record<string, unknown>;
/** Where a member's tick is in its record. */
interface MemberTick {
  /** The member without its tick, and its tick. */
  take(member: MemberRecord): [MemberRecord, number];
  /** The record with its tick again. */
  give(record: MemberRecord, tick: number): MemberRecord;
}
const PILOT_TICK: MemberTick = {
  take: ({ seen, ...pilot }) => [pilot, seen as number],
  give: (record, seen) => ({ ...record, seen }),
};
const VEHICLE_TICK: MemberTick = {
  take: (vehicle) => {
    const { revision, ...supplies } = (vehicle.supplies ?? {}) as MemberRecord;
    return [{ ...vehicle, supplies }, revision as number];
  },
  give: (record, revision) => ({
    ...record,
    supplies: { ...(record.supplies as MemberRecord), revision },
  }),
};
/** The fields of a walking arena that change at every step. */
const ARENA_TICKS = ['time', 'revision'] as const;
const ARENAS: ReadonlySet<string> = new Set(['arena', 'base']);

function writeMembers(
  map: MapSchema<MemberView>,
  members: readonly Member[],
  memberTick: MemberTick,
): void {
  const present = new Set<string>();
  for (const member of members) {
    present.add(member.id);
    let view = map.get(member.id);
    if (!view) {
      view = new MemberView();
      view.record = '';
      view.motion = newMotionColumns(MOTION_SPEC, 'Motion') as MemberView['motion'];
      map.set(member.id, view);
    }
    const state = (member.state ?? {}) as MotionObject;
    const [steady, tick] = memberTick.take(member as unknown as MemberRecord);
    const record = JSON.stringify({ ...steady, state: withoutMotion(state) });
    if (view.record !== record) view.record = record;
    if (Number.isFinite(tick) && view.tick !== tick) view.tick = tick;
    writeMotion(view.motion as unknown as MotionColumns, MOTION_SPEC, state);
  }
  for (const id of [...map.keys()]) if (!present.has(id)) map.delete(id);
}

function writeGroundAgents(
  map: MapSchema<GroundAgentView>,
  agents: Readonly<Record<number, GroundPose>>,
): void {
  const present = new Set<string>();
  for (const [index, pose] of Object.entries(agents)) {
    present.add(index);
    let view = map.get(index);
    if (!view) map.set(index, (view = new GroundAgentView()));
    const [x, z] = pose.p,
      heading = Math.round(Math.atan2(pose.dir[1], pose.dir[0]) * HEADING_STEPS);
    if (view.x !== x) view.x = x;
    if (view.z !== z) view.z = z;
    if (view.heading !== heading) view.heading = heading;
    if (view.arrived !== !!pose.arrived) view.arrived = !!pose.arrived;
  }
  for (const index of [...map.keys()]) if (!present.has(index)) map.delete(index);
}

/** The rows last written to each view's queue: a row is written again only when it changed. */
const WRITTEN_ROWS = new WeakMap<MapSchema<string>, Map<number, QueueRow>>();

function sameRow(first: QueueRow, second: QueueRow): boolean {
  for (let column = 0; column < first.length; column++)
    if (first[column] !== second[column]) return false;
  return true;
}

function writeQueue(map: MapSchema<string>, queue: readonly QueueRow[]): void {
  let written = WRITTEN_ROWS.get(map);
  if (!written) WRITTEN_ROWS.set(map, (written = new Map()));
  for (const row of queue) {
    const known = written.get(row[0]);
    if (known && sameRow(known, row)) continue;
    written.set(row[0], row);
    map.set(String(row[0]), JSON.stringify(row));
  }
  // Every row of the queue is written: more rows written than that are souls that left.
  if (written.size === queue.length) return;
  const present = new Set<number>();
  for (const row of queue) present.add(row[0]);
  for (const id of [...written.keys()])
    if (!present.has(id)) {
      written.delete(id);
      map.delete(String(id));
    }
}

/**
 * Writes the room's state into its view: what changed is what Colyseus sends. `roster` is the
 * wave's, `rosterCore` names that wave: a new name replaces the roster, the same one only adds
 * the insects past what the view holds.
 */
export function writeRoomView(
  view: RoomView,
  state: RoomState,
  roster: readonly WaveEnemy[],
  rosterCore: string,
): void {
  view.now = state.now;
  const present = new Set<string>();
  for (const [key, value] of Object.entries(state)) {
    if (TYPED.has(key) || value === undefined) continue;
    present.add(key);
    if (!ARENAS.has(key)) {
      put(view.sections, key, JSON.stringify(value));
      continue;
    }
    const { queue, ...arena } = value as RoomState['arena'];
    if (key === 'arena') writeQueue(view.queue, queue ?? []);
    const steady: Record<string, unknown> = arena;
    for (const tick of ARENA_TICKS) {
      const at = arena[tick];
      if (typeof at === 'number' && Number.isFinite(at)) {
        put(view.ticks, key + '.' + tick, at);
        delete steady[tick];
      } else if (view.ticks.has(key + '.' + tick)) view.ticks.delete(key + '.' + tick);
    }
    put(view.sections, key, JSON.stringify(steady));
  }
  for (const key of [...view.sections.keys()]) if (!present.has(key)) view.sections.delete(key);
  writeMembers(view.pilots, state.pilots, PILOT_TICK);
  writeMembers(view.vehicles, state.vehicles, VEHICLE_TICK);
  writeGroundAgents(view.groundAgents, state.groundAgents);
  if (view.rosterCore !== rosterCore || view.roster.length > roster.length) {
    view.rosterCore = rosterCore;
    view.roster.clear();
  }
  for (let index = view.roster.length; index < roster.length; index++)
    view.roster.push(JSON.stringify(roster[index]));
}

/**
 * Reads a view back as the snapshot the game knows. Records parse again only when their text
 * changed (`cache`, kept by the reader between calls); motion is read at every call.
 */
export class RoomViewReader {
  private parsed = new Map<string, { text: string; value: unknown }>();
  private roster: WaveEnemy[] = [];
  private rosterCore = '';

  private parse(key: string, text: string): unknown {
    const known = this.parsed.get(key);
    if (known?.text === text) return known.value;
    const value = JSON.parse(text);
    this.parsed.set(key, { text, value });
    return value;
  }

  private members(
    map: MapSchema<MemberView>,
    prefix: string,
    seen: Set<string>,
    memberTick: MemberTick,
  ) {
    const members: Record<string, unknown>[] = [];
    for (const [id, view] of map) {
      const key = prefix + id;
      seen.add(key);
      const record = this.parse(key, view.record) as Record<string, unknown>;
      const motion = readMotion(view.motion as unknown as MotionColumns, MOTION_SPEC) ?? {};
      members.push({
        ...memberTick.give(record, view.tick),
        state: { ...(record.state as object), ...motion },
      });
    }
    return members;
  }

  read(view: RoomView): RoomSnapshot {
    const seen = new Set<string>();
    const snapshot: Record<string, unknown> = {};
    for (const [key, text] of view.sections) {
      seen.add('section:' + key);
      snapshot[key] = this.parse('section:' + key, text);
    }
    for (const [key, at] of view.ticks) {
      const [section, tick] = key.split('.') as [string, string];
      if (snapshot[section]) snapshot[section] = { ...(snapshot[section] as object), [tick]: at };
    }
    snapshot.pilots = this.members(view.pilots, 'pilot:', seen, PILOT_TICK);
    snapshot.vehicles = this.members(view.vehicles, 'vehicle:', seen, VEHICLE_TICK);
    const groundAgents: Record<number, GroundPose> = {};
    for (const [index, agent] of view.groundAgents) {
      const angle = agent.heading / HEADING_STEPS;
      groundAgents[Number(index)] = {
        p: [agent.x, agent.z],
        dir: [Math.cos(angle), Math.sin(angle)],
        ...(agent.arrived ? { arrived: true } : {}),
      };
    }
    snapshot.groundAgents = groundAgents;
    // An unchanged row stays the same array from one read to the next (acceptPurgatory).
    const queue: QueueRow[] = [];
    for (const [id, text] of view.queue) {
      seen.add('queue:' + id);
      queue.push(this.parse('queue:' + id, text) as QueueRow);
    }
    if (snapshot.arena) snapshot.arena = { ...(snapshot.arena as object), queue };
    for (const key of [...this.parsed.keys()]) if (!seen.has(key)) this.parsed.delete(key);
    if (view.rosterCore !== this.rosterCore || view.roster.length < this.roster.length) {
      this.rosterCore = view.rosterCore;
      this.roster = [];
    }
    // A grown roster is a new array: the game tells a new roster from the one it holds.
    if (view.roster.length > this.roster.length)
      this.roster = [
        ...this.roster,
        ...view.roster.slice(this.roster.length).map((text) => JSON.parse(text) as WaveEnemy),
      ];
    snapshot.roster = this.roster;
    snapshot.now = view.now;
    snapshot.sentAt = view.now;
    snapshot.damage = [];
    return snapshot as unknown as RoomSnapshot;
  }
}
