// A shell's blast where it bursts (flak fuse or impact): its sound and flash, the damage to the
// insects, vehicles and players it reaches in the open, and the sky's souls. The game hands its
// state through `ExplosionContext` (src/app/client/client.ts).
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../common/types.ts';
import { FLAK, MAP } from '../../../common/scale.ts';
import { blastDamage } from '../blast.rules.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { FlyingRound } from '../../machine-gun/client/gunfire.frame.ts';

export interface ExplosionContext {
  THREE: Three;
  snap: RoomSnapshot | null;
  insects: Map<number, THREE.Object3D>;
  localKills: Set<number>;
  fleet: { modelOf(id: string): THREE.Object3D | undefined };
  effectSeen: Set<number | string>;
  sound: { play(name: string, at?: unknown, options?: object): void };
  combatEffects: { blast(point: THREE.Vector3, radius: number): void };
  solidRayDistance(ray: THREE.Ray, far: number): number;
  skyBlastHits(point: THREE.Vector3, radius: number): unknown[];
  reportSkyHits(shot: string, hits: unknown[]): void;
  action(path: string, body: object): unknown;
  damageEnemy(...args: unknown[]): void;
  /** Players on foot or at a turret, where a blast can reach them. */
  blastPilotPositions(): { id: string; position: THREE.Vector3 }[];
}

export function createExplosion(
  ctx: ExplosionContext,
): (round: FlyingRound, point: THREE.Vector3) => void {
  function explosion(round: FlyingRound, point: THREE.Vector3): void {
    const radius = MAP.metres(FLAK.lightRadius);
    ctx.reportSkyHits(round.shot, ctx.skyBlastHits(point, radius));
    ctx.combatEffects.blast(point, radius);
    ctx.effectSeen.add(round.shot);
    ctx.sound.play('crash', point, { ref: 22 });
    ctx.action('blast', { shot: round.shot, p: point.toArray(), radius });
    const exposed = (position: THREE.Vector3): boolean => {
      const delta = position.clone().sub(point),
        length = delta.length();
      if (length < 1e-9) return true;
      // Ignore the surface the blast stands on (3 cm) and the target's own (2 cm).
      const skip = MAP.metres(0.03),
        direction = delta.normalize();
      const ray = new ctx.THREE.Ray(point.clone().addScaledVector(direction, skip), direction);
      return ctx.solidRayDistance(ray, length - skip - MAP.metres(0.02)) === Infinity;
    };
    for (const [enemy, insect] of ctx.insects) {
      if (
        round.wave !== ctx.snap?.wave ||
        ctx.localKills.has(enemy) ||
        insect.position.distanceTo(point) > radius ||
        !exposed(insect.position)
      )
        continue;
      ctx.damageEnemy(
        enemy,
        blastDamage(insect.position.distanceTo(point), radius),
        round.shot + ':' + enemy,
        insect.position,
      );
    }
    for (const vehicle of ctx.snap?.vehicles || []) {
      const model = ctx.fleet.modelOf(vehicle.id);
      if (!model?.visible) continue;
      const damage = blastDamage(model.position.distanceTo(point), radius);
      if (damage && exposed(model.position))
        ctx.action('friendly-hit', {
          vehicle: vehicle.id,
          shot: round.shot + ':' + vehicle.id,
          amount: damage,
        });
    }
    for (const { id, position } of ctx.blastPilotPositions()) {
      const amount = blastDamage(position.distanceTo(point), radius);
      if (amount && exposed(position))
        ctx.action('friendly-hit', { target: id, shot: round.shot + ':' + id, amount });
    }
  }
  return explosion;
}
