// A shell's blast where it bursts (flak fuse or impact): its sound and flash, the damage to the
// insects, vehicles and players it reaches in the open, and the sky's souls. The game hands its
// state through `ExplosionContext` (src/app/client/client.ts).
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { XYZ } from '../../../common/types.ts';
import { FLAK, MAP } from '../../../common/scale.ts';
import { blastDamage } from '../blast.rules.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { FlyingRound } from '../../machine-gun/client/gunfire.frame.ts';

export interface ExplosionContext {
  snap: RoomSnapshot | null;
  insects: Map<number, TransformNode>;
  localKills: Set<number>;
  fleet: { modelOf(id: string): TransformNode | undefined };
  effectSeen: Set<number | string>;
  sound: { play(name: string, at?: unknown, options?: object): void };
  combatEffects: { blast(point: Vector3, radius: number): void };
  solidRayDistance(ray: { origin: XYZ; direction: XYZ }, far: number): number;
  skyBlastHits(point: Vector3, radius: number): unknown[];
  reportSkyHits(shot: string, hits: unknown[]): void;
  action(path: string, body: object): unknown;
  damageEnemy(...args: unknown[]): void;
  /** Players on foot or at a turret, where a blast can reach them. */
  blastPilotPositions(): { id: string; position: Vector3 }[];
}

export function createExplosion(
  ctx: ExplosionContext,
): (round: FlyingRound, point: Vector3) => void {
  function explosion(round: FlyingRound, point: Vector3): void {
    const radius = MAP.metres(FLAK.lightRadius);
    ctx.reportSkyHits(round.shot, ctx.skyBlastHits(point, radius));
    ctx.combatEffects.blast(point, radius);
    ctx.effectSeen.add(round.shot);
    ctx.sound.play('crash', point, { ref: 22 });
    ctx.action('blast', { shot: round.shot, p: point.asArray(), radius });
    const exposed = (position: Vector3): boolean => {
      const delta = position.subtract(point),
        length = delta.length();
      if (length < 1e-9) return true;
      // Ignore the surface the blast stands on (3 cm) and the target's own (2 cm).
      const skip = MAP.metres(0.03),
        direction = delta.normalize();
      const origin = point.add(direction.scale(skip));
      return (
        ctx.solidRayDistance({ origin, direction }, length - skip - MAP.metres(0.02)) === Infinity
      );
    };
    for (const [enemy, insect] of ctx.insects) {
      if (
        round.wave !== ctx.snap?.wave ||
        ctx.localKills.has(enemy) ||
        Vector3.Distance(insect.position, point) > radius ||
        !exposed(insect.position)
      )
        continue;
      ctx.damageEnemy(
        enemy,
        blastDamage(Vector3.Distance(insect.position, point), radius),
        round.shot + ':' + enemy,
        insect.position,
      );
    }
    for (const vehicle of ctx.snap?.vehicles || []) {
      const model = ctx.fleet.modelOf(vehicle.id);
      if (!model?.isEnabled()) continue;
      const damage = blastDamage(Vector3.Distance(model.position, point), radius);
      if (damage && exposed(model.position))
        ctx.action('friendly-hit', {
          vehicle: vehicle.id,
          shot: round.shot + ':' + vehicle.id,
          amount: damage,
        });
    }
    for (const { id, position } of ctx.blastPilotPositions()) {
      const amount = blastDamage(Vector3.Distance(position, point), radius);
      if (amount && exposed(position))
        ctx.action('friendly-hit', { target: id, shot: round.shot + ':' + id, amount });
    }
  }
  return explosion;
}
