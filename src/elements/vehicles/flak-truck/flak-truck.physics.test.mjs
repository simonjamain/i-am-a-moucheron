// Anti-air truck on Rapier: tractor and gun trailer on a hitch, scale, running gear
// against the model's vertices, driving, jackknife, walls and falls, run headless
// against vendor/rapier.compat.mjs. Feel still needs a real drive (docs/physics-engine.md).
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { TRAILER_LIMITS } from '../../../mechanics/vehicle/trailer.rules.ts';
import { ACTOR_UNIT, MAP } from '../../../common/scale.ts';
import { VEHICLES } from '../../../catalog/vehicles.ts';
import { MODEL_DATA } from './flak-truck.data.ts';
import {
  MODEL_UNIT,
  loadRapier,
  toPhysics,
  toWorld,
} from '../../../engine/physics/physics-world.ts';
import {
  HITCH_LIMITS,
  TRACTOR_WHEELS,
  TRAILER_WHEELS,
  TRAILER_WHEEL_RADIUS,
  TRUCK_PHYSICS,
  WHEEL_RADIUS,
  TruckRig,
} from './flak-truck.physics.ts';

const RAPIER = await loadRapier(() => import('@dimforge/rapier3d-compat'));
const profile = VEHICLES.flaktruck;
const DT = 1 / 120;

// Scale: a real 6 t truck and a ~2 t gun trailer at the model's scale (Froude).
const tractorLength = (0.8671 + 4.3) * MODEL_UNIT;
const scale = tractorLength / 6;
assert.ok(
  Math.abs(TRUCK_PHYSICS.tractorMass - 6000 * scale ** 3) < 0.2 * TRUCK_PHYSICS.tractorMass,
);
const trailerTonnes = TRUCK_PHYSICS.trailerMass / scale ** 3;
assert.ok(trailerTonnes > 1500 && trailerTonnes < 2500, 'trailer ' + trailerTonnes + ' kg');
const topSpeed = toPhysics(MAP.metres(profile.maxSpeed));
// Twice what the real truck would reach, as asked for the game.
assert.ok(Math.abs(topSpeed - 2 * (40 / 3.6) * Math.sqrt(scale)) < 0.8, 'top speed ' + topSpeed);
assert.ok(HITCH_LIMITS.yaw < TRAILER_LIMITS.yaw && HITCH_LIMITS.pitch < TRAILER_LIMITS.pitch);
assert.ok(HITCH_LIMITS.yaw >= Math.PI / 2, 'the trailer can turn by at least 90°');

// Running gear: the wheels are parts of the model (scripts/split-vehicle-parts.mjs), with
// their pivot at the centre; the physics reads these pivots and the meshes' size.
{
  const wheelPart = (name) => MODEL_DATA.parts.find((part) => part.part === name);
  const size = (part) => {
    const bytes = Buffer.from(part.positions, 'base64');
    const raw = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
    const low = [Infinity, Infinity, Infinity],
      high = [-Infinity, -Infinity, -Infinity];
    for (let offset = 0; offset < raw.length; offset += 3)
      for (let axis = 0; axis < 3; axis++) {
        low[axis] = Math.min(low[axis], raw[offset + axis] * 0.0005);
        high[axis] = Math.max(high[axis], raw[offset + axis] * 0.0005);
      }
    return high.map((extent, axis) => extent - low[axis]);
  };
  for (let wheelIndex = 0; wheelIndex < 6; wheelIndex++) {
    const part = wheelPart('wheel' + wheelIndex);
    assert.ok(part, 'tractor wheel ' + wheelIndex);
    assert.ok(Math.abs(size(part)[1] / 2 - WHEEL_RADIUS / MODEL_UNIT) < 0.02, 'tractor radius');
    assert.ok(Math.abs(TRACTOR_WHEELS[wheelIndex].x - part.pivot[0] * MODEL_UNIT) < 1e-9);
  }
  for (let wheelIndex = 0; wheelIndex < 4; wheelIndex++) {
    const part = wheelPart('trailerWheel' + wheelIndex);
    assert.ok(part, 'trailer wheel ' + wheelIndex);
    assert.ok(
      Math.abs(size(part)[1] / 2 - TRAILER_WHEEL_RADIUS / MODEL_UNIT) < 0.02,
      'trailer radius',
    );
    assert.ok(TRAILER_WHEELS[wheelIndex].z > 0, 'behind the hitch');
  }
  // Nothing was lost in the split: same triangles as the original module.
  const triangles = MODEL_DATA.parts.reduce(
    (sum, part) => sum + Buffer.from(part.indices, 'base64').length / 6,
    0,
  );
  assert.equal(triangles, MODEL_DATA.triangles, 'every triangle is still there');
  assert.equal(TRACTOR_WHEELS.length, 6);
  assert.equal(TRAILER_WHEELS.length, 4);
}

