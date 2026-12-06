import '../../../../scripts/normal-dossiers.mjs';
import assert from 'node:assert/strict';
import { CONTRACTS, ContractBook } from './contracts.rules.ts';
import { RewardQueue } from '../../bank/rewards.rules.ts';
import { synthesize } from '../../sound/client/synth.sound.ts';
let count = 0;
const rewards = new RewardQueue(() => count++);
rewards.observe(5);
rewards.tick(0);
assert.equal(count, 0);
rewards.observe(8);
rewards.observe(8);
for (let time = 0; time < 1000; time += 40) rewards.tick(time);
assert.equal(count, 3);
rewards.observe(0, true);
rewards.tick(2000);
assert.equal(count, 3);
assert.ok(synthesize('dollar').some((sample) => sample !== 0));
let docs = 0;
const book = new ContractBook(() => 0);
for (const [key, forms] of Object.entries(CONTRACTS))
  for (const [formIndex, variants] of forms.entries()) {
    docs++;
    assert.equal(variants.length, 10);
    assert.equal(new Set(variants.map((variant) => variant.text)).size, 10);
    const first = book.get(key, formIndex, 'first');
    assert.strictEqual(book.get(key, formIndex, 'first'), first);
    assert.notEqual(book.get(key, formIndex, 'second').text, first.text);
  }
assert.equal(docs, 76);
assert.ok(
  !Object.keys(CONTRACTS).some((key) => key.startsWith('super:')),
  'no super purgatory forms',
);
console.log('PASS: reward sounds and 760 contract variants.');
