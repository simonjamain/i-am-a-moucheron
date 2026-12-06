import {
  PROTOCOL,
  MAX_COMMAND_BYTES,
  STATE_PUSH_ID,
  encodeReply,
  encodeReplyText,
} from '../../engine/net/udp-protocol.ts';
import { validMotion } from '../../engine/net/network.ts';
import {
  encodeSnapshotForWire,
  MOTION_REFRESH_MS,
  snapshotRosterCore,
  snapshotRosterKey,
} from '../../engine/net/snapshot-wire.ts';
import type { WireSnapshot, WireState } from '../../engine/net/snapshot-wire.ts';
import type { MotionState } from '../../engine/net/network.ts';
import { roomPlayers } from '../../mechanics/player/server/room-players.entities.ts';
import type { GameWorld } from '../../engine/ecs/ecs.ts';

/** Room and pilot identifying this connection once joined. */
export interface SessionPlayer {
  code: string;
  id: string;
}
/** Roster metadata of the last snapshot sent with a roster. */
export interface SessionRosterMeta {
  core: string;
  revision: number | undefined;
  total: unknown;
}
/** Accepted motion handed to the room relay. */
export interface SessionRelayEntry {
  /** The pilot's motion index in its room (src/engine/net/motion-wire.ts), not its id. */
  peer: number;
  seq: number;
  captured: number | undefined;
  state: MotionState;
}
/** Reply of Game.join() as this session reads it. */
export type SessionJoinReply = {
  id: string;
  resumed?: boolean;
  snapshot: WireSnapshot & { code: string };
  [field: string]: unknown;
};
/** Room state fields this session touches. */
export interface SessionRoom {
  touched: number;
  world: GameWorld;
}
/** Pilot state fields this session reads or touches. */
export interface SessionPilot {
  id: string;
  motionIndex: number;
  incarnation: unknown;
  occupation: unknown;
  mode: unknown;
  life: unknown;
  vehicle_id: unknown;
  seat: unknown;
  seen: number;
  state: { fire: unknown };
}
/** The part of src/app/server/game.ts Game used by a session. */
export interface SessionGame {
  join(body: object): SessionJoinReply;
  command(
    code: string,
    id: string,
    path: string,
    body: object,
    options: { rosterKey: string | null; rosterMeta: SessionRosterMeta | null },
  ): SessionCommandReply | null | undefined;
  player(code: string, id: string): { room: SessionRoom; player: SessionPilot };
  state(
    code: string,
    id: string,
    options: { rosterKey: string | null; rosterMeta: SessionRosterMeta | null },
  ): WireSnapshot;
  sync(
    room: SessionRoom,
    player: SessionPilot,
    body: { mode: unknown; state: unknown; ground: unknown },
  ): unknown;
  disconnect(code: string, id: string): unknown;
}
export interface GameSessionOptions {
  send: (chunk: string) => void;
  relay: (player: SessionPlayer, entry: SessionRelayEntry) => void;
  close?: () => void;
  onJoin?: (player: SessionPlayer) => void;
  now?: () => number;
}
/** Reply of any other command: a room snapshot, or another report (fire). */
export type SessionCommandReply = WireSnapshot & { snapshot?: never };
interface SessionReply {
  status: number;
  body?: unknown;
  /** The room's state follows the reply (STATE_PUSH_ID): it is the command's result. */
  state?: true;
}
/** A reply kept for a repeated command: its JSON, and whether a state followed it. */
interface KeptReply {
  text: string;
  state: boolean;
}
type StatusError = Error & { status?: number };

/** How often a connection receives the room's state: on foot or dead, and otherwise (ms). */
export const STATE_INTERVAL_WALKING_MS = 100;
export const STATE_INTERVAL_MS = 250;

