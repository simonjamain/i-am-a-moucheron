// The purgatory's sky (docs/purgatory-scene.md): a blue dome, the cloud the
// furniture stands on, and a few volumetric clouds drifting around it.
// - The sky dome is a gradient shader (zenith, horizon), drawn behind everything.
// - The ground cloud is a flat walkable top edged with puffs, lit by the
//   same lighting as every other object.
// - The sky clouds are raymarched in a GLSL fragment shader, each inside its own box:
//   noise density, a short march toward the sun, Beer-powder absorption,
//   two-lobe Henyey-Greenstein phase and a silver lining. They are drawn at
//   half resolution into their own target before the frame, and the dome composites
//   that layer behind everything else: the clouds never stand in front of the ground
//   cloud or the furniture.
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture.js';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial.js';
import { Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Matrix, Quaternion, Vector2, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateIcoSphere } from '@babylonjs/core/Meshes/Builders/icoSphereBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { CLOUD_NOISE, cloudFbm, henyeyGreenstein } from '../../engine/render/cloud-nodes.ts';
import { glslMaterial, WORLD_VERTEX } from '../../engine/render/shader-materials.ts';
import { linearColor, litMaterial } from '../../engine/render/materials.ts';
import { meshFromArrays } from '../../engine/render/geometry.ts';
import { castShadow } from '../../engine/render/shadows.ts';
import { nodeData } from '../../engine/render/scene-nodes.ts';
import { MAP } from '../../common/scale.ts';
import { SKY_FLOOR } from '../../mechanics/base/sky-passage.rules.ts';

/** Colours of the sky (display colours; the shaders get their linear values). */
export const SKY_LOOK = Object.freeze({
  zenith: '#2f7fd8',
  horizon: '#a9d6fb',
  sun: '#fff6df',
  fog: '#bfe0fb',
  cloud: '#e4ebf4',
  shade: '#a3badb',
});
/** World direction toward the sun (shared by the light and the clouds). */
export const SUN_DIRECTION = Object.freeze([0.35, 0.8, 0.48]);
/**
 * The sky's haze (world distances, src/world/client/world-fog.view.ts): far enough to see Saint
 * Pierre's cloud from the sky floor (150 m below it) and aircraft around, near enough to melt
 * what lies far away; everything melts within `depth` below the sky floor.
 */
export const SKY_HAZE = Object.freeze({
  near: MAP.metres(400),
  far: MAP.metres(2500),
  floor: SKY_FLOOR,
  depth: MAP.metres(30),
});

// ------------------------------------------------------------------ dome

