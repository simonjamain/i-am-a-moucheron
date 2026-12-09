// The server parks the aircraft a pilot leaves (src/mechanics/vehicle/server/parked-vehicles.system.ts through Game): brakes on,
// physics on the decor, asleep when at rest; a pilot sitting down takes it back.
import assert from 'node:assert/strict';
import { Game } from './game.ts';
import { vehicleEntry } from '../../mechanics/seating/vehicle-doors.rules.ts';
import { ACTOR_UNIT, MAP } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../world/office/office-layout.rules.ts';
import { roomVehicles, stateView } from '../../mechanics/vehicle/server/room-vehicles.entities.ts';
import {
  isHostedVehicle,
  unhostVehicle,
} from '../../mechanics/vehicle/server/parked-vehicles.system.ts';
import { occupantOf, playerById } from '../../mechanics/player/server/room-players.entities.ts';

let now = 100000;
const game = new Game({ now: () => now });
const player = game.join({ code: 'PARK', name: 'Pilote' });
const room = game.rooms.get('PARK');
const call = (path, body = {}) =>
  game.command('PARK', player.id, path, body)?.reply ?? game.snapshot(game.rooms.get('PARK'));
const tick = () => {
  now += 50;
  playerById(room.world, player.id).seen = now;
  game.advance(room);
};
const biplane = [...roomVehicles(room.world)].find((vehicle) => vehicle.type === 'fighter');
assert.ok(biplane, 'a starter biplane');
const entry = vehicleEntry(biplane, 'pilot');
const ground = () => {
  const body = game.base(room, playerById(room.world, player.id));
  body.x = (entry.x - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT;
  body.z = (OFFICE_LAYOUT.base.originZ - entry.z) / ACTOR_UNIT;
  body.y = entry.y;
  return { epoch: room.base.epoch, body: { ...body } };
};
const groundState = ground();
call('vehicle-select', { vehicle: biplane.id, seat: 'pilot', ground: groundState });
for (const form of [1, 2])
  call('vehicle-sign', {
    vehicle: biplane.id,
    seat: 'pilot',
    signature: true,
    form,
    ground: groundState,
  });
assert.equal(occupantOf(room.world, biplane.id, 'pilot')?.id, player.id);
assert.ok(!!occupantOf(room.world, biplane.id, 'pilot'), 'flown');

// The aircraft is stopped on the ground: the pilot gets out, the server parks it.
const rest = stateView(biplane.state);
Object.assign(biplane.state, { v: [0, 0, 0], landed: true, gas: 0.5 });
call('vehicle-exit', { state: stateView(biplane.state) });
assert.ok(isHostedVehicle(room.world, biplane.id), 'left by its pilot: parked by the server');
assert.equal(biplane.state.gas, 0, 'engine off');

// The engine loads on first use: step the room until the physics runs and the aircraft sleeps.
let host = null;
for (let attempt = 0; attempt < 400 && !(host = room.ecsHost)?.has?.(biplane.id); attempt++) {
  tick();
  await new Promise((resolve) => setTimeout(resolve, 5));
}
assert.ok(room.ecsHost?.has(biplane.id), 'the room has its plane world');
for (let tickIndex = 0; tickIndex < 400; tickIndex++) tick();
const body = room.ecsHost.body(biplane.id);
assert.ok(body.isSleeping(), 'at rest, the engine put it to sleep');
assert.ok(biplane.state.hp > 0, 'not damaged');
assert.ok(
  Math.hypot(biplane.state.p[0] - rest.p[0], biplane.state.p[2] - rest.p[2]) < MAP.metres(1),
  'it stayed where it was left',
);
assert.ok(Math.abs(biplane.state.p[1] - rest.p[1]) < MAP.metres(1), 'at the same height');

// A pilot sits down again: the aircraft leaves the server's world.
const g2 = ground();
call('vehicle-select', { vehicle: biplane.id, seat: 'pilot', ground: g2 });
for (const form of [1, 2])
  call('vehicle-sign', { vehicle: biplane.id, seat: 'pilot', signature: true, form, ground: g2 });
assert.equal(occupantOf(room.world, biplane.id, 'pilot')?.id, player.id);
tick();
assert.ok(
  !isHostedVehicle(room.world, biplane.id) && !room.ecsHost.has(biplane.id),
  'taken back by a pilot',
);

// A ground vehicle (a tank here) is parked the same way: the server simulates it, puts it to
// sleep once it is at rest, and a shot fired from its gun kicks it awake.
Object.assign(biplane.state, { v: [0, 0, 0], landed: true });
call('vehicle-exit', { state: stateView(biplane.state) });
const tank = game.createVehicle(room, 'tank', 'purchase');
const tankEntry = vehicleEntry(tank, 'pilot');
const tankGround = () => {
  const body = game.base(room, playerById(room.world, player.id));
  body.x = (tankEntry.x - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT;
  body.z = (OFFICE_LAYOUT.base.originZ - tankEntry.z) / ACTOR_UNIT;
  body.y = tankEntry.y;
  return { epoch: room.base.epoch, body: { ...body } };
};
const tg = tankGround();
call('vehicle-select', { vehicle: tank.id, seat: 'pilot', ground: tg });
for (const form of [1, 2])
  call('vehicle-sign', { vehicle: tank.id, seat: 'pilot', signature: true, form, ground: tg });
assert.equal(occupantOf(room.world, tank.id, 'pilot')?.id, player.id);
Object.assign(tank.state, { v: [0, 0, 0], landed: true });
const tankRest = stateView(tank.state);
call('vehicle-exit', { state: stateView(tank.state) });
assert.ok(isHostedVehicle(room.world, tank.id), 'the tank is parked by the server');
for (let tickIndex = 0; tickIndex < 700; tickIndex++) tick();
// Ground vehicles are hosted by the room's ECS world (src/mechanics/vehicle/server/parked-vehicles.system.ts).
assert.ok(room.ecsHost.has(tank.id), 'in the room world');
assert.ok(room.ecsHost.asleep(tank.id), 'asleep at rest');
assert.ok(tank.state.hp > 0, 'not damaged');
assert.ok(
  Math.hypot(tank.state.p[0] - tankRest.p[0], tank.state.p[2] - tankRest.p[2]) < MAP.metres(1),
  'the tank stayed where it was left',
);
room.ecsHost.kick(tank.id, [0, 0, -1]);
assert.ok(!room.ecsHost.asleep(tank.id), 'a gun shot wakes it');

// Leaving is always possible, moving or not, on the ground or in the air: the pilot comes out
// where the aircraft is, carrying its speed; a standing one drops him at the door.
const board = () => {
  const landedState = ground();
  call('vehicle-select', { vehicle: biplane.id, seat: 'pilot', ground: landedState });
  for (const form of [1, 2])
    call('vehicle-sign', {
      vehicle: biplane.id,
      seat: 'pilot',
      signature: true,
      form,
      ground: landedState,
    });
  assert.equal(occupantOf(room.world, biplane.id, 'pilot')?.id, player.id);
};
const walker = () => playerById(room.world, player.id).state.walkSpawn;
for (const [name, motion, airborne] of [
  ['rolling fast', { landed: true, v: [0, 0, -MAP.metres(12)] }, true],
  ['in the air', { landed: false, v: [0, 0, -MAP.metres(40)] }, true],
  ['standing', { landed: true, v: [0, 0, 0] }, false],
]) {
  tick();
  unhostVehicle(room.world, biplane.id);
  board();
  Object.assign(biplane.state, motion);
  call('vehicle-exit', { state: stateView(biplane.state) });
  assert.equal(playerById(room.world, player.id).mode, 'foot', name + ': got out');
  assert.equal(
    walker().airborne,
    airborne,
    name + ': ' + (airborne ? 'keeps moving' : 'at the door'),
  );
  if (airborne) assert.equal(walker().vz, motion.v[2], name + ': carries the speed');
}
game.rooms.forEach((room) => room.ecsHost?.dispose());
console.log('test-plane-server ok');
