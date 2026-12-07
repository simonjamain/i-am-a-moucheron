// The purgatory's sky (docs/purgatory-scene.md): a blue dome, the cloud the
// furniture stands on, and a few volumetric clouds drifting around it.
// - The sky dome is a gradient material (zenith, horizon, haze below), written in TSL.
// - The ground cloud is a flat walkable top edged with puffs, lit by the
//   same lighting as every other object.
// - The sky clouds are raymarched in a TSL fragment shader, each inside its own box:
//   noise density, a short march toward the sun, Beer-powder absorption,
//   two-lobe Henyey-Greenstein phase and a silver lining. They are drawn at
//   half resolution into their own target (SkyClouds.render), before the
//   frame, and the dome composites that layer behind everything else: the
//   clouds never stand in front of the ground cloud or the furniture.
import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';
import { cloudNodes } from '../../engine/render/cloud-nodes.ts';
import { tsl, type Node } from '../../engine/render/gpu-passes.ts';

/** Colours of the sky (linear tints are derived by three.js from sRGB). */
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

// ------------------------------------------------------------------ dome

export interface SkyDome {
  mesh: THREE.Mesh;
  /** Show this cloud layer (screen-sized, premultiplied) behind the scene. */
  setClouds(layer: THREE.Texture | null, width: number, height: number): void;
}
/** A sphere drawn behind everything, following the camera (call follow()). */
export function createSkyDome(THREE: Three, radius: number): SkyDome {
  const look = SKY_LOOK;
  const {
    uniform,
    texture,
    vec4,
    float,
    positionLocal,
    screenUV,
    mix,
    smoothstep,
    pow,
    select,
    max,
  } = tsl(THREE);
  const uniforms = {
    zenith: uniform(new THREE.Color(look.zenith)),
    horizon: uniform(new THREE.Color(look.horizon)),
    sunColor: uniform(new THREE.Color(look.sun)),
    sunDirection: uniform(new THREE.Vector3(...SUN_DIRECTION).normalize()),
    hasClouds: uniform(0),
  };
  const clouds = texture(new THREE.Texture());
  const direction = positionLocal.normalize();
  const up = direction.y;
  // Blue all around, below the horizon too (docs/purgatory-sky.md): the sky has no
  // ground, and the office's clouds only show by whitening the view near them.
  const sky = mix(uniforms.horizon, uniforms.zenith, pow(smoothstep(0, 1, up.abs()), 0.65));
  const sun = max(direction.dot(uniforms.sunDirection.normalize()), 0);
  const lit = sky.add(uniforms.sunColor.mul(pow(sun, 900).mul(1.6).add(pow(sun, 12).mul(0.18))));
  // Cloud layer (premultiplied colour, linear) over the sky.
  // screenUV and render-target rows both run top to bottom.
  const layer = clouds.sample(screenUV);
  const final = select(
    uniforms.hasClouds.greaterThan(0.5),
    lit.mul(float(1).sub(layer.a)).add(layer.rgb),
    lit,
  );
  const material = new THREE.NodeMaterial();
  material.fragmentNode = vec4(final, 1);
  material.side = THREE.BackSide;
  material.depthWrite = false;
  material.fog = false;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), material);
  mesh.name = 'purgatoire-ciel';
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  mesh.onBeforeRender = (_r, _s, camera) => mesh.position.copy(camera.position);
  return {
    mesh,
    setClouds(layer, _width, _height) {
      if (layer) clouds.value = layer;
      uniforms.hasClouds.value = layer ? 1 : 0;
    },
  };
}

/**
 * The sky's haze as a fog node (WebGPU): things melt into the sky's own colour in
 * their direction (the dome's gradient), with distance (`near` to `far`) and below
 * the sky floor (`floor`, over `depth`): what lies under the office's clouds never
 * shows from the sky, which stays blue all around.
 */