export interface SkyDome {
  mesh: Mesh;
  /** Show this cloud layer (screen-sized, premultiplied, linear) behind the scene. */
  setClouds(layer: RenderTargetTexture | null): void;
}
const DOME_FRAGMENT = `precision highp float;
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 sunColor;
uniform vec3 sunDirection;
uniform float hasClouds;
uniform vec2 screenSize;
uniform sampler2D clouds;
uniform vec3 cameraPosition;
varying vec3 vPositionW;
void main(void) {
  vec3 direction = normalize(vPositionW - cameraPosition);
  // Blue all around, below the horizon too (docs/purgatory-sky.md): the sky has no
  // ground, and the office's clouds only show by whitening the view near them.
  vec3 sky = mix(horizon, zenith, pow(smoothstep(0.0, 1.0, abs(direction.y)), 0.65));
  float sun = max(dot(direction, normalize(sunDirection)), 0.0);
  vec3 lit = sky + sunColor * (pow(sun, 900.0) * 1.6 + pow(sun, 12.0) * 0.18);
  if (hasClouds > 0.5) {
    vec4 layer = texture2D(clouds, gl_FragCoord.xy / screenSize);
    lit = lit * (1.0 - layer.a) + layer.rgb;
  }
  gl_FragColor = vec4(lit, 1.0);
  // On the far plane: whatever else is drawn covers it.
  gl_FragDepth = 1.0;
}`;
/** A sphere drawn behind everything, centred on the camera. */
export function createSkyDome(scene: Scene, radius: number): SkyDome {
  const look = SKY_LOOK;
  const mesh = CreateSphere('purgatoire-ciel', { diameter: radius * 2, segments: 16 }, scene);
  const material = glslMaterial(scene, 'purgatoire-ciel', {
    vertex: WORLD_VERTEX,
    fragment: DOME_FRAGMENT,
    uniforms: [
      'zenith',
      'horizon',
      'sunColor',
      'sunDirection',
      'hasClouds',
      'screenSize',
      'cameraPosition',
    ],
    samplers: ['clouds'],
    depthWrite: false,
    doubleSided: true,
  });
  material.depthFunction = Constants.LEQUAL;
  material.setColor3('zenith', linearColor(look.zenith));
  material.setColor3('horizon', linearColor(look.horizon));
  material.setColor3('sunColor', linearColor(look.sun));
  material.setVector3('sunDirection', new Vector3(...SUN_DIRECTION).normalize());
  material.setFloat('hasClouds', 0);
  mesh.material = material;
  mesh.alwaysSelectAsActiveMesh = true;
  nodeData(mesh).projectileSolid = false;
  const engine = scene.getEngine(),
    screenSize = new Vector2();
  // Before the frame's meshes are placed, so the dome never lags the camera.
  const follow = scene.onBeforeRenderObservable.add(() => {
    const camera = scene.activeCamera;
    if (camera) mesh.position.copyFrom(camera.globalPosition);
    material.setVector2(
      'screenSize',
      screenSize.set(engine.getRenderWidth(), engine.getRenderHeight()),
    );
  });
  mesh.onDisposeObservable.add(() => scene.onBeforeRenderObservable.remove(follow));
  return {
    mesh,
    setClouds(layer) {
      if (layer) material.setTexture('clouds', layer);
      material.setFloat('hasClouds', layer ? 1 : 0);
    },
  };
}

