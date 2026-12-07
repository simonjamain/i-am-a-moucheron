// Server-side physics of the parked aircraft (src/mechanics/vehicle/server/parked-vehicles.system.ts): the biplan comes to
// rest where the pilot left it, on a slope too, then the engine puts it to sleep.
import assert from 'node:assert/strict';
import { MAP } from '../../../common/scale.ts';
import { loadRapier } from '../../../engine/physics/physics-world.ts';
import { EcsVehicleHost, isHosted } from './parked-vehicles.system.ts';
import { poseOf } from '../vehicle-physics.system.ts';
import { AIR_TYPES } from '../../../catalog/vehicle-rigs.ts';
import { PLANE_TYPES } from '../../flight/plane.physics.ts';
import { VEHICLES } from '../../../catalog/vehicles.ts';

const RAPIER = await loadRapier(() => import('@dimforge/rapier3d-compat'));
const metres = (value) => MAP.metres(value);
const profile = VEHICLES.fighter;
const plane = (id, x, y, extra = {}, type = 'fighter') => ({
  id,
  type,
  profile,
  state: {
    p: [x, metres(y), 0],
    q: [0, 0, 0, 1],
    v: [0, 0, 0],
    omega: [0, 0, 0],
    hp: 100,
    landed: true,
    ...extra,
  },
});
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
assert.ok(AIR_TYPES.has('fighter'));

// 1. On the floor: parked, it stays where it is and falls asleep.
{
  const host = new EcsVehicleHost(RAPIER, null, []);
  host.sync([plane('a', 0, 1.8)]);
  const { updates } = run(host, 8);
  const last = updates.filter((update) => update.id === 'a').at(-1);
  assert.ok(Math.hypot(...last.state.v) < metres(0.05), 'at rest');
  assert.ok(
    Math.abs(last.state.p[0]) < metres(0.5) && Math.abs(last.state.p[2]) < metres(0.5),
    'it did not drift',
  );
  assert.ok(last.state.landed && !last.destroyed);
  assert.ok(host.body('a').isSleeping(), 'the engine put it to sleep');
}

// 2. A 7° slope, nose uphill and nose downhill, for every aircraft: parked with the brakes
// on, the aircraft does not creep away, is not destroyed, and sleeps.
for (const type of PLANE_TYPES)
  for (const [name, sign] of [
    ['nose uphill', 1],
    ['nose downhill', -1],
  ]) {
    const host = new EcsVehicleHost(RAPIER, null, []);
    const slope = (7 * Math.PI) / 180;
    // The surface rises towards -z (the nose) for a positive angle about x.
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
    host.sync([plane('s', 0, 3, { landed: false }, type)]);
    const { updates } = run(host, 16);
    const last = updates.filter((update) => update.id === 's').at(-1);
    const speed = Math.hypot(...last.state.v) / MAP.metres(1);
    const label = `${type} ${name}`;
    assert.ok(!last.destroyed, label + ': not destroyed by the slope');
    assert.ok(speed < 0.1, `${label}: it holds on the slope (speed ${speed.toFixed(3)} m/s)`);
    assert.ok(host.body('s').isSleeping(), label + ': and falls asleep');
  }

// 3. A sleeper costs nothing, and is woken only by being removed or hit; many planes.
{
  const host = new EcsVehicleHost(RAPIER, null, []);
  const planes = Array.from({ length: 30 }, (_, planeIndex) =>
    plane('p' + planeIndex, (planeIndex - 15) * metres(12), 1.8),
  );
  host.sync(planes);
  run(host, 8);
  assert.ok(
    planes.every((plane) => host.body(plane.id).isSleeping()),
    'all of them fall asleep',
  );
  const start = performance.now();
  run(host, 20, 8000);
  const ms = performance.now() - start;
  assert.ok(ms < 400, `20 s of 30 sleeping aircraft cost ${ms.toFixed(1)} ms`);
  host.sync(planes.slice(0, 10));
  assert.equal(host.size, 10, 'aircraft taken by a pilot leave the world');
}

// 4. Abandoned in a dive, it hits the floor hard and is destroyed; abandoned in level
// flight it glides down and may land (no controls, gentle sink rate).
{
  const pitch = -1.1,
    rotation = [Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)];
  const host = new EcsVehicleHost(RAPIER, null, []);
  host.sync([
    plane('dive', 0, 40, { q: rotation, v: [0, -metres(35), -metres(20)], landed: false }),
    plane('glide', metres(30), 60, { v: [0, 0, -metres(40)], landed: false }),
  ]);
  const { updates } = run(host, 25);
  assert.ok(
    updates.some((update) => update.id === 'dive' && update.destroyed),
    'the dive ends in a crash',
  );
  assert.ok(
    updates
      .filter((update) => update.id === 'glide')
      .every((entry) => Number.isFinite(entry.state.p[1])),
    'the glider stays finite',
  );
}
// 5. Every type is hosted by the room's ECS world: aircraft and ground vehicles share its
// Rapier world (a parked tank and a parked biplan meet).
{
  for (const type of ['castor', 'tank', 'flaktruck', 'spitfire', 'helicopter', 'flyingcastor'])
    assert.ok(isHosted(type), type);
  const host = new EcsVehicleHost(RAPIER, null, []);
  host.sync([
    { ...plane('t', -metres(40), 1.8, {}, 'tank'), profile: VEHICLES.tank },
    plane('p', metres(40), 1.8),
  ]);
  assert.ok(host.has('t') && host.has('p'));
  run(host, 8);
  assert.ok(host.asleep('t') && host.asleep('p'), 'both come to rest in the same world');
  assert.equal(host.physics.world.bodies.len(), 2, 'one world for both');
  host.dispose();
}
console.log('test-ecs-host-aircraft ok');
