import type { Havok } from '../../../engine/physics/havok.ts';
import type { ControlFocus } from '../../../common/control-focus.ts';
import type { Gunfire } from '../../machine-gun/client/gunfire.frame.ts';
import type { Boarding } from '../../seating/client/boarding.frame.ts';
import type { HeavyWeapons } from '../../heavy-gun/client/heavy-weapons.frame.ts';
import type { VehicleMotion } from '../../vehicle/room-vehicle.components.ts';
import type { OfficeCollider } from '../../../world/office/office.view.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { createOffice } from '../../../world/office/office.view.ts';
import type { GameSound } from '../../sound/client/game-sound.sound.ts';
import type { FlightTuning } from '../../flight/flight-tuning.rules.ts';
import type { FleetView } from './fleet.view.ts';
import type { LocalPlayer } from '../../player/local-player.components.ts';
import type { DrivenState } from './fleet.view.ts';
import { VEHICLE_PROFILES } from '../../../catalog/vehicles.ts';
// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { PLANE_CRASH_IMPACT, type PlaneRig } from '../../flight/plane.physics.ts';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { clamp } from '../../../engine/clamp.ts';
import { eulerRotation, nodeData, orientationOf } from '../../../engine/render/scene-nodes.ts';
import { pilotGunOf, gunOf, triggerMagazine } from '../../magazine/armament.rules.ts';
import { advanceAutomaticFire } from '../../machine-gun/salvos.rules.ts';
import { airplaneSteering } from '../../../common/control-focus.ts';
import { flightInput } from '../../../common/control-focus.ts';
import { isRotorcraft, vehicleMagazines } from '../../../catalog/vehicles.ts';
import { mouseFlightControls } from '../../flight/mouse-flight.rules.ts';
import { poseWheels } from '../../flight/aircraft-wheels.view.ts';
import { aimPilotGun, pilotAim } from '../../machine-gun/client/vehicle-guns.system.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface PilotStepContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly airView: () => boolean;
  readonly canCapture: () => boolean;
  readonly colliders: OfficeCollider[];
  readonly controlFocus: ControlFocus;
  readonly crash: () => void;
  readonly fireHeavy: HeavyWeapons['fireHeavy'];
  readonly fleet: FleetView;
  readonly flightPassage: Boarding['flightPassage'];
  flightTuning: FlightTuning;
  readonly hasAmmo: () => boolean;
  readonly keys: Record<string, boolean>;
  readonly vehicleMotion: () => VehicleMotion | null;
  readonly localPlayer: LocalPlayer;
  me: TransformNode;
  readonly mouseDirection: Vector3;
  mouseFire: boolean;
  office: ReturnType<typeof createOffice>;
  readonly omega: Vector3;
  havok: Havok | null;
  readonly remainingFuel: Boarding['remainingFuel'];
  readonly shoot: Gunfire['shoot'];
  snap: RoomSnapshot | null;
  readonly sound: GameSound;
  readonly velocity: Vector3;
}

