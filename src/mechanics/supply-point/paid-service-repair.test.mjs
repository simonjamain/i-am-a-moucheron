import assert from 'node:assert/strict';
import { advancePaidService } from './paid-service.rules.ts';
import { VEHICLE_PROFILES } from '../../catalog/vehicles.ts';
import { Game } from '../../app/server/game.ts';
import { applyGroundChange, structureList } from '../buildable/server/structures.entities.ts';
import { playerById } from '../player/server/room-players.entities.ts';

const station = { kind: 'refuel', x: 0, y: 0.01, z: 0 };
// A wall as the paid service sees it: its values, and where it writes the repaired ones.
const wall = (id, start, end, hp = 50) => {
  const structure = {
    kind: 'barricade',
    id,
    a: start,
    b: end,
    hp,
    maxHp: 100,
    setHp: (value) => (structure.hp = value),
    setAmmo: () => assert.fail('a wall has no rounds'),
  };
  return structure;
};
const defense = [
  wall('near', [0.01, 0], [0.2, 0]),
  wall('far', [2, 2], [2.2, 2], 40),
  wall('dead', [0, 0.05], [0.1, 0.05], 0),
];
const first = advancePaidService([], [station], 0, {}, 1, defense);
assert.equal(first.spent, 0);
assert.equal(first.dollars, 0);
assert.equal(defense[0].hp, 50);

const repair = advancePaidService([], [station], 0.1, {}, 1, defense);
assert.equal(repair.spent, 0.1);
assert.equal(repair.dollars, 0);
assert.equal(defense[0].hp, 60);
assert.equal(defense[1].hp, 40);
assert.equal(defense[2].hp, 0);

const castor = {
  type: 'castor',
  magazines: VEHICLE_PROFILES.castor.magazines,
  supplyPoint: { radius: 0.5 },
  state: { hp: 100, p: [2.12, 0.35, 2.1], engine: 1, wing: 1 },
  supplies: { fuel: 300, ammo: { pilot: 500 }, revision: 0 },
};
const fromCastor = advancePaidService([castor], [], 1, {}, 1, defense);
assert.ok(fromCastor.spent > 0);
assert.equal(defense[1].hp, 50, 'living Castor repairs at height and in motion');
assert.equal(defense[0].hp, 60, 'does not repair a distant wall');
castor.state.hp = 0;
assert.equal(advancePaidService([castor], [], 1, {}, 1, defense).spent, 0);

const fair = [wall('a', [0, 0], [0.2, 0]), wall('b', [0, 0.02], [0.2, 0.02])];
const part = advancePaidService([], [station], 0.1, {}, 1, fair);
assert.equal(part.spent, 0.1);
assert.equal(fair[0].hp, 55);
assert.equal(fair[1].hp, 55, 'cash allocated equally when insufficient');
assert.equal(advancePaidService([], [station], -2, {}, 1, fair).dollars, -2);
assert.equal(fair[0].hp, 55, 'existing debt cannot buy repair');

// Room-level test: the server tick bills once, snapshots carry updated HP, and
// a second snapshot in the same second cannot buy a second repair.
let now = 100000;
const game = new Game({ now: () => now });
const joined = game.join({ code: 'CARE', name: 'Constructeur' });
const room = game.rooms.get('CARE');
applyGroundChange(room.world, room.groundDefense, {
  action: 'build',
  items: [{ kind: 'barricade', id: 'room', a: [0, 0], b: [0.2, 0], hp: 50, maxHp: 100 }],
});
const bought = game.createVehicle(room, 'castor');
bought.state.p = [0.12, 0.12, 0.05];
bought.state.hp = 100;
bought.supplies.fuel = 300;
bought.supplies.ammo.pilot = 500;
room.dollars = 1;
const rev = room.groundDefense.revision;
now += 1000;
const one = game.snapshot(room);
const hp = structureList(room.world)[0].hp;
assert.equal(hp, 60, 'server paid service updates the wall once per second');
assert.ok(room.dollars < 1);
assert.equal(room.groundDefense.revision, rev + 1);
assert.equal(one.groundDefense.structures[0].hp, hp);
game.snapshot(room);
assert.equal(structureList(room.world)[0].hp, hp, 'no double repair for repeated snapshots');
assert.equal(room.groundDefense.navigationRevision, 1, 'only the wall built on the floor');
assert.equal(playerById(room.world, joined.id).id, joined.id);
console.log(
  'Castor auto-repair: fixed stations, moving support, fairness, debt, room snapshots OK',
);
