// The guns of the room's vehicles on a client (docs/ecs.md): what a vehicle type carries is
// data (`VEHICLE_GUNS`), given to its entity as components when it appears
// (src/mechanics/vehicle/client/fleet.view.ts); the systems below aim the turrets and replay the rounds
// the other players fire, without asking a vehicle its type.
import type * as THREE from 'three/webgpu';
import type { SeatName } from '../../vehicle/vehicle-profile.components.ts';
import {
  Refs,
  defineTag,
  slots,
  tag,
  type Entity,
  type GameWorld,
} from '../../../engine/ecs/ecs.ts';
import type { Three } from '../../../common/types.ts';
import type { VehicleType } from '../../../catalog/vehicles.ts';
import { gunOf, triggerMagazine } from '../../magazine/armament.rules.ts';
import { aimGun } from '../../base/sortie.rules.ts';
import { applyGunRecoil } from '../../heavy-gun/tank-recoil.view.ts';
import { hullGunDirection } from '../hull-gun.rules.ts';
import { nearestWeaponMuzzle, nextPilotMuzzle } from '../muzzle.view.ts';
import { GunSalvos } from '../salvos.rules.ts';
import { Model } from '../../../engine/render/model-component.ts';
import { Snapshot, type Received, type VehicleMotion } from '../../vehicle/client/fleet.view.ts';

/** A turret crewed from a seat; its index is the model's turret of the same rank. */
interface CrewTurret {
  seat: SeatName;
  /** Fires from the coaxial muzzle of its mount (the tank's cannon seat). */
  coaxial?: boolean;
}
/** How the pilot's gun points: the pilot's turret, the tank's hull gun, or the nose. */
export type PilotAim = 'turret' | 'hullTurret' | 'nose';
/**
 * What a vehicle's model carries beyond its magazines: the turrets its crew aims, how the
 * pilot's gun points, and how they fire. The guns themselves (supply key, rate) are the seats'
 * machine guns in the vehicle's magazines (`magazines` of its recipe, read by src/mechanics/magazine/armament.rules.ts).
 */
interface VehicleGunsSpec {
  turrets?: readonly CrewTurret[];
  /** How the pilot's gun points (`nose` by default). */
  pilotAim?: PilotAim;
  /** The pilot's guns fire six-gun salvos on a cadence of their own (the Spitfire). */
  salvo?: boolean;
  /** The pilot aims the first turret (the Castor). */
  pilotTurret?: boolean;
  /** The first turret's barrel recoils on its shots (the tank). */
  recoil?: boolean;
}

export const VEHICLE_GUNS: Readonly<Record<VehicleType, VehicleGunsSpec>> = {
  fighter: {},
  lightfighter: {},
  interceptor: {},
  spitfire: { salvo: true },
  bomber: { turrets: [{ seat: 'dorsal' }] },
  medbomber: { turrets: [{ seat: 'dorsal' }, { seat: 'tail' }, { seat: 'ventral' }] },
  helicopter: { turrets: [{ seat: 'copilot' }] },
  flaktruck: { turrets: [{ seat: 'cannon' }] },
  tank: {
    turrets: [{ seat: 'cannon', coaxial: true }, { seat: 'top' }],
    pilotAim: 'hullTurret',
    recoil: true,
  },
  castor: { pilotAim: 'turret', pilotTurret: true },
  flyingcastor: {},
};

/** The machine gun a seat fires: its supply key and rate (none for a seat without one). */
interface SeatGun {
  ammo: string;
  intervalSeconds: number;
}
const seatGun = (type: string, seat: string): SeatGun | undefined => {
  const ammo = triggerMagazine(type, seat),
    gun = gunOf(type, ammo);
  return gun && { ammo, intervalSeconds: gun.intervalSeconds };
};

const GUNS_BY_TYPE: Readonly<Record<string, VehicleGunsSpec | undefined>> = VEHICLE_GUNS;

/** How the pilot's gun of a vehicle type points (`nose` when it has none). */
/** Whether the pilot's guns of this vehicle type fire salvos (`VehicleGunsSpec.salvo`). */
export const firesSalvos = (type: string | undefined): boolean =>
  type !== undefined && !!GUNS_BY_TYPE[type]?.salvo;
