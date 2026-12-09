import assert from 'node:assert/strict';
import { Game } from '../../../app/server/game.ts';
import { ROOM_STEP_SECONDS } from '../../../common/server/room.ts';
import {
  prepareRoster,
  forecast,
  directorBudget,
  packSize,
  PACKS,
} from './wave-preparation.rules.ts';
import { DEFAULT_BALANCE } from '../../../common/balance.ts';
import { ENEMY_TYPES } from '../waves.rules.ts';
import { roomPlayers } from '../../player/server/room-players.entities.ts';

// Deterministic PRNG (mulberry32): a failure names its seed and replays exactly.
const seeded = (seed) => {
  let seedState = seed >>> 0;
  return (range) => {
    seedState = (seedState + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(seedState ^ (seedState >>> 15), 1 | seedState);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296) * range);
  };
};
const SEEDS = Number(process.env.WAVE_SEEDS || 25);
const draws = [() => 0, (range) => range - 1];
for (let seed = 1; seed <= SEEDS; seed++) draws.push(seeded(seed));
for (const wave of [1, 2, 5, 10, 15, 100])
  for (const [drawIndex, draw] of draws.entries()) {
    const plan = prepareRoster(wave, DEFAULT_BALANCE, draw);
    // Powers are fractional: the roster uses the budget up to the weakest species.
    const spent = plan.roster.reduce((sum, enemy) => sum + enemy.power, 0);
    const tolerance = directorBudget(wave) * 1e-9 + 1e-6;
    assert.ok(spent <= directorBudget(wave) + tolerance, 'never above the budget');
    assert.ok(spent > directorBudget(wave) - ENEMY_TYPES.ant.power - tolerance, 'budget is used');
    assert.ok(Math.abs(plan.budget - spent) <= tolerance);
    assert.ok(plan.roster.length <= 900);
    // Each announced group is one pack, whose members leave one after the other.
    for (const group of forecast(plan.roster)) {
      const members = plan.roster.filter(
        (enemy) =>
          enemy.type === group.type &&
          enemy.portalIndex === group.portalIndex &&
          enemy.routeSeed === group.routeSeed &&
          enemy.branch === group.branch &&
          enemy.spawn >= group.spawn,
      );
      assert.ok(members.length >= group.count);
      assert.equal(members.find((member) => member.spawn === group.spawn).spawn, group.spawn);
    }
    // Crowds are big, strong species walk alone, and nobody leaves on top of a packmate.
    const groups = forecast(plan.roster);
    for (const group of groups) {
      if (group.type === 'midge')
        assert.ok(group.count >= PACKS.midge.min, 'midge swarm ' + group.count);
      if (group.type === 'ant') assert.ok(group.count >= PACKS.ant.min, 'ant pack ' + group.count);
      if (['spider', 'rat'].includes(group.type))
        assert.equal(group.count, 1, group.type + ' alone');
      if (group.type === 'brute') assert.ok(group.count <= 2);
      assert.ok(
        group.count <= PACKS[group.type].max + PACKS[group.type].min,
        group.type + ' pack size',
      );
    }
    // The 900-enemy ceiling is reached around wave 9 (growth 1.5): beyond it the
    // frise is not meant to stay short, strong species keep their small packs.
    // Below it, 80 still catches a regression to one-enemy-per-group.
    if (wave <= 8)
      assert.ok(
        groups.length <= 80,
        `few groups: ${groups.length} (wave ${wave}, draw ${drawIndex}; seeds start at index 2)`,
      );
    for (const enemy of plan.roster)
      if (enemy.ground) {
        const mates = plan.roster.filter(
          (other) => other.group === enemy.group && other.id < enemy.id,
        );
        if (mates.length) assert.ok(enemy.spawn > mates.at(-1).spawn, 'staggered departures');
      }
  }
// Ants are more numerous every wave; midge swarms reach the hundreds.
const ants = (wave) =>
  prepareRoster(wave, DEFAULT_BALANCE, () => 0).roster.filter((enemy) => enemy.type === 'ant')
    .length;
assert.ok(ants(1) >= 8 && ants(5) > ants(1) && ants(10) > ants(5), 'ants grow');
assert.ok(
  prepareRoster(20, DEFAULT_BALANCE, (range) => range - 1).roster.filter(
    (enemy) => enemy.type === 'midge',
  ).length >= 300,
  'swarms of hundreds of midges',
);
// Pack sizes: cheap crowds up to hundreds, the stronger the species the smaller the pack.
const sizes = Object.keys(PACKS).map((packType) => packSize(packType, 2400, (range) => range - 1));
assert.deepEqual(
  sizes,
  [...sizes].sort((first, second) => second - first),
  'bigger species, smaller packs',
);
assert.equal(packSize('rat', 2400), 1);
let now = 100000;
const game = new Game({ now: () => now }),
  host = game.join({ code: 'PREP' }),
  guest = game.join({ code: 'PREP' });
const room = game.rooms.get('PREP');
const request = (id, path, body = {}) => {
  for (const pilot of roomPlayers(room.world)) pilot.seen = now;
  return game.command(room.code, id, path, body)?.reply ?? game.snapshot(room);
};
// The room's state as the player's connection receives it.
const stateOf = (id) => {
  for (const pilot of roomPlayers(room.world)) pilot.seen = now;
  return game.snapshot(room);
};
let snap = request(host.id, 'start'),
  prep = snap.preparation;
