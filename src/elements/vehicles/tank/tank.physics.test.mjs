// Medium tank on Rapier: scale, running gear against the hull mesh, springs, tracked
// driving, walls, steps and falls, run headless against vendor/rapier.compat.mjs.
// Feel still needs a real drive, see docs/physics-engine.md.
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { ACTOR_UNIT, MAP } from '../../../common/scale.ts';
import { VEHICLES, vehicleScale, vehicleUnit } from '../../../catalog/vehicles.ts';
import { MODEL_DATA } from './tank.data.ts';
import {
  GRAVITY,
  MODEL_UNIT,
  loadRapier,
  toPhysics,
  toWorld,
} from '../../../engine/physics/physics-world.ts';
import {
  GROUND_CLEARANCE,
  TANK_PHYSICS,
  TANK_SCALE,
  TRACK_X,
  WHEEL_COUNT,
  WHEEL_RADIUS,
  WHEEL_Z,
  TankRig,
} from './tank.physics.ts';

const RAPIER = await loadRapier(() => import('@dimforge/rapier3d-compat'));
const profile = VEHICLES.tank;
const DT = 1 / 120;

// The model is 20 % bigger than it was drawn, and a real medium tank at that size (Froude
// similarity: masses with size³, speeds with √size, rates with 1/√size).
assert.equal(vehicleScale('tank'), 1.2);
assert.ok(Math.abs(vehicleUnit('tank') - 1.2 * ACTOR_UNIT) < 1e-15);
assert.ok(Math.abs(profile.gear - 0.8 * 1.2 * ACTOR_UNIT) < 1e-15, 'rests on its tracks');
const hullLength = 3.82 * MODEL_UNIT * TANK_SCALE; // hull of the mesh: z from -1.67 to 2.15
const scale = hullLength / 5.9; // a 5.9 m Sherman hull
assert.ok(Math.abs(TANK_PHYSICS.mass - 30000 * scale ** 3) < 0.15 * TANK_PHYSICS.mass, 'mass');
const topSpeed = toPhysics(MAP.metres(profile.maxSpeed));
assert.ok(Math.abs(topSpeed - (40 / 3.6) * Math.sqrt(scale)) < 0.4, 'top speed ' + topSpeed);
assert.ok(
  Math.abs(profile.wheels.turnRate - 0.6 / Math.sqrt(scale)) < 0.2,
  'pivot ' + profile.wheels.turnRate,
);

