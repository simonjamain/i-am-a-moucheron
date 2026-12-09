// The two helicopters as Havok rigid bodies (src/mechanics/rotor/helicopter.physics.ts), headless against
// Havok, as the browser loads it. Feel still needs a real flight.
import { loadPhysics } from '../../engine/physics/havok.ts';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { eulerQuaternion } from '../../engine/orientation.ts';
import { MAP } from '../../common/scale.ts';
import { VEHICLES } from '../../catalog/vehicles.ts';
import { HELI_CRASH_IMPACT, HeliRig, heliSpec } from './helicopter.physics.ts';

/** The rotorcraft: what flies on a rotor. */
const HELI_TYPES = Object.keys(VEHICLES).filter((type) => VEHICLES[type].rotor);
import { EcsVehicleHost } from '../vehicle/server/parked-vehicles.system.ts';
import { poseOf } from '../vehicle/vehicle-physics.system.ts';

const angleBetween = (first, second) =>
  Math.acos(
    Math.max(-1, Math.min(1, Vector3.Dot(first.normalizeToNew(), second.normalizeToNew()))),
  );

const havok = await loadPhysics();
const metres = (value) => MAP.metres(value);
const altitude = (state) => state.p[1] / metres(1);
const horizontal = (state) => Math.hypot(state.v[0], state.v[2]) / metres(1);
const climb = (state) => state.v[1] / metres(1);
const hold = { collective: 0, pitch: 0, roll: 0, yaw: 0 };
assert.deepEqual([...HELI_TYPES].sort(), ['flyingcastor', 'helicopter']);

