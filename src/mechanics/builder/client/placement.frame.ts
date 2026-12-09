// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { WalkBody } from '../../walking/walk-arena.components.ts';
import type { EquipmentStation } from '../../shop/shop.rules.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { SolidQuery } from '../../../engine/physics/solid-query.ts';
import type { LocalPlayer } from '../../player/local-player.components.ts';
import type { XYZ } from '../../../common/types.ts';
import type { PlacementPoint } from '../../shop/shop.rules.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { PLACEMENT_PREVIEW_FRACTION } from '../../shop/shop.rules.ts';
import { PLACEMENT_REACH } from '../../shop/shop.rules.ts';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { VEHICLES, vehicleUnit } from '../../../catalog/vehicles.ts';
import { stationModel } from '../../../catalog/client/station-models.ts';
import type { VehicleModelMaker } from '../../../catalog/client/vehicle-models.ts';
import { ModelPreview } from '../../../engine/render/model-preview.ts';
import { forwardOf } from '../../../engine/render/scene-nodes.ts';
import { baseWorld } from '../../base/base.rules.ts';
import { placementAim } from '../placement-aim.rules.ts';
import { placementFacing } from '../placement-aim.rules.ts';
import { reachClampedPlacement } from '../placement-aim.rules.ts';
import { supportedPlacement } from '../../shop/shop.rules.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface PlacementFrameContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly camera: TargetCamera;
  readonly captureMouse: () => Promise<void>;
  readonly scene: Scene;
  readonly vehicleModels: Readonly<Record<string, VehicleModelMaker>>;
  readonly localPlayer: LocalPlayer;
  readonly notify: (message: string, seconds?: number) => void;
  placementCandidate: PlacementPoint | null;
  placementKind: string;
  placementToken: string | null;
  placingEquipment: boolean;
  readonly selfBase: () => WalkBody | undefined;
  snap: RoomSnapshot | null;
  readonly solids: () => SolidQuery | null;
  stations: EquipmentStation[];
}

export function createPlacementFrame(ctx: PlacementFrameContext) {
  // A translucent copy of what is being placed, tinted when it cannot go there.
  const ghost = new ModelPreview(ctx.scene);
  function placedModel(kind: string) {
    const makeVehicle = ctx.vehicleModels[kind];
    if (!makeVehicle) return stationModel(ctx.scene, { kind, x: 0, y: 0, z: 0 });
    const model = makeVehicle();
    model.scaling.setAll(vehicleUnit(kind));
    return model;
  }
  // Placement aim on top faces (placement-aim.rules.ts): the boxes and, once the decor world is
  // built, the props' real triangles (solid-query.ts).
  function aimPlacement(body: XYZ, origin: XYZ, direction: XYZ, reach: number) {
    return placementAim(body, origin, direction, ctx.solids(), reach);
  }
  function cancelPlacement() {
    ctx.placingEquipment = false;
    ctx.placementCandidate = null;
    ctx.placementToken = null;
    ghost.root.setEnabled(false);
  }
  function cameraPlacement(reach: number) {
    const base = ctx.selfBase();
    return (
      base &&
      aimPlacement(
        baseWorld(base),
        ctx.camera.position,
        forwardOf(ctx.camera),
        reach,
      )
    );
  }
  function updatePlacement() {
    if (!ctx.placingEquipment) return;
    const body = ctx.selfBase();
    if (
      !body ||
      ctx.localPlayer.vehicle ||
      ctx.localPlayer.turret >= 0 ||
      ctx.localPlayer.respawnAt
    ) {
      cancelPlacement();
      return;
    }
    const world = { ...baseWorld(body), face: body.face };
    const reach = PLACEMENT_REACH;
    const placement = reachClampedPlacement(
        world,
        ctx.camera.position,
        forwardOf(ctx.camera),
        reach * PLACEMENT_PREVIEW_FRACTION,
        (origin, direction) => aimPlacement(world, origin, direction, reach),
        (x, y, z) => ({ x, y, z }),
      ),
      candidate =
        body.grounded !== false && placement
          ? supportedPlacement(
              { ...placement, angle: placementFacing(world, placement) },
              ctx.solids(),
              [
                ...ctx.stations,
                ...(ctx.snap?.vehicles || [])
                  .filter((vehicle) => vehicle.state.landed)
                  .map((vehicle) => ({
                    x: vehicle.state.p[0],
                    y: vehicle.state.p[1],
                    z: vehicle.state.p[2],
                    clearance: (VEHICLES[vehicle.type].span * ACTOR_UNIT) / 2,
                  })),
              ],
              ctx.placementKind,
            )
          : null;
    ctx.placementCandidate = candidate;
    if (!placement) {
      ghost.root.setEnabled(false);
      return;
    }
    const kind = ctx.placementKind;
    ghost.show(
      kind,
      () => placedModel(kind),
      {
        x: placement.x,
        y: (candidate?.y ?? world.y) + (VEHICLES[kind as keyof typeof VEHICLES]?.gear || 0),
        z: placement.z,
        angle: candidate?.angle ?? placementFacing(world, placement),
      },
      !!candidate,
    );
  }
  function beginPlacement(order: RoomSnapshot['purchases'][number]) {
    cancelPlacement();
    ctx.placementToken = order.token;
    ctx.placementKind = order.item;
    ctx.placingEquipment = true;
    ctx.$('shop').classList.add('hidden');
    ctx.notify('Achat payé · clic gauche : poser · clic droit ou Échap : conserver', 4);
    ctx.captureMouse();
  }
  return { aimPlacement, cancelPlacement, cameraPlacement, updatePlacement, beginPlacement };
}

/** The functions this module gives the game. */
export type PlacementFrame = ReturnType<typeof createPlacementFrame>;
