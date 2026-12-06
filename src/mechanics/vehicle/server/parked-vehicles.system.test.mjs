// The server's ECS world for the vehicles nobody drives (src/mechanics/vehicle/server/parked-vehicles.system.ts): the ground
// vehicles (the aircraft: test-ecs-host-aircraft.mjs), then the same through Game.
import assert from 'node:assert/strict';
import { Game } from '../../../app/server/game.ts';
import { loadServerPhysics } from '../../../world/office/server/office.physics.ts';
import { EcsVehicleHost, ECS_HOSTED, isHostedVehicle } from './parked-vehicles.system.ts';
import { alive, has } from '../../../engine/ecs/ecs.ts';
import { Rig, poseOf } from '../../../vehicles/ecs-vehicles.ts';
import { loadRapier, toPhysics } from '../../../engine/physics/physics-world.ts';
import { VEHICLES, vehiclePad } from '../../../catalog/vehicles.ts';
import { MAP } from '../../../common/scale.ts';
import { vehicleById, vehicleEntity } from './room-vehicles.entities.ts';
import { playerById } from '../../player/server/room-players.entities.ts';

const RAPIER = await loadRapier(() => import('@dimforge/rapier3d-compat'));
const TYPES = ['castor', 'tank', 'flaktruck'];
const vehicle = (type, id, position, extra = {}) => ({
  id,
  type,
  state: { p: position, q: [0, 0, 0, 1], v: [0, 0, 0], omega: [0, 0, 0], hp: 100, ...extra },
});
const castor = (id, position, extra) => vehicle('castor', id, position, extra);
const body = (host, id) => Rig.get(host.entity(id)).rig.bodies[0];
// Each update with the pose and speeds its vehicle's columns hold then.
const steps = (host, now) =>
  host.step(now).map((update) => ({
    ...update,
    state: { ...update.state, ...poseOf(host.entity(update.id)) },
  }));
const run = (host, seconds, from = 0) => {
  let time = from,
    updates = [];
  for (; time < from + seconds * 1000; time += 50) updates = updates.concat(steps(host, time));
  return { t: time, updates };
};
for (const type of TYPES) assert.ok(ECS_HOSTED.has(type), type);

// 1. Flat floor and a 7° slope, nose uphill and downhill: brakes on, it settles where it was
// left, is not destroyed, and is put to sleep.
for (const type of TYPES)
  for (const [slopeName, sign] of [
    ['flat', 0],
    ['nose uphill', 1],
    ['nose downhill', -1],
  ]) {
    const name = `${type} ${slopeName}`;
    const host = new EcsVehicleHost(RAPIER, null, []);
    const slope = (7 * Math.PI) / 180;
    if (sign)
      host.physics.world.createCollider(
        RAPIER.ColliderDesc.cuboid(60, 0.5, 400)
          .setTranslation(0, -0.5 * Math.cos(slope), 0)
          .setRotation({
            x: Math.sin((sign * slope) / 2),
            y: 0,
            z: 0,
            w: Math.cos((sign * slope) / 2),
          })
          .setFriction(1),
      );
    host.sync([vehicle(type, 'g', [0, VEHICLES[type].gear + 0.002 + (sign ? 0.004 : 0), 0])]);
    const { updates } = run(host, 16);
    const last = updates.filter((update) => update.id === 'g').at(-1);
    assert.ok(last && !last.destroyed, `${name}: not destroyed`);
    const speed = Math.hypot(last.state.v[0], last.state.v[2]) / MAP.metres(1);
    assert.ok(speed < 0.2, `${name}: at rest (${speed.toFixed(3)} m/s)`);
    assert.ok(host.asleep('g'), `${name}: asleep`);
    assert.ok(Math.abs(last.state.p[2]) < MAP.metres(1), `${name}: did not creep away`);
    host.dispose();
  }

