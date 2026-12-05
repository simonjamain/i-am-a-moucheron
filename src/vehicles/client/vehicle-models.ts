// The vehicles' models, one maker per vehicle type: the models drawn in the game, in the shop's
// pictures and as placement ghosts. Each maker adds its model to the scene it was created for.
import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';
import { buildMeshyRig, gunMount } from '../../engine/render/meshy-rig.ts';
import { rigWheels } from '../aircraft-wheels.ts';
import { MODEL_DATA as SPITFIRE } from './meshy-spitfire-data.ts';
import { MODEL_DATA as TANK } from '../meshy-tank-data.ts';
import { MODEL_DATA as FLAKTRUCK } from '../meshy-flaktruck-data.ts';
import { MODEL_DATA as STUKA } from './meshy-stuka-data.ts';
import { AXLE_PARTS } from '../tank-gear.ts';
import { prepareBelts, prepareSuspension } from '../track-suspension.ts';
import { makeH2 } from './h2-model.ts';
import { makeBiplane, makeBiplaneBomber } from './biplane-model.ts';
import { makeM1 } from './m1-model.ts';
import { makeB3 } from './b3-model.ts';
import { makeCastorMeshy } from './castor-model.ts';
import { makeFlyingCastorMeshy } from './flying-castor-model.ts';

/** Makes one vehicle's model (the Meshy models carry their own livery). */
export type VehicleModelMaker = () => THREE.Object3D;
export type VehicleModels = ReturnType<typeof createVehicleModels>;

export function createVehicleModels(THREE: Three, scene: THREE.Object3D) {
  function makePlane() {
    return makeBiplane(THREE, scene);
  }
  // Remodelled Spitfire: real propeller, wings and six wing-gun muzzles.
  function makeSpitfire() {
    const { root: model, nodes, anchors } = buildMeshyRig(THREE, SPITFIRE, 'spitfire');
    model.userData = {
      wing: nodes.wing,
      prop: nodes.prop,
      gunMeshes: [],
      pilotMuzzles: anchors.gun,
      muzzles: anchors.gun,
      vehicleType: 'spitfire',
      preserveTexture: true,
    };
    rigWheels(model, nodes, 'spitfire');
    scene.add(model);
    return model;
  }
  function makeBomber() {
    return makeBiplaneBomber(THREE, scene);
  }
  // The original light fighter and four-seat medium bomber (shop purchases).
  function makeLightFighter() {
    const model = makeM1(THREE, scene);
    model.userData.vehicleType = 'lightfighter';
    return model;
  }
  function makeMediumBomber() {
    return makeB3(THREE, scene);
  }
  // Remodelled Stuka: gull wings, propeller and two wing guns; its belly bomb
  // is part of the hull.
  function makeStuka() {
    const { root: model, nodes, anchors } = buildMeshyRig(THREE, STUKA, 'stuka');
    model.userData = {
      wing: nodes.wing,
      prop: nodes.prop,
      gunMeshes: [],
      pilotMuzzles: anchors.gun,
      muzzles: anchors.gun,
      vehicleType: 'interceptor',
      preserveTexture: true,
    };
    rigWheels(model, nodes, 'interceptor');
    scene.add(model);
    return model;
  }
  // Remodelled T3: turret with elevating gun and coaxial MG, roof MG on its
  // own pintle (carried by the turret), hull MG for the driver.
  function makeTank() {
    const { root: model, nodes, anchors } = buildMeshyRig(THREE, TANK, 'tank');
    const main = gunMount(nodes.cannon, nodes.cannonGun, anchors.muzzle[0], anchors.coax[0]);
    main.userData.barrel = nodes.cannonBarrel; // slides back when the gun fires
    const top = gunMount(nodes.top, nodes.topGun, anchors.topMuzzle[0]);
    // Running gear (parts of the rig): the road wheels, idlers and sprockets spin with their
    // track; the two belts are meshes of their own (the deformable tracks draw them).
    const gear = [
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((wheelIndex) => nodes['roadWheel' + wheelIndex]),
      ...[0, 1].map((wheelIndex) => nodes['idler' + wheelIndex]),
      ...[0, 1].map((wheelIndex) => nodes['sprocket' + wheelIndex]),
    ];
    for (const wheel of gear) {
      const geometry = (wheel.children.find((child) => (child as THREE.Mesh).isMesh) as THREE.Mesh)
        .geometry;
      geometry.computeBoundingBox();
      wheel.userData.radius = (geometry.boundingBox!.max.y - geometry.boundingBox!.min.y) / 2;
    }
    // Deformable tracks: own, finely cut belt geometry, and wheels that ride the terrain.
    const tracks = [nodes.trackL, nodes.trackR];
    prepareBelts(THREE, tracks);
    model.userData = {
      preserveTexture: true,
      runningGear: gear,
      tracks,
      suspension: prepareSuspension(nodes, AXLE_PARTS),
      turrets: [main, top],
      pilotMuzzles: anchors.hullGun,
      prop: new THREE.Object3D(),
      wing: new THREE.Object3D(),
    };
    scene.add(model);
    return model;
  }
  function makeCastor() {
    return makeCastorMeshy(THREE, scene);
  }
  function makeFlyingCastor() {
    return makeFlyingCastorMeshy(THREE, scene);
  }
  function makeHelicopter() {
    return makeH2(THREE, scene);
  }
  // Remodelled D2: truck towing an articulated trailer whose carriage yaws
  // and whose twin guns elevate; pivots match src/vehicles/vehicle-anchors.ts.
  function makeFlakTruck() {
    const { root: model, nodes, anchors } = buildMeshyRig(THREE, FLAKTRUCK, 'flaktruck');
    model.userData = {
      preserveTexture: true,
      turrets: [gunMount(nodes.cannon, nodes.cannonGun, anchors.muzzle[0])],
      trailer: nodes.trailer,
      // Wheels (parts of the rig): the tractor's six, steered and spun, and the trailer's four.
      truckWheels: [0, 1, 2, 3, 4, 5].map((wheelIndex) => nodes['wheel' + wheelIndex]),
      trailerWheels: [0, 1, 2, 3].map((wheelIndex) => nodes['trailerWheel' + wheelIndex]),
      prop: new THREE.Object3D(),
      wing: new THREE.Object3D(),
    };
    scene.add(model);
    return model;
  }
  return {
    fighter: makePlane,
    bomber: makeBomber,
    lightfighter: makeLightFighter,
    medbomber: makeMediumBomber,
    interceptor: makeStuka,
    spitfire: makeSpitfire,
    helicopter: makeHelicopter,
    flaktruck: makeFlakTruck,
    tank: makeTank,
    castor: makeCastor,
    flyingcastor: makeFlyingCastor,
  } satisfies Record<string, VehicleModelMaker>;
}
