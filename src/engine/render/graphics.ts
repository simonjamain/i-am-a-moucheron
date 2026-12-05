import { hitUserData } from '../../creatures/insect-hits.ts';
import { buildMeshyRig, gunMount } from './meshy-rig.ts';
import { rigWheels } from '../../vehicles/aircraft-wheels.ts';
import { MODEL_DATA as SPITFIRE } from '../../vehicles/client/meshy-spitfire-data.ts';
import { MODEL_DATA as TANK } from '../../vehicles/meshy-tank-data.ts';
import { MODEL_DATA as FLAKTRUCK } from '../../vehicles/meshy-flaktruck-data.ts';
import { MODEL_DATA as STUKA } from '../../vehicles/client/meshy-stuka-data.ts';
import { AXLE_PARTS } from '../../vehicles/tank-gear.ts';
import { prepareBelts, prepareSuspension } from '../../vehicles/track-suspension.ts';
import { makeH2 } from '../../vehicles/client/h2-model.ts';
import { makeBiplane, makeBiplaneBomber } from '../../vehicles/client/biplane-model.ts';
import { makeM1 } from '../../vehicles/client/m1-model.ts';
import { makeB3 } from '../../vehicles/client/b3-model.ts';
import { makeCastorMeshy } from '../../vehicles/client/castor-model.ts';
import { makeFlyingCastorMeshy } from '../../vehicles/client/flying-castor-model.ts';
import {
  createCharacter,
  CHARACTER_HEIGHT,
  LEGACY_HEIGHT,
} from '../../characters/client/character-model.ts';
import { createMidgeRig } from '../../creatures/client/midge-model.ts';
import { WALKERS, walkerStride } from '../../creatures/walker-batch.ts';
import { FLYERS } from '../../creatures/flyer-batch.ts';
import { TAU } from './rigged-creature.ts';
import type { CreatureRig } from './rigged-creature.ts';
import {
  FLYER_HIT_TOLERANCE,
  GROUND_LEGS,
  MIDGE_HIT_TOLERANCE,
  MIDGE_SPHERE_RADIUS,
} from '../../common/scale.ts';
import type * as THREE from 'three/webgpu';
import type { Three } from '../../common/types.ts';
import type { WalkerType } from '../../creatures/walker-batch.ts';
import type { FlyerType } from '../../creatures/flyer-batch.ts';

/** A colour accepted by `MeshStandardMaterial({ color })`. */
type Color = THREE.ColorRepresentation;
type Character = ReturnType<typeof createCharacter>;
/** The model factory every scene module receives (`createGraphics(T, scene)`). */
export type Graphics = ReturnType<typeof createGraphics>;

