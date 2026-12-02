// The room's heavy weapons, as a system of its step (src/app/server/room-schedule.ts).
import { HEAVY } from '../armament.ts';
import { IMPACT_GRACE_MS } from '../../app/server/game.js';
import type { RoomSystem } from '../../app/server/room-schedule.ts';

// Heavy weapons are simulated by their shooter (src/combat/heavy-sim.ts): the room
// keeps each launch (origin, velocity, time) for the other players' display
// and forgets it on its impact report or after its lifetime plus a delay.
export const expireOrdnance: RoomSystem = (_world, _seconds, { game, room, now }) => {
  if (!room.ordnance.length) return;
  room.ordnance = room.ordnance.filter((shot: any) => {
    const alive =
      now <= shot.at + HEAVY[shot.weapon as keyof typeof HEAVY].lifetime * 1000 + IMPACT_GRACE_MS;
    if (!alive) game.endOrdnance(room, shot, now);
    return alive;
  });
};
