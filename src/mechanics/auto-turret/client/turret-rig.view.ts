// The articulated automatic turrets of the room (T-01, Gatling): each model hands over its rig,
// and this animates them all alike from the snapshots: aim, recoil, rotating barrels, status
// light, the rounds of a rotary gun released at its cadence and its gunfire loop.
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { setColor, unlitMaterial } from '../../../engine/render/materials.ts';
import { forwardOf, worldPosition } from '../../../engine/render/scene-nodes.ts';
import type { LoopKind } from '../../sound/client/sound-catalog.sound.ts';
import { angleDelta, turretAimAngles, type ElevationLimits } from '../turret-aim.rules.ts';

export interface SpinState {
  angle: number;
  speed: number;
}
/** A bundle of barrels that turns while it fires, one round per barrel per turn. */
export interface Rotor {
  /** The bundle, turned about its axis. */
  readonly spin: TransformNode;
  /** One muzzle per barrel. */
  readonly barrels: readonly TransformNode[];
  /** The assembly the recoil kicks (the whole head tilts with the pitch). */
  readonly kick: TransformNode;
  readonly state: SpinState;
  /** Top speed, in radians per second. */
  readonly maxSpin: number;
  /** Time between two rounds. */
  readonly intervalMs: number;
  /** Winds the bundle up while firing, lets it coast down afterwards. */
  readonly step: (state: SpinState, deltaSeconds: number, firing: boolean) => void;
  /** The barrel that fires at this bundle angle. */
  readonly firingBarrel: (angle: number) => number;
  /** Its gunfire loop, by sound name. */
  readonly sound: LoopKind;
}
/** What a turret model hands over to be animated. */
export interface TurretRig {
  readonly group: TransformNode;
  readonly yaw: TransformNode;
  readonly pitch: TransformNode;
  /** The ammunition light (a mesh with a material of its own). */
  readonly lens: Mesh;
  readonly muzzle: TransformNode;
  /** Height of the elevation pivot above the support, in office metres. */
  readonly pivotHeight: number;
  readonly limits: ElevationLimits;
  /** How fast the recoil settles (per second), and how far it kicks (model units). */
  readonly recoilDecay: number;
  readonly recoilTravel: number;
  readonly rotor?: Rotor;
}
/** The ammunition light: a small unlit ball with a material of its own (it changes colour). */
export function ammoLight(scene: Scene, radius: number, parent: TransformNode): Mesh {
  const led = CreateSphere('temoin-munitions', { diameter: radius * 2, segments: 4 }, scene);
  led.material = unlitMaterial(scene, 'temoin-munitions', { color: '#1ecbd9' });
  led.parent = parent;
  return led;
}

/** A standing turret as snapshots send it. */
export interface TurretStructure {
  id: string;
  kind: string;
  position?: readonly number[];
  y?: number;
  angle?: number;
  hp?: number;
  ammo?: number;
  aimTarget?: readonly number[];
}
interface Animated {
  kind: string;
  container: TransformNode;
  rig: TurretRig;
  targetYaw: number;
  targetPitch: number;
  recoil: number;
  restZ?: number;
  queued: number;
  queuedTarget?: readonly number[];
  nextShotAt: number;
  fireUntil: number;
}
interface Listener {
  x: number;
  y: number;
  z: number;
}
/** One continuous gunfire loop of a firing rotary turret. */
export interface RotorSound {
  key: string;
  sound: LoopKind;
  position: Listener;
  rate: number;
  level: number;
  distance: number;
}
// A rotary gun keeps spinning (and its sound running) this long after its last round.
const ROTOR_TAIL_MS = 250;

