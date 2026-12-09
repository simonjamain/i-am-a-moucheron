// What the client draws in and with: the page, the renderer and its camera, the sound, the
// office and the purgatory in one scene, the shared effects and model makers, and the views of
// the client world's swarm and vehicles. Built once at start-up, before any mechanic.
import * as THREE from 'three/webgpu';
import { ACTOR_UNIT, INSECT_SCALE } from '../../common/scale.ts';
import { createRenderer } from '../../engine/render/renderer.ts';
import { createPrimitives } from '../../engine/render/primitives.ts';
import { createVehicleModels } from '../../catalog/client/vehicle-models.ts';
import { createInsectModels } from '../../catalog/client/insect-models.ts';
import { makeSwarmView } from '../../catalog/client/swarm-models.ts';
import { WALKERS, WalkerBatch } from '../../catalog/client/walker-batch.ts';
import { FLYERS, FlyerBatch } from '../../catalog/client/flyer-batch.ts';
import { prepareCreatureVat } from '../../mechanics/swarm/creature-batch.view.ts';
import { MIDGE_CREATURE } from '../../elements/creatures/midge/client/midge.view.ts';
import { MidgeBatch } from '../../elements/creatures/midge/client/midge-batch.view.ts';
import { makeHumanoid } from '../../mechanics/appearance/client/humanoid.view.ts';
import { makeBomb as makeBombModel } from '../../mechanics/heavy-gun/client/bomb.view.ts';
import { GameSound } from '../../mechanics/sound/client/game-sound.sound.ts';
import { RewardQueue } from '../../mechanics/bank/rewards.rules.ts';
import { HitEffects } from '../../mechanics/insect-hits/insect-hits.rules.ts';
import { BloodEffects } from '../../mechanics/insect-hits/blood-effects.view.ts';
import { InsectStatus } from '../../mechanics/insect-hits/insect-status.view.ts';
import { CombatEffects } from '../../mechanics/heavy-gun/client/combat-effects.view.ts';
import { CrashEffects } from '../../mechanics/durability/crash-effects.view.ts';
import { EngineSmoke } from '../../mechanics/durability/engine-smoke.view.ts';
import { AirRibbons } from '../../mechanics/flight/air-ribbons.view.ts';
import { ServiceZones } from '../../mechanics/supply-point/service-zones.view.ts';
import { TracerPool } from '../../mechanics/machine-gun/tracers.view.ts';
import {
  SelectionOutline,
  type PostHighlight,
} from '../../mechanics/seating/post-highlight.view.ts';
import { FleetView } from '../../mechanics/vehicle/client/fleet.view.ts';
import { equipGuns } from '../../mechanics/machine-gun/client/vehicle-guns.system.ts';
import { aircraftPose } from '../../mechanics/base/base.rules.ts';
import {
  installOfficeFog,
  applyOfficeFog,
  OFFICE_HAZE,
} from '../../world/office/office-fog.view.ts';
import {
  DEFAULT_LAYOUT_ID,
  setActiveLayout,
  isLayoutId,
} from '../../world/office/office-layouts.rules.ts';
import { createOffice } from '../../world/office/office.view.ts';
import { createPurgatoryScene } from '../../world/purgatory/client/purgatory-scene.view.ts';
import type { ClientState } from './client-state.ts';

/** What the stage reads and writes in the game's state. */
export type StageContext = Pick<
  ClientState,
  'office' | 'havok' | 'skyView' | 'me' | 'clientWorld' | 'observationCamera'
>;
export type Stage = Awaited<ReturnType<typeof createStage>>;

/** A page element by id; index.html holds every id the game asks for. */
const $ = <Element extends HTMLElement = HTMLElement>(id: string): Element =>
  document.getElementById(id) as Element;

