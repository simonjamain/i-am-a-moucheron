import { MODEL_DATA } from '../elements/vehicles/tank/tank.data.ts';

// The medium tank's running gear in the model, read from the rig parts made by
// scripts/split-vehicle-parts.mjs: six axles from the front, each with its left (-x) and right
// (+x) wheel. Shared by the physics (one ray and spring per axle and side) and the renderer
// (wheels that ride their springs, belts that follow them). Model units, forward is -z.
export const AXLE_PARTS: readonly (readonly [string, string])[] = [
  ['idler0', 'idler1'],
  ['roadWheel0', 'roadWheel1'],
  ['roadWheel2', 'roadWheel3'],
  ['roadWheel4', 'roadWheel5'],
  ['roadWheel6', 'roadWheel7'],
  ['sprocket0', 'sprocket1'],
];

export const partPivot = (name: string): [number, number, number] => {
  const part = MODEL_DATA.parts.find((candidate: { part: string }) => candidate.part === name);
  if (!part) throw Error('Missing tank part ' + name);
  return part.pivot as [number, number, number];
};

/** Pivots of the left and right wheel of each axle. */
export const AXLES = AXLE_PARTS.map(([left, right]) => [partPivot(left), partPivot(right)]);
/** z of each axle, front to back (the mean of its two wheels). */
export const AXLE_Z = AXLES.map(([left, right]) => (left[2] + right[2]) / 2);
/** Height of the lowest point of the belts: the ground, with the hull at its rest height. */
export const GROUND_Y = -0.8;
/** Distance of each track's wheels from the centre line. */
export const TRACK_HALF =
  AXLES.flat().reduce((sum, point) => sum + Math.abs(point[0]), 0) / (AXLES.length * 2);

/** Elevation pivot of the main gun, in the hull frame (model units); the barrel recoils from here. */
export const GUN_PIVOT = (() => {
  const node = MODEL_DATA.rig.find((entry: { name: string }) => entry.name === 'cannonGun');
  if (!node) throw Error('Missing tank node cannonGun');
  return node.pivot as [number, number, number];
})();