const fresh = (x = 0, z = 0, y = 0) => ({
  p: [toWorld(x), y + 0.8 * ACTOR_UNIT, toWorld(z)],
  q: [0, 0, 0, 1],
  v: [0, 0, 0],
  hp: 100,
  trailerAngle: 0,
});
const speed = (state) => Math.hypot(toPhysics(state.v[0]), toPhysics(state.v[2])); // horizontal
const run = (rig, state, controls, seconds, solids = [], each) => {
  for (let step = 0; step < seconds * 120; step++) {
    rig.step(state, controls, solids, DT, profile);
    each?.(step);
  }
};
const up = (state) =>
  new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion().fromArray(state.q)).y;
const box = (x0, y0, z0, x1, y1, z1) =>
  new THREE.Box3(
    new THREE.Vector3(toWorld(x0), toWorld(y0), toWorld(z0)),
    new THREE.Vector3(toWorld(x1), toWorld(y1), toWorld(z1)),
  );

// Rest: the tractor at the model's ride height, the trailer on its own wheels, level.
{
  const rig = new TruckRig(RAPIER),
    state = fresh();
  run(rig, state, {}, 3);
  assert.ok(Math.abs(state.p[1] - 0.8 * ACTOR_UNIT) < 0.02 * ACTOR_UNIT, 'ride height');
  assert.equal(state.landed, true);
  assert.ok(speed(state) < 0.03, 'parked');
  for (let round = 0; round < 4; round++)
    assert.ok(rig.trailerWheels.wheelIsInContact(round), 'trailer wheel ' + round);
  assert.ok(Math.abs(state.trailerAngle) < 0.01, 'trailer in line');
  const hinge = rig.trailer.translation(),
    base = rig.tractor.translation();
  assert.ok(Math.abs((hinge.y - base.y) / MODEL_UNIT + 0.18) < 0.03, 'trailer rides on the hitch');
  rig.dispose();
}

// Straight driving: progressive start, top speed, trailer in line, brakes hold both.
{
  const rig = new TruckRig(RAPIER),
    state = fresh(),
    marks = {};
  run(rig, state, { forward: 1 }, 36, [], (step) => {
    if ((step + 1) % 120 === 0) marks[(step + 1) / 120] = -toPhysics(state.v[2]);
    assert.ok(speed(state) < topSpeed * 1.03, 'never above the top speed');
    assert.ok(Math.abs(state.trailerAngle) < 0.03, 'trailer follows in line');
  });
  assert.ok(marks[1] > 0.8 && marks[1] < 1.7, 'about 1.2 m/s² at the start: ' + marks[1]);
  assert.ok(marks[8] < 0.8 * topSpeed, 'a calm acceleration: ' + marks[8]);
  assert.ok(marks[35] > 0.93 * topSpeed, 'reaches the top speed: ' + marks[35]);
  assert.ok(
    Math.abs(state.p[0]) < 0.01 * Math.abs(state.p[2]) && state.p[2] < 0,
    'straight along -z',
  );
  const before = speed(state);
  let fold = 0,
    pitch = 0;
  run(rig, state, { forward: -1 }, 0.8, [], () => {
    fold = Math.max(fold, Math.abs(state.trailerAngle));
    pitch = Math.max(pitch, Math.abs(state.trailerPitch));
  });
  // The ball hitch lets the trailer pitch against the tractor under braking.
  assert.ok(pitch > 0.015 && pitch < TRAILER_LIMITS.pitch, 'the trailer pitches: ' + pitch);
  const deceleration = (before - speed(state)) / 0.8;
  assert.ok(deceleration > 4 && deceleration < 8, 'braking about 5.5 m/s²: ' + deceleration);
  assert.ok(fold < 0.1, 'braking does not fold the trailer: ' + fold);
  run(rig, state, {}, 12);
  assert.ok(speed(state) < 0.05, 'coasts to a stop and holds');
  assert.ok(
    Math.abs(state.trailerPitch) < 0.03,
    'the trailer settles level: ' + state.trailerPitch,
  );
  rig.dispose();
}