export function createPilotStep(ctx: PilotStepContext) {
  function physics(deltaSeconds: number) {
    if (ctx.localPlayer.respawnAt || ctx.localPlayer.onFoot || !ctx.localPlayer.vehicle) return;
    if (isRotorcraft(ctx.localPlayer.vehicle.type)) {
      if (ctx.localPlayer.seat !== 'pilot') return;
      const active = ctx.controlFocus.active && ctx.canCapture();
      // Vertical view: keyboard only, the mouse no longer steers.
      const keyboardOnly = ctx.airView();
      const state = {
        ...ctx.vehicleMotion()!,
        collective: ctx.localPlayer.heliCollective,
        rotorPower: ctx.localPlayer.heliRotorPower,
        fuelAvailable: ctx.remainingFuel() > 0,
      };
      const collective = active
        ? Number(!!(ctx.keys.ShiftLeft || ctx.keys.ShiftRight)) -
          Number(!!(ctx.keys.ControlLeft || ctx.keys.ControlRight))
        : 0;
      // Z/S force the pitch and Q/D force the roll, each on its own: without
      // Z/S the pitch keeps following the mouse height (orbiting a target).
      const pitchKeys = ctx.keys.KeyS || ctx.keys.ArrowDown || ctx.keys.KeyZ || ctx.keys.ArrowUp;
      const rollKeys = ctx.keys.KeyQ || ctx.keys.ArrowLeft || ctx.keys.KeyD || ctx.keys.ArrowRight;
      const heliControls = {
        collective,
        pitch:
          active && !pitchKeys && !keyboardOnly
            ? undefined
            : active
              ? Number(!!(ctx.keys.KeyS || ctx.keys.ArrowDown)) -
                Number(!!(ctx.keys.KeyZ || ctx.keys.ArrowUp))
              : 0,
        roll:
          active && !rollKeys && !keyboardOnly
            ? undefined
            : active
              ? Number(!!(ctx.keys.KeyQ || ctx.keys.ArrowLeft)) -
                Number(!!(ctx.keys.KeyD || ctx.keys.ArrowRight))
              : 0,
        direction: active && !keyboardOnly ? ctx.mouseDirection.asArray() : null,
        yaw: keyboardOnly && active ? Number(!!ctx.keys.KeyE) - Number(!!ctx.keys.KeyA) : 0,
      };
      // The physics engine flies it (src/mechanics/rotor/helicopter.physics.ts), in the client's ECS world.
      {
        ctx.fleet.usePhysics(ctx.havok!, ctx.colliders);
        state.omega = ctx.omega.applyRotationQuaternion(orientationOf(ctx.me)).asArray();
        ctx.fleet.drive(
          ctx.localPlayer.vehicle,
          state,
          heliControls,
          Math.min(deltaSeconds, 0.1),
          ctx.office.decor,
        );
        Vector3.FromArrayToRef(state.omega, 0, ctx.omega).applyRotationQuaternionInPlace(
          Quaternion.Inverse(Quaternion.FromArray(state.q)),
        );
      }
      {
        const at = { x: state.p[0], y: state.p[1], z: state.p[2] };
        if (ctx.flightPassage(ctx.me.position.y, at)) state.p = [at.x, at.y, at.z];
      }
      if (keyboardOnly)
        ctx.mouseDirection.set(0, 0, -1).applyRotationQuaternionInPlace(orientationOf(ctx.me));
      if (state.hp <= 0) {
        ctx.crash();
        return;
      }
      Vector3.FromArrayToRef(state.p, 0, ctx.me.position);
      orientationOf(ctx.me).copyFromFloats(state.q[0], state.q[1], state.q[2], state.q[3]);
      Vector3.FromArrayToRef(state.v, 0, ctx.velocity);
      ctx.localPlayer.heliCollective = state.collective;
      ctx.localPlayer.heliRotorPower = state.rotorPower;
      ctx.localPlayer.vehicle.state.collective = state.collective;
      ctx.localPlayer.landed = state.landed;
      ctx.localPlayer.gas = state.gas;
      ctx.localPlayer.shooting = false;
      // The pilot's trigger fires a heavy weapon (the helicopter's rockets), if it has one.
      const magazines = vehicleMagazines(ctx.localPlayer.vehicle.type),
        trigger = triggerMagazine(magazines, 'pilot');
      if (trigger && !gunOf(magazines, trigger) && active && !ctx.keys.KeyC && ctx.mouseFire)
        ctx.fireHeavy(trigger);
      return;
    }
    if (VEHICLE_PROFILES[ctx.localPlayer.vehicle.type].wheels) {
      const active = ctx.controlFocus.active && ctx.canCapture(),
        manual = flightInput(ctx.keys, active);
      const state = { ...ctx.vehicleMotion()!, fuelAvailable: ctx.remainingFuel() > 0 };
      const drive = { forward: -manual.pitch, turn: manual.roll || -manual.yaw };
      ctx.fleet.usePhysics(ctx.havok!, ctx.colliders);
      ctx.fleet.drive(ctx.localPlayer.vehicle, state, drive, deltaSeconds, ctx.office.decor);
      if (state.hp <= 0) {
        ctx.crash();
        return;
      }
      Vector3.FromArrayToRef(state.p, 0, ctx.me.position);
      orientationOf(ctx.me).copyFromFloats(state.q[0], state.q[1], state.q[2], state.q[3]);
      Vector3.FromArrayToRef(state.v, 0, ctx.velocity);
      ctx.localPlayer.vehicle.state.trailerAngle = state.trailerAngle || 0;
      ctx.localPlayer.vehicle.state.trailerPitch = state.trailerPitch || 0;
      ctx.localPlayer.vehicle.state.steer = state.steer || 0;
      const trailer: TransformNode | undefined = nodeData(ctx.me).trailer;
      if (trailer) eulerRotation(trailer).set(state.trailerPitch || 0, state.trailerAngle || 0, 0);
      ctx.localPlayer.landed = state.landed;
      ctx.localPlayer.gas = state.gas;
      const type = ctx.localPlayer.vehicle.type,
        gun = pilotGunOf(vehicleMagazines(type));
      ctx.localPlayer.shooting = !!gun && active && ctx.hasAmmo() && ctx.mouseFire;
      const burst = advanceAutomaticFire(
        ctx.localPlayer.cooldown,
        deltaSeconds,
        (gun?.intervalSeconds ?? 0) * (1 / (ctx.snap?.balance?.fireRate ?? 1)),
        ctx.localPlayer.shooting,
      );
      ctx.localPlayer.cooldown = burst.cooldown;
      for (let shot = 0; shot < burst.shots; shot++)
        ctx.shoot(
          aimPilotGun(
            pilotAim(ctx.fleet.entity(ctx.localPlayer.vehicle.id)),
            orientationOf(ctx.me),
            ctx.mouseDirection,
          ),
        );
      return;
    }
    const active = ctx.controlFocus.active && ctx.canCapture();
    const manual = flightInput(ctx.keys, active);
    if (active && ctx.keys.Space && ctx.localPlayer.vehicle.supplies.ammo.bomb !== undefined)
      ctx.fireHeavy('bomb');
    const assisted = active;
    const auto = assisted
      ? mouseFlightControls(
          { q: orientationOf(ctx.me), omega: ctx.omega, direction: ctx.mouseDirection },
          ctx.flightTuning,
        )
      : { pitch: 0, roll: 0, yaw: 0 };
    const steering = airplaneSteering(auto, manual);
    const { pitch, roll, yaw } = steering;
    ctx.localPlayer.gas = clamp(ctx.localPlayer.gas + manual.throttle * deltaSeconds * 0.4, 0, 1);
    let forward, stall, previousPosition, landing;
    ctx.fleet.usePhysics(ctx.havok!, ctx.colliders);
    // The rig writes back whether the aircraft rests on its wheels and its last impact.
    const state: DrivenState & { omega: number[]; landed?: boolean; impact?: number } = {
      p: ctx.me.position.asArray(),
      q: orientationOf(ctx.me).asArray(),
      v: ctx.velocity.asArray(),
      omega: ctx.omega.applyRotationQuaternion(orientationOf(ctx.me)).asArray(),
      hp: ctx.localPlayer.hp,
      gas: ctx.localPlayer.gas,
      fuelAvailable: ctx.localPlayer.engine && ctx.remainingFuel() > 0,
    };
    previousPosition = ctx.me.position.clone();
    ctx.fleet.drive(
      ctx.localPlayer.vehicle,
      state,
      { pitch, roll, yaw },
      Math.min(deltaSeconds, 0.1),
      ctx.office.decor,
    );
    // A plane's rig: this branch only runs aboard a plane.
    const planeRig = ctx.fleet.drivenRig() as PlaneRig;
    Vector3.FromArrayToRef(state.p, 0, ctx.me.position);
    orientationOf(ctx.me).copyFromFloats(state.q[0], state.q[1], state.q[2], state.q[3]);
    Vector3.FromArrayToRef(state.v, 0, ctx.velocity);
    // The instructor reads body rates; the engine keeps the angular velocity in the world.
    Vector3.FromArrayToRef(state.omega, 0, ctx.omega).applyRotationQuaternionInPlace(
      Quaternion.Inverse(orientationOf(ctx.me)),
    );
    forward = new Vector3(0, 0, -1).applyRotationQuaternionInPlace(orientationOf(ctx.me));
    // The wheels follow the springs and turn with the ground speed.
    poseWheels(
      ctx.me,
      planeRig.compression,
      state.landed
        ? (-ctx.velocity.dot(forward) * deltaSeconds) /
            ((nodeData(ctx.me).wheelRadius ?? 0.285) * ACTOR_UNIT)
        : 0,
    );
    stall = planeRig.stall;
    const impact = state.impact ?? 0;
    landing = {
      landed: state.landed,
      hard: impact > PLANE_CRASH_IMPACT,
      impact,
    };
    ctx.localPlayer.landed = !!state.landed;
    for (const prop of (nodeData(ctx.me).props ?? []) as TransformNode[])
      eulerRotation(prop).z +=
        deltaSeconds *
        ctx.localPlayer.gas *
        (ctx.localPlayer.engine && ctx.remainingFuel() > 0 ? 70 : 0);
    ctx.$('stallWarning').classList.toggle('hidden', stall > 0.8);
    const gun = pilotGunOf(vehicleMagazines(ctx.localPlayer.vehicle.type));
    ctx.localPlayer.shooting = !!gun && active && ctx.hasAmmo() && ctx.mouseFire;
    const burst = advanceAutomaticFire(
      ctx.localPlayer.cooldown,
      deltaSeconds,
      (gun?.intervalSeconds ?? 0) * (1 / (ctx.snap?.balance?.fireRate ?? 1)),
      ctx.localPlayer.shooting && ctx.localPlayer.hp > 0,
    );
    ctx.localPlayer.cooldown = burst.cooldown;
    for (let shot = 0; shot < burst.shots; shot++) ctx.shoot(forward);
    ctx.localPlayer.damageCd -= deltaSeconds;
    const position = ctx.me.position;
    // Through the clouds into Saint Pierre's sky and back (src/mechanics/base/sky-passage.rules.ts).
    if (ctx.flightPassage(previousPosition.y, position)) previousPosition.copyFrom(position);
    // Only the physics engine's contacts (walls and floor included) hurt: the speed change of
    // the contact is the damage, and nothing else moves the aircraft.
    const collision = landing.impact > 2.5;
    // A destroying impact never waits for the cooldown of a lighter one.
    if (collision && (ctx.localPlayer.damageCd <= 0 || landing.hard)) {
      const impact = landing.impact * 2;
      ctx.sound.play(impact > 30 ? 'crash' : 'impact', position, { ref: 12 });
      ctx.localPlayer.hp = Math.max(0, ctx.localPlayer.hp - impact * 2.1);
      ctx.localPlayer.damageCd = 0.65;
      if (ctx.localPlayer.hp <= 0 || impact > 30) {
        ctx.crash();
        return;
      }
    }
  }
  return { physics };
}

/** The functions this module gives the game. */
export type PilotStep = ReturnType<typeof createPilotStep>;
