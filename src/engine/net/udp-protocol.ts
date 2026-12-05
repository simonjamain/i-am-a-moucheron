import { decodeSnapshotFromWire } from './snapshot-wire.ts';
import type { WireSnapshot, WireState } from './snapshot-wire.ts';

export const PROTOCOL = 1;
export const COMMAND_CHANNEL = 'commands-v1';
export const MOTION_CHANNEL = 'motion-v2';
// WebSocket path of the TCP fallback, for networks that block UDP.
export const TCP_PATH = '/ws';
export const MOTION_OPTIONS = { ordered: false, maxRetransmits: 0 };
export const MAX_COMMAND_BYTES = 131072;
/** Id of the room states the server pushes on the command channel: commands count from 1. */
export const STATE_PUSH_ID = 0;
export const CHUNK_BYTES = 12000;
export const MAX_REPLY_BYTES = 4 * 1024 * 1024;
// A WebRTC 'disconnected' state usually recovers by itself; wait this long
// before treating it as a lost game connection (client and server).
export const DISCONNECT_GRACE_MS = 10000;
// The game client gives up a stuck connection sooner and resumes its pilot
// over a fresh one, within the server's resume delay (RESUME_MS, 30 s).
export const RECONNECT_AFTER_MS = 5000;
export const RECONNECT_WINDOW_MS = 25000;

// Chunk large snapshots below browser/native SCTP message size limits.
export function encodeReply(value: unknown, id: number): string[] {
  return encodeReplyText(JSON.stringify(value), id);
}
// Internal fast path for immutable JSON already serialized by GameSession.
// It intentionally does not parse the text; callers supply JSON.stringify output.
export function encodeReplyText(text: string, id: number): string[] {
  if (typeof text !== 'string') throw Error('Réponse JSON attendue.');
  if (text.length > MAX_REPLY_BYTES) throw Error('État de salle trop volumineux.');
  const count = Math.ceil(text.length / CHUNK_BYTES) || 1;
  return Array.from({ length: count }, (_, part) =>
    JSON.stringify({
      v: PROTOCOL,
      id,
      part,
      count,
      data: text.slice(part * CHUNK_BYTES, (part + 1) * CHUNK_BYTES),
    }),
  );
}
/** One chunk of a reply, as sent on the command channel. */
export interface ReplyPacket {
  v: number;
  id: number;
  part: number;
  count: number;
  data: string;
}
/** A reassembled HTTP-like reply (`{ status, body }`). */
export interface Reply {
  status: number;
  /** The room's state follows this reply on the same channel (STATE_PUSH_ID). */
  state?: boolean;
  body?: (WireSnapshot & { snapshot?: WireSnapshot }) | null;
  [key: string]: unknown;
}
interface PendingReply {
  count: number;
  parts: Map<number, string>;
  size: number;
}
export class ReplyAssembler {
  messages: Map<number, PendingReply>;
  lastSnapshot: WireState | null;
  constructor() {
    this.messages = new Map();
    this.lastSnapshot = null;
  }
  receive(packet: ReplyPacket | null | undefined): Reply | null {
    if (
      !packet ||
      packet.v !== PROTOCOL ||
      !Number.isSafeInteger(packet.id) ||
      !Number.isInteger(packet.count) ||
      packet.count < 1 ||
      packet.count > Math.ceil(MAX_REPLY_BYTES / CHUNK_BYTES) ||
      !Number.isInteger(packet.part) ||
      packet.part < 0 ||
      packet.part >= packet.count ||
      typeof packet.data !== 'string' ||
      packet.data.length > CHUNK_BYTES
    )
      throw Error('Réponse réseau invalide.');
    let message = this.messages.get(packet.id);
    if (!message) {
      if (this.messages.size >= 32) throw Error('Trop de réponses incomplètes.');
      this.messages.set(packet.id, (message = { count: packet.count, parts: new Map(), size: 0 }));
    }
    if (message.count !== packet.count) throw Error('Réponse réseau incohérente.');
    if (!message.parts.has(packet.part)) {
      message.parts.set(packet.part, packet.data);
      message.size += packet.data.length;
    }
    if (message.size > MAX_REPLY_BYTES) throw Error('Réponse réseau trop volumineuse.');
    if (message.parts.size !== message.count) return null;
    this.messages.delete(packet.id);
    const parts = message.parts;
    const reply: Reply = JSON.parse(
      Array.from({ length: message.count }, (_, partIndex) => parts.get(partIndex)).join(''),
    );
    // Room states arrive only pushed, decoded in the order the server sent them against the
    // connection's differential baseline; replies carry no snapshot.
    if (packet.id === STATE_PUSH_ID && reply.status < 400 && reply.body)
      this.lastSnapshot = decodeSnapshotFromWire(reply.body, this.lastSnapshot);
    return reply;
  }
  clear(): void {
    this.messages.clear();
    this.lastSnapshot = null;
  }
}
export function udpCandidate(candidate: unknown): boolean {
  const text =
    typeof candidate === 'string'
      ? candidate
      : (candidate as { candidate?: unknown } | null)?.candidate;
  return typeof text === 'string' && /^candidate:\S+\s+\d+\s+udp\s/i.test(text.trim());
}
export function udpDescription(sdp: unknown): string | false {
  return (
    typeof sdp === 'string' &&
    sdp
      .split(/\r?\n/)
      .filter((line) => !line.startsWith('a=candidate:') || udpCandidate(line.slice(2)))
      .join('\r\n')
  );
}
