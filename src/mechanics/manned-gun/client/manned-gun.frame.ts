import * as THREE from 'three/webgpu';
import { MAP } from '../../../common/scale.ts';
import { firesBullets, isFixedDca } from '../../../catalog/fixed-flak.ts';
import { GUN_MUZZLES, firesServerShells } from '../../../catalog/gun-muzzles.ts';
import { HEAVY } from '../../magazine/armament.rules.ts';
import { TRACER_COLOR } from '../../machine-gun/tracers.view.ts';
import { advanceFuse } from '../../heavy-gun/fuse.input.ts';
import { aimGun } from '../../../engine/render/gun-mount.ts';
import { pilotOf } from '../../player/pilot.components.ts';
import { fuseOf, mannedGun } from '../manned-gun.rules.ts';
import type { VehicleFrameContext } from '../../vehicle/client/vehicle.frame.ts';

/** What the fixed posts' step reads and drives of the client. */
export type MannedGunFrameContext = Pick<
  VehicleFrameContext,
  | 'accept'
  | 'action'
  | 'api'
  | 'bullet'
  | 'camera'
  | 'clampTurretPitch'
  | 'clockOffset'
  | 'combatEffects'
  | 'controlFocus'
  | 'fireRapidDca'
  | 'id'
  | 'keys'
  | 'launchLocal'
  | 'localPlayer'
  | 'localShots'
  | 'mouseFire'
  | 'notify'
  | 'remoteMotion'
  | 'serverClock'
  | 'shotSequence'
  | 'snap'
  | 'sound'
  | 'stations'
  | 'turretAim'
  | 'turretDirection'
  | 'turrets'
  | 'uiWeaponFire'
  | 'wearAppearance'
>;

