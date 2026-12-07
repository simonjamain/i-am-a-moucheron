// What a build order costs and makes, as the server judges it (no world: a plain ledger).
import assert from 'node:assert/strict';
import { groundCommand } from './ground-defense.rules.ts';
import { HALF_BRICK, WALL_SEGMENT } from '../../elements/defenses/barricade/barricade.rules.ts';
import { BARRICADE } from '../../elements/defenses/barricade/barricade.recipe.ts';
import { SUGAR } from '../../elements/defenses/sugar/sugar.recipe.ts';
import { FORTIFICATIONS } from '../../catalog/fortifications.ts';

const empty = { structures: [], nextId: 0 };
const castor = { castor: true };
const build = (command, ledger = empty, access = {}, dollars = 100) =>
  groundCommand(ledger, { action: 'build', ...command }, command.a, dollars, access);

// 1. A wall snaps to half bricks, is priced per segment and split into segments.
const wall = build({ kind: 'barricade', a: [0, 0], b: [2.5 * WALL_SEGMENT, 0] });
const pieces = wall.change.items;
assert.equal(pieces.length, 3, 'two and a half segments make three pieces');
assert.ok(pieces.every((piece) => piece.kind === 'barricade' && piece.hp === BARRICADE.hp));
assert.equal(wall.price, Math.round(2.5 * BARRICADE.build.traced.sectionPrice * 100) / 100);
assert.throws(
  () => build({ kind: 'barricade', a: [0, 0], b: [HALF_BRICK / 3, 0] }),
  /demi-brique/,
  'a wall shorter than half a brick is refused',
);

// 2. Tape: one piece, $1 per 20 cm pro rata, never under a cent.
const tape = build({ kind: 'sticky', a: [0, 0], b: [0.1, 0] });
assert.equal(tape.change.items.length, 1);
assert.deepEqual(tape.change.items[0].b, [0.1, 0], 'tape keeps the end it was drawn to');
assert.equal(tape.price, 0.5);
assert.equal(build({ kind: 'sticky', a: [0, 0], b: [0.003, 0] }).price, 0.02);

// 3. Point constructions: their fixed price and their stats.
const bait = build({ kind: 'sugar', a: [0, 0], angle: 1 });
assert.equal(bait.price, SUGAR.cost);
assert.equal(bait.change.items[0].type, 'sugar');
assert.equal(bait.change.items[0].angle, 1);
assert.throws(() => build({ kind: 'antitank', a: [0, 0] }), /Castor/, 'from the Castor only');
const gun = build({ kind: 'antitank', a: [0, 0] }, empty, castor);
assert.equal(gun.price, FORTIFICATIONS.antitank.cost);
assert.equal(gun.change.items[0].maxHp, FORTIFICATIONS.antitank.hp);
const full = {
  structures: Array.from({ length: FORTIFICATIONS.antitank.build.castor.max }, (_, gunIndex) => ({
    id: String(gunIndex),
    kind: 'antitank',
    position: [-3 + gunIndex * 0.5, 3],
    hp: 1,
  })),
  nextId: 99,
};
assert.throws(() => build({ kind: 'antitank', a: [0, 0] }, full, castor), /maximal/);
assert.throws(() => build({ kind: 'gatling', a: [0, 0] }, empty, castor), /invalide/);
assert.throws(() => build({ kind: 'sugar', a: [0, 0] }, empty, {}, 1), /insuffisante/);

// 4. A standing gun keeps its footprint clear; a wall blocks along its length.
const standing = { structures: [{ ...gun.change.items[0], id: '1' }], nextId: 1 };
assert.throws(() => build({ kind: 'sugar', a: [0.005, 0] }, standing), /occupé/);
assert.equal(build({ kind: 'sugar', a: [0.05, 0] }, standing).price, SUGAR.cost);
const walled = { structures: pieces, nextId: 1 };
assert.throws(() => build({ kind: 'sugar', a: [WALL_SEGMENT, 0] }, walled), /occupé/);

// 5. Repairs: what has hit points, when damaged.
const repair = (structure) =>
  groundCommand(
    { structures: [structure], nextId: 1 },
    { action: 'repair', id: structure.id },
    [0, 0],
    10,
  );
assert.equal(repair({ ...pieces[0], hp: 10 }).price, 1);
assert.throws(() => repair(pieces[0]), /réparé/, 'an intact wall');
assert.throws(() => repair({ ...tape.change.items[0], a: [0, 0], b: [0, 0] }), /réparé/, 'tape');
