// Where the local player builds from a vehicle (its recipe's `builder` part): behind it from the
// pilot's seat, or straight below it from every seat; and the top views that aim it (V).
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { orientationOf } from '../../../engine/render/scene-nodes.ts';
import type { SolidQuery } from '../../../engine/physics/solid-query.ts';
import { airdropSurface, headingOf } from '../../delivery/airdrop.rules.ts';
import type { LocalPlayer } from '../../player/local-player.components.ts';
import type { VehicleProfile } from '../../vehicle/vehicle-profile.components.ts';
import type { BuilderSpec } from '../builder.components.ts';
import type { BuilderPose } from './build-tool.ui.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface BuilderFrameContext {
  readonly localPlayer: LocalPlayer;
  readonly me: TransformNode;
  readonly solids: () => SolidQuery | null;
}

/** `profiles`: the vehicle recipes by type, which the app gives from the catalog. */
export function createBuilderFrame(
  ctx: BuilderFrameContext,
  profiles: Readonly<Record<string, VehicleProfile>>,
) {
  /** What the local player's vehicle builds, if it builds. */
  function localBuilder(): BuilderSpec | undefined {
    const vehicle = ctx.localPlayer.vehicle;
    return vehicle ? profiles[vehicle.type]?.builder : undefined;
  }
  /** The V top view of a vehicle that builds behind it belongs to its driver only. */
  function rearTopView(): boolean {
    return (
      ctx.localPlayer.castorTacticalView &&
      localBuilder()?.from === 'rear' &&
      ctx.localPlayer.seat === 'pilot' &&
      !ctx.localPlayer.respawnAt
    );
  }
  /**
   * Vertical view of a vehicle that drops its constructions (V, pilot and passengers): the camera
   * looks straight down under the aircraft, its nose at the top of the screen; the pilot flies
   * with the keyboard only (A/E turn the aircraft).
   */
  function airView(): boolean {
    return (
      ctx.localPlayer.airViewOn && localBuilder()?.from === 'airdrop' && !ctx.localPlayer.respawnAt
    );
  }
  /** Where the local player builds from now, or null when its seat does not build. */
  function builderPose(): BuilderPose | null {
    const vehicle = ctx.localPlayer.vehicle;
    const builder = localBuilder();
    if (!vehicle || !builder || ctx.localPlayer.respawnAt) return null;
    const profile = profiles[vehicle.type]!;
    if (builder.from === 'airdrop') {
      if (vehicle.state.hp <= 0) return null;
      const x = ctx.me.position.x,
        y = ctx.me.position.y - profile.gear,
        z = ctx.me.position.z;
      return {
        air: true,
        x,
        y,
        z,
        yaw: headingOf(orientationOf(ctx.me).asArray()),
        landingY: airdropSurface(ctx.solids(), x, z, Math.max(0, y)),
        grounded: false,
        parachute: false,
      };
    }
    if (ctx.localPlayer.seat !== 'pilot') return null;
    const rear = new Vector3(0, 0, profile.length * 0.5 * ACTOR_UNIT)
      .applyRotationQuaternionInPlace(orientationOf(ctx.me))
      .addInPlace(ctx.me.position);
    return {
      x: ctx.me.position.x,
      y: ctx.me.position.y - profile.gear,
      z: ctx.me.position.z,
      grounded: ctx.localPlayer.landed,
      parachute: false,
      rear: [rear.x, rear.z],
      direction: new Vector3(0, 0, 1)
        .applyRotationQuaternionInPlace(orientationOf(ctx.me))
        .asArray()
        .filter((_, axis) => axis !== 1),
    };
  }
  return { localBuilder, rearTopView, airView, builderPose };
}
