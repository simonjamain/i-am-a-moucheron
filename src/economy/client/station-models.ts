// The 3D model of every station kind (bought equipment, fixed AA guns, fortifications), set at
// the station's place and scale: shared by placed stations, placement ghosts and shop pictures.
import { MAP } from '../../common/scale.ts';
import { isFixedDca } from '../../defenses/fixed-dca.ts';
import { isFortification } from '../../defenses/ground-fortifications.ts';
import { makeFixedDca } from '../../defenses/client/fixed-dca-model.ts';
import { makeFortificationStation } from '../../defenses/client/fortification-model.ts';
import { makeBed } from './bed-model.ts';
import { makeServiceStation } from './station-model.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';

/** Where a station stands. */
export interface PlacedStation {
  kind: string;
  x: number;
  y: number;
  z: number;
  angle?: number;
}
/** A bought installation's model, in its own units, and whether its front faces +Z. */
interface EquipmentModel {
  make: (THREE: Three) => THREE.Group;
  frontOnPlusZ?: true;
}
const REFUEL_MODEL: EquipmentModel = {
  make: (THREE) => makeServiceStation(THREE, 'refuel'),
  frontOnPlusZ: true,
};
const EQUIPMENT_MODELS: Readonly<Record<string, EquipmentModel | undefined>> = {
  bed: { make: makeBed },
  radar: { make: (THREE) => makeServiceStation(THREE, 'radar'), frontOnPlusZ: true },
  refuel: REFUEL_MODEL,
};
const equipmentModel = (kind: string): EquipmentModel =>
  (Object.hasOwn(EQUIPMENT_MODELS, kind) && EQUIPMENT_MODELS[kind]) || REFUEL_MODEL;

/** The model of `station`, at its place (not yet in a scene). */
export function stationModel(THREE: Three, station: PlacedStation): THREE.Group {
  if (isFixedDca(station.kind)) return makeFixedDca(THREE, { ...station, kind: station.kind });
  if (isFortification(station.kind)) return makeFortificationStation(THREE, station);
  const model = equipmentModel(station.kind).make(THREE);
  model.position.set(station.x, station.y, station.z);
  model.scale.setScalar(MAP.ratio);
  return model;
}

/** Whether the model of this station kind faces +Z (vehicles and guns face -Z). */
export const frontOnPlusZ = (kind: string): boolean =>
  Object.hasOwn(EQUIPMENT_MODELS, kind) && !!EQUIPMENT_MODELS[kind]?.frontOnPlusZ;
