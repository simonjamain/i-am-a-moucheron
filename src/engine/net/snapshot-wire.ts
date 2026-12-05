// Compact immutable insect rosters by consecutive swarms. All individual
// IDs and trajectory parameters remain exact; only repeated object fields
// are stored once per run. This is a wire format, not gameplay authority.
type Json = unknown;
type JsonObject = Record<string, Json>;
/** One enemy of the roster as produced by the server (fields vary per species). */
export type RosterEnemy = JsonObject & { type?: string };
/** [enemy] for a run of one, or [count, fixed fields, varying columns]. */
export type RosterGroup = [RosterEnemy] | [number, JsonObject, Record<string, Json[]>];
/** Structural patch node (see the format comment above diffValue). */
export type PatchNode =
  | { $: Json }
  | { o: Record<string, PatchNode>; d?: string[] }
  | { a: Record<number, PatchNode>; n: number };
type EnemyId = string | number;
/**
 * Room snapshot as it crosses the reliable channel. Only the fields this codec
 * reads are named; everything else is patched structurally.
 */
export interface WireSnapshot {
  code?: string;
  base?: { epoch?: string; bodies?: WireBody[] } & JsonObject;
  wave?: number;
  started?: number | boolean;
  balanceRevision?: number;
  rosterRevision?: number;
  roster?: RosterEnemy[];
  rosterAdd?: RosterEnemy[];
  rosterGroups?: RosterGroup[];
  rosterAddGroups?: RosterGroup[];
  kills?: EnemyId[];
  killsAdded?: EnemyId[];
  enemyDamage?: Record<string, number>;
  enemyDamageChanged?: Record<string, number>;
  pilots?: WirePilot[];
  vehicles?: WireVehicle[];
  $patch?: PatchNode;
  [field: string]: unknown;
}
interface WirePilot {
  id?: string;
  incarnation?: unknown;
  occupation?: unknown;
  mode?: unknown;
  vehicle_id?: unknown;
  seen?: unknown;
  state?: JsonObject;
}
interface WireVehicle {
  id?: string;
  seats?: { pilot?: string }[];
  state?: JsonObject;
}
interface WireBody extends JsonObject {
  id?: string;
  kind?: string;
  entity?: string;
}
/** Per-connection baseline returned by encode/decode and passed back next time. */
export interface WireState {
  key: string;
  kills: Set<EnemyId>;
  damage: Record<string, number>;
  fields?: JsonObject;
  core?: string;
  roster?: RosterEnemy[];
}

/** What a roster's identity is read from: a snapshot, or the room it is made of. */
type RosterSource = Pick<
  WireSnapshot,
  'code' | 'wave' | 'started' | 'balanceRevision' | 'rosterRevision'
> & {
  base?: { epoch?: string };
};

export function snapshotRosterCore(source: RosterSource): string {
  return [
    source.code,
    source.base?.epoch,
    source.wave,
    source.started,
    source.balanceRevision,
  ].join(':');
}

export function snapshotRosterKey(source: RosterSource): string {
  return [snapshotRosterCore(source), source.rosterRevision].join(':');
}

const same = (first: Json, second: Json): boolean =>
  Object.is(first, second) ||
  (first !== null &&
    second !== null &&
    typeof first === 'object' &&
    typeof second === 'object' &&
    JSON.stringify(first) === JSON.stringify(second));

export function packRoster(roster: readonly RosterEnemy[]): RosterGroup[] {
  const groups: RosterGroup[] = [];
  for (let start = 0; start < roster.length;) {
    const keys = Object.keys(roster[start]);
    const signature = keys.join('\0');
    let end = start + 1;
    while (
      end < roster.length &&
      roster[end].type === roster[start].type &&
      Object.keys(roster[end]).join('\0') === signature
    )
      end++;
    if (end - start === 1) {
      groups.push([roster[start]]);
    } else {
      const fixed: JsonObject = {},
        columns: Record<string, Json[]> = {};
      for (const key of keys) {
        const first = roster[start][key];
        let varies = false;
        for (let enemyIndex = start + 1; enemyIndex < end; enemyIndex++)
          if (!same(roster[enemyIndex][key], first)) {
            varies = true;
            break;
          }
        if (varies) columns[key] = roster.slice(start, end).map((enemy) => enemy[key]);
        else fixed[key] = first;
      }
      groups.push([end - start, fixed, columns]);
    }
    start = end;
  }
  return groups;
}

