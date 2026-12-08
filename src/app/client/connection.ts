// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { LocalMotion } from '../../mechanics/seating/client/boarding.frame.ts';
import type { JoinReply, RoomSnapshot } from '../../common/room-snapshot.ts';
import type { RoomCommandError } from '../../engine/net/room-command.ts';
import type { UdpClientOptions } from '../../engine/net/udp-client.ts';
import * as THREE from 'three/webgpu';
import { createAppearancePicker } from '../../mechanics/appearance/client/appearance-picker.ui.ts';
import type { Untyped } from '../../common/types.ts';
import { MAP } from '../../common/scale.ts';
import { MotionTrack } from '../../engine/net/network.ts';
import { RECONNECT_AFTER_MS } from '../../engine/net/udp-protocol.ts';
import { RECONNECT_WINDOW_MS } from '../../engine/net/udp-protocol.ts';
import { UdpClient } from '../../engine/net/udp-client.ts';
import { WsClient } from '../../engine/net/ws-client.ts';

// Game transport: UDP (WebRTC) first. Networks that block UDP (many company
// networks only let HTTPS out) fall back to TCP over a WebSocket, with the same
// protocol. Once UDP has failed in this page, reconnections go straight to TCP.
const UDP_OPEN_MS = 5000;

/** A command's reply, as far as its time stamps go: they keep the clock in step. */
interface StampedReply {
  now?: number;
  receivedAt?: number;
  snapshot?: { now?: number; receivedAt?: number };
}

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface ConnectionContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly accept: (reply: unknown, force?: boolean) => void;
  clockOffset: number;
  id: string;
  identityKey: string | null;
  joined: boolean;
  lastSnap: number;
  readonly notify: (message: string, seconds?: number) => void;
  /** The connection to the server: UDP, or its TCP fallback. */
  peerMotion: UdpClient | null;
  reconnecting: boolean;
  /** A boarding or leaving command is on its way: a pushed state would undo its prediction. */
  readonly vehicleBusy: boolean;
  room: string;
  snap: RoomSnapshot | null;
  transport: 'udp' | 'tcp';
  /** This player's motion, sent to the server every MOTION_SEND_MS. */
  readonly localMotion: () => LocalMotion;
}

/** How often this player's motion leaves for the server, in milliseconds. */
const MOTION_SEND_MS = 50;
/** How often the connection measures its round trip, in milliseconds. */
const MEASURE_MS = 2000;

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
  const appearancePicker = createAppearancePicker(THREE, {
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
  setInterval(() => {
    if (ctx.joined) ctx.peerMotion?.measure().catch(() => {});
  }, MEASURE_MS);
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
      (stats?.udp
        ? '● UDP'
        : stats?.tcp
          ? '● TCP (SECOURS)'
          : ctx.reconnecting
            ? '● RECONNEXION…'
            : '● CONNEXION INTERROMPUE') +
      ' · ' +
      ctx.snap.pilots.length +
      ' PILOTE' +
      (ctx.snap.pilots.length > 1 ? 'S' : '');
    ctx.$('net').title =
      (stats?.tcp
        ? 'Réseau sans UDP : partie en TCP (WebSocket), moins fluide si le réseau perd des paquets'
        : 'Serveur en mémoire · mouvements à 20 Hz · commandes fiables sur UDP') +
      (stats?.error ? ' · ' + stats.error : '');
  }
  async function openConnection() {
    const open = async (Client: typeof UdpClient, extra: UdpClientOptions = {}) => {
      const client = new Client({
        // A stuck connection is replaced by a fresh one well before the
        // server forgets this pilot (see reconnect()).
        disconnectGrace: RECONNECT_AFTER_MS,
        onMotion: (peer, state, time, seq, captured) =>
          track(peer).push(state, time, seq, 'relay', captured ?? undefined),
        // The room's state, pushed by the server (src/app/server/session.ts).
        onState: (state) => {
          if (!state || client !== ctx.peerMotion || !ctx.joined || ctx.vehicleBusy) return;
          state.receivedAt = performance.now();
          ctx.accept(state);
        },
        onClose: (error) => {
          // A UDP attempt abandoned for the TCP fallback is not a lost game.
          if (client !== ctx.peerMotion) return;
          ctx.$('net').textContent = '● CONNEXION INTERROMPUE';
          ctx.$('net').title = error.message;
          reconnect();
        },
        ...extra,
      });
      try {
        return await client.connect();
      } catch (error) {
        client.stop();
        throw error;
      }
    };
    let udpError = '';
    if (ctx.transport === 'udp')
      try {
        return await open(UdpClient, { openTimeout: UDP_OPEN_MS });
      } catch (error) {
        udpError = (error as Error).message;
      }
    try {
      const client = await open(WsClient);
      ctx.transport = 'tcp';
      return client;
    } catch (error) {
      throw Error((udpError ? 'UDP : ' + udpError + ' TCP : ' : '') + (error as Error).message);
    }
  }
  async function api(path: string, body: object): Promise<unknown> {
    const sent = Date.now();
    if (path === 'join') {
      ctx.peerMotion?.stop();
      ctx.peerMotion = null;
      ctx.peerMotion = await openConnection();
    }
    const client = ctx.peerMotion;
    if (!client) throw Error('Connexion au serveur absente.');
    const reply = (await client.request(path, body)) as StampedReply;
    if (reply.now) reply.receivedAt = performance.now();
    if (reply.snapshot?.now) reply.snapshot.receivedAt = performance.now();
    const stamp = reply.now || reply.snapshot?.now;
    if (stamp) {
      const estimate = stamp - (sent + Date.now()) / 2;
      ctx.clockOffset = ctx.lastSnap ? ctx.clockOffset * 0.85 + estimate * 0.15 : estimate;
    }
    return reply;
  }
  // Lost connection: open a new one and resume the same pilot (same body, seat,
  // life and papers) while the server still holds it. Local physics keeps running
  // meanwhile. The server answers 410 when the pilot can no longer be resumed.
  async function reconnect() {
    if (!ctx.joined || ctx.reconnecting || !ctx.identityKey) return;
    ctx.reconnecting = true;
    const deadline = performance.now() + RECONNECT_WINDOW_MS;
    let wait = 300;
    try {
      while (ctx.joined && performance.now() < deadline) {
        ctx.$('net').textContent = '● RECONNEXION…';
        try {
          const reply = (await api('join', {
            name: ctx.$<HTMLInputElement>('name').value,
            appearance: appearancePicker.value,
            code: ctx.room,
            resumeKey: ctx.identityKey,
            resume: ctx.id,
          })) as JoinReply;
          if (reply.id !== ctx.id)
            throw Object.assign(Error('Session différente.'), { status: 410 });
          ctx.accept(reply.snapshot, true);
          ctx.notify('Connexion rétablie', 2);
          return;
        } catch (error) {
          if ((error as RoomCommandError).status === 410) break;
          await new Promise((resolve) => setTimeout(resolve, wait));
          wait = Math.min(wait * 2, 2000);
        }
      }
      ctx.$('net').textContent = '● CONNEXION INTERROMPUE — RECHARGEZ';
    } finally {
      ctx.reconnecting = false;
    }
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
    openConnection,
    reconnect,
    action,
    track,
    motionTracks,
    remoteMotion,
  };
}
