// Prototype of a driven vehicle in the ECS (src/vehicles/ecs-vehicles.ts, src/engine/ecs/ecs-replication.ts): one
// server, a driver and a spectator. The server simulates the Castor while nobody drives it;
// boarding hands the authority to the driver, who simulates it and sends its pose back;
// leaving hands it back, engine off, with its speed. Replication sends differences from the acknowledged state,
// so a lost packet is repaired by the next one. Each side has one Rapier world with its decor:
// its own vehicles meet the others (kinematic at their received pose) and the decor.
import assert from 'node:assert/strict';
import * as T from 'three/webgpu';
<<<<<<< HEAD:src/vehicles/ecs-vehicles.test.mjs
import { MAP } from '../common/scale.ts';
import { loadRapier } from '../engine/physics/physics-world.ts';
import { VEHICLES } from './fleet.ts';
import { NetIds, createGameWorld, spawn } from '../engine/ecs/ecs.ts';
import { DeltaSender, applyDelta } from '../engine/ecs/ecs-replication.ts';
=======
import { MAP } from '../src/scale.ts';
import { loadRapier } from '../src/physics-world.ts';
import { VEHICLES } from '../src/fleet.ts';
import { NetIds, createGameWorld, spawn } from '../src/ecs.ts';
import { DeltaSender, applyDelta } from '../src/ecs-replication.ts';
>>>>>>> origin/main:scripts/test-ecs-vehicle.mjs
import {
  Authority,
  Motion,
  Rest,
  Drive,
  OWNER,
  POSE,
  SERVER,
  Transform,
  board,
  leave,
  owned,
  physicsWorld,
  setOwner,
  spawnVehicle,
  usePhysics,
  vehicleSchedule,
  vehicleState,
} from './ecs-vehicles.ts';

const R = await loadRapier(() => import('@dimforge/rapier3d-compat'));
const DT = 1 / 60;
const FIELDS = [...POSE, ...OWNER];
const schedule = vehicleSchedule();
const run = (w, side, seconds) => {
  for (let t = 0; t < seconds; t += DT) schedule.run(w, DT, side);
};
const pos = (e) => [Transform.px.get(e), Transform.py.get(e), Transform.pz.get(e)];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const metres = (d) => d / MAP.metres(1);
const close = (a, b, label) =>
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-3, `${label}: ${a} vs ${b}`));

// A client: its world, its net ids, and a constructor for entities it learns about.
const client = (withRapier) => {
  const w = createGameWorld();
  if (withRapier) usePhysics(w, R);
  const ids = new NetIds();
  const local = (net) => {
    const e = spawnVehicle(w, { p: [0, 0, 0] });
    ids.bind(net, e);
    return e;
  };
  return { w, ids, local };
};

// The server: a player entity (its id is the driver's owner id) and a Castor on the floor.
const S = createGameWorld();
usePhysics(S, R);
const player = spawn(S);
const vehicle = spawnVehicle(S, { p: [0, VEHICLES.castor.gear + 0.002, 0] });
const server = { me: SERVER };
assert.notEqual(player, SERVER);

// 1. Nobody drives it: the server simulates it, it settles where it is.
run(S, server, 2);
const parked = pos(vehicle);
assert.ok(metres(dist(parked, [0, 0, 0])) < 0.1, 'settled in place');

// 2. Replication towards the driver and a spectator: everything first, then nothing.
const driver = client(true),
  spectator = client(false);
const toDriver = new DeltaSender(FIELDS),
  toSpectator = new DeltaSender(FIELDS);
