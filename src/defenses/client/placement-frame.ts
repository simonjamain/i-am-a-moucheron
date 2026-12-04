// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { EquipmentStation } from '../../economy/equipment.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { SolidQuery } from '../../engine/physics/solid-query.ts';
import type { LocalPlayer } from '../../player/local-player.ts';
import type { Untyped } from '../../common/types.ts';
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
  ghost: Untyped;
  readonly ghosts: Record<string, THREE.Object3D<THREE.Object3DEventMap>>;
  readonly localPlayer: LocalPlayer;
  readonly notify: (message: string, seconds?: number) => void;
  placementCandidate: Untyped;
  placementKind: string;
  placementToken: string | null;
  placingEquipment: boolean;
  readonly selfBase: () => any;
  snap: RoomSnapshot | null;
  readonly solids: () => SolidQuery | null;
  stations: EquipmentStation[];
}

export function createPlacementFrame(ctx: PlacementFrameContext) {
  // Placement aim on top faces (placement-aim.ts): the boxes and, once the decor world is
  // built, the props' real triangles (solid-query.ts).
  function aimPlacement(body: any, origin: any, direction: any, reach: any) {
    return placementAim(body, origin, direction, ctx.solids(), reach);
  }
  function cancelPlacement() {
    ctx.placingEquipment = false;
    ctx.placementCandidate = null;
    ctx.placementToken = null;
    ctx.ghost.visible = false;
  }
  function cameraPlacement(reach: any) {
    const b = ctx.selfBase();
    return (
      b &&
      aimPlacement(
        baseWorld(b),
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
    const w = { ...baseWorld(body), face: body.face };
    const reach = PLACEMENT_REACH;
    const p = reachClampedPlacement(
        w,
        ctx.camera.position,
        ctx.camera.getWorldDirection(new THREE.Vector3()),
        reach * PLACEMENT_PREVIEW_FRACTION,
        (origin: any, direction: any) => aimPlacement(w, origin, direction, reach),
        (x: any, y: any, z: any) => new THREE.Vector3(x, y, z),
      ),
      candidate =
        body.grounded !== false && p
          ? supportedPlacement(
              { ...p, angle: placementFacing(w, p) },
              ctx.solids(),
              [
                ...ctx.stations,
                ...(ctx.snap?.vehicles || [])
                  .filter((v: any) => v.state.landed)
                  .map((v: any) => ({
                    x: v.state.p[0],
                    y: v.state.p[1],
                    z: v.state.p[2],
                    clearance: (VEHICLES[v.type as keyof typeof VEHICLES].span * ACTOR_UNIT) / 2,
                  })),
              ],
              ctx.placementKind,
            )
          : null;
    ctx.placementCandidate = candidate;
    ctx.ghost.visible = !!p;
    if (p) ctx.ghost.rotation.y = candidate?.angle ?? placementFacing(w, p);
    if (p)
      ctx.ghost.position.set(
        p.x,
        (candidate?.y ?? w.y) + (VEHICLES[ctx.placementKind as keyof typeof VEHICLES]?.gear || 0),
        p.z,
      );
    ctx.ghost.traverse((o: any) => {
      if (o.isMesh) o.material.color.set(candidate ? '#badb84' : '#e87b68');
    });
  }
  function beginPlacement(order: any) {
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
