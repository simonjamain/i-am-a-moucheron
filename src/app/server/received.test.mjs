// A command's body comes from the network: whatever its fields hold, the room either applies
// the command or refuses it with a status (src/engine/net/received.ts), never by crashing.
import assert from 'node:assert/strict';
import { Game } from './game.ts';
import { loadServerPhysics } from '../../world/office/server/office.physics.ts';
import { COMMANDS } from './commands.ts';
import { closeRoomWorld } from '../../common/server/room.ts';
import { playerById } from '../../mechanics/player/server/room-players.entities.ts';

await loadServerPhysics();
// Values a field may hold on the wire, right type or not.
const VALUES = [
  undefined,
  null,
  true,
  -1,
  NaN,
  '',
  '__proto__',
  [],
  [1, NaN, 3],
  ['a', 'b', 'c'],
  {},
  { x: 0, y: 0, z: 0 },
];
// The fields the commands read.
const FIELDS = [
  'shot',
  'shots',
  'weapon',
  'direction',
  'vehicle',
  'seat',
  'station',
  'item',
  'request',
  'expectedPrice',
  'position',
  'signature',
  'form',
  'epoch',
  'incarnation',
  'slot',
  'serial',
  'speed',
  'p',
  'v',
  'age',
  'updated',
  'bounces',
  'enemies',
  'vehicles',
  'players',
  'kills',
  'fizzle',
  'partial',
  'impacts',
  'targets',
  'target',
  'amount',
  'radius',
  'state',
  'mode',
  'occupation',
  'ground',
  'bed',
  'cancel',
  'action',
  'kind',
  'variant',
  'b',
  'proximity',
  'preparation',
  'soul',
  'damageSince',
  'enabled',
  'counts',
  'balance',
  'body',
];

let now = 900000;
const crashes = new Set();
const tryCommand = (game, room, player, path, body) => {
  try {
    game.command(room.code, player.id, path, body);
  } catch (error) {
    if (!error.status) crashes.add(path + ' ' + error.constructor.name + ': ' + error.message);
  }
};
// Where the player stands when the command arrives: each post reaches other checks.
const POSTS = [
  () => {},
  (game, room, player) => game.assign(room, player, game.createVehicle(room, 'tank'), 'pilot'),
  (game, room, player) => game.assign(room, player, game.createVehicle(room, 'tank'), 'he'),
  (game, room, player) =>
    game.assign(room, player, game.createVehicle(room, 'helicopter'), 'copilot'),
  (game, room, player) => game.assign(room, player, game.createVehicle(room, 'flaktruck'), 'pilot'),
];
// One room per post (building a room's physics is what costs): every command in turn.
for (const post of POSTS) {
  const game = new Game({ now: () => now });
  const player = game.join({ code: 'FUZZ', name: 'Fuzz' });
  const room = game.rooms.get('FUZZ');
  const pilot = playerById(room.world, player.id);
  room.dollars = 1e6;
  post(game, room, pilot);
  // A plausible body (this room, this life, signed), one field at a time replaced.
  const plausible = () => ({
    epoch: room.base.epoch,
    incarnation: pilot.incarnation,
    occupation: pilot.occupation,
    vehicle: pilot.vehicle_id ?? undefined,
    seat: pilot.seat ?? undefined,
    signature: [
      [0, 0],
      [10, 10],
      [20, 0],
      [30, 10],
    ],
    request: 'fuzz-request-' + now,
    shot: 'fuzz-shot-' + now,
    form: 1,
  });
  for (const path of Object.keys(COMMANDS)) {
    if (path === 'leave' || path === 'reset' || path === 'death') continue;
    for (const field of FIELDS)
      for (const value of VALUES) {
        tryCommand(game, room, player, path, { ...plausible(), [field]: value });
        now += 10;
        pilot.seen = now;
      }
  }
  closeRoomWorld(room);
}
assert.deepEqual([...crashes], [], 'every malformed body is refused with a status');
