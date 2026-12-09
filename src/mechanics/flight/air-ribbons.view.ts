// Ribbons of air (docs/air-ribbons.md): white strips that leave the wings and stay in
// the air where they were drawn. In normal flight they are absent; approaching the
// stall they appear at the tips and over the wings, and in the stall they tear away
// from the wing in turbulent, widening streamers. Nothing is drawn on the screen: the
// ribbons belong to the world and everybody sees them on every aircraft. One geometry
// and one draw call hold every ribbon; the points are emitted in the world and age
// where they were left (like src/mechanics/durability/engine-smoke.view.ts).
import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { AIRCRAFT_GEOMETRY } from './aircraft-geometry.data.ts';
import { MAP } from '../../common/scale.ts';
import { nodeData, orientationOf, toWorld } from '../../engine/render/scene-nodes.ts';
import { glslMaterial } from '../../engine/render/shader-materials.ts';

/** Ribbons only form above this speed (reference m/s): a parked plane draws none. */
export const RIBBON_MIN_SPEED = 6;
/** The ribbons start at this fraction of the stall angle, and are full at the stall. */
export const ONSET_START = 0.55;
/** Angle (rad) over which the stall deepens past the stall angle (plane.physics.ts). */
export const STALL_SPAN = 0.2;
const POINTS = 18;
const MAX_RIBBONS = 48;
/** Each emitted segment is drawn as this many pieces of a smooth curve (Catmull-Rom). */
const SUBDIV = 4;
const SAMPLES = (POINTS - 1) * SUBDIV + 1;
/** Ribbons per plane: one at each wingtip. */
const PER_PLANE = 2;
/** Constant width of a ribbon, in model units (only the opacity grows with the stall). */
const WIDTH = 0.16;
const SPACING = 0.45; // model units between two emitted points
const MAX_STEP = 0.07; // seconds: also emit a point when the plane hardly moves

/** Wing aerodynamics read from the plane's parameters (PlaneParams). */
export interface WingAero {
  stallAngle: number;
  zeroLift: number;
}
/** Condition of the air over the wings, each value in [0, 1]. */
export interface Airflow {
  /** Approach of the stall: 0 well away, 1 at the stall angle. */
  onset: number;
  /** Depth of the stall: 0 at the stall angle, 1 deeply stalled. */
  stalled: number;
  /** Overall strength of the ribbons (and of the hiss). */
  level: number;
}
export const CALM: Airflow = Object.freeze({ onset: 0, stalled: 0, level: 0 });

const smooth = (from: number, to: number, value: number): number => {
  const fraction = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return fraction * fraction * (3 - 2 * fraction);
};

/** Angle of attack (rad) of a velocity seen from the aircraft, nose along -Z, up along +Y. */
export function attackAngle(
  quaternion: Quaternion,
  velocity: Vector3,
): { alpha: number; speed: number } {
  const local = velocity.applyRotationQuaternion(Quaternion.Inverse(quaternion));
  return { alpha: Math.atan2(-local.y, -local.z), speed: velocity.length() / MAP.ratio };
}

/** State of the airflow for an angle of attack and a speed (reference metres per second). */
export function airflow(alpha: number, speed: number, wing: WingAero): Airflow {
  if (!(speed > RIBBON_MIN_SPEED) || !Number.isFinite(alpha)) return CALM;
  // The same angle plane.physics.ts stalls on: wing set at an incidence.
  const effective = Math.abs(alpha + wing.zeroLift);
  const onset = smooth(ONSET_START * wing.stallAngle, wing.stallAngle, effective);
  const stalled = Math.min(1, Math.max(0, (effective - wing.stallAngle) / STALL_SPAN));
  return { onset, stalled, level: Math.max(0.5 * onset, stalled) };
}

/** What a ribbon looks like for an airflow: sizes in model units, life in seconds. */
export interface RibbonLook {
  opacity: number;
  width: number;
  life: number;
  wobble: number;
}
export function ribbonLook(flow: Airflow): RibbonLook {
  return {
    opacity: 0.1 + 0.6 * flow.level,
    width: WIDTH,
    life: 0.55 + 0.45 * flow.onset + 0.9 * flow.stalled,
    wobble: 0.04 * flow.onset + 0.7 * flow.stalled,
  };
}

