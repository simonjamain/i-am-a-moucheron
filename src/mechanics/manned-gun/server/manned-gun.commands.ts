// Methods of Game for this domain; `this` is the Game (attached to its prototype), known by what
// these methods read of it (`MannedGunRules`): the fixed guns' fire.
import { isInteger, type Received } from '../../../engine/net/received.ts';
import type { Room } from '../../../common/server/room.ts';
import type { Pilot } from '../../player/pilot.components.ts';
import { FIXED_DCA } from '../../../catalog/fixed-flak.ts';
import { GUN_MUZZLES, firesServerShells } from '../../../catalog/gun-muzzles.ts';
import { fuseOf } from '../manned-gun.rules.ts';
import { HEAVY } from '../../magazine/armament.rules.ts';
import { clampProximity } from '../../turret/mobile-flak.rules.ts';
import {
  RAPID_CREDIT,
  RapidFire,
  stationAt,
  stationOf,
} from '../../station/server/stations.entities.ts';
import { Magazine } from '../../../common/server/components.ts';
import type { Entity } from '../../../engine/ecs/ecs.ts';
import { inFlight, launch, MAX_ORDNANCE } from '../../heavy-gun/server/ordnance.entities.ts';
import { requireGame } from '../../../engine/net/require-game.ts';

/** What these methods read of the Game. */
interface MannedGunRules {
  now(): number;
}

export const mannedGunMethods = {
  rapidDcaFire(this: MannedGunRules, room: Room, player: Pilot, gun: Entity, shots: unknown) {
    requireGame(
      Array.isArray(shots) &&
        shots.length > 0 &&
        shots.length <= 8 &&
        new Set(shots).size === shots.length &&
        shots.every(
          (shot) =>
            typeof shot === 'string' &&
            shot.startsWith(player.id + ':rapid:') &&
            shot.length <= 120,
        ),
      'Rapport de tirs invalide.',
      400,
    );
    const now = this.now();
    // Retain launch IDs beyond round flight and reliable retries. This ledger
    // cannot exhaust the permanent budget of the slower emplacements.
    for (const [key, launchedAt] of room.rapidDcaShots) {
      if (now - launchedAt < 60000) break;
      room.rapidDcaShots.delete(key);
    }
    const interval = (FIXED_DCA.dcaRapid.interval * 1000) / (room.balance.fireRate || 1);
    // Accumulate a short burst of credit so packet timing does not set the rate.
    let credit = Math.min(
      RAPID_CREDIT,
      RapidFire.credit.get(gun) + (now - RapidFire.lastShotAt.get(gun)) / interval,
    );
    const accepted = [];
    for (const shot of shots) {
      const key = player.id + ':' + player.incarnation + ':' + shot;
      if (room.rapidDcaShots.has(key)) accepted.push(shot);
      else if (credit >= 1 && Magazine.ammo.get(gun) >= 1 && room.rapidDcaShots.size < 128000) {
        credit--;
        Magazine.ammo.set(gun, Magazine.ammo.get(gun) - 1);
        room.rapidDcaShots.set(key, now);
        accepted.push(shot);
      }
    }
    RapidFire.credit.set(gun, credit);
    RapidFire.lastShotAt.set(gun, now);
    return { accepted, ammo: Magazine.ammo.get(gun), at: now };
  },
  // Issue #113: a fixed heavy gun (anti-materiel howitzer, heavy flak) fires a server-simulated
  // shell, like the tank cannon, from its real muzzle along the barrel direction.
  fixedShellFire(this: MannedGunRules, room: Room, player: Pilot, body: Received) {
    const gun = stationOf(room.world, body.station);
    requireGame(
      player.life === 'alive' &&
        player.mode === 'turret' &&
        isInteger(body.station) &&
        player.state.turret === body.station &&
        gun !== undefined &&
        firesServerShells(gun.kind) &&
        (gun.hp === undefined || gun.hp > 0) &&
        player.incarnation === body.incarnation,
      'Occupez ce canon lourd pour tirer.',
    );
    const weapon = gun.kind;
    requireGame(
      typeof body.shot === 'string' && body.shot.length > 0 && body.shot.length <= 120,
      'Identifiant de tir invalide.',
      400,
    );
    const key = player.id + ':' + player.incarnation + ':' + body.shot;
    if (room.ordnanceShots.has(key)) return;
    const direction = body.direction;
    requireGame(
      Array.isArray(direction) &&
        direction.length === 3 &&
        direction.every(Number.isFinite) &&
        Math.hypot(...direction) > 0.5,
      'Visée invalide.',
      400,
    );
    const ammo = gun.ammo ?? 0;
    requireGame(ammo >= 1, 'Ce canon est à court d’obus.');
    const profile = HEAVY[weapon];
    requireGame(
      inFlight(room.world).length < MAX_ORDNANCE && room.ordnanceShots.size < 128000,
      'Trop de projectiles actifs.',
      429,
    );
    const length = Math.hypot(...direction),
      unitDirection = direction.map((component: number) => component / length);
    Magazine.ammo.set(stationAt(room.world, body.station)!, ammo - 1);
    room.ordnanceShots.add(key);
    launch(room.world, {
      shot: body.shot,
      weapon,
      vehicle: null,
      station: body.station,
      shooter: player.id,
      p: GUN_MUZZLES[weapon](gun, unitDirection),
      ...(fuseOf(weapon) === 'proximity' ? { proximity: clampProximity(body.proximity) } : {}),
      v: unitDirection.map((component: number) => component * profile.speed),
      age: 0,
      at: this.now(),
      updated: this.now(),
      wave: room.wave,
      radiusFactor: 1,
      bonus: room.balance.damage,
    });
  },
};
