import { VEHICLE_PROFILES } from '../fleet.ts';
// Moved out of client.js with its state passed as a context (docs/code-structure.md).
import { ACTOR_UNIT } from '../../common/scale.ts';
import { FIXED_DCA } from '../../defenses/fixed-dca.ts';
import { FORTIFICATIONS } from '../../defenses/ground-fortifications.ts';
import { GunSalvos } from '../../combat/salvos.ts';
import { HEAVY } from '../../combat/armament.ts';
import { HELI } from '../helicopter.ts';
import { HOWITZER } from '../../defenses/client/howitzer-model.ts';
import { MAP } from '../../common/scale.ts';
import { PLANE_TYPES } from '../plane-physics.ts';
import { PoseSmoother } from '../../engine/net/pose-smoother.ts';
import { SEAT_NAMES } from '../fleet.ts';
import * as THREE from 'three/webgpu';
import { TANK_GUN_MAX_PITCH } from '../../combat/armament.ts';
import { TANK_MG } from '../../combat/armament.ts';
import { TRACER_COLOR } from '../../combat/tracers.ts';
import { VEHICLES } from '../fleet.ts';
import { advanceAutomaticFire } from '../../combat/salvos.ts';
import { advanceFuse } from '../../combat/equipment-controls.ts';
import { aimGun } from '../../office/sortie.ts';
import { animateRunningGear } from './running-gear.ts';
import { applyGunRecoil } from '../tank-recoil.ts';
import { availableShell } from '../../combat/armament.ts';
import { damageRatio } from '../engine-smoke.ts';
import { formatDistance } from '../../common/units.ts';
import { gunnerView } from '../../office/sortie.ts';
import { headingOf } from '../../economy/airdrop.ts';
import { heavyDcaMuzzle } from '../../defenses/fixed-dca.ts';
import { howitzerMuzzle } from '../../defenses/howitzer-geometry.ts';
import { hullGunDirection } from '../hull-gun.ts';
import { isBomber } from '../fleet.ts';
import { isFixedDca } from '../../defenses/fixed-dca.ts';
import { isPassengerSeat } from '../fleet.ts';
import { nearestWeaponMuzzle } from '../../combat/muzzle.ts';
import { nextPilotMuzzle } from '../../combat/muzzle.ts';
import { paintVehicle } from './vehicle-livery.ts';
import { parkedCompression } from '../aircraft-wheels.ts';
import { pilotFireInterval } from '../fleet.ts';
import { planeSpec } from '../plane-physics.ts';
import { poseWheels } from '../aircraft-wheels.ts';
import { positionHeavyFlakSight } from '../../defenses/client/fixed-dca-model.ts';
import { rangeReadout } from '../../combat/equipment-controls.ts';
import { serviceZoneList } from '../../economy/service-zones.ts';
import { spreadDirection } from '../../combat/combat.ts';
import { stepHeliAim } from '../helicopter.ts';
import { tankSight } from '../tank-view.ts';
import { updateInscriptions } from './vehicle-livery.ts';
import { vehicleUnit } from '../fleet.ts';

