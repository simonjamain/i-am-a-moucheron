// The room's vehicles on a client (src/mechanics/vehicle/client/fleet.view.ts). The one it drives: the
// throttle moves it, the game's state is written back each step, and a pose the game moves it to
// (respawn, server correction) is adopted rather than fought; aircraft fly with their pilot's
// controls. The others are kinematic bodies at their received pose, which the driven one hits.
import { loadPhysics } from '../../../engine/physics/havok.ts';
import assert from 'node:assert/strict';
import { MAP } from '../../../common/scale.ts';
import { VEHICLES } from '../../../catalog/vehicles.ts';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { testScene } from '../../../../scripts/test-scene.mjs';
import { FleetView } from './fleet.view.ts';
import { createGameWorld } from '../../../engine/ecs/ecs.ts';

const havok = await loadPhysics();
const DT = 1 / 60;
const solids = [];
const fleet = new FleetView(
  createGameWorld(),
  () => new TransformNode('vehicle', testScene),
  () => {},
);
fleet.usePhysics(havok, solids);
const driven = {
  step: (id, type, state, controls, deltaSeconds) =>
    fleet.drive({ id, type }, state, controls, deltaSeconds, null),
  rig: () => fleet.drivenRig(),
};
const state = (x) => ({
  p: [x, VEHICLES.castor.gear + 0.002, 0],
  q: [0, 0, 0, 1],
  v: [0, 0, 0],
  hp: 100,
  fuelAvailable: true,
});
const drive = (drivenState, forward, seconds) => {
  for (let time = 0; time < seconds; time += DT)
    driven.step('c1', 'castor', drivenState, { forward, turn: 0 }, DT, null);
};

// Settles, then drives forward (-Z) under the throttle.
const castor = state(0);
drive(castor, 0, 1);
const z0 = castor.p[2];
drive(castor, 1, 2);
assert.ok(z0 - castor.p[2] > MAP.metres(0.2), `moves forward: ${z0} -> ${castor.p[2]}`);
assert.equal(castor.landed, true, 'the rig writes back the game state');
assert.ok(castor.gas > 0.9, 'and the throttle it applied');

// The game moves it (respawn): the rig starts from there.
const moved = { ...castor, p: [MAP.metres(3), castor.p[1], 0], v: [0, 0, 0] };
drive(moved, 0, 0.5);
assert.ok(Math.abs(moved.p[0] - MAP.metres(3)) < MAP.metres(0.1), `adopted: ${moved.p[0]}`);

// Another vehicle (a new id) gets its own rig.
const tank = { ...state(MAP.metres(-3)) };
driven.step('t1', 'tank', tank, { forward: 0, turn: 0 }, DT, null);
assert.ok(driven.rig(), 'a rig for the tank');

// A plane flies with its pilot's controls: full throttle on the runway, it rolls forward (away
// from the vehicles driven before, which stay in the world as obstacles).
const plane = { ...state(MAP.metres(30)), gas: 1, engine: true, omega: [0, 0, 0] };
const start = plane.p[2];
for (let time = 0; time < 2; time += DT)
  driven.step('p1', 'fighter', plane, { pitch: 0, roll: 0, yaw: 0 }, DT, null);
assert.ok(start - plane.p[2] > MAP.metres(0.5), `the plane rolls: ${start} -> ${plane.p[2]}`);
assert.ok(Number.isFinite(driven.rig().stall), 'the plane rig reports its stall');

// A helicopter climbs on its collective.
const heli = {
  ...state(MAP.metres(60)),
  engine: true,
  collective: 0,
  rotorPower: 1,
  omega: [0, 0, 0],
};
const ground = heli.p[1];
const up = { collective: 1, pitch: 0, roll: 0, yaw: 0, direction: null };
for (let time = 0; time < 3; time += DT) driven.step('h1', 'helicopter', heli, up, DT, null);
assert.ok(heli.p[1] - ground > MAP.metres(0.3), `the helicopter climbs: ${ground} -> ${heli.p[1]}`);
// Another vehicle of the room, parked ahead of a driven Castor: a kinematic obstacle.
const room = new FleetView(
  createGameWorld(),
  () => new TransformNode('vehicle', testScene),
  () => {},
);
room.usePhysics(havok, solids);
const frame = {
  drivenId: 'mine',
  snapshotAgeSeconds: 0,
  airView: false,
  aboardId: 'mine',
  local: { hp: 100, velocity: new Vector3(), landed: true },
  pilots: [],
  engineSmoke: { emit() {} },
  airRibbons: { emit() {}, forget() {} },
};
const mine = state(0);
// 20 m ahead: the Castor (9 m long) and the tank (9.6 m) meet with their centres ~10 m apart.
const blockerAt = -MAP.metres(20);
const parked = {
  id: 'parked',
  type: 'tank',
  state: { ...state(0), p: [0, VEHICLES.tank.gear + 0.002, blockerAt] },
  seats: [],
  supplies: {},
};
const vehicles = [{ id: 'mine', type: 'castor', state: mine, seats: [], supplies: {} }, parked];
const received = (vehicle) => ({ vehicle, motion: vehicle.state, piloted: false });
for (let time = 0; time < 4; time += DT) {
  room.update(vehicles, received, DT, frame);
  room.drive({ id: 'mine', type: 'castor' }, mine, { forward: 1, turn: 0 }, DT, null);
}
assert.ok(
  mine.p[2] > blockerAt + MAP.metres(9) && mine.p[2] < blockerAt + MAP.metres(12),
  `the Castor drives up to the parked tank and stops there: ${mine.p[2]} vs ${blockerAt}`,
);
assert.ok(
  Math.abs(room.modelOf('parked').position.z - blockerAt) < MAP.metres(0.01),
  'and stays where it is shown',
);
console.log(
  'PASS: driven vehicle moves, writes back, adopts teleports; aircraft fly with controls; the others block it.',
);
