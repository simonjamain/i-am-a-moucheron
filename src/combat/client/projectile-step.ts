// The client's projectile step (one slice of every live trail): flight, hits on vehicles,
// insects, decor and Saint Pierre's sky, ricochets, fuses. The game hands its state and effects
// through `ProjectileContext`, read at each call (src/app/client/client.ts).
import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';
import { FLAK, MAP } from '../../common/scale.ts';
import { insectMaterial, vehicleMaterial } from '../../engine/render/materials.ts';
import { nearestSolidHit } from '../../creatures/insect-hits.ts';
import { bounce } from '../ricochet.ts';
import { shellImpact } from '../combat.ts';
import type { FlyingRound } from './gunfire.ts';
import type { CombatTarget } from './combat-frame.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { WaveEnemy } from '../../waves/waves.ts';
import type { InsectHitboxes } from '../../creatures/insect-hitboxes.ts';
import type { SkyTarget } from '../sky-targets.ts';

/** What a round struck in a slice: the decor, a vehicle, a player or an insect. */
interface ProjectileHit {
  point: THREE.Vector3;
  distance: number;
  wall?: boolean;
  /** The decor's normal where a wall was struck. */
  wallNormal?: number[];
  vehicle?: string;
  /** A player on foot or at a defence. */
  target?: string;
  /** An insect: its roster index. */
  id?: number;
  face?: THREE.Face | null;
  object?: THREE.Object3D;
}

interface Contact {
  material: string;
  normal: number[] | null;
}

/** What the step reads and calls: the game's state and its effects. */
export interface ProjectileContext {
  THREE: Three;
  trails: FlyingRound[];
  scene: THREE.Scene;
  camera: THREE.Camera | null;
  snap: RoomSnapshot | null;
  respawnAt: number;
  insects: Map<number, THREE.Object3D>;
  localKills: Set<number>;
  recentSkids: { at: number; entry: number[] }[];
  hitEffects: { burst(point: THREE.Vector3, camera: unknown, options?: object): void };
  sound: { play(name: string, at?: unknown, options?: object): void };
  currentRoster(): WaveEnemy[];
  solidTargets(): CombatTarget[];
  solidRayHit(ray: THREE.Ray, far: number): { distance: number; normal: number[] } | null;
  insectBoxes(): InsectHitboxes | null | undefined;
  nearestSkyHit(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    far: number,
  ): { target: SkyTarget; distance: number } | null;
  reportSkyHits(shot: string, hits: unknown[]): void;
  explosion(b: FlyingRound, point: THREE.Vector3): void;
  action(path: string, body: object): unknown;
  damageEnemy(...args: unknown[]): void;
  queueRapidImpact(path: string, body: object): unknown;
  stepBallisticVelocity(v: THREE.Vector3, dt: number, shell?: unknown): void;
  updateTracer(THREE: Three, m: THREE.Object3D, dir: THREE.Vector3, camera: unknown): void;
}

