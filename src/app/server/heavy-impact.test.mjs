import assert from 'node:assert/strict';
import { Game } from './game.ts';
import { ROOM_STEP_SECONDS } from '../../common/server/room.ts';
import { IMPACT_GRACE_MS } from '../../mechanics/heavy-gun/server/ordnance.entities.ts';
import { HEAVY } from '../../mechanics/magazine/armament.rules.ts';
import { debugSwarmRoster } from '../../mechanics/waves/waves.rules.ts';
import {
  inFlight,
  land,
  launch,
  launchOf,
} from '../../mechanics/heavy-gun/server/ordnance.entities.ts';
import { roomVehicles } from '../../mechanics/vehicle/server/room-vehicles.entities.ts';
import {
  applyGroundChange,
  registerFortification,
} from '../../mechanics/buildable/server/structures.entities.ts';
import { playerById, roomPlayers } from '../../mechanics/player/server/room-players.entities.ts';

// Heavy weapons are simulated by their shooter; the server records launches,
// applies the shooter's impact report once, capped by the launch's power.
let now = 800000;
const game = new Game({ now: () => now });
const gunner = game.join({ code: 'HEAVY', name: 'Tireur' }),
  ally = game.join({ code: 'HEAVY', name: 'Allie' });
const room = game.rooms.get('HEAVY'),
  shooter = playerById(room.world, gunner.id),
  friend = playerById(room.world, ally.id);
applyGroundChange(room.world, room.groundDefense, {
  action: 'build',
  items: [
    { id: 'gun', kind: 'antitank', position: [0.5, -0.5], angle: 0, hp: 180, maxHp: 180, ammo: 24 },
  ],
});
registerFortification(room.world, 'gun');
shooter.mode = 'turret';
shooter.state.turret = 0;
const command = (pilot, path, body) => {
  pilot.seen = now;
  return (
    game.command('HEAVY', pilot.id, path, body)?.reply ?? game.snapshot(game.rooms.get('HEAVY'))
  );
};
const fire = (shot) =>
  command(shooter, 'fixed-shell-fire', {
    station: 0,
    shot,
    incarnation: shooter.incarnation,
    direction: [1, 0, 0],
  });