// Bends: the trailer swings out opposite to the turn, the truck stays upright and
// does not ring after a kick of the steering wheel.
{
  const rig = new TruckRig(RAPIER),
    state = fresh();
  run(rig, state, { forward: 1 }, 6);
  run(rig, state, { forward: 1, turn: 1 }, 4);
  assert.ok(state.omega[1] > 0.3, 'left is positive yaw: ' + state.omega[1]);
  assert.ok(
    state.trailerAngle < -0.03 && state.trailerAngle > -0.4,
    'trailer swings: ' + state.trailerAngle,
  );
  assert.ok(Math.abs(state.omega[1]) * speed(state) < 0.35 * 9.81, 'lateral acceleration');
  assert.ok(up(state) > 0.99, 'upright');
  run(rig, state, { forward: 1 }, 4);
  assert.ok(Math.abs(state.trailerAngle) < 0.02, 'straightens out: ' + state.trailerAngle);
  const zig = new TruckRig(RAPIER),
    z = fresh();
  run(zig, z, { forward: 1 }, 3);
  let worst = 1,
    swing = 0;
  for (let swingIndex = 0; swingIndex < 16; swingIndex++)
    run(zig, z, { forward: 1, turn: swingIndex % 2 ? 1 : -1 }, 1, [], () => {
      worst = Math.min(worst, up(z));
      swing = Math.max(swing, Math.abs(z.trailerAngle));
    });
  assert.ok(worst > 0.95 && swing < HITCH_LIMITS.yaw, `zig-zag: up ${worst}, swing ${swing}`);
  [rig, zig].forEach((truckRig) => truckRig.dispose());
}

// Reversing: straight is fine at first (a trailer is unstable backwards, a sway-control hitch
// slows it down); full lock while backing folds the trailer; the hitch allows over 90° and
// stops at 100°.
{
  const rig = new TruckRig(RAPIER),
    state = fresh();
  run(rig, state, { forward: -1 }, 2);
  assert.ok(state.p[2] > 0 && Math.abs(state.trailerAngle) < 0.05, 'backs up straight at first');
  const back = new TruckRig(RAPIER),
    backState = fresh();
  let largest = 0;
  run(back, backState, {}, 2);
  run(back, backState, { forward: -1 }, 1);
  run(
    back,
    backState,
    { forward: -1, turn: 1 },
    13,
    [],
    () => (largest = Math.max(largest, Math.abs(backState.trailerAngle))),
  );
  assert.ok(
    largest > 0.7 && largest <= TRAILER_LIMITS.yaw,
    'the trailer folds (> 40°): ' + largest,
  );
  // The hitch really allows more than 90°: placed at 97° it is not pushed back by a stop,
  // and backing with full lock never takes it beyond its stop.
  const folded = new TruckRig(RAPIER),
    fastState = fresh();
  fastState.trailerAngle = 1.7;
  let past = 0;
  run(
    folded,
    fastState,
    { forward: -1, turn: 1 },
    6,
    [],
    () => (past = Math.max(past, Math.abs(fastState.trailerAngle))),
  );
  assert.ok(past > Math.PI / 2 && past <= TRAILER_LIMITS.yaw, 'past 90°, within the stop: ' + past);
  folded.dispose();
  assert.ok(
    speed(backState) < 0.45 * topSpeed * TRUCK_PHYSICS.reverseSpeed * 2,
    'and a jammed truck barely moves: ' + speed(backState),
  );
  run(back, backState, { forward: 1 }, 6);
  assert.ok(Math.abs(backState.trailerAngle) < 0.3, 'driving forward straightens the trailer');
  [rig, back].forEach((truckRig) => truckRig.dispose());
}