// The fixed posts of the base (DCA, anti-materiel gun), each frame: the gunner seated on
// them, their aim (the local gunner's or the one relayed), the sight, and their fire.
export function createMannedGunFrame(ctx: MannedGunFrameContext) {
  function updateStations(deltaSeconds: number): void {
    for (let index = 0; index < ctx.turrets.length; index++) {
      const gun = ctx.turrets[index];
      if (!gun) continue;
      const station = ctx.stations[index],
        occupant = ctx.snap?.pilots.find(
          (pilot) =>
            pilot.life === 'alive' && pilot.mode === 'turret' && pilot.state.turret === index,
        );
      // A sighted gun (the heavy flak) puts its gunner's view in its sight.
      const sight = gun.userData.sight as ((camera: THREE.Camera) => void) | undefined;
      const proximityFuse = fuseOf(station.kind) === 'proximity';
      const self = index === ctx.localPlayer.turret;
      gun.userData.person.visible = !!occupant && isFixedDca(station.kind) && !(self && sight);
      if (occupant && gun.userData.person.visible) {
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
      let direction = self
        ? ctx.turretDirection()
        : new THREE.Vector3().fromArray(motion.turretDirection || [0, 0.3, -1]).normalize();
      // Issue #113: the howitzer slews at its traverse/elevation rates and fires
      // where its barrel really points; other guns follow the aim directly.
      if (howitzer) direction = howitzer.aim(deltaSeconds, direction, gun.quaternion);
      else {
        gun.userData.yaw.userData.pitch = gun.userData.pitch;
        aimGun(THREE, gun.userData.yaw, direction, gun.quaternion);
      }
      gun.updateWorldMatrix(true, true);
      const muzzleNode = gun.userData.muzzles[gun.userData.barrel % gun.userData.muzzles.length];
      const muzzle = muzzleNode.getWorldPosition(new THREE.Vector3());
      const interval =
        (mannedGun(station.kind)?.interval ?? 0) / (ctx.snap?.balance?.fireRate ?? 1);
      if (self) {
        if (ctx.controlFocus.active) {
          if (fuseOf(station.kind) === 'time')
            ctx.localPlayer.flakRange = advanceFuse(
              ctx.localPlayer.flakRange,
              ctx.keys,
              deltaSeconds,
            );
          ctx.turretAim.pitch = ctx.clampTurretPitch(
            ctx.turretAim.pitch,
            howitzer ? howitzer.minPitch : -0.1,
            howitzer ? howitzer.maxPitch : 1.35,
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
        } else if (sight) {
          sight(ctx.camera);
        } else {
          ctx.camera.position.set(station.x, station.y + MAP.metres(5), station.z);
          if (isFixedDca(station.kind))
            gun.userData.pitch.getWorldQuaternion(ctx.camera.quaternion);
          else
            ctx.camera.lookAt(
              ctx.camera.position.clone().addScaledVector(direction, MAP.metres(100)),
            );
        }
        ctx.localPlayer.shooting =
          ((ctx.controlFocus.active && ctx.mouseFire) || ctx.uiWeaponFire) &&
          (station.ammo ?? 0) >= 1;
        if (firesBullets(station.kind)) {
          ctx.fireRapidDca(
            station,
            gun,
            direction,
            deltaSeconds,
            interval,
            ctx.localPlayer.shooting,
            true,
          );
        } else if (ctx.localPlayer.shooting && performance.now() > gun.userData.shotAt) {
          gun.userData.shotAt = performance.now() + interval * 1000;
          gun.userData.barrel++;
          const incarnation = pilotOf(ctx.snap, ctx.id)?.incarnation;
          if (firesServerShells(station.kind)) {
            howitzer?.fire();
            const weapon = station.kind;
            ctx.combatEffects.muzzle(muzzle, direction, muzzleNode);
            ctx.sound.play('flak', muzzle, { ref: 35 });
            const shot = ctx.id + ':' + weapon + ':' + ++ctx.shotSequence,
              aim = direction.clone().normalize().toArray(),
              launchAt = ctx.serverClock.now(performance.now()) ?? Date.now() + ctx.clockOffset;
            ctx.launchLocal({
              shot,
              weapon,
              vehicle: null,
              station: index,
              shooter: ctx.id,
              p: GUN_MUZZLES[weapon](station, aim),
              ...(proximityFuse ? { proximity: ctx.localPlayer.mobileProximity } : {}),
              v: aim.map((component) => component * HEAVY[weapon].speed),
              age: 0,
              at: launchAt,
              updated: launchAt,
              wave: ctx.snap?.wave ?? 0,
              radiusFactor: 1,
              bonus: 1,
            });
            ctx
              .api('fixed-shell-fire', {
                station: index,
                shot,
                incarnation,
                direction: aim,
                ...(proximityFuse ? { proximity: ctx.localPlayer.mobileProximity } : {}),
              })
              .then((reply) => ctx.accept(reply))
              .catch((error: Error) => {
                ctx.localShots.delete(shot);
                ctx.notify(error.message, 2);
              });
          } else {
            const shot = ctx.bullet(muzzle, direction, TRACER_COLOR, true, true, muzzleNode);
            if (shot) ctx.action('fixed-dca-fire', { station: index, shot, incarnation });
          }
        }
      } else if (firesBullets(station.kind)) {
        ctx.fireRapidDca(station, gun, direction, deltaSeconds, interval, motion.fire, false);
      } else if (
        motion.fire &&
        (station.ammo ?? 0) >= 1 &&
        performance.now() > gun.userData.shotAt
      ) {
        gun.userData.shotAt = performance.now() + interval * 1000;
        gun.userData.barrel++;
        if (firesServerShells(station.kind)) {
          // The shell itself arrives with the recorded launch.
          howitzer?.fire();
          ctx.combatEffects.muzzle(muzzle, direction, muzzleNode);
          ctx.sound.play('flak', muzzle, { ref: 35 });
        } else ctx.bullet(muzzle, direction, TRACER_COLOR, false, true, muzzleNode);
      }
    }
  }
  return { updateStations };
}
