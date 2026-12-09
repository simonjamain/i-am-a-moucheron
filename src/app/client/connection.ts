// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { LocalMotion } from '../../mechanics/seating/client/boarding.frame.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { Engine } from '@babylonjs/core/Engines/engine.js';
import { createAppearancePicker } from '../../mechanics/appearance/client/appearance-picker.ui.ts';
import type { Untyped } from '../../common/types.ts';
import { MAP } from '../../common/scale.ts';
import { MotionTrack } from '../../engine/net/network.ts';
import { GameConnection } from '../../engine/net/game-connection.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface ConnectionContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly accept: (reply: unknown, force?: boolean) => void;
  /** The engine the appearance picker draws its figure with, over the game's image. */
  readonly engine: Engine;
  clockOffset: number;
  id: string;
  identityKey: string | null;
  joined: boolean;
  lastSnap: number;
  readonly notify: (message: string, seconds?: number) => void;
  /** The connection to the room: WebTransport (UDP), or its WebSocket (TCP) fallback. */
  peerMotion: GameConnection | null;
  reconnecting: boolean;
  /** A boarding or leaving command is on its way: a pushed state would undo its prediction. */
  readonly vehicleBusy: boolean;
  room: string;
  snap: RoomSnapshot | null;
  /** This player's motion, sent to the server every MOTION_SEND_MS. */
  readonly localMotion: () => LocalMotion;
}

/** How often this player's motion leaves for the server, in milliseconds. */
const MOTION_SEND_MS = 50;

export function createConnection(ctx: ConnectionContext) {
  // Other players' relayed motions, interpolated (src/engine/net/network.ts).
  const motionTracks = new Map<string, MotionTrack>();
  /** A relayed motion's state as it is drawn now: interpolated when it has a track. */
  function remoteMotion(motion: Untyped) {
    return motionTracks.get(motion.id)?.sample(performance.now()) || motion.state;
  }
  // The home screen: the room code from the link, the name from the last visit.
  const room = new URLSearchParams(location.search).get('room');
  if (room) ctx.$<HTMLInputElement>('code').value = room.replace(/[^a-z0-9]/gi, '').slice(0, 10);
  let storedAppearance: string | null = null;
  try {
    ctx.$<HTMLInputElement>('name').value = localStorage.getItem('moucheron-name') || '';
    storedAppearance = localStorage.getItem('moucheron-appearance');
  } catch {
    // Private browsing may disable localStorage entirely.
  }
  // The character the player picks before joining, remembered in this browser.
  const appearancePicker = createAppearancePicker(ctx.engine, {
    root: ctx.$('appearance'),
    shade: ctx.$('shade'),
    label: ctx.$('appearanceName'),
    prev: ctx.$('appearancePrev'),
    next: ctx.$('appearanceNext'),
    initial: storedAppearance,
    onChange(value) {
      try {
        localStorage.setItem('moucheron-appearance', value);
      } catch {
        // Private browsing may disable localStorage entirely.
      }
    },
  });
  setInterval(() => {
    if (ctx.joined) ctx.peerMotion?.send(ctx.localMotion());
  }, MOTION_SEND_MS);
  addEventListener('pagehide', () => ctx.peerMotion?.leave());
  function track(peer: string): MotionTrack {
    let motion = motionTracks.get(peer);
    if (!motion) {
      motion = new MotionTrack({ teleportDistance: MAP.metres(35) });
      motionTracks.set(peer, motion);
    }
    return motion;
  }
  function networkStatus() {
    if (!ctx.snap) return;
    const stats = ctx.peerMotion?.stats();
    ctx.$('net').textContent =
      (ctx.reconnecting
        ? '● RECONNEXION…'
        : stats?.udp
          ? '● UDP'
          : stats?.tcp
            ? '● TCP (SECOURS)'
            : '● CONNEXION INTERROMPUE') +
      ' · ' +
      ctx.snap.pilots.length +
      ' PILOTE' +
      (ctx.snap.pilots.length > 1 ? 'S' : '');
    ctx.$('net').title =
      (stats?.tcp
        ? 'Réseau sans UDP : partie en TCP (WebSocket), moins fluide si le réseau perd des paquets'
        : 'WebTransport : mouvements en datagrammes UDP à 20 Hz, commandes sur flux fiable') +
      (stats ? ' · mouvements reçus : ' + stats.received : '') +
      (stats?.error ? ' · ' + stats.error : '');
  }
  /** A new connection to the room, wired to the game: motion, state and loss. */
  function openConnection(): GameConnection {
    const connection: GameConnection = new GameConnection({
      onMotion: (peer, state, time, seq, captured) =>
        track(peer).push(state, time, seq, 'relay', captured ?? undefined),
      onState: (state) => {
        if (connection !== ctx.peerMotion || !ctx.joined || ctx.vehicleBusy) return;
        stamp(state);
        ctx.accept(state);
      },
      // Colyseus reconnects by itself while the server keeps the seat (RECONNECT_SECONDS).
      onReconnecting: (reconnecting) => {
        ctx.reconnecting = reconnecting;
        if (!reconnecting) ctx.notify('Connexion rétablie', 2);
      },
      onClose: (error) => {
        if (connection !== ctx.peerMotion) return;
        ctx.reconnecting = false;
        ctx.$('net').textContent = '● CONNEXION INTERROMPUE — RECHARGEZ';
        ctx.$('net').title = error.message;
      },
    });
    return connection;
  }
  /** Marks a state's arrival and keeps the clock in step with the server's. */
  function stamp(state: RoomSnapshot, sent = Date.now()) {
    state.receivedAt = performance.now();
    const estimate = state.now - (sent + Date.now()) / 2;
    ctx.clockOffset = ctx.lastSnap ? ctx.clockOffset * 0.85 + estimate * 0.15 : estimate;
  }
  async function api(path: string, body: object): Promise<unknown> {
    const sent = Date.now();
    if (path === 'join') {
      ctx.peerMotion?.stop();
      const connection = (ctx.peerMotion = openConnection());
      const joined = await connection.join(body as Record<string, unknown>);
      stamp(joined.snapshot, sent);
      return joined;
    }
    if (!ctx.peerMotion) throw Error('Connexion au serveur absente.');
    const reply = await ctx.peerMotion.request(path, body);
    if (reply && typeof reply === 'object' && 'pilots' in reply) stamp(reply as RoomSnapshot, sent);
    return reply;
  }
  async function action(path: string, extra: object = {}): Promise<boolean> {
    try {
      ctx.accept(await api(path, { id: ctx.id, ...extra }));
      return true;
    } catch (error) {
      ctx.notify((error as Error).message, 3);
      return false;
    }
  }
  return {
    appearancePicker,
    networkStatus,
    api,
    action,
    track,
    motionTracks,
    remoteMotion,
  };
}
