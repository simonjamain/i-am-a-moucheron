// Issue #107: readable ground pheromone trails. A soft ribbon on the floor over a
// darker underlay (contrast on light and dark floors) and chevrons that slide
// toward the bin to show the direction. Geometry helpers are pure and testable.
import type * as THREE from 'three/webgpu';
import type { Three, Vec3Like } from '../../common/types.ts';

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

type TrailMesh =
  | THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  | THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

interface TrailPath {
  points: TrailPoints;
  lengths: number[];
  total: number;
  chevrons: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  objects: TrailMesh[];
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

// Soft falloff across the ribbon (v = 0..1), opaque in the middle.
function softTexture(THREE: Three): THREE.DataTexture {
  const size = 32,
    pixels = new Uint8Array(4 * size);
  for (let row = 0; row < size; row++) {
    const across = (row + 0.5) / size,
      alpha = Math.max(0, 1 - Math.abs(across - 0.5) * 2) ** 0.6;
    // three.js reads alphaMap from the green channel.
    const level = Math.round(255 * alpha);
    pixels.set([level, level, level, 255], row * 4);
  }
  const texture = new THREE.DataTexture(pixels, 1, size);
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export class PheromoneTrails {
  THREE: Three;
  parent: THREE.Object3D;
  soft: THREE.DataTexture;
  paths: TrailPath[];
  chevronGeometry: THREE.ShapeGeometry;
  dummy: THREE.Object3D;
  constructor(THREE: Three, parent: THREE.Object3D) {
    this.THREE = THREE;
    this.parent = parent;
    this.soft = softTexture(THREE);
    this.paths = [];
    const shape = new THREE.Shape();
    const size = TRAIL.chevron;
    // Arrowhead pointing +X, drawn in the floor plane after rotation.
    shape.moveTo(size * 0.6, 0);
    shape.lineTo(-size * 0.5, size * 0.5);
    shape.lineTo(-size * 0.2, 0);
    shape.lineTo(-size * 0.5, -size * 0.5);
    shape.closePath();
    this.chevronGeometry = new THREE.ShapeGeometry(shape);
    this.chevronGeometry.rotateX(-Math.PI / 2);
    this.dummy = new THREE.Object3D();
  }
  clear(): void {
    for (const path of this.paths)
      for (const object of path.objects) {
        this.parent.remove(object);
        object.geometry !== this.chevronGeometry && object.geometry.dispose();
        object.material.dispose();
      }
    this.paths = [];
  }
  ribbon(
    points: TrailPoints,
    width: number,
    y: number,
    color: THREE.ColorRepresentation,
    opacity: number,
  ): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
    const THREE = this.THREE,
      { positions, uvs, indices } = ribbonGeometry(points, width, y);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color,
        alphaMap: this.soft,
        transparent: true,
        opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    mesh.renderOrder = 3;
    mesh.userData.projectileSolid = false;
    this.parent.add(mesh);
    return mesh;
  }
  set(paths: Iterable<TrailPoints>, draft = false): void {
    this.clear();
    const THREE = this.THREE;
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
      const chevrons = new THREE.InstancedMesh(
        this.chevronGeometry,
        new THREE.MeshBasicMaterial({
          color: draft ? TRAIL.color : '#fff4d6',
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
        }),
        count,
      );
      chevrons.renderOrder = 4;
      chevrons.frustumCulled = false;
      chevrons.userData.projectileSolid = false;
      this.parent.add(chevrons);
      this.paths.push({ points, lengths, total, chevrons, objects: [shadow, band, chevrons] });
    }
  }
  animate(seconds: number): void {
    for (const { points, lengths, total, chevrons } of this.paths) {
      const stations = chevronStations(total, seconds);
      chevrons.count = Math.min(stations.length, chevrons.instanceMatrix.count);
      for (let chevronIndex = 0; chevronIndex < chevrons.count; chevronIndex++) {
        const sample = sampleAt(points, lengths, stations[chevronIndex]);
        this.dummy.position.set(sample.x, TRAIL.height + 0.0004, sample.z);
        this.dummy.rotation.set(0, Math.atan2(-sample.dz, sample.dx), 0);
        this.dummy.updateMatrix();
        chevrons.setMatrixAt(chevronIndex, this.dummy.matrix);
      }
      chevrons.instanceMatrix.needsUpdate = true;
    }
  }
}
