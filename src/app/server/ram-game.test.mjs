import { ENEMY_TYPES } from '../../waves/waves.ts';
import assert from 'node:assert/strict';
import { Game } from './game.ts';
import { ROOM_STEP_SECONDS } from '../../common/server/room.ts';
import { addSoul, souls } from '../../purgatory/server/souls.ts';
import { InPurgatory, bodyMotion, walkersOf } from '../../office/walk-arena.ts';
import { baseWorld } from '../../office/base.ts';
import { vehicleEntry } from '../../vehicles/fleet.ts';
import { ACTOR_UNIT } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../office/layout.ts';
import { GameSession } from './session.ts';
import { ReplyAssembler } from '../../engine/net/udp-protocol.ts';
import { roomVehicles, stateView, vehicleById } from '../../vehicles/server/room-vehicles.ts';
import { occupantOf, playerById, roomPlayers } from '../../player/server/room-players.ts';

let now = 100000;
const game = new Game({ now: () => now, roomTTL: 30000 });
const a = game.join({ code: 'RAMTEST', name: 'Alpha' }),
  b = game.join({ code: 'RAMTEST', name: 'Bravo' });
let room = game.rooms.get('RAMTEST');
const call = (id, path, body = {}) => game.command('RAMTEST', id, path, body);
assert.equal(roomPlayers(room.world).length, 2);
// Snapshot shape must remain compatible with many players and signed purchases.
const extra = new Game({ now: () => now });
for (let i = 0; i < 50; i++) extra.join({ code: 'SNAP50', name: 'Pilot ' + i });
const snapshot50 = extra.snapshot(extra.rooms.get('SNAP50'));
assert.equal(snapshot50.pilots.length, 50);
// Rapid motion updates must not recompute the vacant-aircraft host when none
// were submitted; a real vacant report still elects the first active pilot.
const motionRoom = extra.rooms.get('SNAP50');
const flightPilot = roomPlayers(motionRoom.world)[0];
const flightVehicle = extra.createVehicle(motionRoom, 'fighter', 'purchase');
flightPilot.mode = 'flight';
flightPilot.vehicle_id = flightVehicle.id;
flightPilot.seat = 'pilot';
const originalLive = extra.live;
extra.live = () => {
  throw Error('motion-only sync must not elect a vacant-aircraft host');
};
extra.sync(motionRoom, flightPilot, { mode: 'flight', state: flightVehicle.state });
extra.live = originalLive;
// Every vehicle left by its pilot is simulated by the server (src/vehicles/server/ecs-host.ts), the
// helicopters included: no client's report for a vacant hull is accepted, host or not.
const emptyVehicle = extra.createVehicle(motionRoom, 'helicopter', 'purchase');
const elected = roomPlayers(motionRoom.world).sort((x, y) => x.id.localeCompare(y.id))[0];
const nonElected = roomPlayers(motionRoom.world).find((p) => p.id !== elected.id);
const vacantState = { ...stateView(emptyVehicle.state), p: [0.25, 0.8, 0.2] };
for (const reporter of [nonElected, elected])
  extra.sync(motionRoom, reporter, {
    mode: reporter.mode,
    state: reporter.state,
    vacant: [{ id: emptyVehicle.id, state: vacantState }],
  });
