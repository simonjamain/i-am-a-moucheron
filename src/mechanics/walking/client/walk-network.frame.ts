// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
// The bodies on foot across the network (docs/walking-network.md): this player's own body
// (and the host's NPCs) reported to the server, the other players' bodies moved by the
// motion they last sent.
import type { GameWorld } from '../../../engine/ecs/ecs.ts';
import type { RoomApi } from '../../../engine/net/room-command.ts';
import type { GameConnection } from '../../../engine/net/game-connection.ts';
import type { GroundReport } from '../../../engine/net/network.ts';
import type { LocalPlayer } from '../../player/local-player.components.ts';
import {
  InPurgatory,
  OnDeck,
  bodyMotion,
  walkerOfPlayer,
  walkersOf,
  type Arena,
  type OwnBodyReport,
  type Realm,
} from '../walk-arena.components.ts';

export interface WalkNetworkContext {
  readonly id: string;
  readonly joined: boolean;
  readonly reconnecting: boolean;
  readonly peerMotion: GameConnection | null;
  readonly api: RoomApi;
  readonly clientWorld: GameWorld;
  readonly localPlayer: LocalPlayer;
  readonly baseArena: Arena | null;
  readonly soulArena: Arena | null;
  readonly clockOffset: number;
  /** Where another player's body walks, as its motion last relayed it (null: not walking). */
  readonly relayedGround: (playerId: string) => GroundReport | null;
}

/** How often the host reports its NPCs, in milliseconds. */
const NPC_REPORT_MS = 100;

export function createWalkNetwork(ctx: WalkNetworkContext) {
  function groundReport(): OwnBodyReport | null {
    const [arena, realm] = ctx.localPlayer.respawnAt
      ? [ctx.soulArena, InPurgatory]
      : ctx.localPlayer.onFoot
        ? [ctx.baseArena, OnDeck]
        : [null, OnDeck];
    if (!arena) return null;
    const self = walkerOfPlayer(ctx.clientWorld, realm, ctx.id);
    if (!self) return null;
    return {
      epoch: arena.epoch,
      body: bodyMotion(self),
      // The queue's places are a formula everyone computes: only the souls being served or
      // gone are news.
      npcs:
        arena.host === ctx.id
          ? walkersOf(ctx.clientWorld, realm)
              .filter((body) => body.kind === 'enemy' && (body.served > 0 || body.gone))
              .map((body) => bodyMotion(body))
          : [],
    };
  }
  /** Other players' bodies take the motion their players last sent (peer motion). */
  function remoteBodies(arena: Arena, scene: 'base' | 'soul') {
    const realm: Realm = scene === 'soul' ? InPurgatory : OnDeck;
    for (const body of walkersOf(ctx.clientWorld, realm)) {
      if (body.kind !== 'player' || !body.entity || body.entity === ctx.id) continue;
      const ground = ctx.relayedGround(body.entity);
      if (ground?.scene === scene && ground.epoch === arena.epoch && ground.body?.id === body.id) {
        const motion = ground.body;
        for (const key of ['x', 'z', 'vx', 'vz', 'face', 'y', 'vy'] as const) {
          const value = motion[key];
          if (typeof value === 'number' && Number.isFinite(value)) body[key] = value;
        }
        if (motion.input) body.input = motion.input;
        body.parachute = !!motion.parachute;
        body.grounded = motion.grounded !== false;
      }
    }
  }

  // The room's state arrives pushed by the server (src/app/client/connection.ts). Besides
  // its motion, the host of a walking scene reports its NPCs: the souls being served or gone.
  let reportPending = false;
  setInterval(async () => {
    if (!ctx.joined || ctx.reconnecting || ctx.peerMotion?.closed || reportPending) return;
    const report = groundReport();
    if (!report?.npcs.length) return;
    reportPending = true;
    try {
      await ctx.api('ground-report', { id: ctx.id, ground: report });
    } catch {
      // The next report repeats it.
    } finally {
      reportPending = false;
    }
  }, NPC_REPORT_MS);

  // A hidden tab stops its frames: the arenas' clocks catch up with the server's on return.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden)
      for (const arena of [ctx.baseArena, ctx.soulArena])
        if (arena) arena.time = Math.max(arena.time, Date.now() + ctx.clockOffset);
  });

  return { groundReport, remoteBodies };
}
