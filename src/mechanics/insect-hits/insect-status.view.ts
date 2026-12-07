import type * as THREE from 'three/webgpu';
import { enemySizeFactor } from '../../catalog/species.ts';
import type { Three } from '../../common/types.ts';

type BasicMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
export interface WoundState {
  fraction: number;
  visible: boolean;
  smoke: boolean;
  flames: boolean;
}
interface StatusItem {
  root: THREE.Group;
  bar: THREE.Group;
  back: BasicMesh;
  fill: BasicMesh;
  smoke: BasicMesh[];
  flames: BasicMesh[];
}
type InsectId = string | number;

// Presentation only: these meshes never enter the projectile collision surface.
export function insectScale(type: string, base: number, size = 1): number {
  return base * size * enemySizeFactor(type);
}
export function woundState(health: number, maximum: number): WoundState {
  const fraction = Math.max(0, Math.min(1, health / Math.max(1, maximum)));
  return {
    fraction,
    visible: fraction > 0 && fraction < 1,
    smoke: fraction > 0 && fraction < 1,
    flames: fraction > 0 && fraction <= 0.3,
  };
}
export class InsectStatus {
  THREE: Three;
  scene: THREE.Object3D;
  scale: number;
  items: Map<InsectId, StatusItem>;
  geometry: THREE.PlaneGeometry;
  smokeGeometry: THREE.CircleGeometry;
  flameGeometry: THREE.CircleGeometry;
  constructor(THREE: Three, scene: THREE.Object3D, { scale = 1 }: { scale?: number } = {}) {
    this.THREE = THREE;
    this.scene = scene;
    this.scale = scale;
    this.items = new Map();
    this.geometry = new THREE.PlaneGeometry(1, 1);
    this.smokeGeometry = new THREE.CircleGeometry(0.5, 8);
    this.flameGeometry = new THREE.CircleGeometry(0.5, 3);
    this.flameGeometry.rotateZ(Math.PI / 2);
  }
  create(id: InsectId): StatusItem {
    const THREE = this.THREE,
      root = new THREE.Group(),
      bar = new THREE.Group();
    root.add(bar);
    const make = (color: string, opacity = 1): BasicMesh => {
      const mesh: BasicMesh = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(
        this.geometry,
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      mesh.userData.projectileSolid = false;
      return mesh;
    };
    const back = make('#18241b', 0.9),
      fill = make('#9ddd64');
    bar.add(back, fill);
    fill.position.z = 0.001;
    const smoke = Array.from({ length: 3 }, () => {
      const puff = make('#536160', 0.5);
      puff.geometry = this.smokeGeometry;
      root.add(puff);
      return puff;
    });
    const flames = Array.from({ length: 2 }, (_, flameIndex) => {
      const flame = make(flameIndex ? '#fff2a4' : '#ff883e', 0.8);
      flame.geometry = this.flameGeometry;
      root.add(flame);
      return flame;
    });
    const item = { root, bar, back, fill, smoke, flames };
    this.items.set(id, item);
    this.scene.add(root);
    return item;
  }
  update(
    id: InsectId,
    model: THREE.Object3D,
    health: number,
    maximum: number,
    camera: THREE.Camera,
    time = 0,
    size = 1,
  ): void {
    const state = woundState(health, maximum);
    if (!state.visible) {
      this.remove(id);
      return;
    }
    const item = this.items.get(id) || this.create(id),
      unit = this.scale * size;
    item.root.position.copy(model.position);
    item.root.quaternion.copy(camera.quaternion);
    const distance = camera.position.distanceTo(model.position),
      width = Math.max(1.4 * unit, Math.min(5 * unit, distance * 0.018));
    item.bar.position.set(0, 1.6 * unit, 0);
    item.back.scale.set(width, width * 0.13, 1);
    item.fill.scale.set(width * state.fraction, width * 0.09, 1);
    item.fill.position.x = (-width * (1 - state.fraction)) / 2;
    item.fill.material.color.set(state.flames ? '#ef6845' : '#c8df62');
    for (const [puffIndex, puff] of item.smoke.entries()) {
      const age = (time * 0.6 + puffIndex / 3) % 1;
      puff.position.set(
        Math.sin(puffIndex * 2.4 + time) * unit * 0.22,
        unit * (0.4 + age * 1.1),
        0,
      );
      puff.scale.setScalar(unit * (0.3 + age * 0.5));
      puff.material.opacity = (1 - age) * (0.25 + 0.35 * (1 - state.fraction));
    }
    for (const [flameIndex, flame] of item.flames.entries()) {
      flame.visible = state.flames;
      flame.position.set((flameIndex - 0.5) * unit * 0.25, unit * 0.5, unit * 0.05);
      flame.scale.set(unit * 0.35, unit * (0.6 + 0.15 * Math.sin(time * 20 + flameIndex)), 1);
      flame.rotation.z = Math.sin(time * 13 + flameIndex) * 0.15;
    }
  }
  keep(ids: Set<InsectId>): void {
    for (const item of this.items.keys()) if (!ids.has(item)) this.remove(item);
  }
  remove(id: InsectId): void {
    const item = this.items.get(id);
    if (!item) return;
    this.scene.remove(item.root);
    item.root.traverse((node) => (node as Partial<BasicMesh>).material?.dispose());
    this.items.delete(id);
  }
  clear(): void {
    for (const item of this.items.keys()) this.remove(item);
  }
  dispose(): void {
    this.clear();
    this.geometry.dispose();
    this.smokeGeometry.dispose();
    this.flameGeometry.dispose();
  }
}
