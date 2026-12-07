import assert from 'node:assert/strict';
import { Game } from './game.ts';
import { GameSession } from './session.ts';
import { PROTOCOL } from '../../engine/net/udp-protocol.ts';
import { roomVehicles, stateView } from '../../mechanics/vehicle/server/room-vehicles.entities.ts';
import { roomPlayers } from '../../mechanics/player/server/room-players.entities.ts';

const now = () => 100000;
for (const count of [2, 39, 40, 50]) {
  const game = new Game({ now });
  for (let pilotIndex = 0; pilotIndex < count; pilotIndex++)
    game.join({ code: 'MOTION50', name: 'Pilot ' + pilotIndex });
  const room = game.rooms.get('MOTION50');
  const player = roomPlayers(room.world)[0];
  const vehicle = [...roomVehicles(room.world)][0];
  player.mode = 'flight';
  player.vehicle_id = vehicle.id;
  player.seat = 'pilot';
  let relays = 0;
  const session = new GameSession(game, {
    now,
    send: () => {},
    relay: () => relays++,
    close: () => {},
  });
  session.player = { code: room.code, id: player.id };
  for (let seq = 1; seq <= 20; seq++) {
    const state = {
      ...stateView(vehicle.state),
      vehicle: vehicle.id,
      seat: 'pilot',
      p: [seq / 100, 1, 0],
      fire: false,
    };
    session.motion(
      JSON.stringify({
        v: PROTOCOL,
        seq,
        incarnation: player.incarnation,
        occupation: player.occupation,
        mode: player.mode,
        state,
      }),
    );
  }
  assert.equal(session.lastSeq, 20, 'every valid movement must still be accepted');
  assert.equal(vehicle.state.p[0], 0.2, 'the final movement must reach server physics');
  assert.equal(relays, count >= 40 ? 10 : 20, 'crowded rooms relay every other movement');
}
console.log('Motion relay: 2/39 players at 20 Hz, 40/50 players at 10 Hz; all 20 updates applied.');