// 2. At rest it reports no motion: the solver's residue (upwards, a slight spin) made a bought
// Castor or DCA truck creep upwards in the clients' display. The report is zero before it even
// sleeps.
for (const type of TYPES) {
  const host = new EcsVehicleHost(RAPIER, null, []);
  host.sync([vehicle(type, 'g', [0, VEHICLES[type].gear, 0])]);
  const { updates } = run(host, 6);
  const mine = updates.filter((update) => update.id === 'g');
  assert.ok(host.asleep('g'), type + ' fell asleep');
  assert.deepEqual(mine.at(-1).state.v, [0, 0, 0], type + ' asleep: no velocity reported');
  assert.deepEqual(mine.at(-1).state.omega, [0, 0, 0], type + ' asleep: no spin reported');
  assert.ok(
    mine.some((update) => Math.hypot(...update.state.v) === 0 && !host.asleep('g')) ||
      mine.filter((update) => Math.hypot(...update.state.v) === 0).length > 1,
    type + ' reports rest before it is put to sleep',
  );
  // Asleep, it is no longer reported: nothing to send.
  assert.deepEqual(run(host, 2, 6000).updates, [], type + ' asleep: no updates');
  // The body itself carries no velocity either: waking it later starts from rest.
  const linear = body(host, 'g').linvel(),
    angular = body(host, 'g').angvel();
  assert.equal(
    Math.hypot(linear.x, linear.y, linear.z, angular.x, angular.y, angular.z),
    0,
    type + ' body at rest',
  );
  host.dispose();
}

// 3. A vehicle added to a world that has already stepped (bought, or left by its driver, at its
// resting height) is simulated like the others: enabled (its suspension waits for a step of the
// world, otherwise Rapier disables the body for good), settled, asleep, no velocity.
for (const type of TYPES)
  for (const settleSeconds of [0.25, 4]) {
    const host = new EcsVehicleHost(RAPIER, null, []);
    const tankPad = vehiclePad('tank');
    const first = vehicle('tank', 'first', [tankPad.p[0] - 0.3, tankPad.p[1], tankPad.p[2]], {
      q: tankPad.q,
    });
    host.sync([first]);
    const { t: time } = run(host, settleSeconds);
    const pad = vehiclePad(type);
    const late = vehicle(type, 'late', [pad.p[0] + 0.3, pad.p[1], pad.p[2]], { q: pad.q });
    host.sync([first, late]);
    const { updates } = run(host, 6, time);
    const label = `${type} added after ${settleSeconds} s of stepping`;
    assert.ok(body(host, 'late').isEnabled(), label + ': the body is simulated, not disabled');
    const last = updates.filter((update) => update.id === 'late').at(-1).state;
    assert.notEqual(last.p[1], late.state.p[1], label + ': its suspension settled it');
    assert.ok(host.asleep('late'), label + ': it comes to rest and sleeps');
    assert.deepEqual(last.v, [0, 0, 0], label + ': no velocity once at rest');
    host.dispose();
  }

// 3b. A gun shot on a parked tank wakes it; it comes back to rest and sleeps again.
{
  const host = new EcsVehicleHost(RAPIER, null, []);
  host.sync([vehicle('tank', 't', [0, VEHICLES.tank.gear, 0])]);
  const { t: time } = run(host, 6);
  assert.ok(host.asleep('t'));
  host.kick('t', [0, 0, -1]);
  assert.ok(!host.asleep('t'), 'the shot wakes it');
  assert.ok(run(host, 0.2, time).updates.length > 0, 'it is simulated and reported again');
  run(host, 8, time + 200);
  assert.ok(host.asleep('t'), 'asleep again');
  host.dispose();
}

// 4. Taken by a driver (sync without it), its bodies leave the world; it keeps its entity,
// bodiless, which a new parking rigs again where the driver left it.
{
  const host = new EcsVehicleHost(RAPIER, null, []);
  host.sync([
    castor('a', [0, VEHICLES.castor.gear, 0]),
    castor('b', [MAP.metres(20), VEHICLES.castor.gear, 0]),
  ]);
  run(host, 1);
  assert.equal(host.physics.world.bodies.len(), 2);
  host.sync([castor('b', [MAP.metres(20), VEHICLES.castor.gear, 0])]);
  assert.ok(!host.has('a') && host.size === 1 && host.world.size === 2);
  assert.equal(host.physics.world.bodies.len(), 1, 'its body left the world');
  const entity = vehicleEntity(host.world, 'a', { p: [0, 0, 0] });
  assert.ok(!has(host.world, entity, Rig), 'bodiless');
  const parked = [MAP.metres(-20), VEHICLES.castor.gear, MAP.metres(5)];
  host.sync([castor('a', parked), castor('b', [MAP.metres(20), VEHICLES.castor.gear, 0])]);
  assert.equal(host.entity('a'), entity, 'the same entity');
  assert.ok(
    Math.abs(body(host, 'a').translation().x - toPhysics(parked[0])) < 1e-3,
    'rigged where the driver left it',
  );
  assert.equal(host.physics.world.bodies.len(), 2);
  host.dispose();
  assert.equal(host.world.size, 0, 'its own world is cleared with it');
}

