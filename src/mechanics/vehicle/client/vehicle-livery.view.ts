// Issue #106: no per-player or per-vehicle colour identity. Meshy models keep
// their textures untouched; procedural models keep their original base colour,
// on a private material so dirt can still tint it.
import type * as THREE from 'three/webgpu';
import type { Three } from '../../../common/types.ts';

type InscriptionMesh = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
/** Vehicle model root; userData carries the livery bookkeeping. */
export type LiveryModel = THREE.Object3D & {
  userData: {
    preserveTexture?: boolean;
    paint?: THREE.MeshStandardMaterial;
    baseColor?: THREE.Color;
    inscriptionKey?: string;
    inscriptions?: InscriptionMesh[];
  };
};
export interface InscribedVehicle {
  type: string;
  seats: readonly { seat: string; pilot?: string | null }[];
}

export function paintVehicle(
  THREE: Three,
  model: LiveryModel,
  _sequence: unknown,
  baseColor: THREE.ColorRepresentation,
): void {
  if (model.userData.preserveTexture || model.userData.paint) return;
  const old = new THREE.Color(baseColor);
  const paint = new THREE.MeshStandardMaterial({ color: old.clone(), roughness: 0.75 });
  model.traverse((node) => {
    const mesh = node as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    if (mesh.isMesh && mesh.material?.color?.equals(old)) mesh.material = paint;
  });
  model.userData.paint = paint;
  model.userData.baseColor = old;
}
/**
 * Where a vehicle's name plates sit, on both sides of its fuselage (model units): plate width,
 * distance from the axis, height, and position along the hull for each seat (`along`), else
 * `alongOthers`. Fuselage centre 0.31 high on the fighter, 0.5 on the bomber.
 */
interface Nameplate {
  width: number;
  side: number;
  height: number;
  along: Readonly<Record<string, number>>;
  alongOthers: number;
}
const NAMEPLATE: Nameplate = { width: 0.8, side: 0.34, height: 0.3, along: {}, alongOthers: 0.2 };
const NAMEPLATES: Readonly<Partial<Record<string, Nameplate>>> = {
  bomber: { width: 1.0, side: 0.46, height: 0.42, along: { pilot: -0.4 }, alongOthers: 1.4 },
  medbomber: {
    width: 1.35,
    side: 0.665,
    height: -0.12,
    along: { pilot: -1.7, tail: 2.2, ventral: 1 },
    alongOthers: 0,
  },
  lightfighter: { ...NAMEPLATE, side: 0.405, height: -0.12 },
};

export function updateInscriptions(
  THREE: Three,
  model: LiveryModel,
  vehicle: InscribedVehicle,
  pilots: readonly { id: string; name?: string }[],
  canvasFactory: () => HTMLCanvasElement = () => document.createElement('canvas'),
): void {
  const names = vehicle.seats.map((seat) => [
    seat.seat,
    pilots.find((pilot) => pilot.id === seat.pilot)?.name || '',
  ]);
  const key = JSON.stringify(names);
  if (model.userData.inscriptionKey === key) return;
  for (const mesh of model.userData.inscriptions || []) {
    model.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.map!.dispose();
    mesh.material.dispose();
  }
  model.userData.inscriptionKey = key;
  const inscriptions: InscriptionMesh[] = (model.userData.inscriptions = []);
  const plate = (Object.hasOwn(NAMEPLATES, vehicle.type) && NAMEPLATES[vehicle.type]) || NAMEPLATE;
  for (const [seat, name] of names) {
    if (!name) continue;
    const canvas = canvasFactory();
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#182f2a';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#fff3ce';
    ctx.font = 'bold 64px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(name, 256, 87, 490);
    for (const side of [-1, 1]) {
      const texture = new THREE.CanvasTexture(canvas);
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(plate.width, 0.2),
        new THREE.MeshBasicMaterial({
          map: texture,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      mesh.rotation.y = (side * Math.PI) / 2;
      mesh.position.set(
        side * plate.side,
        plate.height,
        (Object.hasOwn(plate.along, seat) ? plate.along[seat] : undefined) ?? plate.alongOthers,
      );
      mesh.userData.projectileSolid = false;
      model.add(mesh);
      inscriptions.push(mesh);
    }
  }
}
