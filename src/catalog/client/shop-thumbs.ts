// Small 3D pictures of every shop item, drawn once by a private engine (its own hidden canvas)
// from the real in-game vehicle and service-station models.
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Engine } from '@babylonjs/core/Engines/engine.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { createEngine, createOverlayScene, drawFrame } from '../../engine/render/renderer.ts';
import { linearColor } from '../../engine/render/materials.ts';
import { lookAt, worldBounds } from '../../engine/render/scene-nodes.ts';
import { createVehicleModels } from './vehicle-models.ts';
import { frontOnPlusZ, stationModel } from './station-models.ts';
import { SHOP } from '../shop.ts';

export class ShopThumbnails {
  cache = new Map<string, Promise<string | null>>();
  canvas: HTMLCanvasElement;
  engine: Engine;
  scene: Scene;
  camera: TargetCamera;
  models = new Map<string, TransformNode>();
  constructor({ width = 240, height = 150 } = {}) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.engine = createEngine(this.canvas, { alpha: true, preserveDrawingBuffer: true });
    this.engine.setHardwareScalingLevel(1);
    // Display colours, no tone mapping, on a transparent background.
    this.scene = createOverlayScene(this.engine);
    this.scene.autoClear = true;
    this.scene.autoClearDepthAndStencil = true;
    this.scene.clearColor = new Color4(0, 0, 0, 0);
    this.camera = new TargetCamera('thumbnail-camera', Vector3.Zero(), this.scene);
    this.camera.fov = (32 * Math.PI) / 180;
    this.camera.fovMode = TargetCamera.FOVMODE_VERTICAL_FIXED;
    const sky = new HemisphericLight('thumbnail-sky', new Vector3(0, 1, 0), this.scene);
    sky.groundColor = linearColor(0x556655);
    sky.intensity = 1.5 / Math.PI;
    const sun = new DirectionalLight('thumbnail-sun', new Vector3(-3, -6, 2), this.scene);
    sun.diffuse = linearColor(0xfff2d6);
    sun.intensity = 2.2;
    for (const [item, make] of Object.entries(createVehicleModels(this.scene)))
      this.models.set(item, make());
    for (const [kind, item] of Object.entries(SHOP)) {
      if (item.kind !== 'placement') continue;
      this.models.set(kind, stationModel(this.scene, { kind, x: 0, y: 0, z: 0 }));
    }
    for (const model of this.models.values()) {
      model.setEnabled(false);
      model.position.setAll(0);
      model.rotationQuaternion = null;
      model.rotation.setAll(0);
      model.scaling.setAll(1);
    }
  }
  has(item: string): boolean {
    return this.models.has(item);
  }
  /** Shows only `item`'s model and frames it; true once its shaders and textures are ready. */
  private stage(item: string): boolean {
    const model = this.models.get(item)!;
    for (const other of this.models.values()) other.setEnabled(other === model);
    const { min, max } = worldBounds(model);
    const center = new Vector3((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2),
      radius = Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) / 2;
    const distance = (radius / Math.sin(this.camera.fov / 2)) * 0.72;
    // Front three-quarter view, slightly from above. Vehicles face -Z; some stations face +Z.
    this.camera.position.copyFrom(
      center.add(
        new Vector3(0.85, 0.55, frontOnPlusZ(item) ? 1 : -1).normalize().scaleInPlace(distance),
      ),
    );
    this.camera.minZ = distance / 50;
    this.camera.maxZ = distance * 4;
    lookAt(this.camera, center);
    return this.scene.isReady();
  }
  render(item: string): string | null {
    if (!this.has(item)) return null;
    this.stage(item);
    drawFrame(this.engine, () => this.scene.render());
    return this.canvas.toDataURL('image/png');
  }
  // Picture for an item: waits for its shaders and textures, then caches the result.
  picture(item: string, timeout = 4000): Promise<string | null> {
    if (!this.has(item)) return Promise.resolve(null);
    if (this.cache.has(item)) return this.cache.get(item)!;
    const started = Date.now();
    const promise = new Promise<string | null>((resolve) => {
      const attempt = () => {
        if (this.stage(item) || Date.now() - started > timeout) resolve(this.render(item));
        else setTimeout(attempt, 100);
      };
      attempt();
    });
    this.cache.set(item, promise);
    return promise;
  }
}