// Running gear: parts of the model (scripts/split-vehicle-parts.mjs), not triangles of the hull.
{
  const part = (name) => {
    const found = MODEL_DATA.parts.find((part) => part.part === name);
    assert.ok(found, name);
    return found;
  };
  const bounds = (meshPart) => {
    const bytes = Buffer.from(meshPart.positions, 'base64');
    const raw = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
    const low = [Infinity, Infinity, Infinity],
      high = [-Infinity, -Infinity, -Infinity];
    for (let offset = 0; offset < raw.length; offset += 3)
      for (let axis = 0; axis < 3; axis++) {
        low[axis] = Math.min(low[axis], meshPart.pivot[axis] + raw[offset + axis] * 0.0005);
        high[axis] = Math.max(high[axis], meshPart.pivot[axis] + raw[offset + axis] * 0.0005);
      }
    return { lo: low, hi: high };
  };
  const names = [
    'trackL',
    'trackR',
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((wheelIndex) => 'roadWheel' + wheelIndex),
    'idler0',
    'idler1',
    'sprocket0',
    'sprocket1',
  ];
  for (const name of names) part(name);
  // Mirrored in pairs: left (-x) then right (+x), the same z.
  for (const [left, right] of [
    ['idler0', 'idler1'],
    ['roadWheel0', 'roadWheel1'],
    ['roadWheel2', 'roadWheel3'],
    ['roadWheel4', 'roadWheel5'],
    ['roadWheel6', 'roadWheel7'],
    ['sprocket0', 'sprocket1'],
  ]) {
    assert.ok(part(left).pivot[0] < 0 && part(right).pivot[0] > 0, left + ' is on the left');
    assert.ok(Math.abs(part(left).pivot[2] - part(right).pivot[2]) < 0.03, 'same axle');
  }
  // The belts carry the lowest point of the tank (the ground), and the wheels are inside them.
  const left = bounds(part('trackL')),
    right = bounds(part('trackR'));
  assert.ok(Math.abs(left.lo[1] + 0.8) < 0.01 && Math.abs(right.lo[1] + 0.8) < 0.01, 'ground');
  for (const name of names.slice(2)) {
    const wheel = part(name),
      belt = wheel.pivot[0] < 0 ? left : right;
    assert.ok(
      wheel.pivot[0] > belt.lo[0] && wheel.pivot[0] < belt.hi[0],
      name + ' within its belt',
    );
    assert.ok(wheel.pivot[2] > belt.lo[2] && wheel.pivot[2] < belt.hi[2]);
    assert.ok(wheel.pivot[1] - bounds(wheel).lo[1] < 0.3, 'wheels not larger than the belts');
  }
  // The physics' axles are the model's, front to back.
  assert.equal(WHEEL_Z.length, 6);
  assert.ok(
    WHEEL_Z.every((z, wheelIndex) => wheelIndex === 0 || z > WHEEL_Z[wheelIndex - 1]),
    'front to back',
  );
  assert.ok(Math.abs(WHEEL_Z[0] - part('idler0').pivot[2] * MODEL_UNIT * TANK_SCALE) < 0.03);
  assert.ok(Math.abs(WHEEL_Z.at(-1) - part('sprocket0').pivot[2] * MODEL_UNIT * TANK_SCALE) < 0.03);
  assert.ok(Math.abs(TRACK_X - 0.8 * MODEL_UNIT * TANK_SCALE) < 0.02);
  assert.equal(WHEEL_COUNT, 12);
  assert.ok(Math.abs(WHEEL_RADIUS - 0.28 * MODEL_UNIT * TANK_SCALE) < 1e-9);
  assert.ok(GROUND_CLEARANCE > 0);
  // Nothing was lost in the split: every triangle of the source is still there.
  const triangles = MODEL_DATA.parts.reduce(
    (sum, meshPart) => sum + Buffer.from(meshPart.indices, 'base64').length / 6,
    0,
  );
  assert.equal(triangles, MODEL_DATA.triangles);
}

const fresh = (x = 0, z = 0, y = 0) => ({
  p: [toWorld(x), y + profile.gear, toWorld(z)],
  q: [0, 0, 0, 1],
  v: [0, 0, 0],
  hp: 100,
});
const speed = (state) => Math.hypot(...state.v.map(toPhysics));
const run = (rig, state, controls, seconds, solids = [], each) => {
  for (let step = 0; step < seconds * 120; step++) {
    rig.step(state, controls, solids, DT, profile);
    each?.(step);
  }
};
const euler = (state) =>
  new THREE.Euler().setFromQuaternion(new THREE.Quaternion().fromArray(state.q), 'YXZ');
const box = (x0, y0, z0, x1, y1, z1) =>
  new THREE.Box3(
    new THREE.Vector3(toWorld(x0), toWorld(y0), toWorld(z0)),
    new THREE.Vector3(toWorld(x1), toWorld(y1), toWorld(z1)),
  );

// Springs: at rest the hull sags by the design compression, level, on twelve springs.
{
  const rig = new TankRig(RAPIER),
    state = fresh();
  run(rig, state, {}, 3);
  assert.ok(Math.abs(state.p[1] - profile.gear) < 0.02 * ACTOR_UNIT, 'ride height');
  assert.equal(state.landed, true);
  assert.ok(speed(state) < 0.03, 'parked');
  for (const compression of rig.wheelCompression)
    assert.ok(
      Math.abs(compression - TANK_PHYSICS.sag) < 0.4 * TANK_PHYSICS.sag,
      'sag ' + compression,
    );
  // Springs carry the weight: the total spring force at rest is the tank's weight.
  const load = rig.wheelCompression.reduce(
    (sum, compression) => sum + rig.stiffness * compression,
    0,
  );
  assert.ok(Math.abs(load - TANK_PHYSICS.mass * GRAVITY) < 0.12 * TANK_PHYSICS.mass * GRAVITY);
  // 2.5 Hz: the Froude-scaled 1.1 Hz of a real tank's hull on its suspension.
  const hz = Math.sqrt((WHEEL_COUNT * rig.stiffness) / TANK_PHYSICS.mass) / (2 * Math.PI);
  assert.ok(hz > 2 && hz < 3, 'hull frequency ' + hz);
  rig.dispose();
}

