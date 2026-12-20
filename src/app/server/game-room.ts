// One game room as Colyseus hosts it (docs/networking.md): the players who share a room code
// join it by matchmaking, send their commands and motion as messages, and receive the room's
// view (src/engine/net/room-view.ts), written from the ECS world before each patch.
import {
  ClientState,
  Protocol,
  Room,
  getMessageBytes,
  type Client,
  type MessageContext,
} from '@colyseus/core';
import { Encoder } from '@colyseus/schema';
import type { Game } from './game.ts';
import { RECONNECT_SECONDS, roomCode, rosterCore } from './game.ts';
import { ROOM_STEP_SECONDS, type Room as GameRoomState } from '../../common/server/room.ts';
import { newRoomView, writeRoomView, type RoomView } from '../../engine/net/room-view.ts';
import { checkedPilotMotion } from '../../mechanics/player/pilot-motion.rules.ts';
import { checkedVehicleMotion } from '../../mechanics/vehicle/vehicle-motion.rules.ts';
import type { Received } from '../../engine/net/received.ts';
import type { JoinReply } from '../../common/room-snapshot.ts';

// A room's full view (its base, arena, roster of 900 insects) runs past Colyseus's default 8 KB
// buffer: 600 KB at wave 12.
Encoder.BUFFER_SIZE = 1024 * 1024;

/** How often the room's view leaves for its players, in milliseconds. */
export const PATCH_MS = 50;
/** Longest command a player may send, in bytes of JSON. */
export const MAX_COMMAND_BYTES = 131072;
/** A room nobody is in closes after this long (ms). */
const ROOM_TTL_MS = 30 * 60_000;
/** Commands and motions a player may send per second; more are refused, not fatal. */
const COMMAND_RATE = 120;
const MOTION_RATE = 60;

/** What the room keeps of each connected player. */
interface Member {
  id: string;
  /** The number of its last motion. */
  motionSeq: number;
  /** Its window of one second and what it sent in it. */
  window: number;
  commands: number;
  motions: number;
  /** The newest damage event sent to it. */
  damageSeen: number;
  /** Who it is and its pilot as it joined, until it asks. */
  joined: JoinReply;
}

type StatusError = Error & { status?: number };
const isFields = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

export class GameRoom extends Room<{ state: RoomView }> {
  /** The game every room belongs to, set by the server before any room opens. */
  static game: Game;
  code = '';
  members = new Map<string, Member>();
  override maxClients = 100;
  override autoDispose = false;

  get game(): Game {
    return GameRoom.game;
  }
  get room(): GameRoomState {
    return this.game.rooms.get(this.code)!;
  }

  override onCreate(options: Received) {
    this.code = roomCode(options);
    this.game.open(this.code, options.layout);
    this.setState(newRoomView());
    this.setPatchRate(PATCH_MS);
    // The room loop: the room advances by fixed steps (ROOM_STEP_SECONDS) while it is open.
    this.setSimulationInterval(() => this.step(), ROOM_STEP_SECONDS * 1000);
    this.onMessage('joined', (client) => this.members.get(client.sessionId)?.joined);
    this.onMessage('command', (client, message, context) => this.command(client, message, context));
    this.onMessage('motion', (client, message) => this.motion(client, message));
  }

  step() {
    const room = this.room;
    // A member leaves by its connection (onLeave), not by its silence: a page that compiles its
    // shaders, or a dropped connection waiting to come back, keeps its pilot.
    for (const member of this.members.values()) this.game.present(this.code, member.id);
    this.game.advance(room);
    if (!this.clients.length && this.game.now() - room.touched > ROOM_TTL_MS) this.disconnect();
  }

  override onBeforePatch() {
    this.writeView();
  }

  /** The room's view, written from its world as it is now. */
  writeView() {
    const room = this.room;
    const snapshot = this.game.snapshot(room);
    writeRoomView(this.state, snapshot, snapshot.roster ?? [], rosterCore(room));
    // Damage is the target's own news: it goes to that player alone.
    for (const client of this.clients) {
      const member = this.members.get(client.sessionId);
      if (!member) continue;
      const news = this.game
        .damageOf(this.code, member.id)
        .filter((damageEvent) => damageEvent.id > member.damageSeen);
      if (!news.length) continue;
      member.damageSeen = news[news.length - 1]!.id;
      client.send('damage', news);
    }
  }

