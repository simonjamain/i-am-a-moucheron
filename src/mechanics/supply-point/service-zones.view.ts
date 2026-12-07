// Refuelling zones drawn as translucent green spheres: one around each fixed
// refuel station and one around each living Castor (on wheels or flying). The radii are the ones the
// paid service actually uses (paid-service.js), so what players see is the
// real reach. A rim-lit shader keeps the inside readable when the camera sits
// in the sphere (the Castor driver always does).
import { CASTOR_SERVICE_RADIUS, SERVICE_RADIUS } from '../magazine/logistics.rules.ts';
import { isSupportVehicle } from '../../catalog/vehicles.ts';
import type { Installation } from '../magazine/logistics.rules.ts';
import type { Three, Vec3Like } from '../../common/types.ts';
import type * as THREE from 'three/webgpu';
import { tsl } from '../../engine/render/gpu-passes.ts';

/** A refuel installation, optionally bound to a numbered placement slot. */
export type ZoneInstallation = Installation & { slot?: number | string };
/** The fleet fields read for Castor zones. */
export interface ZoneVehicle {
  id: string;
  type: string;
  state: { p: Vec3Like; hp: number };
}
export interface ServiceZone {
  key: string;
  vehicle?: string;
  p: Vec3Like;
  radius: number;
}

export const ZONE_COLOR = '#58e36f';

export function serviceZoneList(
  installations: readonly ZoneInstallation[] = [],
  fleet: readonly ZoneVehicle[] = [],
): ServiceZone[] {
  return [
    ...installations
      .filter((installation) => installation.kind === 'refuel')
      .map((installation) => ({
        key: 'station:' + (installation.slot ?? `${installation.x},${installation.z}`),
        p: [installation.x, installation.y, installation.z],
        radius: SERVICE_RADIUS,
      })),
    ...fleet
      .filter((vehicle) => isSupportVehicle(vehicle.type) && vehicle.state.hp > 0)
      .map((vehicle) => ({
        key: 'castor:' + vehicle.id,
        vehicle: vehicle.id,
        p: vehicle.state.p,
        radius: CASTOR_SERVICE_RADIUS,
      })),
  ];
}

function zoneMaterial(THREE: Three): THREE.NodeMaterial {
  const { uniform, vec4, normalView, positionViewDirection, pow } = tsl(THREE);
  const rim = normalView.normalize().dot(positionViewDirection.normalize()).abs().oneMinus();
  const material = new THREE.NodeMaterial();
  material.fragmentNode = vec4(
    uniform(new THREE.Color(ZONE_COLOR)),
    pow(rim, 2.5).mul(0.4).add(0.05),
  );
  material.transparent = true;
  material.depthWrite = false;
  material.side = THREE.DoubleSide;
  material.fog = false;
  return material;
}

export class ServiceZones {
  THREE: Three;
  scene: THREE.Object3D;
  geometry: THREE.SphereGeometry;
  material: THREE.NodeMaterial;
  meshes: Map<string, THREE.Mesh>;
  constructor(THREE: Three, scene: THREE.Object3D) {
    this.THREE = THREE;
    this.scene = scene;
    this.geometry = new THREE.SphereGeometry(1, 32, 16);
    this.material = zoneMaterial(THREE);
    this.meshes = new Map();
  }

  // zones: output of serviceZoneList; `position(zone)` may override a centre
  // (the displayed, smoothed Castor model instead of the raw snapshot).
  update(
    zones: readonly ServiceZone[],
    position: (zone: ServiceZone) => THREE.Vector3 | null | undefined = () => null,
  ): void {
    const seen = new Set<string>();
    for (const zone of zones) {
      seen.add(zone.key);
      let mesh = this.meshes.get(zone.key);
      if (!mesh) {
        mesh = new this.THREE.Mesh(this.geometry, this.material);
        mesh.name = 'service-zone';
        mesh.renderOrder = 10;
        mesh.castShadow = mesh.receiveShadow = false;
        this.scene.add(mesh);
        this.meshes.set(zone.key, mesh);
      }
      const at = position(zone);
      if (at) mesh.position.copy(at);
      else mesh.position.fromArray(zone.p);
      mesh.scale.setScalar(zone.radius);
    }
    for (const [key, mesh] of this.meshes)
      if (!seen.has(key)) {
        this.scene.remove(mesh);
        this.meshes.delete(key);
      }
  }
}
