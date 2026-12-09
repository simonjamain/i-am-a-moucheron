// Issue #107: readable ground pheromone trails. A soft ribbon on the floor over a
// darker underlay (contrast on light and dark floors) and chevrons that slide
// toward the bin to show the direction. Geometry helpers are pure and testable.
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import type { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { Matrix } from '@babylonjs/core/Maths/math.vector.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { Vec3Like } from '../../common/types.ts';
import { meshFromArrays } from '../../engine/render/geometry.ts';
import { type ColorValue, unlitMaterial } from '../../engine/render/materials.ts';
import { nodeData } from '../../engine/render/scene-nodes.ts';

/** Floor polyline [[x, y, z], …] (only x and z are read). */
export type TrailPoints = readonly Vec3Like[];

export interface TrailSample {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

export interface RibbonGeometry {
  positions: number[];
  uvs: number[];
  indices: number[];
}

interface TrailPath {
  points: TrailPoints;
  lengths: number[];
  total: number;
  /** One chevron per thin instance, `matrices` their buffer. */
  chevrons: Mesh;
  matrices: Float32Array;
  meshes: Mesh[];
}

export const TRAIL = Object.freeze({
  width: 0.045,
  underlay: 0.08,
  height: 0.0035,
  spacing: 0.22,
  speed: 0.18,
  chevron: 0.032,
  maxChevrons: 240,
  color: '#ff8a1f',
  draft: '#fff4d6',
  shadow: '#2b1d0c',
});

// Floor polyline [[x, y, z], …] → cumulative lengths.
export function polylineLengths(points: TrailPoints): number[] {
  const lengths = [0];
  for (let pointIndex = 1; pointIndex < points.length; pointIndex++)
    lengths.push(
      lengths[pointIndex - 1] +
        Math.hypot(
          points[pointIndex][0] - points[pointIndex - 1][0],
          points[pointIndex][2] - points[pointIndex - 1][2],
        ),
    );
  return lengths;
}

// Position and unit heading at distance d along the polyline.
export function sampleAt(
  points: TrailPoints,
  lengths: readonly number[],
  distance: number,
): TrailSample {
  const total = lengths.at(-1)!;
  const along = Math.max(0, Math.min(total, distance));
  let segment = 1;
  while (segment < lengths.length - 1 && lengths[segment] < along) segment++;
  const start = points[segment - 1],
    end = points[segment],
    span = Math.max(1e-12, lengths[segment] - lengths[segment - 1]),
    fraction = (along - lengths[segment - 1]) / span;
  const dx = (end[0] - start[0]) / span,
    dz = (end[2] - start[2]) / span;
  return {
    x: start[0] + (end[0] - start[0]) * fraction,
    z: start[2] + (end[2] - start[2]) * fraction,
    dx,
    dz,
  };
}

// Flat ribbon of the given width on the floor: two vertices per point, offset
// perpendicular to the averaged heading, with a 0→1 v coordinate across it.
export function ribbonGeometry(points: TrailPoints, width: number, y: number): RibbonGeometry {
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  const lengths = polylineLengths(points);
  for (let pointIndex = 0; pointIndex < points.length; pointIndex++) {
    const prev = points[Math.max(0, pointIndex - 1)],
      next = points[Math.min(points.length - 1, pointIndex + 1)];
    let dx = next[0] - prev[0],
      dz = next[2] - prev[2];
    const length = Math.hypot(dx, dz) || 1;
    dx /= length;
    dz /= length;
    const px = -dz * (width / 2),
      pz = dx * (width / 2);
    positions.push(
      points[pointIndex][0] + px,
      y,
      points[pointIndex][2] + pz,
      points[pointIndex][0] - px,
      y,
      points[pointIndex][2] - pz,
    );
    uvs.push(lengths[pointIndex], 0, lengths[pointIndex], 1);
    if (pointIndex) {
      const corner = (pointIndex - 1) * 2;
      indices.push(corner, corner + 1, corner + 2, corner + 1, corner + 3, corner + 2);
    }
  }
  return { positions, uvs, indices };
}

// Chevron centres for time `seconds`: evenly spaced, drifting toward the end.
export function chevronStations(
  total: number,
  seconds: number,
  spacing: number = TRAIL.spacing,
  speed: number = TRAIL.speed,
): number[] {
  if (!(total > 0)) return [];
  const phase = (((seconds * speed) % spacing) + spacing) % spacing;
  const out: number[] = [];
  for (
    let distance = phase;
    distance < total && out.length < TRAIL.maxChevrons;
    distance += spacing
  )
    out.push(distance);
  return out;
}

// Soft falloff across the ribbon (v = 0..1), opaque in the middle: white, faded by its alpha.
function softTexture(scene: Scene): Texture {
  const size = 32,
    pixels = new Uint8Array(4 * size);
  for (let row = 0; row < size; row++) {
    const across = (row + 0.5) / size,
      alpha = Math.max(0, 1 - Math.abs(across - 0.5) * 2) ** 0.6;
    pixels.set([255, 255, 255, Math.round(255 * alpha)], row * 4);
  }
  const texture = RawTexture.CreateRGBATexture(
    pixels,
    1,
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

// Arrowhead pointing +X in the floor plane (two triangles, seen from above).
function chevronTemplate(scene: Scene): Mesh {
  const size = TRAIL.chevron;
  const outline = [
    [size * 0.6, 0],
    [-size * 0.5, size * 0.5],
    [-size * 0.2, 0],
    [-size * 0.5, -size * 0.5],
  ];
  const mesh = meshFromArrays('pheromone-chevron', scene, {
    positions: outline.flatMap(([x, y]) => [x, 0, -y]),
    indices: [0, 1, 2, 0, 2, 3],
  });
  mesh.setEnabled(false);
  return mesh;
}

export class PheromoneTrails {
  scene: Scene;
  soft: Texture;
  paths: TrailPath[];
  chevron: Mesh;
  turn: Matrix;
  constructor(scene: Scene) {
    this.scene = scene;
    this.soft = softTexture(scene);
    this.paths = [];
    this.chevron = chevronTemplate(scene);
    this.turn = new Matrix();
  }
  clear(): void {
    // Each mesh owns its material; the soft texture and the chevron geometry stay shared.
    for (const path of this.paths)
      for (const mesh of path.meshes) {
        mesh.material?.dispose(false, false);
        mesh.dispose(false, false);
      }
    this.paths = [];
  }
  ribbon(points: TrailPoints, width: number, y: number, color: ColorValue, opacity: number): Mesh {
    const mesh = meshFromArrays('pheromone-ribbon', this.scene, ribbonGeometry(points, width, y));
    const material = unlitMaterial(this.scene, 'pheromone-ribbon', {
      color,
      map: this.soft,
      transparent: true,
      opacity,
      depthWrite: false,
      doubleSided: true,
    });
    material.zOffset = -2;
    material.zOffsetUnits = -2;
    mesh.material = material;
    mesh.alphaIndex = 3;
    nodeData(mesh).projectileSolid = false;
    return mesh;
  }
  set(paths: Iterable<TrailPoints>, draft = false): void {
    this.clear();
    for (const points of paths) {
      if (points.length < 2) continue;
      const lengths = polylineLengths(points);
      const total = lengths.at(-1)!;
      const shadow = this.ribbon(points, TRAIL.underlay, TRAIL.height - 0.0005, TRAIL.shadow, 0.4);
      const band = this.ribbon(
        points,
        TRAIL.width,
        TRAIL.height,
        draft ? TRAIL.draft : TRAIL.color,
        draft ? 0.75 : 0.72,
      );
      const count = Math.min(TRAIL.maxChevrons, Math.ceil(total / TRAIL.spacing) + 1);
      const chevrons = this.chevron.clone('pheromone-chevrons', null, true, false);
      chevrons.setEnabled(true);
      chevrons.material = unlitMaterial(this.scene, 'pheromone-chevrons', {
        color: draft ? TRAIL.color : '#fff4d6',
        opacity: 0.9,
        depthWrite: false,
      });
      const matrices = new Float32Array(count * 16);
      chevrons.thinInstanceSetBuffer('matrix', matrices, 16, false);
      chevrons.thinInstanceCount = 0;
      chevrons.alphaIndex = 4;
      chevrons.alwaysSelectAsActiveMesh = true;
      nodeData(chevrons).projectileSolid = false;
      this.paths.push({
        points,
        lengths,
        total,
        chevrons,
        matrices,
        meshes: [shadow, band, chevrons],
      });
    }
  }
  animate(seconds: number): void {
    for (const { points, lengths, total, chevrons, matrices } of this.paths) {
      const stations = chevronStations(total, seconds);
      const count = Math.min(stations.length, matrices.length / 16);
      for (let chevronIndex = 0; chevronIndex < count; chevronIndex++) {
        const sample = sampleAt(points, lengths, stations[chevronIndex]);
        Matrix.RotationYToRef(Math.atan2(-sample.dz, sample.dx), this.turn);
        this.turn.setTranslationFromFloats(sample.x, TRAIL.height + 0.0004, sample.z);
        this.turn.copyToArray(matrices, chevronIndex * 16);
      }
      chevrons.thinInstanceCount = count;
      chevrons.thinInstanceBufferUpdated('matrix');
    }
  }
}
