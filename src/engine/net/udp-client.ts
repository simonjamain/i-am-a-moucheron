import {
  PROTOCOL,
  COMMAND_CHANNEL,
  MOTION_CHANNEL,
  MOTION_OPTIONS,
  ReplyAssembler,
  udpDescription,
  MAX_COMMAND_BYTES,
  DISCONNECT_GRACE_MS,
  STATE_PUSH_ID,
} from './udp-protocol.ts';
import { validMotion } from './network.ts';
import { decodeMotionBatch, mergeMotion, type MotionObject } from './motion-wire.ts';
import type { Reply } from './udp-protocol.ts';
import type { MotionState } from './network.ts';

/** Remote motion callback: peer, state, receive time, sequence, sender capture time. */
export type UdpMotionHandler = (
  peer: string,
  state: MotionState,
  at: number,
  seq: number,
  captured?: number | null,
) => void;
export interface UdpClientOptions {
  Peer?: typeof RTCPeerConnection | null;
  fetcher?: typeof fetch;
  onMotion?: UdpMotionHandler;
  /** A room state the server pushed, decoded. */
  onState?: (state: UdpReplyBody) => void;
  onClose?: (error: Error) => void;
  timeout?: number;
  openTimeout?: number;
  disconnectGrace?: number;
}
/** Body of a successful command reply (a snapshot or another report). */
export type UdpReplyBody = Reply['body'];
type StatusError = Error & { status?: number };
type Timer = ReturnType<typeof setTimeout>;
interface PendingCommand {
  resolve: (body: UdpReplyBody) => void;
  reject: (error: StatusError) => void;
  timer: Timer;
}
/** A command whose reply said that the room's state follows it. */
interface AwaitedState {
  resolve: (state: UdpReplyBody) => void;
  reject: (error: StatusError) => void;
}
/** Batch entry before validation: checked field by field in receiveBatch(). */
interface UncheckedBatchEntry {
  /** Motion index of the pilot in the room (snapshot `pilots[].motionIndex`). */
  peer: number;
  seq: number;
  age: number;
  state: MotionObject;
  captured: number | null;
  key: boolean;
  keyId: number;
}
/** Snapshot fields read by observe(). */
export interface UdpObservedSnapshot {
  pilots?: readonly { id?: string; incarnation: number; occupation: number; mode: string }[];
}

