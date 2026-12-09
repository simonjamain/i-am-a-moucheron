import {
  officeLamps,
  addOfficeLights,
  lightRoom,
  bakeOfficeShadows,
  LAMP_LOOK,
} from './office-lights.view.ts';
import { activeLayout, layoutPieces, pieceBounds, LAYOUT_ROOM } from './office-layouts.rules.ts';
import { addOfficeProps } from './office-pack.view.ts';
import { ROD } from './office-props.rules.ts';
import { DecorCollision, solidTriangles } from './office-collision.physics.ts';
import { MODEL_DATA } from './office-pack.data.ts';
import type * as THREE from 'three/webgpu';
import type { Havok } from '../../engine/physics/havok.ts';
import type { Primitives } from '../../engine/render/primitives.ts';

/** Mesh builders from createPrimitives. */
type StationGraphics = Pick<Primitives, 'box' | 'cylinder'>;
import type { Three } from '../../common/types.ts';
/** A layout box collider; `decor` marks a pack prop's box (rays use its triangles). */
export type OfficeCollider = THREE.Box3 & { decor?: boolean };
// Draws the active layout (see office-layouts.rules.ts): floor, blocking-out volumes, the
// office pack models (walls, door, vents, bin, furniture and objects) and the
// mouse holes. Everything goes into one group so a room's plan can be replaced
// (`dispose`) without touching the rest of the scene. Colliders are exactly the
// layout solids: drawn primitives, or the hitboxes of the models.
const SKIRTING = 0.017;
export function createOffice(THREE: Three, scene: THREE.Scene, { box, cylinder }: StationGraphics) {
  const layout = activeLayout();
  const root = new THREE.Group();
  scene.add(root);
  const colliders: OfficeCollider[] = [],
    solidObjects: THREE.Mesh[] = [];
  const register = (mesh: THREE.Mesh) => {
    mesh.updateWorldMatrix(true, true);
    colliders.push(new THREE.Box3().setFromObject(mesh));
    solidObjects.push(mesh);
    return mesh;
  };
  // Sky and sun belong to the scene (set for this plan); lamps belong to the plan.
  const lamps = officeLamps(layout.props);
  lightRoom(
    THREE,
    scene,
    lamps.some((lamp) => lamp.kind === 'fan'),
  );
  addOfficeLights(THREE, lamps, root);
  for (const piece of layoutPieces(layout)) {
    if (piece.visible === false) {
      const bounds = pieceBounds(piece);
      const box: OfficeCollider = new THREE.Box3(
        new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.min.z),
        new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.max.z),
      );
      // Box of a pack prop: rays use the prop's triangles instead (office.decor).
      if (piece.decor) box.decor = true;
      colliders.push(box);
      continue;
    }
    let mesh;
    if (piece.shape === 'cyl')
      mesh = cylinder(
        piece.x,
        piece.y,
        piece.z,
        piece.radiusTop ?? piece.width,
        piece.width,
        piece.height,
        piece.color,
        root,
      );
    else
      mesh = box(
        piece.x,
        piece.y,
        piece.z,
        piece.width,
        piece.height,
        piece.depth,
        piece.color,
        root,
      );
    if (piece.grid) {
      // Finely divided desk top, so ground shadows and bending stay smooth.
      mesh.geometry.dispose();
      mesh.geometry = new THREE.BoxGeometry(piece.width, piece.height, piece.depth, ...piece.grid);
    }
    if (piece.solid) register(mesh);
    else mesh.castShadow = false;
  }
  // Pack models are instanced per model: their colliders are the layout solids above.
  addOfficeProps(THREE, layout.props, root);
  // Hanging models: a thin rod from their hanging point up into the clouds.
  for (const prop of layout.props)
    if (prop.model === 'Ceiling_Fan')
      cylinder(
        prop.x,
        prop.y + ROD / 2,
        prop.z,
        0.008,
        0.008,
        ROD,
        LAMP_LOOK.rod,
        root,
      ).userData.projectileSolid = false;
  // Mouse holes: dark arches on the skirting board, at the foot of the wall.
  const arch = new THREE.Shape();
  arch.moveTo(-0.075, 0);
  arch.lineTo(-0.075, 0.045);
  arch.absarc(0, 0.045, 0.075, Math.PI, 0, true);
  arch.lineTo(0.075, 0);
  arch.closePath();
  const holeGeometry = new THREE.ShapeGeometry(arch, 12);
  const holeMaterial = new THREE.MeshBasicMaterial({ color: '#14231e' });
  const { x: halfWidth, z: halfDepth } = LAYOUT_ROOM;
  for (const [x, , z] of layout.portals.ground) {
    const hole = new THREE.Mesh(holeGeometry, holeMaterial);
    hole.name = 'mouse-hole';
    hole.userData.projectileSolid = false;
    const face = SKIRTING + 0.001;
    if (Math.abs(x) > halfWidth - 0.2) {
      hole.position.set(Math.sign(x) * (halfWidth - face), 0, z);
      hole.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
    } else hole.position.set(x, 0, -halfDepth + face);
    root.add(hole);
  }
  // Triangle colliders of the props, in a rigid world of the decor
  // (office-collision.physics.ts), built once the physics engine is loaded. Used by the debug view for
  // now: the box colliders above remain the game's solids.
  let decor: DecorCollision | null = null,
    decorWire: Float32Array[] = [];
  return {
    layout,
    root,
    colliders,
    get decor() {
      return decor;
    },
    get decorWire() {
      return decorWire;
    },
    buildDecor(havok: Havok | null | undefined) {
      if (decor || !havok) return decor;
      decor = new DecorCollision(havok, MODEL_DATA, layout.props);
      decorWire = decor.solids.map((solid) => solidTriangles(MODEL_DATA, solid));
      return decor;
    },
    solidObjects,
    // Renders the lamps' shadows once, with the room alone (see office-lights.view.ts).
    bakeShadows: (renderer: THREE.WebGPURenderer | null | undefined) =>
      bakeOfficeShadows(THREE, renderer, root),
    // Removes the room from the scene. Pack geometries are shared: keep them.
    dispose() {
      decor?.dispose();
      decor = null;
      scene.remove(root);
      root.traverse((part) => {
        if ((part as THREE.Light).isLight) (part as THREE.Light).dispose();
        else if ((part as THREE.InstancedMesh).isInstancedMesh)
          (part as THREE.InstancedMesh).dispose();
        else (part as THREE.Mesh).geometry?.dispose();
      });
    },
  };
}
