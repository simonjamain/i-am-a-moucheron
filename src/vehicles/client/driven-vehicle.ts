// The vehicle this client drives or flies, as an entity of the client's ECS world (docs/ecs.md):
// the same rig and systems as the server's hosted vehicles, owned by this side. The game hands
// its state each frame; the rig adopts it when it jumped (respawn, server correction).
import { createGameWorld, Schedule, type Entity, type GameWorld } from '../../engine/ecs/ecs.ts';
import type { Rapier, Solid } from '../../engine/physics/physics-world.ts';
import {
  Drive,
  Rig,
  despawnVehicle,
  driveRigs,
  isGroundType,
  isVehicleType,
  Piloting,
  kickVehicle,
  physicsWorld,
  setOwner,
  spawnVehicle,
  stepWorld,
  usePhysics,
  type Side,
} from '../ecs-vehicles.ts';

type Decor = Parameters<typeof usePhysics>[3];

/** Owner id of this side in its own world: it only holds what it simulates. */
const ME = 1;

/**
 * What the driver or pilot asks: `forward` and `turn` for a ground vehicle; `pitch`, `roll`,
 * `yaw` for a plane; a rotorcraft adds `collective` and its aim (`direction`).
 */
export type Controls = Record<string, unknown>;

/** The game's state of a driven vehicle: pose, speeds and what the rig reads or writes. */
export type DrivenState = Record<string, unknown> & {
  p: number[];
  q: number[];
  v: number[];
  hp: number;
};

export class DrivenVehicle {
  private readonly w: GameWorld = createGameWorld(8);
  private readonly side: Side = { me: ME };
  // No rest rule: a driver's vehicle is never put to sleep under them.
  private readonly schedule = new Schedule<Side>()
    .add('simulate', driveRigs)
    .add('physics', stepWorld);
  private entity: Entity | null = null;
  private key = '';

  /** `solids` is the game's collider list, edited in place as stations come and go. */
  constructor(R: Rapier, solids: readonly Solid[]) {
    usePhysics(this.w, R, solids);
    // One vehicle: the rig steps at once and writes back the stepped pose, as before the ECS.
    physicsWorld(this.w)!.deferred = false;
  }

  /** Advances the vehicle `id` of `type` by dt with the pilot's controls; writes `state`. */
  step(
    id: string,
    type: string,
    state: DrivenState,
    controls: Controls,
    deltaSeconds: number,
    decor: Decor,
  ): void {
    if (!isVehicleType(type)) return;
    // The office's triangles arrive with its models, after the world was made.
    physicsWorld(this.w)!.useDecor(decor);
    const e = this.ensure(id, type, state);
    const entry = Rig.get(e)!;
    Object.assign(entry.state, state);
    if (isGroundType(type)) {
      Drive.forward.set(e, Number(controls.forward) || 0);
      Drive.turn.set(e, Number(controls.turn) || 0);
    } else Piloting.set(e, controls);
    this.schedule.run(this.w, deltaSeconds, this.side);
    Object.assign(state, entry.state);
  }

  /** Recoil of the driven tank's gun. */
  kick(aim: readonly number[]): void {
    if (this.entity !== null) kickVehicle(this.w, this.entity, aim);
  }

  /** The rig: debug view, and what a plane reports (wheel compression, stall). */
  rig(): unknown {
    return this.entity === null ? null : Rig.get(this.entity)?.rig;
  }

  private ensure(id: string, type: string, state: DrivenState): Entity {
    const key = id + ':' + type;
    if (this.entity !== null && this.key === key) return this.entity;
    if (this.entity !== null) despawnVehicle(this.w, this.entity);
    const e = spawnVehicle(this.w, { p: state.p, q: state.q, v: state.v, type, state });
    setOwner(this.w, e, ME);
    this.entity = e;
    this.key = key;
    return e;
  }
}
