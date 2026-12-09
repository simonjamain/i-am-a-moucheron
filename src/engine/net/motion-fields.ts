// The motion of a pilot or a vehicle as the room's view sends it (src/engine/net/room-view.ts):
// one primitive Schema field per number, so that only what changed travels, a few bytes per
// number. A field absent from the motion is
// NaN (numbers), 255 (flags) or '' (texts); a nested object is a child view with its `present`
// flag. Positions and orientations are float32, counters and times float64.
import { schema, t } from '@colyseus/schema';

/** How one field of a motion travels. */
export type MotionField = 'vec3' | 'quat' | 'real' | 'count' | 'flag' | 'text' | MotionSpec;
/** The fields of a motion, in order. */
export type MotionSpec = readonly (readonly [string, MotionField])[];
/** A motion as the game holds it: plain fields and nested plain objects. */
export type MotionObject = Record<string, unknown>;
/** A view made by `motionView`: one column per number, a child view per nested object. */
export type MotionColumns = Record<string, unknown> & { present: number };

const INPUT: MotionSpec = [
  ['x', 'real'],
  ['z', 'real'],
];
const BODY: MotionSpec = [
  ['id', 'count'],
  ['x', 'real'],
  ['z', 'real'],
  ['vx', 'real'],
  ['vz', 'real'],
  ['face', 'real'],
  ['served', 'count'],
  ['queueTicket', 'count'],
  ['input', INPUT],
  ['gone', 'flag'],
  ['y', 'real'],
  ['vy', 'real'],
  ['parachute', 'flag'],
  ['grounded', 'flag'],
];
const GROUND: MotionSpec = [
  ['scene', 'text'],
  ['epoch', 'text'],
  ['body', BODY],
];
const SOUL: MotionSpec = [
  ['x', 'real'],
  ['z', 'real'],
  ['vx', 'real'],
  ['vz', 'real'],
  ['face', 'real'],
];
/** What moves of a pilot (its reported state) or of a vehicle (its state). */
export const MOTION_SPEC: MotionSpec = [
  ['p', 'vec3'],
  ['q', 'quat'],
  ['v', 'vec3'],
  ['hp', 'real'],
  ['type', 'text'],
  ['collective', 'real'],
  ['rotorPower', 'real'],
  ['wing', 'count'],
  ['engine', 'count'],
  ['fire', 'flag'],
  ['vehicle', 'text'],
  ['seat', 'text'],
  ['soul', SOUL],
  ['landed', 'flag'],
  ['gas', 'real'],
  ['trailerAngle', 'real'],
  ['trailerPitch', 'real'],
  ['steer', 'real'],
  ['omega', 'vec3'],
  ['turret', 'count'],
  ['turretDirection', 'vec3'],
  ['aimPoint', 'vec3'],
  ['ground', GROUND],
  ['rounds', 'count'],
];
/** The keys a motion carries: the rest of a pilot's or vehicle's state travels in its record. */
export const MOTION_KEYS: ReadonlySet<string> = new Set(MOTION_SPEC.map(([key]) => key));

const ABSENT_FLAG = 255;
const WIDTH = { vec3: 3, quat: 4 } as const;
const columnsOf = (key: string, field: 'vec3' | 'quat'): string[] =>
  Array.from({ length: WIDTH[field] }, (_, component) => `${key}${component}`);

// One Schema class per spec: a nested spec's class builds that child view in its parent.
const VIEWS = new WeakMap<MotionSpec, new () => MotionColumns>();

/** The Schema class of `spec` (named `name` on the wire), one column per number. */
export function motionView(spec: MotionSpec, name: string): new () => MotionColumns {
  const known = VIEWS.get(spec);
  if (known) return known;
  const fields: Record<string, unknown> = { present: t.uint8() };
  for (const [key, field] of spec) {
    if (typeof field !== 'string') fields[key] = motionView(field, `${name}_${key}`);
    else if (field === 'vec3' || field === 'quat')
      for (const column of columnsOf(key, field)) fields[column] = t.float32();
    else if (field === 'real') fields[key] = t.float32();
    else if (field === 'count') fields[key] = t.float64();
    else if (field === 'flag') fields[key] = t.uint8();
    else fields[key] = t.string();
  }
  const View = schema(
    fields as Parameters<typeof schema>[0],
    name,
  ) as unknown as new () => MotionColumns;
  VIEWS.set(spec, View);
  return View;
}

/** A view of `spec` holding no motion; its child views are created with it, once. */
export function newMotionColumns(spec: MotionSpec, name: string): MotionColumns {
  const view = new (motionView(spec, name))();
  clearColumns(view, spec, name);
  return view;
}

function clearColumns(view: MotionColumns, spec: MotionSpec, name: string): void {
  view.present = 0;
  for (const [key, field] of spec)
    if (typeof field !== 'string') view[key] = newMotionColumns(field, `${name}_${key}`);
    else if (field === 'vec3' || field === 'quat')
      for (const column of columnsOf(key, field)) view[column] = NaN;
    else if (field === 'flag') view[key] = ABSENT_FLAG;
    else if (field === 'text') view[key] = '';
    else view[key] = NaN;
}

// A column changes only when its value does: NaN is equal to NaN here, unlike `===`.
function put(view: MotionColumns, column: string, value: unknown): void {
  if (!Object.is(view[column], value)) view[column] = value;
}
const number = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : NaN;

/** Writes `motion` (absent or null: not present) into its columns. */
export function writeMotion(
  view: MotionColumns,
  spec: MotionSpec,
  motion: MotionObject | null | undefined,
): void {
  put(view, 'present', motion ? 1 : 0);
  for (const [key, field] of spec) {
    const value = motion?.[key];
    if (typeof field !== 'string')
      writeMotion(
        view[key] as MotionColumns,
        field,
        value && typeof value === 'object' ? (value as MotionObject) : null,
      );
    else if (field === 'vec3' || field === 'quat')
      columnsOf(key, field).forEach((column, component) =>
        put(view, column, number(Array.isArray(value) ? value[component] : undefined)),
      );
    else if (field === 'flag')
      put(view, key, typeof value === 'boolean' ? Number(value) : ABSENT_FLAG);
    else if (field === 'text') put(view, key, typeof value === 'string' ? value : '');
    else put(view, key, number(value));
  }
}

/** The motion its columns hold, or null when none is present. */
export function readMotion(view: MotionColumns, spec: MotionSpec): MotionObject | null {
  if (!view.present) return null;
  const motion: MotionObject = {};
  for (const [key, field] of spec) {
    if (typeof field !== 'string') {
      const nested = readMotion(view[key] as MotionColumns, field);
      if (nested) motion[key] = nested;
    } else if (field === 'vec3' || field === 'quat') {
      const components = columnsOf(key, field).map((column) => view[column] as number);
      if (components.every(Number.isFinite)) motion[key] = components;
    } else if (field === 'flag') {
      if (view[key] !== ABSENT_FLAG) motion[key] = view[key] === 1;
    } else if (field === 'text') {
      if (view[key] !== '') motion[key] = view[key];
    } else if (Number.isFinite(view[key])) motion[key] = view[key];
  }
  return motion;
}

/** `state` without its motion keys: what of it travels in a record. */
export function withoutMotion(state: MotionObject): MotionObject {
  const rest: MotionObject = {};
  for (const key in state) if (!MOTION_KEYS.has(key)) rest[key] = state[key];
  return rest;
}