// Driving straight: progressive start, top speed, nose dives under braking, holds still.
{
  const rig = new TankRig(RAPIER),
    state = fresh(),
    marks = {};
  let squat = 0;
  run(rig, state, { forward: 1 }, 16, [], (step) => {
    if ((step + 1) % 120 === 0) marks[(step + 1) / 120] = -toPhysics(state.v[2]);
    squat = Math.max(squat, Math.abs(euler(state).x));
    assert.ok(speed(state) < topSpeed * 1.03, 'never above the top speed');
  });
  assert.ok(marks[1] > 0.8 && marks[1] < 1.6, 'about 1.2 m/s² at the start: ' + marks[1]);
  assert.ok(marks[1] < 0.6 * topSpeed, 'a progressive start');
  assert.ok(marks[5] < 0.85 * topSpeed, 'a calm acceleration: ' + marks[5]);
  assert.ok(marks[15] > 0.95 * topSpeed, 'reaches the top speed: ' + marks[15]);
  assert.ok(Math.abs(state.p[0]) < toWorld(0.1) && state.p[2] < 0, 'straight along -z');
  assert.ok(squat > 0.004, 'the hull pitches under acceleration: ' + squat);
  let dive = 0;
  run(rig, state, {}, 2, [], () => (dive = Math.min(dive, euler(state).x)));
  assert.ok(dive < -0.03, 'the nose dives under braking: ' + dive);
  assert.ok(speed(state) < 0.05, 'stops and holds');
  assert.ok(Math.abs(euler(state).x) < 0.02, 'and settles level');
  // Reversing is slower than driving forward.
  run(rig, state, { forward: -1 }, 6);
  assert.ok(toPhysics(state.v[2]) > 0.4 * topSpeed && toPhysics(state.v[2]) < 0.55 * topSpeed);
  rig.dispose();
}

// Tracked steering: pivots on the spot, and asks for less yaw as the speed grows.
{
  const rig = new TankRig(RAPIER),
    state = fresh();
  run(rig, state, {}, 2);
  run(rig, state, { turn: 1 }, 3);
  assert.ok(
    state.omega[1] > 0.8 && state.omega[1] < profile.wheels.turnRate * 1.05,
    'pivot rate ' + state.omega[1],
  );
  assert.ok(Math.hypot(toPhysics(state.p[0]), toPhysics(state.p[2])) < 0.6, 'pivots in place');
  run(rig, state, { turn: -1 }, 3);
  assert.ok(state.omega[1] < -0.8, 'right is the other way: ' + state.omega[1]);
  const fast = new TankRig(RAPIER),
    fastState = fresh();
  run(fast, fastState, { forward: 1 }, 6);
  let worst = 1;
  run(fast, fastState, { forward: 1, turn: 1 }, 5, [], () => {
    worst = Math.min(
      worst,
      new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion().fromArray(fastState.q)).y,
    );
  });
  const lateral = Math.abs(fastState.omega[1]) * speed(fastState);
  assert.ok(
    fastState.omega[1] > 0.2 && fastState.omega[1] < 0.8,
    'less yaw at speed: ' + fastState.omega[1],
  );
  assert.ok(lateral < 0.5 * GRAVITY, 'lateral ' + lateral);
  assert.ok(worst > 0.97, 'no rollover');
  // The same yaw command turns left going backwards too (the former arcade behaviour).
  const back = new TankRig(RAPIER),
    backState = fresh();
  run(back, backState, { forward: -0.6, turn: 1 }, 3);
  assert.ok(backState.omega[1] > 0.1, 'left stays left in reverse: ' + backState.omega[1]);
  [rig, fast, back].forEach((tankRig) => tankRig.dispose());
}

