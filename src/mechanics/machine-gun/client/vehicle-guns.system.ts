// The guns of the room's vehicles on a client (docs/ecs.md): what a vehicle carries is data (the
// `guns` and `magazines` of its recipe), given to its entity as components when it appears
// (src/mechanics/vehicle/client/fleet.view.ts, through src/app/client/stage.ts); the systems
// below aim the turrets and replay the rounds the other players fire, without asking a vehicle
// its type.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import {
  Refs,
  defineTag,
  slots,
  tag,
  type Entity,
  type GameWorld,
} from '../../../engine/ecs/ecs.ts';
import type { ColorValue } from '../../../engine/render/materials.ts';
import {
  nodeData,
  orientationOf,
  worldOrientation,
  worldPosition,
} from '../../../engine/render/scene-nodes.ts';
import {
  Guns,
  type CrewTurret,
  type PilotAim,
  type VehicleGunsSpec,
} from '../vehicle-guns.components.ts';
import { gunOf, triggerMagazine, type MagazinesSpec } from '../../magazine/armament.rules.ts';
import { aimGun } from '../../../engine/render/gun-mount.ts';
import { applyGunRecoil } from '../../heavy-gun/tank-recoil.view.ts';
import { hullGunDirection } from '../hull-gun.rules.ts';
import { nearestWeaponMuzzle, nextPilotMuzzle } from '../muzzle.view.ts';
import { GunSalvos } from '../salvos.rules.ts';
import { Model } from '../../../engine/render/model-component.ts';
import { Snapshot, type Received } from '../../vehicle/client/fleet.view.ts';
import type { PilotState } from '../../player/pilot.components.ts';

/** The machine gun a seat fires: its supply key and rate (none for a seat without one). */
interface SeatGun {
  ammo: string;
  intervalSeconds: number;
}
const seatGun = (magazines: MagazinesSpec, seat: string): SeatGun | undefined => {
  const ammo = triggerMagazine(magazines, seat),
    gun = gunOf(magazines, ammo);
  return gun && { ammo, intervalSeconds: gun.intervalSeconds };
};

const NO_GUNS: VehicleGunsSpec = Object.freeze({});
/** What a vehicle's model carries beyond its magazines (its `Guns`; none for no vehicle). */
const gunsOf = (vehicle: Entity | undefined): VehicleGunsSpec =>
  (vehicle !== undefined && Guns.get(vehicle)) || NO_GUNS;
/** Whether the pilot's guns of this vehicle fire salvos (`VehicleGunsSpec.salvo`). */
export const firesSalvos = (vehicle: Entity | undefined): boolean => !!gunsOf(vehicle).salvo;
/** How the pilot's gun of this vehicle points (`nose` for no vehicle). */
export const pilotAim = (vehicle: Entity | undefined): PilotAim =>
  gunsOf(vehicle).pilotAim ?? 'nose';

/** Where a pilot's gun points: along `direction` (a turret), within the hull gun's arc, or the nose. */
export const aimPilotGun = (aim: PilotAim, hull: Quaternion, direction: Vector3): Vector3 =>
  aim === 'turret'
    ? direction.normalizeToNew()
    : aim === 'hullTurret'
      ? hullGunDirection(hull, direction)
      : new Vector3(0, 0, -1).applyRotationQuaternionInPlace(hull);

interface MountedTurret extends CrewTurret {
  /** Its machine gun; a turret without one is only aimed (the flak gun). */
  gun?: SeatGun;
  mount: TransformNode;
  /** Where its rounds leave, and the node its tracer starts from. */
  origin: TransformNode;
  tracer: TransformNode;
}
export const Turrets = new Refs<MountedTurret[]>();
export const PilotGuns = new Refs<
  SeatGun & { aim: PilotAim; salvo?: boolean; salvos?: GunSalvos }
>();
/** The pilot aims the first turret. */
export const PilotTurret = new Refs<TransformNode>();
export const GunRecoil = new Refs<TransformNode>();
/** The model animates its own gun (rotating barrels) while it fires. */
export const AnimatedGun = defineTag('AnimatedGun');

