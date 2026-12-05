// Replication of component fields by deltas against the last state the receiver acknowledged
// (docs/ecs.md). A lost packet is not lost information: until its sequence is acknowledged,
// the next packet carries the same differences again. bitECS's own serializer is not used:
// its "diff" mode compares with the previous call, not with what the receiver has.
import type { Entity, Field, NetIds } from './ecs.ts';

/** Wire form of a field: a 32-bit float, an unsigned integer, or a value in [-1, 1] on 16 bits. */
export type WireKind = 'f32' | 'u32' | 'snorm16';
export interface Replicated {
  readonly field: Field;
  readonly kind: WireKind;
}

const SIZE: Readonly<Record<WireKind, number>> = { f32: 4, u32: 4, snorm16: 2 };
const SNORM = 32767;

/** The value the receiver will read: comparisons are made on it, not on the exact value. */
export function onWire(kind: WireKind, value: number): number {
  if (kind === 'f32') return Math.fround(value);
  if (kind === 'u32') return value >>> 0;
  return Math.round(Math.max(-1, Math.min(1, value)) * SNORM) / SNORM;
}

function write(view: DataView, offset: number, kind: WireKind, value: number): number {
  if (kind === 'f32') view.setFloat32(offset, value, true);
  else if (kind === 'u32') view.setUint32(offset, value >>> 0, true);
  else view.setInt16(offset, Math.round(Math.max(-1, Math.min(1, value)) * SNORM), true);
  return SIZE[kind];
}
function read(view: DataView, offset: number, kind: WireKind): number {
  if (kind === 'f32') return view.getFloat32(offset, true);
  if (kind === 'u32') return view.getUint32(offset, true);
  return view.getInt16(offset, true) / SNORM;
}

/** Header: sequence (u32), entry count (u16). Entry: net id (u32), field mask (u16), values. */
const HEADER = 6;
const ENTRY = 6;

/** One sender towards one receiver. */
export class DeltaSender {
  readonly fields: readonly Replicated[];
  /** Per net id: the values the receiver acknowledged, and the sequence that carried them. */
  private readonly baseline = new Map<number, { seq: number; values: Float64Array }>();
  /** Per unacknowledged sequence: what it carried. */
  private readonly sent = new Map<number, Map<number, Float64Array>>();
  private readonly buffer: ArrayBuffer;
  private readonly view: DataView;
  private seq = 0;

  constructor(fields: readonly Replicated[], bytes = 64 * 1024) {
    if (fields.length > 16) throw RangeError('replication: 16 fields at most per sender');
    this.fields = fields;
    this.buffer = new ArrayBuffer(bytes);
    this.view = new DataView(this.buffer);
  }

  /** The entities' differences from the acknowledged state; empty when nothing differs. */
  encode(list: Iterable<{ net: number; entity: Entity }>): { seq: number; bytes: ArrayBuffer } {
    const seq = ++this.seq,
      view = this.view,
      fields = this.fields,
      carried = new Map<number, Float64Array>();
    let offset = HEADER,
      count = 0;
    for (const { net, entity } of list) {
      const base = this.baseline.get(net)?.values;
      const values = new Float64Array(fields.length);
      let mask = 0;
      for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex++) {
        values[fieldIndex] = onWire(fields[fieldIndex].kind, fields[fieldIndex].field.get(entity));
        if (!base || base[fieldIndex] !== values[fieldIndex]) mask |= 1 << fieldIndex;
      }
      if (!mask) continue;
      if (offset + ENTRY + 4 * fields.length > view.byteLength)
        throw RangeError('replication: packet buffer full');
      view.setUint32(offset, net, true);
      view.setUint16(offset + 4, mask, true);
      offset += ENTRY;
      for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex++)
        if (mask & (1 << fieldIndex))
          offset += write(view, offset, fields[fieldIndex].kind, values[fieldIndex]);
      carried.set(net, values);
      count++;
    }
    view.setUint32(0, seq, true);
    view.setUint16(4, count, true);
    if (count) this.sent.set(seq, carried);
    return { seq, bytes: this.buffer.slice(0, offset) };
  }

  /** The receiver has `seq`: its values become the baseline (an older ack never overrides). */
  ack(seq: number): void {
    const carried = this.sent.get(seq);
    if (!carried) return;
    for (const [net, values] of carried) {
      const base = this.baseline.get(net);
      if (!base || base.seq < seq) this.baseline.set(net, { seq, values });
    }
    for (const old of this.sent.keys()) if (old <= seq) this.sent.delete(old);
  }

  /** The entity is gone: the receiver will need it whole if it comes back. */
  forget(net: number): void {
    this.baseline.delete(net);
  }

  /** Packets in flight (sent, not acknowledged). */
  get unacknowledged(): number {
    return this.sent.size;
  }
}

/**
 * Applies a packet. `local` gives the receiver's entity for a net id (and may create it);
 * returns the sequence to acknowledge and the net ids that changed.
 */
export function applyDelta(
  bytes: ArrayBuffer,
  fields: readonly Replicated[],
  ids: NetIds,
  local: (net: number) => Entity,
): { seq: number; changed: number[] } {
  const view = new DataView(bytes),
    seq = view.getUint32(0, true),
    count = view.getUint16(4, true),
    changed: number[] = [];
  let offset = HEADER;
  for (let entryIndex = 0; entryIndex < count; entryIndex++) {
    const net = view.getUint32(offset, true),
      mask = view.getUint16(offset + 4, true);
    offset += ENTRY;
    const entity = ids.local(net) ?? local(net);
    for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex++)
      if (mask & (1 << fieldIndex)) {
        fields[fieldIndex].field.set(entity, read(view, offset, fields[fieldIndex].kind));
        offset += SIZE[fields[fieldIndex].kind];
      }
    changed.push(net);
  }
  return { seq, changed };
}
