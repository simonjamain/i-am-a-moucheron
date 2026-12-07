import assert from 'node:assert/strict';
import { Game, PRESENCE_MS, RESUME_MS } from './game.ts';
import { ROOM_STEP_SECONDS } from '../../common/server/room.ts';
import { roomVehicles } from '../../mechanics/vehicle/server/room-vehicles.entities.ts';
import {
  occupantOf,
  playerById,
  roomPlayers,
} from '../../mechanics/player/server/room-players.entities.ts';

let now = 300000;
const game = new Game({ now: () => now, resumable: true });
const alpha = game.join({ code: 'RESUME', name: 'Alpha' });
const room = game.rooms.get('RESUME');
const pilot = playerById(room.world, alpha.id);
const vehicle = [...roomVehicles(room.world)][0];
// The pilot sits in an aircraft when its connection drops.
pilot.mode = 'flight';
pilot.vehicle_id = vehicle.id;
pilot.seat = 'pilot';
now += 1000;
game.disconnect('RESUME', alpha.id);
assert.equal(
  occupantOf(room.world, vehicle.id, 'pilot')?.id,
  alpha.id,
  'a dropped connection keeps the seat',
);
assert.equal(game.live(room).length, 1, 'and the pilot stays present');
now += PRESENCE_MS + 5000;
assert.equal(game.live(room).length, 0, 'a silent pilot is hidden after the presence delay');
game.advance(room);
assert.equal(
  occupantOf(room.world, vehicle.id, 'pilot')?.id,
  alpha.id,
  'but keeps its seat until RESUME_MS',
);
const back = game.join({
  code: 'RESUME',
  name: 'Alpha',
  resumeKey: alpha.resumeKey,
  resume: alpha.id,
});
assert.equal(back.id, alpha.id, 'the same pilot is resumed');
assert.equal(back.resumed, true);
assert.equal(back.snapshot.pilots.find((pilot) => pilot.id === alpha.id).vehicle_id, vehicle.id);
assert.equal(roomPlayers(room.world).length, 1, 'resume never creates another pilot');
assert.throws(
  () => game.join({ code: 'RESUME', resumeKey: 'wrong', resume: alpha.id }),
  (error) => error.status === 410,
  'a wrong identity key is refused',
);
assert.throws(
  () => game.join({ code: 'RESUME', resumeKey: alpha.resumeKey, resume: 'nobody' }),
  (error) => error.status === 410,
);
// Without any message for RESUME_MS, the pilot leaves and frees its seat.
game.disconnect('RESUME', alpha.id);
now += RESUME_MS + 1;
game.advance(room);
assert.equal(!!playerById(room.world, alpha.id), false, 'an expired pilot leaves');
assert.equal(!!occupantOf(room.world, vehicle.id, 'pilot'), false, 'and releases its seat');
assert.throws(
  () => game.join({ code: 'RESUME', resumeKey: alpha.resumeKey, resume: alpha.id }),
  (error) => error.status === 410,
  'an expired pilot cannot be resumed',
);
assert.equal(roomPlayers(room.world).length, 0, 'a refused resume creates nobody');
// A deliberate departure frees the seat at once and cannot be resumed.
const bravo = game.join({ code: 'RESUME', name: 'Bravo' });
const pb = playerById(room.world, bravo.id);
pb.mode = 'flight';
pb.vehicle_id = vehicle.id;
pb.seat = 'pilot';
game.command('RESUME', bravo.id, 'leave', {});
assert.equal(
  !!occupantOf(room.world, vehicle.id, 'pilot'),
  false,
  'leave releases the seat at once',
);
now += ROOM_STEP_SECONDS * 1000;
game.advance(room);
assert.equal(!!playerById(room.world, bravo.id), false, 'and the next step removes the pilot');
assert.throws(
  () => game.join({ code: 'RESUME', resumeKey: bravo.resumeKey, resume: bravo.id }),
  (error) => error.status === 410,
);
// Default games keep the immediate release and refuse resumes.
const strict = new Game({ now: () => now });
const strictBravo = strict.join({ code: 'STRICT', name: 'Bravo' });
strict.disconnect('STRICT', strictBravo.id);
assert.equal(strict.live(strict.rooms.get('STRICT')).length, 0);
assert.throws(
  () => strict.join({ code: 'STRICT', resumeKey: strictBravo.resumeKey, resume: strictBravo.id }),
  (error) => error.status === 410,
);
console.log(
  'Resume: same pilot and seat after a drop (hidden after 12 s, kept 30 s), identity check, expiry, leave.',
);