// 4b. Vehicles taken and left in random order (drivers boarding and leaving): the host never
// loses one. bitECS's own versioning lost entities once ids were recycled, and the next spawn
// threw "Cannot add component" out of Game.advance (src/engine/ecs/ecs.ts keeps generations itself).
{
  const host = new EcsVehicleHost(RAPIER, null, []);
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const all = Array.from({ length: 8 }, (_, vehicleIndex) =>
    castor('v' + vehicleIndex, [vehicleIndex * MAP.metres(15), VEHICLES.castor.gear, 0]),
  );
  const hosted = new Set();
  for (let round = 0; round < 200; round++) {
    const picked = all[Math.floor(rnd() * all.length)];
    if (hosted.has(picked.id)) hosted.delete(picked.id);
    else hosted.add(picked.id);
    host.sync(all.filter((x) => hosted.has(x.id)));
    host.step(round * 50);
    for (const x of all) assert.equal(host.has(x.id), hosted.has(x.id), `step ${round}: ${x.id}`);
  }
  host.dispose();
}

// 5. Through Game: a bought Castor is born hosted by the room's ECS world, settles and sleeps
// where it was placed; a driver taking it takes its rig, not its entity, which leaves the room
// with the wreck.
{
  await loadServerPhysics();
  let now = 100000;
  const game = new Game({ now: () => now });
  const player = game.join({ code: 'ECSH', name: 'Pilote' });
  const room = game.rooms.get('ECSH');
  // 20 m from its pad, which the fighter's starter pad overlaps (a castor there wrecks it).
  const pad = vehiclePad('castor');
  const purchased = game.createVehicle(room, 'castor', 'purchase', {
    x: pad.p[0] - MAP.metres(20),
    y: 0,
    z: pad.p[2],
  });
  assert.ok(isHostedVehicle(room.world, purchased.id), 'born hosted');
  const born = { p: purchased.state.p };
  for (let tickIndex = 0; tickIndex < 400; tickIndex++) {
    now += 50;
    playerById(room.world, player.id).seen = now;
    game.advance(room);
    // Damage taken while parked and settling stays: the host never reports hit points back.
    if (tickIndex === 5) purchased.state.hp = 60;
  }
  assert.ok(room.ecsHost?.has(purchased.id), "in the room's ECS world");
  assert.ok(room.ecsHost.asleep(purchased.id), 'asleep at rest');
  assert.equal(purchased.state.hp, 60, 'its damage kept, nothing more');
  assert.deepEqual(purchased.state.v, [0, 0, 0], 'no motion reported');
  assert.ok(
    Math.hypot(purchased.state.p[0] - born.p[0], purchased.state.p[2] - born.p[2]) < MAP.metres(1),
    'it stayed where it was placed',
  );
  const driver = playerById(room.world, player.id);
  Object.assign(driver, { mode: 'flight', vehicle_id: purchased.id, seat: 'pilot' });
  now += 50;
  game.advance(room);
  assert.ok(
    !isHostedVehicle(room.world, purchased.id) && !room.ecsHost.has(purchased.id),
    'driven: no longer hosted',
  );
  const entity = vehicleEntity(room.world, purchased.id, purchased.state);
  assert.ok(alive(room.world, entity) && !has(room.world, entity, Rig), 'driven: bodiless');
  Object.assign(driver, { mode: 'foot', vehicle_id: null, seat: null });
  purchased.state.hp = 0;
  for (let round = 0; round < 2; round++) {
    now += 16000;
    playerById(room.world, player.id).seen = now;
    game.advance(room);
  }
  assert.ok(
    !(vehicleById(room.world, purchased.id) !== undefined) && !alive(room.world, entity),
    'the wreck left the world',
  );
}
console.log('test-ecs-host ok');