export class TurretRigs {
  turrets = new Map<string, Animated>();
  lastFrame = 0;
  /** Forgets every turret (another room or base). */
  clear(): void {
    this.turrets.clear();
    this.lastFrame = 0;
  }
  /**
   * Keeps the turrets still standing as `kind`, moved to their pose, and returns their
   * containers; the others are forgotten (an upgraded turret changes model).
   */
  retain(structures: readonly TurretStructure[]): Set<TransformNode> {
    const retained = new Map<string, Animated>();
    for (const structure of structures) {
      const existing = this.turrets.get(String(structure.id));
      if (!existing || existing.kind !== structure.kind || !structure.position) continue;
      existing.container.position.set(
        structure.position[0],
        structure.y || 0,
        structure.position[1],
      );
      existing.container.rotation.y = structure.angle || 0;
      retained.set(String(structure.id), existing);
    }
    this.turrets = retained;
    return new Set([...retained.values()].map((turret) => turret.container));
  }
  has(id: string | number): boolean {
    return this.turrets.has(String(id));
  }
  /** Starts animating a turret model placed in `container`. */
  adopt(id: string | number, kind: string, container: TransformNode, rig: TurretRig): void {
    this.turrets.set(String(id), {
      kind,
      container,
      rig,
      targetYaw: 0,
      targetPitch: 0,
      recoil: 0,
      queued: 0,
      nextShotAt: 0,
      fireUntil: 0,
    });
  }
  containerOf(id: string | number): TransformNode | undefined {
    return this.turrets.get(String(id))?.container;
  }
  /** One frame: turns toward the server's targets, settles recoil, spins and lights. */
  update(structures: readonly TurretStructure[]): void {
    const now = performance.now();
    const deltaSeconds = this.lastFrame ? Math.min(0.1, (now - this.lastFrame) / 1000) : 1 / 60;
    this.lastFrame = now;
    const weight = 1 - Math.exp(-12 * Math.max(0, deltaSeconds));
    for (const structure of structures) {
      const turret = this.turrets.get(String(structure.id));
      if (!turret || !structure.position) continue;
      const { rig } = turret;
      if (
        (structure.hp ?? 0) > 0 &&
        Array.isArray(structure.aimTarget) &&
        structure.aimTarget.length === 3 &&
        structure.aimTarget.every(Number.isFinite)
      ) {
        const { yaw, pitch } = turretAimAngles(
          [structure.position[0], (structure.y || 0) + rig.pivotHeight, structure.position[1]],
          structure.aimTarget,
          rig.limits,
        );
        turret.targetYaw = yaw - (structure.angle || 0);
        turret.targetPitch = pitch;
      }
      rig.yaw.rotation.y += angleDelta(rig.yaw.rotation.y, turret.targetYaw) * weight;
      // Short barrel recoil after each authoritative shot (issue #108).
      turret.recoil *= Math.exp(-rig.recoilDecay * Math.max(0, deltaSeconds));
      const kick = rig.rotor?.kick || rig.pitch;
      kick.position.z = (turret.restZ ??= kick.position.z) + turret.recoil * rig.recoilTravel;
      rig.pitch.rotation.x += (turret.targetPitch - rig.pitch.rotation.x) * weight;
      if (rig.rotor) {
        // The bundle only winds up while rounds are really leaving the turret.
        rig.rotor.step(
          rig.rotor.state,
          deltaSeconds,
          (structure.hp ?? 0) > 0 && now < turret.fireUntil,
        );
        rig.rotor.spin.rotation.z = rig.rotor.state.angle;
      }
      setColor(rig.lens.material as PBRMaterial, (structure.ammo ?? 0) > 0 ? '#1ecbd9' : '#87574c');
    }
  }
  /**
   * A rotary turret's effect from the server carries `shots` rounds for the last 250 ms: they
   * are released one by one at its cadence (takeShots). False for a turret without a rotor.
   */
  noteBurst(
    id: string | number,
    shots = 1,
    target: readonly number[] | null = null,
    now = performance.now(),
  ): boolean {
    const turret = this.turrets.get(String(id));
    const rotor = turret?.rig.rotor;
    if (!turret || !rotor) return false;
    turret.queued = Math.min(6, turret.queued + Math.max(1, shots));
    if (target) turret.queuedTarget = target;
    turret.nextShotAt = Math.max(turret.nextShotAt, now);
    turret.fireUntil = Math.max(
      turret.fireUntil,
      now + turret.queued * rotor.intervalMs + ROTOR_TAIL_MS,
    );
    return true;
  }
  /** Rounds due now; at most two per turret and call, so a stalled frame never dumps a burst. */
  takeShots(now = performance.now()): { id: string; target?: readonly number[] }[] {
    const due: { id: string; target?: readonly number[] }[] = [];
    for (const [id, turret] of this.turrets) {
      const rotor = turret.rig.rotor;
      if (!rotor || !turret.queued) continue;
      let taken = 0;
      while (turret.queued > 0 && now >= turret.nextShotAt && taken < 2) {
        turret.queued--;
        taken++;
        due.push({ id, target: turret.queuedTarget });
        turret.nextShotAt += rotor.intervalMs;
      }
      if (now - turret.nextShotAt > 300) turret.nextShotAt = now;
    }
    return due;
  }
  /**
   * Continuous gunfire loops: one per firing rotary turret (the `limit` nearest to the
   * listener), pitched and cadenced by the rotor speed, instead of a sound per round.
   */
  sounds(listener: Listener | null | undefined, now = performance.now(), limit = 3): RotorSound[] {
    const sounds: RotorSound[] = [];
    for (const [id, turret] of this.turrets) {
      const rotor = turret.rig.rotor;
      if (!rotor || !(now < turret.fireUntil)) continue;
      const base = turret.container.position;
      const position = { x: base.x, y: base.y + turret.rig.pivotHeight, z: base.z };
      const spin = Math.min(1, rotor.state.speed / rotor.maxSpin);
      sounds.push({
        key: 'rotor-' + id,
        sound: rotor.sound,
        position,
        rate: 0.55 + 0.45 * spin,
        level: 0.5 + 0.5 * spin,
        distance: listener
          ? Math.hypot(position.x - listener.x, position.y - listener.y, position.z - listener.z)
          : 0,
      });
    }
    return sounds.sort((first, second) => first.distance - second.distance).slice(0, limit);
  }
  /** World position and direction of a turret's real muzzle for one round, with its recoil. */
  shot(
    id: string | number,
    target?: readonly number[] | null,
  ): { position: Vector3; direction: Vector3 } | null {
    const turret = this.turrets.get(String(id));
    if (!turret) return null;
    const { rig } = turret;
    const rotor = rig.rotor;
    if (target) {
      // Snap toward the server's target so the tracer leaves along the barrel.
      const origin = turret.container.position;
      const angles = turretAimAngles(
        [origin.x, origin.y + rig.pivotHeight, origin.z],
        target,
        rig.limits,
      );
      turret.targetYaw = angles.yaw - (turret.container.rotation.y || 0);
      turret.targetPitch = angles.pitch;
    }
    // A rotary gun stacks its recoil and fires from the barrel at the top of its bundle.
    turret.recoil = rotor ? Math.min(1, turret.recoil + 0.6) : 1;
    const node = rotor
      ? rotor.barrels[rotor.firingBarrel(rotor.state.angle)] || rig.muzzle
      : rig.muzzle;
    const position = worldPosition(node);
    const direction = target
      ? Vector3.FromArray(target).subtractInPlace(position).normalize()
      : forwardOf(rig.muzzle);
    return { position, direction };
  }
}