const send = (sender, to) => {
  const { seq, bytes } = sender.encode([{ net: vehicle, e: vehicle }]);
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

// 3. Boarding: the server hands the vehicle to the driver. The packet carrying it is lost;
// the next one carries the change again, until it is acknowledged.
board(S, player, vehicle, player);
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
setOwner(driver.w, mine, player);
assert.deepEqual(owned(S, SERVER), [], 'the server leaves it to its driver');
Drive.forward.set(mine, 1);
run(driver.w, side, 2);
// Throttle released: it coasts, then the brakes hold it once slow.
Drive.forward.set(mine, 0);
for (
  let t = 0;
  t < 60 && Math.hypot(Motion.vx.get(mine), Motion.vz.get(mine)) > MAP.metres(0.05);
  t += 0.5
)
  run(driver.w, side, 0.5);
assert.ok(
  Math.hypot(Motion.vx.get(mine), Motion.vz.get(mine)) <= MAP.metres(0.05),
  'the driver stopped',
);
run(S, server, 2);
const driven = pos(mine);
assert.ok(metres(dist(driven, parked)) > 1, `driven ${metres(dist(driven, parked))} m`);
close(pos(vehicle), parked, 'the server did not move it meanwhile');

// 5. The driver sends its pose; the server applies what the owner of a vehicle sends.
const toServer = new DeltaSender(POSE);
const serverIds = new NetIds();
serverIds.bind(vehicle, vehicle);
const upload = toServer.encode(owned(driver.w, player).map((e) => ({ net: vehicle, e })));
assert.equal(Authority.owner.get(vehicle), player);
toServer.ack(
  applyDelta(upload.bytes, POSE, serverIds, () => {
    throw Error('the server knows its vehicles');
  }).seq,
);
close(pos(vehicle), driven, 'the server has the driver’s pose');

// 6. Leaving a stopped vehicle: it goes back to the server and stays where it was left.
leave(S, player, vehicle);
assert.equal(Authority.owner.get(vehicle), SERVER);
run(S, server, 3);
const left = pos(vehicle);
assert.ok(
  metres(dist(left, driven)) < 0.6,
  `stays where it was left (${metres(dist(left, driven))} m)`,
);
toDriver.ack(send(toDriver, driver).deliver().seq);
assert.equal(Authority.owner.get(mine), SERVER, 'the driver learns it is no longer its own');
assert.deepEqual(owned(driver.w, player), [], 'and stops simulating it');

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
  const w = createGameWorld();
  usePhysics(w, R);
  const rolling = spawnVehicle(w, {
    p: [0, VEHICLES.castor.gear + 0.002, 0],
    v: [0, 0, -MAP.metres(8)],
  });
  run(w, server, 0.25);
  const early = -Transform.pz.get(rolling);
  assert.ok(metres(early) > 1, `it keeps rolling (${metres(early)} m in 0.25 s)`);
  run(w, server, 8);
  assert.equal(Rest.frozen.get(rolling), 1, 'stopped, then put to sleep');
  assert.deepEqual(vehicleState(rolling).v, [0, 0, 0], 'no motion reported at rest');
}

// 8. One Rapier world per side, for every vehicle and the decor. Ahead of the driven Castor
// (it drives towards -z) stand another vehicle, then a wall: the driver's Castor stops against
// what it meets instead of crossing it, and the other vehicle, owned by the server, stays put.
{
  const length = MAP.metres(VEHICLES.castor.length),
    floor = VEHICLES.castor.gear + 0.002;
  const drive = (obstacles, makeOther) => {
    const w = createGameWorld();
    usePhysics(w, R, obstacles);
    const me = { me: 7 };
    const mine = spawnVehicle(w, { p: [0, floor, 0] });
    setOwner(w, mine, me.me);
    const other = makeOther ? spawnVehicle(w, { p: [0, floor, -3 * length] }) : null;
    Drive.forward.set(mine, 1);
    let ahead = 0;
    for (let t = 0; t < 4; t += DT) {
      schedule.run(w, DT, me);
      ahead = Math.min(ahead, Transform.pz.get(mine));
    }
    return { w, mine, other, ahead };
  };
  const met = drive([], true);
  assert.equal(physicsWorld(met.w).world.bodies.len(), 2, 'both vehicles share the world');
  assert.ok(met.ahead < -length, `it drove towards the other (${metres(met.ahead)} m)`);
  assert.ok(
    met.ahead > -3 * length + 0.5 * length,
    `it stops against the other vehicle (front at ${metres(met.ahead)} m)`,
  );
  assert.equal(Transform.pz.get(met.other), -3 * length, 'the other vehicle is not pushed');
  const wall = new T.Box3(
    new T.Vector3(-10 * length, 0, -3 * length - MAP.metres(0.5)),
    new T.Vector3(10 * length, MAP.metres(3), -3 * length),
  );
  const blocked = drive([wall], false);
  assert.ok(
    blocked.ahead > -3 * length - 0.2 * length && blocked.ahead < -length,
    `it stops at the wall (front at ${metres(blocked.ahead)} m)`,
  );
}
console.log('test-ecs-vehicle ok');