/** One slice of every trail: `step(dt)` with dt the slice length. */
export function createProjectileStep(ctx: ProjectileContext): (deltaSeconds: number) => void {
  const projectileRay = new ctx.THREE.Raycaster();
  let SLICE_DT = 1 / 120;
  function contactOf(hit: ProjectileHit): Contact | null {
    if (hit.wall) return { material: 'decor', normal: hit.wallNormal ?? null };
    if (hit.vehicle) {
      const type = ctx.snap?.vehicles.find(
        (vehicle: { id: string }) => vehicle.id === hit.vehicle,
      )?.type;
      const normal =
        hit.face?.normal && hit.object
          ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).toArray()
          : null;
      return { material: vehicleMaterial(type), normal };
    }
    if (hit.id !== undefined) {
      const model = ctx.insects.get(hit.id);
      const type = ctx.currentRoster()[hit.id]?.type;
      const normal = model
        ? hit.point.clone().sub(model.getWorldPosition(new ctx.THREE.Vector3())).toArray()
        : null;
      return { material: insectMaterial(type), normal };
    }
    return null;
  }
  // What a bullet's contact does when it may skid: the effects and the new flight, or null (it hits).
  function ricochetOf(b: FlyingRound, hit: ProjectileHit, dir: THREE.Vector3) {
    const contact = contactOf(hit);
    if (!contact?.normal) return null;
    const normal = contact.normal as unknown as Parameters<typeof bounce>[1];
    const result = bounce(
      dir.toArray(),
      normal,
      b.projectile,
      contact.material as never,
      b.bounces,
    );
    if (!result) return null;
    return {
      apply(travelled: number) {
        ctx.hitEffects.burst(hit.point, ctx.camera, { key: b.shot + ':' + b.bounces });
        ctx.sound.play('ricochet', hit.point, { ref: 12, cooldown: 0.05, key: 'ricochet' });
        b.travelled += travelled;
        b.life -= SLICE_DT;
        if (result.kind === 'spent') b.life = 0;
        else {
          const speed = b.v.length() * result.speedFactor;
          b.v.fromArray(result.direction).normalize().multiplyScalar(speed);
          const n = new ctx.THREE.Vector3().fromArray(normal).normalize();
          if (n.dot(dir) > 0) n.negate();
          b.m.position.copy(hit.point).addScaledVector(n, MAP.metres(0.02));
          b.bounces++;
          ctx.updateTracer(ctx.THREE, b.m, b.v.clone().normalize(), ctx.camera);
          // Static surfaces bounce the same way for everyone; a moving one (tank, beetle) is
          // only known here, so the other players are told which round turned where.
          if (b.owned && b.round && contact.material !== 'decor')
            ctx.recentSkids.push({
              at: performance.now(),
              entry: [b.round, b.bounces, ...b.m.position.toArray(), ...b.v.toArray()],
            });
        }
        if (b.life <= 0) {
          ctx.scene.remove(b.m);
          b.m.userData.dispose();
          ctx.trails.splice(ctx.trails.indexOf(b), 1);
        }
      },
    };
  }
  function stepProjectileSlice(deltaSeconds: number): void {
    SLICE_DT = deltaSeconds;
    for (let i = ctx.trails.length - 1; i >= 0; i--) {
      const b = ctx.trails[i],
        origin = b.m.position.clone();
      const before = b.v.clone();
      ctx.stepBallisticVelocity(b.v, deltaSeconds, b.shell);
      const displacement = before.add(b.v).multiplyScalar(deltaSeconds / 2);
      let distance = displacement.length();
      const dir = displacement.normalize();
      ctx.updateTracer(ctx.THREE, b.m, dir, ctx.camera);
      let fused = false;
      if (b.shell && b.travelled + distance >= b.fuse) {
        distance = Math.max(0, b.fuse - b.travelled);
        fused = true;
      }
      if (b.owned && !ctx.respawnAt) {
        let hit: ProjectileHit | null = null;
        projectileRay.set(origin, dir);
        projectileRay.near = 0;
        projectileRay.far = distance;
        hit = nearestSolidHit(ctx.THREE, projectileRay, ctx.solidTargets(), b.originVehicle);
        const wallHit = ctx.solidRayHit(projectileRay.ray, distance);
        if (wallHit && (!hit || wallHit.distance < hit.distance))
          hit = {
            point: origin.clone().addScaledVector(dir, wallHit.distance),
            distance: wallHit.distance,
            wall: true,
            wallNormal: wallHit.normal,
          };
        const blocker = hit;
        const found =
          ctx.insectBoxes()?.nearest(origin, dir, blocker?.distance ?? distance, ctx.localKills) ??
          null;
        // The swarm's insects are known by their roster index.
        const insect =
          found && typeof found.id === 'number'
            ? { point: found.point, distance: found.distance, id: found.id }
            : null;
        hit = insect || blocker;
        // Saint Pierre's sky: the queue's souls, Saint Pierre and the guard (src/combat/sky-targets.ts).
        const soulHit = !b.shell ? ctx.nearestSkyHit(origin, dir, hit?.distance ?? distance) : null;
        if (soulHit) {
          const point = origin.clone().addScaledVector(dir, soulHit.distance);
          ctx.hitEffects.burst(point, ctx.camera, { key: b.shot });
          ctx.sound.play('impact', point, { ref: 12 });
          ctx.reportSkyHits(b.shot, [
            [soulHit.target.kind, soulHit.target.key, b.baseDamage ?? 75],
          ]);
          b.life = 0;
          hit = null;
          distance = soulHit.distance;
        }
        const skid = hit && !b.shell ? ricochetOf(b, hit, dir) : null;
        if (hit && skid) {
          skid.apply(hit.distance);
          continue;
        }
        if (hit) {
          if (b.shell) {
            const impact = shellImpact(hit, b.travelled + hit.distance, MAP.metres(FLAK.minRange));
            if (impact.kind === 'blast') ctx.explosion(b, hit.point);
            else if (impact.kind === 'direct') {
              if (hit.id === undefined || b.wave !== ctx.snap?.wave)
                ctx.hitEffects.burst(hit.point, ctx.camera);
              if (hit.vehicle || hit.target)
                ctx.action('friendly-hit', {
                  vehicle: hit.vehicle,
                  target: hit.target,
                  shot: b.shot,
                  amount: impact.damage,
                });
              else if (hit.id !== undefined && b.wave === ctx.snap?.wave)
                ctx.damageEnemy(hit.id, impact.damage, b.shot, hit.point);
            } else ctx.hitEffects.burst(hit.point, ctx.camera);
          } else {
            const enemyHit =
              !hit.wall &&
              hit.id !== undefined &&
              b.wave === ctx.snap?.wave &&
              !ctx.localKills.has(hit.id);
            if (!enemyHit) ctx.hitEffects.burst(hit.point, ctx.camera, { key: b.shot });
            ctx.sound.play('impact', hit.point, { ref: 12 });
            const report = b.authorization ? ctx.queueRapidImpact : ctx.action;
            const apply = () => {
              if (hit.vehicle)
                report('friendly-hit', { vehicle: hit.vehicle, shot: b.shot, weapon: b.weapon });
              else if (hit.target)
                report('friendly-hit', { target: hit.target, shot: b.shot, weapon: b.weapon });
              else if (enemyHit && b.wave === ctx.snap?.wave)
                ctx.damageEnemy(hit.id, b.baseDamage, b.shot, hit.point, report);
            };
            if (b.authorization?.accepted === null) b.authorization.impact = apply;
            else if (b.authorization?.accepted !== false) apply();
          }
          b.life = 0;
          fused = false;
        } else if (fused) ctx.explosion(b, origin.clone().addScaledVector(dir, distance));
      }
      if (!b.owned && !b.shell) {
        // Tracers of other players are display only: they skid off the fixed decor like any
        // bullet, or end on it, and never hurt.
        projectileRay.set(origin, dir);
        projectileRay.near = 0;
        projectileRay.far = distance;
        const wallHit = ctx.solidRayHit(projectileRay.ray, distance);
        const skid = wallHit
          ? ricochetOf(
              b,
              {
                wall: true,
                point: origin.clone().addScaledVector(dir, wallHit.distance),
                distance: wallHit.distance,
                wallNormal: wallHit.normal,
              },
              dir,
            )
          : null;
        if (skid) {
          skid.apply(wallHit!.distance);
          continue;
        }
        if (wallHit) {
          distance = wallHit.distance;
          ctx.hitEffects.burst(origin.clone().addScaledVector(dir, distance), ctx.camera, {
            key: b.shot,
          });
          b.life = 0;
        }
      }
      b.m.position.addScaledVector(dir, distance);
      b.travelled += distance;
      b.life -= deltaSeconds;
      if (fused) b.life = 0;
      if (b.life <= 0) {
        ctx.scene.remove(b.m);
        b.m.userData.dispose();
        ctx.trails.splice(i, 1);
      }
    }
  }

  return stepProjectileSlice;
}