export class UdpClient {
  Peer: typeof RTCPeerConnection | null | undefined;
  fetcher: typeof fetch;
  onMotion: UdpMotionHandler;
  onState: (state: UdpReplyBody) => void;
  onClose: (error: Error) => void;
  timeout: number;
  openTimeout: number;
  disconnectGrace: number;
  graceTimer: Timer | null;
  pending: Map<number, PendingCommand>;
  /** Commands answered, waiting for the state the server sends right after their reply. */
  awaitedStates: AwaitedState[];
  assembler: ReplyAssembler;
  seq: number;
  motionSeq: number;
  remoteSeq: Map<string, number>;
  /** Each peer's last key frame, by motion index: its deltas are relative to it. */
  keyFrames: Map<number, { id: number; state: MotionObject }>;
  /** Pilot id of each motion index of the room (from the snapshots). */
  peerIds: Map<number, string>;
  members: Set<string>;
  freshAt: Map<string, number>;
  protocol: string;
  enabled: boolean;
  closed: boolean;
  received: number;
  incarnation: number;
  occupation: number;
  mode: string;
  peerConnection?: RTCPeerConnection;
  commands!: RTCDataChannel;
  motion!: RTCDataChannel;
  self?: string;
  lastError?: string;
  constructor({
    Peer = globalThis.RTCPeerConnection,
    fetcher = globalThis.fetch?.bind(globalThis),
    onMotion = () => {},
    onState = () => {},
    onClose = () => {},
    timeout = 20000,
    // Longest wait for the UDP channels to open; the game falls back to TCP
    // (WsClient) sooner than the command timeout on networks blocking UDP.
    openTimeout = timeout,
    disconnectGrace = DISCONNECT_GRACE_MS,
  }: UdpClientOptions = {}) {
    this.Peer = Peer;
    this.fetcher = fetcher;
    this.onMotion = onMotion;
    this.onState = onState;
    this.onClose = onClose;
    this.timeout = timeout;
    this.openTimeout = openTimeout;
    this.disconnectGrace = disconnectGrace;
    this.graceTimer = null;
    this.pending = new Map();
    this.awaitedStates = [];
    this.assembler = new ReplyAssembler();
    this.seq = 0;
    this.motionSeq = 0;
    this.remoteSeq = new Map();
    this.keyFrames = new Map();
    this.peerIds = new Map();
    this.members = new Set();
    this.freshAt = new Map();
    this.protocol = '';
    this.enabled = !!Peer;
    this.closed = false;
    this.received = 0;
    this.incarnation = 0;
    this.occupation = 0;
    this.mode = 'foot';
  }
  async connect(): Promise<this> {
    if (!this.Peer) throw Error('Ce navigateur ne prend pas en charge WebRTC sur UDP.');
    const connection = (this.peerConnection = new this.Peer({
      iceServers: [],
      bundlePolicy: 'max-bundle',
    }));
    this.commands = connection.createDataChannel(COMMAND_CHANNEL, { ordered: true });
    this.motion = connection.createDataChannel(MOTION_CHANNEL, MOTION_OPTIONS);
    this.commands.onmessage = (event) => this.receiveReply(event.data);
    this.motion.binaryType = 'arraybuffer';
    this.motion.onmessage = (event) => {
      try {
        if (typeof event.data !== 'string') return this.receiveBatch(event.data);
        if (event.data.length > 4096) return;
        const message = JSON.parse(event.data);
        if (
          message.v !== PROTOCOL ||
          typeof message.peer !== 'string' ||
          !this.members.has(message.peer) ||
          !Number.isSafeInteger(message.seq) ||
          message.seq < 0 ||
          message.seq <= (this.remoteSeq.get(message.peer) ?? -1) ||
          !validMotion(message.state)
        )
          return;
        this.remoteSeq.set(message.peer, message.seq);
        this.freshAt.set(message.peer, performance.now());
        this.received++;
        this.onMotion(message.peer, message.state, performance.now(), message.seq);
      } catch {}
    };
    // A closed data channel never reopens (the server ended the session, or the
    // association died): report it at once instead of waiting for ICE timers.
    this.commands.onclose = this.motion.onclose = () =>
      this.fail(Error('Connexion UDP fermée par le serveur.'));
    // 'disconnected' is often transient in WebRTC (lost consent checks, Wi-Fi
    // hiccup) and recovers by itself. Only 'failed'/'closed', or a disconnection
    // lasting longer than the grace period, end the game connection.
    connection.onconnectionstatechange = () => {
      const state = connection.connectionState;
      if (state === 'disconnected') {
        this.graceTimer ??= setTimeout(() => {
          this.graceTimer = null;
          if (connection.connectionState === 'disconnected')
            this.fail(Error('Connexion UDP interrompue. Rechargez pour rejoindre la partie.'));
        }, this.disconnectGrace);
        return;
      }
      clearTimeout(this.graceTimer as Timer);
      this.graceTimer = null;
      if (['failed', 'closed'].includes(state))
        this.fail(Error('Connexion UDP interrompue. Rechargez pour rejoindre la partie.'));
    };
    try {
      await connection.setLocalDescription(await connection.createOffer());
      await this.gather(connection);
      const response = await this.fetcher('/rtc/offer', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(this.timeout),
        body: JSON.stringify({
          v: PROTOCOL,
          sdp: udpDescription(connection.localDescription!.sdp),
        }),
      });
      const answer = await response.json();
      if (!response.ok) throw Error(answer.error || 'Serveur UDP indisponible.');
      await connection.setRemoteDescription({
        type: 'answer',
        sdp: udpDescription(answer.sdp) as string,
      });
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          clearInterval(poll);
          reject(Error('UDP indisponible sur ce réseau.'));
        }, this.openTimeout);
        const poll = setInterval(() => {
          if (this.closed) {
            clearTimeout(timer);
            clearInterval(poll);
            reject(Error('Connexion UDP interrompue.'));
          } else if (this.commands.readyState === 'open' && this.motion.readyState === 'open') {
            clearTimeout(timer);
            clearInterval(poll);
            resolve();
          }
        }, 25);
      });
      await this.measure();
      if (this.protocol !== 'udp') throw Error('Transport UDP non confirmé : connexion refusée.');
    } catch (error) {
      this.stop();
      throw error;
    }
    return this;
  }
  // One packet (possibly a chunk) on the reliable command stream: a reply, or a pushed state.
  receiveReply(data: unknown): void {
    try {
      if (typeof data !== 'string' || data.length > 100000) throw Error('Paquet invalide.');
      const packet = JSON.parse(data);
      const pushed = packet.id === STATE_PUSH_ID;
      // Late replies cannot allocate an unbounded assembly buffer.
      if (!pushed && !this.pending.has(packet.id)) return;
      const reply = this.assembler.receive(packet);
      if (!reply) return;
      if (pushed) {
        if (reply.status >= 400 || !reply.body) return;
        // The state right after a command's reply is that command's result.
        const awaited = this.awaitedStates.shift();
        if (awaited) awaited.resolve(reply.body);
        else this.onState(reply.body);
        return;
      }
      const pending = this.pending.get(packet.id);
      if (!pending) return;
      this.pending.delete(packet.id);
      clearTimeout(pending.timer);
      if (reply.status >= 400)
        pending.reject(
          Object.assign(Error((reply.body as { error?: string }).error), { status: reply.status }),
        );
      // The room's state follows the reply: the command resolves with it (as its body, or as the
      // body's `snapshot` when the reply has one of its own, like `join`).
      else if (reply.state)
        this.awaitedStates.push({
          resolve: (state) =>
            pending.resolve(reply.body ? { ...reply.body, snapshot: state ?? undefined } : state),
          reject: pending.reject,
        });
      else pending.resolve(reply.body);
    } catch (error) {
      this.fail(error as Error);
    }
  }
  // Transport hooks, replaced by WsClient (TCP fallback).
  ready(): boolean {
    return !this.closed && this.protocol === 'udp' && this.commands?.readyState === 'open';
  }
  buffered(): number {
    return this.commands.bufferedAmount;
  }
  transmit(data: string): void {
    this.commands.send(data);
  }
  motionReady(): boolean {
    return (
      this.protocol === 'udp' &&
      this.motion?.readyState === 'open' &&
      this.motion.bufferedAmount <= 4096
    );
  }
  transmitMotion(data: string): void {
    this.motion.send(data);
  }
  gather(connection: RTCPeerConnection): Promise<void> {
    if (connection.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const finish = () => {
        clearTimeout(timer);
        connection.removeEventListener('icegatheringstatechange', check);
      };
      const check = () => {
        if (connection.iceGatheringState === 'complete') {
          finish();
          resolve();
        }
      };
      const timer = setTimeout(() => {
        finish();
        reject(Error('Découverte UDP impossible.'));
      }, this.timeout);
      connection.addEventListener('icegatheringstatechange', check);
      check();
    });
  }
  request(path: string, body: unknown): Promise<UdpReplyBody> {
    if (!this.ready()) return Promise.reject(Error('Connexion indisponible.'));
    if (this.pending.size >= 32 || this.buffered() > 256 * 1024)
      return Promise.reject(Object.assign(Error('Connexion saturée.'), { status: 429 }));
    const id = ++this.seq,
      data = JSON.stringify({ v: PROTOCOL, id, path, body });
    if (data.length > MAX_COMMAND_BYTES) return Promise.reject(Error('Commande trop volumineuse.'));
    return new Promise<UdpReplyBody>((resolve, reject) => {
      const timer = setTimeout(
        () => this.fail(Error('Confirmation UDP absente. Rechargez la partie.')),
        this.timeout,
      );
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.transmit(data);
      } catch (error) {
        this.fail(error as Error);
      }
    });
  }
  // Deliberate departure: tell the server (best effort, no reply awaited) so
  // that the pilot and its seat are released at once, then close.
  leave(): void {
    if (this.ready())
      try {
        this.transmit(JSON.stringify({ v: PROTOCOL, id: ++this.seq, path: 'leave', body: {} }));
        // Closing at once can drop the message: give it a moment to leave.
        // If the page dies first, the server expires the pilot (RESUME_MS).
        setTimeout(() => this.stop(), 200);
        return;
      } catch {}
    this.stop();
  }
  // Shared binary batch from the server: every player of the room receives the
  // same chunks, including its own entry, which is skipped. The entry age (time
  // spent in the server batch) is removed from the receive time.
  receiveBatch(data: unknown): void {
    if (!(data instanceof ArrayBuffer) || data.byteLength > 4096) return;
    let batch;
    try {
      batch = decodeMotionBatch(data);
    } catch {
      return;
    }
    const now = performance.now();
    for (const entry of batch.entries as unknown as UncheckedBatchEntry[]) {
      const { seq, age, captured } = entry,
        index = entry.peer,
        peer = this.peerIds.get(index);
      if (peer !== undefined && peer === this.self) continue;
      // A key frame is kept even if late, or from a player not listed yet (the key frames sent
      // when this player joined arrive before the room's list): the deltas are relative to it.
      if (entry.key) this.keyFrames.set(index, { id: entry.keyId, state: entry.state });
      if (peer === undefined || !this.members.has(peer)) continue;
      const key = this.keyFrames.get(index);
      // A delta whose key frame was lost waits for the next key frame (at most a second).
      if (!entry.key && key?.id !== entry.keyId) continue;
      const state = entry.key ? entry.state : mergeMotion(key!.state, entry.state);
      if (
        !Number.isSafeInteger(seq) ||
        seq < 0 ||
        seq <= (this.remoteSeq.get(peer) ?? -1) ||
        !validMotion(state)
      )
        continue;
      this.remoteSeq.set(peer, seq);
      this.freshAt.set(peer, now);
      this.received++;
      this.onMotion(peer, state, now - Math.min(age, 1000), seq, captured);
    }
  }
  observe(snapshot: UdpObservedSnapshot | null | undefined, self: string): void {
    this.self = self;
    const own = snapshot?.pilots?.find((pilot) => pilot.id === self);
    if (own) {
      this.incarnation = own.incarnation;
      this.occupation = own.occupation;
      this.mode = own.mode;
    }
  }
  send(state: MotionState): void {
    if (!this.motionReady()) return;
    const data = JSON.stringify({
      v: PROTOCOL,
      seq: ++this.motionSeq,
      // Capture time on this page's clock: receivers space samples by it.
      at: Math.round(performance.now() * 10) / 10,
      incarnation: this.incarnation,
      occupation: this.occupation,
      mode: this.mode,
      state,
    });
    if (data.length > 4096) return;
    try {
      this.transmitMotion(data);
    } catch (error) {
      this.fail(error as Error);
    }
  }
  /** The room's pilots (snapshot `pilots`): ids, and their motion index in the batches. */
  reconcile(pilots: Iterable<string | { id: string; motionIndex?: number }>): void {
    const list = [...pilots].map((pilot) => (typeof pilot === 'string' ? { id: pilot } : pilot));
    this.members = new Set(list.map((pilot) => pilot.id));
    for (const pilot of list)
      if (Number.isInteger(pilot.motionIndex))
        this.peerIds.set(pilot.motionIndex as number, pilot.id);
    for (const [index, peerId] of this.peerIds)
      if (!this.members.has(peerId)) {
        this.peerIds.delete(index);
        this.keyFrames.delete(index);
      }
    for (const id of this.freshAt.keys())
      if (!this.members.has(id)) {
        this.freshAt.delete(id);
        this.remoteSeq.delete(id);
      }
  }
  fresh(id: string): boolean {
    return performance.now() - (this.freshAt.get(id) ?? -Infinity) < 750;
  }
  async measure(): Promise<void> {
    if (!this.peerConnection || this.closed) return;
    const report = await this.peerConnection.getStats();
    let pair: RTCIceCandidatePairStats | undefined;
    report.forEach((stats) => {
      if (stats.type === 'transport' && stats.selectedCandidatePairId)
        pair = report.get(stats.selectedCandidatePairId);
    });
    if (!pair)
      report.forEach((stats) => {
        if (stats.type === 'candidate-pair' && stats.state === 'succeeded' && stats.nominated)
          pair = stats;
      });
    const local = pair && report.get(pair.localCandidateId),
      remote = pair && report.get(pair.remoteCandidateId);
    this.protocol =
      local?.protocol?.toLowerCase() === 'udp' && remote?.protocol?.toLowerCase() === 'udp'
        ? 'udp'
        : '';
    if (this.protocol !== 'udp' && this.commands?.readyState === 'open')
      this.fail(Error('UDP non confirmé : connexion arrêtée.'));
  }
  stats() {
    return {
      active: [...this.freshAt.keys()].filter((id) => this.fresh(id)).length,
      total: this.members.size,
      received: this.received,
      udp: this.protocol === 'udp' ? 1 : 0,
      tcp: this.protocol === 'tcp' ? 1 : 0,
      enabled: this.enabled,
      error: this.lastError || '',
    };
  }
  fail(error: Error): void {
    if (this.closed) return;
    this.lastError = error.message;
    this.stop();
    this.onClose(error);
  }
  stop(): void {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.graceTimer as Timer);
    this.graceTimer = null;
    this.protocol = '';
    for (const request of this.pending.values()) {
      clearTimeout(request.timer);
      request.reject(Error(this.lastError || 'Connexion UDP fermée.'));
    }
    this.pending.clear();
    for (const awaited of this.awaitedStates)
      awaited.reject(Error(this.lastError || 'Connexion UDP fermée.'));
    this.awaitedStates = [];
    this.assembler.clear();
    this.commands?.close();
    this.motion?.close();
    this.peerConnection?.close();
  }
}
