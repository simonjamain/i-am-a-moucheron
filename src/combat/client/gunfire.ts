// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { GameSound } from '../../sound/client/game-sound.ts';
import type { AircraftFire } from '../aircraft-fire.ts';
import type { CombatEffects } from '../combat.ts';
import type { GunSalvos } from '../salvos.ts';
import type { TracerPool } from '../tracers.ts';
import type { LocalPlayer } from '../../player/local-player.ts';
import { CASTOR_GUN_DAMAGE } from '../armament.ts';
import { MAP } from '../../common/scale.ts';
import { PROJECTILES, type ProjectileId } from '../projectiles.ts';
import * as THREE from 'three/webgpu';
import { TANK_MG } from '../armament.ts';
import { TRACER_COLOR } from '../tracers.ts';
import { nearestWeaponMuzzle } from '../muzzle.ts';
import { nextPilotMuzzle } from '../muzzle.ts';
import { spreadDirection } from '../combat.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface GunfireContext {
  readonly aircraftFire: AircraftFire;
  readonly combatEffects: CombatEffects;
  readonly currentAmmoKey: () => string;
  readonly gunSalvos: GunSalvos<unknown>;
  id: string;
  readonly localPlayer: LocalPlayer;
  me: THREE.Object3D;
  roundsFired: number;
  readonly scene: THREE.Scene<THREE.Object3DEventMap>;
  shotSequence: number;
  snap: RoomSnapshot | null;
  readonly sound: GameSound;
  spitSoundAt: number;
  readonly tracerPool: TracerPool;
  readonly trails: FlyingRound[];
  readonly vehicleColor: () => THREE.Color;
  readonly velocity: THREE.Vector3;
}

/** A rapid DCA round waits for the server's word before its impact counts. */
export interface RoundAuthorization {
  accepted: boolean | null;
  /** The impact to report once the round is accepted. */
  impact: (() => void) | null;
}
/** Another player's round: who fired it and its number. */
export interface RoundTag {
  shooter?: string | null;
  round?: number | null;
}
/** What a round fired by something else than the player's own guns starts with. */
export interface RoundLaunch {
  /** Velocity of what fires it (map units per second), added to the round's. */
  velocity: THREE.Vector3;
  weapon?: string;
  projectile?: ProjectileId;
  baseDamage?: number;
  vehicle?: string;
  wave?: number;
  authorization?: RoundAuthorization | null;
}
/** A light round in flight, drawn by its tracer and stepped by projectile-step.ts. */
export interface FlyingRound {
  /** Its tracer. */
  tracer: THREE.Object3D;
  velocity: THREE.Vector3;
  /** Seconds left to fly. */
  life: number;
  /** A flak shell: it bursts at its fuse distance. */
  shell: boolean;
  travelled: number;
  fuse: number;
  originVehicle: string | null;
  owned: boolean;
  shot: string;
  wave: number | undefined;
  projectile: ProjectileId;
  bounces: number;
  shooter: string | null;
  round: number | null;
  baseDamage: number;
  weapon: string | undefined;
  authorization: RoundAuthorization | null | undefined;
}