export function unpackRoster(groups: readonly RosterGroup[]): RosterEnemy[] {
  const roster: RosterEnemy[] = [];
  for (const group of groups) {
    if (group.length === 1) {
      roster.push(group[0]);
      continue;
    }
    const [count, fixed, columns] = group;
    if (!Number.isSafeInteger(count) || count < 1 || count > 20000)
      throw Error('Groupe de nuée invalide.');
    for (let enemyIndex = 0; enemyIndex < count; enemyIndex++) {
      const enemy: RosterEnemy = { ...fixed };
      for (const [key, values] of Object.entries(columns)) {
        if (!Array.isArray(values) || values.length !== count)
          throw Error('Colonne de nuée invalide.');
        enemy[key] = values[enemyIndex];
      }
      roster.push(enemy);
    }
    if (roster.length > 20000) throw Error('Roster trop volumineux.');
  }
  return roster;
}

// Structural patches between two JSON values. A snapshot repeats almost all of
// its content from one reply to the next (pilots, arenas, bank, equipment...):
// only changed values cross the wire. Node shapes:
//   { $: value }                       replace (or set) a value
//   { o: { key: node }, d: [keys] }    patch an object; d lists removed keys
//   { a: { index: node }, n: length }  patch an array; n is the new length
// JSON semantics apply: undefined is absent, the receiver works on parsed JSON.
/** A parsed JSON object or array: the walk below indexes both alike. */
type JsonBranch = { readonly [key: string]: Json };
const plain = (value: unknown): value is JsonBranch => value !== null && typeof value === 'object';
const absent = (value: unknown): boolean => value === undefined || typeof value === 'function';
// Array holes and undefined entries are null in JSON.
const asJson = (value: Json): Json => (absent(value) ? null : value);
export function diffValue(previous: Json, next: Json): PatchNode | undefined {
  if (absent(next)) return absent(previous) ? undefined : { $: null };
  if (Object.is(previous, next)) return undefined;
  if (!plain(next) || !plain(previous)) return { $: next };
  if (Array.isArray(next)) return Array.isArray(previous) ? diffList(previous, next) : { $: next };
  return Array.isArray(previous) ? { $: next } : diffFields(previous, next);
}
function diffList(previous: readonly Json[], next: readonly Json[]): PatchNode | undefined {
  // Vectors and other lists of plain values are cheaper to resend whole.
  if (!next.some(plain)) {
    if (next.length !== previous.length) return { $: next };
    for (let itemIndex = 0; itemIndex < next.length; itemIndex++)
      if (!Object.is(asJson(previous[itemIndex]), asJson(next[itemIndex]))) return { $: next };
    return undefined;
  }
  const items: Record<number, PatchNode> = {};
  let changed = next.length !== previous.length;
  for (let itemIndex = 0; itemIndex < next.length; itemIndex++) {
    const node = diffValue(
      itemIndex < previous.length ? asJson(previous[itemIndex]) : undefined,
      asJson(next[itemIndex]),
    );
    if (node) {
      items[itemIndex] = node;
      changed = true;
    }
  }
  return changed ? { a: items, n: next.length } : undefined;
}
function diffFields(previous: JsonBranch, next: JsonBranch): PatchNode | undefined {
  const fields: Record<string, PatchNode> = {},
    removed: string[] = [];
  let changed = false;
  for (const key of Object.keys(next)) {
    const node = absent(next[key])
      ? absent(previous[key])
        ? undefined
        : (removed.push(key), undefined)
      : diffValue(previous[key], next[key]);
    if (node) {
      fields[key] = node;
      changed = true;
    }
  }
  for (const key of Object.keys(previous))
    if (!absent(previous[key]) && !Object.hasOwn(next, key)) removed.push(key);
  if (removed.length) changed = true;
  if (!changed) return undefined;
  return removed.length ? { o: fields, d: removed } : { o: fields };
}
const MAX_PATCH_DEPTH = 64;
// `node` is parsed JSON from the server: its shape is checked as it is applied.
export function applyPatch(previous: Json, node: Json, depth = 0): Json {
  if (depth > MAX_PATCH_DEPTH || !plain(node)) throw Error('Patch de snapshot invalide.');
  if (Object.hasOwn(node, '$')) return structuredClone(node.$);
  const { a: entries, n: length, o: fields, d: removed = [] } = node;
  if (entries) {
    if (
      !plain(entries) ||
      !Array.isArray(previous) ||
      typeof length !== 'number' ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > 1e6
    )
      throw Error('Patch de liste invalide.');
    const before: readonly Json[] = previous;
    const out: Json[] = before.slice(0, length);
    while (out.length < length) out.push(null);
    for (const [entryKey, child] of Object.entries(entries)) {
      const index = Number(entryKey);
      if (!Number.isSafeInteger(index) || index < 0 || index >= length)
        throw Error('Patch de liste invalide.');
      out[index] = applyPatch(index < before.length ? before[index] : undefined, child, depth + 1);
    }
    return out;
  }
  if (
    !plain(fields) ||
    !plain(previous) ||
    Array.isArray(previous) ||
    !Array.isArray(removed) ||
    Object.hasOwn(fields, '__proto__')
  )
    throw Error('Patch d’objet invalide.');
  const out: JsonObject = { ...previous };
  for (const key of removed) delete out[String(key)];
  for (const [key, child] of Object.entries(fields))
    out[key] = applyPatch(
      Object.hasOwn(previous, key) ? previous[key] : undefined,
      child,
      depth + 1,
    );
  return out;
}
// Roster, kills and damage keep their dedicated encoding above.
const UNPATCHED = new Set([
  'roster',
  'rosterAdd',
  'rosterGroups',
  'rosterAddGroups',
  'kills',
  'enemyDamage',
  'killsAdded',
  'enemyDamageChanged',
]);
function patchable(snapshot: WireSnapshot): JsonObject {
  const fields: JsonObject = {};
  for (const [key, value] of Object.entries(snapshot))
    if (!UNPATCHED.has(key) && !absent(value)) fields[key] = value;
  return fields;
}