export function createGraphics(THREE: Three, scene: THREE.Object3D) {
  const materials = new Map<Color, THREE.MeshStandardMaterial>();
  function materialOf(color: Color): THREE.MeshStandardMaterial {
    if (!materials.has(color))
      materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.75 }));
    return materials.get(color)!;
  }
  function box(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    color: Color,
    parent: THREE.Object3D = scene,
  ) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), materialOf(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function cyl(
    x: number,
    y: number,
    z: number,
    topRadius: number,
    bottomRadius: number,
    height: number,
    color: Color,
    parent: THREE.Object3D = scene,
  ) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(topRadius, bottomRadius, height, 28),
      materialOf(color),
    );
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function ball(
    x: number,
    y: number,
    z: number,
    radius: number,
    color: Color,
    parent: THREE.Object3D = scene,
  ) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 8), materialOf(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function textLabel(text: string, color = '#d5ef73', scale = 12): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 128;
    const context = canvas.getContext('2d')!;
    context.font = 'bold 70px sans-serif';
    context.textAlign = 'center';
    context.fillStyle = color;
    context.fillText(text, 512, 90);
    const texture = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
    );
    sprite.scale.set(scale, scale / 8, 1);
    return sprite;
  }
  // `color` is kept for callers; the Meshy biplane carries its own livery.
  function makePlane(color?: Color) {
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
  function makeBomb() {
    const model = new THREE.Group();
    const body = ball(0, 0, 0, 0.35, '#3c4937', model);
    body.scale.set(1, 1, 2.6);
    const nose = ball(0, 0, -0.65, 0.25, '#536044', model);
    nose.scale.z = 1.3;
    box(0, 0, 0.73, 0.9, 0.045, 0.5, '#59664b', model);
    box(0, 0, 0.73, 0.045, 0.9, 0.5, '#59664b', model);
    model.userData.projectileSolid = false;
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
  // `color` is kept for callers; the Meshy H2 carries its own livery.
  function makeHelicopter(color?: Color) {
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

  function insect(type: string = 'midge'): THREE.Group {
    const model = new THREE.Group();
    model.userData.hitTolerance = type === 'midge' ? MIDGE_HIT_TOLERANCE : 1;
    if ((WALKERS as Record<string, unknown>)[type]) {
      // Rigged Meshy walkers (corpses, purgatory souls, non-WebGL fallback).
      // Living WebGL walkers are drawn by WalkerBatch; hits use the ellipsoid.
      const walker = WALKERS[type as WalkerType];
      const rig = walker.creature.createRig(THREE);
      rig.mesh.castShadow = true;
      model.add(rig.container);
      model.userData = {
        enemyType: type,
        wings: [],
        legs: [],
        hitParts: [],
        disposables: [rig.mesh.material],
        hitTolerance: 1,
        hitEllipsoid: [...walker.hit.radii],
        hitCentre: [...walker.hit.centre],
        walk: rig,
        // Purgatory souls: walk at their physical speed (world units per second).
        animate(deltaSeconds: number, { speed = 0 }: { speed?: number } = {}) {
          if (speed > 1e-6)
            rig.pose(
              rig.phase + (speed * deltaSeconds) / walkerStride(type as WalkerType, model.scale.x),
            );
        },
      };
      scene.add(model);
      return model;
    }
    if ((FLYERS as Record<string, unknown>)[type]) {
      // Rigged Meshy flyers (corpses, purgatory souls, non-WebGL fallback).
      // Living WebGL flyers are drawn by FlyerBatch; hits use the ellipsoid.
      const flyer = FLYERS[type as FlyerType];
      const rig: CreatureRig & { animate?: (ms: number, phase?: number) => CreatureRig } =
        flyer.creature.createRig(THREE);
      rig.mesh.castShadow = true;
      // Flight cycle at time `ms` for a flyer whose roster phase is in radians.
      rig.animate = (ms: number, phase = 0) =>
        rig.pose(ms / 1000 / flyer.flight.loop + phase / TAU);
      model.add(rig.container);
      model.userData = {
        enemyType: type,
        wings: [],
        legs: [],
        hitParts: [],
        disposables: [rig.mesh.material],
        hitTolerance: FLYER_HIT_TOLERANCE,
        ...hitUserData(flyer.hit),
        flight: rig,
        // Purgatory souls keep beating their wings.
        animate(deltaSeconds: number) {
          rig.pose(rig.phase + deltaSeconds / flyer.flight.loop);
        },
      };
      scene.add(model);
      return model;
    }
    if (type === 'midge') {
      // Rigged Meshy midge (corpses, non-WebGL fallback). Living WebGL midges
      // are drawn by MidgeBatch; hits use the sphere, not the mesh.
      const rig = createMidgeRig(THREE);
      rig.mesh.castShadow = true;
      model.add(rig.container);
      model.userData = {
        wings: [],
        legs: [],
        hitParts: [],
        disposables: [rig.mesh.material],
        hitTolerance: MIDGE_HIT_TOLERANCE,
        sphereRadius: MIDGE_SPHERE_RADIUS,
        flight: rig,
      };
      scene.add(model);
      return model;
    }
    if (type === 'ant' || type === 'roach') {
      const shell = ball(
        0,
        0,
        0,
        type === 'roach' ? 0.55 : 0.35,
        type === 'roach' ? '#ba8850' : '#c5843b',
        model,
      );
      shell.scale.set(0.7, 0.45, 1.3);
      const head = ball(0, 0, -0.55, 0.25, '#e0bc72', model),
        legs: THREE.Mesh[] = [];
      if (type === 'ant') ball(0, 0, 0.5, 0.3, '#d59b4d', model);
      for (const side of [-1, 1])
        for (let legIndex = 0; legIndex < 3; legIndex++) {
          const leg = box(
            side * 0.45,
            GROUND_LEGS.y,
            (legIndex - 1) * 0.3,
            GROUND_LEGS.length,
            GROUND_LEGS.thickness,
            0.045,
            '#382c23',
            model,
          );
          leg.rotation.z = side * GROUND_LEGS.tilt;
          legs.push(leg);
        }
      for (const x of [-0.12, 0.12]) {
        const antenna = box(x, 0.06, -0.87, 0.025, 0.025, 0.5, '#49362b', model);
        antenna.rotation.y = x * 3;
      }
      model.userData = {
        wings: [],
        legs,
        hitParts: [shell, head],
        disposables: [],
        hitTolerance: 1,
      };
      scene.add(model);
      return model;
    }
    const body = ball(0, 0, 0, 0.5, '#393e2b', model);
    body.scale.set(0.7, 0.7, 1.4);
    const head = ball(
      0,
      0.18,
      -0.55,
      0.3,
      (
        {
          midge: '#c6b96e',
        } as Record<string, string>
      )[type],
      model,
    );
    const wingMaterial = new THREE.MeshStandardMaterial({
      color: '#edf2d5',
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    const wings: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), wingMaterial);
      wing.scale.set(1, 0.025, 0.45);
      wing.position.set(side * 0.8, 0.15, 0);
      model.add(wing);
      wings.push(wing);
    }
    model.userData.disposables = [wingMaterial];
    model.userData.wings = wings;
    model.userData.hitParts = [body, head, ...wings];
    if (type === 'midge') model.userData.sphereRadius = MIDGE_SPHERE_RADIUS;
    scene.add(model);
    return model;
  }
  function pm(
    parent: THREE.Object3D,
    width: number,
    height: number,
    depth: number,
    color: Color,
    x = 0,
    y = 0,
    z = 0,
  ) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, depth),
      new THREE.MeshStandardMaterial({ color, roughness: 0.8 }),
    );
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  // Issue #111: players use the Meshy/Mixamo character, the same model and
  // animations everywhere (office, purgatory, turret seat). Nobody carries a weapon.
  // `appearance`: id from character-appearances.ts (default if unknown or not
  // loaded yet). userData.setAppearance(id) swaps the model in place, keeping
  // everything attached to the group.
  // The second argument is no longer used (it chose the former blocky Saint Pierre).
  function humanoid(color?: Color, _unused = false, appearance?: unknown): THREE.Group {
    const model = new THREE.Group();
    let character: Character;
    function wear(id: unknown) {
      if (character) model.remove(character.container);
      character = createCharacter(THREE, id);
      character.container.scale.setScalar(LEGACY_HEIGHT / CHARACTER_HEIGHT);
      model.add(character.container);
      model.userData.character = character;
      model.userData.appearance = character.appearance;
    }
    model.userData = {
      setAppearance(id: unknown) {
        if (id !== character.appearance) wear(id);
      },
      // state: { speed, seated, falling, parachute }
      animate(deltaSeconds: number, state: Parameters<Character['update']>[1] = {}) {
        character.update(deltaSeconds, state);
      },
    };
    wear(appearance);
    return model;
  }
  return {
    mat: materialOf,
    box,
    cyl,
    ball,
    textLabel,
    makePlane,
    makeSpitfire,
    makeBomber,
    makeLightFighter,
    makeMediumBomber,
    makeStuka,
    makeBomb,
    makeTank,
    makeFlakTruck,
    makeCastor,
    makeFlyingCastor,
    makeHelicopter,
    insect,
    humanoid,
    pm,
  };
}
