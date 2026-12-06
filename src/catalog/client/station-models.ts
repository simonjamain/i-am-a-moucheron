// The 3D model of every station kind (bought equipment, fixed AA guns, fortifications), set at
// the station's place and scale: shared by placed stations, placement ghosts and shop pictures.
import { MAP } from '../../common/scale.ts';
import { isFixedDca } from '../fixed-flak.ts';
import type { FixedDcaKind } from '../fixed-flak.ts';
import { isFortification } from '../fortifications.ts';
import type { FlakPlacement } from '../../mechanics/manned-gun/client/flak.view.ts';
import { makeLightFlakModel } from '../../elements/defenses/light-flak/client/light-flak.view.ts';
import { makeRapidFlakModel } from '../../elements/defenses/rapid-flak/client/rapid-flak.view.ts';
import { makeHeavyFlakModel } from '../../elements/defenses/heavy-flak/client/heavy-flak.view.ts';
import { makeAntitankStation } from '../../elements/defenses/antitank/client/antitank.view.ts';
import { makeBed } from '../../elements/equipment/bed/client/bed.view.ts';
import { makeServiceStation } from './service-stations.ts';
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
const FIXED_DCA_MODELS = {
  dca: makeLightFlakModel,
  dcaRapid: makeRapidFlakModel,
  dcaHeavy: makeHeavyFlakModel,
} satisfies Record<FixedDcaKind, (THREE: Three, placement: FlakPlacement) => THREE.Group>;
const equipmentModel = (kind: string): EquipmentModel =>
  (Object.hasOwn(EQUIPMENT_MODELS, kind) && EQUIPMENT_MODELS[kind]) || REFUEL_MODEL;

/** The model of `station`, at its place (not yet in a scene). */
export function stationModel(THREE: Three, station: PlacedStation): THREE.Group {
  if (isFixedDca(station.kind)) return FIXED_DCA_MODELS[station.kind](THREE, station);
  if (isFortification(station.kind)) return makeAntitankStation(THREE, station);
  const model = equipmentModel(station.kind).make(THREE);
  model.position.set(station.x, station.y, station.z);
  model.scale.setScalar(MAP.ratio);
  return model;
}

/** Whether the model of this station kind faces +Z (vehicles and guns face -Z). */
export const frontOnPlusZ = (kind: string): boolean =>
  Object.hasOwn(EQUIPMENT_MODELS, kind) && !!EQUIPMENT_MODELS[kind]?.frontOnPlusZ;
