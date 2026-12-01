// The ECS layer over bitECS (src/ecs.ts, vendor/bitecs.js): ids with a 12-bit generation,
// component arrays indexed by slot, cleared values on reuse, phases, network ids.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as bitecs from '../vendor/bitecs.js';
import {
  GENERATION_BITS,
  NetIds,
  SLOT_BITS,
  Schedule,
  alive,
  attach,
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
} from '../src/ecs.ts';

// 0. The embedded file is the one the vendor table describes (vendor/README.md).
{
  const sha = createHash('sha256').update(readFileSync('vendor/bitecs.js')).digest('hex');
  assert.equal(sha, 'd0c1bc8ebefa6c02875d034ddd502c8ddc3f80ebf01c4d708b9d8dd059cb76c5');
  assert.equal(
    JSON.parse(readFileSync('node_modules/bitecs/package.json', 'utf8')).version,
    '0.4.0',
  );
  // Why the layer passes 12 bits: bitECS's default is 8, whatever its documentation says.
  assert.equal(bitecs.createEntityIndex(bitecs.withVersioning()).versionBits, 8);
  assert.equal(SLOT_BITS + GENERATION_BITS, 32);
}

// 1. A reused slot gets a new generation: the old id is dead, the arrays are read by slot.
{
  const w = createGameWorld(64);
  const Health = defineComponent('Health', { hp: Float32Array }, 64);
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
  const w = createGameWorld(64);
  const Pos = defineComponent('Pos', { x: Float64Array, y: Float64Array }, 64);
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

// 3. Capacity: a world refuses a slot beyond it and a component shorter than it.
{
  const w = createGameWorld(4);
  const ids = [spawn(w), spawn(w), spawn(w)];
  assert.throws(() => spawn(w), /no free slot/);
  despawn(w, ids[0]);
  spawn(w);
  const big = createGameWorld(128);
  assert.throws(() => attach(big, spawn(big), defineComponent('Small', { v: Uint8Array }, 8)));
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