export const pilotAim = (type: string | undefined): PilotAim =>
  (type === undefined ? undefined : GUNS_BY_TYPE[type]?.pilotAim) ?? 'nose';

/** Where a pilot's gun points: along `direction` (a turret), within the hull gun's arc, or the nose. */
export const aimPilotGun = (
  THREE: Three,
  aim: PilotAim,
  hull: THREE.Quaternion,
  direction: THREE.Vector3,
): THREE.Vector3 =>
  aim === 'turret'
    ? direction.clone().normalize()
    : aim === 'hullTurret'
      ? hullGunDirection(THREE, hull, direction)
      : new THREE.Vector3(0, 0, -1).applyQuaternion(hull);

interface MountedTurret extends CrewTurret {
  /** Its machine gun; a turret without one is only aimed (the flak gun). */
  gun?: SeatGun;
  mount: THREE.Object3D;
  /** Where its rounds leave, and the node its tracer starts from. */
  origin: THREE.Object3D;
  tracer: THREE.Object3D;
}
export const Turrets = new Refs<MountedTurret[]>();
export const PilotGuns = new Refs<
  SeatGun & { aim: PilotAim; salvo?: boolean; salvos?: GunSalvos }
>();
/** The pilot aims the first turret. */
export const PilotTurret = new Refs<THREE.Object3D>();
export const GunRecoil = new Refs<THREE.Object3D>();
/** The model animates its own gun (rotating barrels) while it fires. */
export const AnimatedGun = defineTag('AnimatedGun');

/** Gives a new vehicle entity its guns (`FleetView`'s `equip`). */
export function equipGuns(
  world: GameWorld,
  entity: Entity,
  type: VehicleType,
  model: THREE.Object3D,
): void {
  const spec = VEHICLE_GUNS[type];
  const mounts: THREE.Object3D[] = model.userData.turrets ?? [];
  if (spec.turrets?.length) {
    Turrets.set(
      entity,
      spec.turrets.map((turret, turretIndex) => {
        const mount = mounts[turretIndex];
        const coaxial = turret.coaxial ? mount.userData.coaxMuzzle : null;
        return {
          ...turret,
          gun: seatGun(type, turret.seat),
          mount,
          origin: coaxial ?? mount.userData.muzzle,
          tracer: coaxial ?? mount.userData.muzzles?.[0] ?? mount.userData.muzzle,
        };
      }),
    );
    tag(world, entity, Turrets);
  }
  const pilotGun = seatGun(type, 'pilot');
  if (pilotGun) {
    PilotGuns.set(entity, { ...pilotGun, aim: spec.pilotAim ?? 'nose', salvo: spec.salvo });
    tag(world, entity, PilotGuns);
  }
  if (spec.pilotTurret) {
    PilotTurret.set(entity, mounts[0]);
    tag(world, entity, PilotTurret);
  }
  if (spec.recoil) {
    GunRecoil.set(entity, mounts[0].userData.barrel);
    tag(world, entity, GunRecoil);
  }
  if (model.userData.animateGun) tag(world, entity, AnimatedGun);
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
  pilots: readonly { id: string }[];
  mouseDirection: THREE.Vector3;
  localMotion(): VehicleMotion;
  remoteMotion(player: { id: string }): VehicleMotion;
  /** The rounds a remote shooter fired since the last frame (src/mechanics/machine-gun/client/remote-shots.view.ts). */
  remoteFired(
    model: THREE.Object3D,
    key: string,
    shooterId: string | null | undefined,
    motion: VehicleMotion,
    deltaSeconds: number,
    intervalSeconds: number,
    firing: boolean,
  ): Round[];
  bullet(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    colour: THREE.ColorRepresentation,
    owned: boolean,
    antiAircraft: boolean,
    tracer: THREE.Object3D | null,
    shot?: { shooter?: string; round: Round },
  ): void;
  vehicleColor(vehicle: Received['vehicle']): THREE.ColorRepresentation;
  gunRecoilFor(vehicleId: string): number;
  trackTankShots(): void;
}

