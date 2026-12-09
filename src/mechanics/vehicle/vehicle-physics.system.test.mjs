// A driven vehicle in the ECS (src/mechanics/vehicle/vehicle-physics.system.ts): one server, a
// driver and a spectator. The server simulates the Castor while nobody drives it; boarding hands
// the authority to the driver, who simulates it and sends its pose back; leaving hands it back,
// engine off, with its speed. A delivery copies the sender's pose, speeds and owner onto the
// receiver's copy (the transport is not this test's subject). Each side has one physics world
// with its decor: its own vehicles meet the others (kinematic at their received pose) and the decor.
import { loadPhysics } from '../../engine/physics/havok.ts';
import { Authority, Motion, SERVER, Transform } from '../../engine/ecs/components.ts';
import assert from 'node:assert/strict';
import { boundsOf } from '../../engine/physics/oriented-collider.ts';
import { MAP } from '../../common/scale.ts';
import { VEHICLES } from '../../catalog/vehicles.ts';
import { createGameWorld, spawn } from '../../engine/ecs/ecs.ts';
import {
  Rest,
  Drive,
  owned,
  physicsWorld,
  setOwner,
  spawnVehicle,
  usePhysics,
} from './vehicle-physics.system.ts';
import { vehicleSchedule } from './vehicle-steps.system.ts';

const havok = await loadPhysics();
const DT = 1 / 60;
/** What a side sends of a moving body: pose and speeds. */
const POSE = [
  ...['px', 'py', 'pz', 'qx', 'qy', 'qz', 'qw'].map((axis) => Transform[axis]),
  ...['vx', 'vy', 'vz'].map((axis) => Motion[axis]),
];
/** What the server sends: the pose and the owner. */
const FIELDS = [...POSE, Authority.owner];
/** Delivers `fields` of `from` to the receiver's copy of it. */
const copyFields = (fields, from, to) => {
  for (const field of fields) field.set(to, field.get(from));
};
const schedule = vehicleSchedule();
const run = (world, side, seconds) => {
  for (let time = 0; time < seconds; time += DT) schedule.run(world, DT, side);
};
const pos = (entity) => [
  Transform.px.get(entity),
  Transform.py.get(entity),
  Transform.pz.get(entity),
];
const dist = (from, to) => Math.hypot(from[0] - to[0], from[2] - to[2]);
const metres = (distance) => distance / MAP.metres(1);
const close = (actual, expected, label) =>
  actual.forEach((component, axis) =>
    assert.ok(Math.abs(component - expected[axis]) < 1e-3, `${label}: ${actual} vs ${expected}`),
  );

// A client: its world, its copies of the server's entities, and a constructor for those it
// learns about.
const client = (withPhysics) => {
  const world = createGameWorld();
  if (withPhysics) usePhysics(world, havok);
  const copies = new Map();
  const ids = { local: (server) => copies.get(server) };
  const local = (server) => {
    const vehicleEntity = spawnVehicle(world, { p: [0, 0, 0] });
    copies.set(server, vehicleEntity);
    return vehicleEntity;
  };
  return { world, ids, local };
};

// The server: a player entity (its id is the driver's owner id) and a Castor on the floor.
const serverWorld = createGameWorld();
usePhysics(serverWorld, havok);
const player = spawn(serverWorld);
const vehicle = spawnVehicle(serverWorld, { p: [0, VEHICLES.castor.gear + 0.002, 0] });
const server = { me: SERVER };
assert.notEqual(player, SERVER);

// 1. Nobody drives it: the server simulates it, it settles where it is.
run(serverWorld, server, 2);
const parked = pos(vehicle);
assert.ok(metres(dist(parked, [0, 0, 0])) < 0.1, 'settled in place');

// 2. The server sends the vehicle to the driver and a spectator: each makes its copy.
const driver = client(true),
  spectator = client(false);
const send = (to) => copyFields(FIELDS, vehicle, to.ids.local(vehicle) ?? to.local(vehicle));
for (const to of [driver, spectator]) {
  send(to);
  close(pos(to.ids.local(vehicle)), parked, 'the copy has the pose');
}

// 3. Boarding: the server hands the vehicle to the driver (`setOwner`), and the driver learns it.
setOwner(serverWorld, vehicle, player);
send(driver);
const mine = driver.ids.local(vehicle);
assert.equal(Authority.owner.get(mine), player, 'the driver knows the vehicle is its own');

// 4. The driver simulates it (it starts from the replicated pose); the server no longer does.
const side = { me: player };
setOwner(driver.world, mine, player);
assert.deepEqual(owned(serverWorld, SERVER), [], 'the server leaves it to its driver');
Drive.forward.set(mine, 1);
run(driver.world, side, 2);
// Throttle released: it coasts, then the brakes hold it once slow.
Drive.forward.set(mine, 0);
for (
  let elapsed = 0;
  elapsed < 60 && Math.hypot(Motion.vx.get(mine), Motion.vz.get(mine)) > MAP.metres(0.05);
  elapsed += 0.5
)
  run(driver.world, side, 0.5);
