// The wave's ground insects walk on the server as entities of the room's world: each one enters
// when it starts walking, walks toward the bin, is reported to clients, counts as escaped once
// it arrives, and the insects of a former wave leave the world.
import assert from 'node:assert/strict';
import { Game } from '../../app/server/game.ts';
import { debugSwarmRoster } from '../../waves/waves.ts';
import { escapedEnemies, groundUnits } from './ground-walk.ts';

let now = 300000;
const game = new Game({ now: () => now });
game.join({ code: 'ANTS', name: 'Garde' });
const room = game.rooms.get('ANTS');
const keepAlive = () => {
  for (const pilot of room.pilots.values()) pilot.seen = now;
};
Object.assign(room, { phase: 'combat', wave: 1, started: now, next_wave_at: 0 });
room.upcomingPlan = room.preparation = null;
const roster = debugSwarmRoster(
  { ant: 3 },
  { room: 'ANTS', wave: 1, started: now, now, balance: room.balance, firstId: 0, revision: 1 },
);
room.plan = { budget: 1, roster };
const empty = room.world.size;

now += 200;
game.advance(room);
assert.equal(groundUnits(room.world).size, 0, 'nobody walks before its entry hold ends');

now += 3000;
keepAlive();
game.advance(room);
const units = groundUnits(room.world);
assert.equal(units.size, 3, 'each insect enters the world when it starts walking');
assert.equal(room.world.size, empty + 3);
const start = [...units.get(0).p];

now += 2000;
keepAlive();
game.advance(room);
assert.equal(groundUnits(room.world).get(0), units.get(0), 'the same walk, step after step');
assert.notDeepEqual(units.get(0).p, start, 'it walks');
const view = game.snapshot(room).groundAgents;
assert.deepEqual(Object.keys(view).map(Number), [0, 1, 2], 'clients receive every walker');

// Arrival at the bin counts as an escape.
assert.equal(escapedEnemies(room.world, room, roster, now).length, 0);
units.get(1).arrived = true;
assert.deepEqual(
  escapedEnemies(room.world, room, roster, now).map((enemy) => enemy.id),
  [1],
);

// A new wave starts without the former walkers.
room.wave = 2;
room.plan = { budget: 1, roster: [] };
now += 250;
keepAlive();
game.advance(room);
assert.equal(groundUnits(room.world).size, 0);
assert.equal(room.world.size, empty);
