// A shell's blast (src/mechanics/heavy-gun/client/explosion.view.ts): it hurts what it reaches in the open within
// its radius (insects of the current wave, vehicles, players), never through a wall.
import assert from 'node:assert/strict';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { testScene } from '../../../../scripts/test-scene.mjs';
import { FLAK, MAP } from '../../../common/scale.ts';
import { createExplosion } from './explosion.view.ts';

const radius = MAP.metres(FLAK.lightRadius);
const at = (x) => {
  const node = new TransformNode('target', testScene);
  node.position.x = x;
  return node;
};
function blast(wall) {
  const hits = [],
    actions = [];
  const explode = createExplosion({
    snap: { wave: 3, vehicles: [{ id: 'v1' }, { id: 'far' }], pilots: [] },
    insects: new Map([
      [1, at(radius / 2)],
      [2, at(radius * 2)],
    ]),
    localKills: new Set(),
    fleet: {
      modelOf: (id) =>
        new Map([
          ['v1', at(radius / 3)],
          ['far', at(radius * 3)],
        ]).get(id),
    },
    effectSeen: new Set(),
    sound: { play() {} },
    combatEffects: { blast() {} },
    solidRayDistance: () => (wall ? 0 : Infinity),
    skyBlastHits: () => [],
    reportSkyHits() {},
    action: (path, body) => actions.push([path, body]),
    damageEnemy: (id, amount) => hits.push([id, amount]),
    blastPilotPositions: () => [{ id: 'alice', position: new Vector3(-radius / 2, 0, 0) }],
  });
  explode({ shot: 's1', wave: 3 }, new Vector3());
  return { hits, actions };
}

const open = blast(false);
assert.deepEqual(
  open.hits.map(([id]) => id),
  [1],
  'the insect in range, not the far one',
);
assert.ok(open.hits[0][1] > 0);
const friendly = open.actions.filter(([path]) => path === 'friendly-hit').map(([, body]) => body);
assert.deepEqual(
  friendly.map((body) => body.vehicle ?? body.target),
  ['v1', 'alice'],
  'the vehicle and the player in range',
);
assert.ok(
  open.actions.some(([path]) => path === 'blast'),
  'the blast is reported',
);

const walled = blast(true);
assert.equal(walled.hits.length, 0, 'nothing through a wall');
assert.equal(walled.actions.filter(([path]) => path === 'friendly-hit').length, 0);
console.log('PASS: a blast hurts insects, vehicles and players in the open within its radius.');
