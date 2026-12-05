// The ECS layer over bitECS (src/engine/ecs/ecs.ts, npm bitecs): ids with a 12-bit generation,
// component arrays indexed by slot, cleared values on reuse, phases, network ids.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as bitecs from 'bitecs';
import {
  GENERATION_BITS,
  NetIds,
  SLOT_BITS,
  Schedule,
  alive,
  attach,
  clear,
  createGameWorld,
  defineComponent,
  defineTag,
  despawn,
  detach,
  entities,
  generationOf,
  has,
  slotOf,
  spawn,
  tag,
} from './ecs.ts';

// 0. The pinned bitECS version, whose defects the layer works around.
{
  assert.equal(
    JSON.parse(readFileSync('node_modules/bitecs/package.json', 'utf8')).version,
    '0.4.0',
  );
  // Why the layer passes 12 bits: bitECS's default is 8, whatever its documentation says.
  assert.equal(bitecs.createEntityIndex(bitecs.withVersioning()).versionBits, 8);
  assert.equal(SLOT_BITS + GENERATION_BITS, 32);
}

// 0b. bitECS 0.4.0's versioning loses live entities once ids are recycled (its sparse table is
// written with versioned ids and read with bare ones): the layer keeps generations itself and
// gives bitECS bare slots. If this stops failing, bitECS was fixed upstream.
const fuzz = (spawnOne, despawnOne, exists) => {
  let seed = 1;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const live = [],
    dead = [];
  for (let step = 0; step < 2000; step++) {
    if (live.length && rnd() < 0.45) {
      const [entity] = live.splice(Math.floor(rnd() * live.length), 1);
      despawnOne(entity);
      dead.push(entity);
    } else live.push(spawnOne());
    if (!live.every(exists)) return `step ${step}: a live entity is lost`;
    if (dead.some(exists)) return `step ${step}: a dead id is alive`;
  }
  return null;
};
{
  const index = bitecs.createEntityIndex(bitecs.withVersioning(12));
  const world = bitecs.createWorld(index);
  const failure = fuzz(
    () => bitecs.addEntity(world),
    (entity) => bitecs.removeEntity(world, entity),
    (entity) => bitecs.entityExists(world, entity),
  );
  assert.ok(failure, 'bitECS versioning still loses entities (the layer works around it)');
  const gameWorld = createGameWorld();
  assert.equal(
    fuzz(
      () => spawn(gameWorld),
      (entity) => despawn(gameWorld, entity),
      (entity) => alive(gameWorld, entity),
    ),
    null,
    'the layer keeps every live id alive and every dead id dead',
  );
}

// 1. A reused slot gets a new generation: the old id is dead, the arrays are read by slot.
{
  const world = createGameWorld();
  const Health = defineComponent('Health', { hp: Float32Array });
  const first = spawn(world);
  attach(world, first, Health, { hp: 100 });
  despawn(world, first);
  const second = spawn(world);
  assert.equal(slotOf(second), slotOf(first), 'the slot is reused at once');
  assert.equal(generationOf(second), generationOf(first) + 1);
  assert.ok(!alive(world, first) && alive(world, second), 'the stale id is detected');
  // The raw id is out of the array's range: writing through it is silently lost.
  Health.hp.array[second] = 5;
  assert.equal(Health.hp.array[second], undefined);
  // The former occupant's value is still there until attach clears it.
  assert.equal(Health.hp.get(second), 100);
  attach(world, second, Health);
  assert.equal(Health.hp.get(second), 0, 'attach clears a reused slot');
  Health.hp.set(second, 40);
  assert.equal(Health.hp.array[slotOf(second)], 40);
}