/**
 * Where the ribbons leave the wings, in model units: both wingtips, a little inside the
 * wing (and ahead of its trailing edge) so the square start of the ribbon stays hidden
 * in the model.
 */
export function wingAnchors(type: string): readonly (readonly [number, number, number])[] {
  const boxes = AIRCRAFT_GEOMETRY[type]?.boxes ?? [];
  let right: (typeof boxes)[number] | null = null,
    left: (typeof boxes)[number] | null = null;
  for (const box of boxes) {
    if (!right || box.at[0] + box.half[0] > right.at[0] + right.half[0]) right = box;
    if (!left || box.at[0] - box.half[0] < left.at[0] - left.half[0]) left = box;
  }
  if (!right || !left) return [];
  const tip = (box: typeof right, side: 1 | -1): [number, number, number] => [
    side * (side > 0 ? box.at[0] + box.half[0] : box.half[0] - box.at[0]) * 0.9,
    box.at[1],
    box.at[2] + box.half[2] * 0.5,
  ];
  return [tip(right, 1), tip(left, -1)];
}

interface RibbonPoint {
  x: number;
  y: number;
  z: number;
  age: number;
  seed: number;
  look: RibbonLook;
}
interface Ribbon {
  points: RibbonPoint[];
  head: Vector3;
  live: boolean;
  look: RibbonLook;
  unit: number;
  sinceLast: number;
}

export class AirRibbons {
  random: () => number;
  ribbons = new Map<string, Ribbon>();
  /** Airflow of each aircraft at its last emission (read by the sound). */
  levels = new Map<string, Airflow>();
  positions = new Float32Array(MAX_RIBBONS * SAMPLES * 2 * 3);
  alphas = new Float32Array(MAX_RIBBONS * SAMPLES * 2);
  sides = new Float32Array(MAX_RIBBONS * SAMPLES * 2);
  indices = new Uint32Array(MAX_RIBBONS * (SAMPLES - 1) * 6);
  mesh: Mesh;

  constructor(scene: Scene, random: () => number = Math.random) {
    this.random = random;
    this.mesh = new Mesh('air-ribbons', scene);
    this.mesh.setVerticesData('position', this.positions, true, 3);
    this.mesh.setVerticesData('alpha', this.alphas, true, 1);
    this.mesh.setVerticesData('side', this.sides, true, 1);
    this.mesh.setIndices(this.indices, this.positions.length / 3, true);
    // White ribbon, faded by the vertex alpha and towards its two edges.
    this.mesh.material = glslMaterial(scene, 'air-ribbons', {
      vertex: `precision highp float;
attribute vec3 position;
attribute float alpha;
attribute float side;
uniform mat4 viewProjection;
varying float vAlpha;
varying float vSide;
#include<logDepthDeclaration>
void main(void) {
  vAlpha = alpha;
  vSide = side;
  gl_Position = viewProjection * vec4(position, 1.0);
  #include<logDepthVertex>
}`,
      fragment: `precision highp float;
varying float vAlpha;
varying float vSide;
void main(void) {
  gl_FragColor = vec4(1.0, 1.0, 1.0, vAlpha * (1.0 - vSide * vSide));
  #include<logDepthFragment>
}`,
      attributes: ['position', 'alpha', 'side'],
      transparent: true,
      depthWrite: false,
      doubleSided: true,
    });
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.alphaIndex = 5;
    this.mesh.isVisible = false;
    nodeData(this.mesh).projectileSolid = false;
  }

