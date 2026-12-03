// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { ClientGame } from '../../app/client/client.ts';
import { CASTOR_GUN_DAMAGE } from '../armament.ts';
import { MAP } from '../../common/scale.ts';
import { PROJECTILES } from '../projectiles.ts';
import * as THREE from 'three/webgpu';
import { TANK_MG } from '../armament.ts';
import { TRACER_COLOR } from '../tracers.ts';
import { nearestWeaponMuzzle } from '../muzzle.ts';
import { nextPilotMuzzle } from '../muzzle.ts';
import { spreadDirection } from '../combat.ts';

/** What these functions read from the game: aircraftFire, combatEffects, currentAmmoKey, gunSalvos, id, localPlayer, me, roundsFired, scene, shotSequence, snap, sound, spitSoundAt, tracerPool, trails, vehicleColor, vel. */
export function createGunfire(ctx: ClientGame) {
  function bullet(
    pos: any,
    dir: any,
    color: any = TRACER_COLOR,
    owned: any = false,
    aa: any = false,
    muzzleNode: any = null,
    tag: any = null,
  ) {
    muzzleNode ??=
      owned && ctx.localPlayer.vehicle ? nearestWeaponMuzzle(THREE, ctx.me, pos) : null;
    if (muzzleNode) pos = muzzleNode.getWorldPosition(new THREE.Vector3());
    if (owned && !aa && ctx.localPlayer.vehicle) {
      if (
        ctx.aircraftFire.available(
          ctx.localPlayer.vehicle.id,
          ctx.localPlayer.seat ?? '',
          ctx.localPlayer.vehicle.supplies,
          ctx.currentAmmoKey(),
        ) < 1
      )
        return;
      const launch = {
        vehicle: ctx.localPlayer.vehicle.id,
        wave: ctx.snap?.wave,
        weapon: ctx.currentAmmoKey(),
        projectile:
          ctx.localPlayer.vehicle.type === 'castor'
            ? 'castorGun'
            : ctx.localPlayer.vehicle.type === 'tank'
              ? TANK_MG[ctx.currentAmmoKey() as keyof typeof TANK_MG].projectile
              : 'mg',
        baseDamage:
          ctx.localPlayer.vehicle.type === 'castor'
            ? CASTOR_GUN_DAMAGE
            : ctx.localPlayer.vehicle.type === 'tank'
              ? TANK_MG[ctx.currentAmmoKey() as keyof typeof TANK_MG].damage
              : 75,
        velocity:
          ctx.localPlayer.seat === 'pilot'
            ? ctx.vel.clone()
            : new THREE.Vector3().fromArray(ctx.localPlayer.vehicle.state.v),
      };
      const vehicle = ctx.localPlayer.vehicle.id,
        seat = ctx.localPlayer.seat ?? '',
        origin = pos.clone(),
        direction = dir.clone();
      if (
        ctx.aircraftFire.fire(vehicle, seat, ctx.localPlayer.vehicle.supplies, ctx.currentAmmoKey())
      )
        emitBullet(
          origin,
          direction,
          ctx.vehicleColor(),
          owned,
          aa,
          launch,
          muzzleNode,
          false,
          tag,
        );
      return;
    }
    return emitBullet(pos, dir, color, owned, aa, null, muzzleNode, false, tag);
  }
  function emitBullet(
    pos: any,
    dir: any,
    color: any,
    owned: any,
    aa: any,
    launch: any = null,
    muzzleNode: any = null,
    silent: any = false,
    tag: any = null,
  ) {
    const stamp = performance.now(),
      cue = stamp - ctx.spitSoundAt >= 40 || aa;
    if (!ctx.localPlayer.respawnAt && cue && !silent) {
      ctx.sound.play(aa ? 'flak' : 'shot', pos, { ref: aa ? 35 : 12 });
      ctx.spitSoundAt = stamp;
    }
    if (ctx.trails.length >= 256) {
      const old = ctx.trails.shift();
      ctx.scene.remove(old.m);
      old.m.userData.dispose();
    }
    const m = ctx.tracerPool.acquire(pos, dir, color, aa);
    if (!m) return;
    if ((owned || muzzleNode) && cue) ctx.combatEffects.muzzle(pos, dir, muzzleNode);
    if (muzzleNode) {
      let root = muzzleNode;
      while (root.parent && root.parent !== ctx.scene) root = root.parent;
      root.userData.gunFiredUntil = performance.now() + 100;
    }
    const typeId = launch?.projectile ?? (aa ? 'flak' : 'mg'),
      kind = PROJECTILES[typeId as keyof typeof PROJECTILES];
    const velocity = dir.clone().multiplyScalar(MAP.metres(kind.speed));
    if (launch) velocity.add(launch.velocity);
    else if (!aa && owned && ctx.localPlayer.vehicle)
      velocity.add(
        ctx.localPlayer.seat === 'pilot'
          ? ctx.vel
          : new THREE.Vector3().fromArray(ctx.localPlayer.vehicle.state.v),
      );
    ctx.trails.push({
      m,
      v: velocity,
      life: kind.lifetime,
      shell: aa,
      travelled: 0,
      fuse: MAP.metres(ctx.localPlayer.flakRange),
      originVehicle: launch?.vehicle || ctx.localPlayer.vehicle?.id || null,
      owned,
      shot: ctx.id + (launch?.weapon === 'dcaRapid' ? ':rapid:' : ':') + ++ctx.shotSequence,
      wave: launch?.wave ?? ctx.snap?.wave,
      projectile: typeId,
      bounces: 0,
      // Own rounds are numbered (reported in `rounds`); another player's carry their number.
      shooter: owned ? ctx.id : (tag?.shooter ?? null),
      round: owned && !aa ? ++ctx.roundsFired : (tag?.round ?? null),
      baseDamage: launch?.baseDamage ?? kind.damage,
      weapon: launch?.weapon,
      authorization: launch?.authorization,
    });
    if (ctx.trails.length > 256) {
      const old = ctx.trails.shift();
      ctx.scene.remove(old.m);
      old.m.userData.dispose();
    }
    return ctx.trails.at(-1).shot;
  }
  function shoot(forward: any) {
    if (ctx.localPlayer.vehicle?.type === 'spitfire') {
      const count = Math.min(
        6,
        ctx.aircraftFire.available(
          ctx.localPlayer.vehicle.id,
          ctx.localPlayer.seat ?? '',
          ctx.localPlayer.vehicle.supplies,
          ctx.currentAmmoKey(),
        ),
      );
      if (count)
        ctx.gunSalvos.enqueue(
          ctx.localPlayer.vehicle.id + ':' + ctx.localPlayer.seat,
          performance.now(),
          count,
        );
      return;
    }
    const muzzle = nextPilotMuzzle(THREE, ctx.me);
    if (muzzle) bullet(muzzle, spreadDirection(THREE, forward), TRACER_COLOR, true);
  }
  return { bullet, emitBullet, shoot };
}
