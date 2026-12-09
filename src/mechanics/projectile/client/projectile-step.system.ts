// The client's projectile step (one slice of every live trail): flight, hits on vehicles,
// insects, decor and Saint Pierre's sky, ricochets, fuses. The game hands its state and effects
// through `ProjectileContext`, read at each call (src/app/client/client.ts).
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { worldPosition } from '../../../engine/render/scene-nodes.ts';
import type { Tracer } from '../../machine-gun/tracers.view.ts';
import { FLAK, MAP } from '../../../common/scale.ts';
import { insectMaterial, vehicleMaterial } from '../materials.rules.ts';
import { nearestSolidHit } from '../../insect-hits/insect-hits.rules.ts';
import { bounce } from '../ricochet.rules.ts';
import { shellImpact } from '../../heavy-gun/blast.rules.ts';
import type { FlyingRound } from '../../machine-gun/client/gunfire.frame.ts';
import type { CombatTarget } from './combat.frame.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { WaveEnemy } from '../../waves/waves.rules.ts';
import type { InsectHitboxes } from '../../insect-hits/insect-hitboxes.rules.ts';
import type { SkyTarget } from '../sky-targets.rules.ts';

/** What a round struck in a slice: the decor, a vehicle, a player or an insect. */
interface ProjectileHit {
  point: Vector3;
  distance: number;
  wall?: boolean;
  /** The decor's normal where a wall was struck. */
  wallNormal?: number[];
  vehicle?: string;
  /** A player on foot or at a defence. */
  target?: string;
  /** An insect: its roster index. */
  id?: number;
  /** World normal of the triangle struck (a vehicle). */
  normal?: Vector3;
}

interface Contact {
  material: string;
  normal: number[] | null;
}

/** What the step reads and calls: the game's state and its effects. */
export interface ProjectileContext {
  trails: FlyingRound[];
  camera: Camera;
  snap: RoomSnapshot | null;
  localPlayer: { readonly respawnAt: number };
  insects: Map<number, TransformNode>;
  localKills: Set<number>;
  recentSkids: { at: number; entry: number[] }[];
  hitEffects: { burst(point: Vector3, options?: object): void };
  sound: { play(name: string, at?: unknown, options?: object): void };
  currentRoster(): WaveEnemy[];
  solidTargets(): CombatTarget[];
  solidRayHit(
    ray: { origin: Vector3; direction: Vector3 },
    far: number,
  ): { distance: number; normal: number[] } | null;
  insectBoxes(): InsectHitboxes | null | undefined;
  nearestSkyHit(
    origin: Vector3,
    direction: Vector3,
    far: number,
  ): { target: SkyTarget; distance: number } | null;
  reportSkyHits(shot: string, hits: unknown[]): void;
  explosion(round: FlyingRound, point: Vector3): void;
  action(path: string, body: object): unknown;
  damageEnemy(...args: unknown[]): void;
  queueRapidImpact(path: string, body: object): unknown;
  stepBallisticVelocity(velocity: Vector3, deltaSeconds: number, shell?: unknown): void;
  updateTracer(tracer: Tracer, direction: Vector3, camera: Camera): void;
}

