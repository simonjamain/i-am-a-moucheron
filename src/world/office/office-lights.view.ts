// Lights of the office: the lamps a layout hangs (lit ceiling fans, desk lamps) and
// the sky and sun shared by every layout. See docs/office-lighting.md.
//
// A layout with lamps is lit by them: each fan throws a soft cone of warm light
// downward whose shadows (furniture, walls) are drawn once, on the first frame where the
// room is ready, then frozen. The sun then only falls from above, for the moving things:
// the furniture does not cast into its shadow map, which keeps the landing shadows of
// aircraft and insects. A layout without lamps keeps the legacy slanted sun on everything.
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { Light } from '@babylonjs/core/Lights/light.js';
import { PointLight } from '@babylonjs/core/Lights/pointLight.js';
import { SpotLight } from '@babylonjs/core/Lights/spotLight.js';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { type Prop } from './office-props.rules.ts';
import { applyShadowPreset } from '../../engine/render/shadow-settings.ts';
import { linearColor } from '../../engine/render/materials.ts';
import { castsShadow, shadowMap, stopCasting } from '../../engine/render/shadows.ts';

export const LAMP_LOOK = Object.freeze({
  /** Lit ceiling fan: warm cone from its globe. */
  fan: Object.freeze({
    color: '#ffcf8f',
    cone: 20,
    angle: 1.15,
    penumbra: 0.95,
    /** Height of the globe below the hanging point (metres). */
    globe: 0.45,
    shadowMap: 1024,
    /** Depth offset against self-shadowing (Babylon's, positive). */
    bias: 0.0015,
  }),
  /** Desk lamp: small warm light under its shade, no shadow. */
  desk: Object.freeze({ color: '#ffc27a', power: 0.8, head: [0, 0.31, -0.25] as const }),
  /**
   * Sky and sun of a lamp-lit room: dim sky, sun from above for movers only. Babylon's
   * hemispheric light lights π times more than three.js's did: the sky's 0.75 becomes 0.75 / π.
   */
  sky: Object.freeze({ color: '#f3efe2', ground: '#6b6a5a', intensity: 0.75 / Math.PI }),
  sun: Object.freeze({ color: '#e6ecfb', intensity: 1.6, position: [0.6, 8, -1.6] as const }),
  /** Legacy sky and slanted sun, for layouts without lamps. */
  legacySky: Object.freeze({ color: '#eff3dd', ground: '#50634e' }),
  legacySun: Object.freeze({ color: '#fff4d9', position: [-3, 6, 2] as const }),
  rod: '#2b2622',
});

export type LampKind = 'fan' | 'desk';
export interface Lamp {
  kind: LampKind;
  /** Light position (metres). */
  x: number;
  y: number;
  z: number;
}
/** Lamps of a layout, from its props: lit ceiling fans and desk lamps. */
export function officeLamps(props: readonly Prop[]): Lamp[] {
  const lamps: Lamp[] = [];
  for (const prop of props) {
    if (prop.model === 'Ceiling_Fan')
      lamps.push({ kind: 'fan', x: prop.x, y: prop.y - LAMP_LOOK.fan.globe, z: prop.z });
    else if (prop.model === 'Desk_Lamp') {
      const [along, height, across] = LAMP_LOOK.desk.head;
      const cosine = Math.cos(prop.yaw),
        sine = Math.sin(prop.yaw);
      lamps.push({
        kind: 'desk',
        x: prop.x + cosine * along + sine * across,
        y: prop.y + height,
        z: prop.z - sine * along + cosine * across,
      });
    }
  }
  return lamps;
}

/**
 * Adds the lamps' lights under `room`. The fans' cones draw the room's casting meshes once, then
 * keep that picture; the room then stops casting into the sun's map.
 */
export function addOfficeLights(scene: Scene, lamps: readonly Lamp[], room: TransformNode): void {
  const { fan, desk } = LAMP_LOOK;
  const roomCasters = new Set<AbstractMesh>(room.getChildMeshes(false).filter(castsShadow));
  let cones = 0;
  for (const lamp of lamps) {
    if (lamp.kind === 'desk') {
      const bulb = new PointLight('desk-lamp', new Vector3(lamp.x, lamp.y, lamp.z), scene);
      bulb.diffuse = linearColor(desk.color);
      bulb.intensity = desk.power;
      bulb.parent = room;
      continue;
    }
    const cone = new SpotLight(
      'lamp-cone',
      new Vector3(lamp.x, lamp.y, lamp.z),
      new Vector3(0, -1, 0),
      // Babylon's angles are the cone's full aperture; the edge fades over the penumbra.
      fan.angle * 2,
      1,
      scene,
    );
    cone.innerAngle = fan.angle * 2 * (1 - fan.penumbra);
    // Smooth edge and inverse-square fall-off, with no range.
    cone.falloffType = Light.FALLOFF_GLTF;
    cone.diffuse = linearColor(fan.color);
    cone.intensity = fan.cone;
    cone.shadowMinZ = 0.05;
    cone.parent = room;
    const shadows = shadowMap(cone, { size: fan.shadowMap, bias: fan.bias });
    const picture = shadows.getShadowMap()!;
    picture.renderListPredicate = (mesh) => roomCasters.has(mesh);
    // Drawn once all the room is ready, never again.
    picture.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
    cones++;
  }
  if (cones) stopCasting(room);
}

/**
 * Sky and sun for the room (they belong to the scene): dim sky and sun from
 * above when the room has lamps, otherwise the legacy slanted sun.
 */
export function lightRoom(scene: Scene, lit: boolean): void {
  let sky = scene.lights.find(
    (light): light is HemisphericLight => light instanceof HemisphericLight,
  );
  let sun = scene.lights.find(
    (light): light is DirectionalLight => light instanceof DirectionalLight,
  );
  if (!sky || !sun) {
    sky = new HemisphericLight('sky', new Vector3(0, 1, 0), scene);
    sun = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
    // A fixed 10 m square around the room's centre, 15 m deep.
    sun.autoUpdateExtends = false;
    sun.autoCalcShadowZBounds = false;
    sun.orthoLeft = -5;
    sun.orthoRight = 5;
    sun.orthoTop = 5;
    sun.orthoBottom = -5;
    sun.shadowMinZ = 0.01;
    sun.shadowMaxZ = 15;
    shadowMap(sun, { size: 2048, bias: 0.00001 });
  }
  applyShadowPreset(scene, sun.getShadowGenerator() as ShadowGenerator | null);
  const look = LAMP_LOOK;
  const [skyColor, groundColor, sunColor, position] = lit
    ? [look.sky.color, look.sky.ground, look.sun.color, look.sun.position]
    : [look.legacySky.color, look.legacySky.ground, look.legacySun.color, look.legacySun.position];
  sky.diffuse = linearColor(skyColor);
  sky.groundColor = linearColor(groundColor);
  sun.diffuse = linearColor(sunColor);
  sun.position = new Vector3(...position);
  sun.direction = sun.position.scale(-1).normalize();
  if (lit) {
    sky.intensity = look.sky.intensity / Math.PI;
    sun.intensity = look.sun.intensity;
  }
}