// The keys: Z / S push both tracks forward / backward, Q / D add a difference between
// the tracks from the very first instant (the tank does not wait to reach its top speed).
{
  const after = (controls, seconds) => {
    const rig = new TankRig(RAPIER),
      state = fresh();
    run(rig, state, {}, 2);
    run(rig, state, controls, seconds);
    rig.dispose();
    return { yaw: state.omega[1], along: -toPhysics(state.v[2]), speed: speed(state) };
  };
  const pivot = after({ turn: 1 }, 0.5),
    ahead = after({ forward: 1 }, 0.5),
    aheadLeft = after({ forward: 1, turn: 1 }, 0.5),
    aheadRight = after({ forward: 1, turn: -1 }, 0.5),
    backLeft = after({ forward: -1, turn: 1 }, 0.5);
  assert.ok(pivot.yaw > 0.8 && pivot.speed < 0.15, 'Q alone pivots: ' + pivot.yaw);
  assert.ok(Math.abs(ahead.yaw) < 0.02 && ahead.along > 0.4, 'Z alone drives straight');
  assert.ok(aheadLeft.yaw > 0.5 * pivot.yaw, 'Z+Q turns at once: ' + aheadLeft.yaw);
  assert.ok(aheadLeft.along > 0.5 * ahead.along, 'while accelerating: ' + aheadLeft.along);
  assert.ok(aheadRight.yaw < -0.5 * pivot.yaw, 'Z+D turns the other way: ' + aheadRight.yaw);
  assert.ok(backLeft.yaw > 0.5 * pivot.yaw && backLeft.along < -0.3, 'S+Q backs up turning');
  // At speed, Z+Q still turns, less tightly (the tracks keep their grip).
  const rig = new TankRig(RAPIER),
    parked = fresh();
  run(rig, parked, { forward: 1 }, 12);
  const cruise = speed(parked);
  run(rig, parked, { forward: 1, turn: 1 }, 1);
  assert.ok(
    parked.omega[1] > 0.3 && parked.omega[1] < 0.8 * pivot.yaw,
    'less yaw at speed: ' + parked.omega[1],
  );
  assert.ok(speed(parked) > 0.8 * cruise, 'and the tank keeps its speed');
  rig.dispose();
}

// A wall stops it; a step the size of two wheels is climbed, a higher one is not.
{
  const wall = box(-10, 0, -21, 10, 3, -20),
    rig = new TankRig(RAPIER),
    state = fresh();
  run(rig, state, { forward: 1 }, 8, [wall]);
  assert.ok(toPhysics(state.p[2]) > -20 && toPhysics(state.p[2]) < -18, 'stopped at the wall');
  assert.ok(state.hp === 100 && state.v.every((x) => Math.abs(toPhysics(x)) < 0.4), 'no rebound');
  rig.dispose();
  const climb = (height) => {
    const climber = new TankRig(RAPIER),
      climbing = fresh();
    run(climber, climbing, { forward: 1 }, 10, [box(-5, 0, -30, 5, height, -4)]);
    climber.dispose();
    return toPhysics(climbing.p[2]) < -5;
  };
  assert.ok(climb(0.08), 'climbs a step of 8 cm');
  assert.ok(climb(0.18), 'climbs a step of 18 cm (about two wheel radii)');
  assert.ok(!climb(0.4), 'a 40 cm step is a wall');
}

// The game may move the vehicle: the rig follows its state; the springs lift the
// compression off the wheels in the air.
{
  const rig = new TankRig(RAPIER),
    state = fresh();
  run(rig, state, { forward: 1 }, 2);
  state.p = [toWorld(30), profile.gear, toWorld(-30)];
  state.v = [0, 0, 0];
  run(rig, state, {}, 1);
  assert.ok(
    Math.abs(toPhysics(state.p[0]) - 30) < 0.1 && Math.abs(toPhysics(state.p[2]) + 30) < 0.1,
  );
  state.p = [0, profile.gear + 5, 0];
  rig.step(state, {}, [], DT, profile);
  assert.ok(
    rig.wheelCompression.every((compression) => compression === 0),
    'wheels hang in the air',
  );
  assert.equal(state.landed, false);
  rig.dispose();
}

// Falling off a desk kills as before, a small step does not.
{
  const drop = (height) => {
    const top = height,
      solid = box(-10, 0, -40, 10, toPhysics(top), 10),
      rig = new TankRig(RAPIER),
      state = fresh(0, 0, top);
    run(rig, state, { forward: 1 }, 24, [solid]);
    rig.dispose();
    return state;
  };
  assert.equal(drop(0.75).hp, 0, 'desk');
  assert.equal(drop(0.004).hp, 100, '4 mm step');
}

console.log('tank physics ok: scale, mesh running gear, springs, tracks, steps, falls');