  override onJoin(client: Client, options: Received) {
    const joined = this.game.join({ ...(isFields(options) ? options : {}), code: this.code });
    this.members.set(client.sessionId, {
      id: joined.id,
      motionSeq: -1,
      window: this.game.now(),
      commands: 0,
      motions: 0,
      damageSeen: 0,
      joined,
    });
    // The joining player's first state is the room with it, not the last patch's.
    this.writeView();
  }

  // A dropped connection may come back for a while: the pilot keeps its seat meanwhile.
  override async onDrop(client: Client) {
    await this.allowReconnection(client, RECONNECT_SECONDS).catch(() => this.onLeave(client));
  }

  override onLeave(client: Client) {
    const member = this.members.get(client.sessionId);
    if (!member) return;
    this.members.delete(client.sessionId);
    this.game.disconnect(this.code, member.id);
  }

  override onDispose() {
    this.game.close(this.code);
  }

  /** Counts one message in its window: false when it is over the rate. */
  allowed(member: Member, kind: 'commands' | 'motions'): boolean {
    const now = this.game.now();
    if (now - member.window >= 1000) {
      member.window = now;
      member.commands = 0;
      member.motions = 0;
    }
    return ++member[kind] <= (kind === 'commands' ? COMMAND_RATE : MOTION_RATE);
  }

  /** A command and its reply (a Colyseus request): its answer, or `{ state: true }` when the
   *  answer is the room as it is now, whose patch leaves before the reply. A refusal rejects the
   *  request with `{ status, error }`. */
  command(client: Client, message: unknown, context: MessageContext) {
    const member = this.members.get(client.sessionId);
    const refuse = (status: number, error: string) => context.reject({ status, error });
    if (
      !member ||
      !isFields(message) ||
      typeof message.path !== 'string' ||
      !isFields(message.body) ||
      JSON.stringify(message.body).length > MAX_COMMAND_BYTES
    )
      return refuse(400, 'Commande invalide.');
    if (!this.allowed(member, 'commands')) return refuse(429, 'Trop de commandes ; réessayez.');
    try {
      const answer = this.game.command(this.code, member.id, message.path, message.body);
      if (answer) return { reply: answer.reply };
      this.writeView();
      this.broadcastPatch();
      return { state: true };
    } catch (error) {
      const status = (error as StatusError).status;
      if (!status) console.error(error);
      return refuse(status || 500, status ? (error as Error).message : 'Erreur du serveur de jeu.');
    }
  }

  /**
   * A player's motion, and the motion of the vehicle it pilots: checked, applied to the world,
   * then sent on to the other players at once, one datagram each (the WebSocket's reliable
   * channel for those without WebTransport), with its number and capture time on its sender's
   * clock, which receivers space its samples by. The vehicle's goes on only when it was applied.
   */
  motion(client: Client, message: unknown) {
    const member = this.members.get(client.sessionId);
    if (!member || !isFields(message) || !this.allowed(member, 'motions')) return;
    const { seq, at, incarnation, occupation, mode } = message;
    const pilotMotion = checkedPilotMotion(message.pilotMotion),
      vehicleMotion =
        message.vehicleMotion === null || message.vehicleMotion === undefined
          ? null
          : checkedVehicleMotion(message.vehicleMotion);
    if (
      !Number.isSafeInteger(seq) ||
      (seq as number) <= member.motionSeq ||
      !pilotMotion ||
      (message.vehicleMotion && !vehicleMotion) ||
      typeof incarnation !== 'number' ||
      typeof occupation !== 'number' ||
      typeof mode !== 'string'
    )
      return;
    let moved;
    try {
      moved = this.game.move(this.code, member.id, {
        incarnation,
        occupation,
        mode,
        pilotMotion,
        vehicleMotion,
      });
    } catch (error) {
      if ((error as StatusError).status === 401) client.leave();
      return;
    }
    if (!moved) return;
    member.motionSeq = seq as number;
    const relayed = getMessageBytes.raw(Protocol.ROOM_DATA, 'motion', {
      peer: member.id,
      seq,
      captured: Number.isFinite(at) ? at : null,
      // What the server keeps of it (a fire without a gun is not one), and the missile.
      pilotMotion: { ...moved.kept, missile: pilotMotion.missile },
      vehicleMotion: moved.vehicleMoved ? vehicleMotion : null,
    });
    for (const other of this.clients)
      if (other !== client && other.state === ClientState.JOINED)
        if (other.rawUnreliable) other.rawUnreliable(relayed);
        else other.raw(relayed);
  }
}