  /**
   * One aircraft this frame: reads its airflow from the velocity and the model's
   * orientation, and extends its ribbons while the air is not calm.
   */
  emit(
    id: string,
    type: string,
    model: TransformNode,
    velocity: Vector3,
    wing: WingAero,
    flying: boolean,
    deltaSeconds: number,
  ): Airflow {
    const { alpha, speed } = attackAngle(orientationOf(model), velocity);
    const flow = flying ? airflow(alpha, speed, wing) : CALM;
    this.levels.set(id, flow);
    const anchors = wingAnchors(type);
    model.computeWorldMatrix(true);
    const unit = model.absoluteScaling.x;
    anchors.forEach((anchor, anchorIndex) => {
      const key = id + ':' + anchorIndex;
      let ribbon = this.ribbons.get(key);
      if (flow.level <= 0.01) {
        if (ribbon) ribbon.live = false;
        return;
      }
      if (!ribbon) {
        if (this.ribbons.size >= MAX_RIBBONS) return;
        ribbon = {
          points: [],
          head: new Vector3(),
          live: false,
          look: ribbonLook(flow),
          unit,
          sinceLast: 0,
        };
        this.ribbons.set(key, ribbon);
      }
      toWorld(model, { x: anchor[0], y: anchor[1], z: anchor[2] }, ribbon.head);
      ribbon.live = true;
      ribbon.look = ribbonLook(flow);
      ribbon.unit = unit;
      ribbon.sinceLast += deltaSeconds;
      const last = ribbon.points[0];
      const far =
        !last ||
        Math.hypot(last.x - ribbon.head.x, last.y - ribbon.head.y, last.z - ribbon.head.z) >
          SPACING * unit;
      if (far || ribbon.sinceLast > MAX_STEP) {
        ribbon.sinceLast = 0;
        ribbon.points.unshift({
          x: ribbon.head.x,
          y: ribbon.head.y,
          z: ribbon.head.z,
          age: 0,
          seed: this.random() * 6.28,
          look: ribbon.look,
        });
        if (ribbon.points.length > POINTS - 1) ribbon.points.pop();
      }
    });
    return flow;
  }

  /** Forgets an aircraft that left the room. */
  forget(id: string): void {
    this.levels.delete(id);
    for (let ribbonIndex = 0; ribbonIndex < PER_PLANE; ribbonIndex++)
      this.ribbons.delete(id + ':' + ribbonIndex);
  }

