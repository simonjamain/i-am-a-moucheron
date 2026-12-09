// The browser's connection to its room (docs/networking.md): Colyseus matchmaking, then
// WebTransport (UDP) when the browser has it and the server offers it, else a WebSocket. Commands
// are request and reply; the room's view arrives as Colyseus patches and is read back as the
// snapshot the game knows; other players' motion goes to `onMotion` as it arrives.
import { Client, type Room } from '@colyseus/sdk';
import { RoomView, RoomViewReader } from './room-view.ts';
import type { JoinReply, RoomSnapshot, DamageEvent } from '../../common/room-snapshot.ts';

/** Where browsers open WebTransport, and the fingerprint they pin for a made certificate. */
export interface WebTransportEndpoint {
  port: number;
  fingerprint?: number[];
}
/** Joining's answer as the game reads it: who the player is, and the room as it is. */
export interface JoinedRoom extends JoinReply {
  snapshot: RoomSnapshot;
}
/**
 * Another player's motion as the server relays it: its sender, its number, its capture time
 * on the sender's clock (or null), and its parts, each the motion of one entity (the player,
 * the vehicle it pilots), not checked yet: the game checks each.
 */
export interface RelayedMotion {
  peer: string;
  seq: number;
  captured: number | null;
  pilotMotion: unknown;
  vehicleMotion: unknown;
}
/** Another player's motion, and when it arrived (performance clock, ms). */
export type MotionHandler = (motion: RelayedMotion, at: number) => void;
/** This player's motion as it leaves: its own, and the vehicle's it pilots (or null). */
export interface OutgoingMotion {
  pilotMotion: object;
  vehicleMotion: object | null;
}
export interface GameConnectionOptions {
  onMotion?: MotionHandler;
  /** The room's state, read back from its view (at most every STATE_MS). */
  onState?: (state: RoomSnapshot) => void;
  /** The connection is lost for good (its automatic reconnection gave up). */
  onClose?: (error: Error) => void;
  /** It dropped and is reconnecting (true), or it is back (false). */
  onReconnecting?: (reconnecting: boolean) => void;
}
/** Another player's motion as the server relays it (src/app/server/game-room.ts). */
interface Seat {
  webTransport?: WebTransportEndpoint;
  [field: string]: unknown;
}

/** Longest wait for WebTransport to open before the WebSocket is tried. */
const WEBTRANSPORT_OPEN_MS = 5000;
/** Longest wait for a command's reply. */
const COMMAND_TIMEOUT_MS = 20000;
/** Commands awaiting their reply, at most. */
const PENDING_COMMANDS = 32;
/** How often the room's state goes to the game, at most. */
const STATE_MS = 100;
/** Damage events kept for the game, newest last. */
const DAMAGE_KEPT = 64;