assert.notDeepEqual(emptyVehicle.state.p, vacantState.p, 'the server alone moves a vacant hull');
const parkedBiplan = extra.createVehicle(motionRoom, 'fighter', 'purchase');
const before = structuredClone(parkedBiplan.state.p);
extra.sync(motionRoom, elected, {
  mode: elected.mode,
  state: elected.state,
  vacant: [{ id: parkedBiplan.id, state: { ...parkedBiplan.state, p: [0.25, 0.8, 0.2] } }],
});
assert.deepEqual(parkedBiplan.state.p, before, 'the server alone moves a parked aircraft');
assert.equal(snapshot50.souls.length, 0);
assert.equal(snapshot50.superSouls, undefined, 'no super purgatory');
assert.equal(snapshot50.leaked, 0);
assert.ok(Object.values(snapshot50.pendingInstallations).every((count) => count === 0));
assert.equal(new Game().rooms.size, 0, 'restarting has no state to restore');
let s = call(a.id, 'start');
assert.equal(s.next_wave_at, now + 60000);
now += 60000;
for (const pilot of roomPlayers(room.world)) pilot.seen = now;
s = game.state('RAMTEST', a.id);
assert.equal(s.phase, 'combat');
assert.equal(s.wave, 1);
const firstTotal = s.total;
assert.ok(firstTotal >= 8, 'first wave has its full budget');
// Nobody carries a weapon on foot: an impact reported by a walker is ignored.
call(a.id, 'hit', { wave: 1, enemy: 0, amount: 75, shot: 'office' });
assert.equal(game.snapshot(room).enemyDamage[0] ?? 0, 0);
// A fixed gun operator reports the wave hits instead; each shot counts once.
playerById(room.world, a.id).mode = 'turret';
// Any species can open a wave: hit each one until dead (spiders add their brood as they fall).
let total = 0;
for (let enemy = 0; enemy < game.plan(room).roster.length; enemy++) {
  const one = 'wave1:' + enemy + ':one';
  call(a.id, 'hit', { wave: 1, enemy, amount: 75, shot: one });
  call(a.id, 'hit', { wave: 1, enemy, amount: 75, shot: one });
  for (let n = 0; !room.kills.has(enemy) && n < 400; n++)
    call(a.id, 'hit', { wave: 1, enemy, amount: 75, shot: 'wave1:' + enemy + ':' + n });
  total++;
}
playerById(room.world, a.id).mode = 'foot';
// The next step ends the wave.
now += ROOM_STEP_SECONDS * 1000;
s = game.snapshot(room);
assert.equal(s.phase, 'prep');
assert.equal(s.dollars, 0, 'no wave stipend: only freed souls pay');
assert.equal(s.kills.length, total);
assert.equal(s.arena.queue.length, total, 'every freed soul stands in the queue');
assert.equal(s.enemyDamage[0], 150);
room.dollars = 30;
for (const gone of ['engine', 'weapons'])
  assert.throws(
    () => call(a.id, 'buy', { item: gone, request: 'purchase-' + gone, expectedPrice: 4 }),
    /Achat invalide/,
    'upgrades no longer exist',
  );
assert.equal(room.dollars, 30);
assert.equal(s.upgrades, undefined);

