// Prototype of a driven vehicle in the ECS (src/mechanics/vehicle/vehicle-physics.system.ts, src/engine/ecs/ecs-replication.ts): one
// server, a driver and a spectator. The server simulates the Castor while nobody drives it;
// boarding hands the authority to the driver, who simulates it and sends its pose back;
// leaving hands it back, engine off, with its speed. Replication sends differences from the acknowledged state,
// so a lost packet is repaired by the next one. Each side has one Rapier world with its decor:
// its own vehicles meet the others (kinematic at their received pose) and the decor.
import { Authority, Motion, OWNER, POSE, SERVER, Transform } from '../../engine/ecs/components.ts';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { MAP } from '../../common/scale.ts';
import { loadRapier } from '../../engine/physics/physics-world.ts';
import { VEHICLES } from '../../catalog/vehicles.ts';
import { NetIds, createGameWorld, spawn } from '../../engine/ecs/ecs.ts';
import { DeltaSender, applyDelta } from '../../engine/ecs/ecs-replication.ts';
import {
  Rest,
  Drive,
  owned,
  physicsWorld,
  setOwner,
  spawnVehicle,
  usePhysics,
  vehicleSchedule,
} from './vehicle-physics.system.ts';

const RAPIER = await loadRapier(() => import('@dimforge/rapier3d-compat'));
const DT = 1 / 60;
const FIELDS = [...POSE, ...OWNER];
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

// A client: its world, its net ids, and a constructor for entities it learns about.
const client = (withRapier) => {
  const world = createGameWorld();
  if (withRapier) usePhysics(world, RAPIER);
  const ids = new NetIds();
  const local = (net) => {
    const vehicleEntity = spawnVehicle(world, { p: [0, 0, 0] });
    ids.bind(net, vehicleEntity);
    return vehicleEntity;
  };
  return { world, ids, local };
};

// The server: a player entity (its id is the driver's owner id) and a Castor on the floor.
const serverWorld = createGameWorld();
usePhysics(serverWorld, RAPIER);
const player = spawn(serverWorld);
const vehicle = spawnVehicle(serverWorld, { p: [0, VEHICLES.castor.gear + 0.002, 0] });
const server = { me: SERVER };
assert.notEqual(player, SERVER);

// 1. Nobody drives it: the server simulates it, it settles where it is.
run(serverWorld, server, 2);
const parked = pos(vehicle);
assert.ok(metres(dist(parked, [0, 0, 0])) < 0.1, 'settled in place');

// 2. Replication towards the driver and a spectator: everything first, then nothing.
const driver = client(true),
  spectator = client(false);
const toDriver = new DeltaSender(FIELDS),
  toSpectator = new DeltaSender(FIELDS);
const send = (sender, to) => {
  const { seq, bytes } = sender.encode([{ net: vehicle, entity: vehicle }]);
  return { seq, bytes, deliver: () => applyDelta(bytes, FIELDS, to.ids, to.local) };
};
for (const [sender, to] of [
  [toDriver, driver],
  [toSpectator, spectator],
]) {
  const first = send(sender, to);
  sender.ack(first.deliver().seq);
  close(pos(to.ids.local(vehicle)), parked, 'the copy has the pose');
  const again = send(sender, to);
  assert.equal(again.bytes.byteLength, 6, 'acknowledged and unchanged: an empty packet');
}

// 3. Boarding: the server hands the vehicle to the driver (`setOwner`). The packet carrying it is lost;
// the next one carries the change again, until it is acknowledged.
setOwner(serverWorld, vehicle, player);
const lost = send(toDriver, driver);
assert.ok(lost.bytes.byteLength > 6, 'the owner change is sent');
const repaired = send(toDriver, driver);
assert.ok(repaired.bytes.byteLength > 6, 'not acknowledged: sent again');
toDriver.ack(repaired.deliver().seq);
const mine = driver.ids.local(vehicle);
assert.equal(Authority.owner.get(mine), player, 'the driver knows the vehicle is its own');
assert.equal(send(toDriver, driver).bytes.byteLength, 6);
assert.equal(toDriver.unacknowledged, 0, 'the lost packet is no longer awaited');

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
const toServer = new DeltaSender(POSE);
const serverIds = new NetIds();
serverIds.bind(vehicle, vehicle);
const upload = toServer.encode(
  owned(driver.world, player).map((entity) => ({ net: vehicle, entity })),
);
assert.equal(Authority.owner.get(vehicle), player);
toServer.ack(
  applyDelta(upload.bytes, POSE, serverIds, () => {
    throw Error('the server knows its vehicles');
  }).seq,
);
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
toDriver.ack(send(toDriver, driver).deliver().seq);
assert.equal(Authority.owner.get(mine), SERVER, 'the driver learns it is no longer its own');
assert.deepEqual(owned(driver.world, player), [], 'and stops simulating it');

// 7. The spectator (no Rapier) only receives: the latest pose, about 44 bytes for one vehicle.
const view = send(toSpectator, spectator);
toSpectator.ack(view.deliver().seq);
close(pos(spectator.ids.local(vehicle)), left, 'the spectator sees where it stands');
assert.ok(
  view.bytes.byteLength <= 6 + 6 + 3 * 4 + 4 * 2 + 3 * 4 + 4,
  `${view.bytes.byteLength} bytes`,
);

// 7b. Leaving a moving vehicle: it carries its speed (the game's rule), brakes on, engine off;
// once calm it reports no motion and is put to sleep.
{
  const world = createGameWorld();
  usePhysics(world, RAPIER);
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

// 8. One Rapier world per side, for every vehicle and the decor. Ahead of the driven Castor
// (it drives towards -z) stand another vehicle, then a wall: the driver's Castor stops against
// what it meets instead of crossing it, and the other vehicle, owned by the server, stays put.
{
  const length = MAP.metres(VEHICLES.castor.length),
    floor = VEHICLES.castor.gear + 0.002;
  const drive = (obstacles, makeOther) => {
    const world = createGameWorld();
    usePhysics(world, RAPIER, obstacles);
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
  assert.equal(physicsWorld(met.world).world.bodies.len(), 2, 'both vehicles share the world');
  assert.ok(met.ahead < -length, `it drove towards the other (${metres(met.ahead)} m)`);
  assert.ok(
    met.ahead > -3 * length + 0.5 * length,
    `it stops against the other vehicle (front at ${metres(met.ahead)} m)`,
  );
  assert.equal(Transform.pz.get(met.other), -3 * length, 'the other vehicle is not pushed');
  const wall = new THREE.Box3(
    new THREE.Vector3(-10 * length, 0, -3 * length - MAP.metres(0.5)),
    new THREE.Vector3(10 * length, MAP.metres(3), -3 * length),
  );
  const blocked = drive([wall], false);
  assert.ok(
    blocked.ahead > -3 * length - 0.2 * length && blocked.ahead < -length,
    `it stops at the wall (front at ${metres(blocked.ahead)} m)`,
  );
}
console.log('test-ecs-vehicle ok');
