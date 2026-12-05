// Binary relay of player motion, server -> browsers, on the lossy channel.
//
// A motion state is encoded once by the server when it is accepted, then the
// same bytes go to every player of the room in shared batches (one batch per
// room and tick, split below the UDP payload size). Browsers -> server motion
// stays JSON (one message per player): the server keeps full precision.
//
// Each object is a presence mask over a fixed schema, the present fields, then
// an optional JSON "rest" for fields the schema does not know or a value its
// codec does not accept. Decoding therefore never loses a field. Precision:
//   vec3 / real (non-integer) : float32
//   quat                      : int16 per component, step 1.5 / 32767
//   num                       : exact (integers int32, others float64)
//   str                       : exact; UUIDs packed on 16 bytes
// JSON semantics apply: undefined fields are absent; NaN decodes as null.

/** Scalar codecs; a nested Schema encodes an optional sub-object (null allowed). */
export type ScalarCodec = 'vec3' | 'quat' | 'real' | 'num' | 'u8' | 'bool' | 'str' | 'json';
export type Codec = ScalarCodec | Schema;
/** Ordered [field, codec] pairs; the index is the field's bit in the presence mask (≤ 32). */
export type Schema = readonly (readonly [string, Codec])[];
/** Decoded motion object: schema fields plus any JSON "rest" fields. */
export type MotionObject = Record<string, unknown>;
export interface MotionBatchEntry {
  /** The pilot's motion index in its room (1..65535, `Game.motionIndex`). */
  peer: number;
  seq: number;
  /** The state is whole (a key frame), or only what differs from key frame `keyId`. */
  key: boolean;
  /** Key frame this entry is, or is relative to (0..255, per peer). */
  keyId: number;
  /** Server time (ms) at which the state was accepted. */
  at: number;
  /** Capture time on the sender's clock, when known. */
  captured?: number | null;
  bytes: Uint8Array;
}
export interface DecodedMotionEntry {
  peer: number;
  seq: number | null;
  key: boolean;
  keyId: number;
  age: number;
  captured: number | null;
  state: MotionObject;
}
export interface DecodedMotionBatch {
  time: number;
  entries: DecodedMotionEntry[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const plain = (value: unknown): value is MotionObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const finite3 = (value: unknown): value is [number, number, number] =>
  Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const MAX_STRING = 255;
const MAX_REST = 4096;
const QUAT_SCALE = 1.5 / 32767;

const INPUT: Schema = [
  ['x', 'real'],
  ['z', 'real'],
];
const BODY: Schema = [
  ['id', 'num'],
  ['x', 'real'],
  ['z', 'real'],
  ['vx', 'real'],
  ['vz', 'real'],
  ['face', 'real'],
  ['served', 'num'],
  ['queueTicket', 'num'],
  ['input', INPUT],
  ['gone', 'bool'],
  ['y', 'real'],
  ['vy', 'real'],
  ['parachute', 'bool'],
  ['grounded', 'bool'],
];
const GROUND: Schema = [
  ['scene', 'str'],
  ['epoch', 'str'],
  ['body', BODY],
];
const SOUL: Schema = [
  ['x', 'real'],
  ['z', 'real'],
  ['vx', 'real'],
  ['vz', 'real'],
  ['face', 'real'],
];
export const MOTION_SCHEMA: Schema = [
  ['p', 'vec3'],
  ['q', 'quat'],
  ['v', 'vec3'],
  ['hp', 'real'],
  ['type', 'str'],
  ['collective', 'real'],
  ['rotorPower', 'real'],
  ['wing', 'u8'],
  ['engine', 'u8'],
  ['fire', 'bool'],
  ['vehicle', 'str'],
  ['seat', 'str'],
  ['soul', SOUL],
  ['landed', 'bool'],
  ['gas', 'real'],
  ['trailerAngle', 'real'],
  ['trailerPitch', 'real'],
  ['steer', 'real'],
  ['omega', 'vec3'],
  ['turret', 'num'],
  ['turretDirection', 'vec3'],
  ['aimPoint', 'vec3'],
  ['ground', GROUND],
  ['rounds', 'num'],
];

class Writer {
  bytes: Uint8Array;
  view: DataView;
  length: number;
  constructor() {
    this.bytes = new Uint8Array(256);
    this.view = new DataView(this.bytes.buffer);
    this.length = 0;
  }
  room(byteCount: number): void {
    if (this.length + byteCount <= this.bytes.length) return;
    const next = new Uint8Array(Math.max(this.bytes.length * 2, this.length + byteCount));
    next.set(this.bytes.subarray(0, this.length));
    this.bytes = next;
    this.view = new DataView(next.buffer);
  }
  u8(value: number): void {
    this.room(1);
    this.view.setUint8(this.length++, value);
  }
  u16(value: number): void {
    this.room(2);
    this.view.setUint16(this.length, value);
    this.length += 2;
  }
  u32(value: number): void {
    this.room(4);
    this.view.setUint32(this.length, value);
    this.length += 4;
  }
  i16(value: number): void {
    this.room(2);
    this.view.setInt16(this.length, value);
    this.length += 2;
  }
  i32(value: number): void {
    this.room(4);
    this.view.setInt32(this.length, value);
    this.length += 4;
  }
  f32(value: number): void {
    this.room(4);
    this.view.setFloat32(this.length, value);
    this.length += 4;
  }
  f64(value: number): void {
    this.room(8);
    this.view.setFloat64(this.length, value);
    this.length += 8;
  }
  raw(bytes: Uint8Array): void {
    this.room(bytes.length);
    this.bytes.set(bytes, this.length);
    this.length += bytes.length;
  }
  done(): Uint8Array {
    return this.bytes.slice(0, this.length);
  }
}
class Reader {
  bytes: Uint8Array;
  view: DataView;
  offset: number;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.offset = 0;
  }
  take(byteCount: number): number {
    if (this.offset + byteCount > this.bytes.length)
      throw RangeError('Paquet de mouvement tronqué.');
    const at = this.offset;
    this.offset += byteCount;
    return at;
  }
  u8(): number {
    return this.view.getUint8(this.take(1));
  }
  u16(): number {
    return this.view.getUint16(this.take(2));
  }
  u32(): number {
    return this.view.getUint32(this.take(4));
  }
  i16(): number {
    return this.view.getInt16(this.take(2));
  }
  i32(): number {
    return this.view.getInt32(this.take(4));
  }
  f32(): number {
    return this.view.getFloat32(this.take(4));
  }
  f64(): number {
    return this.view.getFloat64(this.take(8));
  }
  raw(byteCount: number): Uint8Array {
    const at = this.take(byteCount);
    return this.bytes.subarray(at, at + byteCount);
  }
}
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const nanToNull = (value: number): number | null => (Number.isNaN(value) ? null : value);

function accepts(codec: Codec, value: unknown): boolean {
  if (Array.isArray(codec)) return value === null || plain(value);
  switch (codec) {
    case 'vec3':
      return finite3(value);
    case 'quat':
      return (
        Array.isArray(value) &&
        value.length === 4 &&
        value.every(
          (component) => Number.isFinite(component) && Math.abs(component as number) <= 1.5,
        )
      );
    case 'real':
    case 'num':
      return typeof value === 'number' && Number.isFinite(value);
    case 'u8':
      return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 255;
    case 'bool':
      return typeof value === 'boolean';
    case 'str':
      return (
        value === null ||
        (typeof value === 'string' &&
          (UUID.test(value) || encoder.encode(value).length <= MAX_STRING))
      );
    case 'json':
      return true;
  }
  return false;
}
function writeString(writer: Writer, value: string | null): void {
  if (value === null) return writer.u8(0);
  if (UUID.test(value)) {
    writer.u8(1);
    const hex = value.replace(/-/g, '');
    for (let digit = 0; digit < 32; digit += 2)
      writer.u8(parseInt(hex.slice(digit, digit + 2), 16));
    return;
  }
  const bytes = encoder.encode(value);
  writer.u8(2);
  writer.u8(bytes.length);
  writer.raw(bytes);
}
function readString(reader: Reader): string | null {
  const tag = reader.u8();
  if (tag === 0) return null;
  if (tag === 1) {
    const hex = [...reader.raw(16)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    return [
      hex.slice(0, 8),
      hex.slice(8, 12),
      hex.slice(12, 16),
      hex.slice(16, 20),
      hex.slice(20),
    ].join('-');
  }
  if (tag === 2) return decoder.decode(reader.raw(reader.u8()));
  throw RangeError('Chaîne de mouvement invalide.');
}
function writeNumber(writer: Writer, value: number, exact: boolean): void {
  if (value === 0 && !Object.is(value, -0)) return writer.u8(0);
  if (Number.isInteger(value) && value >= -2147483648 && value <= 2147483647) {
    writer.u8(1);
    return writer.i32(value);
  }
  if (exact) {
    writer.u8(3);
    return writer.f64(value);
  }
  writer.u8(2);
  writer.f32(value);
}
function readNumber(reader: Reader): number | null {
  const tag = reader.u8();
  if (tag === 0) return 0;
  if (tag === 1) return reader.i32();
  if (tag === 2) return nanToNull(reader.f32());
  if (tag === 3) return nanToNull(reader.f64());
  throw RangeError('Nombre de mouvement invalide.');
}
function writeJson(writer: Writer, value: unknown): void {
  const bytes = encoder.encode(JSON.stringify(value) ?? 'null');
  if (bytes.length > MAX_REST) throw RangeError('Champ de mouvement trop long.');
  writer.u16(bytes.length);
  writer.raw(bytes);
}
function readJson(reader: Reader): unknown {
  return JSON.parse(decoder.decode(reader.raw(reader.u16())));
}
// `value` was validated by accepts(codec, value) before reaching the writer.
function writeValue(writer: Writer, codec: Codec, value: unknown): void {
  if (Array.isArray(codec)) {
    if (value === null) return writer.u8(0);
    writer.u8(1);
    return writeObject(writer, codec, value as MotionObject);
  }
  switch (codec) {
    case 'vec3':
      return (value as number[]).forEach((component) => writer.f32(component));
    case 'quat':
      return (value as number[]).forEach((component) =>
        writer.i16(Math.round(component / QUAT_SCALE)),
      );
    case 'real':
      return writeNumber(writer, value as number, false);
    case 'num':
      return writeNumber(writer, value as number, true);
    case 'u8':
      return writer.u8(value as number);
    case 'bool':
      return writer.u8(value ? 1 : 0);
    case 'str':
      return writeString(writer, value as string | null);
    case 'json':
      return writeJson(writer, value);
  }
}
function readValue(reader: Reader, codec: Codec, depth: number): unknown {
  if (Array.isArray(codec)) return reader.u8() ? readObject(reader, codec, depth + 1) : null;
  switch (codec) {
    case 'vec3':
      return [nanToNull(reader.f32()), nanToNull(reader.f32()), nanToNull(reader.f32())];
    case 'quat':
      return [reader.i16(), reader.i16(), reader.i16(), reader.i16()].map(
        (component) => component * QUAT_SCALE,
      );
    case 'real':
    case 'num':
      return readNumber(reader);
    case 'u8':
      return reader.u8();
    case 'bool':
      return reader.u8() === 1;
    case 'str':
      return readString(reader);
    case 'json':
      return readJson(reader);
  }
  throw RangeError('Schéma de mouvement invalide.');
}
function writeObject(writer: Writer, schema: Schema, object: MotionObject): void {
  let mask = 0;
  const known = new Set<string>();
  schema.forEach(([key, codec], fieldIndex) => {
    known.add(key);
    if (Object.hasOwn(object, key) && object[key] !== undefined && accepts(codec, object[key]))
      mask |= 1 << fieldIndex;
  });
  writer.u32(mask >>> 0);
  schema.forEach(([key, codec], fieldIndex) => {
    if (mask & (1 << fieldIndex)) writeValue(writer, codec, object[key]);
  });
  const rest: MotionObject = {};
  let extra = false;
  for (const [key, value] of Object.entries(object)) {
    if (value === undefined || typeof value === 'function') continue;
    const index = schema.findIndex(([name]) => name === key);
    if (known.has(key) && mask & (1 << index)) continue;
    rest[key] = value;
    extra = true;
  }
  if (extra) {
    writer.u8(1);
    writeJson(writer, rest);
  } else writer.u8(0);
}
function readObject(reader: Reader, schema: Schema, depth = 0): MotionObject {
  if (depth > 4) throw RangeError('Mouvement trop imbriqué.');
  const mask = reader.u32(),
    object: MotionObject = {};
  schema.forEach(([key, codec], fieldIndex) => {
    if (mask & (1 << fieldIndex)) object[key] = readValue(reader, codec, depth);
  });
  if (mask >>> schema.length) throw RangeError('Masque de mouvement invalide.');
  if (reader.u8()) {
    const rest = readJson(reader);
    if (!plain(rest)) throw RangeError('Complément de mouvement invalide.');
    for (const [key, value] of Object.entries(rest)) if (key !== '__proto__') object[key] = value;
  }
  return object;
}

export function encodeMotionState(state: MotionObject): Uint8Array {
  const writer = new Writer();
  writeObject(writer, MOTION_SCHEMA, state);
  return writer.done();
}
export function decodeMotionState(bytes: Uint8Array): MotionObject {
  const reader = new Reader(bytes);
  const state = readObject(reader, MOTION_SCHEMA);
  if (reader.offset !== bytes.length) throw RangeError('Mouvement de longueur invalide.');
  return state;
}

// Batch: 'M', version, server time (float64 ms), entry count, then per entry
// the peer's motion index (uint16), its motion sequence, the age of the state in the batch
// (ms, time since the server accepted it), flags (key frame, capture time present), the key
// frame id, the capture time on the sender's clock (whole ms, uint32, when present), the
// state's length and the encoded state.
// Version 5: ground bodies no longer carry the removed fist-fight state.
// Version 6: the player's round counter (`rounds`) joins the schema.
// Version 7: key frames and deltas (`motionDelta`, `mergeMotion`).
// Version 8: motion index instead of the peer id, flags byte, capture time on 4 bytes.
export const MOTION_BATCH_VERSION = 8;
const KEY_FLAG = 1;
const CAPTURED_FLAG = 2;
export const MOTION_BATCH_BYTES = 1100;
const MAGIC = 0x4d;
export function encodeMotionBatch(
  time: number,
  entries: Iterable<MotionBatchEntry>,
  maxBytes = MOTION_BATCH_BYTES,
): Uint8Array[] {
  const chunks: Uint8Array[] = [];
  let writer: Writer | null = null as Writer | null,
    count = 0,
    countAt = 0;
  const flush = () => {
    if (!writer) return;
    writer.view.setUint8(countAt, count);
    chunks.push(writer.done());
    writer = null;
  };
  for (const entry of entries) {
    const body = new Writer();
    body.u16(entry.peer);
    writeNumber(body, entry.seq, true);
    body.u16(Math.max(0, Math.min(65535, Math.round(time - entry.at))));
    // Capture time on the sender's clock, when known: whole milliseconds since its page loaded
    // (performance.now), only ever compared with its other captures.
    const captured = Number.isFinite(entry.captured)
      ? Math.round(entry.captured as number) >>> 0
      : null;
    body.u8((entry.key ? KEY_FLAG : 0) | (captured === null ? 0 : CAPTURED_FLAG));
    body.u8(entry.keyId & 255);
    if (captured !== null) body.u32(captured);
    body.u16(entry.bytes.length);
    body.raw(entry.bytes);
    const piece = body.done();
    if (writer && (writer.length + piece.length > maxBytes || count === 255)) flush();
    if (!writer) {
      writer = new Writer();
      writer.u8(MAGIC);
      writer.u8(MOTION_BATCH_VERSION);
      writer.f64(time);
      countAt = writer.length;
      writer.u8(0);
      count = 0;
    }
    writer.raw(piece);
    count++;
  }
  flush();
  return chunks;
}
export function decodeMotionBatch(
  data: Uint8Array | ArrayBuffer | ArrayBufferView,
): DecodedMotionBatch {
  const bytes =
    data instanceof Uint8Array
      ? data
      : new Uint8Array('buffer' in data && data.buffer ? data.buffer : (data as ArrayBuffer));
  const reader = new Reader(bytes);
  if (reader.u8() !== MAGIC || reader.u8() !== MOTION_BATCH_VERSION)
    throw RangeError('Lot de mouvements inconnu.');
  const time = reader.f64(),
    count = reader.u8(),
    entries: DecodedMotionEntry[] = [];
  for (let entryIndex = 0; entryIndex < count; entryIndex++) {
    const peer = reader.u16(),
      seq = readNumber(reader),
      age = reader.u16(),
      flags = reader.u8(),
      keyId = reader.u8(),
      captured = flags & CAPTURED_FLAG ? reader.u32() : null,
      key = (flags & KEY_FLAG) !== 0,
      state = decodeMotionState(reader.raw(reader.u16()));
    entries.push({ peer, seq, age, captured, key, keyId, state });
  }
  if (reader.offset !== bytes.length) throw RangeError('Lot de mouvements de longueur invalide.');
  return { time, entries };
}

// ------------------------------------------------------------------- key frames and deltas
// A peer's motion goes whole once in a while (a key frame), and in between only as the fields
// that differ from that key frame. A delta is cumulative since its key frame: a lost packet is
// repaired by the next one, without acknowledgements, and the room's batch is still encoded
// once for every receiver. Nested objects (`ground.body`) differ field by field. A field the
// key frame had and the state no longer has is sent as null.
const same = (first: unknown, second: unknown): boolean => {
  if (first === second) return true;
  if (Array.isArray(first) && Array.isArray(second))
    return (
      first.length === second.length &&
      first.every((item, itemIndex) => same(item, second[itemIndex]))
    );
  if (plain(first) && plain(second)) {
    const firstKeys = Object.keys(first).filter((key) => first[key] !== undefined),
      secondKeys = Object.keys(second).filter((key) => second[key] !== undefined);
    return (
      firstKeys.length === secondKeys.length &&
      firstKeys.every((key) => same(first[key], second[key]))
    );
  }
  return false;
};

/** The fields of `next` that differ from the key frame `key` (null: removed). */
export function motionDelta(key: MotionObject, next: MotionObject): MotionObject {
  const delta: MotionObject = {};
  for (const field of Object.keys(next)) {
    const value = next[field];
    if (value === undefined) continue;
    const before = key[field];
    if (plain(value) && plain(before)) {
      const inner = motionDelta(before, value);
      if (Object.keys(inner).length) delta[field] = inner;
    } else if (!same(before, value)) delta[field] = value;
  }
  for (const field of Object.keys(key))
    if (
      key[field] !== undefined &&
      key[field] !== null &&
      (next[field] === undefined || next[field] === null)
    )
      delta[field] = null;
  return delta;
}

/** The state a delta stands for, from its key frame. */
export function mergeMotion(key: MotionObject, delta: MotionObject): MotionObject {
  const state: MotionObject = { ...key };
  for (const field of Object.keys(delta)) {
    const value = delta[field],
      before = key[field];
    state[field] = plain(value) && plain(before) ? mergeMotion(before, value) : value;
  }
  return state;
}
