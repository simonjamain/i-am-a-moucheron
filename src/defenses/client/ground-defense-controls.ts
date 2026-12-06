// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
// The ground construction tool (ground-defense-ui.ts) wired to the game: built on foot
// within reach of the body, or from the Castor's crane (aimed from its top view when on).
import * as THREE from 'three/webgpu';
import { GroundDefenseUI } from './ground-defense-ui.ts';
import type { CastorBuilder } from './ground-defense-ui.ts';
import { makeAntitankStation } from '../../elements/defenses/antitank/client/antitank.view.ts';
import { topViewRay } from '../../elements/vehicles/castor/castor-top-view.view.ts';
import type { TopCursor } from '../../elements/vehicles/castor/castor-top-view.view.ts';
import { baseWorld } from '../../mechanics/base/base.rules.ts';
import type { OwnBodyReport, WalkBody } from '../../mechanics/walking/walk-arena.components.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { RoomAction } from '../../engine/net/room-command.ts';
import type { LocalPlayer } from '../../mechanics/player/local-player.components.ts';
import type { PlacementFrame } from '../../mechanics/builder/client/placement.frame.ts';

/** How far a construction can be aimed from the body or the crane. */
const BUILD_REACH = 0.24;

export interface GroundDefenseControlsContext {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly snap: RoomSnapshot | null;
  readonly joined: boolean;
  readonly spectating: boolean;
  readonly clockOffset: number;
  readonly placingEquipment: boolean;
  readonly localPlayer: LocalPlayer;
  readonly topCursor: TopCursor;
  readonly castorBuilder: () => CastorBuilder | null;
  readonly castorTopView: () => boolean;
  readonly selfBase: () => WalkBody | undefined;
  readonly groundReport: () => OwnBodyReport | null;
  readonly aimPlacement: PlacementFrame['aimPlacement'];
  readonly cameraPlacement: PlacementFrame['cameraPlacement'];
  readonly canCapture: () => boolean;
  readonly captureMouse: () => Promise<void>;
  readonly releaseMouse: () => void;
  readonly action: RoomAction;
  readonly notify: (message: string, seconds?: number) => void;
}

export function createGroundDefenseControls(ctx: GroundDefenseControlsContext) {
  const groundDefenseUI = new GroundDefenseUI({
    THREE,
    scene: ctx.scene,
    document,
    snapshot: () => ctx.snap,
    aim: () => {
      const builder = ctx.castorBuilder();
      if (!builder) return ctx.cameraPlacement(BUILD_REACH);
      const ray = ctx.castorTopView()
        ? topViewRay(THREE, ctx.camera, ctx.topCursor)
        : {
            origin: ctx.camera.position,
            direction: ctx.camera.getWorldDirection(new THREE.Vector3()),
          };
      return ctx.aimPlacement(builder, ray.origin, ray.direction, BUILD_REACH);
    },
    foot: () => {
      const builder = ctx.castorBuilder();
      if (builder) return builder;
      const base = ctx.selfBase();
      return base && { ...base, ...baseWorld(base) };
    },
    builder: ctx.castorBuilder,
    fortificationModel: (station) => makeAntitankStation(THREE, station),
    serverNow: () => Date.now() + ctx.clockOffset,
    enabled: () => ctx.canCapture() && !ctx.placingEquipment,
    captureMouse: ctx.captureMouse,
    available: () =>
      ctx.joined &&
      !ctx.spectating &&
      !ctx.localPlayer.respawnAt &&
      ((ctx.localPlayer.onFoot && !ctx.localPlayer.vehicle) || !!ctx.castorBuilder()),
    command: (body) =>
      ctx.action('ground-defense', {
        epoch: ctx.snap?.base.epoch,
        ground: ctx.groundReport(),
        ...body,
      }),
    notify: ctx.notify,
    releaseMouse: ctx.releaseMouse,
  });
  return { groundDefenseUI };
}
