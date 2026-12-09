import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { officeLamps, addOfficeLights, lightRoom, LAMP_LOOK } from './office-lights.view.ts';
import { activeLayout, layoutPieces, pieceBounds, LAYOUT_ROOM } from './office-layouts.rules.ts';
import { addOfficeProps } from './office-pack.view.ts';
import { ROD } from './office-props.rules.ts';
import { DecorCollision, solidTriangles } from './office-collision.physics.ts';
import { MODEL_DATA } from './office-pack.data.ts';
import type { Havok } from '../../engine/physics/havok.ts';
import type { Primitives } from '../../engine/render/primitives.ts';

/** Mesh builders from createPrimitives. */
type StationGraphics = Pick<Primitives, 'box' | 'cylinder'>;
import type { Collider } from '../../engine/physics/oriented-collider.ts';
import { boundsOf } from '../../engine/physics/oriented-collider.ts';
import { meshFromArrays } from '../../engine/render/geometry.ts';
import { unlitMaterial } from '../../engine/render/materials.ts';
import { castShadow } from '../../engine/render/shadows.ts';
import { nodeData, worldBounds } from '../../engine/render/scene-nodes.ts';
/** A layout box collider; `decor` marks a pack prop's box (rays use its triangles). */
export type OfficeCollider = Collider & { decor?: boolean };
// Draws the active layout (see office-layouts.rules.ts): floor, blocking-out volumes, the
// office pack models (walls, door, vents, bin, furniture and objects) and the
// mouse holes. Everything goes into one group so a room's plan can be replaced
// (`dispose`) without touching the rest of the scene. Colliders are exactly the
// layout solids: drawn primitives, or the hitboxes of the models.
const SKIRTING = 0.017;
export function createOffice(scene: Scene, { box, cylinder }: StationGraphics) {
  const layout = activeLayout();
  const root = new TransformNode('office', scene);
  const colliders: OfficeCollider[] = [];
  // Sky and sun belong to the scene (set for this plan); lamps belong to the plan.
  const lamps = officeLamps(layout.props);
  lightRoom(
    scene,
    lamps.some((lamp) => lamp.kind === 'fan'),
  );
  for (const piece of layoutPieces(layout)) {
    if (piece.visible === false) {
      const bounds = pieceBounds(piece);
      const box: OfficeCollider = boundsOf(
        bounds.min.x,
        bounds.min.y,
        bounds.min.z,
        bounds.max.x,
        bounds.max.y,
        bounds.max.z,
      );
      // Box of a pack prop: rays use the prop's triangles instead (office.decor).
      if (piece.decor) box.decor = true;
      colliders.push(box);
      continue;
    }
    const mesh =
      piece.shape === 'cyl'
        ? cylinder(
            piece.x,
            piece.y,
            piece.z,
            piece.radiusTop ?? piece.width,
            piece.width,
            piece.height,
            piece.color,
            root,
          )
        : box(piece.x, piece.y, piece.z, piece.width, piece.height, piece.depth, piece.color, root);
    if (piece.solid) colliders.push(worldBounds(mesh));
    else castShadow(mesh, false, true);
  }
  // Pack models are instanced per model: their colliders are the layout solids above.
  addOfficeProps(scene, layout.props, root);
  // Hanging models: a thin rod from their hanging point up into the clouds.
  for (const prop of layout.props)
    if (prop.model === 'Ceiling_Fan')
      nodeData(
        cylinder(prop.x, prop.y + ROD / 2, prop.z, 0.008, 0.008, ROD, LAMP_LOOK.rod, root),
      ).projectileSolid = false;
  // Mouse holes: dark arches on the skirting board, at the foot of the wall.
  const holeTemplate = mouseHole(scene);
  const { x: halfWidth, z: halfDepth } = LAYOUT_ROOM;
  for (const [x, , z] of layout.portals.ground) {
    const hole = holeTemplate.clone('mouse-hole', root, true, false);
    hole.setEnabled(true);
    nodeData(hole).projectileSolid = false;
    const face = SKIRTING + 0.001;
    if (Math.abs(x) > halfWidth - 0.2) {
      hole.position.set(Math.sign(x) * (halfWidth - face), 0, z);
      hole.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
    } else hole.position.set(x, 0, -halfDepth + face);
  }
  // The lamps light what is drawn above: their cones draw it once into their shadow maps.
  addOfficeLights(scene, lamps, root);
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
    // Removes the room (its lamps and their shadow maps too) from the scene; shared materials
    // and templates stay.
    dispose() {
      decor?.dispose();
      decor = null;
      root.dispose(false, false);
    },
  };
}

/** The dark arch of a mouse hole (hidden template), standing on y = 0 and facing +Z. */
const mouseHoles = new WeakMap<Scene, ReturnType<typeof meshFromArrays>>();
function mouseHole(scene: Scene) {
  let template = mouseHoles.get(scene);
  if (template) return template;
  // A convex outline: the sides up to the arch's foot, then the half circle over the top.
  const outline: number[][] = [
    [-0.075, 0],
    [-0.075, 0.045],
  ];
  for (let step = 1; step < 12; step++) {
    const angle = Math.PI - (step / 12) * Math.PI;
    outline.push([0.075 * Math.cos(angle), 0.045 + 0.075 * Math.sin(angle)]);
  }
  outline.push([0.075, 0.045], [0.075, 0]);
  const indices: number[] = [];
  // The outline runs clockwise seen from the front: each fan triangle is turned around.
  for (let corner = 1; corner < outline.length - 1; corner++) indices.push(0, corner + 1, corner);
  template = meshFromArrays('mouse-hole-template', scene, {
    positions: outline.flatMap(([x, y]) => [x, y, 0]),
    normals: outline.flatMap(() => [0, 0, 1]),
    indices,
  });
  template.material = unlitMaterial(scene, 'mouse-hole', { color: '#14231e' });
  template.setEnabled(false);
  mouseHoles.set(scene, template);
  return template;
}
