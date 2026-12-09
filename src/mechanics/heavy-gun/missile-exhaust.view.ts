import { Constants } from '@babylonjs/core/Engines/constants.js';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import type { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Color4, type Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { MAP } from '../../common/scale.ts';
import { facingPlane, showInstances } from '../../engine/render/geometry.ts';
import { linearColor, unlitMaterial } from '../../engine/render/materials.ts';
import { nodeData } from '../../engine/render/scene-nodes.ts';
import { BILLBOARD_VERTEX, glslMaterial } from '../../engine/render/shader-materials.ts';

export interface ExhaustProfile {
  readonly puff: readonly number[];
  readonly puffScale: number;
  readonly opacity: number;
  readonly spacing: number;
  readonly life: number;
  readonly flame: number;
  readonly halo: number;
  readonly haloColor: number;
  readonly pulse: number;
}

// Purely client-side exhaust: no physics, hitboxes or network messages.
// Issue #108: per-projectile look. Trails are darker and thicker than before,
// the flame brighter, and an additive halo of constant screen size keeps the
// engine visible from afar (stronger and pulsing for the guided missile).
export const EXHAUST_PROFILES: Readonly<Record<'rocket' | 'missile', ExhaustProfile>> =
  Object.freeze({
    rocket: Object.freeze({
      puff: [0x5d605c, 0x8a897e],
      puffScale: 1.3,
      opacity: 0.5,
      spacing: 0.65,
      life: 3.2,
      flame: 1.2,
      halo: 0.024,
      haloColor: 0xffb04a,
      pulse: 0,
    }),
    missile: Object.freeze({
      puff: [0x4a4d4a, 0x7b7a70],
      puffScale: 1.6,
      opacity: 0.6,
      spacing: 0.8,
      life: 5,
      flame: 1.45,
      halo: 0.036,
      haloColor: 0xffd27a,
      pulse: 0.25,
    }),
  });

// A square RGBA image, smoothed, without mipmaps.
function rgbaTexture(scene: Scene, pixels: Uint8Array, size: number): Texture {
  const texture = RawTexture.CreateRGBATexture(
    pixels,
    size,
    size,
    scene,
    false,
    false,
    Constants.TEXTURE_BILINEAR_SAMPLINGMODE,
  );
  texture.wrapU = texture.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
  texture.hasAlpha = true;
  return texture;
}

function haloTexture(scene: Scene): Texture {
  const size = 32,
    pixels = new Uint8Array(size * size * 4);
  for (let pixelIndex = 0; pixelIndex < size * size; pixelIndex++) {
    const distanceFromCentre =
      Math.hypot(
        ((pixelIndex % size) + 0.5) / size - 0.5,
        (Math.floor(pixelIndex / size) + 0.5) / size - 0.5,
      ) * 2;
    const alpha = Math.max(0, 1 - distanceFromCentre) ** 2;
    pixels.set([255, 255, 255, Math.round(255 * alpha)], pixelIndex * 4);
  }
  return rgbaTexture(scene, pixels, size);
}

// Soft, billowy smoke sprite: a round cloud made of a few overlapping lobes
// with a deterministic ragged edge, so trails read as smoke, not as spheres.
function smokeTexture(scene: Scene): Texture {
  const size = 64,
    pixels = new Uint8Array(size * size * 4);
  const hash = (input: number): number => {
    const wave = Math.sin(input * 127.1 + 311.7) * 43758.5453;
    return wave - Math.floor(wave);
  };
  const lobes = Array.from({ length: 7 }, (_, lobeIndex) => ({
    x: (hash(lobeIndex + 1) - 0.5) * 0.5,
    y: (hash(lobeIndex + 11) - 0.5) * 0.5,
    radius: 0.3 + hash(lobeIndex + 21) * 0.2,
  }));
  for (let pixelIndex = 0; pixelIndex < size * size; pixelIndex++) {
    const x = ((pixelIndex % size) + 0.5) / size - 0.5,
      y = (Math.floor(pixelIndex / size) + 0.5) / size - 0.5;
    let alpha = 0;
    for (const lobe of lobes)
      alpha = Math.max(alpha, 1 - Math.hypot(x - lobe.x, y - lobe.y) / lobe.radius);
    alpha = Math.max(0, Math.min(1, alpha * 1.2));
    alpha = alpha * alpha * (3 - 2 * alpha) * Math.max(0, 1 - Math.hypot(x, y) * 1.9);
    pixels.set([255, 255, 255, Math.round(255 * alpha)], pixelIndex * 4);
  }
  return rgbaTexture(scene, pixels, size);
}

export type ExhaustWeapon = keyof typeof EXHAUST_PROFILES;
interface ExhaustEmitter {
  flame: Mesh;
  core: Mesh;
  halo: Mesh;
  profile: ExhaustProfile;
  previous: Vector3 | null;
  carry: number;
}
interface ExhaustPuff {
  position: Vector3;
  /** Linear colour. */
  color: Color3;
  rotation: number;
  size: number;
  alpha: number;
  age: number;
  life: number;
  opacity: number;
  scale: number;
  spin: number;
  drift: [number, number, number];
}

// A quad facing the camera, textured by `map` and tinted by `tint` (or each instance's colour).
function spriteMaterial(scene: Scene, name: string, defines: string[], additive: boolean) {
  return glslMaterial(scene, name, {
    vertex: BILLBOARD_VERTEX,
    fragment: `precision highp float;
uniform sampler2D map;
uniform vec4 tint;
varying vec2 vUV;
varying vec4 vColor;
void main(void) {
  gl_FragColor = texture2D(map, vUV) * vColor * tint;
  #include<logDepthFragment>
}`,
    attributes: ['position', 'uv'],
    uniforms: ['view', 'tint'],
    samplers: ['map'],
    defines,
    transparent: true,
    additive,
    depthWrite: false,
    doubleSided: true,
  });
}

export class MissileExhaust {
  scene: Scene;
  maxPuffs: number;
  puffs: ExhaustPuff[];
  emitters: Map<string, ExhaustEmitter>;
  /** Every puff, one thin instance each (`matrices`, `colors`). */
  smoke: Mesh;
  matrices: Float32Array;
  colors: Float32Array;
  /** Hidden shapes the emitters copy. */
  flameTemplate: Mesh;
  coreTemplate: Mesh;
  haloTemplate: Mesh;
  haloMap: Texture;
  haloMaterials: Map<ExhaustProfile, ShaderMaterial>;

  constructor(scene: Scene, maxPuffs = 900) {
    this.scene = scene;
    this.maxPuffs = maxPuffs;
    this.puffs = [];
    this.emitters = new Map();
    this.smoke = facingPlane('missile-smoke', scene, 1, 1);
    const smokeMaterial = spriteMaterial(scene, 'missile-smoke', ['ROTATED'], false);
    smokeMaterial.setTexture('map', smokeTexture(scene));
    smokeMaterial.setColor4('tint', new Color4(1, 1, 1, 1));
    this.smoke.material = smokeMaterial;
    this.matrices = new Float32Array(maxPuffs * 16);
    this.colors = new Float32Array(maxPuffs * 4);
    this.smoke.thinInstanceSetBuffer('matrix', this.matrices, 16, false);
    this.smoke.thinInstanceSetBuffer('color', this.colors, 4, false);
    showInstances(this.smoke, 0);
    this.smoke.alwaysSelectAsActiveMesh = true;
    nodeData(this.smoke).projectileSolid = false;
    const cone = (name: string, radius: number, height: number, color: string, opacity: number) => {
      const mesh = CreateCylinder(
        name,
        { diameterTop: 0, diameterBottom: radius * 2, height, tessellation: 7 },
        scene,
      );
      mesh.material = unlitMaterial(scene, name, {
        color,
        opacity,
        additive: true,
        depthWrite: false,
      });
      mesh.setEnabled(false);
      return mesh;
    };
    this.flameTemplate = cone('missile-flame', MAP.metres(0.13), MAP.metres(0.65), '#ffa333', 0.94);
    this.coreTemplate = cone('missile-core', MAP.metres(0.07), MAP.metres(0.38), '#ffffff', 1);
    this.haloTemplate = facingPlane('missile-halo', scene, 1, 1);
    this.haloTemplate.setEnabled(false);
    this.haloMap = haloTexture(scene);
    this.haloMaterials = new Map();
  }
  haloMaterial(profile: ExhaustProfile): ShaderMaterial {
    let material = this.haloMaterials.get(profile);
    if (!material) {
      material = spriteMaterial(this.scene, 'missile-halo', ['SCREEN_SIZE'], true);
      material.setTexture('map', this.haloMap);
      material.setColor4('tint', linearColor(profile.haloColor).toColor4(0.9));
      this.haloMaterials.set(profile, material);
    }
    return material;
  }
  attach(id: string, model: TransformNode, weapon: string = 'rocket'): void {
    const profile: ExhaustProfile =
      EXHAUST_PROFILES[weapon as ExhaustWeapon] || EXHAUST_PROFILES.rocket;
    const copy = (template: Mesh) => {
      const mesh = template.clone(template.name, model, true, false);
      mesh.setEnabled(true);
      nodeData(mesh).projectileSolid = false;
      return mesh;
    };
    const flame = copy(this.flameTemplate),
      core = copy(this.coreTemplate);
    for (const mesh of [flame, core]) mesh.rotation.z = Math.PI;
    flame.position.y = -MAP.metres(0.56) * profile.flame;
    core.position.y = -MAP.metres(0.53) * profile.flame;
    const halo = copy(this.haloTemplate);
    halo.material = this.haloMaterial(profile);
    halo.scaling.setAll(profile.halo);
    halo.position.y = -MAP.metres(0.6) * profile.flame;
    halo.alphaIndex = 6;
    halo.alwaysSelectAsActiveMesh = true;
    this.emitters.set(id, { flame, core, halo, profile, previous: null, carry: 0 });
  }
  detach(id: string): void {
    this.emitters.delete(id);
  }
  puff(position: Vector3, seed: number, profile: ExhaustProfile = EXHAUST_PROFILES.rocket): void {
    if (this.puffs.length >= this.maxPuffs) this.puffs.shift();
    const rand = (input: number): number => {
      const wave = Math.sin((seed + 1) * 12.9898 + input * 78.233) * 43758.5453;
      return wave - Math.floor(wave);
    };
    const spread = MAP.metres(0.07);
    this.puffs.push({
      position: new Vector3(
        position.x + (rand(2) - 0.5) * spread,
        position.y,
        position.z + (rand(3) - 0.5) * spread,
      ),
      color: linearColor(profile.puff[seed % 4 === 0 ? 1 : 0]),
      rotation: rand(1) * Math.PI * 2,
      size: 1,
      alpha: 0,
      age: 0,
      life: profile.life * (0.9 + (seed % 5) * 0.05),
      opacity: profile.opacity,
      scale: profile.puffScale,
      spin: (rand(4) - 0.5) * 0.9,
      drift: [
        (rand(5) - 0.5) * MAP.metres(0.5),
        MAP.metres(0.1 + rand(6) * 0.2),
        (rand(7) - 0.5) * MAP.metres(0.5),
      ],
    });
  }
  update(deltaSeconds: number, active: ReadonlyMap<string, Vector3>): void {
    const step = Math.min(0.1, Math.max(0, deltaSeconds));
    for (let puffIndex = this.puffs.length - 1; puffIndex >= 0; puffIndex--) {
      const puff = this.puffs[puffIndex];
      puff.age += step;
      const ageFraction = puff.age / puff.life;
      if (ageFraction >= 1) this.puffs.splice(puffIndex, 1);
      else {
        // Quick fade-in (no popping), slow fade-out; fast swell that settles.
        puff.alpha =
          puff.opacity * Math.min(1, ageFraction / 0.06) * (1 - ageFraction * ageFraction);
        puff.rotation += puff.spin * step;
        puff.size = MAP.metres(0.42) * puff.scale * (0.8 + 4 * (1 - (1 - ageFraction) ** 2));
        puff.position.x += puff.drift[0] * step;
        puff.position.y += puff.drift[1] * step;
        puff.position.z += puff.drift[2] * step;
      }
    }
    for (const [id, emitter] of this.emitters) {
      const position = active.get(id);
      if (!position) continue;
      const { flame, core, halo, profile } = emitter;
      const now = performance.now();
      const flicker = 0.88 + 0.12 * Math.sin(now * 0.045 + id.length);
      flame.scaling.set(profile.flame, flicker * profile.flame, profile.flame);
      core.scaling.set(0.9 * profile.flame, flicker * profile.flame, 0.9 * profile.flame);
      halo.scaling.setAll(profile.halo * (1 + profile.pulse * Math.sin(now * 0.012)) * flicker);
      if (!emitter.previous) {
        emitter.previous = position.clone();
        this.puff(position, this.puffs.length, profile);
        continue;
      }
      const distance = Vector3.Distance(emitter.previous, position);
      // Prevent a network correction from painting a giant smoke line.
      if (distance > MAP.metres(40)) {
        emitter.previous.copyFrom(position);
        emitter.carry = 0;
        continue;
      }
      const spacing = MAP.metres(profile.spacing);
      const count = Math.min(8, Math.floor((distance + emitter.carry) / spacing));
      for (let puffIndex = 1; puffIndex <= count; puffIndex++) {
        const fraction = Math.min(
          1,
          (puffIndex * spacing - emitter.carry) / Math.max(distance, 1e-9),
        );
        this.puff(
          Vector3.Lerp(emitter.previous, position, fraction),
          this.puffs.length + puffIndex,
          profile,
        );
      }
      emitter.carry = (distance + emitter.carry) % spacing;
      emitter.previous.copyFrom(position);
    }
    this.flush();
  }
  /** Uploads the puffs: centre, size and turn in the matrix, colour and opacity per instance. */
  flush(): void {
    this.puffs.forEach((puff, puffIndex) => {
      const matrix = puffIndex * 16;
      this.matrices.fill(0, matrix, matrix + 16);
      this.matrices[matrix] = Math.cos(puff.rotation) * puff.size;
      this.matrices[matrix + 1] = Math.sin(puff.rotation) * puff.size;
      this.matrices[matrix + 5] = puff.size;
      this.matrices[matrix + 10] = puff.size;
      this.matrices.set([puff.position.x, puff.position.y, puff.position.z, 1], matrix + 12);
      this.colors.set([puff.color.r, puff.color.g, puff.color.b, puff.alpha], puffIndex * 4);
    });
    showInstances(this.smoke, this.puffs.length);
    this.smoke.thinInstanceBufferUpdated('matrix');
    this.smoke.thinInstanceBufferUpdated('color');
  }
}
