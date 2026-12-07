// The other players' shots as this client replays them: the rounds each shooter reports fired
// leave one by one (RemoteRounds), and a ricochet the shooter reports against a moving surface
// turns that round where it did. The game hands its trails and effects (src/app/client/client.ts).
import type { FlyingRound } from './gunfire.frame.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../common/types.ts';
import { RemoteRounds } from '../remote-rounds.rules.ts';

export interface RemoteShotsContext {
  THREE: Three;
  trails: FlyingRound[];
  camera: THREE.Camera | null;
  hitEffects: { burst(point: THREE.Vector3, camera: unknown, options?: object): void };
  updateTracer(
    THREE: Three,
    tracer: THREE.Object3D,
    direction: THREE.Vector3,
    camera: unknown,
  ): void;
  /** Shots of a shooter whose motion carries no round numbers (older clients, turrets). */
  remoteShotCount(
    model: unknown,
    role: string,
    deltaSeconds: number,
    interval: number,
    firing: boolean,
  ): number;
}

export function createRemoteShots(ctx: RemoteShotsContext) {
  const remoteRounds = new RemoteRounds();
  const appliedSkids = new Set<string>();

  /** A ricochet the shooter reports against a moving surface: the named round turns there. */
  function applyRemoteSkids(shooter: string, motion: { skids?: unknown }): void {
    if (!Array.isArray(motion.skids)) return;
    for (const entry of motion.skids as number[][]) {
      const [round, bounces, px, py, pz, vx, vy, vz] = entry;
      const key = shooter + ':' + round + ':' + bounces;
      if (appliedSkids.has(key) || !entry.every?.(Number.isFinite)) continue;
      appliedSkids.add(key);
      if (appliedSkids.size > 512) appliedSkids.delete(appliedSkids.values().next().value!);
      const flyingRound = ctx.trails.find(
        (trail) => !trail.owned && trail.shooter === shooter && trail.round === round,
      );
      if (!flyingRound || flyingRound.bounces >= bounces) continue;
      flyingRound.tracer.position.set(px, py, pz);
      flyingRound.velocity.set(vx, vy, vz);
      flyingRound.bounces = bounces;
      ctx.updateTracer(
        ctx.THREE,
        flyingRound.tracer,
        flyingRound.velocity.clone().normalize(),
        ctx.camera,
      );
      ctx.hitEffects.burst(flyingRound.tracer.position, ctx.camera, { key });
    }
  }

  /** Round numbers leaving this frame (null for a shot without a number). */
  function remoteFired(
    model: unknown,
    role: string,
    shooter: string | null | undefined,
    motion: { rounds?: unknown; skids?: unknown; [field: string]: unknown },
    deltaSeconds: number,
    interval: number,
    firing: boolean,
  ): (number | null)[] {
    if (shooter && Number.isInteger(motion.rounds)) {
      remoteRounds.observe(shooter, motion.rounds as number);
      applyRemoteSkids(shooter, motion);
      return remoteRounds.release(shooter, deltaSeconds, interval);
    }
    return Array.from(
      { length: ctx.remoteShotCount(model, role, deltaSeconds, interval, firing) },
      () => null,
    );
  }

  return { remoteFired, applyRemoteSkids };
}
