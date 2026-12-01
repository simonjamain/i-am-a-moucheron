// Parked vehicles on the server's ECS host (server/ecs-host.ts): 6 each of Castor, tank, DCA
// truck, biplane and helicopter settling for 3 s, then 10 s asleep, stepped by 50 ms calls like
// a room; median of 5 runs, CPU time in ms. Compared with the former parked host in docs/ecs.md.
import { EcsVehicleHost } from '../server/ecs-host.ts';
import { loadRapier } from '../src/physics-world.ts';
import { VEHICLES } from '../src/fleet.ts';
import { MAP } from '../src/scale.ts';

const R = await loadRapier(() => import('../vendor/rapier.compat.mjs'));
const TYPES = ['castor', 'tank', 'flaktruck', 'fighter', 'helicopter'];
const N = 30,
  gap = MAP.metres(15);
const runs = [];
for (let rep = 0; rep < 5; rep++) {
  const host = new EcsVehicleHost(R, null, []);
  const list = Array.from({ length: N }, (_, i) => ({
    id: 'g' + i,
    type: TYPES[i % TYPES.length],
    state: {
      p: [(i % 6) * gap, VEHICLES[TYPES[i % TYPES.length]].gear + 0.05, Math.floor(i / 6) * gap],
      q: [0, 0, 0, 1],
      v: [0, 0, 0],
      omega: [0, 0, 0],
      hp: 100,
    },
  }));
  host.sync(list);
  let t = 0;
  const t0 = performance.now();
  for (; t < 3000; t += 50) host.step(t);
  const awake = performance.now() - t0;
  const t1 = performance.now();
  for (; t < 13000; t += 50) host.step(t);
  const asleep = performance.now() - t1;
  runs.push({ awake, asleep, sleeping: list.filter((v) => host.asleep(v.id)).length });
  host.dispose();
}
const median = (k) => runs.map((r) => r[k]).sort((a, b) => a - b)[2];
console.log(
  JSON.stringify({
    N,
    settling3s_ms: +median('awake').toFixed(1),
    asleep10s_ms: +median('asleep').toFixed(2),
    sleeping: runs[0].sleeping,
  }),
);