export function createSkyFog(
  THREE: Three,
  near: number,
  far: number,
  floor: number,
  depth: number,
) {
  const { uniform, positionWorld, cameraPosition, mix, smoothstep, pow, max, fog } = tsl(THREE);
  const zenith = uniform(new THREE.Color(SKY_LOOK.zenith)),
    horizon = uniform(new THREE.Color(SKY_LOOK.horizon));
  const ray = positionWorld.sub(cameraPosition);
  const up = ray.normalize().y;
  const color = mix(horizon, zenith, pow(smoothstep(0, 1, up.abs()), 0.65));
  const range = smoothstep(near, far, ray.length());
  const under = smoothstep(floor, floor - depth, positionWorld.y);
  return fog(color, max(range, under));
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
  THREE: Three,
  spec: CloudFloorSpec,
  hall: CloudFloorSpec,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'purgatoire-nuage';
  const material = new THREE.MeshStandardMaterial({ color: SKY_LOOK.cloud, roughness: 1 });
  const width = spec.maxX - spec.minX,
    depth = spec.maxZ - spec.minZ;
  const grid = new THREE.PlaneGeometry(width, depth, Math.ceil(width), Math.ceil(depth));
  grid.rotateX(-Math.PI / 2);
  grid.translate((spec.minX + spec.maxX) / 2, 0, (spec.minZ + spec.maxZ) / 2);
  const position = grid.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const white = new THREE.Color(SKY_LOOK.cloud),
    blue = new THREE.Color(SKY_LOOK.shade),
    colour = new THREE.Color();
  for (let vertexIndex = 0; vertexIndex < position.count; vertexIndex++) {
    const x = position.getX(vertexIndex),
      z = position.getZ(vertexIndex);
    position.setY(vertexIndex, cloudHeight(x, z, hall) - 0.02);
    const mottle = noise2(x * 0.18 + 40, z * 0.18) * 0.6 + noise2(x * 0.6, z * 0.6 + 9) * 0.4;
    const blend = Math.min(1, Math.max(0, (mottle - 0.3) / 0.5));
    colour.copy(white).lerp(blue, blend * blend * (3 - 2 * blend) * 0.7);
    colour.toArray(colors, vertexIndex * 3);
  }
  grid.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  grid.computeVertexNormals();
  const topMaterial = material.clone();
  topMaterial.color.set('#ffffff');
  topMaterial.vertexColors = true;
  const top = new THREE.Mesh(grid, topMaterial);
  top.name = 'purgatoire-nuage-sol';
  top.receiveShadow = true;
  group.add(top);
  const puffs = cloudPuffs(spec);
  const ball = new THREE.IcosahedronGeometry(1, 1);
  const mesh = new THREE.InstancedMesh(ball, material, puffs.length);
  mesh.name = 'purgatoire-nuage-boules';
  const matrix = new THREE.Matrix4(),
    rotation = new THREE.Quaternion(),
    puffPosition = new THREE.Vector3(),
    scale = new THREE.Vector3();
  puffs.forEach((puff, puffIndex) => {
    rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), seeded(puffIndex + 50) * Math.PI);
    mesh.setMatrixAt(
      puffIndex,
      matrix.compose(
        puffPosition.set(puff.x, puff.y, puff.z),
        rotation,
        scale.set(puff.radius, puff.radius * puff.squash, puff.radius),
      ),
    );
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.receiveShadow = true;
  group.add(mesh);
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
export interface SkyClouds {
  group: THREE.Group;
  update(time: number): void;
  /**
   * Draw the clouds seen by `camera` into the half-resolution layer (call it
   * before the frame); returns the layer and the drawing buffer size.
   */
  render(
    renderer: THREE.WebGPURenderer,
    camera: THREE.Camera,
  ): { texture: THREE.Texture; width: number; height: number };
}
/**
 * Raymarched cumulus filling one box: the TSL fragment shader of a cloud with these
 * (shared and per-cloud) uniform nodes. The box is drawn from the inside (back faces).
 */
function cloudMaterial(
  THREE: Three,
  shared: Record<'time' | 'sunColor' | 'shade' | 'tint', Node>,
  seed: number,
  sunLocal: THREE.Vector3,
): THREE.NodeMaterial {
  const {
    Fn,
    If,
    Break,
    Discard,
    Loop,
    uniform,
    vec3,
    vec4,
    float,
    positionLocal,
    cameraPosition,
    modelWorldMatrixInverse,
    screenCoordinate,
    smoothstep,
    mix,
    max,
    min,
    exp,
    pow,
  } = tsl(THREE);
  const { hash3, fbm, henyeyGreenstein } = cloudNodes(THREE);
  const sunDirection = uniform(sunLocal);
  const density = uniform(1.6);
  const fade = uniform(1);
  // Cumulus: a dome with a flatter base, eroded by noise.
  const cloud = (point: Node, octaves: number): Node => {
    const body = float(1).sub(point.mul(vec3(2, 2.4, 2)).length());
    const base = smoothstep(-0.42, -0.22, point.y);
    const noisePoint = point
      .mul(3.2)
      .add(vec3(seed * 7, 0, seed * 3))
      .add(vec3(shared.time.mul(0.02), 0, shared.time.mul(0.012)));
    const cloudDensity = body.add(fbm(noisePoint, octaves).sub(0.5).mul(0.9));
    return cloudDensity.mul(base).mul(density).clamp(0, 1);
  };
  const STEPS = 22;
  const march = Fn(() => {
    // Ray in the box's frame (unit cube, centred).
    const origin = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
    const rayDirection = positionLocal.sub(origin).normalize();
    const inverseDirection = vec3(1).div(rayDirection);
    const toMinimum = vec3(-0.5).sub(origin).mul(inverseDirection),
      toMaximum = vec3(0.5).sub(origin).mul(inverseDirection);
    const nearCorner = min(toMinimum, toMaximum),
      farCorner = max(toMinimum, toMaximum);
    const near = max(max(max(nearCorner.x, nearCorner.y), nearCorner.z), 0).toVar();
    const far = min(min(farCorner.x, farCorner.y), farCorner.z);
    const stepLength = far.sub(near).div(STEPS);
    const distance = near
      .add(stepLength.mul(hash3(vec3(screenCoordinate.xy, shared.time))))
      .toVar();
    const toSun = sunDirection.normalize();
    const sunCosine = rayDirection.dot(toSun);
    const phase = henyeyGreenstein(sunCosine, 0.55)
      .mul(0.7)
      .add(henyeyGreenstein(sunCosine, -0.3).mul(0.3));
    const color = vec3(0).toVar();
    const alpha = float(0).toVar();
    Loop(STEPS, () => {
      If(alpha.greaterThan(0.97).or(distance.greaterThan(far)), () => {
        Break();
      });
      const samplePoint = origin.add(rayDirection.mul(distance));
      const sampleDensity = cloud(samplePoint, 3);
      If(sampleDensity.greaterThan(0.01), () => {
        const toward = cloud(samplePoint.add(toSun.mul(0.12)), 2)
          .add(cloud(samplePoint.add(toSun.mul(0.24)), 2))
          .mul(1.5);
        const beer = exp(toward.mul(-2.4));
        const powder = float(1).sub(exp(sampleDensity.mul(-6)));
        const light = beer.mul(mix(1, powder, 0.5));
        const sampleColour = mix(shared.shade, shared.tint, light)
          .add(shared.sunColor.mul(phase).mul(light).mul(1.3))
          // Silver lining on thin edges facing the sun.
          .add(
            shared.sunColor
              .mul(pow(max(sunCosine, 0), 6))
              .mul(float(1).sub(sampleDensity))
              .mul(0.6),
          );
        const stepOpacity = float(1).sub(exp(sampleDensity.mul(stepLength).mul(-22)));
        color.addAssign(sampleColour.mul(stepOpacity).mul(float(1).sub(alpha)));
        alpha.addAssign(stepOpacity.mul(float(1).sub(alpha)));
      });
      distance.addAssign(stepLength);
    });
    If(alpha.lessThan(0.004), () => {
      Discard();
    });
    return vec4(color.div(max(alpha, 1e-4)), alpha.mul(fade));
  });
  const material = new THREE.NodeMaterial();
  material.fragmentNode = march();
  material.transparent = true;
  material.depthWrite = false;
  material.side = THREE.BackSide;
  material.fog = false;
  return material;
}

/** Raymarched clouds, one box each (drawn after the opaque scene). */
export function createSkyClouds(
  THREE: Three,
  specs: readonly SkyCloudSpec[] = SKY_CLOUDS,
): SkyClouds {
  const group = new THREE.Group();
  group.name = 'purgatoire-nuages-ciel';
  const layerScene = new THREE.Scene();
  layerScene.add(group);
  let target: THREE.RenderTarget | null = null;
  const size = new THREE.Vector2(),
    clear = new THREE.Color();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const sun = new THREE.Vector3(...SUN_DIRECTION).normalize();
  const { uniform } = tsl(THREE);
  const shared = {
    time: uniform(0),
    sunColor: uniform(new THREE.Color(SKY_LOOK.sun)),
    shade: uniform(new THREE.Color(SKY_LOOK.shade)),
    tint: uniform(new THREE.Color(SKY_LOOK.cloud)),
  };
  specs.forEach((spec, specIndex) => {
    // The box is only scaled: the sun direction in its frame.
    const material = cloudMaterial(
      THREE,
      shared,
      specIndex * 1.37 + 0.5,
      new THREE.Vector3(sun.x * spec.width, sun.y * spec.height, sun.z * spec.depth).normalize(),
    );
    const mesh = new THREE.Mesh(box, material);
    mesh.name = 'purgatoire-nuage-ciel-' + specIndex;
    mesh.position.set(spec.x, spec.y, spec.z);
    mesh.scale.set(spec.width, spec.height, spec.depth);
    mesh.userData.base = mesh.position.clone();
    mesh.renderOrder = -5;
    group.add(mesh);
  });
  return {
    group,
    update(time) {
      shared.time.value = time;
      group.children.forEach((mesh, layerIndex) => {
        const base = mesh.userData.base as THREE.Vector3;
        mesh.position.x = base.x + Math.sin(time * 0.02 + layerIndex) * 4;
      });
    },
    render(renderer, camera) {
      renderer.getDrawingBufferSize(size);
      const width = Math.max(1, Math.round(size.x * CLOUD_LAYER_SCALE)),
        height = Math.max(1, Math.round(size.y * CLOUD_LAYER_SCALE));
      if (!target) target = new THREE.RenderTarget(width, height, { type: THREE.HalfFloatType });
      else if (target.width !== width || target.height !== height) target.setSize(width, height);
      const previous = renderer.getRenderTarget(),
        alpha = renderer.getClearAlpha();
      renderer.getClearColor(clear);
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, false);
      renderer.render(layerScene, camera);
      renderer.setRenderTarget(previous);
      renderer.setClearColor(clear, alpha);
      return { texture: target.texture, width: size.x, height: size.y };
    },
  };
}
