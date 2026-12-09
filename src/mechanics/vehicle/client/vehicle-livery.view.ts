// Issue #106: no per-player or per-vehicle colour identity; the Meshy models keep their
// textures untouched. Each seat's player is named on both sides of the hull.
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { VEHICLE_PROFILES } from '../../../catalog/vehicles.ts';
import { facingPlane } from '../../../engine/render/geometry.ts';
import { unlitMaterial } from '../../../engine/render/materials.ts';
import { nodeData } from '../../../engine/render/scene-nodes.ts';
import type { Nameplate } from '../livery.components.ts';

export interface InscribedVehicle {
  type: string;
  seats: readonly { seat: string; pilot?: string | null }[];
}
const NAMEPLATE: Nameplate = { width: 0.8, side: 0.34, height: 0.3, along: {}, alongOthers: 0.2 };

export function updateInscriptions(
  model: TransformNode,
  vehicle: InscribedVehicle,
  pilots: readonly { id: string; name?: string }[],
): void {
  const data = nodeData(model);
  const names = vehicle.seats.map((seat) => [
    seat.seat,
    pilots.find((pilot) => pilot.id === seat.pilot)?.name || '',
  ]);
  const key = JSON.stringify(names);
  if (data.inscriptionKey === key) return;
  // Each plate owns its texture and material.
  for (const mesh of (data.inscriptions || []) as Mesh[]) mesh.dispose(false, true);
  data.inscriptionKey = key;
  const inscriptions: Mesh[] = (data.inscriptions = []);
  const plate = VEHICLE_PROFILES[vehicle.type]?.livery?.nameplate ?? NAMEPLATE;
  const scene = model.getScene();
  for (const [seat, name] of names) {
    if (!name) continue;
    for (const side of [-1, 1]) {
      const texture = new DynamicTexture('inscription', { width: 512, height: 128 }, scene, true);
      const context = texture.getContext() as CanvasRenderingContext2D;
      context.fillStyle = '#182f2a';
      context.fillRect(0, 0, 512, 128);
      context.fillStyle = '#fff3ce';
      context.font = 'bold 64px sans-serif';
      context.textAlign = 'center';
      context.fillText(name, 256, 87, 490);
      texture.update();
      const mesh = facingPlane('inscription', scene, plate.width, 0.2);
      const material = unlitMaterial(scene, 'inscription', { map: texture });
      material.zOffset = -2;
      material.zOffsetUnits = -2;
      mesh.material = material;
      mesh.rotation.y = (side * Math.PI) / 2;
      mesh.position.set(
        side * plate.side,
        plate.height,
        (Object.hasOwn(plate.along, seat) ? plate.along[seat] : undefined) ?? plate.alongOthers,
      );
      nodeData(mesh).projectileSolid = false;
      mesh.parent = model;
      inscriptions.push(mesh);
    }
  }
}