/** One slice of every trail: `step(deltaSeconds)` with deltaSeconds the slice length. */
export function createProjectileStep(ctx: ProjectileContext): (deltaSeconds: number) => void {
  let SLICE_DT = 1 / 120;
  function contactOf(hit: ProjectileHit): Contact | null {
    if (hit.wall) return { material: 'decor', normal: hit.wallNormal ?? null };
    if (hit.vehicle) {
      const type = ctx.snap?.vehicles.find(
        (vehicle: { id: string }) => vehicle.id === hit.vehicle,
      )?.type;
      const normal = hit.normal ? hit.normal.asArray() : null;
      return { material: vehicleMaterial(type), normal };
    }
    if (hit.id !== undefined) {
      const model = ctx.insects.get(hit.id);
      const type = ctx.currentRoster()[hit.id]?.type;
      const normal = model ? hit.point.subtract(worldPosition(model)).asArray() : null;
      return { material: insectMaterial(type), normal };
    }
    return null;
  }
  // What a bullet's contact does when it may skid: the effects and the new flight, or null (it hits).
  function ricochetOf(round: FlyingRound, hit: ProjectileHit, direction: Vector3) {
    const contact = contactOf(hit);
    if (!contact?.normal) return null;
    const normal = contact.normal as unknown as Parameters<typeof bounce>[1];
    const result = bounce(
      direction.asArray(),
      normal,
      round.projectile,
      contact.material as never,
      round.bounces,
    );
    if (!result) return null;
    return {
      apply(travelled: number) {
        ctx.hitEffects.burst(hit.point, { key: round.shot + ':' + round.bounces });
        ctx.sound.play('ricochet', hit.point, { ref: 12, cooldown: 0.05, key: 'ricochet' });
        round.travelled += travelled;
        round.life -= SLICE_DT;
        if (result.kind === 'spent') round.life = 0;
        else {
          const speed = round.velocity.length() * result.speedFactor;
          Vector3.FromArrayToRef(result.direction, 0, round.velocity)
            .normalize()
            .scaleInPlace(speed);
          const outward = Vector3.FromArray(normal as unknown as number[]).normalize();
          if (Vector3.Dot(outward, direction) > 0) outward.negateInPlace();
          round.tracer.position.copyFrom(hit.point).addInPlace(outward.scale(MAP.metres(0.02)));
          round.bounces++;
          ctx.updateTracer(round.tracer, round.velocity.normalizeToNew(), ctx.camera);
          // Static surfaces bounce the same way for everyone; a moving one (tank, beetle) is
          // only known here, so the other players are told which round turned where.
          if (round.owned && round.round && contact.material !== 'decor')
            ctx.recentSkids.push({
              at: performance.now(),
              entry: [
                round.round,
                round.bounces,
                ...round.tracer.position.asArray(),
                ...round.velocity.asArray(),
              ],
            });
        }
        if (round.life <= 0) {
          round.tracer.metadata.dispose();
          ctx.trails.splice(ctx.trails.indexOf(round), 1);
        }
      },
    };
  }
  function stepProjectileSlice(deltaSeconds: number): void {
    SLICE_DT = deltaSeconds;
    for (let trailIndex = ctx.trails.length - 1; trailIndex >= 0; trailIndex--) {
      const round = ctx.trails[trailIndex],
        origin = round.tracer.position.clone();
      const before = round.velocity.clone();
      ctx.stepBallisticVelocity(round.velocity, deltaSeconds, round.shell);
      const displacement = before.addInPlace(round.velocity).scaleInPlace(deltaSeconds / 2);
      let distance = displacement.length();
      const direction = displacement.normalize();
      ctx.updateTracer(round.tracer, direction, ctx.camera);
      let fused = false;
      if (round.shell && round.travelled + distance >= round.fuse) {
        distance = Math.max(0, round.fuse - round.travelled);
        fused = true;
      }
      if (round.owned && !ctx.localPlayer.respawnAt) {
        let hit: ProjectileHit | null = null;
        hit = nearestSolidHit(origin, direction, distance, ctx.solidTargets(), round.originVehicle);
        const wallHit = ctx.solidRayHit({ origin, direction }, distance);
        if (wallHit && (!hit || wallHit.distance < hit.distance))
          hit = {
            point: origin.add(direction.scale(wallHit.distance)),
            distance: wallHit.distance,
            wall: true,
            wallNormal: wallHit.normal,
          };
        const blocker = hit;
        const found =
          ctx
            .insectBoxes()
            ?.nearest(origin, direction, blocker?.distance ?? distance, ctx.localKills) ?? null;
        // The swarm's insects are known by their roster index.
        const insect =
          found && typeof found.id === 'number'
            ? { point: found.point, distance: found.distance, id: found.id }
            : null;
        hit = insect || blocker;
        // Saint Pierre's sky: the queue's souls, Saint Pierre and the guard (src/mechanics/projectile/sky-targets.rules.ts).
        const soulHit = !round.shell
          ? ctx.nearestSkyHit(origin, direction, hit?.distance ?? distance)
          : null;
        if (soulHit) {
          const point = origin.add(direction.scale(soulHit.distance));
          ctx.hitEffects.burst(point, { key: round.shot });
          ctx.sound.play('impact', point, { ref: 12 });
          ctx.reportSkyHits(round.shot, [
            [soulHit.target.kind, soulHit.target.key, round.baseDamage ?? 75],
          ]);
          round.life = 0;
          hit = null;
          distance = soulHit.distance;
        }
        const skid = hit && !round.shell ? ricochetOf(round, hit, direction) : null;
        if (hit && skid) {
          skid.apply(hit.distance);
          continue;
        }
        if (hit) {
          if (round.shell) {
            const impact = shellImpact(
              hit,
              round.travelled + hit.distance,
              MAP.metres(FLAK.minRange),
            );
            if (impact.kind === 'blast') ctx.explosion(round, hit.point);
            else if (impact.kind === 'direct') {
              if (hit.id === undefined || round.wave !== ctx.snap?.wave)
                ctx.hitEffects.burst(hit.point);
              if (hit.vehicle || hit.target)
                ctx.action('friendly-hit', {
                  vehicle: hit.vehicle,
                  target: hit.target,
                  shot: round.shot,
                  amount: impact.damage,
                });
              else if (hit.id !== undefined && round.wave === ctx.snap?.wave)
                ctx.damageEnemy(hit.id, impact.damage, round.shot, hit.point);
            } else ctx.hitEffects.burst(hit.point);
          } else {
            const enemyHit =
              !hit.wall &&
              hit.id !== undefined &&
              round.wave === ctx.snap?.wave &&
              !ctx.localKills.has(hit.id);
            if (!enemyHit) ctx.hitEffects.burst(hit.point, { key: round.shot });
            ctx.sound.play('impact', hit.point, { ref: 12 });
            const report = round.authorization ? ctx.queueRapidImpact : ctx.action;
            const apply = () => {
              if (hit.vehicle)
                report('friendly-hit', {
                  vehicle: hit.vehicle,
                  shot: round.shot,
                  weapon: round.weapon,
                });
              else if (hit.target)
                report('friendly-hit', {
                  target: hit.target,
                  shot: round.shot,
                  weapon: round.weapon,
                });
              else if (enemyHit && round.wave === ctx.snap?.wave)
                ctx.damageEnemy(hit.id, round.baseDamage, round.shot, hit.point, report);
            };
            if (round.authorization?.accepted === null) round.authorization.impact = apply;
            else if (round.authorization?.accepted !== false) apply();
          }
          round.life = 0;
          fused = false;
        } else if (fused) ctx.explosion(round, origin.add(direction.scale(distance)));
      }
      if (!round.owned && !round.shell) {
        // Tracers of other players are display only: they skid off the fixed decor like any
        // bullet, or end on it, and never hurt.
        const wallHit = ctx.solidRayHit({ origin, direction }, distance);
        const skid = wallHit
          ? ricochetOf(
              round,
              {
                wall: true,
                point: origin.add(direction.scale(wallHit.distance)),
                distance: wallHit.distance,
                wallNormal: wallHit.normal,
              },
              direction,
            )
          : null;
        if (skid) {
          skid.apply(wallHit!.distance);
          continue;
        }
        if (wallHit) {
          distance = wallHit.distance;
          ctx.hitEffects.burst(origin.add(direction.scale(distance)), { key: round.shot });
          round.life = 0;
        }
      }
      round.tracer.position.addInPlace(direction.scale(distance));
      round.travelled += distance;
      round.life -= deltaSeconds;
      if (fused) round.life = 0;
      if (round.life <= 0) {
        round.tracer.metadata.dispose();
        ctx.trails.splice(trailIndex, 1);
      }
    }
  }

  return stepProjectileSlice;
}
