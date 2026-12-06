// The vehicles' models, one maker per vehicle type: the models drawn in the game, in the shop's
// pictures and as placement ghosts. Each maker adds its model to the scene it was created for.
import type * as THREE from 'three/webgpu';
import type { VehicleType } from '../vehicles.ts';
import type { Three } from '../../common/types.ts';
import { makeBomberModel } from '../../elements/vehicles/bomber/client/bomber.view.ts';
import { makeCastorModel } from '../../elements/vehicles/castor/client/castor.view.ts';
import { makeFighterModel } from '../../elements/vehicles/fighter/client/fighter.view.ts';
import { makeFlakTruckModel } from '../../elements/vehicles/flak-truck/client/flak-truck.view.ts';
import { makeFlyingCastorModel } from '../../elements/vehicles/flying-castor/client/flying-castor.view.ts';
import { makeHelicopterModel } from '../../elements/vehicles/helicopter/client/helicopter.view.ts';
import { makeInterceptorModel } from '../../elements/vehicles/interceptor/client/interceptor.view.ts';
import { makeLightFighterModel } from '../../elements/vehicles/light-fighter/client/light-fighter.view.ts';
import { makeMediumBomberModel } from '../../elements/vehicles/medium-bomber/client/medium-bomber.view.ts';
import { makeSpitfireModel } from '../../elements/vehicles/spitfire/client/spitfire.view.ts';
import { makeTankModel } from '../../elements/vehicles/tank/client/tank.view.ts';

/** Makes one vehicle's model in a scene (the Meshy models carry their own livery). */
type ElementModelMaker = (THREE: Three, scene: THREE.Object3D) => THREE.Object3D;
const MODEL_MAKERS = {
  fighter: makeFighterModel,
  bomber: makeBomberModel,
  lightfighter: makeLightFighterModel,
  medbomber: makeMediumBomberModel,
  interceptor: makeInterceptorModel,
  spitfire: makeSpitfireModel,
  helicopter: makeHelicopterModel,
  flaktruck: makeFlakTruckModel,
  tank: makeTankModel,
  castor: makeCastorModel,
  flyingcastor: makeFlyingCastorModel,
} satisfies Record<VehicleType, ElementModelMaker>;

/** Makes one vehicle's model in the scene its makers were created for. */
export type VehicleModelMaker = () => THREE.Object3D;
export type VehicleModels = ReturnType<typeof createVehicleModels>;

export function createVehicleModels(THREE: Three, scene: THREE.Object3D) {
  const makers = {} as Record<VehicleType, VehicleModelMaker>;
  for (const type of Object.keys(MODEL_MAKERS) as VehicleType[])
    makers[type] = () => MODEL_MAKERS[type](THREE, scene);
  return makers;
}
