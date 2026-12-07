// Castor on Rapier: physics units, wheel geometry, driving, collisions and the
// room's solids, run headless against the same vendor/rapier.compat.mjs the
// browser loads (?rapier). Feel still needs a real drive, see docs/physics-engine.md.
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { MAP, ACTOR_UNIT } from '../../../common/scale.ts';
import { VEHICLES } from '../../../catalog/vehicles.ts';
import {
  colliderContainsXZ,
  orientedBox,
  rayCollider,
} from '../../../engine/physics/oriented-collider.ts';
import {
  HUMAN_HEIGHT,
  PILOT_MODEL_UNITS,
  WORLD_PER_METRE,
  MODEL_UNIT,
  PhysicsWorld,
  loadRapier,
  toPhysics,
  toWorld,
} from '../../../engine/physics/physics-world.ts';
import {
  CASTOR_PHYSICS,
  CastorRig,
  FALL_KILL_SPEED,
  WHEELS,
  WHEELBASE,
  steerLimit,
  wheelSteering,
} from './castor.physics.ts';

const RAPIER = await loadRapier(() => import('@dimforge/rapier3d-compat'));
const profile = VEHICLES.castor;
const DT = 1 / 120;

// Units: a pilot is 1.8 m in the physics, whatever the world size.
assert.equal(HUMAN_HEIGHT, 1.8);
assert.ok(Math.abs(WORLD_PER_METRE * HUMAN_HEIGHT - ACTOR_UNIT * PILOT_MODEL_UNITS) < 1e-12);
assert.ok(Math.abs(WORLD_PER_METRE - MAP.metres(10.4 / 1.8)) < 1e-12);
assert.ok(Math.abs(MODEL_UNIT - 1.8 / 5.6) < 1e-12);
assert.ok(Math.abs(toWorld(toPhysics(0.123)) - 0.123) < 1e-15);
const vmax = toPhysics(MAP.metres(profile.maxSpeed));
assert.ok(vmax > 8 && vmax < 10, 'top speed ' + vmax + ' m/s keeps the previous 52 reference m/s');

// Wheels come from the model: 6x6, front axle steers, the middle axle is the pivot.
assert.equal(WHEELS.length, 6);
const zs = [...new Set(WHEELS.map((wheel) => wheel.z.toFixed(3)))]
  .map(Number)
  .sort((first, second) => first - second);
assert.equal(zs.length, 3);
assert.ok(WHEELBASE > 0.6 && WHEELBASE < 0.9);

// Steering geometry: front wheels turn left (positive), rear ones the other way,
// the pivot axle stays straight and the inner wheel turns more (Ackermann).
const axle = (z) => WHEELS.filter((wheel) => Math.abs(wheel.z - z) < 1e-3);
const [leftFront, rightFront] = axle(zs[0]).sort((first, second) => first.x - second.x);
assert.ok(leftFront.x < 0 && rightFront.x > 0);
const innerAngle = wheelSteering(0.4, leftFront),
  outerAngle = wheelSteering(0.4, rightFront);
assert.ok(innerAngle > outerAngle && outerAngle > 0.2, 'inner wheel turns more');
for (const wheel of WHEELS) {
  assert.ok(Math.abs(wheelSteering(0, wheel)) < 1e-9);
  assert.ok(
    Math.abs(
      wheelSteering(-0.4, { x: -wheel.x, y: wheel.y, z: wheel.z }) + wheelSteering(0.4, wheel),
    ) < 1e-9,
    'right turn mirrors the left turn',
  );
}
assert.ok(wheelSteering(0.4, axle(zs[2])[0]) < 0, 'rear axle steers the opposite way');
assert.ok(Math.abs(wheelSteering(0.4, axle(zs[1])[0])) < 1e-9, 'pivot axle');

// The lock closes with speed, never asking the tyres for more than maxLateral.
assert.equal(steerLimit(0), CASTOR_PHYSICS.steerLock);
assert.ok(steerLimit(vmax) < 0.08, 'lock at top speed ' + steerLimit(vmax));
for (const targetSpeed of [1, 2, 4, 6, vmax]) {
  const lateral = (targetSpeed * targetSpeed * Math.tan(steerLimit(targetSpeed))) / WHEELBASE;
  assert.ok(
    lateral <= CASTOR_PHYSICS.maxLateral + 1e-9,
    'lateral ' + lateral + ' at ' + targetSpeed,
  );
}

const fresh = (x = 0, z = 0, y = 0) => ({
  p: [toWorld(x), y + 0.8 * ACTOR_UNIT, toWorld(z)],
  q: [0, 0, 0, 1],
  v: [0, 0, 0],
  hp: 100,
});
const speed = (state) => Math.hypot(...state.v.map(toPhysics));
const along = (state) => -toPhysics(state.v[2]); // forward is -z at zero heading
const run = (rig, state, controls, seconds, solids = [], each) => {
  for (let step = 0; step < seconds * 120; step++) {
    rig.step(state, controls, solids, DT, profile);
    each?.(step);
  }
};
const up = (state) =>
  new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion().fromArray(state.q)).y;

