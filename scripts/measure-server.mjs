// Server scenario (docs/performance.md): one room, PLAYERS pilots, wave WAVE, simulated for
// SECONDS of game time on a fake clock; prints the CPU time of a room step and of a patch.
//   node scripts/measure-server.mjs      (add --cpu-prof for a profile)
import { Encoder } from '@colyseus/schema';
import { Game } from '../src/app/server/game.ts';
import { rosterCore } from '../src/app/server/game.ts';
import { loadServerPhysics } from '../src/world/office/server/office.physics.ts';
import { newRoomView, writeRoomView } from '../src/engine/net/room-view.ts';
import { createHash } from 'node:crypto';
import { prepareRoster } from '../src/mechanics/waves/server/wave-preparation.rules.ts';

const WAVE = Number(process.env.WAVE || 12);
const PLAYERS = Number(process.env.PLAYERS || 4);
const SECONDS = Number(process.env.SECONDS || 60);
Encoder.BUFFER_SIZE = 1024 * 1024;
// The same wave at every run: the roster is drawn from a seeded generator.
let seed = 12345;
const draw = (max) => (seed = (seed * 1664525 + 1013904223) >>> 0) % max;
await loadServerPhysics();
let now = 1_000_000;
const game = new Game({ now: () => now });
for (let playerIndex = 0; playerIndex < PLAYERS; playerIndex++)
  game.join({ code: 'MESURE', name: 'Pilote ' + playerIndex });
const room = game.rooms.get('MESURE');
room.lab.enabled = true;
game.setLabWave(room, WAVE);
room.upcomingPlan = prepareRoster(WAVE, room.balance, draw, PLAYERS);
game.startWave(room);
const view = newRoomView();
const encoder = new Encoder(view);
const stepTimes = [],
  patchTimes = [],
  patchBytes = [];
const stats = (values, unit) => {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
  const mean = sorted.reduce((sum, value) => sum + value, 0) / (sorted.length || 1);
  return `mean=${mean.toFixed(2)} p50=${at(0.5).toFixed(2)} p95=${at(0.95).toFixed(2)} max=${sorted.at(-1).toFixed(2)} ${unit}`;
};
console.log('wave', WAVE, 'players', PLAYERS, 'roster', game.plan(room).roster.length);
const steps = SECONDS * 30;
for (let stepIndex = 0; stepIndex < steps; stepIndex++) {
  now = 1_000_000 + Math.round(((stepIndex + 1) * 1000) / 30);
  for (const pilot of game.live(room)) pilot.seen = now;
  let started = performance.now();
  game.advance(room);
  stepTimes.push(performance.now() - started);
  // A patch every 50 ms: two patches for three steps.
  if (stepIndex % 3 !== 2) {
    started = performance.now();
    const snapshot = game.snapshot(room);
    writeRoomView(view, snapshot, snapshot.roster ?? [], rosterCore(room));
    const bytes = encoder.hasChanges ? encoder.encode().length : 0;
    encoder.discardChanges();
    patchTimes.push(performance.now() - started);
    patchBytes.push(bytes);
  }
}
console.log('room step :', stats(stepTimes, 'ms'));
console.log('patch     :', stats(patchTimes, 'ms'));
console.log('patch size:', stats(patchBytes, 'bytes'));
console.log(
  'CPU share of one core:',
  (
    ((stepTimes.reduce((a, b) => a + b, 0) + patchTimes.reduce((a, b) => a + b, 0)) /
      (SECONDS * 1000)) *
    100
  ).toFixed(1) + ' %',
);
// The same scenario gives the same room: a change of this digest is a change of behaviour.
console.log(
  'state digest:',
  createHash('sha1')
    .update(JSON.stringify([game.plan(room).roster, game.snapshot(room).groundAgents]))
    .digest('hex')
    .slice(0, 12),
);
console.log('phase', room.phase, 'ground', room.groundEnabled, 'kills', room.kills.size);
