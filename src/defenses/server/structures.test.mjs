// The automatic turrets as entities of the room's world: a built turret fires at the insect in
// range when the room advances, an upgraded one keeps firing, a removed one leaves the world.
import assert from 'node:assert/strict';
import { Game } from '../../app/server/game.ts';
import { swarmFrame } from '../../waves/waves.ts';
import { SENTRY } from '../ground-sentry.ts';
import { AutoTurret, Placed } from './structures.ts';
import { slots } from '../../engine/ecs/ecs.ts';
import { groundUnits } from '../../creatures/server/ground-walk.ts';
import { ROOM_STEP_SECONDS } from '../../common/server/room.ts';

let now = 100000;
const game = new Game({ now: () => now });
game.join({ code: 'TURRET', name: 'Génie' });
const room = game.rooms.get('TURRET');
game.startWave(room);
now += 3000;
game.advance(room);

// A turret right under the first insect in flight.
const frames = swarmFrame(
  game.plan(room).roster,
  (now - room.started) / 1000,
  groundUnits(room.world),
);
const index = frames.findIndex(Boolean);
assert.ok(index >= 0, 'an insect is in flight');
const [x, y, z] = frames[index].p;
const turret = {
  id: 'turret-test',
  kind: 'sentry',
  position: [x, z],
  y: Math.max(0, y - 0.03),
  hp: SENTRY.hp,
  maxHp: SENTRY.hp,
  ammo: SENTRY.ammo,
};
room.groundDefense.structures.push(turret);
const shots = () => room.effects.filter((effect) => effect.sentry === turret.id);

now += ROOM_STEP_SECONDS * 1000;
game.advance(room);
assert.equal(slots(room.world, [AutoTurret, Placed]).length, 1, 'the turret entered the world');
assert.equal(shots().length, 1, 'it fired at the insect');
assert.equal(turret.ammo, SENTRY.ammo - 1, 'one cartridge a round');

turret.kind = 'gatling';
now += 600;
game.advance(room);
assert.ok(shots().length >= 1 && turret.ammo < SENTRY.ammo - 1, 'upgraded, it still fires');

room.groundDefense.structures.length = 0;
now += ROOM_STEP_SECONDS * 1000;
game.advance(room);
assert.equal(slots(room.world, [Placed]).length, 0, 'removed, it left the world');

game.resetRoom(room);
assert.equal(room.world.size, 0, 'a restarted room starts from an empty world');