// 1. A launch is recorded, not simulated by the server.
fire('one');
const flight = () => launchOf(room.world, shooter.id, 'one');
const launched = structuredClone(flight());
now += 2000;
game.advance(room);
assert.deepEqual(
  inFlight(room.world).find((heavyLaunch) => heavyLaunch.shot === 'one'),
  launched,
  'the server does not fly it',
);
assert.equal(room.effects.filter((effect) => effect.shot === 'one').length, 0);
// 1b. A ricochet reported by the shooter restarts the recorded flight; nobody else can, and an
// older report never overwrites a newer one.
const bounced = {
  shot: 'one',
  p: [0.1, 0.2, 0.3],
  v: [1, 2, 3],
  age: 0.5,
  updated: now,
  bounces: 1,
};
command(friend, 'heavy-bounce', bounced);
assert.equal(flight().bounces, undefined, "only the shooter's report counts");
const before = flight();
command(shooter, 'heavy-bounce', bounced);
assert.deepEqual([flight().p, flight().v, flight().bounces], [[0.1, 0.2, 0.3], [1, 2, 3], 1]);
assert.equal(before.bounces, undefined, 'a ricochet restarts the flight with a new record');
command(shooter, 'heavy-bounce', { ...bounced, p: [9, 9, 9], bounces: 1 });
assert.deepEqual(flight().p, [0.1, 0.2, 0.3], 'a repeated or older bounce is ignored');
assert.throws(() => command(shooter, 'heavy-bounce', { ...bounced, bounces: 2, v: [1, NaN, 3] }));
command(shooter, 'heavy-bounce', { ...bounced, shot: 'unknown', bounces: 3 });
// The shell starts again, fired during wave 1.
land(room.world, flight());
launch(room.world, { ...launched, wave: 1 });
// 2. Combat: an enemy, a friend's vehicle and a friend on foot in the report.
Object.assign(room, { phase: 'combat', wave: 1, started: now, next_wave_at: 0 });
room.upcomingPlan = room.preparation = null;
room.plan = {
  budget: 1,
  roster: debugSwarmRoster(
    { rat: 1 },
    {
      room: 'HEAVY',
      wave: 1,
      started: now,
      now,
      balance: room.balance,
      firstId: 0,
      revision: 1,
    },
  ),
};
const vehicle = [...roomVehicles(room.world)][0];
const report = {
  shot: 'one',
  weapon: 'antitank',
  p: [1, 0.1, -0.5],
  enemies: [[0, 99999, [1, 0.1, -0.5]]],
  vehicles: [[vehicle.id, 30]],
  players: [[friend.id, 25]],
  kills: [friend.id],
};
// Another player cannot report this shell.
command(friend, 'heavy-impact', report);
assert.ok(flight(), "only the shooter's report counts");
command(shooter, 'heavy-impact', report);
assert.equal(flight(), undefined, 'the launch ends with its impact');
assert.equal(
  room.effects.filter((effect) => effect.shot === 'one' && effect.kind === 'blast').length,
  1,
);
// The shooter's report is trusted as is: no cap, no cheat control.
assert.equal(room.enemyDamage[0], 99999, 'reported damage is applied as is');
assert.equal(vehicle.state.hp, 70, 'friendly hull damage is applied');
assert.equal(friend.health, 75, 'friendly blast damage is applied');
assert.equal(friend.life, 'alive', 'only an armour-piercing shell kills outright');
command(shooter, 'heavy-impact', report);
assert.equal(room.effects.filter((effect) => effect.shot === 'one').length, 1, 'applied once');
assert.equal(vehicle.state.hp, 70);
// A malformed entry of a report is skipped; the rest of the report applies.
fire('junk');
command(shooter, 'heavy-impact', {
  shot: 'junk',
  p: [1, 0.1, -0.5],
  enemies: [7, null, 'rat'],
  vehicles: [3, [vehicle.id, 5]],
  players: [null],
  kills: 'all',
});
assert.equal(vehicle.state.hp, 65, 'the well-formed entry still applies');
// 3. Fizzle: removed without blast.
now += 5000;
fire('two');
command(shooter, 'heavy-impact', { shot: 'two', fizzle: true });
assert.ok(!inFlight(room.world).some((heavyLaunch) => heavyLaunch.shot === 'two'));
assert.equal(room.effects.filter((effect) => effect.shot === 'two').length, 0);
// 4. Forgotten launch: expires after its lifetime plus a delay, without effect.
now += 5000;
fire('three');
now += HEAVY.antitank.lifetime * 500;
// Players stay connected during the long flight.
for (const pilot of roomPlayers(room.world)) pilot.seen = now;
now += HEAVY.antitank.lifetime * 500 + IMPACT_GRACE_MS - 10;
for (const pilot of roomPlayers(room.world)) pilot.seen = now;
game.advance(room);
assert.ok(
  inFlight(room.world).some((heavyLaunch) => heavyLaunch.shot === 'three'),
  'kept until the delay ends',
);
// Two steps: the last one surely ends after the delay.
now += 2 * ROOM_STEP_SECONDS * 1000;
game.advance(room);
assert.ok(
  !inFlight(room.world).some((heavyLaunch) => heavyLaunch.shot === 'three'),
  'then forgotten',
);
// 5. A shell still in flight when its shooter dies keeps its effect.
fire('four');
game.kill(room, shooter, shooter.incarnation);
assert.equal(shooter.state.awaitingPurgatory, true);
command(shooter, 'heavy-impact', {
  shot: 'four',
  weapon: 'antitank',
  p: [1, 0.1, -0.5],
  enemies: [],
  vehicles: [[vehicle.id, 10]],
  players: [],
  kills: [],
});
assert.equal(vehicle.state.hp, 55);
// 6. Cadence: launches brought closer by network jitter stay accepted.
const shooter2 = playerById(room.world, game.join({ code: 'HEAVY', name: 'Second' }).id);
shooter2.mode = 'turret';
shooter2.state.turret = 0;
const fire2 = (shot) =>
  command(shooter2, 'fixed-shell-fire', {
    station: 0,
    shot,
    incarnation: shooter2.incarnation,
    direction: [1, 0, 0],
  });
fire2('cadence-1');
fire2('cadence-2'); // no rate-of-fire control: the client paces its own reload
// 7. Malformed reports are refused.
assert.throws(() => command(shooter, 'heavy-impact', { shot: 5 }), /invalide/);
console.log(
  'Heavy impacts: recorded launch, shooter-only report, once, trusted damage, friends hit, AP-only kill, fizzle, expiry, after death.',
);