/** The guns' systems, run after the fleet's on its world. */
export function createVehicleGuns(THREE: Three) {
  const forward = () => new THREE.Vector3(0, 0, -1);
  const directionOf = (motion: VehicleMotion) =>
    new THREE.Vector3().fromArray((motion.turretDirection as number[] | undefined) ?? [0, 0, -1]);
  const parentRotation = (mount: THREE.Object3D) =>
    mount.parent!.getWorldQuaternion(new THREE.Quaternion());
  const ammoOf = (received: Received, key: string) => received.vehicle.supplies?.ammo?.[key] ?? 0;

  function aimPilotTurrets(world: GameWorld, frame: GunsFrame): void {
    for (const slot of slots(world, [PilotTurret, Snapshot])) {
      const { vehicle, motion } = Snapshot.get(slot)!;
      const mount = PilotTurret.get(slot)!;
      const direction =
        vehicle.id === frame.drivenId ? frame.mouseDirection.clone() : directionOf(motion);
      aimGun(THREE, mount, direction, parentRotation(mount));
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
      model.userData.animateGun(deltaSeconds, frame.now < (model.userData.gunFiredUntil || 0));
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
        aimGun(THREE, turret.mount, directionOf(motion), parentRotation(turret.mount));
        if (local || !turret.gun) continue;
        const rounds = frame.remoteFired(
          model,
          turret.seat + ':' + player.id,
          player.id,
          motion,
          deltaSeconds,
          turret.gun.intervalSeconds / frame.fireRate,
          !!motion.fire && ammoOf(received, turret.gun.ammo) >= 1,
        );
        for (const round of rounds)
          frame.bullet(
            turret.origin.getWorldPosition(new THREE.Vector3()),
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

  // Without a received turret direction, the hull gun fires along the nose.
  const pilotDirection = (aim: PilotAim, model: THREE.Object3D, motion: VehicleMotion) =>
    aimPilotGun(
      THREE,
      aim === 'hullTurret' && !motion.turretDirection ? 'nose' : aim,
      model.quaternion,
      directionOf(motion),
    );

  /** The rounds another player fires from the pilot's seat. */
  function pilotGuns(world: GameWorld, deltaSeconds: number, frame: GunsFrame): void {
    for (const slot of slots(world, [PilotGuns, Snapshot, Model])) {
      const received = Snapshot.get(slot)!;
      const { vehicle, motion, pilot } = received;
      const gun = PilotGuns.get(slot)!;
      const model = Model.get(slot)!;
      const remote = vehicle.id !== frame.drivenId;
      const rounds = remote
        ? frame.remoteFired(
            model,
            'pilot:' + (pilot?.id || ''),
            gun.salvo ? null : pilot?.id,
            motion,
            deltaSeconds,
            gun.intervalSeconds / frame.fireRate,
            !!motion.fire && ammoOf(received, gun.ammo) >= 1,
          )
        : [];
      for (const round of rounds) {
        if (gun.salvo) {
          model.updateWorldMatrix(true, true);
          gun.salvos ??= new GunSalvos();
          gun.salvos.enqueue(
            vehicle.id,
            frame.now,
            Math.min(6, Math.floor(ammoOf(received, 'pilot'))),
          );
          continue;
        }
        const muzzle = nextPilotMuzzle(THREE, model);
        if (muzzle)
          frame.bullet(
            muzzle,
            pilotDirection(gun.aim, model, motion),
            frame.vehicleColor(vehicle),
            false,
            false,
            nearestWeaponMuzzle(THREE, model, muzzle),
            { shooter: pilot?.id, round },
          );
      }
      gun.salvos?.update(
        remote && motion.fire ? vehicle.id : null,
        frame.now,
        (muzzleIndex: number) =>
          frame.bullet(
            model.userData.muzzles[muzzleIndex].getWorldPosition(new THREE.Vector3()),
            forward().applyQuaternion(model.quaternion),
            frame.vehicleColor(vehicle),
            false,
            false,
            model.userData.muzzles[muzzleIndex],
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
