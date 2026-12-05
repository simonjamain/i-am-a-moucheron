// Components every moving, networked entity shares, whatever its domain (docs/ecs.md):
// where it is, how it moves, and which side simulates it.
import { defineComponent } from './ecs.ts';
import type { Replicated } from './ecs-replication.ts';

/** Owner id of the server; a player's owner id is the net id of its entity (never 0). */
export const SERVER = 0;

export const Transform = defineComponent('Transform', {
  px: Float64Array,
  py: Float64Array,
  pz: Float64Array,
  qx: Float64Array,
  qy: Float64Array,
  qz: Float64Array,
  qw: Float64Array,
});
export const Motion = defineComponent('Motion', {
  vx: Float64Array,
  vy: Float64Array,
  vz: Float64Array,
  wx: Float64Array,
  wy: Float64Array,
  wz: Float64Array,
});
export const Authority = defineComponent('Authority', { owner: Uint32Array });

/** What a side replicates of a moving body: pose, speeds, owner. */
export const POSE: readonly Replicated[] = [
  ...(['px', 'py', 'pz'] as const).map((axis) => ({
    field: Transform[axis],
    kind: 'f32' as const,
  })),
  ...(['qx', 'qy', 'qz', 'qw'] as const).map((axis) => ({
    field: Transform[axis],
    kind: 'snorm16' as const,
  })),
  ...(['vx', 'vy', 'vz'] as const).map((axis) => ({ field: Motion[axis], kind: 'f32' as const })),
];
export const OWNER: readonly Replicated[] = [{ field: Authority.owner, kind: 'u32' }];
