// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { showText } from '../../engine/dom-text.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { Engine } from '@babylonjs/core/Engines/engine.js';
import { createAppearancePicker } from '../../mechanics/appearance/client/appearance-picker.ui.ts';
import { MAP } from '../../common/scale.ts';
import { MotionTrack, type GroundReport } from '../../engine/net/network.ts';
import { GameConnection, type OutgoingMotion } from '../../engine/net/game-connection.ts';
import { checkedPilotMotion, type PilotMotion } from '../../mechanics/player/pilot-motion.rules.ts';
import { checkedVehicleMotion } from '../../mechanics/vehicle/vehicle-motion.rules.ts';
import type { PilotState } from '../../mechanics/player/pilot.components.ts';
import type { VehicleMotion } from '../../mechanics/vehicle/room-vehicle.components.ts';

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
  readonly outgoingMotion: () => OutgoingMotion;
}

/** How often this player's motion leaves for the server, in milliseconds. */
const MOTION_SEND_MS = 50;
/** A vehicle's relayed motion is drawn while it keeps arriving; then the snapshot's state is. */
const VEHICLE_FRESH_MS = 750;

/** The track of a vehicle's motion as one pilot relays it. */
const vehicleKey = (vehicleId: string, pilotId: string) => vehicleId + '|' + pilotId;

export function createConnection(ctx: ConnectionContext) {
  // Other players' relayed motions, interpolated (src/engine/net/network.ts): one track per
  // player, and one per vehicle and the pilot who relays it.
  const motionTracks = new Map<string, MotionTrack<PilotMotion>>();
  const vehicleTracks = new Map<string, MotionTrack<VehicleMotion>>();
  /** Another player's own motion as it is drawn now: interpolated, or as the snapshot says. */
  function remoteMotion(pilot: { id: string; state: PilotState }): PilotMotion {
    return (
      motionTracks.get(pilot.id)?.sample(performance.now()) ?? { ...pilot.state, missile: null }
    );
  }
  /** Where another player's body walks, as its motion last relayed it. */
  function relayedGround(playerId: string): GroundReport | null {
    return motionTracks.get(playerId)?.sample(performance.now())?.ground ?? null;
  }
  /**
   * A vehicle's motion as its pilot relays it, drawn now; null when none arrived lately (the
   * snapshot's state is then drawn).
   */
  function relayedVehicleMotion(vehicleId: string, pilotId: string): VehicleMotion | null {
    const track = vehicleTracks.get(vehicleKey(vehicleId, pilotId));
    if (!track || performance.now() - track.lastReceived > VEHICLE_FRESH_MS) return null;
    return track.sample(performance.now());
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
    if (ctx.joined) ctx.peerMotion?.send(ctx.outgoingMotion());
  }, MOTION_SEND_MS);
  addEventListener('pagehide', () => ctx.peerMotion?.leave());
  function track(peer: string): MotionTrack<PilotMotion> {
    let motion = motionTracks.get(peer);
    if (!motion) {
      motion = new MotionTrack({ teleportDistance: MAP.metres(35) });
      motionTracks.set(peer, motion);
    }
    return motion;
  }
  function vehicleTrack(vehicleId: string, pilotId: string): MotionTrack<VehicleMotion> {
    const key = vehicleKey(vehicleId, pilotId);
    let motion = vehicleTracks.get(key);
    if (!motion) {
      // Tracks no motion fed lately are dropped as a new one starts (a pilot changed vehicle).
      for (const [otherKey, other] of vehicleTracks)
        if (performance.now() - other.lastReceived > 5000) vehicleTracks.delete(otherKey);
      motion = new MotionTrack({ teleportDistance: MAP.metres(35) });
      vehicleTracks.set(key, motion);
    }
    return motion;
  }
  function networkStatus() {
    if (!ctx.snap) return;
    const stats = ctx.peerMotion?.stats();
    showText(
      ctx.$('net'),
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
        (ctx.snap.pilots.length > 1 ? 'S' : ''),
    );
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
      onMotion: ({ peer, seq, captured, pilotMotion, vehicleMotion }, time) => {
        const own = checkedPilotMotion(pilotMotion),
          vehicle = vehicleMotion ? checkedVehicleMotion(vehicleMotion) : null;
        if (own) track(peer).push(own, time, seq, 'relay', captured ?? undefined);
        if (vehicle)
          vehicleTrack(vehicle.id, peer).push(vehicle, time, seq, 'relay', captured ?? undefined);
      },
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
        showText(ctx.$('net'), '● CONNEXION INTERROMPUE — RECHARGEZ');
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
    relayedGround,
    relayedVehicleMotion,
  };
}
