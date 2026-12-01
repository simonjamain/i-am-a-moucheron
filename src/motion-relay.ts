// Server relay of the players' motion (docs/udp-server.md#mouvements): the last accepted state of
// each player, flushed to the whole room every MOTION_FLUSH_MS in shared binary batches. Each
// peer's state goes whole as a key frame at most every KEY_FRAME_MS (and to a room a player has
// just joined), otherwise as its difference from that key frame (`motionDelta`). The batch is
// still encoded once per room, whatever the number of receivers.
import {
  encodeMotionBatch,
  encodeMotionState,
  motionDelta,
  type MotionObject,
} from './motion-wire.ts';

/** A peer's state goes whole at least this often (ms). */
export const KEY_FRAME_MS = 1000;
/** A room without any motion for this long forgets its key frames (ms). */
const IDLE_ROOM_MS = 60_000;

export interface RelayedMotion {
  /** The pilot's motion index in its room. */
  peer: number;
  seq: number;
  captured?: number | null;
  /** Server time the state was accepted (ms). */
  at: number;
  state: MotionObject;
}
interface KeyFrame {
  id: number;
  at: number;
  state: MotionObject;
}

export class MotionRelay {
  private readonly pending = new Map<string, Map<number, RelayedMotion>>();
  private readonly keys = new Map<string, Map<number, KeyFrame>>();
  private readonly active = new Map<string, number>();

  /** The latest accepted state of a player replaces the one waiting for the next flush. */
  push(room: string, motion: RelayedMotion): void {
    let waiting = this.pending.get(room);
    if (!waiting) this.pending.set(room, (waiting = new Map()));
    waiting.set(motion.peer, motion);
  }

  /** Every peer of the room goes whole at the next flush (a player joined: it has no key frame). */
  rekey(room: string): void {
    const keys = this.keys.get(room);
    if (keys) for (const key of keys.values()) key.at = -Infinity;
  }

  /** Forgets a room (empty). */
  drop(room: string): void {
    this.pending.delete(room);
    this.keys.delete(room);
  }

  /** The batches to send to each room's players now. */
  flush(now: number): Map<string, Uint8Array[]> {
    const out = new Map<string, Uint8Array[]>();
    for (const [room, waiting] of this.pending) {
      if (!waiting.size) {
        if (now - (this.active.get(room) ?? now) > IDLE_ROOM_MS) {
          this.drop(room);
          this.active.delete(room);
        }
        continue;
      }
      this.active.set(room, now);
      let keys = this.keys.get(room);
      if (!keys) this.keys.set(room, (keys = new Map()));
      const entries = [];
      for (const motion of waiting.values()) {
        const previous = keys.get(motion.peer);
        const key = !previous || now - previous.at >= KEY_FRAME_MS;
        let keyId: number, state: MotionObject;
        if (key) {
          keyId = ((previous?.id ?? -1) + 1) & 255;
          keys.set(motion.peer, { id: keyId, at: now, state: motion.state });
          state = motion.state;
        } else {
          keyId = previous.id;
          state = motionDelta(previous.state, motion.state);
        }
        entries.push({
          peer: motion.peer,
          seq: motion.seq,
          captured: motion.captured,
          at: motion.at,
          key,
          keyId,
          bytes: encodeMotionState(state),
        });
      }
      waiting.clear();
      out.set(room, encodeMotionBatch(now, entries));
    }
    return out;
  }
}