for (const type of HELI_TYPES) {
  const spec = heliSpec(type),
    profile = VEHICLES[type];
  const restHeight = spec.gears[0].rest - spec.gears[0].y - spec.sag; // hubs' bottoms on the floor
  const fresh = (y, extra = {}) => ({
    p: [0, metres(y), 0],
    q: [0, 0, 0, 1],
    v: [0, 0, 0],
    omega: [0, 0, 0],
    hp: 100,
    engine: 1,
    rotorPower: 1,
    landed: false,
    ...extra,
  });
  const fly = (state, controls, seconds, rig = new HeliRig(havok, type), each = () => {}) => {
    const dt = 1 / 60;
    for (let time = 0; time < seconds; time += dt) {
      const input = typeof controls === 'function' ? controls(time, state) : controls;
      rig.step(state, input, [], dt, profile);
      each(state, rig, time);
    }
    return rig;
  };

  // Neutral controls hold the altitude and the position.
  {
    const state = fresh(40);
    fly(state, hold, 6);
    assert.ok(
      Math.abs(altitude(state) - 40) < 0.5,
      `${type}: hovers (${altitude(state).toFixed(2)} m)`,
    );
    assert.ok(horizontal(state) < 0.2, type + ': stays put');
  }
  // Collective: climb at 8 m/s, descend at up to 30 m/s.
  {
    const climbing = fresh(40);
    fly(climbing, { ...hold, collective: 1 }, 5);
    assert.ok(
      climb(climbing) > 7 && climb(climbing) < 8.5,
      `${type}: climbs at 8 m/s (${climb(climbing).toFixed(1)})`,
    );
    const descending = fresh(200);
    fly(descending, { ...hold, collective: -1 }, 4);
    assert.ok(climb(descending) < -25, `${type}: descends fast (${climb(descending).toFixed(1)})`);
  }
  // Tilting the nose down accelerates, up to a top speed set by the drag, at constant height.
  {
    const state = fresh(60);
    fly(state, { ...hold, pitch: -1 }, 14);
    assert.ok(
      horizontal(state) > 0.85 * profile.maxSpeed * 0.9 && horizontal(state) < profile.maxSpeed,
      `${type}: top speed (${horizontal(state).toFixed(1)} m/s)`,
    );
    assert.ok(Math.abs(altitude(state) - 60) < 5, type + ': the altitude is held in the dive');
    const angles = new Quaternion(...state.q).toEulerAngles();
    assert.ok(
      Math.abs(angles.x) <= Math.PI / 4 + 0.08,
      `${type}: tilt within 45° (${angles.x.toFixed(2)})`,
    );
  }
  // Mouse aim: turn right by 60° and look 15° up: the nose follows, the helicopter does not fall.
  {
    const state = fresh(80);
    const dir = new Vector3(0, 0, -1).applyRotationQuaternionInPlace(
      eulerQuaternion((15 * Math.PI) / 180, (-60 * Math.PI) / 180, 0, 'YXZ'),
    );
    fly(state, { collective: 0, direction: dir.asArray() }, 6);
    const forward = new Vector3(0, 0, -1).applyRotationQuaternionInPlace(
      new Quaternion(...state.q),
    );
    assert.ok(
      angleBetween(forward, dir) < 0.35,
      `${type}: follows the mouse (${angleBetween(forward, dir).toFixed(2)} rad)`,
    );
    assert.ok(altitude(state) > 60, type + ': keeps flying');
  }
  // Engine off: the rotor spins down and the helicopter falls.
  {
    const state = fresh(60, { engine: 0 });
    fly(state, hold, 3);
    assert.ok(climb(state) < -8, `${type}: falls without the engine (${climb(state).toFixed(1)})`);
  }
  // On the ground with neutral controls it sits on its gear; a climb order lifts it.
  {
    const state = fresh(restHeight + 0.05),
      rig = fly(state, hold, 5);
    assert.ok(
      rig.compression.every((compression) => compression > 0),
      type + ': rests on all its gear',
    );
    assert.ok(
      state.landed && horizontal(state) < 0.1 && state.hp > 0,
      type + ': sits still, undamaged',
    );
    fly(state, { ...hold, collective: 1 }, 4, rig);
    assert.ok(
      altitude(state) > restHeight + 8,
      `${type}: takes off (${altitude(state).toFixed(1)} m)`,
    );
  }
  // A gentle landing is fine, a fall at full descent is a crash.
  {
    const landing = fresh(20);
    fly(landing, { ...hold, collective: -0.1 }, 12);
    assert.ok(
      landing.hp > 0 && landing.landed,
      `${type}: lands gently (${altitude(landing).toFixed(1)} m)`,
    );
    const crashing = fresh(30);
    fly(crashing, { ...hold, collective: -1 }, 5);
    assert.ok(crashing.hp <= 0, type + ': crashes at full descent');
    assert.ok(HELI_CRASH_IMPACT > 0);
  }

  // Left by its pilot (the server's world): the rotor spins down, it settles on its gear on a
  // 7° slope without creeping, and falls asleep.
  for (const [name, sign] of [
    ['nose uphill', 1],
    ['nose downhill', -1],
  ]) {
    const host = new EcsVehicleHost(havok, null, []);
    const slope = (7 * Math.PI) / 180;
    host.physics.world.createCollider({
      shape: { kind: 'box', half: [40, 0.5, 40] },
      position: { x: 0, y: -0.5 + 0.0, z: 0 },
      rotation: {
        x: Math.sin((sign * slope) / 2),
        y: 0,
        z: 0,
        w: Math.cos((sign * slope) / 2),
      },
    });
    host.sync([
      {
        id: 'h',
        type,
        profile,
        state: fresh(restHeight + 0.4, { landed: true, gas: 0 }),
      },
    ]);
    let last = null,
      destroyed = false;
    for (let time = 0; time < 14000; time += 50)
      for (const update of host.step(time)) {
        last = update;
        destroyed ||= update.destroyed;
      }
    assert.ok(!destroyed, `${type} ${name}: not destroyed`);
    assert.ok(Math.hypot(...poseOf(host.entity('h')).v) < metres(0.1), `${type} ${name}: at rest`);
    assert.ok(host.asleep('h'), `${type} ${name}: asleep`);
    assert.ok((last.state.rotorPower ?? 1) < 0.02, `${type} ${name}: rotor stopped`);
  }
}
console.log('test-heli-physics ok');