// Rest: on its springs at the model's ride height, all wheels on the floor.
{
  const rig = new CastorRig(RAPIER),
    state = fresh();
  run(rig, state, {}, 2);
  assert.ok(Math.abs(state.p[1] - 0.8 * ACTOR_UNIT) < 0.03 * ACTOR_UNIT, 'ride height');
  assert.equal(state.landed, true);
  assert.ok(speed(state) < 0.05, 'stays parked');
  rig.dispose();
}

// Acceleration is progressive, forward is -z, top speed is the profile's.
{
  const rig = new CastorRig(RAPIER),
    state = fresh(),
    marks = {};
  run(rig, state, { forward: 1 }, 11, [], (step) => {
    if ((step + 1) % 120 === 0) marks[(step + 1) / 120] = along(state);
    assert.ok(along(state) < vmax * 1.02, 'never above the top speed');
  });
  assert.ok(marks[1] > 1.7 && marks[1] < 3, 'about 2.5 m/s² at the start: ' + marks[1]);
  assert.ok(marks[1] < 0.6 * vmax, 'a progressive start');
  assert.ok(marks[10] > 0.95 * vmax, 'reaches the top speed: ' + marks[10]);
  assert.ok(state.p[2] < 0 && Math.abs(state.p[0]) < toWorld(0.05), 'drives straight along -z');
  assert.ok(Math.abs(state.gas - 1) < 1e-9);
  // Coasting brakes gently (about 1.2 m/s²), a throttle against the motion
  // brakes hard (about 7 m/s²) and then reverses.
  const v0 = along(state);
  run(rig, state, {}, 1);
  const coast = v0 - along(state);
  assert.ok(coast > 0.8 && coast < 1.8, 'engine braking ' + coast);
  run(rig, state, { forward: 1 }, 6);
  const v1 = along(state);
  run(rig, state, { forward: -1 }, 0.6);
  const brake = (v1 - along(state)) / 0.6;
  assert.ok(brake > 5 && brake < 9.5, 'braking ' + brake);
  run(rig, state, { forward: -1 }, 6);
  assert.ok(
    along(state) < -0.4 * vmax && along(state) > -0.6 * vmax,
    'reverses slower: ' + along(state),
  );
  rig.dispose();
}

// Steering: a real wheeled vehicle. At low speed the lock gives the bicycle
// model's yaw rate; at speed it is limited so that the tyres hold the corner.
{
  const rig = new CastorRig(RAPIER),
    state = fresh();
  run(rig, state, { forward: 0.3, turn: 1 }, 4);
  const speedNow = speed(state);
  const bicycle = (speedNow * Math.tan(steerLimit(speedNow))) / WHEELBASE;
  assert.ok(state.omega[1] > 0.5, 'left is positive yaw');
  assert.ok(
    Math.abs(state.omega[1] - bicycle) < 0.3 * bicycle,
    `yaw ${state.omega[1]} vs ${bicycle}`,
  );
  const turned = new CastorRig(RAPIER),
    turning = fresh();
  run(turned, turning, { forward: 1, turn: 1 }, 8);
  const lateral = Math.abs(turning.omega[1]) * speed(turning);
  assert.ok(
    speed(turning) > 0.9 * vmax && lateral < 1.15 * CASTOR_PHYSICS.maxLateral,
    'lateral ' + lateral,
  );
  // Reversing flips the yaw, like a car (the Castor's old reverseSteering).
  const back = new CastorRig(RAPIER),
    reversing = fresh();
  run(back, reversing, { forward: -0.4, turn: 1 }, 4);
  assert.ok(reversing.omega[1] < -0.2, 'reverse + left yaws right: ' + reversing.omega[1]);
  // The steering wheel is released at a limited rate.
  run(rig, state, { forward: 0.3, turn: 0 }, 0.1);
  assert.ok(rig.steer > 0, 'not instantaneous');
  run(rig, state, { forward: 0.3, turn: 0 }, 2);
  assert.ok(Math.abs(rig.steer) < 1e-6, 'back to centre');
  [rig, turned, back].forEach((castorRig) => castorRig.dispose());
}

// No rollover when zig-zagging at full speed.
{
  const rig = new CastorRig(RAPIER),
    state = fresh();
  let worst = 1;
  run(rig, state, { forward: 1, turn: 1 }, 20, [], (step) => {
    worst = Math.min(worst, up(state));
  });
  const zig = new CastorRig(RAPIER),
    z = fresh();
  run(zig, z, { forward: 1 }, 8);
  run(zig, z, { forward: 1, turn: -1 }, 0.5);
  for (let release = 0; release < 20; release++)
    run(
      zig,
      z,
      { forward: 1, turn: release % 2 ? 1 : -1 },
      1,
      [],
      () => (worst = Math.min(worst, up(z))),
    );
  assert.ok(worst > 0.9, 'stays upright: ' + worst);
  rig.dispose();
  zig.dispose();
}