// Positions of other players already travel at 20 Hz on the lossy motion
// channel; in reliable replies they only serve as a fallback when that channel
// goes quiet (see client accept()). Between refreshes, these values are copied
// from the previous reply so that the patch omits them. Gameplay fields (hp,
// fire, seats, mode, life...) are never held.
export const MOTION_REFRESH_MS = 1000;
const PILOT_MOTION = [
  'p',
  'q',
  'v',
  'omega',
  'aimPoint',
  'turretDirection',
  'rotorPower',
  'collective',
  'trailerAngle',
  'trailerPitch',
  'steer',
  'ground',
];
const BODY_MOTION = ['x', 'z', 'y', 'vx', 'vz', 'vy', 'face', 'input', 'inputAt'];
function holdKeys<O extends JsonObject>(next: O, prev: JsonObject, keys: readonly string[]): O {
  let out: JsonObject | null = null;
  for (const key of keys)
    if (Object.hasOwn(prev, key) && !Object.is(prev[key], next[key])) {
      out ||= { ...next };
      out[key] = prev[key];
    }
  return (out || next) as O;
}
// Returns fields with other players' motion held at the previous values. Never
// mutates `fields`, which may be shared between connections.
export function holdRemoteMotion(
  fields: WireSnapshot,
  previous: WireSnapshot | null | undefined,
  self: string,
): WireSnapshot {
  if (!previous) return fields;
  const out: WireSnapshot = { ...fields };
  if (Array.isArray(fields.pilots) && Array.isArray(previous.pilots)) {
    const before = new Map(previous.pilots.map((pilot) => [pilot?.id, pilot]));
    out.pilots = fields.pilots.map((pilot): WirePilot => {
      const old = before.get(pilot?.id);
      // A new life, seat or mode is a discontinuity: send it at once.
      if (
        !old ||
        pilot.id === self ||
        old.incarnation !== pilot.incarnation ||
        old.occupation !== pilot.occupation ||
        old.mode !== pilot.mode ||
        old.vehicle_id !== pilot.vehicle_id ||
        !old.state ||
        !pilot.state
      )
        return pilot;
      const state = holdKeys(pilot.state, old.state, PILOT_MOTION);
      return state === pilot.state && old.seen === pilot.seen
        ? pilot
        : { ...pilot, state, seen: old.seen };
    });
  }
  if (Array.isArray(fields.vehicles) && Array.isArray(previous.vehicles)) {
    const before = new Map(previous.vehicles.map((vehicle) => [vehicle?.id, vehicle]));
    out.vehicles = fields.vehicles.map((vehicle): WireVehicle => {
      const old = before.get(vehicle?.id);
      const crew = Array.isArray(vehicle?.seats) ? vehicle.seats.map((seat) => seat.pilot) : [];
      if (!old?.state || !vehicle.state || !crew.length || crew.includes(self)) return vehicle;
      const state = holdKeys(vehicle.state, old.state, PILOT_MOTION);
      return state === vehicle.state ? vehicle : { ...vehicle, state };
    });
  }
  if (Array.isArray(fields.base?.bodies) && Array.isArray(previous.base?.bodies)) {
    const before = new Map(previous.base!.bodies!.map((body) => [body?.id, body]));
    out.base = {
      ...fields.base,
      bodies: fields.base!.bodies!.map((body) => {
        const old = before.get(body?.id);
        if (!old || body.kind !== 'player' || body.entity === self || old.entity !== body.entity)
          return body;
        return holdKeys(body, old, BODY_MOTION);
      }),
    };
  }
  return out;
}

