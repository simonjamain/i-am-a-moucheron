// The physics debug lines (physics-debug.ts) drawn in the scene in world units, over
// everything: a lines mesh rebuilt every frame while the view is on.
import { LinesMesh } from '@babylonjs/core/Meshes/linesMesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { toWorld } from '../physics/physics-world.ts';
import type { DebugRig, DebugSink } from '../physics/physics-debug.ts';

export class PhysicsOverlay {
  readonly lines: LinesMesh;
  private positions: number[] = [];
  private colors: number[] = [];

  constructor(scene: Scene) {
    this.lines = new LinesMesh('physics-debug', scene, null, null, false, true, false);
    this.lines.isPickable = false;
    this.lines.alwaysSelectAsActiveMesh = true;
    // A later rendering group starts on a cleared depth: the lines show through the walls.
    this.lines.renderingGroupId = 1;
    this.lines.setEnabled(false);
  }

  private push: DebugSink = (from, to, color) => {
    const red = ((color >> 16) & 255) / 255,
      green = ((color >> 8) & 255) / 255,
      blue = (color & 255) / 255;
    this.positions.push(toWorld(from[0]), toWorld(from[1]), toWorld(from[2]));
    this.positions.push(toWorld(to[0]), toWorld(to[1]), toWorld(to[2]));
    this.colors.push(red, green, blue, 1, red, green, blue, 1);
  };

  /** Rebuilds the lines of this frame (or hides them when disabled). */
  update(rigs: Iterable<DebugRig>, enabled: boolean): void {
    this.lines.setEnabled(enabled);
    this.positions.length = 0;
    this.colors.length = 0;
    if (!enabled) return;
    for (const rig of rigs) rig.debugDraw(this.push);
    const data = new VertexData();
    data.positions = this.positions;
    data.colors = this.colors;
    data.indices = Array.from({ length: this.positions.length / 3 }, (_, vertex) => vertex);
    data.applyToMesh(this.lines, true);
  }
}
