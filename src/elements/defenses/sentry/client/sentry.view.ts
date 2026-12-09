import { MODEL_DATA as SOCLE } from './sentry-base.data.ts';
import { MODEL_DATA as TETE } from './sentry-head.data.ts';
import { MODEL_DATA as CANON } from './sentry-gun.data.ts';
import { MODEL_DATA as CAPTEUR } from './sentry-sensor.data.ts';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { meshyMesh, texturedMeshyParts } from '../../../../engine/render/meshy-texture.ts';
import type { MeshyTexturedData } from '../../../../engine/render/meshy-texture.ts';
import { litMaterial } from '../../../../engine/render/materials.ts';
import { group } from '../../../../engine/render/scene-nodes.ts';
import type { Vec3 } from '../../../../common/types.ts';
import {
  ammoLight,
  type TurretRig,
} from '../../../../mechanics/auto-turret/client/turret-rig.view.ts';

// Approved G1 Castor T-01: four independent Meshy textured modules, preserved UVs.
// Original meshes use different front axes; normalize them at the assembly pivots.
export const SENTRY_MIN_ELEVATION = (-10 * Math.PI) / 180;
export const SENTRY_MAX_ELEVATION = Math.PI / 2;
// Issue #110: the assembled T-01 was ~4.6× too big. One uniform scale on the
// root keeps pivots, axes, muzzle and textures coherent, and calibrates the
// barrel (pivot→muzzle 41 mm unscaled) on the Castor's gun (~9 mm).
export const SENTRY_SCALE = 0.22;
// Elevation pivot height (yaw 14 mm + pitch 22 mm unscaled), in office metres.
export const SENTRY_MUZZLE_HEIGHT = 0.036 * SENTRY_SCALE;

// Geometry + materials are shared by all T-01 instances, but these groups and
// their animated pivots are distinct for each installed sentry.
function addMeshy(
  scene: Scene,
  data: MeshyTexturedData,
  parent: TransformNode,
  name: string,
  size: number,
  rotation: number,
  position: Vec3,
): Mesh {
  const parts = texturedMeshyParts(scene, data);
  if (parts.length !== 1) throw new Error(`Unexpected Meshy T-01 part count for ${name}`);
  const mesh = meshyMesh(parts[0], name, parent);
  mesh.position.set(...position);
  mesh.scaling.setAll(size);
  mesh.rotation.y = rotation;
  return mesh;
}

export interface SentryModel extends TurretRig {
  radar: TransformNode;
}

export function createSentryModel(scene: Scene): SentryModel {
  const root = group('t01', scene);
  root.scaling.setAll(SENTRY_SCALE);
  // The Meshy base lies horizontally in X/Z, and is deliberately not animated.
  addMeshy(scene, SOCLE, root, 'socle-fixe', 0.059, 0, [0, 0.0068, 0]);

  const yaw = group('rotation-horizontale', scene, root);
  yaw.position.y = 0.014;
  // Head faces +X in the original, so +90° Y turns it toward game -Z.
  addMeshy(scene, TETE, yaw, 'tete-meshy', 0.054, Math.PI / 2, [0, 0.0162, 0]);

  const pitch = group('elevation-canon', scene, yaw);
  pitch.position.set(0, 0.022, -0.005);
  // Cannon's source barrel faces -X; -90° Y makes that game -Z.
  addMeshy(scene, CANON, pitch, 'canon-unique', 0.052, -Math.PI / 2, [0, 0, -0.015]);
  const muzzle = group('bouche-canon', scene, pitch);
  muzzle.position.set(0, 0, -0.041);

  // Separate optical/radar module faces +Z in Meshy; 180° Y makes -Z.
  // Mount to the side of the gun: at +90° elevation the barrel clears the radar.
  const radar = group('radar-independant', scene, yaw);
  radar.position.set(0.019, 0.042, 0.006);
  addMeshy(scene, CAPTEUR, radar, 'capteur-meshy', 0.024, Math.PI, [0, 0, 0]);
  // Small support under the offset sensor; not a recoloring of its Meshy atlas.
  const support = CreateBox('support-capteur', { width: 0.004, height: 0.01, depth: 0.004 }, scene);
  support.material = litMaterial(scene, 'support-capteur', { color: '#35393d', roughness: 0.8 });
  support.parent = radar;
  support.position.set(0, -0.009, 0);
  // Ammo status is a tiny independent light; Meshy textures stay unchanged.
  const led = ammoLight(scene, 0.0018, radar);
  led.position.set(0.005, -0.003, -0.01);
  return {
    group: root,
    yaw,
    pitch,
    radar,
    lens: led,
    muzzle,
    pivotHeight: SENTRY_MUZZLE_HEIGHT,
    limits: { min: SENTRY_MIN_ELEVATION, max: SENTRY_MAX_ELEVATION },
    recoilDecay: 18,
    recoilTravel: 0.003,
  };
}