/** Gives a new vehicle entity its guns, from its recipe's `guns` and `magazines` (`FleetView`'s `equip`). */
export function equipGuns(
  world: GameWorld,
  entity: Entity,
  spec: VehicleGunsSpec,
  magazines: MagazinesSpec,
  model: TransformNode,
): void {
  // Set on every vehicle: a reused slot must not keep a former vehicle's guns.
  Guns.set(entity, spec);
  const mounts: TransformNode[] = nodeData(model).turrets ?? [];
  if (spec.turrets?.length) {
    Turrets.set(
      entity,
      spec.turrets.map((turret, turretIndex) => {
        const mount = mounts[turretIndex];
        const coaxial = turret.coaxial ? nodeData(mount).coaxMuzzle : null;
        return {
          ...turret,
          gun: seatGun(magazines, turret.seat),
          mount,
          origin: coaxial ?? nodeData(mount).muzzle,
          tracer: coaxial ?? nodeData(mount).muzzles?.[0] ?? nodeData(mount).muzzle,
        };
      }),
    );
    tag(world, entity, Turrets);
  }
  const pilotGun = seatGun(magazines, 'pilot');
  if (pilotGun) {
    PilotGuns.set(entity, { ...pilotGun, aim: spec.pilotAim ?? 'nose', salvo: spec.salvo });
    tag(world, entity, PilotGuns);
  }
  if (spec.pilotTurret) {
    PilotTurret.set(entity, mounts[0]);
    tag(world, entity, PilotTurret);
  }
  if (spec.recoil) {
    GunRecoil.set(entity, nodeData(mounts[0]).barrel);
    tag(world, entity, GunRecoil);
  }
  if (nodeData(model).animateGun) tag(world, entity, AnimatedGun);
}

type Round = number | null;
/** What the guns' systems read from the game each frame. */
export interface GunsFrame {
  now: number;
  /** This client's player id, and the vehicle it pilots. */
  localId: string;
  drivenId: string | null;
  /** Fire rate multiplier of the room's balance. */
  fireRate: number;
  pilots: readonly { id: string; state: PilotState }[];
  mouseDirection: Vector3;
  /** What this client's player does, and another's as relayed (src/app/client/connection.ts). */
  localMotion(): PilotState;
  remoteMotion(player: { id: string; state: PilotState }): PilotState;
  /** The rounds a remote shooter fired since the last frame (src/mechanics/machine-gun/client/remote-shots.view.ts). */
  remoteFired(
    model: TransformNode,
    key: string,
    shooterId: string | null | undefined,
    motion: PilotState,
    deltaSeconds: number,
    intervalSeconds: number,
    firing: boolean,
  ): Round[];
  bullet(
    origin: Vector3,
    direction: Vector3,
    colour: ColorValue,
    owned: boolean,
    antiAircraft: boolean,
    tracer: TransformNode | null,
    shot?: { shooter?: string; round: Round },
  ): void;
  vehicleColor(vehicle: Received['vehicle']): ColorValue;
  gunRecoilFor(vehicleId: string): number;
  trackTankShots(): void;
}