// A wall stops the tractor; the game moving the vehicle places both bodies; falls kill.
{
  const wall = box(-10, 0, -21, 10, 3, -20),
    rig = new TruckRig(RAPIER),
    state = fresh();
  run(rig, state, { forward: 1 }, 8, [wall]);
  assert.ok(toPhysics(state.p[2]) > -20 && toPhysics(state.p[2]) < -17, 'stopped at the wall');
  assert.ok(state.hp === 100, 'no damage');
  const moved = fresh(30, -30);
  moved.trailerAngle = 0.3;
  moved.trailerPitch = 0.1;
  Object.assign(state, moved);
  rig.step(state, {}, [], DT, profile);
  assert.ok(
    Math.abs(toPhysics(state.p[0]) - 30) < 0.1 && Math.abs(toPhysics(state.p[2]) + 30) < 0.1,
  );
  assert.ok(Math.abs(state.trailerAngle - 0.3) < 0.05, 'trailer angle taken from the state');
  assert.ok(Math.abs(state.trailerPitch - 0.1) < 0.05, 'and its pitch');
  rig.dispose();
  const drop = (height) => {
    const solid = box(-10, 0, -40, 10, toPhysics(height), 10),
      climber = new TruckRig(RAPIER),
      st = fresh(0, 0, height);
    run(climber, st, { forward: 1 }, 24, [solid]);
    climber.dispose();
    return st;
  };
  assert.equal(drop(0.75).hp, 0, 'desk');
  assert.equal(drop(0.004).hp, 100, '4 mm step');
}

// Steering as a driver does it: only the front axle turns, by an angle that exists at a
// standstill, is rate-limited, closes with speed, and is part of the state (the renderer
// and the other players draw the wheels from it).
{
  const rig = new TruckRig(RAPIER),
    state = fresh();
  run(rig, state, {}, 2);
  assert.equal(state.steer, 0);
  run(rig, state, { turn: 1 }, 0.1);
  assert.ok(
    state.steer > 0 && state.steer < TRUCK_PHYSICS.steerLock,
    'turned at a limited rate: ' + state.steer,
  );
  run(rig, state, { turn: 1 }, 1);
  assert.ok(Math.abs(state.steer - TRUCK_PHYSICS.steerLock) < 1e-6, 'full lock at a standstill');
  assert.ok(speed(state) < 0.05, 'without moving');
  const angles = [0, 1, 2, 3, 4, 5].map((wheelIndex) =>
    rig.tractorWheels.wheelSteering(wheelIndex),
  );
  assert.ok(Math.abs(angles[0]) > 0.3 && Math.abs(angles[1]) > 0.3, 'the front wheels turn');
  assert.ok(
    angles.slice(2).every((angle) => angle === 0),
    'the two rear axles are fixed',
  );
  run(rig, state, { turn: -1 }, 3);
  assert.ok(Math.abs(state.steer + TRUCK_PHYSICS.steerLock) < 1e-6, 'and the other way');
  run(rig, state, {}, 2);
  assert.ok(Math.abs(state.steer) < 1e-6, 'released to the centre');
  // At speed the lock closes.
  run(rig, state, { forward: 1 }, 25);
  run(rig, state, { turn: 1 }, 1);
  assert.ok(state.steer < 0.2 * TRUCK_PHYSICS.steerLock, 'less lock at speed: ' + state.steer);
  rig.dispose();
}

// The trailer's geometry is the model's: wheels behind the hitch, resting level on the same
// ground, the hull between the two ends of the trailer.
{
  const rig = new TruckRig(RAPIER),
    state = fresh();
  run(rig, state, {}, 3);
  for (let round = 0; round < 4; round++) {
    assert.ok(
      rig.trailerWheels.wheelIsInContact(round),
      'trailer wheel ' + round + ' on the ground',
    );
    const point = rig.trailerWheels.wheelHardPoint(round);
    assert.ok(point && Math.abs(point.y - rig.trailer.translation().y) < 1, 'sane');
  }
  assert.ok(Math.abs(state.trailerPitch) < 0.02, 'level: ' + state.trailerPitch);
  assert.ok(
    TRAILER_WHEELS.every((wheel) => wheel.z > 1.2 * MODEL_UNIT && wheel.z < 2.7 * MODEL_UNIT),
  );
  rig.dispose();
}

console.log('truck physics ok: scale, mesh axles, hitch, bends, jackknife, walls, falls');
