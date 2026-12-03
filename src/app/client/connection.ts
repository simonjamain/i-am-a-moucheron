// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { PeerMotion } from '../../engine/net/network.ts';
import type * as THREE from 'three/webgpu';
import { MAP } from '../../common/scale.ts';
import { MotionTrack } from '../../engine/net/network.ts';
import { RECONNECT_AFTER_MS } from '../../engine/net/udp-protocol.ts';
import { RECONNECT_WINDOW_MS } from '../../engine/net/udp-protocol.ts';
import { UdpClient } from '../../engine/net/udp-client.ts';
import { WsClient } from '../../engine/net/ws-client.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface ConnectionContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly UDP_OPEN_MS: number;
  readonly accept: (reply: any, force?: any) => void;
  readonly appearancePicker: {
    readonly value:
      'aviator' | 'cowboy' | 'frontier' | 'operator' | 'signaler' | 'sky-pilot' | 'sunny' | 'toby';
    readonly active: boolean;
    select: (id: unknown) => void;
    draw(renderer: THREE.WebGPURenderer | null | undefined, deltaSeconds: number): undefined;
    stop(): void;
  };
  clockOffset: number;
  id: string;
  identityKey: string | null;
  /** The UDP (or its TCP fallback) connection when the server runs one, WebRTC otherwise. */
  joined: boolean;
  lastSnap: number;
  readonly motionTracks: Map<any, any>;
  readonly notify: (message: string, seconds?: number) => void;
  peerMotion: UdpClient | PeerMotion | null;
  reconnecting: boolean;
  room: string;
  snap: RoomSnapshot | null;
  transport: 'udp' | 'tcp';
  // Observation and death
}