// 2. Queries see components and tags; detach only changes the membership.
{
  const world = createGameWorld();
  const Pos = defineComponent('Pos', { x: Float64Array, y: Float64Array });
  const Asleep = defineTag('Asleep');
  const [first, second] = [spawn(world), spawn(world)];
  attach(world, first, Pos, { x: 1, y: 2 });
  attach(world, second, Pos);
  tag(world, second, Asleep);
  assert.deepEqual([...entities(world, [Pos])].sort(), [first, second].sort());
  assert.deepEqual([...entities(world, [Pos, bitecs.Not(Asleep)])], [first]);
  detach(world, first, Pos);
  assert.ok(
    !has(world, first, Pos) && Pos.x.get(first) === 1,
    'the data stays, the query drops it',
  );
  assert.deepEqual([...entities(world, [Pos])], [second]);
}

// 3. A world holds at most its budget of entities; despawning frees room.
{
  const world = createGameWorld(3);
  const ids = [spawn(world), spawn(world), spawn(world)];
  assert.throws(() => spawn(world), /world full/);
  despawn(world, ids[0]);
  despawn(world, ids[0]);
  assert.equal(world.size, 2, 'a stale id is not despawned twice');
  spawn(world);
}

// 3a. The process holds more entities than its first arrays: they grow, values kept.
{
  const Count = defineComponent('Count', { n: Uint32Array });
  const world = createGameWorld();
  const first = spawn(world);
  attach(world, first, Count, { n: 7 });
  const crowd = Array.from({ length: 20000 }, () => spawn(world));
  const last = crowd.at(-1);
  attach(world, last, Count, { n: 9 });
  assert.ok(slotOf(last) >= 1 << 14, 'beyond the first arrays');
  assert.equal(Count.n.get(first), 7, 'a value written before the growth stays');
  assert.equal(Count.n.get(last), 9);
  assert.ok(alive(world, first) && alive(world, last));
  clear(world);
}

// 3b. Several worlds in one process (the server's rooms, a test's server and clients) never
// share a slot: the component arrays are one per process. Each world queries its own entities.
{
  const Value = defineComponent('Value', { v: Float64Array });
  const [room1, room2] = [createGameWorld(), createGameWorld()];
  const first = spawn(room1),
    second = spawn(room2);
  assert.notEqual(slotOf(first), slotOf(second), 'distinct slots across worlds');
  attach(room1, first, Value, { v: 1 });
  attach(room2, second, Value, { v: 2 });
  assert.equal(Value.v.get(first), 1);
  assert.equal(Value.v.get(second), 2);
  assert.deepEqual([...entities(room1, [Value])], [first]);
  assert.deepEqual([...entities(room2, [Value])], [second]);
}

// 4. Phases run in their order whatever the order of addition; same phase: order of addition.
{
  const log = [];
  const schedule = new Schedule()
    .add('render', () => log.push('render'))
    .add('physics', () => log.push('physics 1'))
    .add('input', () => log.push('input'))
    .add('physics', () => log.push('physics 2'));
  schedule.run(createGameWorld(8), 1 / 60, null);
  assert.deepEqual(log, ['input', 'physics 1', 'physics 2', 'render']);
}

// 5. Network ids: a reference that arrives before its entity is resolved when it is bound.
{
  const ids = new NetIds();
  const seen = [];
  ids.resolve(77, (entity) => seen.push(entity));
  assert.equal(ids.pending, 1);
  ids.bind(77, 5);
  assert.deepEqual(seen, [5]);
  assert.equal(ids.pending, 0);
  ids.resolve(77, (entity) => seen.push(entity * 10));
  assert.deepEqual(seen, [5, 50], 'known: resolved at once');
  assert.equal(ids.net(5), 77);
  ids.unbind(77);
  assert.equal(ids.local(77), undefined);
  assert.equal(ids.net(5), undefined);
}
console.log('test-ecs ok');

// A closed room gives its slots back: another world reuses them and the old ids are dead.
{
  const closed = createGameWorld(8);
  const ids = [spawn(closed), spawn(closed), spawn(closed)];
  clear(closed);
  assert.equal(closed.size, 0);
  assert.ok(ids.every((id) => !alive(closed, id)));
  const next = createGameWorld(8);
  const reused = spawn(next);
  assert.ok(
    ids.some((id) => slotOf(id) === slotOf(reused)),
    'a freed slot is reused',
  );
}