assert.equal(snap.next_wave_at, now + 60000);
assert.equal(snap.dollars, 0);
const loan = snap.bank.slots[0];
assert.ok(
  request(host.id, 'bank-sign', {
    epoch: room.base.epoch,
    slot: 0,
    serial: loan.serial,
    signature: true,
  }).dollars >= 12,
);
assert.equal(
  prep.groups.reduce((sum, group) => sum + group.count, 0),
  room.upcomingPlan.roster.length,
);
const twoPlayers = 32 * 2 ** 0.9;
assert.ok(
  prep.power <= twoPlayers + 0.01 && prep.power > twoPlayers - 1,
  'two players: 32 × 2^0.9',
);
assert.equal(prep.players, 2);
// No vote and no cards: the preparation only announces the wave.
for (const key of ['cards', 'votes', 'winner']) assert.equal(prep[key], undefined, key);
for (const key of ['blueprints', 'blueprintLevels', 'activeBlueprints'])
  assert.equal(snap[key], undefined, key);
const late = game.join({ code: 'PREP' });
assert.deepEqual(stateOf(late.id).preparation, snap.preparation);
// Any player launches early; a stale or repeated launch starts nothing more.
now += 15000;
snap = request(guest.id, 'start', { preparation: prep.id });
assert.equal(snap.wave, 1);
assert.equal(snap.phase, 'combat');
assert.deepEqual(forecast(snap.roster), prep.groups);
assert.equal(request(late.id, 'start', { preparation: prep.id }).wave, 1);
for (const enemy of room.plan.roster) room.kills.add(enemy.id);
// The next step ends the wave; the countdown starts at that step, at most a step ago.
now += ROOM_STEP_SECONDS * 1000;
snap = stateOf(host.id);
prep = snap.preparation;
const countdown = snap.next_wave_at - now;
assert.ok(
  countdown <= 180000 && countdown > 180000 - ROOM_STEP_SECONDS * 1000,
  'three-minute countdown',
);
// Without anybody launching, the countdown starts the announced wave.
now = snap.next_wave_at;
snap = stateOf(host.id);
assert.equal(snap.wave, 2);
assert.deepEqual(forecast(snap.roster), prep.groups);
assert.equal(request(host.id, 'reset', { epoch: room.base.epoch }).wave, 0);
assert.throws(() => request(host.id, 'wave-vote', { preparation: prep.id }));
assert.throws(() => request(host.id, 'wave-buy', { blueprint: 'lure', level: 1 }));
console.log(
  'Forecast, budget, early start by any player, countdown start, no vote, no team plans, reset passed.',
);

// Use the live projectile step against three aligned sphere hitboxes: a round
// stops at the first insect (no piercing bonus any more).
const THREE = await import('three/webgpu');
const { loadRapier } = await import('../../../engine/physics/physics-world.ts');
const { SolidQuery } = await import('../../../engine/physics/solid-query.ts');
// What the client's solidRayHit does for boxes: Rapier ray queries (src/engine/physics/solid-query.ts).
const RAPIER = await loadRapier(() => import('@dimforge/rapier3d-compat'));
const solidQuery = new SolidQuery(RAPIER);
const boxHitter = (colliders) => (ray, far) => {
  solidQuery.sync(colliders);
  return solidQuery.hit(ray.origin.toArray(), ray.direction.toArray(), far);
};
const { insectBoxesFor } = await import('../../../../scripts/insect-harness.mjs');
const { nearestSolidHit } = await import('../../insect-hits/insect-hits.rules.ts');
const { bounce } = await import('../../projectile/ricochet.rules.ts');
const { vehicleMaterial, insectMaterial } = await import('../../projectile/materials.rules.ts');
const { MAP } = await import('../../../common/scale.ts');
const { createProjectileStep } = await import('../../projectile/client/projectile-step.system.ts');
for (const wall of [false, true]) {
  const scene = new THREE.Scene(),
    insects = new Map(),
    hits = [];
  for (let index = 0; index < 3; index++) {
    const object = new THREE.Object3D();
    object.userData.sphereRadius = 0.12;
    object.position.x = index + 0.5;
    scene.add(object);
    insects.set(index, object);
  }
  const model = new THREE.Object3D();
  model.userData.dispose = () => {};
  const trails = [
    {
      tracer: model,
      velocity: new THREE.Vector3(1, 0, 0),
      life: 5,
      owned: true,
      projectile: 'mg',
      bounces: 0,
      baseDamage: 100,
      wave: 1,
      travelled: 0,
    },
  ];
  const colliders = wall
    ? [new THREE.Box3(new THREE.Vector3(1.8, -1, -1), new THREE.Vector3(1.9, 1, 1))]
    : [];
  const stepSlice = createProjectileStep({
    explosion() {},
    queueRapidImpact() {},
    recentSkids: [],

    THREE,
    // Saint Pierre's sky is not drawn in this test: nothing to hit there.
    nearestSkyHit: () => null,
    purgatoryTargets: () => [],
    reportSkyHits: () => {},
    solidRayHit: boxHitter(colliders),
    nearestSolidHit,
    projectileRay: new THREE.Raycaster(),
    office: { decor: null },
    solidTargets: () => [],
    scene,
    trails,
    colliders,
    insects,
    insectBoxes: () => insectBoxesFor(insects),
    camera: null,
    stepBallisticVelocity() {},
    action() {},
    updateTracer() {},
    sound: { play() {} },
    hitEffects: { burst() {} },
    bounce,
    vehicleMaterial,
    insectMaterial,
    currentRoster: () => ({}),
    MAP,
    localPlayer: { respawnAt: 0 },
    snap: { wave: 1 },
    localKills: new Set(),
    damageEnemy(id, amount) {
      hits.push([id, amount]);
    },
  });
  stepSlice(0.5);
  stepSlice(3);
  assert.deepEqual(hits, [[0, 100]]);
}