export function createConnection(ctx: ConnectionContext) {
  function track(peer: any) {
    if (!ctx.motionTracks.has(peer))
      ctx.motionTracks.set(peer, new MotionTrack({ teleportDistance: MAP.metres(35) }));
    return ctx.motionTracks.get(peer);
  }
  function networkStatus() {
    if (!ctx.snap) return;
    if (globalThis.MOUCHERON_UDP) {
      const s = ctx.peerMotion instanceof UdpClient ? ctx.peerMotion.stats() : undefined;
      ctx.$('net').textContent =
        (s?.udp
          ? '● UDP'
          : s?.tcp
            ? '● TCP (SECOURS)'
            : ctx.reconnecting
              ? '● RECONNEXION…'
              : '● CONNEXION INTERROMPUE') +
        ' · ' +
        ctx.snap.pilots.length +
        ' PILOTE' +
        (ctx.snap.pilots.length > 1 ? 'S' : '');
      ctx.$('net').title =
        (s?.tcp
          ? 'Réseau sans UDP : partie en TCP (WebSocket), moins fluide si le réseau perd des paquets'
          : 'Serveur en mémoire · mouvements à 20 Hz · commandes fiables sur UDP') +
        (s?.error ? ' · ' + s.error : '');
      return;
    }
    const s = ctx.peerMotion?.stats(),
      peers = ctx.snap.pilots.length - 1,
      active = s?.active || 0;
    ctx.$('net').textContent =
      (Date.now() - ctx.lastSnap > 2500
        ? '● CONNEXION INSTABLE'
        : peers === 0
          ? '● EN LIGNE'
          : active === peers
            ? '● DIRECT'
            : active
              ? '● DIRECT + SECOURS'
              : '● SYNCHRO SERVEUR') +
      ' · ' +
      ctx.snap.pilots.length +
      ' PILOTE' +
      (ctx.snap.pilots.length > 1 ? 'S' : '');
    ctx.$('net').title =
      active +
      ' liaison(s) directe(s) à 20 Hz · ' +
      Math.max(0, peers - active) +
      ' en repli HTTP · affichage interpolé' +
      (!s?.enabled ? ' · WebRTC indisponible dans ce navigateur' : '') +
      (s?.udp ? ' · UDP confirmé sur ' + s.udp + ' liaison(s)' : '') +
      (s?.error ? ' · RTC : ' + s.error : '');
  }
  async function openConnection() {
    const open = async (Client: any, extra: any = {}) => {
      const client = new Client({
        // A stuck connection is replaced by a fresh one well before the
        // server forgets this pilot (see reconnect()).
        disconnectGrace: RECONNECT_AFTER_MS,
        onMotion: (peer: any, state: any, time: any, seq: any, captured: any) =>
          track(peer).push(state, time, seq, 'rtc', captured),
        onClose: (error: any) => {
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
      } catch (error: any) {
        client.stop();
        throw error;
      }
    };
    let udpError = '';
    if (ctx.transport === 'udp')
      try {
        return await open(UdpClient, { openTimeout: ctx.UDP_OPEN_MS });
      } catch (error: any) {
        udpError = error.message;
      }
    try {
      const client = await open(WsClient);
      ctx.transport = 'tcp';
      return client;
    } catch (error: any) {
      throw Error((udpError ? 'UDP : ' + udpError + ' TCP : ' : '') + error.message);
    }
  }
  async function api(path: any, body: any) {
    const sent = Date.now();
    if (globalThis.MOUCHERON_UDP) {
      if (path === 'join') {
        ctx.peerMotion?.stop();
        ctx.peerMotion = null;
        ctx.peerMotion = await openConnection();
      }
      const client = ctx.peerMotion;
      if (!(client instanceof UdpClient)) throw Error('Connexion au serveur absente.');
      const v: any = await client.request(
        path,
        path === 'sync'
          ? { ...body, incarnation: client.incarnation, occupation: client.occupation }
          : body,
      );
      if (v.now) v.receivedAt = performance.now();
      if (v.snapshot?.now) v.snapshot.receivedAt = performance.now();
      const stamp = v.now || v.snapshot?.now;
      if (stamp) {
        const estimate = stamp - (sent + Date.now()) / 2;
        ctx.clockOffset = ctx.lastSnap ? ctx.clockOffset * 0.85 + estimate * 0.15 : estimate;
      }
      return v;
    }
    const r = await fetch('/api/' + path, {
      cache: 'no-store',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(path === 'join' ? 20000 : 10000),
      body: JSON.stringify(body),
    });
    const v = await r.json();
    if (v.now) v.receivedAt = performance.now();
    if (v.snapshot?.now) v.snapshot.receivedAt = performance.now();
    if (v.now) {
      const estimate = v.now - (sent + Date.now()) / 2;
      ctx.clockOffset = ctx.lastSnap ? ctx.clockOffset * 0.85 + estimate * 0.15 : estimate;
    }
    if (!r.ok) {
      const error: Error & { status?: number } = Error(v.error || 'Connexion interrompue');
      error.status = r.status;
      throw error;
    }
    return v;
  }
  // Lost connection: open a new one and resume the same pilot (same body, seat,
  // life and papers) while the server still holds it. Local physics keeps running
  // meanwhile. The server answers 410 when the pilot can no longer be resumed.
  async function reconnect() {
    if (!ctx.joined || ctx.reconnecting || !globalThis.MOUCHERON_UDP || !ctx.identityKey) return;
    ctx.reconnecting = true;
    const deadline = performance.now() + RECONNECT_WINDOW_MS;
    let wait = 300;
    try {
      while (ctx.joined && performance.now() < deadline) {
        ctx.$('net').textContent = '● RECONNEXION…';
        try {
          const r = await api('join', {
            name: ctx.$<HTMLInputElement>('name').value,
            appearance: ctx.appearancePicker.value,
            code: ctx.room,
            resumeKey: ctx.identityKey,
            resume: ctx.id,
          });
          if (r.id !== ctx.id) throw Object.assign(Error('Session différente.'), { status: 410 });
          ctx.accept(r.snapshot, true);
          ctx.notify('Connexion rétablie', 2);
          return;
        } catch (error: any) {
          if (error.status === 410) break;
          await new Promise((resolve: any) => setTimeout(resolve, wait));
          wait = Math.min(wait * 2, 2000);
        }
      }
      ctx.$('net').textContent = '● CONNEXION INTERROMPUE — RECHARGEZ';
    } finally {
      ctx.reconnecting = false;
    }
  }
  async function action(path: any, extra: any = {}) {
    try {
      ctx.accept(await api(path, { id: ctx.id, ...extra }));
      return true;
    } catch (error: any) {
      ctx.notify(error.message, 3);
      return false;
    }
  }
  return { networkStatus, api, openConnection, reconnect, action, track };
}