/** The guns' systems, run after the fleet's on its world. */
export function createVehicleGuns() {
  const forward = () => new Vector3(0, 0, -1);
  /** Where a player aims (ahead without one). */
  const directionOf = (motion: PilotState | null) =>
    motion ? Vector3.FromArray(motion.turretDirection) : forward();
  const parentRotation = (mount: TransformNode) => worldOrientation(mount.parent as TransformNode);
  const ammoOf = (received: Received, key: string) => received.vehicle.supplies?.ammo?.[key] ?? 0;

  function aimPilotTurrets(world: GameWorld, frame: GunsFrame): void {
    for (const slot of slots(world, [PilotTurret, Snapshot])) {
      const { vehicle, pilotMotion } = Snapshot.get(slot)!;
      const mount = PilotTurret.get(slot)!;
      const direction =
        vehicle.id === frame.drivenId ? frame.mouseDirection.clone() : directionOf(pilotMotion);
      aimGun(mount, direction, parentRotation(mount));
    }
  }

  function recoil(world: GameWorld, frame: GunsFrame): void {
    const barrels = slots(world, [GunRecoil, Snapshot]);
    if (barrels.length) frame.trackTankShots();
    for (const slot of barrels)
      applyGunRecoil(GunRecoil.get(slot)!, frame.gunRecoilFor(Snapshot.get(slot)!.vehicle.id));
  }

  function animateGuns(world: GameWorld, deltaSeconds: number, frame: GunsFrame): void {
    for (const slot of slots(world, [AnimatedGun, Model])) {
      const model = Model.get(slot)!;
      const parts = nodeData(model);
      parts.animateGun(deltaSeconds, frame.now < (parts.gunFiredUntil || 0));
    }
  }

  /** Turrets follow their gunner's aim; a remote gunner's rounds are replayed. */
  function crewTurrets(world: GameWorld, deltaSeconds: number, frame: GunsFrame): void {
    for (const slot of slots(world, [Turrets, Snapshot, Model])) {
      const received = Snapshot.get(slot)!;
      const { vehicle } = received;
      const model = Model.get(slot)!;
      for (const turret of Turrets.get(slot)!) {
        const occupant = vehicle.seats.find((seat) => seat.seat === turret.seat);
        const player = frame.pilots.find((pilot) => pilot.id === occupant?.pilot);
        if (!player) continue;
        const local = player.id === frame.localId;
        const motion = local ? frame.localMotion() : frame.remoteMotion(player);
        aimGun(turret.mount, directionOf(motion), parentRotation(turret.mount));
        if (local || !turret.gun) continue;
        const rounds = frame.remoteFired(
          model,
          turret.seat + ':' + player.id,
          player.id,
          motion,
          deltaSeconds,
          turret.gun.intervalSeconds / frame.fireRate,
          motion.fire && ammoOf(received, turret.gun.ammo) >= 1,
        );
        for (const round of rounds)
          frame.bullet(
            worldPosition(turret.origin),
            directionOf(motion),
            frame.vehicleColor(vehicle),
            false,
            false,
            turret.tracer,
            { shooter: player.id, round },
          );
      }
    }
  }

  // Without a pilot's motion, the hull gun fires along the nose.
  const pilotDirection = (aim: PilotAim, model: TransformNode, motion: PilotState | null) =>
    aimPilotGun(
      aim === 'hullTurret' && !motion ? 'nose' : aim,
      orientationOf(model),
      directionOf(motion),
    );

  /** The rounds another player fires from the pilot's seat. */
  function pilotGuns(world: GameWorld, deltaSeconds: number, frame: GunsFrame): void {
    for (const slot of slots(world, [PilotGuns, Snapshot, Model])) {
      const received = Snapshot.get(slot)!;
      const { vehicle, pilotMotion, pilot } = received;
      const gun = PilotGuns.get(slot)!;
      const model = Model.get(slot)!;
      const remote = vehicle.id !== frame.drivenId;
      const rounds =
        remote && pilotMotion
          ? frame.remoteFired(
              model,
              'pilot:' + (pilot?.id || ''),
              gun.salvo ? null : pilot?.id,
              pilotMotion,
              deltaSeconds,
              gun.intervalSeconds / frame.fireRate,
              pilotMotion.fire && ammoOf(received, gun.ammo) >= 1,
            )
          : [];
      for (const round of rounds) {
        if (gun.salvo) {
          model.computeWorldMatrix(true);
          gun.salvos ??= new GunSalvos();
          gun.salvos.enqueue(
            vehicle.id,
            frame.now,
            Math.min(6, Math.floor(ammoOf(received, 'pilot'))),
          );
          continue;
        }
        const muzzle = nextPilotMuzzle(model);
        if (muzzle)
          frame.bullet(
            muzzle,
            pilotDirection(gun.aim, model, pilotMotion),
            frame.vehicleColor(vehicle),
            false,
            false,
            nearestWeaponMuzzle(model, muzzle),
            { shooter: pilot?.id, round },
          );
      }
      gun.salvos?.update(
        remote && pilotMotion?.fire ? vehicle.id : null,
        frame.now,
        (muzzleIndex: number) =>
          frame.bullet(
            worldPosition(nodeData(model).muzzles[muzzleIndex]),
            forward().applyRotationQuaternionInPlace(orientationOf(model)),
            frame.vehicleColor(vehicle),
            false,
            false,
            nodeData(model).muzzles[muzzleIndex],
          ),
      );
    }
  }

  return (world: GameWorld, deltaSeconds: number, frame: GunsFrame): void => {
    aimPilotTurrets(world, frame);
    recoil(world, frame);
    animateGuns(world, deltaSeconds, frame);
    crewTurrets(world, deltaSeconds, frame);
    pilotGuns(world, deltaSeconds, frame);
  };
}