// ------------------------------------------------------------ ground cloud
/** Deterministic pseudo-random in [0, 1) (same decor for every player). */
export function seeded(seed: number): number {
  const wave = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return wave - Math.floor(wave);
}
export interface Puff {
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Vertical flattening (1: sphere). */
  squash: number;
}
/** Walkable rectangle of the ground cloud (scene units) and its margin. */
export interface CloudFloorSpec {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
/**
 * The puffs that make the ground cloud: a rim of large flattened balls along
 * the edge (their tops rise a little above the floor), a lower ring under it
 * and a belly hanging below. Pure function, tested in scripts/test-purgatory-scene.mjs.
 */
export function cloudPuffs(spec: CloudFloorSpec): Puff[] {
  const out: Puff[] = [];
  const width = spec.maxX - spec.minX,
    depth = spec.maxZ - spec.minZ;
  const perimeter = 2 * (width + depth);
  let seed = 1;
  const random = () => seeded(seed++);
  // Point along the rectangle's edge at an arc length.
  const edge = (arcLength: number): [number, number, number, number] => {
    arcLength = ((arcLength % perimeter) + perimeter) % perimeter;
    if (arcLength < width) return [spec.minX + arcLength, spec.minZ, 0, -1];
    arcLength -= width;
    if (arcLength < depth) return [spec.maxX, spec.minZ + arcLength, 1, 0];
    arcLength -= depth;
    if (arcLength < width) return [spec.maxX - arcLength, spec.maxZ, 0, 1];
    arcLength -= width;
    return [spec.minX, spec.maxZ - arcLength, -1, 0];
  };
  for (const [step, outward, y, minRadius, maxRadius, squash] of [
    [2.6, 0.4, -0.55, 1.6, 2.8, 0.62], // rim, tops just above the floor
    [3.4, 1.8, -1.6, 2.2, 3.4, 0.7], // lower ring
  ] as const)
    for (let arcLength = 0; arcLength < perimeter; arcLength += step * (0.75 + 0.5 * random())) {
      const [x, z, normalX, normalZ] = edge(arcLength);
      const push = outward * (0.6 + 0.8 * random());
      out.push({
        x: x + normalX * push,
        y: y + (random() - 0.5) * 0.5,
        z: z + normalZ * push,
        radius: minRadius + (maxRadius - minRadius) * random(),
        squash,
      });
    }
  // Margin: small half-buried puffs between the hall and the rim, on both long sides.
  for (let z = spec.minZ + 2; z < spec.maxZ - 2; z += 2.2)
    for (const side of [-1, 1]) {
      const inner = side < 0 ? spec.minX + 2.5 : spec.maxX - 2.5;
      out.push({
        x: inner - side * 2.2 * random(),
        y: -0.35 - 0.2 * random(),
        z: z + (random() - 0.5) * 1.5,
        radius: 0.7 + 0.8 * random(),
        squash: 0.55,
      });
    }
  // Belly: big balls under the floor, deeper toward the middle.
  for (let x = spec.minX + 3; x <= spec.maxX - 3; x += 6)
    for (let z = spec.minZ + 3; z <= spec.maxZ - 3; z += 6) {
      const inner = Math.min(x - spec.minX, spec.maxX - x, z - spec.minZ, spec.maxZ - z);
      out.push({
        x: x + (random() - 0.5) * 3,
        y: -2.2 - Math.min(4, inner * 0.35) - random(),
        z: z + (random() - 0.5) * 3,
        radius: 3.2 + 1.6 * random(),
        squash: 0.6,
      });
    }
  return out;
}

/** Smooth 2D value noise in [0, 1) (deterministic). */
export function noise2(x: number, z: number): number {
  const ix = Math.floor(x),
    iz = Math.floor(z);
  const fx = x - ix,
    fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx),
    uz = fz * fz * (3 - 2 * fz);
  const cellNoise = (cellX: number, cellZ: number) => seeded(cellX * 57.3 + cellZ * 113.9);
  const top = cellNoise(ix, iz) + (cellNoise(ix + 1, iz) - cellNoise(ix, iz)) * ux;
  const bottom = cellNoise(ix, iz + 1) + (cellNoise(ix + 1, iz + 1) - cellNoise(ix, iz + 1)) * ux;
  return top + (bottom - top) * uz;
}
/**
 * Height of the cloud's top at (x, z): flat (y = 0) on the walkable `hall`,
 * swelling into soft lumps beyond it, up to about 1.2 units at the rim.
 */
export function cloudHeight(x: number, z: number, hall: CloudFloorSpec): number {
  const out = Math.max(hall.minX - x, x - hall.maxX, hall.minZ - z, z - hall.maxZ, 0);
  if (out <= 0.4) return 0;
  const rise = Math.min(1, (out - 0.4) / 4);
  const lumps = 0.35 + 0.65 * noise2(x * 0.35, z * 0.35);
  return rise * rise * (3 - 2 * rise) * 1.2 * lumps;
}

/**
 * The cloud the purgatory stands on: a top flat on the walkable `hall` and
 * lumpy around it, with a soft white-to-blue mottling, edged with puffs.
 */
