// The ground defenses as entities of the room's world, their only copy: a built turret fires at
// the insect in range when the room advances, an upgraded one keeps firing, a removed one leaves
// the world; snapshots and the paid service see what the world holds.
import assert from 'node:assert/strict';
import { Game } from '../../../app/server/game.ts';
import { swarmFrame } from '../../waves/waves.rules.ts';
import { GATLING } from '../../../elements/defenses/gatling/gatling.recipe.ts';
import { SENTRY } from '../../../elements/defenses/sentry/sentry.recipe.ts';
import { FORTIFICATIONS } from '../../../catalog/fortifications.ts';
import {
  AutoTurret,
  Structure,
  applyGroundChange,
  postOfStructure,
  registerFortification,
  structureList,
} from './structures.entities.ts';
import { retireStation, stationAt } from '../../station/server/stations.entities.ts';
import { Magazine } from '../../../common/server/components.ts';
import { slots } from '../../../engine/ecs/ecs.ts';
import { groundPoses } from '../../ground-walk/server/ground-walk.entities.ts';
import { ROOM_STEP_SECONDS } from '../../../common/server/room.ts';
import { roomPlayers } from '../../player/server/room-players.entities.ts';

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
  groundPoses(room.world),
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
applyGroundChange(room.world, room.groundDefense, { action: 'build', items: [turret] });
assert.equal(slots(room.world, [AutoTurret, Structure]).length, 1, 'the turret is an entity');
const shots = () => room.effects.filter((effect) => effect.sentry === turret.id);
const standing = () => game.snapshot(room).groundDefense.structures;

now += ROOM_STEP_SECONDS * 1000;
game.advance(room);
assert.equal(shots().length, 1, 'it fired at the insect');
assert.equal(standing()[0].ammo, SENTRY.ammo - 1, 'one cartridge a round, seen by snapshots');
assert.equal(standing()[0].aimTarget.length, 3, 'snapshots carry its last target');

applyGroundChange(room.world, room.groundDefense, {
  action: 'upgrade',
  id: turret.id,
  kind: 'gatling',
});
assert.equal(standing()[0].kind, 'gatling');
assert.equal(standing()[0].ammo, GATLING.ammo, 'upgraded, it is reloaded');
const before = shots().length;
now += 600;
game.advance(room);
assert.ok(shots().length > before && standing()[0].ammo < GATLING.ammo, 'upgraded, it still fires');

applyGroundChange(room.world, room.groundDefense, { action: 'remove', id: turret.id });
assert.equal(slots(room.world, [Structure]).length, 0, 'removed, it left the world');
assert.deepEqual(structureList(room.world), []);

// A fortification is also an equipment station: one copy of its hit points and rounds.
applyGroundChange(room.world, room.groundDefense, {
  action: 'build',
  items: [
    {
      id: 'post',
      kind: 'antitank',
      position: [0.3, 0.3],
      angle: 0,
      hp: FORTIFICATIONS.antitank.hp,
      maxHp: FORTIFICATIONS.antitank.hp,
      ammo: FORTIFICATIONS.antitank.ammo,
    },
  ],
});
registerFortification(room.world, 'post');
const slot = postOfStructure(room.world, 'post');
const fortification = stationAt(room.world, slot);
Magazine.ammo.set(fortification, FORTIFICATIONS.antitank.ammo - 1);
const post = () => standing().find((structure) => structure.id === 'post');
const sent = () => game.snapshot(room).equipment[slot];
assert.equal(
  post().ammo,
  FORTIFICATIONS.antitank.ammo - 1,
  'what the post spends, the structure loses',
);
assert.equal(sent().id, 'post');
assert.equal(sent().ammo, FORTIFICATIONS.antitank.ammo - 1, 'snapshots send the station with it');
assert.equal(sent().hp, FORTIFICATIONS.antitank.hp);
// Removed, it leaves a retired station in its slot: slots never move.
retireStation(room.world, slot);
applyGroundChange(room.world, room.groundDefense, { action: 'remove', id: 'post' });
assert.equal(post(), undefined);
assert.equal(sent().kind, 'retired');
assert.equal(game.snapshot(room).equipment.length, slot + 1);

game.resetRoom(room);
assert.equal(
  room.world.size,
  roomPlayers(room.world).length,
  'a restarted room starts from its players alone',
);
