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
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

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
  make: (scene: Scene) => TransformNode;
  frontOnPlusZ?: true;
}
const REFUEL_MODEL: EquipmentModel = {
  make: (scene) => makeServiceStation(scene, 'refuel'),
  frontOnPlusZ: true,
};
const EQUIPMENT_MODELS: Readonly<Record<string, EquipmentModel | undefined>> = {
  bed: { make: makeBed },
  radar: { make: (scene) => makeServiceStation(scene, 'radar'), frontOnPlusZ: true },
  refuel: REFUEL_MODEL,
};
const FIXED_DCA_MODELS = {
  dca: makeLightFlakModel,
  dcaRapid: makeRapidFlakModel,
  dcaHeavy: makeHeavyFlakModel,
} satisfies Record<FixedDcaKind, (scene: Scene, placement: FlakPlacement) => TransformNode>;
const equipmentModel = (kind: string): EquipmentModel =>
  (Object.hasOwn(EQUIPMENT_MODELS, kind) && EQUIPMENT_MODELS[kind]) || REFUEL_MODEL;

/** The model of `station` in `scene`, at its place (at the scene's root). */
export function stationModel(scene: Scene, station: PlacedStation): TransformNode {
  if (isFixedDca(station.kind)) return FIXED_DCA_MODELS[station.kind](scene, station);
  if (isFortification(station.kind)) return makeAntitankStation(scene, station);
  const model = equipmentModel(station.kind).make(scene);
  model.position.set(station.x, station.y, station.z);
  model.scaling.setAll(MAP.ratio);
  return model;
}

/** Whether the model of this station kind faces +Z (vehicles and guns face -Z). */
export const frontOnPlusZ = (kind: string): boolean =>
  Object.hasOwn(EQUIPMENT_MODELS, kind) && !!EQUIPMENT_MODELS[kind]?.frontOnPlusZ;