// Keep only changes after an acknowledged state on this ordered reliable
// connection. Changes to wave/balance/roster reset the baseline.
export function encodeSnapshotForWire(
  snapshot: WireSnapshot,
  previous: WireState | null = null,
  { holdMotionOf }: { holdMotionOf?: string } = {},
): WireState {
  const key = snapshotRosterKey(snapshot);
  const next: WireState = {
    key,
    kills: new Set(snapshot.kills),
    damage: { ...snapshot.enemyDamage },
  };
  if (previous?.key === key) {
    snapshot.killsAdded = snapshot.kills!.filter((id) => !previous.kills.has(id));
    snapshot.enemyDamageChanged = Object.fromEntries(
      Object.entries(snapshot.enemyDamage!).filter(
        ([id, amount]) => previous.damage[id] !== amount,
      ),
    );
    delete snapshot.kills;
    delete snapshot.enemyDamage;
  }
  if (snapshot.roster) {
    snapshot.rosterGroups = packRoster(snapshot.roster);
    delete snapshot.roster;
  }
  if (snapshot.rosterAdd) {
    snapshot.rosterAddGroups = packRoster(snapshot.rosterAdd);
    delete snapshot.rosterAdd;
  }
  // Every other field travels as a patch against the previous reply's fields.
  // The snapshot is already a private copy (Game.snapshot clones the room) and
  // is never mutated after encoding, so its values serve as the baseline.
  // diffValue applies JSON semantics (undefined absent, NaN as sent).
  let fields = patchable(snapshot);
  // holdMotionOf: this connection's player ID, when its motion refresh is not due.
  if (holdMotionOf !== undefined && previous?.fields) {
    fields = holdRemoteMotion(fields, previous.fields, holdMotionOf);
    Object.assign(snapshot, fields);
  }
  next.fields = fields;
  if (previous?.fields) {
    for (const key of Object.keys(fields)) delete snapshot[key];
    snapshot.$patch = diffValue(previous.fields, fields) || { o: {} };
  }
  return next;
}

export function decodeSnapshotFromWire(
  snapshot: WireSnapshot,
  previous: WireState | null = null,
): WireState {
  if (Object.hasOwn(snapshot, '$patch')) {
    if (!previous?.fields) throw Error('Patch de snapshot sans état initial.');
    const fields = applyPatch(previous.fields, snapshot.$patch);
    if (!plain(fields) || Array.isArray(fields)) throw Error('Patch de snapshot invalide.');
    delete snapshot.$patch;
    for (const [field, value] of Object.entries(fields))
      if (!UNPATCHED.has(field)) snapshot[field] = value;
  }
  // Keep a private copy: the game mutates the snapshot it receives.
  const fields = structuredClone(patchable(snapshot));
  const key = snapshotRosterKey(snapshot);
  if (snapshot.rosterGroups) {
    snapshot.roster = unpackRoster(snapshot.rosterGroups);
    delete snapshot.rosterGroups;
  }
  if (snapshot.rosterAddGroups) {
    if (previous?.core !== snapshotRosterCore(snapshot) || !previous.roster)
      throw Error('Ajout de nuée sans roster initial.');
    snapshot.roster = [...previous.roster, ...unpackRoster(snapshot.rosterAddGroups)];
    delete snapshot.rosterAddGroups;
  }
  if (!snapshot.roster && previous?.key !== key)
    throw Error('Roster manquant pour une nouvelle révision.');
  if (Object.hasOwn(snapshot, 'killsAdded')) {
    if (previous?.key !== key || !Object.hasOwn(snapshot, 'enemyDamageChanged'))
      throw Error('Synchronisation différentielle sans état initial.');
    snapshot.kills = [...previous.kills, ...snapshot.killsAdded!];
    snapshot.enemyDamage = { ...previous.damage, ...snapshot.enemyDamageChanged };
    delete snapshot.killsAdded;
    delete snapshot.enemyDamageChanged;
  }
  return {
    key,
    fields,
    core: snapshotRosterCore(snapshot),
    roster: snapshot.roster || previous?.roster,
    kills: new Set(snapshot.kills),
    damage: { ...snapshot.enemyDamage },
  };
}
