// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
// Aircraft fire reported to the server (aircraft-fire.rules.ts), scoped to one life: a shot
// queued in one life is never sent in the next (another incarnation, wave, vehicle or seat).
import { AircraftFire, type FireReply } from '../aircraft-fire.rules.ts';
import { pilotOf } from '../../player/pilot.components.ts';
import type { RoomApi } from '../../../engine/net/room-command.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { LocalPlayer } from '../../player/local-player.components.ts';

export interface AircraftFireLinkContext {
  readonly api: RoomApi;
  readonly id: string;
  readonly room: string;
  readonly joined: boolean;
  readonly deathPending: boolean;
  readonly snap: RoomSnapshot | null;
  readonly localPlayer: LocalPlayer;
}

export function createAircraftFireLink(ctx: AircraftFireLinkContext) {
  /** The life the shots belong to, or null when this player cannot fire. */
  function firingLife() {
    const vehicle = ctx.localPlayer.vehicle;
    if (
      !ctx.joined ||
      ctx.localPlayer.respawnAt ||
      ctx.deathPending ||
      !vehicle ||
      vehicle.state.hp <= 0
    )
      return null;
    const snapshot = ctx.snap;
    const self = pilotOf(snapshot, ctx.id);
    if (!snapshot || self?.life !== 'alive') return null;
    return JSON.stringify([
      ctx.room,
      ctx.id,
      self.incarnation,
      snapshot.mission_started,
      snapshot.wave,
      vehicle.id,
      ctx.localPlayer.seat,
    ]);
  }
  return new AircraftFire(
    (request) => ctx.api('aircraft-fire', { id: ctx.id, ...request }) as Promise<FireReply>,
    firingLife,
    {
      session:
        globalThis.crypto?.randomUUID?.() ||
        Date.now().toString(36) + '-' + Math.random().toString(36).slice(2),
    },
  );
}
