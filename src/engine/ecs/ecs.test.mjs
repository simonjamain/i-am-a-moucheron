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
      const [e] = live.splice(Math.floor(rnd() * live.length), 1);
      despawnOne(e);
      dead.push(e);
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
    (e) => bitecs.removeEntity(world, e),
    (e) => bitecs.entityExists(world, e),
  );
  assert.ok(failure, 'bitECS versioning still loses entities (the layer works around it)');
  const w = createGameWorld();
  assert.equal(
    fuzz(
      () => spawn(w),
      (e) => despawn(w, e),
      (e) => alive(w, e),
    ),
    null,
    'the layer keeps every live id alive and every dead id dead',
  );
}

// 1. A reused slot gets a new generation: the old id is dead, the arrays are read by slot.
{
  const w = createGameWorld();
  const Health = defineComponent('Health', { hp: Float32Array });
  const a = spawn(w);
  attach(w, a, Health, { hp: 100 });
  despawn(w, a);
  const b = spawn(w);
  assert.equal(slotOf(b), slotOf(a), 'the slot is reused at once');
  assert.equal(generationOf(b), generationOf(a) + 1);
  assert.ok(!alive(w, a) && alive(w, b), 'the stale id is detected');
  // The raw id is out of the array's range: writing through it is silently lost.
  Health.hp.array[b] = 5;
  assert.equal(Health.hp.array[b], undefined);
  // The former occupant's value is still there until attach clears it.
  assert.equal(Health.hp.get(b), 100);
  attach(w, b, Health);
  assert.equal(Health.hp.get(b), 0, 'attach clears a reused slot');
  Health.hp.set(b, 40);
  assert.equal(Health.hp.array[slotOf(b)], 40);
}

// 2. Queries see components and tags; detach only changes the membership.
{
  const w = createGameWorld();
  const Pos = defineComponent('Pos', { x: Float64Array, y: Float64Array });
  const Asleep = defineTag('Asleep');
  const [a, b] = [spawn(w), spawn(w)];
  attach(w, a, Pos, { x: 1, y: 2 });
  attach(w, b, Pos);
  tag(w, b, Asleep);
  assert.deepEqual([...entities(w, [Pos])].sort(), [a, b].sort());
  assert.deepEqual([...entities(w, [Pos, bitecs.Not(Asleep)])], [a]);
  detach(w, a, Pos);
  assert.ok(!has(w, a, Pos) && Pos.x.get(a) === 1, 'the data stays, the query drops it');
  assert.deepEqual([...entities(w, [Pos])], [b]);
}

// 3. A world holds at most its budget of entities; despawning frees room.
{
  const w = createGameWorld(3);
  const ids = [spawn(w), spawn(w), spawn(w)];
  assert.throws(() => spawn(w), /world full/);
  despawn(w, ids[0]);
  despawn(w, ids[0]);
  assert.equal(w.size, 2, 'a stale id is not despawned twice');
  spawn(w);
}

// 3a. The process holds more entities than its first arrays: they grow, values kept.
{
  const Count = defineComponent('Count', { n: Uint32Array });
  const w = createGameWorld();
  const first = spawn(w);
  attach(w, first, Count, { n: 7 });
  const crowd = Array.from({ length: 20000 }, () => spawn(w));
  const last = crowd.at(-1);
  attach(w, last, Count, { n: 9 });
  assert.ok(slotOf(last) >= 1 << 14, 'beyond the first arrays');
  assert.equal(Count.n.get(first), 7, 'a value written before the growth stays');
  assert.equal(Count.n.get(last), 9);
  assert.ok(alive(w, first) && alive(w, last));
  clear(w);
}

// 3b. Several worlds in one process (the server's rooms, a test's server and clients) never
// share a slot: the component arrays are one per process. Each world queries its own entities.
{
  const Value = defineComponent('Value', { v: Float64Array });
  const [room1, room2] = [createGameWorld(), createGameWorld()];
  const a = spawn(room1),
    b = spawn(room2);
  assert.notEqual(slotOf(a), slotOf(b), 'distinct slots across worlds');
  attach(room1, a, Value, { v: 1 });
  attach(room2, b, Value, { v: 2 });
  assert.equal(Value.v.get(a), 1);
  assert.equal(Value.v.get(b), 2);
  assert.deepEqual([...entities(room1, [Value])], [a]);
  assert.deepEqual([...entities(room2, [Value])], [b]);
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
  ids.resolve(77, (e) => seen.push(e));
  assert.equal(ids.pending, 1);
  ids.bind(77, 5);
  assert.deepEqual(seen, [5]);
  assert.equal(ids.pending, 0);
  ids.resolve(77, (e) => seen.push(e * 10));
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
