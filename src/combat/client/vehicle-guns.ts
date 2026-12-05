// The guns of the room's vehicles on a client (docs/ecs.md): what a vehicle type carries is
// data (`VEHICLE_GUNS`), given to its entity as components when it appears
// (src/vehicles/client/fleet-view.ts); the systems below aim the turrets and replay the rounds
// the other players fire, without asking a vehicle its type.
import type * as THREE from 'three/webgpu';
import { Refs, defineTag, slots, tag, type Entity, type GameWorld } from '../../engine/ecs/ecs.ts';
import type { Three } from '../../common/types.ts';
import { pilotFireInterval, type VehicleType } from '../../vehicles/fleet.ts';
import { HELI } from '../../vehicles/helicopter.ts';
import { MAGAZINES } from '../armament.ts';
import { aimGun } from '../../office/sortie.ts';
import { applyGunRecoil } from '../../vehicles/tank-recoil.ts';
import { hullGunDirection } from '../../vehicles/hull-gun.ts';
import { nearestWeaponMuzzle, nextPilotMuzzle } from '../muzzle.ts';
import { GunSalvos } from '../salvos.ts';
import { Model } from '../../engine/render/model-component.ts';
import { Snapshot, type Received, type VehicleMotion } from '../../vehicles/client/fleet-view.ts';

/** A turret crewed from a seat; its index is the model's turret of the same rank. */
interface TurretGun {
  seat: string;
  /** Supply key of its rounds. */
  ammo: string;
  intervalSeconds: number;
  /** Fires from the coaxial muzzle of its mount (the tank's cannon seat). */
  coaxial?: boolean;
}
/** How the pilot's gun points: the pilot's turret, the tank's hull gun, or the nose. */
export type PilotAim = 'turret' | 'hullTurret' | 'nose';
interface PilotGun {
  intervalSeconds: number;
  aim: PilotAim;
  /** Six-gun salvos on a cadence of their own (the Spitfire). */
  salvo?: boolean;
}
interface VehicleGunsSpec {
  turrets?: readonly TurretGun[];
  /** None for the bombers: their pilot drops bombs. */
  pilot: PilotGun | null;
  /** The pilot aims the first turret (the Castor). */
  pilotTurret?: boolean;
  /** The first turret's barrel recoils on its shots (the tank). */
  recoil?: boolean;
}

const GUNNER_INTERVAL_SECONDS = 0.09;
const gunner = (seat: string, intervalSeconds = GUNNER_INTERVAL_SECONDS): TurretGun => ({
  seat,
  ammo: seat,
  intervalSeconds,
});
const nose = (type: VehicleType): PilotGun => ({
  intervalSeconds: pilotFireInterval(type),
  aim: 'nose',
});

export const VEHICLE_GUNS: Readonly<Record<VehicleType, VehicleGunsSpec>> = {
  fighter: { pilot: nose('fighter') },
  lightfighter: { pilot: nose('lightfighter') },
  interceptor: { pilot: nose('interceptor') },
  spitfire: { pilot: { ...nose('spitfire'), salvo: true } },
  bomber: { turrets: [gunner('dorsal')], pilot: null },
  medbomber: { turrets: [gunner('dorsal'), gunner('tail'), gunner('ventral')], pilot: null },
  helicopter: { turrets: [gunner('copilot', HELI.gunInterval)], pilot: nose('helicopter') },
  flaktruck: { turrets: [gunner('cannon')], pilot: nose('flaktruck') },
  tank: {
    turrets: [
      {
        seat: 'cannon',
        ammo: 'coax',
        intervalSeconds: MAGAZINES.tank.coax.gun!.intervalSeconds,
        coaxial: true,
      },
      gunner('top', MAGAZINES.tank.top.gun!.intervalSeconds),
    ],
    pilot: { intervalSeconds: pilotFireInterval('tank'), aim: 'hullTurret' },
    recoil: true,
  },
  castor: {
    pilot: { intervalSeconds: MAGAZINES.castor.pilot.gun!.intervalSeconds, aim: 'turret' },
    pilotTurret: true,
  },
  flyingcastor: { pilot: nose('flyingcastor') },
};

const GUNS_BY_TYPE: Readonly<Record<string, VehicleGunsSpec | undefined>> = VEHICLE_GUNS;

/** How the pilot's gun of a vehicle type points (`nose` when it has none). */
export const pilotAim = (type: string | undefined): PilotAim =>
  (type === undefined ? undefined : GUNS_BY_TYPE[type]?.pilot?.aim) ?? 'nose';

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

interface MountedTurret extends TurretGun {
  mount: THREE.Object3D;
  /** Where its rounds leave, and the node its tracer starts from. */
  origin: THREE.Object3D;
  tracer: THREE.Object3D;
}
export const Turrets = new Refs<MountedTurret[]>();
export const PilotGuns = new Refs<PilotGun & { salvos?: GunSalvos }>();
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
      spec.turrets.map((gun, turretIndex) => {
        const mount = mounts[turretIndex];
        const coaxial = gun.coaxial ? mount.userData.coaxMuzzle : null;
        return {
          ...gun,
          mount,
          origin: coaxial ?? mount.userData.muzzle,
          tracer: coaxial ?? mount.userData.muzzles?.[0] ?? mount.userData.muzzle,
        };
      }),
    );
    tag(world, entity, Turrets);
  }
  if (spec.pilot) {
    PilotGuns.set(entity, { ...spec.pilot });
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
  /** The rounds a remote shooter fired since the last frame (src/combat/client/remote-shots.ts). */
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
        if (local) continue;
        const rounds = frame.remoteFired(
          model,
          turret.seat + ':' + player.id,
          player.id,
          motion,
          deltaSeconds,
          turret.intervalSeconds / frame.fireRate,
          !!motion.fire && ammoOf(received, turret.ammo) >= 1,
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
            !!motion.fire && ammoOf(received, 'pilot') >= 1,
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
