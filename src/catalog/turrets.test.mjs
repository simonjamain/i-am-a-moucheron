import assert from 'node:assert/strict';
import { Game } from '../app/server/game.ts';
import { VEHICLES } from './vehicles.ts';
import { newGroundDefense, groundCommand } from '../mechanics/buildable/ground-defense.rules.ts';
import { SENTRY } from '../elements/defenses/sentry/sentry.recipe.ts';
import { createGameWorld } from '../engine/ecs/ecs.ts';
import {
  applyGroundChange,
  fireTurretsAt,
  groundLedger,
  servicedStructures,
  structureList,
} from '../mechanics/buildable/server/structures.entities.ts';
import { advancePaidService } from '../mechanics/supply-point/paid-service.rules.ts';
import { playerById } from '../mechanics/player/server/room-players.entities.ts';

const world = createGameWorld();
const defense = newGroundDefense();
const ledger = () => groundLedger(world, defense);
assert.throws(
  () => groundCommand(ledger(), { action: 'build', kind: 'sentry', a: [0, 0] }, [0, 0], 20),
  /Castor/,
);
// No plan to win: only the Castor and the dollar price matter.
const options = { castor: true };
const buy = groundCommand(
  ledger(),
  { action: 'build', kind: 'sentry', a: [0, 0] },
  [0, 0],
  20,
  options,
);
assert.equal(buy.price, SENTRY.cost);
assert.equal(structureList(world).length, 0, 'judging a command changes nothing');
applyGroundChange(world, defense, buy.change);
const sentry = () => structureList(world)[0];
assert.equal(sentry().ammo, SENTRY.ammo);
assert.throws(
  () =>
    groundCommand(ledger(), { action: 'build', kind: 'sentry', a: [0, 0.01] }, [0, 0], 20, options),
  /occupé/,
  'overlapping footprints are refused (scaled T-01, #110)',
);
const hits = [];
assert.equal(
  fireTurretsAt(world, [{ id: 1, p: [0.1, 0, 0] }], 1000, (target) => hits.push(target.id)),
  1,
);
assert.deepEqual(hits, [1]);
assert.deepEqual(
  sentry().aimTarget,
  [0.1, 0, 0],
  'server exposes last sentry target for animation',
);
assert.equal(sentry().ammo, SENTRY.ammo - 1);
assert.equal(
  fireTurretsAt(world, [{ id: 1, p: [0.1, 0, 0] }], 1100, () => {}),
  0,
);
assert.equal(
  fireTurretsAt(world, [{ id: 1, p: [0.8, 0, 0] }], 1800, () => {}),
  0,
);
const serviced = () => servicedStructures(world, defense);
const off = advancePaidService([], [], 10, {}, 1, serviced());
assert.equal(off.spent, 0, 'isolated sentry never refills');
assert.equal(sentry().ammo, SENTRY.ammo - 1);
const on = advancePaidService([], [{ kind: 'refuel', x: 0, y: 0, z: 0 }], 10, {}, 1, serviced());
assert.ok(on.spent > 0 && on.spent <= 0.0010001);
assert.equal(sentry().ammo, SENTRY.ammo);
const empty = advancePaidService([], [{ kind: 'refuel', x: 0, y: 0, z: 0 }], 0, {}, 1, serviced());
assert.equal(empty.spent, 0);

let now = 100000;
const game = new Game({ now: () => now });
const joined = game.join({ code: 'SENTRY', name: 'Génie' });
const room = game.rooms.get('SENTRY');
const player = playerById(room.world, joined.id);
const vehicle = game.createVehicle(room, 'castor');
vehicle.state.p = [0, VEHICLES.castor.gear, 0];
vehicle.state.landed = true;
player.mode = 'flight';
player.seat = 'pilot';
player.vehicle_id = vehicle.id;
assert.equal(SENTRY.cost, 5);
room.dollars = 20;
const command = (req) =>
  game.command('SENTRY', joined.id, 'ground-defense', {
    epoch: room.base.epoch,
    ...req,
  })?.reply ?? game.snapshot(room);
let snap = command({ action: 'build', kind: 'sentry', a: [0, 0], request: 'sentry:first' });
assert.equal(snap.dollars, 20 - SENTRY.cost);
assert.equal(snap.groundDefense.structures.length, 1);
snap = command({ action: 'build', kind: 'sentry', a: [0, 0], request: 'sentry:first' });
assert.equal(snap.dollars, 20 - SENTRY.cost, 'idempotent network retry');
assert.equal(snap.groundDefense.structures.length, 1);
player.mode = 'foot';
player.vehicle_id = null;
player.seat = null;
// Walking players start on the floor now: a sentry still needs the Castor.
assert.throws(() => command({ action: 'build', kind: 'sentry', a: [0.2, 0] }), /Castor/);
console.log('Sentry unlock, cash, finite shots, paid service, network retry and server access: OK');