const box = (x0, y0, z0, x1, y1, z1) =>
  new THREE.Box3(
    new THREE.Vector3(toWorld(x0), y0, toWorld(z0)),
    new THREE.Vector3(toWorld(x1), y1, toWorld(z1)),
  );

// A wall stops it without tunnelling or bouncing back; removing the wall from
// the room's list frees the way (the placement list is diffed on every step).
{
  const wall = box(-10, 0, -21, 10, toWorld(3), -20),
    solids = [wall],
    rig = new CastorRig(RAPIER),
    state = fresh();
  run(rig, state, { forward: 1 }, 9, solids);
  assert.ok(toPhysics(state.p[2]) > -20 && toPhysics(state.p[2]) < -18, 'stopped at the wall');
  assert.ok(speed(state) < 0.2, 'no rebound');
  assert.ok(up(state) > 0.98 && state.hp === 100, 'no damage, no flip');
  solids.pop();
  run(rig, state, { forward: 1 }, 3, solids);
  assert.ok(toPhysics(state.p[2]) < -22, 'passes once the solid is gone');
  solids.push(box(-10, 0, -60, 10, toWorld(3), -59));
  assert.equal(rig.physics.solids.size, 0, 'only synced on the next step');
  run(rig, state, {}, 0.1, solids);
  assert.equal(rig.physics.solids.size, 1);
  rig.dispose();
}

// A rotated box blocks along its own faces: Rapier's solids give the same ray
// hits as the game's rayCollider for every kind of box.
{
  const rotated = orientedBox(THREE, box(-30, 0, -22, 30, toWorld(3), -18), {
    x: 0,
    z: toWorld(-20),
    cosine: Math.cos(0.5),
    sine: Math.sin(0.5),
    bounds: new THREE.Box3(
      new THREE.Vector3(toWorld(-12), 0, toWorld(-1.5)),
      new THREE.Vector3(toWorld(20), toWorld(3), toWorld(1.5)),
    ),
  });
  const plain = box(5, 0, -8, 9, toWorld(3), -3);
  const world = new PhysicsWorld(RAPIER);
  world.sync([rotated, plain]);
  world.world.step();
  let compared = 0,
    seed = 3;
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  for (let step = 0; step < 400; step++) {
    const origin = new THREE.Vector3(
        toWorld((random() - 0.5) * 60),
        toWorld(1),
        toWorld((random() - 0.5) * 60),
      ),
      angle = random() * Math.PI * 2,
      direction = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    for (const [candidate, index] of [
      [rotated, 0],
      [plain, 1],
    ]) {
      const expected = rayCollider(
        THREE,
        new THREE.Ray(origin, direction),
        candidate,
        new THREE.Vector3(),
      );
      const hit = world.world.castRay(
        new RAPIER.Ray(
          { x: toPhysics(origin.x), y: toPhysics(origin.y), z: toPhysics(origin.z) },
          direction,
        ),
        1000,
        true,
        undefined,
        undefined,
        undefined,
        undefined,
        (collider) => collider === world.solids.get(candidate).collider,
      );
      assert.equal(!!hit, !!expected, 'same hit/miss');
      // From inside, Rapier reports 0 and the game the exit point: compare the
      // entry distance only for rays that start outside.
      if (expected && !colliderContainsXZ(candidate, origin.x, origin.z)) {
        assert.ok(
          Math.abs(toWorld(hit.timeOfImpact) - origin.distanceTo(expected)) < toWorld(0.02),
          'same distance',
        );
        compared++;
      }
    }
  }
  assert.ok(compared > 60, 'enough rays hit the boxes: ' + compared);
  world.dispose();
}

// The game may move the vehicle (placement, respawn): the rig follows its state.
{
  const rig = new CastorRig(RAPIER),
    state = fresh();
  run(rig, state, { forward: 1 }, 2);
  state.p = [toWorld(40), 0.8 * ACTOR_UNIT, toWorld(-40)];
  state.v = [0, 0, 0];
  run(rig, state, {}, 1);
  assert.ok(
    Math.abs(toPhysics(state.p[0]) - 40) < 0.1 && Math.abs(toPhysics(state.p[2]) + 40) < 0.1,
  );
  assert.ok(speed(state) < 0.1, 'speed taken from the state');
  rig.dispose();
}

// Falling off a desk kills as before (a drop above ~6 cm of the office, kept as
// a height), a small step does not.
{
  const drop = (height) => {
    const top = toWorld(0) + height,
      solid = box(-10, 0, -40, 10, top, 10),
      rig = new CastorRig(RAPIER),
      state = fresh(0, 0, top);
    run(rig, state, { forward: 1 }, 14, [solid], () => 0);
    rig.dispose();
    return state;
  };
  assert.equal(drop(0.75).hp, 0, 'desk');
  assert.equal(drop(0.004).hp, 100, '4 mm step');
  assert.ok(FALL_KILL_SPEED > 7 && FALL_KILL_SPEED < 10);
}

console.log('castor physics ok: units, 6x6 steering, driving, walls, oriented solids, falls');
