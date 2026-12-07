// The room's vehicles on the server, as systems of its step (src/app/server/room-schedule.ts).
import { enemySizeFactor } from '../../../catalog/species.ts';
import { MAP } from '../../../common/scale.ts';
import { EcsVehicleHost, isHostedVehicle, unhostVehicle } from './parked-vehicles.system.ts';
import { collisionDamage } from '../../supply-point/vehicle-care.rules.ts';
import { layoutSolids } from '../../../world/office/office-layouts.rules.ts';
import { purgatorySolids } from '../../base/sky-passage.rules.ts';
import { segmentSphere } from '../../heavy-gun/ordnance.components.ts';
import { sweptSphereMayTouch } from '../../../engine/physics/swept-broadphase.ts';
import { swarmFrame, type SwarmPose } from '../../waves/waves.rules.ts';
import { decorFor, physicsEngine } from '../../../world/office/server/office.physics.ts';
import type { RoomSystem } from '../../../common/server/room.ts';
import type { Collider } from '../../../engine/physics/oriented-collider.ts';
import type { WavePlan } from '../../waves/waves.rules.ts';
import type { Room } from '../../../common/server/room.ts';
import { groundPoses } from '../../ground-walk/server/ground-walk.entities.ts';
import { roomVehicles, updateState, vehicleById } from './room-vehicles.entities.ts';
import { occupantOf } from '../../player/server/room-players.entities.ts';
import { distance } from '../../../engine/vector.ts';
// Parked vehicles (the pilot left them): the room's physics world brings them to rest
// where they stand, brakes on, and the engine puts them to sleep. Only vehicles left by
// a pilot are simulated; the others keep their state without any computation.
// Airborne time before a parked vehicle counts as having left its pad.
const AIRBORNE_MS = 1500;
// Maximum age of cached enemy positions used for vehicle contacts (≤ 20 Hz).
const CONTACT_FRAME_MS = 50;

/** What the vehicles' systems ask of the room's rules (src/app/server/game.ts). */
interface VehicleRules {
  /** Solids a test gave instead of the layout's, if any. */
  readonly fixedSolids: Collider[] | null;
  plan(room: Room): WavePlan;
}
export const hostParked: RoomSystem<VehicleRules> = (world, _seconds, { game, room, now }) => {
  const hosted = [];
  for (const vehicle of roomVehicles(world)) {
    if (!isHostedVehicle(world, vehicle.id)) continue;
    if (occupantOf(room.world, vehicle.id, 'pilot') || vehicle.state.hp <= 0) {
      unhostVehicle(world, vehicle.id);
      continue;
    }
    hosted.push({ id: vehicle.id, type: vehicle.type, state: vehicle.state });
  }
  if (!hosted.length) return;
  const RAPIER = physicsEngine();
  if (!RAPIER) return; // still loading: the vehicle stays where it was left
  // The room's hosted vehicles (src/mechanics/vehicle/server/parked-vehicles.system.ts). Vacant aircraft also rest on Saint Pierre's
  // cloud (docs/purgatory-sky.md).
  room.ecsHost ??= new EcsVehicleHost(
    RAPIER,
    decorFor(room.layout),
    [...(game.fixedSolids ?? layoutSolids()), ...purgatorySolids()],
    room.world,
  );
  room.ecsHost.sync(hosted);
  const updates = room.ecsHost.step(now);
  for (const update of updates) {
    const vehicle = vehicleById(room.world, update.id);
    if (!vehicle) continue;
    updateState(vehicle.state, update.state);
    if (update.destroyed) vehicle.state.hp = 0;
    if (update.destroyed) unhostVehicle(world, update.id);
    // Left the pad: dead, or in the air for a while once it has settled (a bounce or a
    // gust on the pad is not leaving it).
    if (vehicle.state.landed || now < (vehicle.settleUntil ?? 0)) vehicle.airSince = null;
    else vehicle.airSince ??= now;
    if (
      vehicle.state.hp <= 0 ||
      (vehicle.airSince !== null && now - vehicle.airSince >= AIRBORNE_MS)
    )
      vehicle.ready = 0;
  }
};

/** The insects a flying vehicle runs into wear it down, once per contact. */
export const vehicleContacts: RoomSystem<VehicleRules> = (
  _world,
  _seconds,
  { game, room, now },
) => {
  if (room.phase !== 'combat') {
    for (const vehicle of roomVehicles(room.world))
      vehicle.contacts = { rosters: [], wave: room.wave, position: vehicle.state.p };
    return;
  }
  const plan = game.plan(room),
    frames = contactFrames(room, plan, now);
  for (const vehicle of roomVehicles(room.world)) {
    if (vehicle.state.hp <= 0) continue;
    const latch = vehicle.contacts?.wave === room.wave ? vehicle.contacts : undefined;
    const previous = latch?.position ?? vehicle.state.p;
    const contacts: number[] = [],
      latched = new Set(latch?.rosters);
    frames.forEach((frame, rosterIndex) => {
      // Debug dummies never wear vehicles down (their HP is symbolic).
      if (!frame || room.kills.has(rosterIndex) || plan.roster[rosterIndex].dummy) return;
      const radius = MAP.metres(
        plan.roster[rosterIndex].size * 0.7 * enemySizeFactor(plan.roster[rosterIndex].type) + 0.3,
      );
      // Fast conservative swept AABB reject; never skip an exact contact.
      if (!sweptSphereMayTouch(previous, vehicle.state.p, frame.p, radius)) return;
      const touching = distance(frame.p, vehicle.state.p) <= radius;
      const impact = touching || segmentSphere(previous, vehicle.state.p, frame.p, radius) !== null;
      if (impact && !latched.has(rosterIndex)) {
        vehicle.state.hp = Math.max(
          0,
          vehicle.state.hp -
            collisionDamage(plan.roster[rosterIndex].hp, room.enemyDamage[rosterIndex] || 0),
        );
      }
      if (impact) contacts.push(rosterIndex);
    });
    vehicle.contacts = { rosters: contacts, wave: room.wave, position: vehicle.state.p };
  }
};

// Enemy positions for vehicle contacts. advance() runs on every command of
// every player (twice per sync); recomputing the whole swarm each time made
// server cost grow as players × enemies. Positions are reused for at most
// CONTACT_FRAME_MS, and recomputed at once if the roster, wave or clock
// goes back. Vehicle segments are still swept exactly on every call.
function contactFrames(room: Room, plan: WavePlan, now: number): (SwarmPose | null)[] {
  const cache = room.contactFrameCache,
    poses = groundPoses(room.world);
  if (
    cache &&
    cache.roster === plan.roster &&
    cache.revision === room.rosterRevision &&
    cache.wave === room.wave &&
    cache.started === room.started &&
    cache.agents === poses.size &&
    now >= cache.at &&
    now - cache.at < CONTACT_FRAME_MS
  )
    return cache.frames;
  const frames = swarmFrame(plan.roster, (now - room.started) / 1000, poses);
  room.contactFrameCache = {
    roster: plan.roster,
    revision: room.rosterRevision,
    wave: room.wave,
    started: room.started,
    agents: poses.size,
    at: now,
    frames,
  };
  return frames;
}