// Session identity comes from its DTLS connection, never from a player ID supplied
// in a command. Old command IDs can never execute again after cache eviction.
export class GameSession {
  game: SessionGame;
  send: (chunk: string) => void;
  relay: (player: SessionPlayer, entry: SessionRelayEntry) => void;
  close: (() => void) | undefined;
  onJoin: ((player: SessionPlayer) => void) | undefined;
  now: () => number;
  replies: Map<number, KeptReply>;
  replyBytes: number;
  highWater: number;
  lastSeq: number;
  player: SessionPlayer | null;
  closed: boolean;
  window: number;
  count: number;
  motionCount: number;
  lastAt: number;
  lastRosterKey: string | null;
  lastRosterMeta: SessionRosterMeta | null;
  lastWireSnapshot: WireState | null;
  motionRefreshAt: number;
  /** When the next pushed state is due (ms). */
  stateDueAt: number;
  constructor(
    game: SessionGame,
    { send, relay, close, onJoin, now = Date.now }: GameSessionOptions = {} as GameSessionOptions,
  ) {
    this.game = game;
    this.send = send;
    this.relay = relay;
    this.close = close;
    this.onJoin = onJoin;
    this.now = now;
    this.replies = new Map();
    this.replyBytes = 0;
    this.highWater = 0;
    this.lastSeq = -1;
    this.player = null;
    this.closed = false;
    this.window = now();
    this.count = 0;
    this.motionCount = 0;
    this.lastAt = now();
    this.lastRosterKey = null;
    this.lastRosterMeta = null;
    this.lastWireSnapshot = null;
    this.motionRefreshAt = -Infinity;
    this.stateDueAt = -Infinity;
  }
  rate(motion = false): boolean {
    const now = this.now();
    if (now - this.window >= 1000) {
      this.window = now;
      this.count = 0;
      this.motionCount = 0;
    }
    if (motion) return ++this.motionCount <= 60;
    return ++this.count <= 120;
  }
  command(raw: unknown): void {
    if (this.closed) return;
    if (typeof raw !== 'string' || raw.length > MAX_COMMAND_BYTES) {
      this.stop();
      return;
    }
    // A burst above the command rate is refused, not fatal: the command is not
    // executed (its ID stays usable) and the client receives a 429 reply.
    const allowed = this.rate();
    let message;
    try {
      message = JSON.parse(raw);
    } catch {
      this.stop();
      return;
    }
    if (
      message.v !== PROTOCOL ||
      !Number.isSafeInteger(message.id) ||
      message.id < 1 ||
      typeof message.path !== 'string' ||
      !message.body ||
      typeof message.body !== 'object'
    ) {
      this.stop();
      return;
    }
    this.lastAt = this.now();
    if (!allowed) {
      this.output({ status: 429, body: { error: 'Trop de commandes ; réessayez.' } }, message.id);
      return;
    }
    const kept = this.replies.get(message.id);
    if (kept) {
      this.output(kept.text, message.id);
      // A repeated command gets the room's state as it is now.
      if (kept.state) this.sendState();
      return;
    }
    if (message.id <= this.highWater) {
      this.output(
        { status: 409, body: { error: 'Commande déjà traitée ; résultat expiré.' } },
        message.id,
      );
      return;
    }
    this.highWater = message.id;
    let reply: SessionReply;
    let state: WireSnapshot | undefined;
    try {
      let body: SessionJoinReply | SessionCommandReply | null | undefined;
      if (message.path === 'join') {
        if (this.player) throw Object.assign(Error('Session déjà ouverte.'), { status: 409 });
        body = this.game.join(message.body);
        this.player = { code: body.snapshot.code, id: body.id };
        // A resumed pilot must not keep an older connection alive.
        if (body.resumed) this.onJoin?.(this.player);
      } else {
        if (!this.player) throw Object.assign(Error('Rejoignez une salle.'), { status: 401 });
        body = this.game.command(this.player.code, this.player.id, message.path, message.body, {
          rosterKey: this.lastRosterKey,
          rosterMeta: this.lastRosterMeta,
        });
      }
      // Only room snapshots share the per-connection baseline. Some replies are
      // not snapshots (aircraft-fire returns its fire report): encoding one as
      // a snapshot patch broke the browser's next decode and closed the link.
      // A room snapshot never travels in a reply: it follows it as the room's state. Other
      // replies (aircraft-fire returns its fire report) go as they are.
      if (message.path === 'join') {
        const { snapshot, ...joined } = body as SessionJoinReply;
        state = snapshot;
        reply = { status: 200, body: joined, state: true };
      } else if (Object.hasOwn(body ?? {}, 'rosterRevision')) {
        state = body as SessionCommandReply;
        reply = { status: 200, state: true };
      } else reply = { status: 200, body };
    } catch (error) {
      reply = {
        status: (error as StatusError).status || 500,
        body: {
          error: (error as StatusError).status
            ? (error as StatusError).message
            : 'Erreur du serveur de jeu.',
        },
      };
      if (!(error as StatusError).status) console.error(error);
    }
    // Cache JSON strings, not references to mutable domain state.
    const encoded = JSON.stringify(reply);
    this.replies.set(message.id, { text: encoded, state: !!reply.state });
    this.replyBytes += encoded.length;
    while (this.replies.size > 32 || this.replyBytes > 1024 * 1024) {
      const oldest = this.replies.keys().next().value;
      this.replyBytes -= this.replies.get(oldest!)!.text.length;
      this.replies.delete(oldest!);
    }
    this.output(encoded, message.id);
    if (reply.state) this.sendState(state);
  }
  /**
   * A room snapshot as this connection sends it, as a pushed state: one roster baseline and
   * one differential baseline, in the order the states are sent.
   */
  toWire(domainSnapshot: WireSnapshot): WireSnapshot {
    // Omit the roster BEFORE snapshot cloning, then compact initial rosters and event deltas.
    const snapshot: WireSnapshot = { ...domainSnapshot };
    // Read roster metadata before encoding: most fields then move into $patch.
    const key = snapshotRosterKey(snapshot),
      meta = {
        core: snapshotRosterCore(snapshot),
        revision: snapshot.rosterRevision,
        total: snapshot.total,
      };
    // Other players' positions in reliable messages: refreshed at 1 Hz only.
    const refresh = this.now() - this.motionRefreshAt >= MOTION_REFRESH_MS;
    if (refresh) this.motionRefreshAt = this.now();
    this.lastWireSnapshot = encodeSnapshotForWire(snapshot, this.lastWireSnapshot, {
      holdMotionOf: refresh ? undefined : this.player?.id,
    });
    if (snapshot.rosterGroups || snapshot.rosterAddGroups) {
      this.lastRosterKey = key;
      this.lastRosterMeta = meta;
    }
    return snapshot;
  }
  /**
   * Sends the room's state when it is due: every STATE_INTERVAL_WALKING_MS on foot or dead,
   * every STATE_INTERVAL_MS otherwise. Driven by the server's room loop.
   */
  pushStateIfDue(): void {
    if (this.closed || !this.player || this.now() < this.stateDueAt) return;
    this.sendState();
  }
  /**
   * Sends the room's state now: `snapshot` when a command just built it, the room as it is
   * otherwise. The next one is due a period later.
   */
  sendState(snapshot?: WireSnapshot): void {
    if (this.closed || !this.player) return;
    try {
      const { player } = this.game.player(this.player.code, this.player.id);
      this.stateDueAt =
        this.now() +
        (player.life !== 'alive' || player.mode === 'foot'
          ? STATE_INTERVAL_WALKING_MS
          : STATE_INTERVAL_MS);
      const state =
        snapshot ??
        this.game.state(this.player.code, this.player.id, {
          rosterKey: this.lastRosterKey,
          rosterMeta: this.lastRosterMeta,
        });
      this.output(JSON.stringify({ status: 200, body: this.toWire(state) }), STATE_PUSH_ID);
    } catch (error) {
      if ((error as StatusError).status === 401) this.stop();
      else if (!(error as StatusError).status) console.error(error);
    }
  }
  output(value: string | SessionReply, id: number): void {
    try {
      for (const chunk of typeof value === 'string'
        ? encodeReplyText(value, id)
        : encodeReply(value, id))
        this.send(chunk);
    } catch {
      this.stop();
    }
  }
  motion(raw: unknown): void {
    if (
      this.closed ||
      !this.player ||
      typeof raw !== 'string' ||
      raw.length > 4096 ||
      !this.rate(true)
    )
      return;
    try {
      const message = JSON.parse(raw);
      if (
        message.v !== PROTOCOL ||
        !Number.isSafeInteger(message.seq) ||
        message.seq <= this.lastSeq ||
        !validMotion(message.state)
      )
        return;
      const { room, player } = this.game.player(this.player.code, this.player.id);
      if (
        message.incarnation !== player.incarnation ||
        message.occupation !== player.occupation ||
        message.mode !== player.mode ||
        (message.state.vehicle || null) !== player.vehicle_id ||
        (message.state.seat || null) !== player.seat
      )
        return;
      this.lastSeq = message.seq;
      this.lastAt = this.now();
      player.seen = this.now();
      room.touched = this.now();
      this.game.sync(room, player, {
        mode: player.mode,
        state: message.state,
        ground: message.state.ground,
      });
      // Large rooms cannot afford 20 broadcasts/s × every sender × every peer.
      // Process every accepted state but halve only the lossy relay rate at 40+ pilots.
      if (roomPlayers(room.world).length < 40 || message.seq % 2 === 0)
        this.relay(this.player, {
          peer: player.motionIndex,
          seq: message.seq,
          captured: Number.isFinite(message.at) ? message.at : undefined,
          state: { ...message.state, fire: player.state.fire },
        });
    } catch (error) {
      if ((error as StatusError).status === 401) this.stop();
    }
  }
  stop(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.player) this.game.disconnect(this.player.code, this.player.id);
    this.replies.clear();
    this.lastWireSnapshot = null;
    this.lastRosterMeta = null;
    this.close?.();
  }
}
