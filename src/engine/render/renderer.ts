import type * as THREE from 'three/webgpu';
import { applyShadowPreset } from './shadow-settings.ts';
import type { Three } from '../../common/types.ts';

interface SoftwareFace {
  dot?: [number, number];
  points?: [number, number][];
  distance: number;
  color: string;
  alpha: number;
}

type SoftwareMesh = THREE.Mesh<
  THREE.BufferGeometry,
  THREE.MeshBasicMaterial | THREE.MeshBasicMaterial[]
>;

/** True for a GPU renderer (WebGPU, or its WebGL 2 backend); false for the 2D software stand-in. */
export const isGpuRenderer = (renderer: unknown): boolean =>
  (renderer as { isWebGPURenderer?: boolean } | null | undefined)?.isWebGPURenderer === true;

export async function createRenderer(
  THREE: Three,
  canvas: HTMLCanvasElement,
): Promise<THREE.WebGPURenderer> {
  // A lightweight software renderer keeps the prototype playable without WebGL.
  class SoftwareRenderer {
    ctx: CanvasRenderingContext2D | null;
    shadowMap: { enabled?: boolean; type?: number };
    ratio: number;
    last: number;
    constructor(canvas: HTMLCanvasElement) {
      this.ctx = canvas.getContext('2d');
      this.shadowMap = {};
      this.ratio = 1;
      this.last = 0;
    }
    setPixelRatio(ratio: number): void {
      this.ratio = Math.min(1, ratio);
    }
    setSize(width: number, height: number): void {
      canvas.width = width * this.ratio;
      canvas.height = height * this.ratio;
    }
    render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
      if (performance.now() - this.last < 40) return;
      this.last = performance.now();
      const ctx = this.ctx;
      if (!ctx) return;
      const width = canvas.width,
        height = canvas.height;
      ctx.fillStyle = (scene.background as THREE.Color | null)?.getStyle() || '#829f91';
      ctx.fillRect(0, 0, width, height);
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      const view = camera.matrixWorldInverse,
        projection = camera.projectionMatrix,
        faces: SoftwareFace[] = [],
        near = Math.max(0.000001, camera.near),
        light = new THREE.Vector3(-0.4, 0.85, 0.3).normalize();
      scene.traverseVisible((object) => {
        const mesh = object as SoftwareMesh;
        if (mesh.userData.softwareTrail) {
          const positions = mesh.geometry.attributes.position;
          const point = new THREE.Vector3();
          for (let vertexIndex = 0; vertexIndex < positions.count; vertexIndex += 15) {
            point
              .fromBufferAttribute(positions, vertexIndex)
              .applyMatrix4(mesh.matrixWorld)
              .applyMatrix4(view);
            const distance = -point.z;
            if (distance < near) continue;
            point.applyMatrix4(projection);
            if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1) continue;
            faces.push({
              dot: [(point.x * 0.5 + 0.5) * width, (-point.y * 0.5 + 0.5) * height],
              distance,
              color: (mesh.material as THREE.MeshBasicMaterial).color.getStyle(),
              alpha: 0.52,
            });
          }
          return;
        }
        if (!mesh.isMesh || !mesh.geometry?.attributes.position) return;
        const vertexPositions = mesh.geometry.attributes.position,
          indices = mesh.geometry.index,
          world = mesh.matrixWorld,
          modelView = new THREE.Matrix4().multiplyMatrices(view, world),
          count = indices ? indices.count : vertexPositions.count;
        for (let vertexIndex = 0; vertexIndex < count; vertexIndex += 3) {
          const corners: THREE.Vector3[] = [];
          for (let cornerIndex = 0; cornerIndex < 3; cornerIndex++)
            corners.push(
              new THREE.Vector3()
                .fromBufferAttribute(
                  vertexPositions,
                  indices ? indices.getX(vertexIndex + cornerIndex) : vertexIndex + cornerIndex,
                )
                .applyMatrix4(modelView),
            );
          if (corners.every((corner) => corner.z > -near)) continue;
          const faceNormal = new THREE.Vector3()
            .subVectors(corners[1], corners[0])
            .cross(new THREE.Vector3().subVectors(corners[2], corners[0]));
          if (faceNormal.dot(corners[0]) >= 0) continue;
          let polygon: THREE.Vector3[] = [];
          for (let cornerIndex = 0; cornerIndex < 3; cornerIndex++) {
            const corner = corners[cornerIndex],
              next = corners[(cornerIndex + 1) % 3],
              cornerInside = corner.z < -near,
              nextInside = next.z < -near;
            if (cornerInside) polygon.push(corner);
            if (cornerInside !== nextInside)
              polygon.push(corner.clone().lerp(next, (-near - corner.z) / (next.z - corner.z)));
          }
          if (polygon.length < 3) continue;
          const normal = faceNormal.normalize().transformDirection(camera.matrixWorld),
            brightness = 0.45 + Math.max(0, normal.dot(light)) * 0.65;
          const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
          const shade = material.color.clone().multiplyScalar(brightness);
          // Near-plane-clipped furniture may straddle the camera in a giant room.
          // Sort its visible polygon, not vertices behind the camera.
          const distance = -polygon.reduce((sum, corner) => sum + corner.z, 0) / polygon.length;
          shade.lerp(new THREE.Color('#829f91'), Math.min(0.7, distance / 400));
          const points = polygon
            .map((corner) => corner.clone().applyMatrix4(projection))
            .map((corner): [number, number] => [
              (corner.x * 0.5 + 0.5) * width,
              (-corner.y * 0.5 + 0.5) * height,
            ]);
          if (
            points.every((point) => point[0] < 0) ||
            points.every((point) => point[0] > width) ||
            points.every((point) => point[1] < 0) ||
            points.every((point) => point[1] > height)
          )
            continue;
          faces.push({
            points,
            distance,
            color: shade.getStyle(),
            alpha: material.transparent ? material.opacity : 1,
          });
        }
      });
      faces.sort((first, second) => second.distance - first.distance);
      for (const face of faces) {
        if (face.dot) {
          ctx.fillStyle = face.color;
          ctx.globalAlpha = face.alpha;
          ctx.fillRect(face.dot[0], face.dot[1], 2, 2);
          continue;
        }
        ctx.beginPath();
        face.points!.forEach((point, pointIndex) =>
          pointIndex ? ctx.lineTo(...point) : ctx.moveTo(...point),
        );
        ctx.closePath();
        ctx.fillStyle = face.color;
        ctx.globalAlpha = face.alpha;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
  let renderer: THREE.WebGPURenderer;
  try {
    // WebGPU where the browser has it, else the same renderer's WebGL 2 backend.
    renderer = new THREE.WebGPURenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
    await renderer.init();
  } catch (error) {
    // Duck-typed stand-in: callers only use the subset SoftwareRenderer implements.
    renderer = new SoftwareRenderer(canvas) as unknown as THREE.WebGPURenderer;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.setSize(innerWidth, innerHeight);
  applyShadowPreset(THREE, renderer, null);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  return renderer;
}