/** What these functions read from the game: $, accept, action, activeTransfer, airRibbons, airView, airViewCamera, aircraftFire, api, boardingOpen, bullet, camera, canCapture, clampTurretPitch, clockOffset, combatEffects, controlFocus, crewRenderKey, currentAmmoKey, engineSmoke, fireHeavy, fireRapidDca, fleetModels, followClear, freeLook, gunRecoilFor, hasAmmo, heliGunnerView, heliTurretAim, id, joined, keys, launchLocal, localMotion, localPlayer, localShots, makeBomber, makeCastor, makeFlakTruck, makeFlyingCastor, makeHelicopter, makeLightFighter, makeMediumBomber, makePlane, makeSpitfire, makeStuka, makeTank, me, mouseDirection, mouseFire, notify, others, paperContext, poseSmoothers, postHighlights, releaseMouse, remainingFuel, remoteFired, remoteMotion, renderPaper, scene, selfBase, serverClock, serviceZones, shotSequence, snap, solids, sound, stationLabel, stations, tankCannonSeat, trackTankShots, turretAim, turretDirection, turrets, uiWeaponFire, useHeliMissile, vehicleColor, vel, weaponDirection, wearAppearance. */
export function createVehicleFrame(ctx: any) {
  function updateVehicles(deltaSeconds: any) {
    const visible = ctx.joined && !ctx.localPlayer.respawnAt,
      crew = !!ctx.localPlayer.vehicle && ctx.localPlayer.seat !== 'pilot';
    ctx.$('sortieControls').classList.toggle('hidden', !visible);
    ctx
      .$('parachuteToggle')
      .classList.toggle(
        'hidden',
        !visible ||
          !!ctx.localPlayer.vehicle ||
          ctx.localPlayer.turret >= 0 ||
          ctx.selfBase()?.grounded !== false,
      );
    ctx.$('parachuteToggle').textContent = ctx.selfBase()?.parachute
      ? 'Replier · Espace'
      : 'Parachute · Espace';
    ctx.$('vehicleInteract').classList.toggle('hidden', ctx.localPlayer.turret < 0);
    ctx
      .$('turretFire')
      .classList.toggle(
        'hidden',
        ctx.localPlayer.turret < 0 && (!crew || isPassengerSeat(ctx.localPlayer.seat)),
      );
    // Only the DCA has a time fuse; the heavy gun has none.
    ctx
      .$('flakControls')
      .classList.toggle(
        'hidden',
        ctx.localPlayer.turret < 0 || ctx.stations[ctx.localPlayer.turret]?.kind !== 'dca',
      );
    ctx.$('fuseDistance').textContent =
      formatDistance(MAP.metres(rangeReadout(ctx.localPlayer.flakRange).metres)) +
      ' · Shift / Ctrl';
    const occupiedStation =
      ctx.localPlayer.turret >= 0 ? ctx.stations[ctx.localPlayer.turret] : null;
    ctx.$('vehicleState').textContent =
      ctx.localPlayer.turret >= 0
        ? ctx.stationLabel(occupiedStation) +
          ' · ' +
          Math.round(occupiedStation.hp ?? ctx.localPlayer.hp) +
          ' PV · ' +
          (occupiedStation.kind === 'dcaRapid' ? 'Balles ' : 'Obus ') +
          Math.floor(occupiedStation.ammo ?? 0) +
          '/' +
          (FORTIFICATIONS[occupiedStation.kind as keyof typeof FORTIFICATIONS]?.ammo ??
            FIXED_DCA[occupiedStation.kind as keyof typeof FIXED_DCA]?.ammo ??
            0)
        : ctx.localPlayer.vehicle
          ? VEHICLES[ctx.localPlayer.vehicle.type as keyof typeof VEHICLES].name +
            ' · ' +
            SEAT_NAMES[ctx.localPlayer.seat as keyof typeof SEAT_NAMES] +
            ' · ' +
            Math.round(ctx.localPlayer.hp) +
            ' PV · Carburant ' +
            Math.ceil(ctx.remainingFuel()) +
            ' s · Munitions ' +
            (ctx.localPlayer.vehicle.supplies?.ammo[ctx.currentAmmoKey()] !== undefined
              ? ctx.aircraftFire.available(
                  ctx.localPlayer.vehicle.id,
                  ctx.localPlayer.seat,
                  ctx.localPlayer.vehicle.supplies,
                  ctx.currentAmmoKey(),
                )
              : '—') +
            (ctx.localPlayer.vehicle.supplies?.ammo.bomb !== undefined
              ? ' · Bombes ' + Math.floor(ctx.localPlayer.vehicle.supplies.ammo.bomb) + ' · Espace'
              : '') +
            (ctx.localPlayer.vehicle.type === 'tank'
              ? ' · HE ' +
                Math.floor(ctx.localPlayer.vehicle.supplies.ammo.he) +
                ' / AP ' +
                Math.floor(ctx.localPlayer.vehicle.supplies.ammo.ap) +
                ' · Actif ' +
                (availableShell(
                  ctx.localPlayer.vehicle.supplies.ammo,
                  ctx.localPlayer.selectedShell,
                ) || 'vide') +
                ' · Clic : canon · Espace : coaxiale'
              : '') +
            (ctx.localPlayer.vehicle.supplies?.servicing ? ' · Ravitaillement' : '')
          : ctx.selfBase()?.parachute
            ? 'Descente sous voile'
            : 'Échelle ' + MAP.numerator + '/' + MAP.denominator + ' · À pied';
    if (!visible) return;
    // Castor volant passengers: no gun, a chase view they turn with the mouse
    // (or the vertical view, V).
    if (crew && isPassengerSeat(ctx.localPlayer.seat)) {
      ctx.me.visible = true;
      ctx.$('crosshair').classList.toggle('hidden', !ctx.airView());
      if (ctx.airView()) ctx.airViewCamera(deltaSeconds);
      else {
        const orbit = new THREE.Quaternion()
          .setFromAxisAngle(new THREE.Vector3(0, 1, 0), headingOf(ctx.me.quaternion.toArray()))
          .multiply(
            new THREE.Quaternion().setFromEuler(
              new THREE.Euler(
                THREE.MathUtils.clamp(ctx.turretAim.pitch, -1.2, 0.6),
                ctx.turretAim.yaw,
                0,
                'YXZ',
              ),
            ),
          );
        ctx.followClear(
          ctx.me.position,
          ctx.me.position
            .clone()
            .add(new THREE.Vector3(0, 7, 21).multiplyScalar(ACTOR_UNIT).applyQuaternion(orbit)),
          ctx.vel,
          deltaSeconds,
        );
        ctx.camera.up.set(0, 1, 0);
        ctx.camera.lookAt(
          ctx.me.position
            .clone()
            .add(new THREE.Vector3(0, 0, -60).multiplyScalar(ACTOR_UNIT).applyQuaternion(orbit)),
        );
      }
    } else if (crew) {
      if (ctx.localPlayer.vehicle.type === 'helicopter' && ctx.localPlayer.seat === 'copilot') {
        // Space: the guided missile (a second press detonates it); the click keeps the MG.
        const pressed = !!ctx.keys.Space && ctx.controlFocus.active && ctx.canCapture();
        if (pressed && !ctx.localPlayer.missilePressed) ctx.useHeliMissile();
        ctx.localPlayer.missilePressed = pressed;
      } else ctx.localPlayer.missilePressed = false;
      const observing =
        ctx.localPlayer.vehicle.type === 'tank' &&
        ctx.localPlayer.seat === 'cannon' &&
        !!ctx.keys.KeyC &&
        ctx.controlFocus.active;
      if (
        ['tank', 'flaktruck'].includes(ctx.localPlayer.vehicle.type) &&
        ctx.localPlayer.seat === 'cannon' &&
        (ctx.mouseFire || ctx.uiWeaponFire) &&
        !observing &&
        ctx.canCapture()
      )
        ctx.fireHeavy();
      if (ctx.controlFocus.active && !observing) {
        ctx.turretAim.pitch = ctx.clampTurretPitch(
          ctx.turretAim.pitch,
          ctx.localPlayer.seat === 'ventral'
            ? -1.5
            : ctx.localPlayer.vehicle?.type === 'helicopter'
              ? HELI.minPitch
              : ctx.localPlayer.vehicle?.type === 'tank'
                ? -0.65
                : -0.05,
          ctx.localPlayer.seat === 'ventral'
            ? -0.05
            : ctx.localPlayer.vehicle?.type === 'helicopter'
              ? HELI.maxPitch
              : ctx.tankCannonSeat()
                ? TANK_GUN_MAX_PITCH
                : 1.2,
        );
      }
      if (ctx.localPlayer.vehicle.type === 'helicopter' && ctx.localPlayer.seat === 'copilot') {
        if (ctx.controlFocus.active && ctx.canCapture())
          stepHeliAim(ctx.heliTurretAim, ctx.turretAim, deltaSeconds);
        else Object.assign(ctx.turretAim, ctx.heliTurretAim);
      }
      const dir = ctx.weaponDirection(),
        mount =
          ctx.me.userData.turrets[
            ctx.localPlayer.seat === 'ventral'
              ? 2
              : ctx.localPlayer.seat === 'tail' || ctx.localPlayer.seat === 'top'
                ? 1
                : 0
          ],
        up = new THREE.Vector3(0, 1, 0).applyQuaternion(ctx.me.quaternion);
      aimGun(THREE, mount, dir, mount.parent.getWorldQuaternion(new THREE.Quaternion()));
      if (ctx.localPlayer.vehicle.type === 'tank' && ctx.localPlayer.seat === 'cannon') {
        applyGunRecoil(mount.userData.barrel, ctx.gunRecoilFor(ctx.localPlayer.vehicle.id));
        mount.updateWorldMatrix(true, true);
      }
      const scoped =
        ['tank', 'flaktruck'].includes(ctx.localPlayer.vehicle.type) &&
        ctx.localPlayer.seat === 'cannon';
      const view =
        ctx.localPlayer.vehicle.type === 'helicopter'
          ? ctx.heliGunnerView(mount, dir, up)
          : scoped
            ? tankSight(THREE, mount, dir, up, observing ? ctx.freeLook : null)
            : gunnerView(THREE, mount, dir, up, ctx.localPlayer.seat === 'ventral');
      if (scoped)
        ctx.me.visible = true; // the gun and the hull stay in view, over the shoulder
      else if (ctx.localPlayer.vehicle.type === 'helicopter') ctx.me.visible = true;
      ctx.camera.position.copy(view.eye);
      ctx.camera.up.copy(up);
      if (ctx.localPlayer.vehicle.type === 'flaktruck')
        mount.userData.pitch.getWorldQuaternion(ctx.camera.quaternion);
      else ctx.camera.lookAt(view.target);
      ctx.$('crosshair').classList.remove('hidden', 'offscreen');
      ctx.localPlayer.shooting =
        ctx.localPlayer.vehicle.type !== 'flaktruck' &&
        !observing &&
        // The tank gunner's Space is the coaxial MG (secondary); everyone else fires with the click.
        ((ctx.controlFocus.active && (scoped ? ctx.keys.Space : ctx.mouseFire)) ||
          (!scoped && ctx.uiWeaponFire)) &&
        ctx.canCapture() &&
        ctx.hasAmmo();
      const burst = advanceAutomaticFire(
        ctx.localPlayer.cooldown,
        deltaSeconds,
        (ctx.localPlayer.vehicle.type === 'helicopter'
          ? HELI.gunInterval
          : ctx.localPlayer.vehicle.type === 'tank'
            ? TANK_MG[ctx.currentAmmoKey() as keyof typeof TANK_MG].interval
            : 0.09) *
          (1 / (ctx.snap?.balance?.fireRate ?? 1)),
        ctx.localPlayer.shooting,
      );
      ctx.localPlayer.cooldown = burst.cooldown;
      for (let shot = 0; shot < burst.shots; shot++)
        ctx.bullet(view.muzzle, spreadDirection(THREE, dir), TRACER_COLOR, true);
    }
    for (let index = 0; index < ctx.turrets.length; index++) {
      const gun = ctx.turrets[index];
      if (!gun) continue;
      const station = ctx.stations[index],
        occupant = ctx.snap?.pilots.find(
          (pilot: any) =>
            pilot.life === 'alive' && pilot.mode === 'turret' && pilot.state.turret === index,
        );
      const heavyDca = station.kind === 'dcaHeavy';
      const self = index === ctx.localPlayer.turret;
      gun.userData.person.visible = !!occupant && isFixedDca(station.kind) && !(self && heavyDca);
      if (gun.userData.person.visible) {
        ctx.wearAppearance(gun.userData.person, occupant.id);
        gun.userData.person.userData.animate?.(deltaSeconds, { seated: true });
      }
      const howitzer = gun.userData.howitzer;
      howitzer?.tick(deltaSeconds); // recoil keeps returning to battery after the gunner leaves
      if (!self && !occupant) {
        gun.userData.rapidCooldown = 0;
        gun.userData.rapidQueue?.clear();
        continue;
      }
      const motion = self ? null : ctx.remoteMotion(occupant);
      let dir = self
        ? ctx.turretDirection()
        : new THREE.Vector3().fromArray(motion.turretDirection || [0, 0.3, -1]).normalize();
      // Issue #113: the howitzer slews at its traverse/elevation rates and fires
      // where its barrel really points; other guns follow the aim directly.
      if (howitzer) dir = howitzer.aim(deltaSeconds, dir, gun.quaternion);
      else {
        gun.userData.yaw.userData.pitch = gun.userData.pitch;
        aimGun(THREE, gun.userData.yaw, dir, gun.quaternion);
      }
      gun.updateWorldMatrix(true, true);
      const muzzleNode = gun.userData.muzzles[gun.userData.barrel % gun.userData.muzzles.length];
      const muzzle = muzzleNode.getWorldPosition(new THREE.Vector3());
      const interval =
        (FORTIFICATIONS[station.kind as keyof typeof FORTIFICATIONS]?.interval ??
          FIXED_DCA[station.kind as keyof typeof FIXED_DCA]?.interval) /
        (ctx.snap?.balance?.fireRate ?? 1);
      if (self) {
        if (ctx.controlFocus.active) {
          if (station.kind === 'dca')
            ctx.localPlayer.flakRange = advanceFuse(
              ctx.localPlayer.flakRange,
              ctx.keys,
              deltaSeconds,
            );
          ctx.turretAim.pitch = ctx.clampTurretPitch(
            ctx.turretAim.pitch,
            howitzer ? HOWITZER.minPitch : -0.1,
            howitzer ? HOWITZER.maxPitch : 1.35,
          );
        }
        ctx.camera.up.set(0, 1, 0);
        if (howitzer) {
          // Gunner's view from behind the breech, looking where the crew aims.
          const aim = ctx.turretDirection(),
            back = new THREE.Vector3(aim.x, 0, aim.z).normalize();
          ctx.camera.position
            .set(station.x, station.y + MAP.metres(2.6), station.z)
            .addScaledVector(back, -MAP.metres(4.5));
          ctx.camera.lookAt(ctx.camera.position.clone().addScaledVector(aim, MAP.metres(100)));
        } else if (heavyDca) {
          positionHeavyFlakSight(THREE, ctx.camera, gun);
        } else {
          ctx.camera.position.set(station.x, station.y + MAP.metres(5), station.z);
          if (isFixedDca(station.kind))
            gun.userData.pitch.getWorldQuaternion(ctx.camera.quaternion);
          else ctx.camera.lookAt(ctx.camera.position.clone().addScaledVector(dir, MAP.metres(100)));
        }
        ctx.localPlayer.shooting =
          ((ctx.controlFocus.active && ctx.mouseFire) || ctx.uiWeaponFire) &&
          (station.ammo ?? 0) >= 1;
        if (station.kind === 'dcaRapid') {
          ctx.fireRapidDca(
            station,
            gun,
            dir,
            deltaSeconds,
            interval,
            ctx.localPlayer.shooting,
            true,
          );
        } else if (ctx.localPlayer.shooting && performance.now() > gun.userData.shotAt) {
          gun.userData.shotAt = performance.now() + interval * 1000;
          gun.userData.barrel++;
          const incarnation = ctx.snap.pilots.find(
            (pilot: any) => pilot.id === ctx.id,
          )?.incarnation;
          if (howitzer || heavyDca) {
            howitzer?.fire();
            const weapon = heavyDca ? 'dcaHeavy' : 'antitank';
            ctx.combatEffects.muzzle(muzzle, dir, muzzleNode);
            ctx.sound.play('flak', muzzle, { ref: 35 });
            const shot = ctx.id + ':' + weapon + ':' + ++ctx.shotSequence,
              aim = dir.clone().normalize().toArray(),
              launchAt = ctx.serverClock.now(performance.now()) ?? Date.now() + ctx.clockOffset;
            ctx.launchLocal({
              shot,
              weapon,
              vehicle: null,
              station: index,
              shooter: ctx.id,
              p: heavyDca ? heavyDcaMuzzle(station, aim) : howitzerMuzzle(station, aim),
              ...(heavyDca ? { proximity: ctx.localPlayer.mobileProximity } : {}),
              v: aim.map((v: any) => v * HEAVY[weapon].speed),
              age: 0,
              at: launchAt,
              updated: launchAt,
              wave: ctx.snap.wave,
              radiusFactor: 1,
              bonus: 1,
            });
            ctx
              .api(heavyDca ? 'heavy-dca-fire' : 'antitank-fire', {
                station: index,
                shot,
                incarnation,
                direction: aim,
                ...(heavyDca ? { proximity: ctx.localPlayer.mobileProximity } : {}),
              })
              .then((v: any) => ctx.accept(v))
              .catch((e: any) => {
                ctx.localShots.delete(shot);
                ctx.notify(e.message, 2);
              });
          } else {
            const shot = ctx.bullet(muzzle, dir, TRACER_COLOR, true, true, muzzleNode);
            if (shot) ctx.action('fixed-dca-fire', { station: index, shot, incarnation });
          }
        }
      } else if (station.kind === 'dcaRapid') {
        ctx.fireRapidDca(station, gun, dir, deltaSeconds, interval, motion.fire, false);
      } else if (
        motion.fire &&
        (station.ammo ?? 0) >= 1 &&
        performance.now() > gun.userData.shotAt
      ) {
        gun.userData.shotAt = performance.now() + interval * 1000;
        gun.userData.barrel++;
        if (howitzer || heavyDca) {
          // The shell itself arrives with the recorded launch.
          howitzer?.fire();
          ctx.combatEffects.muzzle(muzzle, dir, muzzleNode);
          ctx.sound.play('flak', muzzle, { ref: 35 });
        } else ctx.bullet(muzzle, dir, TRACER_COLOR, false, true, muzzleNode);
      }
    }
  }
  function vehicleModel(v: any) {
    let g = ctx.fleetModels.get(v.id);
    if (!g) {
      g =
        v.type === 'castor'
          ? ctx.makeCastor()
          : v.type === 'flyingcastor'
            ? ctx.makeFlyingCastor()
            : v.type === 'helicopter'
              ? ctx.makeHelicopter('#7b8155')
              : v.type === 'flaktruck'
                ? ctx.makeFlakTruck('#7b8155')
                : v.type === 'spitfire'
                  ? ctx.makeSpitfire('#7b8155')
                  : v.type === 'tank'
                    ? ctx.makeTank('#7b8155')
                    : v.type === 'interceptor'
                      ? ctx.makeStuka('#7b8155')
                      : v.type === 'bomber'
                        ? ctx.makeBomber('#c5ba92')
                        : v.type === 'medbomber'
                          ? ctx.makeMediumBomber()
                          : v.type === 'lightfighter'
                            ? ctx.makeLightFighter()
                            : ctx.makePlane('#7b8155');
      paintVehicle(
        THREE,
        g,
        v.supplies?.sequence || 0,
        isBomber(v.type)
          ? '#c5ba92'
          : ['interceptor', 'tank'].includes(v.type)
            ? '#8eb7c6'
            : '#e3ebc0',
      );
      g.scale.setScalar(vehicleUnit(v.type));
      g.userData.vehicleType = v.type;

      ctx.fleetModels.set(v.id, g);
      ctx.others.set(v.id, g);
    }
    return g;
  }
  function updateOthers(deltaSeconds: any) {
    if (!ctx.snap) return;
    const active = new Set();
    for (const v of ctx.snap.vehicles || []) {
      active.add(v.id);
      const g = vehicleModel(v),
        pilot = v.seats.find((seat: any) => seat.seat === 'pilot'),
        p = ctx.snap.pilots.find((p: any) => p.id === pilot?.pilot),
        motion = p ? ctx.remoteMotion(p) : v.state,
        isSelf = ctx.localPlayer.vehicle?.id === v.id && ctx.localPlayer.seat === 'pilot';
      if (!isSelf) {
        // Nobody aboard: the server's state, as old as its snapshot; carried on at its own speed.
        const age = p
          ? 0
          : Math.min(0.25, Math.max(0, (performance.now() - (ctx.snap.receivedAt || 0)) / 1000));
        const velocity = motion.v || [0, 0, 0];
        const raw = motion.p.map((x: any, i: any) => x + velocity[i] * age);
        const pos = new THREE.Vector3().fromArray(raw);
        let smoother = ctx.poseSmoothers.get(v.id);
        if (!smoother) ctx.poseSmoothers.set(v.id, (smoother = new PoseSmoother()));
        if (g.position.distanceTo(pos) > MAP.metres(30)) {
          g.position.copy(pos);
          smoother.reset();
        } else g.position.fromArray(smoother.update(raw, velocity, deltaSeconds));
        g.quaternion.slerp(
          new THREE.Quaternion().fromArray(motion.q),
          1 - Math.exp(-24 * deltaSeconds),
        );
      }
      animateRunningGear(
        THREE,
        g,
        v.type,
        {
          velocity: isSelf ? ctx.vel : new THREE.Vector3().fromArray(motion.v),
          steer: isSelf ? (ctx.localPlayer.vehicle?.state.steer ?? 0) : motion.steer || 0,
          trailerAngle: motion.trailerAngle || 0,
          trailerPitch: motion.trailerPitch || 0,
        },
        ctx.solids(),
        deltaSeconds,
      );
      if (v.type === 'castor') {
        const mount = g.userData.turrets[0];
        aimGun(
          THREE,
          mount,
          isSelf
            ? ctx.mouseDirection.clone()
            : new THREE.Vector3().fromArray(motion.turretDirection || [0, 0, -1]),
          mount.parent.getWorldQuaternion(new THREE.Quaternion()),
        );
      }
      if (g.userData.rotor) {
        const rotation =
          deltaSeconds *
          (v.state.engine && v.supplies.fuel > 0 ? 35 * (motion.rotorPower ?? 1) : 0);
        g.userData.rotor.rotation.y += rotation;
        if (g.userData.counterRotor) g.userData.counterRotor.rotation.y -= rotation;
        // Own Castor volant in the vertical view: hide the hull over the drop point.
        const hull = g.userData.counterRotor && g.getObjectByName('meshy-flying-castor-body');
        if (hull) hull.visible = !(ctx.airView() && ctx.localPlayer.vehicle?.id === v.id);
        if (g.userData.tailRotor) g.userData.tailRotor.rotation.x += rotation * 4;
      }
      if (v.type === 'tank') {
        ctx.trackTankShots();
        applyGunRecoil(g.userData.turrets[0].userData.barrel, ctx.gunRecoilFor(v.id));
      }
      g.userData.animateGun?.(deltaSeconds, performance.now() < (g.userData.gunFiredUntil || 0));
      updateInscriptions(THREE, g, v, ctx.snap.pilots);
      g.visible = v.state.hp > 0;
      if (!isSelf && g.userData.wheels) poseWheels(g, parkedCompression(g, !!v.state.landed));
      // Damage shows as engine smoke, never as a change of shape.
      if (!VEHICLE_PROFILES[v.type].ground && g.visible)
        ctx.engineSmoke.emit(
          g,
          damageRatio(
            isSelf ? ctx.localPlayer.hp : v.state.hp,
            VEHICLE_PROFILES[v.type].maxHP || 100,
          ),
          deltaSeconds,
        );
      if (PLANE_TYPES.has(v.type))
        ctx.airRibbons.emit(
          v.id,
          v.type,
          g,
          isSelf ? ctx.vel : new THREE.Vector3().fromArray(motion.v || [0, 0, 0]),
          planeSpec(v.type).params,
          g.visible &&
            v.state.hp > 0 &&
            !(isSelf ? ctx.localPlayer.landed : (motion.landed ?? v.state.landed)),
          deltaSeconds,
        );
      for (const prop of g.userData.props || [g.userData.prop])
        if (!isSelf)
          prop.rotation.z +=
            deltaSeconds *
            (v.state.engine &&
            v.supplies?.fuel > 0 &&
            v.seats.some((seat: any) => seat.seat === 'pilot')
              ? 45
              : 0);
      if (['bomber', 'medbomber', 'tank', 'flaktruck', 'helicopter'].includes(v.type))
        for (const [i, seat] of (v.type === 'helicopter'
          ? ['copilot']
          : v.type === 'flaktruck'
            ? ['cannon']
            : v.type === 'tank'
              ? ['cannon', 'top']
              : v.type === 'medbomber'
                ? ['dorsal', 'tail', 'ventral']
                : ['dorsal']
        ).entries()) {
          const occ = v.seats.find((s: any) => s.seat === seat),
            gunner = ctx.snap.pilots.find((pilot: any) => pilot.id === occ?.pilot);
          if (!gunner) continue;
          const m = gunner.id === ctx.id ? ctx.localMotion() : ctx.remoteMotion(gunner);
          const mount = g.userData.turrets[i];
          aimGun(
            THREE,
            mount,
            new THREE.Vector3().fromArray(m.turretDirection || [0, 0, -1]),
            mount.parent.getWorldQuaternion(new THREE.Quaternion()),
          );
          const remoteRoundList =
            gunner.id === ctx.id
              ? []
              : ctx.remoteFired(
                  g,
                  seat + ':' + gunner.id,
                  gunner.id,
                  m,
                  deltaSeconds,
                  (v.type === 'helicopter'
                    ? HELI.gunInterval
                    : v.type === 'tank'
                      ? TANK_MG[seat === 'cannon' ? 'coax' : (seat as keyof typeof TANK_MG)]
                          .interval
                      : 0.09) *
                    (1 / (ctx.snap?.balance?.fireRate ?? 1)),
                  !!m.fire &&
                    v.supplies?.ammo[v.type === 'tank' && seat === 'cannon' ? 'coax' : seat] >= 1,
                );
          for (const round of remoteRoundList) {
            const o = (
              v.type === 'tank' && seat === 'cannon'
                ? mount.userData.coaxMuzzle
                : mount.userData.muzzle
            ).getWorldPosition(new THREE.Vector3());
            ctx.bullet(
              o,
              new THREE.Vector3().fromArray(m.turretDirection || [0, 0, -1]),
              ctx.vehicleColor(v),
              false,
              false,
              v.type === 'tank' && seat === 'cannon'
                ? mount.userData.coaxMuzzle
                : mount.userData.muzzles?.[0] || mount.userData.muzzle,
              { shooter: gunner.id, round },
            );
          }
        }
      const remotePilotRounds =
        !isSelf && !isBomber(v.type)
          ? ctx.remoteFired(
              g,
              'pilot:' + (p?.id || ''),
              // The Spitfire's rounds are six-gun salvos on a cadence of their own.
              v.type === 'spitfire' ? null : p?.id,
              motion,
              deltaSeconds,
              (v.type === 'castor' ? 0.16 : pilotFireInterval(v.type)) *
                (1 / (ctx.snap?.balance?.fireRate ?? 1)),
              !!motion.fire && v.supplies?.ammo.pilot >= 1,
            )
          : [];
      for (const round of remotePilotRounds) {
        const direction =
          v.type === 'castor'
            ? new THREE.Vector3().fromArray(motion.turretDirection || [0, 0, -1]).normalize()
            : v.type === 'tank' && motion.turretDirection
              ? hullGunDirection(
                  THREE,
                  g.quaternion,
                  new THREE.Vector3().fromArray(motion.turretDirection),
                )
              : new THREE.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
        if (v.type === 'spitfire') {
          g.updateWorldMatrix(true, true);
          g.userData.remoteSalvos ??= new GunSalvos();
          g.userData.remoteSalvos.enqueue(
            v.id,
            performance.now(),
            Math.min(6, Math.floor(v.supplies.ammo.pilot)),
          );
        } else {
          const muzzle = nextPilotMuzzle(THREE, g);
          if (muzzle)
            ctx.bullet(
              muzzle,
              direction,
              ctx.vehicleColor(v),
              false,
              false,
              nearestWeaponMuzzle(THREE, g, muzzle),
              { shooter: p?.id, round },
            );
        }
      }
      if (v.type === 'spitfire' && g.userData.remoteSalvos)
        g.userData.remoteSalvos.update(
          !isSelf && motion.fire ? v.id : null,
          performance.now(),
          (index: any) =>
            ctx.bullet(
              g.userData.muzzles[index].getWorldPosition(new THREE.Vector3()),
              new THREE.Vector3(0, 0, -1).applyQuaternion(g.quaternion),
              ctx.vehicleColor(v),
              false,
              false,
              g.userData.muzzles[index],
            ),
        );
    }
    ctx.serviceZones.update(serviceZoneList(ctx.stations, ctx.snap.vehicles || []), (zone: any) =>
      zone.vehicle !== undefined ? ctx.fleetModels.get(zone.vehicle)?.position : null,
    );
    for (const [k, fleetModel] of ctx.fleetModels)
      if (!active.has(k)) {
        ctx.scene.remove(fleetModel);
        fleetModel.traverse((o: any) => {
          o.geometry?.dispose();
          o.material?.map?.dispose();
          o.material?.dispose?.();
        });
        ctx.fleetModels.delete(k);
        ctx.poseSmoothers.delete(k);
        ctx.airRibbons.forget(k);
        ctx.others.delete(k);
        for (const key of [...ctx.postHighlights.keys()])
          if (key.startsWith(k + ':')) ctx.postHighlights.delete(key);
      }
  }
  function renderCrew() {
    const self = ctx.snap?.pilots.find((pilot: any) => pilot.id === ctx.id),
      panel = ctx.$('crewPanel');
    if (!panel) return;
    const vehicle = ctx.snap?.vehicles.find((vehicle: any) => vehicle.id === self?.vehicle_id);
    const previous = ctx.activeTransfer?.id;
    ctx.activeTransfer =
      ctx.snap?.seatRequests?.find(
        (seatRequest: any) =>
          (seatRequest.requester === ctx.id && seatRequest.status === 'signing') ||
          (seatRequest.recipient === ctx.id && seatRequest.status === 'offered'),
      ) || null;
    if (ctx.activeTransfer && ctx.activeTransfer.id !== previous) {
      ctx.boardingOpen = true;
      ctx.releaseMouse();
      ctx.paperContext = '';
    }
    panel.classList.toggle(
      'hidden',
      !vehicle || VEHICLES[vehicle.type as keyof typeof VEHICLES].seats.length < 2,
    );
    const renderKey = JSON.stringify([
      self?.vehicle_id,
      self?.seat,
      vehicle?.seats,
      ctx.snap?.seatRequests,
    ]);
    if (renderKey === ctx.crewRenderKey) return;
    ctx.crewRenderKey = renderKey;
    panel.replaceChildren();
    if (!vehicle) return;
    const title = document.createElement('strong');
    title.textContent = 'Postes du ' + VEHICLES[vehicle.type as keyof typeof VEHICLES].name;
    panel.append(title);
    const pending = ctx.snap.seatRequests?.find(
      (seatRequest: any) => seatRequest.requester === ctx.id || seatRequest.recipient === ctx.id,
    );
    if (pending) {
      const status = document.createElement('p');
      status.textContent =
        pending.status === 'offered'
          ? 'Demande signée · attente du collègue'
          : 'Contrat de transfert à signer';
      panel.append(status);
      const cancel = document.createElement('button');
      cancel.textContent =
        pending.recipient === ctx.id ? 'Refuser l’échange' : 'Annuler la demande';
      cancel.onclick = () => ctx.action('seat-reject', { request: pending.id });
      panel.append(cancel);
      if (ctx.activeTransfer) {
        const open = document.createElement('button');
        open.textContent = 'Ouvrir le contrat';
        open.onclick = () => {
          ctx.boardingOpen = true;
          ctx.renderPaper();
        };
        panel.append(open);
      }
    } else
      for (const seat of VEHICLES[vehicle.type as keyof typeof VEHICLES].seats) {
        const occupant = vehicle.seats.find((s: any) => s.seat === seat),
          button = document.createElement('button');
        button.textContent =
          '[' +
          ((VEHICLES[vehicle.type as keyof typeof VEHICLES].seats as readonly string[]).indexOf(
            seat,
          ) +
            1) +
          '] ' +
          SEAT_NAMES[seat as keyof typeof SEAT_NAMES] +
          (occupant
            ? ' · ' +
              (ctx.snap.pilots.find((pilot: any) => pilot.id === occupant.pilot)?.name || 'Occupé')
            : ' · Libre') +
          (seat === self.seat ? ' · Vous' : '');
        button.disabled = seat === self.seat;
        button.classList.toggle('currentSeat', seat === self.seat);
        button.onclick = () => ctx.action('seat-request', { seat });
        panel.append(button);
      }
  }
  return { updateVehicles, updateOthers, vehicleModel, renderCrew };
}