function approach(id, vehicle, seat) {
  const entry = vehicleEntry(vehicle, seat),
    body = game.base(room, playerById(room.world, id));
  body.x = (entry.x - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT;
  body.z = (OFFICE_LAYOUT.base.originZ - entry.z) / ACTOR_UNIT;
  body.y = entry.y;
  assert.ok(Math.hypot(baseWorld(body).x - entry.x, baseWorld(body).z - entry.z) < 1e-8);
  return { epoch: room.base.epoch, body: { ...body } };
}
function board(id, vehicle, seat) {
  const ground = approach(id, vehicle, seat);
  call(id, 'vehicle-select', { vehicle: vehicle.id, seat, ground });
  const p = playerById(room.world, id),
    token = p.state.boarding.token;
  for (const form of [1, 2]) {
    call(id, 'vehicle-sign', { vehicle: vehicle.id, seat, signature: true, form, ground });
  }
}
const bomber = [...roomVehicles(room.world)].find((v) => v.type === 'bomber');
board(a.id, bomber, 'pilot');
board(b.id, bomber, 'dorsal');
assert.equal(playerById(room.world, a.id).mode, 'flight');
assert.equal(occupantOf(room.world, bomber.id, 'dorsal')?.id, b.id);
call(a.id, 'seat-request', { seat: 'dorsal' });
let q = [...room.requests.values()].at(-1);
call(a.id, 'seat-sign', { request: q.id, signature: true });
assert.equal(q.status, 'offered');
assert.equal(occupantOf(room.world, bomber.id, 'pilot')?.id, a.id);
call(b.id, 'seat-reject', { request: q.id });
assert.equal(occupantOf(room.world, bomber.id, 'pilot')?.id, a.id);
call(a.id, 'seat-request', { seat: 'dorsal' });
q = [...room.requests.values()].at(-1);
call(a.id, 'seat-sign', { request: q.id, signature: true });
call(b.id, 'seat-sign', { request: q.id, signature: true });
assert.equal(occupantOf(room.world, bomber.id, 'pilot')?.id, b.id);
assert.equal(occupantOf(room.world, bomber.id, 'dorsal')?.id, a.id);
assert.equal(playerById(room.world, a.id).mode, 'crew');
const ammo = bomber.supplies.ammo.dorsal;
let fire = call(a.id, 'aircraft-fire', {
  vehicle: bomber.id,
  seat: 'dorsal',
  shots: ['a', 'b', 'c'],
});
assert.equal(fire.ammo.dorsal, ammo - 3);
call(a.id, 'aircraft-fire', { vehicle: bomber.id, seat: 'dorsal', shots: ['a', 'b', 'c'] });
assert.equal(bomber.supplies.ammo.dorsal, ammo - 3);
// No refuel and no backwards clock double debit.
bomber.state.landed = false;
bomber.state.gas = 1;
// An aircraft now receives paid service while flying through a station's sphere.
// Move it away to test fuel consumption with no available service.
const [bomberX, bomberY, bomberZ] = bomber.state.p;
bomber.state.p = [bomberX + 0.8, bomberY, bomberZ];
const fuel = bomber.supplies.fuel;
now += 1000;
call(a.id, 'aircraft-fire', { shots: ['d'] });
assert.equal(bomber.supplies.fuel, fuel - 1);
now -= 500;
call(a.id, 'aircraft-fire', { shots: ['d'] });
assert.equal(bomber.supplies.fuel, fuel - 1);
now += 500;
// A pilot exit leaves the hull and independent crew in place.
call(b.id, 'vehicle-exit');
assert.equal(playerById(room.world, a.id).mode, 'crew');
assert.equal(playerById(room.world, b.id).mode, 'foot');
assert.equal(vehicleById(room.world, bomber.id) !== undefined, true);
call(a.id, 'vehicle-exit');
assert.equal(playerById(room.world, a.id).state.walkSpawn.parachute, false);
// No weapon on foot: a walker cannot hurt another walker.
call(a.id, 'friendly-hit', { target: b.id, incarnation: 0, shot: 'p0' });
assert.equal(playerById(room.world, b.id).health, 100);
call(b.id, 'death', { incarnation: 0 });
assert.equal(playerById(room.world, b.id).life, 'dead');
assert.equal(playerById(room.world, b.id).health, 100);
call(a.id, 'death', { incarnation: 0 });
call(a.id, 'enter-purgatory', { incarnation: playerById(room.world, a.id).incarnation });
call(b.id, 'enter-purgatory', { incarnation: playerById(room.world, b.id).incarnation });
for (let i = 0; i < 10; i++)
  call(a.id, 'friendly-hit', { target: b.id, incarnation: 1, shot: 's' + i });
assert.equal(playerById(room.world, b.id).state.realm, 'purgatory', 'souls are unarmed');
game.kill(room, playerById(room.world, b.id), playerById(room.world, b.id).incarnation);
assert.equal(
  playerById(room.world, b.id).state.realm,
  'purgatory',
  'a purgatory death stays there',
);
assert.throws(() => call(b.id, 'death', { incarnation: 1 }), /purgatoire/);
call(b.id, 'enter-purgatory', { incarnation: playerById(room.world, b.id).incarnation });
assert.equal(playerById(room.world, b.id).incarnation, 2, 'old death discarded');
function signAll(id, count) {
  for (let form = 1; form <= count; form++) {
    game.purgatory(room);
    const bodies = walkersOf(room.world, InPurgatory);
    const body = bodies.find((body) => body.entity === id && body.kind === 'player');
    for (const other of bodies) if (other !== body) Object.assign(other, { x: 8, z: 40 });
    Object.assign(body, { x: 0, z: 1.1, vx: 0, vz: 0 });
    call(id, 'sign', {
      form,
      signature: true,
      ground: { epoch: room.purgatory.epoch, body: bodyMotion(body) },
    });
  }
}
// Keep the other player away from the counter.
const abody = walkersOf(room.world, InPurgatory).find((body) => body.entity === a.id);
if (abody) abody.z = 20;
signAll(b.id, 3);
assert.equal(playerById(room.world, b.id).life, 'alive');
assert.equal(playerById(room.world, b.id).health, 100);
const enemy = souls(room.world).find((soul) => soul.kind === 'enemy');
const dollars = room.dollars;
assert.throws(() => call(a.id, 'soul-hit', { soul: enemy.id, shot: 'soul0' }), /inconnue/);
game.releaseSoul(room, enemy);
game.releaseSoul(room, enemy);
assert.equal(
  room.dollars,
  Math.round((dollars + ENEMY_TYPES[enemy.enemyType].power) * 100) / 100,
  'a freed soul pays the power of its species',
);
const epoch = room.base.epoch;
call(b.id, 'reset');
assert.notEqual(room.base.epoch, epoch);
assert.equal(room.dollars, 0);
assert.equal(souls(room.world).length, 0);
// Session binding ignores claimed identity and retains an execution high-water
// mark after its bounded response cache evicts an old command.
const packets = [],
  session = new GameSession(game, {
    send: (p) => packets.push(p),
    relay: () => {
      relayed++;
    },
    close: () => {},
    now: () => now,
  });
const command = (id, path, body = {}) => session.command(JSON.stringify({ v: 1, id, path, body }));
command(1, 'join', { code: 'SESSION' });
const owner = session.player.id;
let relayed = 0;
const sessionRoom = game.rooms.get('SESSION'),
  sp = playerById(sessionRoom.world, owner);
const [oldVehicle, newVehicle] = [...roomVehicles(sessionRoom.world)];
sp.mode = 'flight';
sp.vehicle_id = newVehicle.id;
sp.seat = 'pilot';
sp.occupation = 3;
const oldState = { ...sp.state, vehicle: oldVehicle.id, seat: 'pilot', p: [1, 2, 3] };
session.motion(
  JSON.stringify({ v: 1, seq: 1, mode: 'flight', incarnation: 0, occupation: 1, state: oldState }),
);
session.motion(
  JSON.stringify({ v: 1, seq: 2, mode: 'flight', incarnation: 0, occupation: 3, state: oldState }),
);
assert.equal(relayed, 0, 'stale occupation and old aircraft cannot move new aircraft');
session.motion(
  JSON.stringify({
    v: 1,
    seq: 3,
    mode: 'flight',
    incarnation: 0,
    occupation: 3,
    state: { ...oldState, vehicle: newVehicle.id },
  }),
);
assert.equal(relayed, 1);
assert.deepEqual(newVehicle.state.p, [1, 2, 3]);
game.sync(sessionRoom, sp, {
  mode: 'flight',
  incarnation: 0,
  occupation: 1,
  state: { ...oldState, p: [9, 9, 9] },
});
assert.deepEqual(newVehicle.state.p, [1, 2, 3], 'late reliable sync also fenced');
for (let id = 2; id < 40; id++) command(id, 'fan', { id: 'some-other-player' });
const fan = game.rooms.get('SESSION').fan;
command(2, 'fan');
assert.equal(game.rooms.get('SESSION').fan, fan);
const last = JSON.parse(packets.at(-1));
assert.equal(new ReplyAssembler().receive(last).status, 409);
assert.equal(roomPlayers(game.rooms.get('SESSION').world).length, 1);
assert.ok(!!playerById(game.rooms.get('SESSION').world, owner));
// Terminal records are removed; only materialized souls enter snapshots.
for (let i = 0; i < 100; i++) addSoul(sessionRoom, 'enemy', 'e' + i, 'Moucheron');
// They enter the queue at the next step.
now += ROOM_STEP_SECONDS * 1000;
sp.seen = now;
let capped = game.snapshot(sessionRoom);
assert.equal(capped.arena.queue.length, 100, 'all of them stand in the queue (no longer 24)');
// Freed by their host: they leave the queue.
for (const soul of souls(sessionRoom.world)) soul.gone = true;
oldVehicle.state.hp = 0;
oldVehicle.ready = 0;
now += ROOM_STEP_SECONDS * 1000;
sp.seen = now;
game.advance(sessionRoom);
assert.equal(souls(sessionRoom.world).length, 0);
now += 16000;
sp.seen = now;
game.advance(sessionRoom);
assert.equal(vehicleById(sessionRoom.world, oldVehicle.id) !== undefined, false);
session.stop();
game.disconnect('RAMTEST', a.id);
game.disconnect('RAMTEST', b.id);
now += 31000;
// Command bursts above the rate limit are refused (429), never fatal and never executed.
{
  const sent = [];
  let closed = 0;
  const burst = new GameSession(new Game({ now: () => now }), {
    send: (p) => sent.push(p),
    relay: () => {},
    close: () => closed++,
    now: () => now,
  });
  // One assembler per connection: snapshot deltas depend on earlier replies.
  const assembler = new ReplyAssembler(),
    replies = new Map();
  let read = 0;
  const decode = (id) => {
    for (; read < sent.length; read++) {
      const reply = assembler.receive(JSON.parse(sent[read]));
      if (reply) replies.set(JSON.parse(sent[read]).id, reply);
    }
    return replies.get(id);
  };
  burst.command(JSON.stringify({ v: 1, id: 1, path: 'join', body: { code: 'BURST' } }));
  for (let id = 2; id <= 125; id++)
    burst.command(JSON.stringify({ v: 1, id, path: 'ground-report', body: {} }));
  assert.equal(burst.closed, false, 'a command burst keeps the session open');
  assert.equal(closed, 0);
  assert.equal(decode(125).status, 429, 'commands over the rate are refused with 429');
  assert.ok(!burst.replies.has(125), 'a refused command is not cached as executed');
  now += 1000;
  decode(125);
  replies.delete(125);
  burst.command(JSON.stringify({ v: 1, id: 125, path: 'ground-report', body: {} }));
  assert.notEqual(decode(125)?.status, 429);
  burst.stop();
}
game.sweep();
assert.equal(game.rooms.size, 0);
console.log(
  'RAM domain: waves/rewards, purchases, boarding, atomic exchanges, ammo/fuel, friendly fire, worlds/papers, reset, TTL, session replay.',
);