export function createCloudFloor(
  scene: Scene,
  spec: CloudFloorSpec,
  hall: CloudFloorSpec,
): TransformNode {
  const group = new TransformNode('purgatoire-nuage', scene);
  const material = litMaterial(scene, 'purgatoire-nuage', { color: SKY_LOOK.cloud, roughness: 1 });
  const width = spec.maxX - spec.minX,
    depth = spec.maxZ - spec.minZ;
  const columns = Math.ceil(width),
    rows = Math.ceil(depth);
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const white = linearColor(SKY_LOOK.cloud),
    blue = linearColor(SKY_LOOK.shade);
  for (let row = 0; row <= rows; row++)
    for (let column = 0; column <= columns; column++) {
      const x = spec.minX + (column / columns) * width,
        z = spec.minZ + (row / rows) * depth;
      positions.push(x, cloudHeight(x, z, hall) - 0.02, z);
      const mottle = noise2(x * 0.18 + 40, z * 0.18) * 0.6 + noise2(x * 0.6, z * 0.6 + 9) * 0.4;
      const blend = Math.min(1, Math.max(0, (mottle - 0.3) / 0.5));
      const colour = white.add(blue.subtract(white).scale(blend * blend * (3 - 2 * blend) * 0.7));
      colors.push(colour.r, colour.g, colour.b, 1);
      if (row < rows && column < columns) {
        const corner = row * (columns + 1) + column,
          below = corner + columns + 1;
        // Counter-clockwise seen from above (+Y).
        indices.push(corner, below, corner + 1, corner + 1, below, below + 1);
      }
    }
  const top = meshFromArrays('purgatoire-nuage-sol', scene, { positions, colors, indices });
  const topMaterial = litMaterial(scene, 'purgatoire-nuage-sol', { roughness: 1 });
  top.material = topMaterial;
  top.parent = group;
  castShadow(top, false, true);
  const puffs = cloudPuffs(spec);
  const balls = CreateIcoSphere(
    'purgatoire-nuage-boules',
    { radius: 1, subdivisions: 2, flat: false },
    scene,
  );
  balls.material = material;
  balls.parent = group;
  const matrices = new Float32Array(puffs.length * 16);
  const matrix = new Matrix(),
    rotation = new Quaternion(),
    up = new Vector3(0, 1, 0),
    puffPosition = new Vector3(),
    scale = new Vector3();
  puffs.forEach((puff, puffIndex) => {
    Quaternion.RotationAxisToRef(up, seeded(puffIndex + 50) * Math.PI, rotation);
    Matrix.ComposeToRef(
      scale.set(puff.radius, puff.radius * puff.squash, puff.radius),
      rotation,
      puffPosition.set(puff.x, puff.y, puff.z),
      matrix,
    );
    matrix.copyToArray(matrices, puffIndex * 16);
  });
  balls.thinInstanceSetBuffer('matrix', matrices, 16);
  balls.thinInstanceRefreshBoundingInfo();
  castShadow(balls, false, true);
  return group;
}

// -------------------------------------------------------- volumetric clouds
export interface SkyCloudSpec {
  x: number;
  y: number;
  z: number;
  /** Box size (scene units). */
  width: number;
  height: number;
  depth: number;
}
/** Hand-placed clouds around the purgatory (scene units, cloud floor at y = 0). */
export const SKY_CLOUDS: readonly SkyCloudSpec[] = Object.freeze([
  { x: -55, y: 14, z: 10, width: 34, height: 16, depth: 26 },
  { x: 62, y: 8, z: 30, width: 40, height: 18, depth: 30 },
  { x: -48, y: -14, z: 70, width: 44, height: 18, depth: 34 },
  { x: 40, y: 22, z: -40, width: 30, height: 14, depth: 24 },
  { x: -20, y: 6, z: -60, width: 46, height: 20, depth: 32 },
  { x: 70, y: -20, z: 95, width: 50, height: 22, depth: 36 },
  { x: 8, y: -28, z: 130, width: 60, height: 22, depth: 40 },
  { x: -80, y: 30, z: 40, width: 36, height: 16, depth: 28 },
]);
/** Resolution of the cloud layer, per screen axis. */
export const CLOUD_LAYER_SCALE = 0.5;
/** Only the cloud layer draws the cloud boxes (the cameras' masks leave this bit out). */
const CLOUD_LAYER_MASK = 0x10000000;
export interface SkyClouds {
  group: TransformNode;
  /** The half-resolution layer the clouds are drawn into before each frame, while shown. */
  layer: RenderTargetTexture;
  update(time: number): void;
  /** Draws the layer before each frame (true) or stops (false). */
  setShown(shown: boolean): void;
}

