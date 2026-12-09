import { MODEL_DATA } from './gatling.data.ts';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import {
  meshyMesh,
  texturedMeshyParts,
  type MeshyPartResource,
} from '../../../../engine/render/meshy-texture.ts';
import { group } from '../../../../engine/render/scene-nodes.ts';
import { GATLING } from '../gatling.recipe.ts';
import {
  ammoLight,
  type SpinState,
  type TurretRig,
} from '../../../../mechanics/auto-turret/client/turret-rig.view.ts';

// Gatling auto-turret: one Meshy atlas split into four rigid pieces (fixed tripod, head,
// bundle base ring, spinning barrel bundle); the whole upper unit tilts. See docs/gatling-turret.md.
export const GATLING_MIN_ELEVATION = (-10 * Math.PI) / 180;
export const GATLING_MAX_ELEVATION = (45 * Math.PI) / 180;
// 1 source unit = 21 mm: 16 mm tall, 8 mm barrels (the Castor gun is ~9 mm).
export const GATLING_SCALE = 0.021;
const ROTOR = MODEL_DATA.rotor;
// Elevation pivot: top of the turntable on the yaw axis; PIVOT: centre of the housing opening.
const ELEVATION = MODEL_DATA.elevation as [number, number, number];
const PIVOT = MODEL_DATA.parts.find((part) => part.part === 'rotor')!.pivot as [
  number,
  number,
  number,
];
// Height of the barrel axis above the ground, in office metres.
export const GATLING_MUZZLE_HEIGHT = PIVOT[1] * GATLING_SCALE;
// One shot per barrel per turn: the bundle turns at rate / barrels revolutions/s.
export const GATLING_MAX_SPIN = (2 * Math.PI * (1000 / GATLING.intervalMs)) / ROTOR.barrels;
// Local pitch-pivot kick of one round, in model units (T-01: 0.003).
const GATLING_RECOIL = 0.014;
const SPIN_UP_SECONDS = 0.35;
const SPIN_DOWN_SECONDS = 1.1;

// Rotor inertia: winds up while firing, coasts down afterwards.
export function stepGatlingSpin(
  state: SpinState,
  deltaSeconds: number,
  firing: boolean,
): SpinState {
  const step = Math.max(0, Math.min(0.25, deltaSeconds));
  const target = firing ? GATLING_MAX_SPIN : 0;
  const tau = firing ? SPIN_UP_SECONDS : SPIN_DOWN_SECONDS;
  state.speed += (target - state.speed) * (1 - Math.exp(-step / tau));
  if (state.speed < 1e-3 && !firing) state.speed = 0;
  state.angle = (state.angle + state.speed * step) % (2 * Math.PI);
  return state;
}

// The barrel nearest the top of the bundle is the one that fires.
export function firingBarrel(
  angle: number,
  tips: readonly (readonly number[])[] = ROTOR.tips,
): number {
  let best = 0;
  let height = -Infinity;
  tips.forEach(([x, y], index) => {
    const tipHeight = Math.hypot(x, y) * Math.sin(Math.atan2(y, x) + angle);
    if (tipHeight > height) {
      height = tipHeight;
      best = index;
    }
  });
  return best;
}

function addPart(resource: MeshyPartResource, parent: TransformNode, name: string) {
  return meshyMesh(resource, name, parent);
}

// Its pitch tilts the whole upper unit (head, ring, bundle) about the turntable top; the
// recoil kicks the barrel assembly (ring + bundle) at the housing opening.
export function createGatlingModel(scene: Scene): TurretRig {
  const resources = Object.fromEntries(
    texturedMeshyParts(scene, MODEL_DATA).map((resolved) => [resolved.part.part, resolved]),
  ) as Record<string, MeshyPartResource>;
  const root = group('gatling', scene);
  root.scaling.setAll(GATLING_SCALE);
  addPart(resources.socle, root, 'socle-fixe');

  // Yaw about the vertical axis through the origin (the tripod centre).
  const yaw = group('rotation-horizontale', scene, root);

  // Elevation: everything above the turntable tilts about a horizontal axis at its
  // top. The head's vertices are in model coordinates, so its mesh is offset back.
  const pitch = group('elevation-canon', scene, yaw);
  pitch.position.set(...ELEVATION);
  const head = addPart(resources.tete, pitch, 'tete-gatling');
  head.position.set(-ELEVATION[0], -ELEVATION[1], -ELEVATION[2]);

  // Barrel assembly, pivoting at the centre of the housing opening (on the bundle axis).
  const barrel = group('ensemble-canons', scene, pitch);
  barrel.position.set(PIVOT[0] - ELEVATION[0], PIVOT[1] - ELEVATION[1], PIVOT[2] - ELEVATION[2]);
  // The circular base of the bundle (rear plate and front rim): it does not spin.
  addPart(resources.anneau, barrel, 'anneau-faisceau');
  // The spin group turns every barrel and both collars about the bundle axis (local Z).
  const spin = group('rotation-barillet', scene, barrel);
  addPart(resources.rotor, spin, 'faisceau-canons');
  const muzzle = group('bouche-canon', scene, barrel);
  muzzle.position.set(0, 0, ROTOR.tipZ);
  // Real tips of the six barrels, carried by the spinning group.
  const barrels = ROTOR.tips.map(([x, y]: number[], index: number) => {
    const tip = group('bouche-barillet-' + index, scene, spin);
    tip.position.set(x, y, ROTOR.tipZ);
    return tip;
  });

  // Ammo status light on the back of the radar housing; the atlas stays untouched.
  const led = ammoLight(scene, 0.012, pitch);
  led.position.set(-ELEVATION[0], 0.7 - ELEVATION[1], 0.168 - ELEVATION[2]);
  return {
    group: root,
    yaw,
    pitch,
    lens: led,
    muzzle,
    pivotHeight: GATLING_MUZZLE_HEIGHT,
    limits: { min: GATLING_MIN_ELEVATION, max: GATLING_MAX_ELEVATION },
    recoilDecay: 30,
    recoilTravel: GATLING_RECOIL,
    rotor: {
      spin,
      barrels,
      kick: barrel,
      state: { angle: 0, speed: 0 },
      maxSpin: GATLING_MAX_SPIN,
      intervalMs: GATLING.intervalMs,
      step: stepGatlingSpin,
      firingBarrel,
      sound: 'gatling' as const,
    },
  };
}
