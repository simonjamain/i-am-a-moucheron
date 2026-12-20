// What the client draws in and with: the page, the engine and its camera, the sound, the
// office and the purgatory in one scene, the shared effects and model makers, and the views of
// the client world's swarm and vehicles. Built once at start-up, before any mechanic.
import { ACTOR_UNIT, INSECT_SCALE } from '../../common/scale.ts';
import {
  createEngine,
  createScene,
  createViewCamera,
  drawFrame,
} from '../../engine/render/renderer.ts';
import { createPrimitives } from '../../engine/render/primitives.ts';
import { disposeModel, forwardOf } from '../../engine/render/scene-nodes.ts';
import { createVehicleModels } from '../../catalog/client/vehicle-models.ts';
import { VEHICLE_PROFILES, vehicleMagazines } from '../../catalog/vehicles.ts';
import { createInsectModels } from '../../catalog/client/insect-models.ts';
import { makeSwarmView } from '../../catalog/client/swarm-models.ts';
import { WALKERS, WalkerBatch } from '../../catalog/client/walker-batch.ts';
import { FLYERS, FlyerBatch } from '../../catalog/client/flyer-batch.ts';
import { prepareCreatureVat, type CreatureVat } from '../../mechanics/swarm/creature-batch.view.ts';
import { MIDGE_CREATURE } from '../../elements/creatures/midge/client/midge.view.ts';
import { MidgeBatch } from '../../elements/creatures/midge/client/midge-batch.view.ts';
import { makeHumanoid } from '../../mechanics/appearance/client/humanoid.view.ts';
import { makeBomb as makeBombModel } from '../../mechanics/heavy-gun/client/bomb.view.ts';
import { GameSound } from '../../mechanics/sound/client/game-sound.sound.ts';
import { RewardQueue } from '../../mechanics/bank/rewards.rules.ts';
import { HitEffects } from '../../mechanics/insect-hits/hit-effects.view.ts';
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
import { HeavyGun } from '../../mechanics/heavy-gun/heavy-gun.components.ts';
import { aircraftPose } from '../../mechanics/base/base.rules.ts';
import { installWorldFog, setFogStyle, OFFICE_HAZE } from '../../world/client/world-fog.view.ts';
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
  const canvas = $<HTMLCanvasElement>('view');
  const engine = createEngine(canvas);
  const scene = createScene(engine, OFFICE_HAZE);
  installWorldFog(scene);
  // No visible audio controls: sound starts at the standard volume as soon as the browser
  // allows it (first user gesture).
  const sound = new GameSound({ volume: 0.55, muted: false });
  const rewardQueue = new RewardQueue(() => sound.play('dollar', camera.position, { ref: 100000 }));
  setInterval(() => rewardQueue.tick(performance.now()), 40);
  sound.followPage(document);
  const postSelection = new SelectionOutline(scene);
  const camera = createViewCamera(scene, 'camera');
  camera.position.set(-1.65, 1.05, 2.6);
  scene.activeCamera = camera;
  addEventListener('resize', () => engine.resize());

  const hitEffects = new HitEffects(scene, camera, { scale: ACTOR_UNIT });
  const bloodEffects = new BloodEffects(scene);
  const insectStatus = new InsectStatus(scene, { scale: INSECT_SCALE });
  const combatEffects = new CombatEffects(scene);
  const crashEffects = new CrashEffects(scene, {
    sound: (kind, position) => sound.play(kind, position, { ref: 30 }),
    blast: (position) => combatEffects.blast(position),
  });
  const serviceZones = new ServiceZones(scene);
  const engineSmoke = new EngineSmoke(scene);
  // Ribbons of air over the wings of every plane, from the approach of the stall (docs/air-ribbons.md).
  const airRibbons = new AirRibbons(scene);
  const tracerPool = new TracerPool(scene, 256);

  const { material, box, cylinder, ball, textLabel, boxWithOwnMaterial } = createPrimitives(scene);
  const vehicleModels = createVehicleModels(scene);
  const { insect } = createInsectModels(scene);
  const humanoid = (appearance?: unknown) => makeHumanoid(scene, appearance);
  const makeBomb = () => makeBombModel(scene, { ball, box });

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
  ctx.office = createOffice(scene, { box, cylinder });
  // The office's and the purgatory's solids; swapped in place when the plan changes.
  const colliders = ctx.office.colliders;

  // The purgatory's decor: an administration on a cloud (docs/purgatory-scene.md). One world
  // (src/mechanics/walking/arena-frame.rules.ts): its place is part of the office's scene, drawn
  // when the camera is in Saint Pierre's sky (setSkyView), and its cloud and counter are solids
  // like the office's (aircraft land on the cloud, walkers stand on it).
  const purgatory = createPurgatoryScene(scene, { box: boxWithOwnMaterial });
  colliders.push(...purgatory.colliders);

  /** Swaps the drawn room and its colliders in place (shared arrays keep working). */
  function applyLayout(planId: string) {
    if (!isLayoutId(planId) || planId === ctx.office.layout.id) return;
    setActiveLayout(planId);
    ctx.office.dispose();
    ctx.office = createOffice(scene, { box, cylinder });
    ctx.office.buildDecor(ctx.havok);
    colliders.splice(0, colliders.length, ...ctx.office.colliders, ...purgatory.colliders);
    ctx.office.root.setEnabled(!ctx.skyView);
  }
  /** Shows Saint Pierre's sky (dead, or flying above the office) or the office. */
  function setSkyView(on: boolean) {
    if (on === ctx.skyView) return;
    ctx.skyView = on;
    ctx.office.root.setEnabled(!on);
    // The office's lights (sky, sun and lamps) one by one, then the purgatory's own.
    for (const light of scene.lights) light.setEnabled(!on);
    purgatory.setShown(on);
    setFogStyle(scene, on ? 'sky' : 'office');
  }

  ctx.me = vehicleModels.fighter();
  ctx.me.scaling.setAll(ACTOR_UNIT);
  ctx.me.setEnabled(false);
  ctx.me.position.fromArray(aircraftPose(0).p);

  // Animation textures are prepared before the main loop starts, one creature at a time:
  // awaiting microtasks alone would still freeze the loading screen.
  const midgeVat = await prepareCreatureVat(scene, MIDGE_CREATURE);
  const walkerVats: Record<string, CreatureVat> = {};
  const flyerVats: Record<string, CreatureVat> = {};
  for (const [type, walker] of Object.entries(WALKERS))
    walkerVats[type] = await prepareCreatureVat(scene, walker.creature);
  for (const [type, flyer] of Object.entries(FLYERS))
    flyerVats[type] = await prepareCreatureVat(scene, flyer.creature);
  const midgeBatch = new MidgeBatch(scene, { vat: midgeVat });
  const walkerBatch = new WalkerBatch(scene, { vats: walkerVats });
  const flyerBatch = new FlyerBatch(scene, { vats: flyerVats });
  // The swarm as entities of the client's world (src/mechanics/swarm/client/swarm.view.ts).
  const swarm = makeSwarmView(ctx.clientWorld, { midgeBatch, walkerBatch, flyerBatch, insect });

  // Outlines of the posts under the crosshair, by vehicle and post (src/mechanics/seating/seat-posts.rules.ts).
  const postHighlights = new Map<string, PostHighlight>();
  // The room's vehicles as entities of the client's world (src/mechanics/vehicle/client/fleet.view.ts).
  const fleet = new FleetView(
    ctx.clientWorld,
    (type) => (vehicleModels[type] ?? vehicleModels.fighter)(),
    (id, model) => {
      disposeModel(model);
      airRibbons.forget(id);
      for (const key of [...postHighlights.keys()])
        if (key.startsWith(id + ':')) postHighlights.delete(key);
    },
    (world, entity, type, model) => {
      const profile = VEHICLE_PROFILES[type];
      equipGuns(world, entity, profile.guns ?? {}, vehicleMagazines(type), model);
      // Set on every vehicle: a reused slot must not keep a former vehicle's muzzle.
      HeavyGun.set(entity, profile.heavyGun);
    },
  );

  // Shader programs are compiled the first time a material is drawn, which froze the game for
  // about 150 ms when the first shot appeared. Draw one of each fire effect (tracer batches,
  // impact, blood, muzzle flash, blast) in front of the camera, through the real render path,
  // while the loading screen still covers the canvas; then expire them. Nothing else is
  // touched: no sound, no network.
  function warmShaders() {
    const forward = forwardOf(camera),
      at = camera.position.add(forward.scale(2));
    const tracers = [false, true].map((shell) => tracerPool.acquire(at, forward, '#ffffff', shell));
    tracerPool.flush();
    hitEffects.burst(at);
    bloodEffects.burst(at);
    combatEffects.muzzle(at, forward);
    combatEffects.blast(at);
    scene.activeCamera = camera;
    drawFrame(engine, () => scene.render());
    for (const tracer of tracers) tracer?.metadata.dispose();
    tracerPool.flush();
    hitEffects.update(10);
    bloodEffects.update(10);
    combatEffects.update(10);
  }

  return {
    $,
    canvas,
    engine,
    scene,
    sound,
    rewardQueue,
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