const STEPS = 22;
// Cumulus: a dome with a flatter base, eroded by noise.
const cloudDensity = (octaves: number) => `float cloudDensity${octaves}(vec3 point) {
  float body = 1.0 - length(point * vec3(2.0, 2.4, 2.0));
  float base = smoothstep(-0.42, -0.22, point.y);
  vec3 noisePoint = point * 3.2 + vec3(seed * 7.0, 0.0, seed * 3.0) + vec3(time * 0.02, 0.0, time * 0.012);
  float density = body + (${cloudFbm('noisePoint', octaves)} - 0.5) * 0.9;
  return clamp(density * base * densityScale, 0.0, 1.0);
}`;
const CLOUD_VERTEX = `precision highp float;
attribute vec3 position;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vLocal;
#include<logDepthDeclaration>
void main(void) {
  vLocal = position;
  gl_Position = viewProjection * world * vec4(position, 1.0);
  #include<logDepthVertex>
}`;
const CLOUD_FRAGMENT = `precision highp float;
uniform float time;
uniform float seed;
uniform float densityScale;
uniform float fade;
uniform vec3 sunColor;
uniform vec3 shade;
uniform vec3 tint;
uniform vec3 sunDirection;
uniform vec3 cameraLocal;
varying vec3 vLocal;
${CLOUD_NOISE}
${cloudDensity(3)}
${cloudDensity(2)}
void main(void) {
  // Ray in the box's frame (unit cube, centred).
  vec3 origin = cameraLocal;
  vec3 rayDirection = normalize(vLocal - origin);
  vec3 inverseDirection = 1.0 / rayDirection;
  vec3 toMinimum = (vec3(-0.5) - origin) * inverseDirection;
  vec3 toMaximum = (vec3(0.5) - origin) * inverseDirection;
  vec3 nearCorner = min(toMinimum, toMaximum), farCorner = max(toMinimum, toMaximum);
  float near = max(max(max(nearCorner.x, nearCorner.y), nearCorner.z), 0.0);
  float far = min(min(farCorner.x, farCorner.y), farCorner.z);
  float stepLength = (far - near) / ${STEPS}.0;
  float distance = near + stepLength * cloudHash3(vec3(gl_FragCoord.xy, time));
  vec3 toSun = normalize(sunDirection);
  float sunCosine = dot(rayDirection, toSun);
  float phase = ${henyeyGreenstein('sunCosine', 0.55)} * 0.7 + ${henyeyGreenstein('sunCosine', -0.3)} * 0.3;
  vec3 color = vec3(0.0);
  float alpha = 0.0;
  for (int step = 0; step < ${STEPS}; step++) {
    if (alpha > 0.97 || distance > far) break;
    vec3 samplePoint = origin + rayDirection * distance;
    float sampleDensity = cloudDensity3(samplePoint);
    if (sampleDensity > 0.01) {
      float toward = (cloudDensity2(samplePoint + toSun * 0.12) + cloudDensity2(samplePoint + toSun * 0.24)) * 1.5;
      float beer = exp(toward * -2.4);
      float powder = 1.0 - exp(sampleDensity * -6.0);
      float light = beer * mix(1.0, powder, 0.5);
      vec3 sampleColour = mix(shade, tint, light) + sunColor * phase * light * 1.3
        // Silver lining on thin edges facing the sun.
        + sunColor * pow(max(sunCosine, 0.0), 6.0) * (1.0 - sampleDensity) * 0.6;
      float stepOpacity = 1.0 - exp(sampleDensity * stepLength * -22.0);
      color += sampleColour * stepOpacity * (1.0 - alpha);
      alpha += stepOpacity * (1.0 - alpha);
    }
    distance += stepLength;
  }
  if (alpha < 0.004) discard;
  // Premultiplied: the layer composites as colour + sky × (1 - alpha).
  gl_FragColor = vec4(color, alpha) * fade;
  #include<logDepthFragment>
}`;

