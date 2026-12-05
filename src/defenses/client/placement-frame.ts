// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { WalkBody } from '../../office/walk-arena.ts';
import type { EquipmentStation } from '../../economy/equipment.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { SolidQuery } from '../../engine/physics/solid-query.ts';
import type { LocalPlayer } from '../../player/local-player.ts';
import type { XYZ } from '../../common/types.ts';
import type { PlacementPoint } from '../../economy/equipment.ts';
import { ACTOR_UNIT } from '../../common/scale.ts';
import { PLACEMENT_PREVIEW_FRACTION } from '../../economy/equipment.ts';
import { PLACEMENT_REACH } from '../../economy/equipment.ts';
import * as THREE from 'three/webgpu';
import { VEHICLES } from '../../vehicles/fleet.ts';
import { baseWorld } from '../../office/base.ts';
import { placementAim } from '../placement-aim.ts';
import { placementFacing } from '../placement-aim.ts';
import { reachClampedPlacement } from '../placement-aim.ts';
import { supportedPlacement } from '../../economy/equipment.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface PlacementFrameContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly camera: THREE.PerspectiveCamera;
  readonly captureMouse: () => Promise<void>;
  ghost: THREE.Object3D;
  readonly ghosts: Record<string, THREE.Object3D<THREE.Object3DEventMap>>;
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
  // Placement aim on top faces (placement-aim.ts): the boxes and, once the decor world is
  // built, the props' real triangles (solid-query.ts).
  function aimPlacement(body: XYZ, origin: XYZ, direction: XYZ, reach: number) {
    return placementAim(body, origin, direction, ctx.solids(), reach);
  }
  function cancelPlacement() {
    ctx.placingEquipment = false;
    ctx.placementCandidate = null;
    ctx.placementToken = null;
    ctx.ghost.visible = false;
  }
  function cameraPlacement(reach: number) {
    const base = ctx.selfBase();
    return (
      base &&
      aimPlacement(
        baseWorld(base),
        ctx.camera.position,
        ctx.camera.getWorldDirection(new THREE.Vector3()),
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
        ctx.camera.getWorldDirection(new THREE.Vector3()),
        reach * PLACEMENT_PREVIEW_FRACTION,
        (origin, direction) => aimPlacement(world, origin, direction, reach),
        (x, y, z) => new THREE.Vector3(x, y, z),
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
    ctx.ghost.visible = !!placement;
    if (placement) ctx.ghost.rotation.y = candidate?.angle ?? placementFacing(world, placement);
    if (placement)
      ctx.ghost.position.set(
        placement.x,
        (candidate?.y ?? world.y) +
          (VEHICLES[ctx.placementKind as keyof typeof VEHICLES]?.gear || 0),
        placement.z,
      );
    ctx.ghost.traverse((part) => {
      const mesh = part as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      if (mesh.isMesh) mesh.material.color.set(candidate ? '#badb84' : '#e87b68');
    });
  }
  function beginPlacement(order: RoomSnapshot['purchases'][number]) {
    cancelPlacement();
    ctx.placementToken = order.token;
    ctx.placementKind = order.item;
    ctx.ghost = ctx.ghosts[order.item];
    ctx.placingEquipment = true;
    ctx.$('shop').classList.add('hidden');
    ctx.notify('Achat payé · clic gauche : poser · clic droit ou Échap : conserver', 4);
    ctx.captureMouse();
  }
  return { aimPlacement, cancelPlacement, cameraPlacement, updatePlacement, beginPlacement };
}

/** The functions this module gives the game. */
export type PlacementFrame = ReturnType<typeof createPlacementFrame>;
