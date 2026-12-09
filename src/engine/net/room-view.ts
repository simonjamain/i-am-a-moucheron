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

/** A pilot or a vehicle: its record (JSON, without its motion) and its motion's columns. */
export const MemberView = schema({ record: t.string(), motion: Motion }, 'MemberView');
type MemberView = InstanceType<typeof MemberView>;

/** A ground insect's pose. */
export const GroundAgentView = schema(
  {
    x: t.float32(),
    y: t.float32(),
    z: t.float32(),
    dirX: t.float32(),
    dirY: t.float32(),
    dirZ: t.float32(),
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
  },
  'RoomView',
);
export type RoomView = InstanceType<typeof RoomView>;

/** The fields of the room's state that are not sections. */
const TYPED = new Set(['now', 'sentAt', 'pilots', 'vehicles', 'groundAgents', 'damage']);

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

function writeMembers(
  map: MapSchema<MemberView>,
  members: readonly { id: string; state: unknown }[],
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
    const record = JSON.stringify({ ...member, state: withoutMotion(state) });
    if (view.record !== record) view.record = record;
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
    const [x, y, z] = pose.p,
      [dirX, dirY, dirZ] = pose.dir;
    if (view.x !== x) view.x = x;
    if (view.y !== y) view.y = y;
    if (view.z !== z) view.z = z;
    if (view.dirX !== dirX) view.dirX = dirX;
    if (view.dirY !== dirY) view.dirY = dirY;
    if (view.dirZ !== dirZ) view.dirZ = dirZ;
    if (view.arrived !== !!pose.arrived) view.arrived = !!pose.arrived;
  }
  for (const index of [...map.keys()]) if (!present.has(index)) map.delete(index);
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
    put(view.sections, key, JSON.stringify(value));
  }
  for (const key of [...view.sections.keys()]) if (!present.has(key)) view.sections.delete(key);
  writeMembers(view.pilots, state.pilots);
  writeMembers(view.vehicles, state.vehicles);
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

  private members(map: MapSchema<MemberView>, prefix: string, seen: Set<string>) {
    const members: Record<string, unknown>[] = [];
    for (const [id, view] of map) {
      const key = prefix + id;
      seen.add(key);
      const record = this.parse(key, view.record) as Record<string, unknown>;
      const motion = readMotion(view.motion as unknown as MotionColumns, MOTION_SPEC) ?? {};
      members.push({ ...record, state: { ...(record.state as object), ...motion } });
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
    snapshot.pilots = this.members(view.pilots, 'pilot:', seen);
    snapshot.vehicles = this.members(view.vehicles, 'vehicle:', seen);
    const groundAgents: Record<number, GroundPose> = {};
    for (const [index, agent] of view.groundAgents)
      groundAgents[Number(index)] = {
        p: [agent.x, agent.y, agent.z],
        dir: [agent.dirX, agent.dirY, agent.dirZ],
        ...(agent.arrived ? { arrived: true } : {}),
      };
    snapshot.groundAgents = groundAgents;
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