/** Raymarched cumulus filling one box, drawn from the inside (its back faces). */
function cloudMaterial(scene: Scene, seed: number, sunLocal: Vector3): ShaderMaterial {
  const material = glslMaterial(scene, 'purgatoire-nuage-ciel', {
    vertex: CLOUD_VERTEX,
    fragment: CLOUD_FRAGMENT,
    attributes: ['position'],
    uniforms: [
      'time',
      'seed',
      'densityScale',
      'fade',
      'sunColor',
      'shade',
      'tint',
      'sunDirection',
      'cameraLocal',
    ],
    transparent: true,
    depthWrite: false,
  });
  material.alphaMode = Constants.ALPHA_PREMULTIPLIED_PORTERDUFF;
  material.cullBackFaces = false;
  material.setFloat('seed', seed);
  material.setFloat('densityScale', 1.6);
  material.setFloat('fade', 1);
  material.setFloat('time', 0);
  material.setColor3('sunColor', linearColor(SKY_LOOK.sun));
  material.setColor3('shade', linearColor(SKY_LOOK.shade));
  material.setColor3('tint', linearColor(SKY_LOOK.cloud));
  material.setVector3('sunDirection', sunLocal);
  return material;
}

/** Raymarched clouds, one box each, drawn into their own half-resolution layer. */
export function createSkyClouds(
  scene: Scene,
  specs: readonly SkyCloudSpec[] = SKY_CLOUDS,
): SkyClouds {
  const group = new TransformNode('purgatoire-nuages-ciel', scene);
  const sun = new Vector3(...SUN_DIRECTION).normalize();
  const template = CreateBox('purgatoire-nuage-ciel', { size: 1 }, scene);
  template.setEnabled(false);
  const boxes = specs.map((spec, specIndex) => {
    // The box is only scaled: the sun direction in its frame.
    const material = cloudMaterial(
      scene,
      specIndex * 1.37 + 0.5,
      new Vector3(sun.x * spec.width, sun.y * spec.height, sun.z * spec.depth).normalize(),
    );
    const mesh = template.clone('purgatoire-nuage-ciel-' + specIndex, group, true, false);
    mesh.setEnabled(true);
    mesh.material = material;
    mesh.position.set(spec.x, spec.y, spec.z);
    mesh.scaling.set(spec.width, spec.height, spec.depth);
    mesh.layerMask = CLOUD_LAYER_MASK;
    mesh.alwaysSelectAsActiveMesh = true;
    return { mesh, material, base: mesh.position.clone() };
  });
  const layer = new RenderTargetTexture(
    'purgatoire-nuages-calque',
    { ratio: CLOUD_LAYER_SCALE },
    scene,
    { type: Constants.TEXTURETYPE_HALF_FLOAT, generateMipMaps: false },
  );
  layer.renderList = boxes.map((box) => box.mesh);
  layer.clearColor = new Color4(0, 0, 0, 0);
  layer.wrapU = layer.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
  const inverse = new Matrix(),
    eye = new Vector3();
  layer.onBeforeRenderObservable.add(() => {
    const camera = scene.activeCamera;
    if (!camera) return;
    for (const box of boxes) {
      box.mesh.computeWorldMatrix(true).invertToRef(inverse);
      Vector3.TransformCoordinatesToRef(camera.globalPosition, inverse, eye);
      box.material.setVector3('cameraLocal', eye);
    }
  });
  return {
    group,
    layer,
    update(time) {
      boxes.forEach((box, boxIndex) => {
        box.material.setFloat('time', time);
        box.mesh.position.x = box.base.x + Math.sin(time * 0.02 + boxIndex) * 4;
      });
    },
    setShown(shown) {
      const targets = scene.customRenderTargets;
      const index = targets.indexOf(layer);
      if (shown && index < 0) targets.push(layer);
      if (!shown && index >= 0) targets.splice(index, 1);
    },
  };
}
