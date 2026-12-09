// Refuelling zones drawn as translucent green spheres: one around each fixed
// refuel station and one around each living vehicle that serves (its `supplyPoint`). The radii are the ones the
// paid service actually uses (paid-service.js), so what players see is the
// real reach. A rim-lit shader keeps the inside readable when the camera sits
// in the sphere (the Castor driver always does).
import { SERVICE_RADIUS, type SupplyPointSpec } from './supply-point.components.ts';
import type { Installation } from '../magazine/logistics.rules.ts';
import type { Vec3Like, XYZ } from '../../common/types.ts';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { linearColor } from '../../engine/render/materials.ts';
import { glslMaterial, WORLD_VERTEX } from '../../engine/render/shader-materials.ts';

/** A refuel installation, optionally bound to a numbered placement slot. */
export type ZoneInstallation = Installation & { slot?: number | string };
/** The fleet fields read for the zones of the vehicles that serve. */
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

/** `supplyPointOf`: what a vehicle type serves, from its recipe (the caller has the catalog). */
export function serviceZoneList(
  installations: readonly ZoneInstallation[],
  fleet: readonly ZoneVehicle[],
  supplyPointOf: (type: string) => SupplyPointSpec | undefined,
): ServiceZone[] {
  return [
    ...installations
      .filter((installation) => installation.kind === 'refuel')
      .map((installation) => ({
        key: 'station:' + (installation.slot ?? `${installation.x},${installation.z}`),
        p: [installation.x, installation.y, installation.z],
        radius: SERVICE_RADIUS,
      })),
    ...fleet.flatMap((vehicle) => {
      const supplyPoint = supplyPointOf(vehicle.type);
      return supplyPoint && vehicle.state.hp > 0
        ? [
            {
              key: 'vehicle:' + vehicle.id,
              vehicle: vehicle.id,
              p: vehicle.state.p,
              radius: supplyPoint.radius,
            },
          ]
        : [];
    }),
  ];
}

// Opaque at the rim, almost clear facing the eye: readable from inside the sphere.
function zoneMaterial(scene: Scene): ShaderMaterial {
  const material = glslMaterial(scene, 'service-zone', {
    vertex: WORLD_VERTEX,
    fragment: `precision highp float;
uniform vec3 cameraPosition;
uniform vec3 zoneColor;
varying vec3 vPositionW;
varying vec3 vNormalW;
void main(void) {
  float rim = 1.0 - abs(dot(normalize(vNormalW), normalize(cameraPosition - vPositionW)));
  gl_FragColor = vec4(zoneColor, pow(rim, 2.5) * 0.4 + 0.05);
  #include<logDepthFragment>
}`,
    uniforms: ['cameraPosition', 'zoneColor'],
    transparent: true,
    depthWrite: false,
    doubleSided: true,
  });
  material.setColor3('zoneColor', linearColor(ZONE_COLOR));
  return material;
}

export class ServiceZones {
  /** The hidden sphere every zone copies. */
  template: Mesh;
  meshes: Map<string, Mesh>;
  constructor(scene: Scene) {
    this.template = CreateSphere('service-zone', { diameter: 2, segments: 16 }, scene);
    this.template.material = zoneMaterial(scene);
    this.template.setEnabled(false);
    this.meshes = new Map();
  }

  // zones: output of serviceZoneList; `position(zone)` may override a centre
  // (the displayed, smoothed Castor model instead of the raw snapshot).
  update(
    zones: readonly ServiceZone[],
    position: (zone: ServiceZone) => XYZ | null | undefined = () => null,
  ): void {
    const seen = new Set<string>();
    for (const zone of zones) {
      seen.add(zone.key);
      let mesh = this.meshes.get(zone.key);
      if (!mesh) {
        mesh = this.template.clone('service-zone', null, true, false);
        mesh.setEnabled(true);
        mesh.alphaIndex = 10;
        this.meshes.set(zone.key, mesh);
      }
      const at = position(zone);
      if (at) mesh.position.set(at.x, at.y, at.z);
      else mesh.position.fromArray(zone.p as number[]);
      mesh.scaling.setAll(zone.radius);
    }
    for (const [key, mesh] of this.meshes)
      if (!seen.has(key)) {
        mesh.dispose(false, false);
        this.meshes.delete(key);
      }
  }
}
