// The room's vehicles on the server, as systems of its step (src/app/server/room-schedule.ts).
import { MAP, enemySizeFactor } from '../../common/scale.ts';
import { EcsVehicleHost, isHostedVehicle, unhostVehicle } from './ecs-host.ts';
import { collisionDamage } from '../vehicle-care.ts';
import { layoutSolids } from '../../office/layouts.ts';
import { purgatorySolids } from '../../office/sky-passage.ts';
import { segmentSphere } from '../../combat/ordnance.ts';
import { sweptSphereMayTouch } from '../../engine/physics/swept-broadphase.ts';
import { swarmFrame } from '../../waves/waves.ts';
import { decorFor, physicsEngine } from '../../office/server/office-physics.ts';
import type { RoomSystem } from '../../common/server/room.ts';
import type { Collider } from '../../engine/physics/oriented-collider.ts';
import type { WavePlan } from '../../waves/waves.ts';
import type { Room } from '../../common/server/room.ts';
import { groundPoses } from '../../creatures/server/ground-walk.ts';
import { roomVehicles, updateState, vehicleById } from './room-vehicles.ts';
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
    if (vehicle.seats.has('pilot') || vehicle.state.hp <= 0) {
      unhostVehicle(world, vehicle.id);
      continue;
    }
    hosted.push({ id: vehicle.id, type: vehicle.type, state: vehicle.state });
  }
  if (!hosted.length) return;
  const R = physicsEngine();
  if (!R) return; // still loading: the vehicle stays where it was left
  // The room's hosted vehicles (src/vehicles/server/ecs-host.ts). Vacant aircraft also rest on Saint Pierre's
  // cloud (docs/purgatory-sky.md).
  room.ecsHost ??= new EcsVehicleHost(
    R,
    decorFor(room.layout),
    [...(game.fixedSolids ?? layoutSolids()), ...purgatorySolids()],
    room.world,
  );
  room.ecsHost.sync(hosted);
  const updates = room.ecsHost.step(now);
  for (const update of updates) {
    const v = vehicleById(room.world, update.id);
    if (!v) continue;
    updateState(v.state, update.state);
    if (update.destroyed) v.state.hp = 0;
    if (update.destroyed) unhostVehicle(world, update.id);
    // Left the pad: dead, or in the air for a while once it has settled (a bounce or a
    // gust on the pad is not leaving it).
    if (v.state.landed || now < (v.settleUntil ?? 0)) v.airSince = null;
    else v.airSince ??= now;
    if (v.state.hp <= 0 || (v.airSince !== null && now - v.airSince >= AIRBORNE_MS)) v.ready = 0;
  }
};

/** The insects a flying vehicle runs into wear it down, once per contact. */
export const vehicleContacts: RoomSystem<VehicleRules> = (
  _world,
  _seconds,
  { game, room, now },
) => {
  if (room.phase !== 'combat') {
    for (const vehicle of roomVehicles(room.world)) {
      vehicle.contacts = [];
      vehicle.contactWave = room.wave;
      vehicle.contactPosition = [...vehicle.state.p];
    }
    return;
  }
  const plan = game.plan(room),
    frames = contactFrames(room, plan, now);
  for (const vehicle of roomVehicles(room.world)) {
    if (vehicle.state.hp <= 0) continue;
    const previous =
      vehicle.contactWave === room.wave
        ? vehicle.contactPosition || vehicle.state.p
        : vehicle.state.p;
    const contacts: any[] = [],
      latched = new Set(vehicle.contactWave === room.wave ? vehicle.contacts : []);
    frames.forEach((frame: any, i: any) => {
      // Debug dummies never wear vehicles down (their HP is symbolic).
      if (!frame || room.kills.has(i) || plan.roster[i].dummy) return;
      const radius = MAP.metres(
        plan.roster[i].size * 0.7 * enemySizeFactor(plan.roster[i].type) + 0.3,
      );
      // Fast conservative swept AABB reject; never skip an exact contact.
      if (!sweptSphereMayTouch(previous, vehicle.state.p, frame.p, radius)) return;
      const touching =
        Math.hypot(...vehicle.state.p.map((n: any, j: any) => n - frame.p[j])) <= radius;
      const impact = touching || segmentSphere(previous, vehicle.state.p, frame.p, radius) !== null;
      if (impact && !latched.has(i)) {
        vehicle.state.hp = Math.max(
          0,
          vehicle.state.hp - collisionDamage(plan.roster[i].hp, room.enemyDamage[i] || 0),
        );
      }
      if (impact) contacts.push(i);
    });
    vehicle.contacts = contacts;
    vehicle.contactWave = room.wave;
    vehicle.contactPosition = [...vehicle.state.p];
  }
};

// Enemy positions for vehicle contacts. advance() runs on every command of
// every player (twice per sync); recomputing the whole swarm each time made
// server cost grow as players × enemies. Positions are reused for at most
// CONTACT_FRAME_MS, and recomputed at once if the roster, wave or clock
// goes back. Vehicle segments are still swept exactly on every call.
function contactFrames(room: any, plan: any, now: any) {
  const c = room.contactFrameCache,
    poses = groundPoses(room.world);
  if (
    c &&
    c.roster === plan.roster &&
    c.revision === room.rosterRevision &&
    c.wave === room.wave &&
    c.started === room.started &&
    c.agents === poses.size &&
    now >= c.at &&
    now - c.at < CONTACT_FRAME_MS
  )
    return c.frames;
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