export async function createStage(ctx: StageContext) {
  const canvas = $('view'),
    scene = new THREE.Scene();
  scene.background = new THREE.Color(OFFICE_HAZE);
  installOfficeFog(THREE);
  scene.fog = new THREE.FogExp2(OFFICE_HAZE, 0.018);
  applyOfficeFog(THREE, scene);
  // No visible audio controls: sound starts at the standard volume as soon as the browser
  // allows it (first user gesture).
  const sound = new GameSound({ volume: 0.55, muted: false });
  const rewardQueue = new RewardQueue(() => sound.play('dollar', camera.position, { ref: 100000 }));
  setInterval(() => rewardQueue.tick(performance.now()), 40);
  sound.followPage(document);
  const renderer = await createRenderer(THREE, canvas as HTMLCanvasElement);
  const postSelection = new SelectionOutline(THREE, renderer);
  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.00005, 40);
  camera.position.set(-1.65, 1.05, 2.6);
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    if (ctx.observationCamera) {
      ctx.observationCamera.aspect = camera.aspect;
      ctx.observationCamera.updateProjectionMatrix();
    }
    renderer.setSize(innerWidth, innerHeight);
  });

  const hitEffects = new HitEffects(THREE, scene, { scale: ACTOR_UNIT });
  const bloodEffects = new BloodEffects(THREE, scene);
  const insectStatus = new InsectStatus(THREE, scene, { scale: INSECT_SCALE });
  const combatEffects = new CombatEffects(THREE, scene);
  const crashEffects = new CrashEffects(THREE, scene, {
    sound: (kind, position) => sound.play(kind, position, { ref: 30 }),
    blast: (position) => combatEffects.blast(position),
  });
  const serviceZones = new ServiceZones(THREE, scene);
  const engineSmoke = new EngineSmoke(THREE, scene);
  // Ribbons of air over the wings of every plane, from the approach of the stall (docs/air-ribbons.md).
  const airRibbons = new AirRibbons(THREE, scene);
  const tracerPool = new TracerPool(THREE, scene, 256, {
    instanced: renderer.isWebGPURenderer === true,
  });

  const { material, box, cylinder, ball, textLabel, boxWithOwnMaterial } = createPrimitives(
    THREE,
    scene,
  );
  const vehicleModels = createVehicleModels(THREE, scene);
  const { insect } = createInsectModels(THREE, scene);
  const humanoid = (appearance?: unknown) => makeHumanoid(THREE, appearance);
  const makeBomb = () => makeBombModel(THREE, { ball, box });

  // The room's plan is fixed once it is created: `?plan=` or the last choice picks the one to
  // open; joining an existing room switches to that room's plan (applyLayout).
  const planParam = new URLSearchParams(location.search).get('plan');
  let storedPlan: string | null = null;
  try {
    storedPlan = localStorage.getItem('moucheron-plan');
  } catch {
    // Private browsing may disable localStorage entirely.
  }
  setActiveLayout(
    isLayoutId(planParam) ? planParam : isLayoutId(storedPlan) ? storedPlan : DEFAULT_LAYOUT_ID,
  );
  ctx.office = createOffice(THREE, scene, { box, cylinder });
  ctx.office.bakeShadows(renderer);
  // The office's and the purgatory's solids; swapped in place when the plan changes.
  const colliders = ctx.office.colliders;

  // The purgatory's decor: an administration on a cloud (docs/purgatory-scene.md). One world
  // (src/mechanics/walking/arena-frame.rules.ts): its place is part of the office's scene, drawn
  // when the camera is in Saint Pierre's sky (setSkyView), and its cloud and counter are solids
  // like the office's (aircraft land on the cloud, walkers stand on it).
  const purgatory = createPurgatoryScene(THREE, {
    box: boxWithOwnMaterial,
    shaders: !!renderer.isWebGPURenderer,
  });
  scene.add(purgatory.place);
  purgatory.place.visible = false;
  colliders.push(...purgatory.colliders);
  const officeLook = { background: scene.background, fog: scene.fog, fogNode: scene.fogNode };

  /** Swaps the drawn room and its colliders in place (shared arrays keep working). */
  function applyLayout(planId: string) {
    if (!isLayoutId(planId) || planId === ctx.office.layout.id) return;
    setActiveLayout(planId);
    ctx.office.dispose();
    ctx.office = createOffice(THREE, scene, { box, cylinder });
    ctx.office.bakeShadows(renderer);
    ctx.office.buildDecor(ctx.havok);
    colliders.splice(0, colliders.length, ...ctx.office.colliders, ...purgatory.colliders);
    ctx.office.root.visible = !ctx.skyView;
  }
  /** Shows Saint Pierre's sky (dead, or flying above the office) or the office. */
  function setSkyView(on: boolean) {
    if (on === ctx.skyView) return;
    ctx.skyView = on;
    purgatory.place.visible = on;
    ctx.office.root.visible = !on;
    for (const light of scene.children)
      if (light instanceof THREE.HemisphereLight || light instanceof THREE.DirectionalLight)
        light.visible = !on;
    scene.background = on ? purgatory.look.background : officeLook.background;
    scene.fog = on ? purgatory.look.fog : officeLook.fog;
    scene.fogNode = on ? purgatory.look.fogNode : officeLook.fogNode;
  }

  ctx.me = vehicleModels.fighter();
  ctx.me.scale.setScalar(ACTOR_UNIT);
  ctx.me.visible = false;
  ctx.me.position.fromArray(aircraftPose(0).p);

  // Animation textures are prepared before the main loop starts, one creature at a time:
  // awaiting microtasks alone would still freeze the loading screen.
  const webGpu = !!renderer.isWebGPURenderer;
  const midgeVat = webGpu ? await prepareCreatureVat(THREE, MIDGE_CREATURE) : null;
  const walkerVats: Record<string, Awaited<ReturnType<typeof prepareCreatureVat>>> = {};
  const flyerVats: Record<string, Awaited<ReturnType<typeof prepareCreatureVat>>> = {};
  if (webGpu) {
    for (const [type, walker] of Object.entries(WALKERS))
      walkerVats[type] = await prepareCreatureVat(THREE, walker.creature);
    for (const [type, flyer] of Object.entries(FLYERS))
      flyerVats[type] = await prepareCreatureVat(THREE, flyer.creature);
  }
  const midgeBatch = new MidgeBatch(THREE, scene, { enabled: webGpu, vat: midgeVat });
  const walkerBatch = new WalkerBatch(THREE, scene, { enabled: webGpu, vats: walkerVats });
  const flyerBatch = new FlyerBatch(THREE, scene, { enabled: webGpu, vats: flyerVats });
  // The swarm as entities of the client's world (src/mechanics/swarm/client/swarm.view.ts).
  const swarm = makeSwarmView(ctx.clientWorld, THREE, {
    scene,
    midgeBatch,
    walkerBatch,
    flyerBatch,
    insect,
  });

  // Outlines of the posts under the crosshair, by vehicle and post (src/mechanics/seating/seat-posts.rules.ts).
  const postHighlights = new Map<string, PostHighlight>();
  // The room's vehicles as entities of the client's world (src/mechanics/vehicle/client/fleet.view.ts).
  const fleet = new FleetView(
    ctx.clientWorld,
    THREE,
    (type) => (vehicleModels[type] ?? vehicleModels.fighter)(),
    (id, model) => {
      scene.remove(model);
      model.traverse((part) => {
        const mesh = part as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
        mesh.geometry?.dispose();
        mesh.material?.map?.dispose();
        mesh.material?.dispose?.();
      });
      airRibbons.forget(id);
      for (const key of [...postHighlights.keys()])
        if (key.startsWith(id + ':')) postHighlights.delete(key);
    },
    equipGuns,
  );

  // Shader programs are compiled the first time a material is drawn, which froze the game for
  // about 150 ms when the first shot appeared. Draw one of each fire effect (tracer batches,
  // impact, blood, muzzle flash, blast) in front of the camera, through the real render path,
  // while the loading screen still covers the canvas; then expire them. Nothing else is
  // touched: no sound, no network.
  function warmShaders() {
    if (!renderer.isWebGPURenderer) return;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion),
      at = camera.position.clone().addScaledVector(forward, 2);
    const tracers = [false, true].map((shell) => tracerPool.acquire(at, forward, '#ffffff', shell));
    tracerPool.flush();
    hitEffects.burst(at, camera);
    bloodEffects.burst(at);
    combatEffects.muzzle(at, forward);
    combatEffects.blast(at);
    renderer.render(scene, camera);
    for (const tracer of tracers) tracer?.userData.dispose();
    tracerPool.flush();
    hitEffects.update(10, camera);
    bloodEffects.update(10);
    combatEffects.update(10, camera);
  }

  return {
    $,
    THREE,
    canvas,
    scene,
    sound,
    rewardQueue,
    renderer,
    postSelection,
    camera,
    hitEffects,
    bloodEffects,
    insectStatus,
    combatEffects,
    crashEffects,
    serviceZones,
    engineSmoke,
    airRibbons,
    tracerPool,
    warmShaders,
    material,
    textLabel,
    vehicleModels,
    insect,
    humanoid,
    makeBomb,
    colliders,
    purgatory,
    applyLayout,
    setSkyView,
    midgeBatch,
    walkerBatch,
    flyerBatch,
    swarm,
    insects: swarm.models,
    postHighlights,
    fleet,
  };
}
