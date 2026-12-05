// Small 3D pictures of every shop item, drawn once by a private renderer from
// the real in-game vehicle and service-station models.
import { createGraphics } from '../../engine/render/graphics.ts';
import { makeFixedDca } from '../../defenses/client/fixed-dca-model.ts';
import { makeBed } from './bed-model.ts';
import { makeServiceStation } from './station-model.ts';
import type * as THREE from 'three/webgpu';
import type { Graphics } from '../../engine/render/graphics.ts';
import type { FixedDcaModelKind } from '../../defenses/client/fixed-dca-model.ts';
import type { Three } from '../../common/types.ts';

type InstallationKind = 'bed' | 'refuel' | 'radar' | FixedDcaModelKind;

const VEHICLE_MODELS: Readonly<Record<string, keyof Graphics>> = {
  fighter: 'makePlane',
  bomber: 'makeBomber',
  lightfighter: 'makeLightFighter',
  medbomber: 'makeMediumBomber',
  interceptor: 'makeStuka',
  spitfire: 'makeSpitfire',
  helicopter: 'makeHelicopter',
  flaktruck: 'makeFlakTruck',
  tank: 'makeTank',
  castor: 'makeCastor',
  flyingcastor: 'makeFlyingCastor',
};

function installation(THREE: Three, kind: InstallationKind): THREE.Group {
  if (kind === 'radar' || kind === 'refuel') return makeServiceStation(THREE, kind);
  if (kind === 'bed') return makeBed(THREE);
  return makeFixedDca(THREE, { kind });
}

export class ShopThumbnails {
  THREE: Three;
  cache: Map<string, Promise<string | null>>;
  scene: THREE.Scene;
  renderer: THREE.WebGPURenderer;
  started: Promise<void>;
  camera: THREE.PerspectiveCamera;
  models: Map<string, THREE.Object3D>;
  constructor(THREE: Three, { width = 240, height = 150 } = {}) {
    this.THREE = THREE;
    this.cache = new Map();
    this.scene = new THREE.Scene();
    this.renderer = new THREE.WebGPURenderer({ alpha: true, antialias: true });
    // WebGPU needs an asynchronous start before the first picture.
    this.started = Promise.resolve(this.renderer.init?.()).then(() => {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(width, height);
    });
    this.camera = new THREE.PerspectiveCamera(32, width / height, 0.01, 200);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x556655, 1.5));
    const sun = new THREE.DirectionalLight(0xfff2d6, 2.2);
    sun.position.set(3, 6, -2);
    this.scene.add(sun);
    const graphics = createGraphics(THREE, this.scene);
    this.models = new Map();
    for (const [item, make] of Object.entries(VEHICLE_MODELS))
      this.models.set(item, (graphics[make] as () => THREE.Object3D)());
    for (const kind of ['bed', 'refuel', 'radar', 'dca', 'dcaRapid', 'dcaHeavy'] as const) {
      const model = installation(THREE, kind);
      this.scene.add(model);
      this.models.set(kind, model);
    }
    for (const model of this.models.values()) {
      model.visible = false;
      model.position.set(0, 0, 0);
      model.quaternion.identity();
      model.scale.setScalar(1);
    }
  }
  has(item: string): boolean {
    return this.models.has(item);
  }
  // True once every texture used by the item's model has finished decoding.
  ready(item: string): boolean {
    let ok = true;
    this.models.get(item)?.traverse((part) => {
      const map = (part as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material
        ?.map as { image?: { complete?: boolean } } | null | undefined;
      // A texture has no image until its file is loaded and decoded.
      if (map && (!map.image || map.image.complete === false)) ok = false;
    });
    return ok;
  }
  render(item: string): string | null {
    const THREE = this.THREE,
      model = this.models.get(item);
    if (!model) return null;
    for (const other of this.models.values()) other.visible = other === model;
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model),
      center = box.getCenter(new THREE.Vector3()),
      radius = box.getSize(new THREE.Vector3()).length() / 2;
    const distance = (radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2))) * 0.72;
    // Front three-quarter view, slightly from above. Vehicles face -Z;
    // the supplied service stations have their front on +Z.
    this.camera.position
      .copy(center)
      .addScaledVector(
        new THREE.Vector3(0.85, 0.55, item === 'radar' || item === 'refuel' ? 1 : -1).normalize(),
        distance,
      );
    this.camera.near = distance / 50;
    this.camera.far = distance * 4;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(center);
    this.renderer.render(this.scene, this.camera);
    // A WebGPU canvas is read in the task that drew it: copy it to a 2D canvas.
    const canvas = this.renderer.domElement;
    if (typeof document === 'undefined' || !canvas.width) return canvas.toDataURL('image/png');
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    copy.getContext('2d')!.drawImage(canvas, 0, 0);
    return copy.toDataURL('image/png');
  }
  // Picture for an item: waits for its textures, then caches the result.
  picture(item: string, timeout = 4000): Promise<string | null> {
    if (!this.has(item)) return Promise.resolve(null);
    if (this.cache.has(item)) return this.cache.get(item)!;
    const started = Date.now();
    const promise = new Promise<string | null>((resolve) => {
      const attempt = () => {
        if (this.ready(item) || Date.now() - started > timeout) {
          // One extra frame so the freshly decoded atlas is uploaded to the GPU.
          this.started.then(() => requestAnimationFrame(() => resolve(this.render(item))));
        } else setTimeout(attempt, 100);
      };
      attempt();
    });
    this.cache.set(item, promise);
    return promise;
  }
}
