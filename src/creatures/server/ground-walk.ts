// The ground insects of the wave, as a system of the room's step (src/app/server/room-schedule.ts).
import { advanceGroundCrowd } from '../ground-crowd.ts';
import {
  damageBarricade,
  feedingPoint,
  floorStructures,
  groundFlow,
} from '../../defenses/ground-defense-state.ts';
import type { RoomSystem } from '../../app/server/room-schedule.ts';

export const walkGroundCreatures: RoomSystem = (_world, _seconds, { game, room, now }) => {
  // Ground insects always walk the shared flow field, with or without defenses,
  // with local crowd avoidance around the preparation forecast.
  if (room.phase !== 'combat') return;
  const elapsed = (now - room.started) / 1000;
  if (room.groundWave !== room.wave) {
    room.groundAgents = {};
    room.groundWave = room.wave;
    room.groundAt = room.groundEnabled ? 0 : elapsed;
    room.groundNavigation = null;
    room.groundNavRevision = -1;
  }
  room.groundEnabled = true;
  if (room.groundNavRevision !== room.groundDefense.navigationRevision) {
    room.groundNavigation = groundFlow(room.groundDefense);
    room.groundBaitFlows = new Map();
    room.groundNavRevision = room.groundDefense.navigationRevision;
  }
  const previous = Math.min(elapsed, room.groundAt);
  room.groundAt = elapsed;
  const baitFlow = (bait: any) => {
    if (!room.groundBaitFlows.has(bait.id)) {
      let path = null;
      try {
        path = groundFlow(room.groundDefense, feedingPoint(bait));
      } catch {
        // An obstructed sachet cannot be reached: creatures resume their bin goal.
      }
      room.groundBaitFlows.set(bait.id, path);
    }
    return room.groundBaitFlows.get(bait.id);
  };
  const world = {
    structures: floorStructures(room.groundDefense.structures),
    goalFlow: room.groundNavigation,
    baitFlow,
    damageWall: (id: any, amount: any) => damageBarricade(room.groundDefense, id, amount),
  };
  const roster = game.plan(room).roster;
  advanceGroundCrowd(room.groundAgents, roster, room.kills, previous, elapsed, world);
};
