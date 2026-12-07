// Methods of Game for this domain; `this` is the Game (attached to its prototype), known by what
// these methods read of it (`WaveRules`).
import type { Received } from '../../../engine/net/received.ts';
import type { Room } from '../../../common/server/room.ts';
import type { WavePlan } from '../waves.rules.ts';
import { wavePlan } from '../waves.rules.ts';
import { roomPlayers } from '../../player/server/room-players.entities.ts';
import { prepareRoster, forecast } from './wave-preparation.rules.ts';
import { randomUUID } from 'node:crypto';
import { LAB_FUNDS, money } from '../../../common/balance.ts';
import { requireGame } from '../../../engine/net/require-game.ts';
import { clearGroundUnits } from '../../ground-walk/server/ground-walk.entities.ts';
import { standingDummies, debugPlacement, appendDebugEnemy } from '../debug-enemies.rules.ts';

/** What these methods read of the Game. */
interface WaveRules {
  now(): number;
  plan(room: Room): WavePlan;
  prepareWave(room: Room): void;
  setLabWave(room: Room, wave: number): void;
  resetRoom(room: Room, lab?: Room['lab']): void;
}

export const waveMethods = {
  plan(this: WaveRules, room: Room): WavePlan {
    return room.plan || wavePlan(room.code, room.wave, room.started);
  },
  prepareWave(this: WaveRules, room: Room) {
    // N counts every pilot of the room, those in purgatory included.
    const players = Math.max(1, roomPlayers(room.world).length);
    room.upcomingPlan = prepareRoster(room.wave + 1, room.balance, undefined, players);
    room.preparation = {
      id: randomUUID(),
      wave: room.wave + 1,
      power: money(room.upcomingPlan.budget),
      players,
      groups: forecast(room.upcomingPlan.roster),
    };
  },
  startWave(this: WaveRules, room: Room) {
    if (room.preparation?.wave !== room.wave + 1) this.prepareWave(room);
    room.phase = 'combat';
    room.wave++;
    room.started = this.now();
    room.plan = room.upcomingPlan;
    room.upcomingPlan = room.preparation = null;
    room.rosterRevision = 0;
    room.next_wave_at = 0;
    room.kills.clear();
    room.enemyDamage = {};
    room.enemyHits.clear();
  },
  setLabWave(this: WaveRules, room: Room, wave: number) {
    requireGame(
      Number.isSafeInteger(wave) && wave >= 1 && wave <= 100,
      'Vague : entier de 1 à 100.',
      400,
    );
    room.wave = wave - 1;
    room.phase = 'prep';
    room.plan = { budget: 0, roster: [] };
    room.upcomingPlan = null;
    room.preparation = null;
    room.started = 0;
    room.mission_started = 1;
    room.next_wave_at = 0;
    room.infestation = 0;
    room.kills.clear();
    room.enemyDamage = {};
    room.enemyHits.clear();
    room.rosterRevision = 0;
    room.groundEnabled = false;
    clearGroundUnits(room.world);
    room.groundWave = -1;
    room.groundAt = 0;
    room.ordnanceShots.clear();
    room.fixedDcaShots.clear();
    room.rapidDcaShots.clear();
    this.prepareWave(room);
  },
  labCommand(this: WaveRules, room: Room, body: Received) {
    requireGame(body.epoch === room.base.epoch, 'La partie a changé ; rouvrez le mode debug.', 409);
    const action = body.action;
    if (action === 'enable') {
      requireGame(!room.lab.enabled, 'Le mode debug est déjà actif.');
      room.lab.enabled = true;
      room.dollars = LAB_FUNDS;
      if (!room.mission_started) this.setLabWave(room, 1);
      return;
    }
    // Enemies placed from the shop's debug columns (debug-enemies.rules.ts), one per
    // order, appended to the running wave like a brood.
    if (action === 'place' || action === 'clear-dummies') {
      requireGame(room.lab.enabled, 'Activez le mode debug pour poser un ennemi.');
      requireGame(room.phase === 'combat', 'Lancez une vague pour poser un ennemi.');
      const plan = this.plan(room);
      if (action === 'clear-dummies') {
        for (const index of standingDummies(plan.roster, room.kills)) room.kills.add(index);
        return;
      }
      let placement;
      try {
        placement = debugPlacement(body);
      } catch (error) {
        requireGame(false, (error as Error).message, 400);
      }
      appendDebugEnemy(plan.roster, placement, {
        time: (this.now() - room.started) / 1000,
        balance: room.balance,
        seq: (room.debugEnemySeq = (room.debugEnemySeq || 0) + 1),
      });
      room.rosterRevision++;
      return;
    }
    // Issue #135: debug is otherwise a plain toggle; the former test tools
    // (cards, waves, scenarios) are gone. Leaving resets the game so no test
    // progress leaks into a normal game.
    requireGame(action === 'exit', 'Action de debug inconnue.', 400);
    requireGame(room.lab.enabled, 'Le mode debug est déjà inactif.');
    this.resetRoom(room, { enabled: false });
  },
};