assert.ok(
  Math.hypot(Motion.vx.get(mine), Motion.vz.get(mine)) <= MAP.metres(0.05),
  'the driver stopped',
);
run(serverWorld, server, 2);
const driven = pos(mine);
assert.ok(metres(dist(driven, parked)) > 1, `driven ${metres(dist(driven, parked))} m`);
close(pos(vehicle), parked, 'the server did not move it meanwhile');

// 5. The driver sends its pose; the server applies what the owner of a vehicle sends.
assert.deepEqual(owned(driver.world, player), [mine]);
assert.equal(Authority.owner.get(vehicle), player);
copyFields(POSE, mine, vehicle);
close(pos(vehicle), driven, 'the server has the driver’s pose');

// 6. Leaving a stopped vehicle: it goes back to the server and stays where it was left.
setOwner(serverWorld, vehicle, SERVER);
assert.equal(Authority.owner.get(vehicle), SERVER);
run(serverWorld, server, 3);
const left = pos(vehicle);
assert.ok(
  metres(dist(left, driven)) < 0.6,
  `stays where it was left (${metres(dist(left, driven))} m)`,
);
send(driver);
assert.equal(Authority.owner.get(mine), SERVER, 'the driver learns it is no longer its own');
assert.deepEqual(owned(driver.world, player), [], 'and stops simulating it');

// 7. The spectator (no Havok) only receives: the latest pose.
send(spectator);
close(pos(spectator.ids.local(vehicle)), left, 'the spectator sees where it stands');

// 7b. Leaving a moving vehicle: it carries its speed (the game's rule), brakes on, engine off;
// once calm it reports no motion and is put to sleep.
{
  const world = createGameWorld();
  usePhysics(world, havok);
  const rolling = spawnVehicle(world, {
    p: [0, VEHICLES.castor.gear + 0.002, 0],
    v: [0, 0, -MAP.metres(8)],
  });
  run(world, server, 0.25);
  const early = -Transform.pz.get(rolling);
  assert.ok(metres(early) > 1, `it keeps rolling (${metres(early)} m in 0.25 s)`);
  run(world, server, 8);
  assert.equal(Rest.frozen.get(rolling), 1, 'stopped, then put to sleep');
  assert.deepEqual(
    [Motion.vx.get(rolling), Motion.vy.get(rolling), Motion.vz.get(rolling)],
    [0, 0, 0],
    'no motion left at rest',
  );
}

// 8. One physics world per side, for every vehicle and the decor. Ahead of the driven Castor
// (it drives towards -z) stand another vehicle, then a wall: the driver's Castor stops against
// what it meets instead of crossing it, and the other vehicle, owned by the server, stays put.
{
  const length = MAP.metres(VEHICLES.castor.length),
    floor = VEHICLES.castor.gear + 0.002;
  const drive = (obstacles, makeOther) => {
    const world = createGameWorld();
    usePhysics(world, havok, obstacles);
    const me = { me: 7 };
    const mine = spawnVehicle(world, { p: [0, floor, 0] });
    setOwner(world, mine, me.me);
    const other = makeOther ? spawnVehicle(world, { p: [0, floor, -3 * length] }) : null;
    Drive.forward.set(mine, 1);
    let ahead = 0;
    for (let time = 0; time < 4; time += DT) {
      schedule.run(world, DT, me);
      ahead = Math.min(ahead, Transform.pz.get(mine));
    }
    return { world, mine, other, ahead };
  };
  const met = drive([], true);
  assert.equal(
    [...physicsWorld(met.world).world.bodies.values()].filter((body) => body.motion !== 'static')
      .length,
    2,
    'both vehicles share the world',
  );
  assert.ok(met.ahead < -length, `it drove towards the other (${metres(met.ahead)} m)`);
  assert.ok(
    met.ahead > -3 * length + 0.5 * length,
    `it stops against the other vehicle (front at ${metres(met.ahead)} m)`,
  );
  assert.equal(Transform.pz.get(met.other), -3 * length, 'the other vehicle is not pushed');
  const wall = boundsOf(
    -10 * length,
    0,
    -3 * length - MAP.metres(0.5),
    10 * length,
    MAP.metres(3),
    -3 * length,
  );
  const blocked = drive([wall], false);
  assert.ok(
    blocked.ahead > -3 * length - 0.2 * length && blocked.ahead < -length,
    `it stops at the wall (front at ${metres(blocked.ahead)} m)`,
  );
}
console.log('test-ecs-vehicle ok');