async function reserveSeat(options: object): Promise<Seat> {
  const response = await fetch(new URL('/matchmake/joinOrCreate/game', location.href), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(options),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw Object.assign(Error(body.error || 'Salle injoignable.'), { status: response.status });
  return body;
}

function withTimeout<Value>(
  promise: Promise<Value>,
  milliseconds: number,
  late: (value: Value) => void,
) {
  return new Promise<Value>((resolve, reject) => {
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      reject(Error('WebTransport ne répond pas.'));
    }, milliseconds);
    promise.then(
      (value) => {
        clearTimeout(timer);
        if (expired) late(value);
        else resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export class GameConnection {
  private room: Room<unknown, RoomView> | null = null;
  private reader = new RoomViewReader();
  private pending = 0;
  private motionSeq = 0;
  private stateAt = -Infinity;
  private stateTimer: ReturnType<typeof setTimeout> | null = null;
  private damage: DamageEvent[] = [];
  private remoteSeq = new Map<string, number>();
  private freshAt = new Map<string, number>();
  private self = '';
  private incarnation = 0;
  private occupation = 0;
  private mode = 'foot';
  private received = 0;
  private lastError = '';
  /** 'udp' over WebTransport, 'tcp' over the WebSocket fallback, '' while not connected. */
  transport: 'udp' | 'tcp' | '' = '';
  closed = false;
  private options: GameConnectionOptions;
  constructor(options: GameConnectionOptions = {}) {
    this.options = options;
  }

  /** Joins room `options.code` (matchmaking), then asks who this player is. */
  async join(options: Record<string, unknown>): Promise<JoinedRoom> {
    let udpError = '';
    const seat = await reserveSeat(options);
    if (seat.webTransport && 'WebTransport' in globalThis)
      try {
        const client = new Client(
          { hostname: location.hostname, port: seat.webTransport.port, secure: true },
          { protocol: 'h3' },
        );
        this.room = await withTimeout(
          client.consumeSeatReservation(
            { ...seat, fingerprint: seat.webTransport.fingerprint } as never,
            RoomView,
          ),
          WEBTRANSPORT_OPEN_MS,
          (late) => late.leave(),
        );
        this.transport = 'udp';
      } catch (error) {
        udpError = (error as Error).message;
      }
    if (!this.room)
      try {
        const client = new Client(location.origin.replace(/^http/, 'ws'));
        this.room = await client.consumeSeatReservation(
          (await reserveSeat(options)) as never,
          RoomView,
        );
        this.transport = 'tcp';
      } catch (error) {
        throw Error((udpError ? 'UDP : ' + udpError + ' TCP : ' : '') + (error as Error).message);
      }
    this.listen(this.room);
    const joined = (await this.room.request(
      'joined',
      {},
      { timeout: COMMAND_TIMEOUT_MS },
    )) as JoinReply;
    this.self = joined.id;
    return { ...joined, snapshot: this.snapshot() };
  }

  private listen(room: Room<unknown, RoomView>) {
    room.onMessage('motion', (message: RelayedMotion) => this.relayed(message));
    room.onMessage('damage', (events: DamageEvent[]) => {
      this.damage = [...this.damage, ...events].slice(-DAMAGE_KEPT);
    });
    room.onStateChange(() => this.changed());
    room.onDrop(() => this.options.onReconnecting?.(true));
    room.onReconnect(() => this.options.onReconnecting?.(false));
    room.onLeave((code: number, reason?: string) => {
      if (this.closed) return;
      this.fail(Error(reason || 'Connexion fermée (' + code + ').'));
    });
    room.onError((code: number, message?: string) => {
      this.lastError = message || 'Erreur ' + code;
    });
  }

  /** The room as it is now, read back from its view. */
  snapshot(): RoomSnapshot {
    const snapshot = this.reader.read(this.room!.state);
    snapshot.damage = this.damage;
    return snapshot;
  }

  // Another player's motion, relayed by the server as it arrived: kept when it is newer.
  private relayed(motion: RelayedMotion) {
    const { peer, seq } = motion;
    if (peer === this.self || !(seq > (this.remoteSeq.get(peer) ?? -1))) return;
    const now = performance.now();
    this.remoteSeq.set(peer, seq);
    this.freshAt.set(peer, now);
    this.received++;
    this.options.onMotion?.(
      { ...motion, captured: Number.isFinite(motion.captured) ? motion.captured : null },
      now,
    );
  }

  // A patch arrived: the room's state goes to the game at most every STATE_MS.
  private changed() {
    if (!this.room || !this.self) return;
    if (performance.now() - this.stateAt >= STATE_MS) this.deliver(this.snapshot());
    else this.stateTimer ??= setTimeout(() => this.deliver(this.snapshot()), STATE_MS);
  }

  private deliver(snapshot: RoomSnapshot) {
    if (this.stateTimer) clearTimeout(this.stateTimer);
    this.stateTimer = null;
    this.stateAt = performance.now();
    if (!this.closed) this.options.onState?.(snapshot);
  }

  /** Sends command `path`; its reply, or the room's state when that is its answer. */
  async request(path: string, body: unknown): Promise<unknown> {
    if (!this.room || this.closed) throw Error('Connexion indisponible.');
    if (this.pending >= PENDING_COMMANDS)
      throw Object.assign(Error('Connexion saturée.'), { status: 429 });
    this.pending++;
    try {
      const answer = (await this.room.request(
        'command',
        { path, body },
        { timeout: COMMAND_TIMEOUT_MS },
      )) as { reply?: unknown; state?: boolean };
      return answer.state ? this.snapshot() : answer.reply;
    } catch (error) {
      const refusal = (error as { reason?: { status?: number; error?: string } }).reason;
      if (refusal)
        throw Object.assign(Error(refusal.error || 'Refusé.'), { status: refusal.status });
      throw Error(
        this.closed ? this.lastError || 'Connexion fermée.' : 'Le serveur ne répond pas.',
      );
    } finally {
      this.pending--;
    }
  }

  /** This player's life, post and mode, which its motion is checked against. */
  observe(snapshot: RoomSnapshot | null | undefined, self: string): void {
    this.self = self;
    const own = snapshot?.pilots?.find((pilot) => pilot.id === self);
    if (own) {
      this.incarnation = own.incarnation;
      this.occupation = own.occupation;
      this.mode = own.mode;
    }
  }

  /** This player's motion, on the unreliable channel. */
  send(motion: OutgoingMotion): void {
    if (!this.room || this.closed) return;
    this.room.sendUnreliable('motion', {
      seq: ++this.motionSeq,
      // Capture time on this page's clock: receivers space samples by it.
      at: Math.round(performance.now() * 10) / 10,
      incarnation: this.incarnation,
      occupation: this.occupation,
      mode: this.mode,
      pilotMotion: motion.pilotMotion,
      vehicleMotion: motion.vehicleMotion,
    });
  }

  /** A player whose motion arrived in the last 750 ms. */
  fresh(id: string): boolean {
    return performance.now() - (this.freshAt.get(id) ?? -Infinity) < 750;
  }

  /** The room's pilots: those who left are forgotten. */
  reconcile(pilots: Iterable<{ id: string }>): void {
    const members = new Set([...pilots].map((pilot) => pilot.id));
    for (const id of [...this.freshAt.keys()])
      if (!members.has(id)) {
        this.freshAt.delete(id);
        this.remoteSeq.delete(id);
      }
  }

  stats() {
    return {
      active: [...this.freshAt.keys()].filter((id) => this.fresh(id)).length,
      total: this.freshAt.size,
      received: this.received,
      udp: this.transport === 'udp' ? 1 : 0,
      tcp: this.transport === 'tcp' ? 1 : 0,
      error: this.lastError,
    };
  }

  /** Leaves the room on purpose: the server frees this player's seat at once. */
  leave(): void {
    if (this.closed) return;
    this.closed = true;
    void this.room?.leave(true);
    this.stop();
  }

  private fail(error: Error): void {
    if (this.closed) return;
    this.lastError = error.message;
    this.stop();
    this.options.onClose?.(error);
  }

  stop(): void {
    this.closed = true;
    this.transport = '';
    if (this.stateTimer) clearTimeout(this.stateTimer);
    if (this.room?.connection.isOpen) void this.room.leave(false);
    this.room = null;
  }
}
