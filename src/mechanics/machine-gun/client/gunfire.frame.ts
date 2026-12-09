// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { firesSalvos } from './vehicle-guns.system.ts';
import { vehicleMagazines } from '../../../catalog/vehicles.ts';
import type { FleetView } from '../../vehicle/client/fleet.view.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { GameSound } from '../../sound/client/game-sound.sound.ts';
import type { AircraftFire } from '../aircraft-fire.rules.ts';
import type { CombatEffects } from '../../heavy-gun/client/combat-effects.view.ts';
import type { GunSalvos } from '../salvos.rules.ts';
import type { TracerPool } from '../tracers.view.ts';
import type { LocalPlayer } from '../../player/local-player.components.ts';
import { gunOf } from '../../magazine/armament.rules.ts';
import { MAP } from '../../../common/scale.ts';
import { PROJECTILES, type ProjectileId } from '../../projectile/projectiles.rules.ts';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { ColorValue } from '../../../engine/render/materials.ts';
import { nodeData, worldPosition } from '../../../engine/render/scene-nodes.ts';
import type { Tracer } from '../tracers.view.ts';
import { TRACER_COLOR, updateTracer } from '../tracers.view.ts';
import { nearestWeaponMuzzle } from '../muzzle.view.ts';
import { nextPilotMuzzle } from '../muzzle.view.ts';
import { spreadDirection } from '../../heavy-gun/blast.rules.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface GunfireContext {
  readonly aircraftFire: AircraftFire;
  readonly fleet: FleetView;
  readonly combatEffects: CombatEffects;
  readonly currentAmmoKey: () => string;
  readonly gunSalvos: GunSalvos<unknown>;
  id: string;
  readonly localPlayer: LocalPlayer;
  me: TransformNode;
  roundsFired: number;
  shotSequence: number;
  snap: RoomSnapshot | null;
  readonly sound: GameSound;
  spitSoundAt: number;
  readonly tracerPool: TracerPool;
  readonly trails: FlyingRound[];
  readonly vehicleColor: () => ColorValue;
  readonly velocity: Vector3;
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
  velocity: Vector3;
  weapon?: string;
  projectile?: ProjectileId;
  baseDamage?: number;
  vehicle?: string;
  wave?: number;
  authorization?: RoundAuthorization | null;
  /** A rapid DCA round: the server counts its impacts against the gun's fire credit. */
  rapid?: true;
}
/** A light round in flight, drawn by its tracer and stepped by projectile-step.system.ts. */
export interface FlyingRound {
  /** Its tracer. */
  tracer: Tracer;
  velocity: Vector3;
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
    position: Vector3,
    bulletDirection: Vector3,
    color: ColorValue = TRACER_COLOR,
    owned = false,
    antiAircraft = false,
    muzzleNode: TransformNode | null = null,
    tag: RoundTag | null = null,
  ) {
    muzzleNode ??= owned && ctx.localPlayer.vehicle ? nearestWeaponMuzzle(ctx.me, position) : null;
    if (muzzleNode) position = worldPosition(muzzleNode);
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
      const projectile =
        gunOf(vehicleMagazines(ctx.localPlayer.vehicle.type), ctx.currentAmmoKey())?.projectile ??
        'mg';
      const launch: RoundLaunch = {
        vehicle: ctx.localPlayer.vehicle.id,
        wave: ctx.snap?.wave,
        weapon: ctx.currentAmmoKey(),
        projectile,
        baseDamage: PROJECTILES[projectile].damage,
        velocity:
          ctx.localPlayer.seat === 'pilot'
            ? ctx.velocity.clone()
            : Vector3.FromArray(ctx.localPlayer.vehicle.state.v),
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
    position: Vector3,
    direction: Vector3,
    color: ColorValue,
    owned: boolean,
    antiAircraft: boolean,
    launch: RoundLaunch | null = null,
    muzzleNode: TransformNode | null = null,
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
      let root: TransformNode = muzzleNode;
      while (root.parent) root = root.parent as TransformNode;
      nodeData(root).gunFiredUntil = performance.now() + 100;
    }
    const typeId: ProjectileId = launch?.projectile ?? (antiAircraft ? 'flak' : 'mg'),
      kind = PROJECTILES[typeId];
    const velocity = direction.scale(MAP.metres(kind.speed));
    if (launch) velocity.addInPlace(launch.velocity);
    else if (!antiAircraft && owned && ctx.localPlayer.vehicle)
      velocity.addInPlace(
        ctx.localPlayer.seat === 'pilot'
          ? ctx.velocity
          : Vector3.FromArray(ctx.localPlayer.vehicle.state.v),
      );
    const shot = ctx.id + (launch?.rapid ? ':rapid:' : ':') + ++ctx.shotSequence;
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
    oldest.tracer.metadata.dispose();
  }
  function shoot(forward: Vector3) {
    const vehicle = ctx.localPlayer.vehicle;
    if (vehicle && firesSalvos(ctx.fleet.entity(vehicle.id))) {
      const count = Math.min(
        6,
        ctx.aircraftFire.available(
          vehicle.id,
          ctx.localPlayer.seat ?? '',
          vehicle.supplies,
          ctx.currentAmmoKey(),
        ),
      );
      if (count)
        ctx.gunSalvos.enqueue(vehicle.id + ':' + ctx.localPlayer.seat, performance.now(), count);
      return;
    }
    const muzzle = nextPilotMuzzle(ctx.me);
    if (muzzle) bullet(muzzle, spreadDirection(forward), TRACER_COLOR, true);
  }
  // Turning a tracer to its round's direction, handed to the projectile step and the remote shots.
  return { bullet, emitBullet, shoot, updateTracer };
}
/** Fires a round from a muzzle (the player's guns, a defence, a remote shot). */
export type FireBullet = ReturnType<typeof createGunfire>['bullet'];
/** Puts a round in flight as is, past the player's ammunition checks. */
export type EmitBullet = ReturnType<typeof createGunfire>['emitBullet'];

/** The functions this module gives the game. */
export type Gunfire = ReturnType<typeof createGunfire>;