export function createGunfire(ctx: GunfireContext) {
  function bullet(
    position: THREE.Vector3,
    bulletDirection: THREE.Vector3,
    color: THREE.ColorRepresentation = TRACER_COLOR,
    owned = false,
    antiAircraft = false,
    muzzleNode: THREE.Object3D | null = null,
    tag: RoundTag | null = null,
  ) {
    muzzleNode ??=
      owned && ctx.localPlayer.vehicle ? nearestWeaponMuzzle(THREE, ctx.me, position) : null;
    if (muzzleNode) position = muzzleNode.getWorldPosition(new THREE.Vector3());
    if (owned && !antiAircraft && ctx.localPlayer.vehicle) {
      if (
        ctx.aircraftFire.available(
          ctx.localPlayer.vehicle.id,
          ctx.localPlayer.seat ?? '',
          ctx.localPlayer.vehicle.supplies,
          ctx.currentAmmoKey(),
        ) < 1
      )
        return;
      const launch: RoundLaunch = {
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
            ? ctx.velocity.clone()
            : new THREE.Vector3().fromArray(ctx.localPlayer.vehicle.state.v),
      };
      const vehicle = ctx.localPlayer.vehicle.id,
        seat = ctx.localPlayer.seat ?? '',
        origin = position.clone(),
        direction = bulletDirection.clone();
      if (
        ctx.aircraftFire.fire(vehicle, seat, ctx.localPlayer.vehicle.supplies, ctx.currentAmmoKey())
      )
        emitBullet(
          origin,
          direction,
          ctx.vehicleColor(),
          owned,
          antiAircraft,
          launch,
          muzzleNode,
          false,
          tag,
        );
      return;
    }
    return emitBullet(
      position,
      bulletDirection,
      color,
      owned,
      antiAircraft,
      null,
      muzzleNode,
      false,
      tag,
    );
  }
  function emitBullet(
    position: THREE.Vector3,
    direction: THREE.Vector3,
    color: THREE.ColorRepresentation,
    owned: boolean,
    antiAircraft: boolean,
    launch: RoundLaunch | null = null,
    muzzleNode: THREE.Object3D | null = null,
    silent = false,
    tag: RoundTag | null = null,
  ) {
    const stamp = performance.now(),
      cue = stamp - ctx.spitSoundAt >= 40 || antiAircraft;
    if (!ctx.localPlayer.respawnAt && cue && !silent) {
      ctx.sound.play(antiAircraft ? 'flak' : 'shot', position, { ref: antiAircraft ? 35 : 12 });
      ctx.spitSoundAt = stamp;
    }
    if (ctx.trails.length >= 256) retireOldest();
    const tracer = ctx.tracerPool.acquire(position, direction, color, antiAircraft);
    if (!tracer) return;
    if ((owned || muzzleNode) && cue) ctx.combatEffects.muzzle(position, direction, muzzleNode);
    if (muzzleNode) {
      let root = muzzleNode;
      while (root.parent && root.parent !== ctx.scene) root = root.parent;
      root.userData.gunFiredUntil = performance.now() + 100;
    }
    const typeId: ProjectileId = launch?.projectile ?? (antiAircraft ? 'flak' : 'mg'),
      kind = PROJECTILES[typeId];
    const velocity = direction.clone().multiplyScalar(MAP.metres(kind.speed));
    if (launch) velocity.add(launch.velocity);
    else if (!antiAircraft && owned && ctx.localPlayer.vehicle)
      velocity.add(
        ctx.localPlayer.seat === 'pilot'
          ? ctx.velocity
          : new THREE.Vector3().fromArray(ctx.localPlayer.vehicle.state.v),
      );
    const shot = ctx.id + (launch?.weapon === 'dcaRapid' ? ':rapid:' : ':') + ++ctx.shotSequence;
    ctx.trails.push({
      tracer,
      velocity,
      life: kind.lifetime,
      shell: antiAircraft,
      travelled: 0,
      fuse: MAP.metres(ctx.localPlayer.flakRange),
      originVehicle: launch?.vehicle || ctx.localPlayer.vehicle?.id || null,
      owned,
      shot,
      wave: launch?.wave ?? ctx.snap?.wave,
      projectile: typeId,
      bounces: 0,
      // Own rounds are numbered (reported in `rounds`); another player's carry their number.
      shooter: owned ? ctx.id : (tag?.shooter ?? null),
      round: owned && !antiAircraft ? ++ctx.roundsFired : (tag?.round ?? null),
      baseDamage: launch?.baseDamage ?? kind.damage,
      weapon: launch?.weapon,
      authorization: launch?.authorization,
    });
    if (ctx.trails.length > 256) retireOldest();
    return shot;
  }
  function retireOldest() {
    const oldest = ctx.trails.shift();
    if (!oldest) return;
    ctx.scene.remove(oldest.tracer);
    oldest.tracer.userData.dispose();
  }
  function shoot(forward: THREE.Vector3) {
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
/** Fires a round from a muzzle (the player's guns, a defence, a remote shot). */
export type FireBullet = ReturnType<typeof createGunfire>['bullet'];
/** Puts a round in flight as is, past the player's ammunition checks. */
export type EmitBullet = ReturnType<typeof createGunfire>['emitBullet'];

/** The functions this module gives the game. */
export type Gunfire = ReturnType<typeof createGunfire>;