  /** Ages every point, drops the dead ones and rebuilds the strip facing the camera. */
  update(deltaSeconds: number, camera: Camera | null | undefined): number {
    const eye = camera?.globalPosition ?? Vector3.Zero();
    const tangent = new Vector3(),
      view = new Vector3(),
      sideways = new Vector3(),
      up = new Vector3(0, 1, 0);
    let vertex = 0,
      index = 0;
    for (const [key, ribbon] of this.ribbons) {
      for (const point of ribbon.points) point.age += deltaSeconds;
      ribbon.points = ribbon.points.filter((point) => point.age < point.look.life);
      if (!ribbon.live && !ribbon.points.length) {
        this.ribbons.delete(key);
        continue;
      }
      // The strip starts at the wing itself while the aircraft emits.
      const chain: { p: Vector3; look: RibbonLook; age: number; seed: number }[] = [];
      if (ribbon.live) chain.push({ p: ribbon.head.clone(), look: ribbon.look, age: 0, seed: 0 });
      for (const point of ribbon.points)
        chain.push({
          p: new Vector3(point.x, point.y, point.z),
          look: point.look,
          age: point.age,
          seed: point.seed,
        });
      const pointCount = chain.length;
      if (pointCount < 2) continue;
      if (vertex + SAMPLES * 2 > MAX_RIBBONS * SAMPLES * 2) break;
      // Each emitted point drifts off the line of the wing, more as the stall deepens, and
      // fades along the ribbon: the oldest point a ribbon can hold is already invisible,
      // so nothing is cut off while it is still visible.
      const bent = chain.map((sample, sampleIndex) => {
        chain[Math.min(pointCount - 1, sampleIndex + 1)].p.subtractToRef(
          chain[Math.max(0, sampleIndex - 1)].p,
          tangent,
        );
        if (tangent.lengthSquared() < 1e-12) tangent.set(0, 0, -1);
        tangent.normalize();
        Vector3.CrossToRef(tangent, up, sideways);
        if (sideways.lengthSquared() < 1e-8) sideways.set(1, 0, 0);
        sideways.normalize();
        const wobble = sample.look.wobble * ribbon.unit * Math.min(1, sample.age * 3);
        const position = sample.p.clone();
        position.addInPlace(sideways.scale(Math.sin(sample.age * 9 + sample.seed) * wobble));
        position.addInPlace(up.scale(Math.cos(sample.age * 7 + sample.seed * 1.7) * wobble * 0.6));
        const fade = Math.max(
          Math.min(1, sample.age / sample.look.life),
          Math.min(1, sampleIndex / (POINTS - 1)),
        );
        return {
          p: position,
          alpha: sample.look.opacity * (1 - fade) ** 1.6,
          half: 0.5 * sample.look.width * ribbon.unit,
        };
      });
      // A smooth curve through the points (centripetal Catmull-Rom, SUBDIV pieces per
      // segment): the turbulence stays round however few points are emitted, and unevenly
      // spaced points (one just emitted next to the wing) never make a loop or a kink.
      const curve: { p: Vector3; alpha: number; half: number }[] = [];
      for (let segmentIndex = 0; segmentIndex < pointCount - 1; segmentIndex++) {
        const p1 = bent[segmentIndex],
          p2 = bent[segmentIndex + 1];
        // Ends of the ribbon extend their last segment in a straight line.
        const p0 = segmentIndex > 0 ? bent[segmentIndex - 1].p : p1.p.scale(2).subtract(p2.p),
          p3 =
            segmentIndex + 2 < pointCount ? bent[segmentIndex + 2].p : p2.p.scale(2).subtract(p1.p);
        const t1 = Math.sqrt(Math.max(1e-9, Vector3.Distance(p0, p1.p))),
          t2 = t1 + Math.sqrt(Math.max(1e-9, Vector3.Distance(p1.p, p2.p))),
          t3 = t2 + Math.sqrt(Math.max(1e-9, Vector3.Distance(p2.p, p3)));
        for (let subdivision = 0; subdivision < SUBDIV; subdivision++) {
          const fraction = subdivision / SUBDIV,
            knot = t1 + (t2 - t1) * fraction;
          const lerp = (from: Vector3, to: Vector3, ta: number, tb: number) =>
            from.scale((tb - knot) / (tb - ta)).addInPlace(to.scale((knot - ta) / (tb - ta)));
          const a1 = lerp(p0, p1.p, 0, t1),
            a2 = lerp(p1.p, p2.p, t1, t2),
            a3 = lerp(p2.p, p3, t2, t3);
          const b1 = lerp(a1, a2, 0, t2),
            b2 = lerp(a2, a3, t1, t3);
          curve.push({
            p: lerp(b1, b2, t1, t2),
            alpha: p1.alpha + (p2.alpha - p1.alpha) * fraction,
            half: p1.half + (p2.half - p1.half) * fraction,
          });
        }
      }
      curve.push(bent[pointCount - 1]);
      const first = vertex;
      curve.forEach((point, pointIndex) => {
        curve[Math.min(curve.length - 1, pointIndex + 1)].p.subtractToRef(
          curve[Math.max(0, pointIndex - 1)].p,
          tangent,
        );
        if (tangent.lengthSquared() < 1e-12) tangent.set(0, 0, -1);
        tangent.normalize();
        eye.subtractToRef(point.p, view);
        Vector3.CrossToRef(tangent, view, sideways);
        if (sideways.lengthSquared() < 1e-12) sideways.set(0, 1, 0);
        sideways.normalize();
        for (const side of [-1, 1]) {
          this.positions.set(
            [
              point.p.x + sideways.x * point.half * side,
              point.p.y + sideways.y * point.half * side,
              point.p.z + sideways.z * point.half * side,
            ],
            vertex * 3,
          );
          this.alphas[vertex] = point.alpha;
          this.sides[vertex] = side;
          vertex++;
        }
      });
      for (let segmentIndex = 0; segmentIndex < curve.length - 1; segmentIndex++) {
        const corner = first + segmentIndex * 2;
        this.indices.set(
          [corner, corner + 1, corner + 2, corner + 1, corner + 3, corner + 2],
          index,
        );
        index += 6;
      }
    }
    this.mesh.updateVerticesData('position', this.positions);
    this.mesh.updateVerticesData('alpha', this.alphas);
    this.mesh.updateVerticesData('side', this.sides);
    this.mesh.updateIndices(this.indices);
    // Only the triangles written this frame are drawn.
    this.mesh.subMeshes[0].indexCount = index;
    this.mesh.isVisible = index > 0;
    return index / 6;
  }

  clear(): void {
    this.ribbons.clear();
    this.levels.clear();
    this.mesh.isVisible = false;
  }
}
