<<<<<<< HEAD:src/app/client/client.js
import { prepareCreatureVat } from '../../creatures/creature-batch.ts';
import { MIDGE } from '../../creatures/client/midge-model.ts';
import { WALKERS } from '../../creatures/walker-batch.ts';
import { FLYERS, FlyerBatch } from '../../creatures/flyer-batch.ts';
import { SolidQuery } from '../../engine/physics/solid-query.ts';
import { WalkerWorld } from '../../engine/physics/walker-world.ts';
import {
  makeServiceStation,
  animateRadar,
  makeInstallationCollider,
} from '../../economy/client/station-model.ts';
import {
  ReloadHUD,
  seatReloads,
  heavyReadyAt,
  heavyLane,
  reloadProgress,
} from '../../combat/client/reload-hud.ts';
import { makeBed } from '../../economy/client/bed-model.ts';
import { installOfficeFog, applyOfficeFog, OFFICE_HAZE } from '../../office/office-fog.ts';
import { makeFortificationStation } from '../../defenses/client/fortification-model.ts';
import { hullGunDirection } from '../../vehicles/hull-gun.ts';
import { placementFacing } from '../../defenses/placement-aim.ts';
import { placementAim, reachClampedPlacement } from '../../defenses/placement-aim.ts';
import { WaveCouncilUI } from '../../waves/client/wave-council-ui.ts';
import { WaveForecastScene, speciesSymbols } from '../../waves/wave-forecast-scene.ts';
import { GroundDefenseUI } from '../../defenses/client/ground-defense-ui.ts';
import { GroundMotionTrack } from '../../creatures/ground-motion.ts';
import { LabUI } from './lab-ui.ts';
import { DebugTools } from './debug-tools.ts';
import { SENTRY, upgradeInReach } from '../../defenses/ground-sentry.ts';
import { mountChangelog } from './changelog.ts';
import { deliveryHeightAt } from '../../economy/delivery.ts';
import { reserveAlerts, missileStatus, ArrivalSignals } from '../../economy/reserve-feedback.ts';
import { controlHints, cursorStats, cursorAmmoText } from './live-hud.ts';
import { GunSalvos } from '../../combat/salvos.ts';
import { nextPilotMuzzle, nearestWeaponMuzzle } from '../../combat/muzzle.ts';
import { advanceAutomaticFire } from '../../combat/salvos.ts';
import { ammoCapacity } from '../../economy/logistics.ts';
import {
  FIXED_DCA,
  RAPID_DCA_DAMAGE,
  heavyDcaMuzzle,
  isFixedDca,
} from '../../defenses/fixed-dca.ts';
import { makeFixedDca, positionHeavyFlakSight } from '../../defenses/client/fixed-dca-model.ts';
import { FORTIFICATIONS, isFortification } from '../../defenses/ground-fortifications.ts';
import { HOWITZER } from '../../defenses/client/howitzer-model.ts';
import { TracerPool, TRACER_COLOR } from '../../combat/tracers.ts';
import { PurchaseUI } from '../../economy/client/purchase-ui.ts';
import { purchaseCount } from '../../economy/equipment.ts';
import { HELI, stepHeliAim, stepHelicopter } from '../../vehicles/helicopter.ts';
import { HeliRig, HELI_TYPES } from '../../vehicles/heli-physics.ts';
import { RenderInterpolation } from '../../engine/net/render-interpolation.ts';
import { PoseSmoother } from '../../engine/net/pose-smoother.ts';
import { clampProximity, MOBILE_FUSE } from '../../vehicles/mobile-flak.ts';
import { ballisticMarks } from '../../combat/tank-reticle.ts';
import { InteractionTiming } from '../../common/interaction-timing.ts';
import { BedUI } from '../../economy/client/bed-ui.ts';
import { VipPassUI } from '../../purgatory/client/vip-pass-ui.ts';
import { UpgradeUI } from '../../defenses/client/upgrade-ui.ts';
import { bedAccess } from '../../economy/beds.ts';
import { tankSight } from '../../vehicles/tank-view.ts';
import { applyGunRecoil, recoilAmount } from '../../vehicles/tank-recoil.ts';
import { followMoving } from '../../player/camera-follow.ts';
import { clearEye } from '../../player/camera-clearance.ts';
import { exitSpot } from '../../player/exit-spot.ts';
import {
  shoulderCamera,
  GROUND_VIEW_DISTANCE,
  GROUND_VIEW_PITCH,
} from '../../player/personal-aim.ts';
import { BankUI } from '../../economy/client/bank-ui.ts';
import { ContextHUD, equipmentHUD } from './hud.ts';
import { paintVehicle, updateInscriptions } from '../../vehicles/client/vehicle-livery.ts';
import { AircraftFire } from '../../combat/aircraft-fire.ts';
import { inRadarCoverage } from '../../economy/logistics.ts';
import { InsectStatus, insectScale } from '../../creatures/insect-status.ts';
import { BloodEffects } from '../../creatures/blood-effects.ts';
import { CONTRACTS, ContractBook, contractKey } from '../../economy/client/contracts.ts';
import { stamp } from '../../economy/client/paper-form.ts';
import { RewardQueue } from '../../economy/rewards.ts';
=======
import { prepareCreatureVat } from './creature-batch.ts';
import { MIDGE } from './midge-model.ts';
import { WALKERS } from './walker-batch.ts';
import { FLYERS, FlyerBatch } from './flyer-batch.ts';
import { SolidQuery } from './solid-query.ts';
import { WalkerWorld } from './walker-world.ts';
import { makeServiceStation, animateRadar, makeInstallationCollider } from './station-model.ts';
import { ReloadHUD, seatReloads, heavyReadyAt, heavyLane, reloadProgress } from './reload-hud.ts';
import { makeBed } from './bed-model.ts';
import { installOfficeFog, applyOfficeFog, OFFICE_HAZE } from './office-fog.ts';
import { makeFortificationStation } from './fortification-model.ts';
import { hullGunDirection } from './hull-gun.ts';
import { placementFacing } from './placement-aim.ts';
import { placementAim, reachClampedPlacement } from './placement-aim.ts';
import { WaveCouncilUI } from './wave-council-ui.ts';
import { WaveForecastScene, speciesSymbols } from './wave-forecast-scene.ts';
import { GroundDefenseUI } from './ground-defense-ui.ts';
import { GroundMotionTrack } from './ground-motion.ts';
import { LabUI } from './lab-ui.ts';
import { DebugTools } from './debug-tools.ts';
import { SENTRY, upgradeInReach } from './ground-sentry.ts';
import { mountChangelog } from './changelog.ts';
import { deliveryHeightAt } from './delivery.ts';
import { reserveAlerts, missileStatus, ArrivalSignals } from './reserve-feedback.ts';
import { controlHints, cursorStats, cursorAmmoText } from './live-hud.ts';
import { GunSalvos } from './salvos.ts';
import { nextPilotMuzzle, nearestWeaponMuzzle } from './muzzle.ts';
import { advanceAutomaticFire } from './salvos.ts';
import { ammoCapacity } from './logistics.ts';
import { FIXED_DCA, RAPID_DCA_DAMAGE, heavyDcaMuzzle, isFixedDca } from './fixed-dca.ts';
import { makeFixedDca, positionHeavyFlakSight } from './fixed-dca-model.ts';
import { FORTIFICATIONS, isFortification } from './ground-fortifications.ts';
import { HOWITZER } from './howitzer-model.ts';
import { TracerPool, TRACER_COLOR } from './tracers.ts';
import { PurchaseUI } from './purchase-ui.ts';
import { purchaseCount } from './equipment.ts';
import { HELI, stepHeliAim, stepHelicopter } from './helicopter.ts';
import { HeliRig, HELI_TYPES } from './heli-physics.ts';
import { RenderInterpolation } from './render-interpolation.ts';
import { PoseSmoother } from './pose-smoother.ts';
import { clampProximity, MOBILE_FUSE } from './mobile-flak.ts';
import { ballisticMarks } from './tank-reticle.ts';
import { InteractionTiming } from './interaction-timing.ts';
import { BedUI } from './bed-ui.ts';
import { VipPassUI } from './vip-pass-ui.ts';
import { UpgradeUI } from './upgrade-ui.ts';
import { bedAccess } from './beds.ts';
import { tankSight } from './tank-view.ts';
import { applyGunRecoil, recoilAmount } from './tank-recoil.ts';
import { followMoving } from './camera-follow.ts';
import { clearEye } from './camera-clearance.ts';
import { exitSpot } from './exit-spot.ts';
import { shoulderCamera, GROUND_VIEW_DISTANCE, GROUND_VIEW_PITCH } from './personal-aim.ts';
import { BankUI } from './bank-ui.ts';
import { ContextHUD, equipmentHUD } from './hud.ts';
import { paintVehicle, updateInscriptions } from './vehicle-livery.ts';
import { AircraftFire } from './aircraft-fire.ts';
import { inRadarCoverage } from './logistics.ts';
import { InsectStatus, insectScale } from './insect-status.ts';
import { BloodEffects } from './blood-effects.ts';
import { CONTRACTS, ContractBook, contractKey } from './contracts.ts';
import { stamp } from './paper-form.ts';
import { RewardQueue } from './rewards.ts';
>>>>>>> origin/main:src/client.js
import {
  SHOP,
  shopPrice,
  supportedPlacement,
  PLACEMENT_REACH,
  PLACEMENT_PREVIEW_FRACTION,
<<<<<<< HEAD:src/app/client/client.js
} from '../../economy/equipment.ts';
import { stepBallisticVelocity, toggleParachute } from '../../combat/ballistics.ts';
import { jumpWalker } from '../../engine/physics/field-physics.ts';
import { PURGATORY_FRAME, arenaWorld } from '../../office/arena-frame.ts';
import { inSky, outOfFlight, passageWhiteness, skyPassage } from '../../office/sky-passage.ts';
import { SkyTargets } from '../../combat/sky-targets.ts';
import { makeTracer, updateTracer } from '../../combat/tracers.ts';
import { wavePlan, swarmFrame, entryStatus, ENEMY_TYPES } from '../../waves/waves.ts';
=======
} from './equipment.ts';
import { stepBallisticVelocity, toggleParachute } from './ballistics.ts';
import { jumpWalker } from './field-physics.ts';
import { PURGATORY_FRAME, arenaWorld } from './arena-frame.ts';
import { inSky, outOfFlight, passageWhiteness, skyPassage } from './sky-passage.ts';
import { SkyTargets } from './sky-targets.ts';
import { makeTracer, updateTracer } from './tracers.ts';
import { wavePlan, swarmFrame, entryStatus, ENEMY_TYPES } from './waves.ts';
>>>>>>> origin/main:src/client.js
import {
  MAP,
  ACTOR_UNIT,
  INSECT_SCALE,
  REFERENCE,
  FLAK,
  WALK_WORLDS,
  humanoidScale,
  walkSpeed,
<<<<<<< HEAD:src/app/client/client.js
} from '../../common/scale.ts';
=======
} from './scale.ts';
>>>>>>> origin/main:src/client.js
import {
  VEHICLES,
  SEAT_NAMES,
  vehiclePad,
  vehicleAccess,
  pilotFireInterval,
  isRotorcraft,
  isBomber,
  isPassengerSeat,
  vehicleMaxHP,
  vehicleUnit,
<<<<<<< HEAD:src/app/client/client.js
} from '../../vehicles/fleet.ts';
import { headingOf, airdropSurface, AIR_VIEW_HEIGHT, zoomAirView } from '../../economy/airdrop.ts';
=======
} from './fleet.ts';
import { headingOf, airdropSurface, AIR_VIEW_HEIGHT, zoomAirView } from './airdrop.ts';
>>>>>>> origin/main:src/client.js
import {
  spreadDirection,
  fuseRange,
  blastDamage,
  shellImpact,
  diveIntensity,
  CombatEffects,
<<<<<<< HEAD:src/app/client/client.js
} from '../../combat/combat.ts';
import { OFFICE_LAYOUT, ROOM_SCALE } from '../../office/layout.ts';
=======
} from './combat.ts';
import { OFFICE_LAYOUT, ROOM_SCALE } from './layout.ts';
>>>>>>> origin/main:src/client.js
import {
  LAYOUTS,
  DEFAULT_LAYOUT_ID,
  activeLayout,
  setActiveLayout,
  isLayoutId,
  layoutThumbnail,
<<<<<<< HEAD:src/app/client/client.js
} from '../../office/layouts.ts';
=======
} from './layouts.ts';
>>>>>>> origin/main:src/client.js
import {
  aimGun,
  gunnerView,
  BULLET_SPEED,
  stationAccess,
  stationExit,
  resolveLanding,
  stepWalker,
  GEAR_HEIGHT,
<<<<<<< HEAD:src/app/client/client.js
} from '../../office/sortie.ts';
import { nearestSolidHit, solidTarget, HitEffects } from '../../creatures/insect-hits.ts';
import { InsectHitboxes } from '../../creatures/insect-hitboxes.ts';
=======
} from './sortie.ts';
import { nearestSolidHit, solidTarget, HitEffects } from './insect-hits.ts';
import { InsectHitboxes } from './insect-hitboxes.ts';
>>>>>>> origin/main:src/client.js
import {
  ControlFocus,
  airplaneSteering,
  equipmentExitAction,
  gameKey,
  flightInput,
  lookDelta,
  lookScale,
<<<<<<< HEAD:src/app/client/client.js
} from '../../common/control-focus.ts';
import { createRenderer } from '../../engine/render/renderer.ts';
import { SEAT_POSTS, aimPost, pickPost, freeSeat } from '../../vehicles/seat-posts.ts';
import {
  PostHighlight,
  SelectionOutline,
  SIGNAL_COLOR,
  TAKEN_COLOR,
} from '../../vehicles/post-highlight.ts';
import { renderInfo } from '../../engine/render/render-info.ts';
import { createGraphics } from '../../engine/render/graphics.ts';
import {
  availableAppearance,
  turnToward,
  loadCharacter,
} from '../../characters/client/character-model.ts';
import { createAppearancePicker } from '../../characters/client/appearance-picker.ts';
import { createFpsCounter } from '../../engine/render/fps-counter.ts';
import { MidgeBatch } from '../../creatures/midge-batch.ts';
import { WalkerBatch } from '../../creatures/walker-batch.ts';
import { createOffice } from '../../office/office.ts';
=======
} from './control-focus.ts';
import { createRenderer } from './renderer.ts';
import { SEAT_POSTS, aimPost, pickPost, freeSeat } from './seat-posts.ts';
import { PostHighlight, SelectionOutline, SIGNAL_COLOR, TAKEN_COLOR } from './post-highlight.ts';
import { renderInfo } from './render-info.ts';
import { createGraphics } from './graphics.ts';
import { availableAppearance, turnToward, loadCharacter } from './character-model.ts';
import { createAppearancePicker } from './appearance-picker.ts';
import { createFpsCounter } from './fps-counter.ts';
import { MidgeBatch } from './midge-batch.ts';
import { WalkerBatch } from './walker-batch.ts';
import { createOffice } from './office.ts';
>>>>>>> origin/main:src/client.js
import {
  aircraftBay,
  baseBody,
  baseWorld,
  baseAccess,
  advanceBase,
  aircraftPose,
  footstepsAudible,
<<<<<<< HEAD:src/app/client/client.js
} from '../../office/base.ts';
import { GameSound } from '../../sound/client/game-sound.ts';
import { swarmAudioGroups } from '../../sound/client/swarm.ts';
import { bodyMotion, mergeOwnedArena } from '../../office/walk-arena.ts';
=======
} from './base.ts';
import { GameSound } from './game-audio/game-sound.ts';
import { swarmAudioGroups } from './game-audio/swarm.ts';
import { bodyMotion, mergeOwnedArena } from './walk-arena.ts';
>>>>>>> origin/main:src/client.js
import {
  advancePurgatory,
  expandQueue,
  clipboardWindow,
  isStaff,
  STAFF_HP,
  STAFF_ROLES,
  deskOccupant,
  nearVipGuard,
  saintWindowX,
  QUEUE_SPACING,
<<<<<<< HEAD:src/app/client/client.js
} from '../../purgatory/purgatory-queue.ts';
import { createPurgatoryScene } from '../../purgatory/client/purgatory-scene.ts';
=======
} from './purgatory-queue.ts';
import { createPurgatoryScene } from './purgatory-scene.ts';
>>>>>>> origin/main:src/client.js
import {
  flightClickAction,
  rotateMouseAim,
  mouseFlightControls,
  mouseCameraRotation,
<<<<<<< HEAD:src/app/client/client.js
} from '../../vehicles/mouse-flight.ts';
import { PeerMotion, MotionTrack } from '../../engine/net/network.ts';
import { UdpClient } from '../../engine/net/udp-client.ts';
import { WsClient } from '../../engine/net/ws-client.ts';
import { ServerClock } from '../../engine/net/server-clock.ts';
import { stepHeavy, heavyImpact } from '../../combat/heavy-sim.ts';
import { PROJECTILES } from '../../combat/projectiles.ts';
import { bounce } from '../../combat/ricochet.ts';
import { RemoteRounds } from '../../combat/remote-rounds.ts';
import { vehicleMaterial, insectMaterial } from '../../engine/render/materials.ts';
import { createOrdnance, integrateOrdnance } from '../../combat/ordnance.ts';
import { howitzerMuzzle } from '../../defenses/howitzer-geometry.ts';
import { RECONNECT_AFTER_MS, RECONNECT_WINDOW_MS } from '../../engine/net/udp-protocol.ts';
import {
  HoldZoom,
  advanceFuse,
  contextKey,
  rangeReadout,
} from '../../combat/equipment-controls.ts';
import { formatDistance, formatSpeed } from '../../common/units.ts';
=======
} from './mouse-flight.ts';
import { PeerMotion, MotionTrack } from './network.ts';
import { UdpClient } from './udp-client.ts';
import { WsClient } from './ws-client.ts';
import { ServerClock } from './server-clock.ts';
import { stepHeavy, heavyImpact } from './heavy-sim.ts';
import { PROJECTILES } from './projectiles.ts';
import { bounce } from './ricochet.ts';
import { RemoteRounds } from './remote-rounds.ts';
import { vehicleMaterial, insectMaterial } from './materials.ts';
import { createOrdnance, integrateOrdnance } from './ordnance.ts';
import { howitzerMuzzle } from './howitzer-geometry.ts';
import { RECONNECT_AFTER_MS, RECONNECT_WINDOW_MS } from './udp-protocol.ts';
import { HoldZoom, advanceFuse, contextKey, rangeReadout } from './equipment-controls.ts';
import { formatDistance, formatSpeed } from './units.ts';
>>>>>>> origin/main:src/client.js
import {
  CASTOR_GUN_DAMAGE,
  HEAVY,
  TANK_GUN_MAX_PITCH,
  TANK_MG,
  availableShell,
  heavyInterval,
<<<<<<< HEAD:src/app/client/client.js
} from '../../combat/armament.ts';
import { loadRapier } from '../../engine/physics/physics-world.ts';
import { CastorRig } from '../../vehicles/castor-physics.ts';
import { TankRig } from '../../vehicles/tank-physics.ts';
import {
  PlaneRig,
  PLANE_CRASH_IMPACT,
  PLANE_TYPES,
  planeSpec,
} from '../../vehicles/plane-physics.ts';
import { parkedCompression, poseWheels } from '../../vehicles/aircraft-wheels.ts';
import { PhysicsOverlay } from '../../engine/physics/physics-debug.ts';
import { updateSuspension } from '../../vehicles/track-suspension.ts';
import { TRACK_HALF } from '../../vehicles/tank-gear.ts';
=======
} from './armament.ts';
import { loadRapier } from './physics-world.ts';
import { CastorRig } from './castor-physics.ts';
import { TankRig } from './tank-physics.ts';
import { PlaneRig, PLANE_CRASH_IMPACT, PLANE_TYPES, planeSpec } from './plane-physics.ts';
import { parkedCompression, poseWheels } from './aircraft-wheels.ts';
import { PhysicsOverlay } from './physics-debug.ts';
import { updateSuspension } from './track-suspension.ts';
import { TRACK_HALF } from './tank-gear.ts';
>>>>>>> origin/main:src/client.js
import {
  PIVOT_MODEL_Z as TRUCK_STEER_PIVOT,
  WHEELBASE_MODEL as TRUCK_WHEELBASE,
  TRAILER_WHEEL_MODEL_RADIUS as TRAILER_WHEEL_RADIUS,
  TruckRig,
  WHEEL_MODEL_RADIUS as TRUCK_WHEEL_RADIUS,
<<<<<<< HEAD:src/app/client/client.js
} from '../../vehicles/truck-physics.ts';
=======
} from './truck-physics.ts';
>>>>>>> origin/main:src/client.js
import {
  animateCastorWheels,
  animateDrivenWheels,
  animateRollingWheels,
  animateTrackedWheels,
  trackGroundMotion,
<<<<<<< HEAD:src/app/client/client.js
} from '../../vehicles/castor-wheels.ts';
import { ServiceZones, serviceZoneList } from '../../economy/service-zones.ts';
import { EngineSmoke, damageRatio } from '../../vehicles/engine-smoke.ts';
import { AirRibbons } from '../../vehicles/air-ribbons.ts';
import { shopColumns } from '../../economy/shop-catalog.ts';
import { ShopThumbnails } from '../../economy/client/shop-thumbs.ts';
=======
} from './castor-wheels.ts';
import { ServiceZones, serviceZoneList } from './service-zones.ts';
import { EngineSmoke, damageRatio } from './engine-smoke.ts';
import { AirRibbons } from './air-ribbons.ts';
import { shopColumns } from './shop-catalog.ts';
import { ShopThumbnails } from './shop-thumbs.ts';
>>>>>>> origin/main:src/client.js
import {
  moveTopCursor,
  resetTopCursor,
  topViewGroundPoint,
  topViewPose,
  TOP_VIEW_HEIGHT,
  zoomTopView,
  topViewRay,
<<<<<<< HEAD:src/app/client/client.js
} from '../../vehicles/castor-top-view.ts';
import { CrashEffects } from '../../vehicles/crash-effects.ts';
import { MissileExhaust } from '../../combat/missile-exhaust.ts';
import * as T from 'three/webgpu';
import { stepFlight, ROLLING_FRICTION, LIFTOFF_SPEED } from '../../vehicles/flight.ts';
import { loadFlightTuning } from '../../vehicles/flight-tuning.ts';
import { FlightTuningUI } from '../../vehicles/client/flight-tuning-ui.ts';
=======
} from './castor-top-view.ts';
import { CrashEffects } from './crash-effects.ts';
import { MissileExhaust } from './missile-exhaust.ts';
import * as T from 'three/webgpu';
import { stepFlight, ROLLING_FRICTION, LIFTOFF_SPEED } from './flight.ts';
import { loadFlightTuning } from './flight-tuning.ts';
import { FlightTuningUI } from './flight-tuning-ui.ts';
>>>>>>> origin/main:src/client.js
const $ = (id) => document.getElementById(id),
  canvas = $('view'),
  scene = new T.Scene();
scene.background = new T.Color(OFFICE_HAZE);
installOfficeFog(T);
scene.fog = new T.FogExp2(OFFICE_HAZE, 0.018);
applyOfficeFog(T, scene);
// Issue #104: no visible audio controls. Sound starts at the standard volume as
// soon as the browser allows it (first user gesture); old saved settings ignored.
const audioSettings = { volume: 0.55, muted: false };
let flightStorage;
try {
  flightStorage = localStorage;
} catch {
  // Private browsing may disable localStorage entirely.
}
let flightTuning = loadFlightTuning(flightStorage);
const sound = new GameSound(audioSettings);
const rewardQueue = new RewardQueue(() => sound.play('dollar', camera.position, { ref: 100000 }));
setInterval(() => rewardQueue.tick(performance.now()), 40);
for (const event of ['pointerdown', 'keydown'])
  addEventListener(
    event,
    (e) => {
      if (!document.hidden) sound.unlock();
    },
    { capture: true },
  );
document.addEventListener('visibilitychange', () => {
  sound.visibility(document.hidden);
});
addEventListener('pagehide', () => sound.close());
const renderer = await createRenderer(T, canvas);
const postSelection = new SelectionOutline(T, renderer);

const camera = new T.PerspectiveCamera(62, innerWidth / innerHeight, 0.00005, 40);
const holdZoom = new HoldZoom();
const zoomScope = () =>
  joined && !respawnAt && (myVehicle || turretIndex >= 0) && controlFocus.active
    ? JSON.stringify([
        myVehicle?.id,
        crewSeat,
        turretIndex,
        snap?.pilots.find((p) => p.id === id)?.occupation,
      ])
    : null;
camera.position.set(-1.65, 1.05, 2.6);
const hitEffects = new HitEffects(T, scene, { scale: ACTOR_UNIT });
const bloodEffects = new BloodEffects(T, scene);
const insectStatus = new InsectStatus(T, scene, { scale: INSECT_SCALE });
const combatEffects = new CombatEffects(T, scene);
const crashEffects = new CrashEffects(T, scene, {
  sound: (kind, p) => sound.play(kind, p, { ref: 30 }),
  blast: (p) => combatEffects.blast(p),
});
const {
  mat,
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
} = createGraphics(T, scene);
// The room's plan is fixed once it is created: `?plan=` or the last choice picks
// the one to open; joining an existing room switches to that room's plan.
const planParam = new URLSearchParams(location.search).get('plan');
let storedPlan = null;
try {
  storedPlan = localStorage.getItem('moucheron-plan');
} catch {}
setActiveLayout(
  isLayoutId(planParam) ? planParam : isLayoutId(storedPlan) ? storedPlan : DEFAULT_LAYOUT_ID,
);
let office = createOffice(T, scene, { box, cyl, ball });
office.bakeShadows(renderer);
const colliders = office.colliders;
// Swaps the drawn room and its colliders in place (shared arrays keep working).
function applyLayout(planId) {
  if (!isLayoutId(planId) || planId === office.layout.id) return;
  setActiveLayout(planId);
  office.dispose();
  office = createOffice(T, scene, { box, cyl, ball });
  office.bakeShadows(renderer);
  office.buildDecor(rapier);
  colliders.splice(0, colliders.length, ...office.colliders, ...purgatory.colliders);
  office.root.visible = !skyView;
}
// Nearest solid along a ray (unit direction), within `far`: the boxes (shell,
// floor, constructions, and the pack props until the decor world is built), then
// the props' real triangles (office.decor, see office-collision.ts). Infinity
// when nothing is hit. Purgatory boxes have no decor world.
// The boxes live in a Rapier world (solid-query.ts), refreshed once a frame and whenever the
// list changes length; the props' triangles are queried in the decor world.
let solidWorld = null,
  solidWorldSize = -1,
  solidWorldFrame = -1,
  frameIndex = 0;
function solids() {
  if (!rapier) return null;
  if (!solidWorld) solidWorld = new SolidQuery(rapier);
  if (solidWorldFrame !== frameIndex || solidWorldSize !== colliders.length) {
    solidWorld.sync(colliders, office.decor);
    solidWorldFrame = frameIndex;
    solidWorldSize = colliders.length;
  }
  return solidWorld;
}
// Where people walk: the same solids and the decor's triangles for Rapier's character
// controller (walker-world.ts), refreshed like the ray queries.
let walkWorld = null,
  walkWorldSize = -1,
  walkWorldFrame = -1;
function walkers() {
  if (!walkWorld) walkWorld = new WalkerWorld(rapier);
  if (walkWorldFrame !== frameIndex || walkWorldSize !== colliders.length) {
    walkWorld.sync(colliders, office.decor);
    walkWorldFrame = frameIndex;
    walkWorldSize = colliders.length;
  }
  return walkWorld;
}
const solidRayOrigin = [0, 0, 0],
  solidRayDirection = [0, 0, 0];
function solidRayHit(ray, far) {
  ray.origin.toArray(solidRayOrigin);
  ray.direction.toArray(solidRayDirection);
  return solids()?.hit(solidRayOrigin, solidRayDirection, far) ?? null;
}
function solidRayDistance(ray, far) {
  return solidRayHit(ray, far)?.distance ?? Infinity;
}
// Camera clearance (camera-clearance.ts): the nearest solid between a followed point and
// the wanted eye, in the office or in the purgatory.
function castCamera() {
  return (o, d, far) =>
    solidRayDistance(new T.Ray(new T.Vector3(o.x, o.y, o.z), new T.Vector3(d.x, d.y, d.z)), far);
}
// Chase camera: follows the wanted eye (eased), but never ends behind a solid.
function followClear(target, wanted, velocity, dt) {
  const cast = castCamera();
  const eye = clearEye(target, wanted, cast);
  followMoving(camera.position, eye, velocity, 10, dt);
  const safe = clearEye(target, camera.position, cast);
  camera.position.set(safe.x, safe.y, safe.z);
}
// Placement aim on top faces (placement-aim.ts): the boxes and, once the decor world is
// built, the props' real triangles (solid-query.ts).
function aimPlacement(body, origin, direction, reach) {
  return placementAim(body, origin, direction, solids(), reach);
}
let me = makePlane('#e3ebc0');
me.scale.setScalar(ACTOR_UNIT);
me.visible = false;
const others = new Map(),
  insects = new Map(),
  trails = [];
// The insects' hit volumes (sphere for a midge, capsule for the others) in a Rapier world, moved
// onto their models every frame (insect-hitboxes.ts); only shots look at them.
let insectHitboxes = null;
function insectBoxes() {
  if (!insectHitboxes && rapier) insectHitboxes = new InsectHitboxes(T, rapier);
  return insectHitboxes;
}
const groundMotion = new GroundMotionTrack();
// Prepare animation textures cooperatively before starting the main loop.
// Awaiting microtasks alone would still freeze the loading screen.
const midgeVat = renderer.isWebGPURenderer ? await prepareCreatureVat(T, MIDGE) : null;
const walkerVats = {};
if (renderer.isWebGPURenderer)
  for (const [type, walker] of Object.entries(WALKERS))
    walkerVats[type] = await prepareCreatureVat(T, walker.creature);
const flyerVats = {};
if (renderer.isWebGPURenderer)
  for (const [type, flyer] of Object.entries(FLYERS))
    flyerVats[type] = await prepareCreatureVat(T, flyer.creature);
const midgeBatch = new MidgeBatch(T, scene, {
  enabled: !!renderer.isWebGPURenderer,
  vat: midgeVat,
});
const walkerBatch = new WalkerBatch(T, scene, {
  enabled: !!renderer.isWebGPURenderer,
  vats: walkerVats,
});
const flyerBatch = new FlyerBatch(T, scene, {
  enabled: !!renderer.isWebGPURenderer,
  vats: flyerVats,
});
const midgeForward = new T.Vector3(0, 0, -1);
const midgeHeading = new T.Vector3();
const midgeTarget = new T.Quaternion();
me.position.fromArray(aircraftPose(0).p);
let joined = false,
  id = '',
  snap = null,
  clockOffset = 0,
  lastSnap = 0,
  room = '',
  pending = false,
  respawnAt = 0,
  spectating = false,
  observationCamera = null,
  observationRealm = 'office',
  deathPending = false,
  hp = 100,
  wing = 1,
  engine = 1,
  heliCollective = 0,
  heliRotorPower = 1,
  gas = 0.65,
  cooldown = 0,
  shooting = false,
  damageCd = 0,
  localKills = new Set(),
  localEnemyDamage = new Map(),
  lastWave = -1;
let myVehicle = null,
  crewSeat = null,
  selectedVehicle = null,
  selectedSeat = 'pilot',
  flakRange = FLAK.range,
  selectedShell = 'he',
  missilePressed = false,
  mobileProximity = MOBILE_FUSE.initial;
const fleetModels = new Map(),
  effectSeen = new Set();
let turretIndex = -1,
  landed = false,
  vehicleBusy = false,
  damageSeen = 0,
  shotSequence = 0;
const arrivalSignals = new ArrivalSignals();
const turretAim = { yaw: 0, pitch: 0.2 };
const heliTurretAim = { yaw: 0, pitch: -0.1 };
let selectedEquipment = null;
let castorTacticalView = false;
const topCursor = resetTopCursor({});
let topViewHeight = TOP_VIEW_HEIGHT;
// The V top view belongs to the Castor driver only.
const castorTopView = () =>
  castorTacticalView && myVehicle?.type === 'castor' && crewSeat === 'pilot' && !respawnAt;
// Castor volant vertical view (V, pilot and passengers): the camera looks
// straight down under the helicopter, its nose at the top of the screen; the
// pilot flies with the keyboard only (A/E turn the helicopter).
let airViewOn = false,
  airViewHeight = AIR_VIEW_HEIGHT;
const airView = () => airViewOn && myVehicle?.type === 'flyingcastor' && !respawnAt;
let optimisticExitPending = false;
let onFoot = true,
  baseArena = null,
  baseRevision = -1,
  baseAudioSeq = 0,
  boardingOpen = false,
  boardingBusy = false,
  boardingSelectionBusy = false,
  paperContext = '';
const basePeople = new Map(),
  parkedPlanes = new Map();
// Appearance a pilot picked on the home screen, drawn once its model is loaded
// (the default meanwhile; humanoid models swap in place when it arrives).
let appearanceIndex = { pilots: null, byId: new Map() };
function appearanceOf(pilotId) {
  const pilots = snap?.pilots;
  if (appearanceIndex.pilots !== pilots)
    appearanceIndex = { pilots, byId: new Map((pilots || []).map((p) => [p.id, p.appearance])) };
  return availableAppearance(appearanceIndex.byId.get(pilotId));
}
function wearAppearance(model, pilotId) {
  model?.userData.setAppearance?.(appearanceOf(pilotId));
}
function baseIntent() {
  const i = soulIntent();
  return { x: i.x, z: -i.z };
}
function selfBase() {
  return baseArena?.bodies.find((b) => b.entity === id && !b.gone);
}
function assignedBay() {
  return aircraftBay(snap?.pilots.find((p) => p.id === id)?.bay || 0);
}
async function chooseVehicle(vehicle, seat = vehicle?.entrySeat || 'pilot') {
  if (!vehicle || boardingBusy || boardingSelectionBusy) return;
  selectedEquipment = null;
  selectedVehicle = vehicle.id;
  selectedSeat = seat;
  boardingOpen = false;
  boardingSelectionBusy = true;
  const timing = beginBoardingFeedback('vehicle', seat);
  releaseMouse();
  renderPaper();
  try {
    timing.mark('request');
    const response = await api('vehicle-select', {
      id,
      vehicle: vehicle.id,
      seat,
      ground: groundReport(),
    });
    timing.mark('confirmed');
    accept(response);
    const confirmed = snap.pilots.find((p) => p.id === id);
    boardingOpen =
      confirmed?.mode === 'foot' &&
      confirmed.state.boarding?.vehicle === vehicle.id &&
      confirmed.state.boarding?.seat === seat;
    renderPaper();
  } catch (e) {
    boardingOpen = false;
    notify(e.message, 3);
    renderPaper();
  } finally {
    boardingSelectionBusy = false;
    renderPaper();
    finishBoardingFeedback(timing, boardingOpen ? 'ready' : 'failed');
  }
}
let soulArena = null,
  soulArenaRevision = -1,
  soulEventSeen = 0;
// Shared ground camera: yaw is world-space in both scenes; baseIntent maps back to deck coordinates.
const groundView = {
  yaw: 0,
  pitch: GROUND_VIEW_PITCH,
  distance: GROUND_VIEW_DISTANCE.initial,
  scene: '',
  pointer: null,
  x: 0,
  y: 0,
};
function groundActive() {
  return (
    joined &&
    !spectating &&
    ((onFoot && !myVehicle) || turretIndex >= 0 || !!respawnAt) &&
    !sheetOpen('papers') &&
    !$('changelogDialog').open &&
    !$('waveCouncil').open &&
    !sheetOpen('bedPanel') &&
    !sheetOpen('purchasePanel') &&
    $('flightSettingsPanel').classList.contains('hidden') &&
    $('bank').classList.contains('hidden') &&
    $('shop').classList.contains('hidden') &&
    controlFocus.active
  );
}
function soulIntent() {
  if (!groundActive() || spectating) return { x: 0, z: 0 };
  let x =
      Number(!!(keys.ArrowRight || keys.KeyD)) -
      Number(!!(keys.ArrowLeft || keys.KeyA || keys.KeyQ)),
    z =
      Number(!!(keys.ArrowDown || keys.KeyS)) - Number(!!(keys.ArrowUp || keys.KeyW || keys.KeyZ));
  const n = Math.max(1, Math.hypot(x, z)),
    c = Math.cos(groundView.yaw),
    sn = Math.sin(groundView.yaw);
  return {
    x: (x * c + z * sn) / n,
    z: (z * c - x * sn) / n,
  };
}
canvas.style.touchAction = 'none';
addEventListener('blur', () => groundDefenseUI.cancel());
canvas.addEventListener('contextmenu', (e) => {
  if (joined && (onFoot || respawnAt)) e.preventDefault();
});
canvas.addEventListener('pointerdown', (e) => {
  if (!groundActive() || e.pointerType === 'mouse') return;
  groundView.pointer = e.pointerId;
  groundView.x = e.clientX;
  groundView.y = e.clientY;
  canvas.setPointerCapture(e.pointerId);
  e.preventDefault();
});
canvas.addEventListener('pointermove', (e) => {
  if (groundView.pointer !== e.pointerId || !groundActive()) return;
  if ((turretIndex >= 0 || (myVehicle && crewSeat !== 'pilot')) && !respawnAt) {
    if (myVehicle?.type === 'tank' && crewSeat === 'cannon' && keys.KeyC) {
      lookDelta(freeLook, e.clientX - groundView.x, e.clientY - groundView.y);
      groundView.x = e.clientX;
      groundView.y = e.clientY;
      return;
    }
    turretAim.yaw -= (e.clientX - groundView.x) * 0.003;
    turretAim.pitch = clampTurretPitch(
      turretAim.pitch - (e.clientY - groundView.y) * 0.003,
      crewSeat === 'ventral'
        ? -1.5
        : myVehicle?.type === 'helicopter'
          ? HELI.minPitch
          : myVehicle?.type === 'tank'
            ? -0.65
            : -0.1,
      crewSeat === 'ventral'
        ? -0.05
        : myVehicle?.type === 'helicopter'
          ? HELI.maxPitch
          : tankCannonSeat()
            ? TANK_GUN_MAX_PITCH
            : 1.35,
    );
    groundView.x = e.clientX;
    groundView.y = e.clientY;
    return;
  }
  groundView.yaw -= (e.clientX - groundView.x) * 0.005;
  groundView.pitch = T.MathUtils.clamp(
    groundView.pitch + (e.clientY - groundView.y) * 0.004,
    -1.52,
    1.52,
  );
  groundView.x = e.clientX;
  groundView.y = e.clientY;
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
  canvas.addEventListener(type, (e) => {
    if (groundView.pointer === e.pointerId) groundView.pointer = null;
  });
canvas.addEventListener(
  'wheel',
  (e) => {
    if (!groundActive()) return;
    e.preventDefault();
    groundView.distance = T.MathUtils.clamp(
      groundView.distance + Math.sign(e.deltaY) * 0.5,
      GROUND_VIEW_DISTANCE.min,
      GROUND_VIEW_DISTANCE.max,
    );
  },
  { passive: false },
);
// One person on foot, whatever the world (office or purgatories): same model,
// size, facing, gait, footsteps and camera, from scale.ts WALK_WORLDS.
function makeWalker(entity, world) {
  const g = humanoid(entity === id ? '#d5ef73' : '#8bc9d6', false, appearanceOf(entity));
  g.scale.setScalar(humanoidScale(world));
  g.userData.walkWorld = world;
  return g;
}
function walkerYaw(world, face) {
  return world.mirrorZ ? Math.PI - face : face;
}
// Turns the model toward the body's facing and plays its animation; returns the
// ground speed in m/s. `state`: { falling, parachute } (character-model.ts).
function poseWalker(g, body, dt, state = {}) {
  const world = g.userData.walkWorld;
  wearAppearance(g, body.entity);
  g.rotation.y = turnToward(g.rotation.y, walkerYaw(world, body.face || 0), dt);
  const speed = walkSpeed(world, body);
  g.userData.animate?.(dt, { speed, ...state });
  return speed;
}
const STEP_MIN_SPEED = 1.1, // m/s
  STEP_STRIDE = 1.76; // metres between two footstep sounds
function walkerSteps(body, speed, at, key, ref) {
  if (footstepsAudible(body, speed, STEP_MIN_SPEED))
    sound.play('step', at, { key, cooldown: Math.max(0.18, STEP_STRIDE / speed), ref });
}
function groundCamera(cam, position, dt, purg = false) {
  const name = purg ? 'purgatory' : 'base',
    changed = groundView.scene !== name;
  if (changed) {
    groundView.scene = name;
    groundView.yaw = purg ? 0 : Math.PI;
    groundView.pitch = GROUND_VIEW_PITCH;
  }
  const viewScale = (purg ? WALK_WORLDS.purgatory : WALK_WORLDS.office).sceneScale;
  const {
    target,
    eye: desired,
    forward,
    tilted,
  } = shoulderCamera(T, position, groundView.yaw, groundView.pitch, groundView.distance, viewScale);
  // Pull the camera in before solid office furniture instead of looking through it, also
  // after the easing (a pulled-in camera must not glide through the obstacle).
  const cast = castCamera();
  desired.copy(clearEye(target, desired, cast));
  if (changed) cam.position.copy(desired);
  else cam.position.lerp(desired, 1 - Math.exp(-14 * dt));
  cam.position.copy(clearEye(target, cam.position, cast));
  cam.up.set(0, 1, 0);
  // Looking above the reachable orbit: the camera stays low and tilts up.
  if (tilted)
    cam.lookAt(cam.position.clone().addScaledVector(forward, groundView.distance * viewScale));
  else cam.lookAt(target);
  cam.updateMatrixWorld();
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
}

const walkRelay = { epoch: null, seq: 0, events: 0, pending: [] };
function groundReport() {
  const a = respawnAt ? soulArena : onFoot ? baseArena : null;
  if (!a) return null;
  const self = a.bodies.find((b) => b.entity === id && !b.gone);
  if (!self) return null;
  return {
    epoch: a.epoch,
    body: bodyMotion(self),
    // The queue's places are a formula everyone computes: only the souls being served or
    // gone are news.
    npcs:
      a.host === id
        ? a.bodies.filter((b) => b.kind === 'enemy' && (b.served > 0 || b.gone)).map(bodyMotion)
        : [],
  };
}
function acceptGround(snapshot, previous, purg = false) {
  const a = mergeOwnedArena(snapshot, previous, id);
  if (purg) {
    if (walkRelay.epoch !== a.epoch) {
      walkRelay.epoch = a.epoch;
      walkRelay.seq = 0;
      walkRelay.events = Math.max(0, ...(snapshot.events || []).map((e) => e.id));
      walkRelay.pending = [];
    }
    const actor = snapshot.bodies.find((b) => b.entity === id);
    walkRelay.pending = walkRelay.pending.filter((e) => e.seq > (actor?.impactSeq || 0));
  }
  return a;
}
function remoteBodies(a, scene) {
  for (const b of a.bodies) {
    if (b.kind !== 'player' || b.entity === id) continue;
    const state = remoteMotion({ id: b.entity, state: null }),
      ground = state?.ground;
    if (ground?.scene === scene && ground.epoch === a.epoch && ground.body?.id === b.id) {
      const m = ground.body;
      for (const k of ['x', 'z', 'vx', 'vz', 'face', 'y', 'vy'])
        if (Number.isFinite(m[k])) b[k] = m[k];
      b.input = m.input || b.input;
      b.parachute = !!m.parachute;
      b.grounded = m.grounded !== false;
    }
  }
}
// Reconnection state (see reconnect()); declared early: networkStatus() reads it.
let reconnecting = false,
  identityKey = null;
const serverClock = new ServerClock();
// Own heavy shells in flight, simulated here (see fireHeavy()).
const localShots = new Map();
let peerMotion = null,
  signalSince = 0;
const motionTracks = new Map();
function track(peer) {
  if (!motionTracks.has(peer))
    motionTracks.set(peer, new MotionTrack({ teleportDistance: MAP.metres(35) }));
  return motionTracks.get(peer);
}
function localMotion() {
  const a = respawnAt ? soulArena : onFoot ? baseArena : null,
    self = a?.bodies.find((b) => b.entity === id && !b.gone);
  return {
    p: me.position.toArray(),
    q: me.quaternion.toArray(),
    v: vel.toArray(),
    hp: Math.max(0, Math.min(VEHICLES[myVehicle?.type]?.maxHP || 100, hp)),
    type: myVehicle?.type,
    collective:
      isRotorcraft(myVehicle?.type) && crewSeat === 'pilot'
        ? heliCollective
        : myVehicle?.state.collective || 0,
    rotorPower: heliRotorPower,
    wing,
    engine,
    fire: !respawnAt && shooting,
    rounds: roundsFired,
    skids: skidReport(performance.now()),
    vehicle: myVehicle?.id || null,
    seat: crewSeat,
    soul: respawnAt ? soulBody : null,
    landed,
    gas,
    trailerAngle: myVehicle?.state.trailerAngle || 0,
    trailerPitch: myVehicle?.state.trailerPitch || 0,
    steer: myVehicle?.state.steer || 0,
    omega: omega.toArray(),
    turret: turretIndex,
    turretDirection: weaponDirection().toArray(),
    aimPoint:
      myVehicle?.type === 'helicopter' && crewSeat === 'copilot' ? heliAimPoint() : undefined,
    // Own guided missile, so that other players draw it where it really flies.
    missile: ownMissileMotion(),
    ground: self
      ? {
          scene: respawnAt ? 'soul' : 'base',
          epoch: a.epoch,
          body: bodyMotion(self),
        }
      : null,
  };
}
function ownMissileMotion() {
  for (const shot of localShots.values())
    if (shot.weapon === 'missile') return { shot: shot.shot, p: [...shot.p], v: [...shot.v] };
  return undefined;
}
function remoteMotion(p) {
  return motionTracks.get(p.id)?.sample(performance.now()) || p.state;
}
function networkStatus() {
  if (!snap) return;
  if (globalThis.MOUCHERON_UDP) {
    const s = peerMotion?.stats();
    $('net').textContent =
      (s?.udp
        ? '● UDP'
        : s?.tcp
          ? '● TCP (SECOURS)'
          : reconnecting
            ? '● RECONNEXION…'
            : '● CONNEXION INTERROMPUE') +
      ' · ' +
      snap.pilots.length +
      ' PILOTE' +
      (snap.pilots.length > 1 ? 'S' : '');
    $('net').title =
      (s?.tcp
        ? 'Réseau sans UDP : partie en TCP (WebSocket), moins fluide si le réseau perd des paquets'
        : 'Serveur en mémoire · mouvements à 20 Hz · commandes fiables sur UDP') +
      (s?.error ? ' · ' + s.error : '');
    return;
  }
  const s = peerMotion?.stats(),
    peers = snap.pilots.length - 1,
    active = s?.active || 0;
  $('net').textContent =
    (Date.now() - lastSnap > 2500
      ? '● CONNEXION INSTABLE'
      : peers === 0
        ? '● EN LIGNE'
        : active === peers
          ? '● DIRECT'
          : active
            ? '● DIRECT + SECOURS'
            : '● SYNCHRO SERVEUR') +
    ' · ' +
    snap.pilots.length +
    ' PILOTE' +
    (snap.pilots.length > 1 ? 'S' : '');
  $('net').title =
    active +
    ' liaison(s) directe(s) à 20 Hz · ' +
    Math.max(0, peers - active) +
    ' en repli HTTP · affichage interpolé' +
    (!s?.enabled ? ' · WebRTC indisponible dans ce navigateur' : '') +
    (s?.udp ? ' · UDP confirmé sur ' + s.udp + ' liaison(s)' : '') +
    (s?.error ? ' · RTC : ' + s.error : '');
}
const vel = new T.Vector3(0, 0, 0),
  omega = new T.Vector3(),
  keys = {},
  spawnPos = new T.Vector3(-48, 16, 62),
  upWorld = new T.Vector3(0, 1, 0);
let mouseFire = false,
  uiWeaponFire = false,
  mousePrevious = null;
const mouseDirection = new T.Vector3(0, 0, -1),
  mouseCameraQ = new T.Quaternion();
function resetMouseAim() {
  mouseDirection.set(0, 0, -1).applyQuaternion(me.quaternion);
  mouseCameraQ.copy(me.quaternion);
  mousePrevious = null;
}
function clearControls() {
  if (myVehicle?.type === 'helicopter' && crewSeat === 'copilot')
    Object.assign(turretAim, heliTurretAim);
  gunSalvos.clear();
  freeLook.yaw = 0;
  freeLook.pitch = 0;
  holdZoom.reset();
  uiWeaponFire = false;
  mouseFire = false;
  shooting = false;
  mousePrevious = null;
  for (const key of Object.keys(keys)) keys[key] = false;
  keyBindings.clear();
}
const keyBindings = new Map(),
  freeLook = { yaw: 0, pitch: 0 };
canvas.tabIndex = 0;
const controlFocus = new ControlFocus({
  canvas,
  document,
  allowed: () => canCapture(),
  onChange: () => {
    clearControls();
    updateControlHUD();
  },
  onError: () =>
    notify(
      'Cliquez dans le décor pour capturer la souris. Si votre navigateur refuse, vérifiez ses autorisations.',
      4,
    ),
});
function releaseMouse() {
  controlFocus.release();
}
// A paper document is open while shown, except a stamped sheet that is leaving the
// screen: the game (mouse capture, controls) takes over as soon as it is done.
function sheetOpen(name) {
  const el = $(name);
  return !el.classList.contains('hidden') && !el.classList.contains('leaving');
}
function canCapture() {
  return (
    joined &&
    !spectating &&
    !sheetOpen('papers') &&
    !$('changelogDialog').open &&
    !$('waveCouncil').open &&
    $('shop').classList.contains('hidden') &&
    $('flightSettingsPanel').classList.contains('hidden') &&
    $('bank').classList.contains('hidden') &&
    !sheetOpen('bedPanel') &&
    !sheetOpen('purchasePanel')
  );
}
function updateControlHUD() {
  $('captureMouse').classList.remove('hidden');
  $('captureMouse').textContent =
    document.pointerLockElement === canvas ? 'Libérer la souris · Échap' : 'Capturer la souris';
  $('flightKeys').textContent =
    'Souris : direction · Clic : tir · Espace : bombes · C : regard libre · Maj/Ctrl : gaz · Échap : curseur';
}
async function captureMouse() {
  if (canCapture()) await controlFocus.capture();
}
$('captureMouse').onclick = () => (controlFocus.active ? releaseMouse() : captureMouse());
addEventListener('pointermove', (event) => {
  if (groundDefenseUI.radial) {
    groundDefenseUI.moveWheel(event.movementX, event.movementY);
    return;
  }
  if (
    !canCapture() ||
    !controlFocus.active ||
    document.pointerLockElement !== canvas ||
    event.pointerType !== 'mouse'
  )
    return;
  const scale = lookScale(camera.fov),
    dx = event.movementX,
    dy = event.movementY;
  if (airView()) return; // vertical view: keyboard only, no mouse
  if (myVehicle?.type === 'tank' && crewSeat === 'cannon' && keys.KeyC) {
    lookDelta(freeLook, dx, dy, scale);
    return;
  }
  if ((turretIndex >= 0 || (myVehicle && crewSeat !== 'pilot')) && !respawnAt) {
    turretAim.yaw -= dx * 0.003 * scale;
    turretAim.pitch = clampTurretPitch(
      turretAim.pitch - dy * 0.003 * scale,
      crewSeat === 'ventral'
        ? -1.5
        : myVehicle?.type === 'helicopter'
          ? HELI.minPitch
          : myVehicle?.type === 'tank'
            ? -0.65
            : -0.1,
      crewSeat === 'ventral'
        ? -0.05
        : myVehicle?.type === 'helicopter'
          ? HELI.maxPitch
          : tankCannonSeat()
            ? TANK_GUN_MAX_PITCH
            : 1.35,
    );
    return;
  }
  if (onFoot || respawnAt) {
    groundView.yaw -= dx * 0.005 * scale;
    groundView.pitch = T.MathUtils.clamp(groundView.pitch + dy * 0.004 * scale, -1.52, 1.52);
    return;
  }
  if (castorTopView()) {
    moveTopCursor(topCursor, dx, dy, {
      width: innerWidth,
      height: innerHeight,
      sensitivity: flightTuning.mouseSensitivity,
    });
    return;
  }
  if (keys.KeyC) {
    lookDelta(freeLook, dx, dy, scale);
    return;
  }
  {
    rotateMouseAim(
      T,
      mouseDirection,
      camera.quaternion,
      dx,
      flightTuning.invertY ? -dy : dy,
      0.0026 * flightTuning.mouseSensitivity * scale,
    );
  }
});
canvas.addEventListener('pointerleave', () => {
  mousePrevious = null;
  aimMouse = null;
});
// Free-cursor position, for aiming at posts (updateAimedPost).
let aimMouse = null;
canvas.addEventListener('mousemove', (e) => {
  aimMouse = [e.clientX, e.clientY];
});
canvas.addEventListener('mousedown', (event) => {
  if (placingEquipment && canCapture() && controlFocus.active && [0, 2].includes(event.button)) {
    event.preventDefault();
    if (event.button === 0) placePurchased();
    else cancelPlacement();
    return;
  }
  if (event.button === 0 && respawnAt && aimedPurgatory?.use()) {
    event.preventDefault();
    return;
  }
  if (event.button === 0 && useAimedPost()) {
    event.preventDefault();
    return;
  }
  if (event.button === 1 && !inHeaven() && groundDefenseUI.openWheel()) {
    event.preventDefault();
    return;
  }
  if (groundDefenseUI.radial) return;
  if (event.button === 2 && canCapture() && !respawnAt && (myVehicle || turretIndex >= 0)) {
    event.preventDefault();
    if (!controlFocus.active) captureMouse();
    holdZoom.press(zoomScope());
    return;
  }
  const action = flightClickAction(
    { button: event.button, pointerType: 'mouse' },
    { active: canCapture(), locked: controlFocus.active },
  );
  if (action === 'capture') captureMouse();
  else if (action === 'fire' && debugTools.active) debugTools.press();
  else if (action === 'fire' && groundDefenseUI.active) groundDefenseUI.press();
  else if (action === 'fire' && (!onFoot || turretIndex >= 0 || !!myVehicle) && !respawnAt)
    mouseFire = true;
});
addEventListener('mouseup', (e) => {
  if (e.button === 0) {
    mouseFire = false;
  }
  if (e.button === 1 && groundDefenseUI.radial) groundDefenseUI.finishWheel();
  if (e.button === 2) holdZoom.reset();
});
addEventListener('blur', () => groundDefenseUI.cancel());
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
canvas.addEventListener(
  'wheel',
  (e) => {
    if (castorTopView() && controlFocus.active && canCapture()) {
      e.preventDefault();
      topViewHeight = zoomTopView(topViewHeight, e.deltaY);
      return;
    }
    if (airView() && controlFocus.active && canCapture()) {
      e.preventDefault();
      airViewHeight = zoomAirView(airViewHeight, e.deltaY);
      return;
    }
    if (
      (stations[turretIndex]?.kind === 'dcaHeavy' ||
        (myVehicle?.type === 'flaktruck' && crewSeat === 'cannon')) &&
      controlFocus.active &&
      canCapture()
    ) {
      e.preventDefault();
      mobileProximity = clampProximity(mobileProximity - Math.sign(e.deltaY) * MOBILE_FUSE.step);
      return;
    }
    if (stations[turretIndex]?.kind === 'dca' && controlFocus.active) {
      e.preventDefault();
      flakRange = fuseRange(flakRange - Math.sign(e.deltaY) * FLAK.step);
      return;
    }
    if (!joined || respawnAt || onFoot || !controlFocus.active) return;
    e.preventDefault();
    gas = T.MathUtils.clamp(gas - Math.sign(e.deltaY) * 0.05, 0, 1);
  },
  { passive: false },
);
addEventListener('blur', releaseMouse);
let walkingSight = false;
function updateAimHUD() {
  const enabled =
    joined &&
    !spectating &&
    !respawnAt &&
    !onFoot &&
    turretIndex < 0 &&
    controlFocus.active &&
    !isPassengerSeat(crewSeat);
  const aim = $('mouseAim'),
    gun = $('crosshair');
  // On foot the single sight is the main one (the dot), as in every vehicle.
  const walking = joined && !spectating && !respawnAt && onFoot && !myVehicle && turretIndex < 0;
  if (walking !== walkingSight) {
    walkingSight = walking;
    if (!walking) gun.classList.remove('hidden');
  }
  if (walking) {
    aim.classList.remove('hidden', 'offscreen');
    aim.style.left = '50%';
    aim.style.top = '50%';
    gun.classList.add('hidden');
    $('mouseHint').classList.add('hidden');
    return;
  }
  // Vertical view: no mouse steering; the gun sight marks the drop point.
  aim.classList.toggle('hidden', !enabled || airView());
  $('mouseHint').classList.toggle('hidden', !enabled);
  canvas.classList.toggle('mouseFlight', document.pointerLockElement === canvas);
  if (!enabled) {
    gun.style.left = '50%';
    gun.style.top = '50%';
    return;
  }
  function place(el, direction) {
    if (airView()) {
      el.classList.remove('offscreen');
      el.style.left = '50%';
      el.style.top = '50%';
      return;
    }
    if (castorTopView()) {
      el.classList.remove('offscreen');
      el.style.left = (topCursor.x * 0.5 + 0.5) * innerWidth + 'px';
      el.style.top = (-0.5 * topCursor.y + 0.5) * innerHeight + 'px';
      return;
    }
    const point = me.position.clone().addScaledVector(direction, 100);
    const front = point.clone().applyMatrix4(camera.matrixWorldInverse).z < 0;
    point.project(camera);
    el.classList.toggle('offscreen', !front || Math.abs(point.x) > 1 || Math.abs(point.y) > 1);
    el.style.left =
      T.MathUtils.clamp((point.x * 0.5 + 0.5) * innerWidth, 18, innerWidth - 18) + 'px';
    el.style.top =
      T.MathUtils.clamp((-0.5 * point.y + 0.5) * innerHeight, 80, innerHeight - 18) + 'px';
  }
  camera.updateMatrixWorld();
  place(aim, mouseDirection);
  place(
    gun,
    myVehicle?.type === 'castor'
      ? mouseDirection
      : myVehicle?.type === 'tank'
        ? hullGunDirection(T, me.quaternion, mouseDirection)
        : new T.Vector3(0, 0, -1).applyQuaternion(me.quaternion),
  );
}
updateControlHUD();
const params = new URLSearchParams(location.search);
if (params.has('room'))
  $('code').value = params
    .get('room')
    .replace(/[^a-z0-9]/gi, '')
    .slice(0, 10);
$('name').value = localStorage.getItem('moucheron-name') || '';
let storedAppearance = null;
try {
  storedAppearance = localStorage.getItem('moucheron-appearance');
} catch {}
const fpsCounter = createFpsCounter(T);
const appearancePicker = createAppearancePicker(T, {
  root: $('appearance'),
  shade: $('shade'),
  label: $('appearanceName'),
  prev: $('appearancePrev'),
  next: $('appearanceNext'),
  initial: storedAppearance,
  onChange(value) {
    try {
      localStorage.setItem('moucheron-appearance', value);
    } catch {}
  },
});
// Game transport: UDP (WebRTC) first. Networks that block UDP (many company
// networks only let HTTPS out) fall back to TCP over a WebSocket, with the same
// protocol. Once UDP has failed in this page, reconnections go straight to TCP.
const UDP_OPEN_MS = 5000;
let transport = 'udp';
async function openConnection() {
  const open = async (Client, extra = {}) => {
    const client = new Client({
      // A stuck connection is replaced by a fresh one well before the
      // server forgets this pilot (see reconnect()).
      disconnectGrace: RECONNECT_AFTER_MS,
      onMotion: (peer, state, time, seq, captured) =>
        track(peer).push(state, time, seq, 'rtc', captured),
      onClose: (error) => {
        // A UDP attempt abandoned for the TCP fallback is not a lost game.
        if (client !== peerMotion) return;
        $('net').textContent = '● CONNEXION INTERROMPUE';
        $('net').title = error.message;
        reconnect();
      },
      ...extra,
    });
    try {
      return await client.connect();
    } catch (e) {
      client.stop();
      throw e;
    }
  };
  let udpError = '';
  if (transport === 'udp')
    try {
      return await open(UdpClient, { openTimeout: UDP_OPEN_MS });
    } catch (e) {
      udpError = e.message;
    }
  try {
    const client = await open(WsClient);
    transport = 'tcp';
    return client;
  } catch (e) {
    throw Error((udpError ? 'UDP : ' + udpError + ' TCP : ' : '') + e.message);
  }
}
async function api(path, body) {
  const sent = Date.now();
  if (globalThis.MOUCHERON_UDP) {
    if (path === 'join') {
      peerMotion?.stop();
      peerMotion = null;
      peerMotion = await openConnection();
    }
    const v = await peerMotion.request(
      path,
      path === 'sync'
        ? { ...body, incarnation: peerMotion.incarnation, occupation: peerMotion.occupation }
        : body,
    );
    if (v.now) v.receivedAt = performance.now();
    if (v.snapshot?.now) v.snapshot.receivedAt = performance.now();
    const stamp = v.now || v.snapshot?.now;
    if (stamp) {
      const estimate = stamp - (sent + Date.now()) / 2;
      clockOffset = lastSnap ? clockOffset * 0.85 + estimate * 0.15 : estimate;
    }
    return v;
  }
  const r = await fetch('/api/' + path, {
    cache: 'no-store',
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(path === 'join' ? 20000 : 10000),
    body: JSON.stringify(body),
  });
  const v = await r.json();
  if (v.now) v.receivedAt = performance.now();
  if (v.snapshot?.now) v.snapshot.receivedAt = performance.now();
  if (v.now) {
    const estimate = v.now - (sent + Date.now()) / 2;
    clockOffset = lastSnap ? clockOffset * 0.85 + estimate * 0.15 : estimate;
  }
  if (!r.ok) {
    const error = Error(v.error || 'Connexion interrompue');
    error.status = r.status;
    throw error;
  }
  return v;
}
function accept(s, force = false) {
  // Every reply is a clock sample, even one too old to apply.
  if (Number.isFinite(s.receivedAt)) serverClock.observe(s.sentAt ?? s.now, s.receivedAt);
  if (optimisticExitPending && !force) return;
  if (s.signals?.length) {
    signalSince = Math.max(signalSince, ...s.signals.map((m) => m.id));
    peerMotion?.receive(s.signals);
  }
  if (
    snap &&
    (s.now < snap.now ||
      (s.now === snap.now && (s.balanceRevision ?? 0) < (snap.balanceRevision ?? 0)))
  )
    return;
  // A joined room keeps the plan it was created with.
  if (s.layout) applyLayout(s.layout);
  // GameSession omits unchanged rosters on repeated sync replies.
  // Reuse the previously acknowledged roster before any snapshot consumer runs.
  if (
    !s.roster &&
    snap &&
    s.wave === snap.wave &&
    s.started === snap.started &&
    s.rosterRevision === snap.rosterRevision
  )
    s.roster = snap.roster;
  if (globalThis.MOUCHERON_UDP) peerMotion?.observe(s, id);
  const previous = snap;
  if (previous && previous.base?.epoch !== s.base?.epoch) {
    gunSalvos.clear();
    clearControls();
    for (const b of trails) {
      scene.remove(b.m);
      b.m.userData.dispose();
    }
    trails.length = 0;
    rapidImpacts.length = 0;
    aircraftFire.invalidate();
    entryNoticeWave = -1;
  }
  const wasDead = !!respawnAt;
  const self = s.pilots.find((p) => p.id === id);
  const previousSelf = previous?.pilots.find((p) => p.id === id);
  const worldChanged = previousSelf?.incarnation !== self?.incarnation;
  if (
    worldChanged ||
    previous?.wave !== s.wave ||
    previous?.mission_started !== s.mission_started ||
    previousSelf?.life !== self?.life ||
    previousSelf?.vehicle_id !== self?.vehicle_id ||
    previousSelf?.seat !== self?.seat
  )
    aircraftFire.invalidate();
  if (worldChanged) {
    baseArena = null;
    baseRevision = -1;
    if (self?.state.spawnMessage) notify(self.state.spawnMessage, 5);
    groundView.scene = '';
    soulArena = null;
    soulBody = null;
    soulArenaRevision = -1;
    paperContext = '';
    paperSuppressed = true;
  }
  if (self && (worldChanged || self.mode === 'foot')) hp = self.health;
  if (self?.state.awaitingPurgatory && !spectating)
    freezeObservation(previousSelf?.life === 'dead' ? 'purgatory' : 'office');
  if (!self?.state.awaitingPurgatory && !deathPending) spectating = false;
  // The death passage speaks through the scene and the bottom-left line (no panel).
  $('deathWatch').classList.add('hidden');
  if (self?.life === 'dead') {
    respawnAt = 1;
    hp = self.health ?? 100;
    me.visible = false;
    deathPending = false;
    myVehicle = null;
    crewSeat = null;
    turretIndex = -1;
    onFoot = true;
  } else if (wasDead && !deathPending) {
    spawnPos.fromArray(self?.state.p || spawnPos.toArray());
    respawn();
  }
  rewardQueue.observe(s.rewardCount, !!previous && previous.base?.epoch !== s.base?.epoch);
  if (
    previous?.balance &&
    previous.balance.enemyHP !== s.balance?.enemyHP &&
    previous.wave === s.wave
  ) {
    const ratio = s.balance.enemyHP / previous.balance.enemyHP;
    for (const [enemy, damage] of localEnemyDamage) localEnemyDamage.set(enemy, damage * ratio);
  }
  groundMotion.observe(s);
  snap = s;
  bedUI.observe(self);
  purchaseUI.observe(self);
  upgradeUI.observe(self);
  vipUI.observe(self);
  renderCrew();
  reconcileEquipment([...(s.equipment || []), s.initialStation].filter(Boolean));
  renderShop();
  bankUI.render();
  labUI.render();
  if (s.base && s.base.revision > baseRevision) {
    if (baseArena?.epoch !== s.base.epoch) baseAudioSeq = 0;
    baseArena = acceptGround(s.base, baseArena);
    baseRevision = s.base.revision;
  }
  if (self?.life === 'alive') {
    const previousVehicle = myVehicle?.id,
      previousSeat = crewSeat,
      foot = self.mode !== 'flight' && self.mode !== 'turret',
      oldTurret = turretIndex;
    myVehicle = s.vehicles?.find((v) => v.id === self.vehicle_id) || null;
    crewSeat = self.seat || null;
    turretIndex = self.mode === 'turret' ? self.state.turret : -1;
    if (myVehicle) {
      if (previousVehicle !== myVehicle.id || previousSeat !== crewSeat) {
        me.visible = false;
        me = vehicleModel(myVehicle);
        me.position.fromArray(myVehicle.state.p);
        me.quaternion.fromArray(myVehicle.state.q);
        vel.fromArray(myVehicle.state.v);
        omega.set(0, 0, 0);
        hp = myVehicle.state.hp;
        wing = myVehicle.state.wing;
        engine = myVehicle.state.engine;
        landed = !!myVehicle.state.landed;
        gas = myVehicle.state.gas ?? (landed ? 0 : 0.65);
        heliCollective = myVehicle.state.collective || 0;
        heliRotorPower = myVehicle.state.rotorPower ?? 1;
        airViewOn = false;
        boardingOpen = false;
        groundView.scene = '';
        // The biplane bomber's rear gunner starts looking backward, like the tail gunner.
        turretAim.yaw =
          crewSeat === 'tail' || (myVehicle.type === 'bomber' && crewSeat === 'dorsal')
            ? Math.PI
            : 0;
        turretAim.pitch =
          crewSeat === 'ventral' ? -0.65 : myVehicle.type === 'helicopter' ? -0.1 : 0.15;
        Object.assign(heliTurretAim, turretAim);
        missilePressed = false;
        resetMouseAim();
        sound.play('board', me.position, { ref: 10 });
        notify(VEHICLES[myVehicle.type].name + ' · ' + SEAT_NAMES[crewSeat], 3);
      }
      hp = myVehicle.state.hp;
      if (myVehicle.supplies?.servicing) {
        engine = myVehicle.state.engine;
        wing = myVehicle.state.wing;
      }
      if (hp <= 0 && crewSeat === 'pilot') crash();
    }
    if (foot && !onFoot) {
      boardingOpen = false;
      groundView.scene = '';
      landed = false;
    }
    if (turretIndex >= 0 && oldTurret !== turretIndex) {
      boardingOpen = false;
      groundView.scene = '';
      sound.play('board', camera.position, { ref: 8 });
      turretAim.yaw = 0;
      const kind = stations[turretIndex]?.kind;
      turretAim.pitch = kind === 'antitank' ? 0.05 : 0.2;
      notify(
        kind === 'antitank'
          ? 'Canon lourd · Souris : pointer (lent) · Clic : obus · F : sortir'
          : stationLabel(stations[turretIndex]) +
              ' · ' +
              (kind === 'dcaRapid'
                ? 'Clic : balles'
                : kind === 'dcaHeavy'
                  ? 'Molette : proximité · Clic : obus'
                  : 'Molette / [ ] : fusée · Clic : obus') +
              ' · F : sortir',
        4,
      );
    }
    if (previousVehicle && !myVehicle) {
      hp = self.state.hp ?? 100;
      sound.play('exit', camera.position, { ref: 8 });
    }
    onFoot = foot;
    if (self.state.boarding) {
      selectedVehicle = self.state.boarding.vehicle;
      selectedSeat = self.state.boarding.seat;
    }
  }
  for (const e of s.effects || []) {
    if (effectSeen.has(e.id) || effectSeen.has(e.shot)) continue;
    effectSeen.add(e.id);
    if (e.kind === 'crash')
      crashEffects.add(
        e,
        vehicleModel({ id: e.vehicle, type: e.type, supplies: { sequence: 0 } }),
        Date.now() + clockOffset,
        solids(),
      );
    if (e.kind === 'piercing') hitEffects.burst(new T.Vector3().fromArray(e.p), camera);
    // Issue #108: Castor auto-turret shots are visible to everyone, from the
    // model's real muzzle: tracer, flash and recoil.
    if (e.kind === 'sentry-shot' && !respawnAt && Date.now() + clockOffset - e.at < 400) {
      // Gatling: rounds are released one by one by the frame loop at the
      // weapon's cadence, under one continuous sound loop (no sound per round).
      if (e.turret !== 'gatling' || !groundDefenseUI.noteGatlingBurst(e.sentry, e.shots, e.target))
        sentryShotVisual(e.sentry, e.target, e.p, e.turret === 'gatling');
    }
    if (e.kind === 'blast') {
      combatEffects.blast(new T.Vector3().fromArray(e.p), e.radius || MAP.metres(FLAK.radius));
      sound.play('crash', { x: e.p[0], y: e.p[1], z: e.p[2] }, { ref: 20 });
    }
  }
  if (effectSeen.size > 512) effectSeen.delete(effectSeen.values().next().value);
  for (const event of s.damage || []) {
    if (event.id <= damageSeen) continue;
    damageSeen = event.id;
    if (respawnAt) continue;
    sound.play('impact', camera.position, { ref: 12 });
    notify('Tir allié ! −' + event.amount + ' PV', 1);
    if (hp <= 0) crash();
  }
  // Cumulative server damage reveals hits by other players without replaying
  // already rendered local impacts or old damage on a late join.
  const replicatedBlood = new Set();
  if (!respawnAt && previous && s.wave === previous.wave && s.base?.epoch === previous.base?.epoch)
    for (const [enemy, damage] of Object.entries(s.enemyDamage || {})) {
      const index = Number(enemy);
      if (
        damage <= (previous.enemyDamage?.[enemy] || 0) ||
        damage <= (localEnemyDamage.get(index) || 0)
      )
        continue;
      const model = insects.get(index);
      const profile = s.roster?.[index];
      if (model && profile) {
        bloodEffects.burst(model.position, {
          size: insectScale(profile.type, INSECT_SCALE, profile.size),
        });
        replicatedBlood.add(index);
      }
    }
  if (!respawnAt && previous && s.wave === previous.wave)
    for (const killed of s.kills)
      if (!previous.kills.includes(killed)) {
        const pos = insects.get(killed)?.position;
        if (pos) {
          if (!replicatedBlood.has(killed)) {
            const profile = s.roster?.[killed];
            if (profile)
              bloodEffects.burst(pos, {
                size: insectScale(profile.type, INSECT_SCALE, profile.size),
              });
          }
          fallEnemy(killed);
          sound.play('impact', pos, { key: 'kill:' + s.wave + ':' + killed, cooldown: 2, ref: 9 });
        }
      }
  if (!respawnAt && previous && s.wave > previous.wave)
    sound.play(
      'alarm',
      {
        x: OFFICE_LAYOUT.base.originX,
        y: OFFICE_LAYOUT.base.deckY + MAP.metres(5),
        z: OFFICE_LAYOUT.base.originZ,
      },
      { ref: 500 },
    );
  if (!respawnAt && previous && previous.phase === 'combat' && s.phase === 'prep')
    sound.play('clear', camera.position, { ref: 8 });
  if (!respawnAt && previous && previous.phase !== 'lost' && s.phase === 'lost')
    sound.play('defeat', camera.position, { ref: 10 });
  // The queue's souls travel as short rows: bodies again, on their places (purgatory-queue.ts).
  if (s.arena?.queue) s.arena = expandQueue(s.arena);
  if (s.arena && s.arena.revision > soulArenaRevision) {
    if (soulArena?.epoch !== s.arena.epoch) soulEventSeen = 0;
    soulArena = acceptGround(s.arena, soulArena, true);
    soulArenaRevision = s.arena.revision;
  }
  // The UDP client also takes the motion indexes: its batches name pilots by them
  // (src/engine/net/motion-wire.ts). The browser mesh (PeerMotion) only takes ids.
  peerMotion?.reconcile(globalThis.MOUCHERON_UDP ? s.pilots : s.pilots.map((p) => p.id));
  const active = new Set(s.pilots.map((p) => p.id));
  for (const key of motionTracks.keys()) if (!active.has(key)) motionTracks.delete(key);
  for (const p of s.pilots)
    if (p.id !== id && !peerMotion?.fresh(p.id))
      track(p.id).push(p.state, performance.now() - Math.max(0, s.now - p.seen), p.seen, 'http');
  renderPurgatory();
  lastSnap = Date.now();
  if (
    s.phase === 'combat' &&
    (!previous || previous.phase !== 'combat') &&
    (s.sentAt || s.now) - s.started > 3000
  )
    notify('Vague en cours · ces ennemis sont déjà en route', 4);
  if (s.wave !== lastWave) {
    hitEffects.clear();
    bloodEffects.clear();
    insectStatus.clear();
    for (const c of fallingEnemies) disposeCorpse(c);
    fallingEnemies.length = 0;
    localKills.clear();
    localEnemyDamage.clear();
    lastWave = s.wave;
  }
  s.kills.forEach((k) => localKills.add(k));
  for (const [enemy, damage] of Object.entries(s.enemyDamage || {}))
    localEnemyDamage.set(Number(enemy), Math.max(localEnemyDamage.get(Number(enemy)) || 0, damage));
  networkStatus();
  $('threat').textContent = 'MENACE ' + powerText(s.difficulty);
  $('wave').textContent = String(s.wave).padStart(2, '0');
  // Debug mode cannot be lost: show the bin's remaining HP, even negative.
  $('infest').textContent = s.lab?.enabled
    ? powerText(20 - (s.infestation + s.leakedPower)) + ' / 20 PV'
    : powerText(s.infestation + s.leakedPower) + ' / 20';
  $('infest').previousElementSibling.textContent = s.lab?.enabled ? 'Poubelle' : 'Infestation';
  for (const arrived of arrivalSignals.update(
    s.code + ':' + s.base?.epoch + ':' + s.wave,
    s.arrived || [],
  ))
    sound.play('tick', camera.position, { ref: 1000, key: 'arrival:' + s.wave + ':' + arrived });
  $('players').replaceChildren(
    ...s.pilots.map((p) => {
      const e = document.createElement('div');
      e.textContent = (p.id === id ? '● Vous · ' : '○ ') + p.name;
      return e;
    }),
  );
  $('phaseTitle').textContent =
    s.phase === 'combat'
      ? 'Interception'
      : s.phase === 'lost'
        ? 'Infestation critique'
        : 'Préparation';
  $('phaseText').textContent =
    s.phase === 'combat'
      ? 'Protégez la poubelle.'
      : s.phase === 'lost'
        ? 'Le bureau est envahi.'
        : 'Prêts ? Lancez la prochaine vague.';
  $('phaseBox').classList.toggle('in-combat', s.phase === 'combat');
  if (previous && (previous.phase !== s.phase || previous.wave !== s.wave))
    notify(
      s.phase === 'combat'
        ? `Vague ${s.wave} · Interception`
        : s.phase === 'lost'
          ? 'Infestation critique'
          : `Vague ${s.wave} terminée · Préparation`,
      3,
    );
  $('start').classList.toggle('hidden', s.phase === 'combat');
  $('start').textContent = s.phase === 'lost' ? 'Nouvelle partie →' : 'Lancer la vague →';
  waveCouncil.accept(s, id);
  updateCountdown();
}
// Plan picker: the choice previews in the background and only applies when this
// join creates the room; an existing room keeps its own plan.
function renderPlanPicker() {
  const box = $('plans');
  if (!box) return;
  box.replaceChildren(
    ...LAYOUTS.map((layout) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(layout.id === activeLayout().id));
      b.title = `${layout.name} : ${layout.summary}`;
      b.setAttribute('aria-label', layout.name);
      b.innerHTML = layoutThumbnail(layout);
      const name = document.createElement('span');
      name.textContent = layout.name;
      b.append(name);
      b.addEventListener('click', () => {
        applyLayout(layout.id);
        try {
          localStorage.setItem('moucheron-plan', layout.id);
        } catch {}
        renderPlanPicker();
      });
      return b;
    }),
  );
}
renderPlanPicker();
$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('join').disabled = true;
  $('error').textContent = 'Connexion au salon…';
  try {
    const code = $('code').value.toUpperCase();
    let resumeKey;
    try {
      resumeKey = sessionStorage.getItem('moucheron-identity:' + code);
    } catch {}
    const r = await api('join', {
      name: $('name').value,
      code,
      resumeKey,
      appearance: appearancePicker.value,
      layout: activeLayout().id,
    });
    identityKey = r.resumeKey || null;
    if (r.resumeKey)
      try {
        sessionStorage.setItem('moucheron-identity:' + code, r.resumeKey);
      } catch {}
    id = r.id;
    if (!globalThis.MOUCHERON_UDP)
      peerMotion = new PeerMotion({
        self: id,
        signal: (to, message) => api('signal', { id, to, message }),
        onMotion: (peer, state, time, seq, captured) =>
          track(peer).push(state, time, seq, 'rtc', captured),
      });
    room = r.snapshot.code;
    spawnPos.fromArray(r.state.p);
    me.position.copy(spawnPos);
    vel.fromArray(r.state.v);
    localStorage.setItem('moucheron-name', $('name').value);
    joined = true;
    onFoot = true;
    appearancePicker.stop();
    resetMouseAim();
    accept(r.snapshot);
    $('lobby').classList.add('hidden');
    $('shade').classList.add('hidden');
    $('sceneLabel').classList.add('hidden');
    $('hud').classList.remove('hidden');
    history.replaceState({}, '', '?room=' + room);
    camera.position.copy(me.position).add(new T.Vector3(0, 4, 12).multiplyScalar(ACTOR_UNIT));
    captureMouse();
  } catch (err) {
    $('error').textContent = err.message;
  } finally {
    $('join').disabled = false;
  }
});
// Lost connection: open a new one and resume the same pilot (same body, seat,
// life and papers) while the server still holds it. Local physics keeps running
// meanwhile. The server answers 410 when the pilot can no longer be resumed.
async function reconnect() {
  if (!joined || reconnecting || !globalThis.MOUCHERON_UDP || !identityKey) return;
  reconnecting = true;
  const deadline = performance.now() + RECONNECT_WINDOW_MS;
  let wait = 300;
  try {
    while (joined && performance.now() < deadline) {
      $('net').textContent = '● RECONNEXION…';
      try {
        const r = await api('join', {
          name: $('name').value,
          appearance: appearancePicker.value,
          code: room,
          resumeKey: identityKey,
          resume: id,
        });
        if (r.id !== id) throw Object.assign(Error('Session différente.'), { status: 410 });
        accept(r.snapshot, true);
        notify('Connexion rétablie', 2);
        return;
      } catch (e) {
        if (e.status === 410) break;
        await new Promise((resolve) => setTimeout(resolve, wait));
        wait = Math.min(wait * 2, 2000);
      }
    }
    $('net').textContent = '● CONNEXION INTERROMPUE — RECHARGEZ';
  } finally {
    reconnecting = false;
  }
}
async function action(path, extra = {}) {
  try {
    accept(await api(path, { id, ...extra }));
    return true;
  } catch (e) {
    notify(e.message, 3);
    return false;
  }
}
const waveCouncil = new WaveCouncilUI({ document, command: action, releaseMouse });
const forecastScene = new WaveForecastScene(T, scene, textLabel);
function castorBuilder() {
  // Castor volant: pilot and passengers drop below the helicopter.
  if (myVehicle?.type === 'flyingcastor' && !respawnAt && myVehicle.state.hp > 0) {
    const x = me.position.x,
      y = me.position.y - VEHICLES.flyingcastor.gear,
      z = me.position.z;
    return {
      air: true,
      x,
      y,
      z,
      yaw: headingOf(me.quaternion.toArray()),
      landingY: airdropSurface(colliders, x, z, Math.max(0, y)),
      grounded: false,
      parachute: false,
    };
  }
  if (myVehicle?.type !== 'castor' || crewSeat !== 'pilot' || respawnAt) return null;
  const rear = new T.Vector3(0, 0, VEHICLES.castor.length * 0.5 * ACTOR_UNIT)
    .applyQuaternion(me.quaternion)
    .add(me.position);
  return {
    x: me.position.x,
    y: me.position.y - VEHICLES.castor.gear,
    z: me.position.z,
    grounded: landed,
    parachute: false,
    rear: [rear.x, rear.z],
    direction: new T.Vector3(0, 0, 1)
      .applyQuaternion(me.quaternion)
      .toArray()
      .filter((_, i) => i !== 1),
  };
}
const groundDefenseUI = new GroundDefenseUI({
  T,
  scene,
  document,
  snapshot: () => snap,
  aim: () => {
    const builder = castorBuilder();
    if (!builder) return cameraPlacement(0.24);
    const ray = castorTopView()
      ? topViewRay(T, camera, topCursor)
      : { origin: camera.position, direction: camera.getWorldDirection(new T.Vector3()) };
    return aimPlacement(builder, ray.origin, ray.direction, 0.24);
  },
  foot: () => {
    const builder = castorBuilder();
    if (builder) return builder;
    const b = selfBase();
    return b && { ...b, ...baseWorld(b) };
  },
  builder: castorBuilder,
  fortificationModel: (st) => makeFortificationStation(T, st),
  serverNow: () => Date.now() + clockOffset,
  enabled: () => canCapture() && !placingEquipment,
  captureMouse,
  available: () =>
    joined && !spectating && !respawnAt && ((onFoot && !myVehicle) || !!castorBuilder()),
  command: async (body) => {
    try {
      accept(
        await api('ground-defense', {
          id,
          epoch: snap.base.epoch,
          ground: groundReport(),
          ...body,
        }),
      );
      return true;
    } catch (error) {
      notify(error.message, 3);
      return false;
    }
  },
  notify,
  releaseMouse,
});
mountChangelog({
  dialog: $('changelogDialog'),
  trigger: $('changelogOpen'),
  close: $('changelogClose'),
  list: $('changelogEntries'),
  document,
  onOpen: () => {
    releaseMouse();
    clearControls();
  },
});
{
  const report = renderInfo(T, renderer).join('\n');
  $('renderInfoText').textContent = report;
  $('renderInfoCopy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(report);
      $('renderInfoCopy').textContent = 'Copié';
    } catch {
      $('renderInfoCopy').textContent = 'Copie impossible : sélectionnez le texte';
    }
  };
  if (!renderer.isWebGPURenderer)
    notify(
      'La 3D n’est pas disponible dans ce navigateur : l’affichage est simplifié. Activez l’accélération matérielle de Chrome.',
      12,
    );
}
function launchWave() {
  if (snap?.phase === 'lost') return action('reset', { epoch: snap.base.epoch });
  if (!snap?.mission_started) return action('start');
  if (snap.preparation) return action('start', { preparation: snap.preparation.id });
}
$('start').onclick = launchWave;
addEventListener('keydown', (event) => {
  if ($('changelogDialog').open || $('waveCouncil').open) return; // Escape closes the native dialog.
  if (event.code === 'Escape' && flightTuningUI.opened) {
    flightTuningUI.close(false);
    return;
  }
  if (!joined || spectating) return;
  if (event.code === 'Escape') {
    groundDefenseUI.cancel();
    debugTools.cancel();
    if (purchaseUI.opened) {
      purchaseUI.close();
      return;
    }
    if (vipUI.opened) {
      vipUI.close();
      return;
    }
    if (upgradeUI.opened) {
      upgradeUI.close();
      return;
    }
    if (bedUI.opened) {
      bedUI.close();
      return;
    }
    if (bankUI.opened) {
      bankUI.close();
      return;
    }
    cancelPlacement();
    $('shop').classList.add('hidden');
    releaseMouse();
    if (sheetOpen('papers')) $('paperClose').click();
    return;
  }
  if (
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) ||
    event.target.isContentEditable ||
    event.metaKey ||
    event.altKey
  )
    return;
  const interactionKey = gameKey(event);
  if (event.code === 'Tab' && !event.repeat && !waveCouncil.button.hidden && canCapture()) {
    event.preventDefault();
    waveCouncil.button.click();
    return;
  }
  if (interactionKey === 'KeyN' && !event.repeat) {
    event.preventDefault();
    toggleBank();
    return;
  }
  if (
    flightTuningUI.opened ||
    bankUI.opened ||
    bedUI.opened ||
    purchaseUI.opened ||
    vipUI.opened ||
    upgradeUI.opened
  )
    return;
  if (interactionKey === 'KeyG') {
    if (!event.repeat && heavenRefuses()) return;
    if (groundDefenseUI.handleWheelKey(interactionKey, true, event.repeat)) event.preventDefault();
    return;
  }
  // Build tools: the click places (src/defenses/client/ground-defense-ui.ts); R orients, except from
  // the Castor volant, whose drops follow the helicopter's heading.
  if (groundDefenseUI.active && canCapture() && interactionKey === 'KeyR') {
    event.preventDefault();
    if (!event.repeat && myVehicle?.type !== 'flyingcastor')
      groundDefenseUI.rotation += Math.PI / 4;
    return;
  }
  if (interactionKey === 'KeyV' && myVehicle?.type === 'flyingcastor' && !event.repeat) {
    event.preventDefault();
    airViewOn = !airViewOn;
    if (!airViewOn) resetMouseAim();
    notify(
      airViewOn
        ? 'Vue verticale · ' +
            (crewSeat === 'pilot'
              ? 'pilotage au clavier, A/E : tourner'
              : 'largage sous l’appareil')
        : 'Vue de vol du Castor volant',
      2,
    );
    return;
  }
  if (interactionKey === 'KeyV' && myVehicle?.type === 'castor' && !event.repeat) {
    event.preventDefault();
    castorTacticalView = !castorTacticalView;
    resetTopCursor(topCursor);
    notify(
      castorTacticalView
        ? 'Vue de dessus · la souris déplace le viseur au sol'
        : 'Vue de conduite du Castor',
      2,
    );
    return;
  }
  const exitAction = equipmentExitAction({
    key: interactionKey,
    repeat: event.repeat,
    vehicle: myVehicle,
    turret: turretIndex,
    dead: !!respawnAt,
    formOpen: sheetOpen('papers'),
  });
  if (exitAction) {
    event.preventDefault();
    vehicleAction(exitAction, { state: localMotion() });
    return;
  }
  if (interactionKey === 'KeyP' && !respawnAt && !event.repeat) {
    event.preventDefault();
    toggleShop();
    return;
  }
  // Space on foot: open the parachute when falling, else jump (office and purgatory).
  let jumped = false;
  if (
    interactionKey === 'Space' &&
    !event.repeat &&
    respawnAt &&
    soulArena &&
    !sheetOpen('papers') &&
    $('flightSettingsPanel').classList.contains('hidden') &&
    (jumped = jumpPurgatory())
  ) {
    event.preventDefault();
    sound.play('dash', camera.position, { ref: 8 });
    return;
  }
  if (
    interactionKey === 'Space' &&
    !event.repeat &&
    onFoot &&
    !myVehicle &&
    turretIndex < 0 &&
    !respawnAt &&
    !sheetOpen('papers') &&
    !sheetOpen('bedPanel') &&
    !sheetOpen('purchasePanel') &&
    $('flightSettingsPanel').classList.contains('hidden') &&
    $('bank').classList.contains('hidden') &&
    $('shop').classList.contains('hidden') &&
    (toggleParachute(selfBase()) || (jumped = jumpWalker(selfBase())))
  ) {
    event.preventDefault();
    sound.play('dash', camera.position, { ref: 8 });
    if (jumped) return;
    notify(
      selfBase().parachute
        ? 'Parachute ouvert · Espace pour replier'
        : 'Chute libre · Espace pour ouvrir',
      2,
    );
    return;
  }
  if (/^Digit[1-7]$/.test(event.code) && !event.repeat && canCapture() && myVehicle && !respawnAt) {
    const seat = VEHICLES[myVehicle.type].seats[Number(event.code.slice(-1)) - 1];
    if (seat && seat !== crewSeat) {
      event.preventDefault();
      action('seat-request', { seat });
    }
    return;
  }
  if (!controlFocus.active) return;
  const code = interactionKey;
  const contextual = contextKey(
    { type: myVehicle?.type, seat: crewSeat, turret: turretIndex >= 0 },
    code,
  );
  if (contextual) {
    event.preventDefault();
    // Held key: advanceFuse() sweeps the distance every frame until release.
    keyBindings.set(event.code, code);
    keys[code] = true;
    return;
  }
  keyBindings.set(event.code, code);
  if (
    [
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'Space',
      'KeyZ',
      'KeyW',
      'KeyS',
      'KeyQ',
      'KeyD',
      'KeyA',
      'KeyE',
      'KeyC',
      'ShiftLeft',
      'ShiftRight',
      'ControlLeft',
      'ControlRight',
    ].includes(code)
  )
    event.preventDefault();
  keys[code] = true;

  if (stations[turretIndex]?.kind === 'dca' && ['BracketLeft', 'BracketRight'].includes(code)) {
    flakRange = fuseRange(flakRange + (code === 'BracketRight' ? FLAK.step : -FLAK.step));
  }
  // R changes the tank gun's shell (HE ↔ AP); it never kills (former test shortcut).
  if (code === 'KeyR' && !event.repeat && tankCannonSeat()) {
    const ammo = myVehicle.supplies?.ammo || {};
    selectedShell = availableShell(ammo, selectedShell === 'he' ? 'ap' : 'he') || selectedShell;
  }
  if (code === 'Space' && !event.repeat) contextHUD.reveal();
});
addEventListener('keyup', (event) => {
  const code = keyBindings.get(event.code) || gameKey(event);
  if (groundDefenseUI.handleWheelKey(code, false)) event.preventDefault();
  keys[code] = false;
  keyBindings.delete(event.code);
});
addEventListener('blur', clearControls);
for (const b of document.querySelectorAll('[data-key]')) {
  b.onpointerdown = (e) => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    if (!canCapture()) return;
    keys[b.dataset.key] = true;
  };
  b.onpointerup = b.onpointercancel = () => (keys[b.dataset.key] = false);
}
let nextSync = 0;
setInterval(async () => {
  if (!joined || pending || vehicleBusy || reconnecting || performance.now() < nextSync) return;
  if (globalThis.MOUCHERON_UDP && peerMotion?.closed) return;
  pending = true;
  nextSync = performance.now() + (respawnAt || onFoot ? 100 : 250);
  try {
    accept(
      await api('sync', {
        id,
        mode: myVehicle
          ? crewSeat === 'pilot'
            ? 'flight'
            : 'crew'
          : turretIndex >= 0
            ? 'turret'
            : onFoot
              ? 'foot'
              : 'flight',
        state: localMotion(),
        signalSince,
        damageSince: damageSeen,
        soulInput: respawnAt ? soulIntent() : null,
        baseInput: onFoot && !respawnAt ? baseIntent() : null,
        ground: groundReport(),
      }),
    );
  } catch (e) {
    // A refused burst (429) is not a lost connection: the next sync retries.
    if (e.status === 429 || reconnecting) return;
    $('net').textContent = globalThis.MOUCHERON_UDP
      ? '● CONNEXION INTERROMPUE — RECHARGEZ'
      : '● RECONNEXION…';
  } finally {
    pending = false;
  }
}, 50);
setInterval(() => {
  if (joined) peerMotion?.send(localMotion());
}, 50);
setInterval(() => {
  if (joined) peerMotion?.measure().catch(() => {});
}, 2000);
addEventListener('pagehide', () => (peerMotion?.leave ? peerMotion.leave() : peerMotion?.stop()));
document.addEventListener('visibilitychange', () => {
  if (!document.hidden)
    for (const a of [baseArena, soulArena])
      if (a) a.time = Math.max(a.time, Date.now() + clockOffset);
});
let msgUntil = 0;
function notify(m, t = 2) {
  $('notice').textContent = m;
  msgUntil = performance.now() + t * 1000;
}
function crash() {
  if (deathPending) return;
  if (!spectating) freezeObservation('office');
  respawnAt = 1;
  deathPending = true;
  aircraftFire.invalidate();
  gunSalvos.clear();
  hp = 0;
  shooting = false;
  me.visible = false;
  submitDeath();
}
async function submitDeath() {
  if (!deathPending) return;
  try {
    accept(
      await api('death', {
        id,
        incarnation: snap?.pilots.find((p) => p.id === id)?.incarnation,
        state: localMotion(),
      }),
    );
  } catch (e) {
    notify('Connexion au purgatoire…', 2);
  }
}
setInterval(() => {
  if (deathPending) submitDeath();
}, 1500);
function respawn() {
  me.position.copy(spawnPos);
  me.quaternion.identity();
  vel.set(0, 0, -MAP.metres(25));
  omega.set(0, 0, 0);
  hp = 100;
  wing = 1;
  engine = 1;
  gas = 0.65;
  respawnAt = 0;
  resetMouseAim();
  onFoot = true;
  boardingOpen = false;
  me.visible = false;
  notify('De retour à pied à la base', 2);
}
function renderPurgatory() {
  const dead = !!respawnAt && !spectating;
  if (dead || onFoot) $('crosshair').classList.remove('hidden');
  document.querySelector('.bottomkeys').classList.toggle('hidden', dead || onFoot);
  for (const x of ['crosshair', 'flight', 'radar'])
    $(x).classList.toggle(
      'hidden',
      spectating ||
        (x === 'crosshair'
          ? false
          : dead || (x !== 'radar' && onFoot && turretIndex < 0 && !myVehicle)),
    );
  if (turretIndex >= 0 || (myVehicle && crewSeat !== 'pilot')) $('flight').classList.add('hidden');
  for (const x of ['phaseBox', 'actions', 'players'])
    $(x).classList.toggle('hidden', dead || (onFoot && x === 'actions'));
  if (!dead) {
    soulStatus.clear();
    soulBody = null;
    renderPaper();
    return;
  }
  const q = snap?.souls || [],
    i = q.findIndex((x) => x.entity === id && x.kind === 'player'),
    self = q[i];
  if (self && !soulBody) {
    const p = self.body || soulSlot(i);
    soulBody = { x: p.x, z: p.z, vx: p.vx || 0, vz: p.vz || 0, face: p.face ?? Math.PI };
  }
  renderPaper();
}
// Paper dossier state.
let paperShown = false,
  paperLingerUntil = 0,
  paperLingerTimer = 0;
let soulBody = null,
  signatureForm = -1,
  signaturePoints = [],
  signaturePointer = null;
const sig = $('signature'),
  ink = sig.getContext('2d');
function inkReady() {
  let length = 0;
  for (let i = 1; i < signaturePoints.length; i++)
    if (signaturePoints[i][2])
      length += Math.hypot(
        signaturePoints[i][0] - signaturePoints[i - 1][0],
        signaturePoints[i][1] - signaturePoints[i - 1][1],
      );
  return signaturePoints.length >= 2 && length > 0.12;
}
function clearSignature() {
  const pointer = signaturePointer;
  signaturePointer = null;
  if (pointer !== null && sig.hasPointerCapture?.(pointer)) sig.releasePointerCapture(pointer);
  signaturePoints = [];
  if ($('inkState')) $('inkState').textContent = paperInkHint();
  ink.clearRect(0, 0, sig.width, sig.height);
  $('signSubmit').disabled = true;
}
function signaturePoint(e) {
  const r = sig.getBoundingClientRect();
  return [
    T.MathUtils.clamp((e.clientX - r.left) / r.width, 0, 1),
    T.MathUtils.clamp((e.clientY - r.top) / r.height, 0, 1),
  ];
}
function redrawInk() {
  ink.clearRect(0, 0, sig.width, sig.height);
  ink.strokeStyle = '#183832';
  ink.lineWidth = 2.8;
  ink.lineCap = 'round';
  ink.lineJoin = 'round';
  ink.beginPath();
  for (let i = 0; i < signaturePoints.length; i++) {
    const p = signaturePoints[i],
      x = p[0] * sig.width,
      y = p[1] * sig.height;
    if (!p[2]) ink.moveTo(x, y);
    else {
      const previous = signaturePoints[i - 1];
      ink.quadraticCurveTo(
        previous[0] * sig.width,
        previous[1] * sig.height,
        (previous[0] + p[0]) * 0.5 * sig.width,
        (previous[1] + p[1]) * 0.5 * sig.height,
      );
    }
  }
  ink.stroke();
  $('signSubmit').disabled = !inkReady() || boardingBusy;
  $('inkState').textContent = inkReady() ? 'Relâchez pour signer' : paperInkHint();
}
sig.onpointerdown = (e) => {
  e.preventDefault();
  if (boardingBusy || boardingSelectionBusy || signaturePointer !== null) return;
  signaturePointer = e.pointerId;
  try {
    sig.setPointerCapture(e.pointerId);
  } catch {}
  const p = signaturePoint(e);
  signaturePoints.push([...p, 0]);
};
sig.onpointermove = (e) => {
  if (signaturePointer !== e.pointerId) return;
  const p = signaturePoint(e),
    previous = signaturePoints.at(-1);
  if (previous && Math.hypot(p[0] - previous[0], p[1] - previous[1]) < 0.003) return;
  signaturePoints.push([...p, 1]);
  if (signaturePoints.length > 180)
    signaturePoints = signaturePoints.filter(
      (p, i, a) => !p[2] || i % 2 === 0 || i === a.length - 1,
    );
  sound.play('paper', paperSource(), { key: 'pen', cooldown: 0.09, level: 0.45, ref: 6 });
  redrawInk();
};
sig.onpointerup = (e) => {
  if (signaturePointer !== e.pointerId) return;
  const p = signaturePoint(e),
    previous = signaturePoints.at(-1);
  if (previous && Math.hypot(p[0] - previous[0], p[1] - previous[1]) >= 0.003) {
    signaturePoints.push([...p, 1]);
    redrawInk();
  }
  signaturePointer = null;
  if (inkReady()) submitPaper();
};
sig.onpointercancel = () => clearSignature();
sig.onlostpointercapture = () => {
  signaturePointer = null;
};
$('paperClose').onclick = (event) => {
  if (boardingBusy) return;
  boardingOpen = false;
  clearSignature();
  paperContext = '';
  if (respawnAt) paperSuppressed = true;
  renderPaper();
  if (event?.isTrusted) captureMouse();
};
$('signSubmit').onclick = submitPaper;
let paperSuppressed = true;
let paperSubmission = null;
// Paper dossier (docs/ui-guidelines.md): every document is signed as it is; only
// workshop orders ask for a motive.
function paperInkHint() {
  return 'Signez librement dans le cadre';
}
const contractBook = new ContractBook();
const documents = Object.fromEntries(
  ['equipment', 'boarding', 'purgatory', 'change', 'exchange-request', 'exchange-accept'].map(
    (context) => [context, CONTRACTS[contractKey(context)]],
  ),
);
let activeTransfer = null;

function paperSource() {
  if (respawnAt) return { x: 0, y: 1.5, z: -1 };
  return camera.position
    .clone()
    .add(new T.Vector3(0, 0, -MAP.metres(2)).applyQuaternion(camera.quaternion));
}
function renderPaper() {
  if (!joined || !snap) {
    $('papers').classList.add('hidden');
    $('paperBackdrop').classList.add('hidden');
    return;
  }
  let context = '',
    index = 0,
    eligible = false;
  const pilot = snap.pilots.find((p) => p.id === id);
  if (activeTransfer) {
    context = activeTransfer.recipient
      ? activeTransfer.status === 'offered'
        ? 'exchange-accept'
        : 'exchange-request'
      : 'change';
    eligible = boardingOpen;
    index = 0;
  } else if (respawnAt) {
    const body = soulArena?.bodies.find((b) => b.entity === id && !b.gone);
    const owner = soulArena && deskOccupant(soulArena);
    eligible = !!body && owner?.id === body.id;
    // The papers open only from the clipboard (openPurgatoryPapers), never by
    // walking into the window's zone.
    if (!eligible) paperSuppressed = true;
    context = 'purgatory';
    index = body?.paper || 0;
    eligible = eligible && !paperSuppressed;
  } else if (onFoot && !myVehicle && turretIndex < 0) {
    if (selectedEquipment !== null) {
      context = 'equipment';
      index = pilot?.state.equipmentBoarding?.paper || 0;
      eligible =
        boardingOpen &&
        pilot?.state.equipmentBoarding?.station === selectedEquipment &&
        stationAccess(baseWorld(selfBase() || { x: 1e6, z: 1e6 }), stations[selectedEquipment]);
    } else {
      context = 'boarding';
      index = pilot?.board_paper || 0;
      const v = snap.vehicles?.find((v) => v.id === selectedVehicle);
      eligible =
        boardingOpen &&
        !!v &&
        vehicleAccess(baseWorld(selfBase() || { x: 1e6, z: 1e6 }), v, selectedSeat);
    }
  }
  if (boardingBusy && paperSubmission) {
    context = paperSubmission.context;
    index = paperSubmission.index;
    eligible = true;
  }
  const visible =
    !bankUI.opened &&
    !bedUI.opened &&
    !purchaseUI.opened &&
    !vipUI.opened &&
    !upgradeUI.opened &&
    !boardingSelectionBusy &&
    eligible &&
    index < documents[context]?.length;
  $('paperClose').disabled = boardingBusy;
  paperShown = visible;
  // A stamped or refused sheet stays a moment on screen while the game goes on.
  const lingering = !visible && performance.now() < paperLingerUntil;
  $('papers').classList.toggle('hidden', !visible && !lingering);
  $('papers').classList.toggle('leaving', lingering);
  if (!visible) {
    if (lingering && !paperLingerTimer)
      paperLingerTimer = setTimeout(
        () => {
          paperLingerTimer = 0;
          renderPaper();
        },
        paperLingerUntil - performance.now() + 20,
      );
    if (!boardingBusy && !lingering) $('paperStamp').classList.remove('printed', 'refused');
    return;
  }
  if (controlFocus.active || document.pointerLockElement === canvas) releaseMouse();
  const key =
    boardingBusy && paperSubmission
      ? paperSubmission.key
      : context +
        ':' +
        index +
        ':' +
        id +
        ':' +
        (activeTransfer?.id || (context === 'equipment' ? selectedEquipment : selectedVehicle)) +
        ':' +
        (pilot?.incarnation || 0) +
        ':' +
        (pilot?.board_paper || 0) +
        ':' +
        (pilot?.state.boarding?.token || pilot?.state.equipmentBoarding?.token || '');
  if (paperContext !== key) {
    $('paperStamp').classList.remove('printed', 'refused');
    paperContext = key;
    signatureForm = index;
    $('paperMessage').textContent = '';
    clearSignature();
    redrawInk();
  }
  const doc = contractBook.get(
      contractKey(
        context,
        activeTransfer
          ? activeTransfer.requester === id
            ? activeTransfer.to_seat
            : activeTransfer.from_seat
          : selectedSeat,
        context === 'equipment'
          ? stations[selectedEquipment]?.kind
          : snap?.vehicles.find((v) => v.id === (activeTransfer?.vehicle || selectedVehicle))?.type,
      ),
      index,
      key,
    ),
    total = documents[context].length;
  $('paperTitle').textContent = doc.title;
  $('paperCode').textContent = doc.code + ' / ' + room;
  $('paperIssuer').textContent =
    context !== 'purgatory'
      ? 'Base Alpha · Service des mini-pilotes'
      : 'Guichet de Saint Pierre · Service des âmes';
  $('paperBody').textContent = doc.text;
  $('paperOwner').textContent = pilot?.name || 'Pilote';
  $('paperVehicle').textContent = activeTransfer
    ? SEAT_NAMES[activeTransfer.from_seat] + ' ↔ ' + SEAT_NAMES[activeTransfer.to_seat]
    : context === 'equipment'
      ? stationLabel(stations[selectedEquipment])
      : context === 'boarding'
        ? (VEHICLES[snap.vehicles?.find((v) => v.id === selectedVehicle)?.type]?.name ||
            'Appareil') +
          ' · ' +
          SEAT_NAMES[selectedSeat]
        : 'Retour à la base Alpha';
  $('paperProgress').textContent = `${index + 1} sur ${total}`;

  $('signSubmit').disabled = !inkReady() || boardingBusy;
  $('signSubmit').textContent = boardingBusy
    ? 'Signature apposée…'
    : context !== 'purgatory' && index === 1
      ? 'Signer et monter à bord →'
      : context === 'purgatory' && index === 2
        ? 'Signer et revenir à la base →'
        : 'Déposer le document signé →';
}
async function submitPaper() {
  if (boardingBusy || !inkReady()) return;
  const signature = true;
  paperSubmission = {
    context: activeTransfer
      ? activeTransfer.recipient
        ? activeTransfer.status === 'offered'
          ? 'exchange-accept'
          : 'exchange-request'
        : 'change'
      : respawnAt
        ? 'purgatory'
        : selectedEquipment !== null
          ? 'equipment'
          : 'boarding',
    index: signatureForm,
    key: paperContext,
    vehicle: selectedVehicle,
    seat: selectedSeat,
    station: selectedEquipment,
    request: activeTransfer?.id,
  };
  boardingBusy = true;
  $('paperMessage').textContent = 'Signature apposée · Transmission du document';
  stamp($('paperStamp'), 'APPROUVÉ');
  sound.play('stamp', paperSource(), { ref: 8 });
  renderPaper();
  try {
    const response = api(
      activeTransfer
        ? 'seat-sign'
        : respawnAt
          ? 'sign'
          : selectedEquipment !== null
            ? 'equipment-sign'
            : 'vehicle-sign',
      {
        id,
        form: paperSubmission.index + 1,
        signature,
        ground: groundReport(),
        vehicle: paperSubmission.vehicle,
        seat: paperSubmission.seat,
        station: paperSubmission.station,
        request: paperSubmission.request,
      },
    );
    const result = await response;
    paperSubmission = null;
    if (activeTransfer) boardingOpen = false;
    accept(result);
    $('paperMessage').textContent = 'Document validé · Classé dans votre dossier';
    paperLingerUntil = performance.now() + 900;
  } catch (e) {
    clearSignature();
    $('paperStamp').classList.remove('printed', 'refused');
    $('paperMessage').textContent = e.message;
  } finally {
    boardingBusy = false;
    paperSubmission = null;

    renderPaper();
    // The dossier is done (boarded, seat changed, back from the purgatory): the
    // mouse is captured again even while the stamped sheet is still leaving.
    if (!paperShown) captureMouse();
  }
}
// The purgatory's decor: an administration on a cloud (docs/purgatory-scene.md).
const purgatory = createPurgatoryScene(T, {
  box: pm,
  shaders: !!renderer.isWebGPURenderer,
});
// One world (src/office/arena-frame.ts): the purgatory's place is part of the office's scene,
// drawn when the camera is in Saint Pierre's sky (setSkyView), and its cloud and counter
// are solids like the office's (aircraft land on the cloud, walkers stand on it).
scene.add(purgatory.place);
purgatory.place.visible = false;
// Souls and the queue's insects belong to the purgatory's place (world coordinates).
const purgScene = purgatory.place,
  purgColliders = purgatory.colliders;
colliders.push(...purgColliders);
const officeLook = { background: scene.background, fog: scene.fog, fogNode: scene.fogNode };
let skyView = false;
function setSkyView(on) {
  if (on === skyView) return;
  skyView = on;
  purgatory.place.visible = on;
  office.root.visible = !on;
  for (const light of scene.children)
    if (light.isHemisphereLight || light.isDirectionalLight) light.visible = !on;
  scene.background = on ? purgatory.look.background : officeLook.background;
  scene.fog = on ? purgatory.look.fog : officeLook.fog;
  scene.fogNode = on ? purgatory.look.fogNode : officeLook.fogNode;
}
// Where this player's flight came up from the office (null: it never did).
let flightEntry = null;
/** Sky passage of the local flight: true when it was moved back over the room. */
function flightPassage(previousY, p) {
  const base = OFFICE_LAYOUT.base;
  const passage = skyPassage(previousY, p, flightEntry, OFFICE_LAYOUT.bounds, {
    x: base.originX,
    z: base.originZ,
  });
  flightEntry = passage.entry;
  if (passage.crossed === 'up') notify('Au-dessus des nuages · le ciel de Saint Pierre', 3);
  return passage.moved;
}
// Saint Pierre's cloud lies in the office's world (src/office/arena-frame.ts): same camera range.
const purgCamera = new T.PerspectiveCamera(62, innerWidth / innerHeight, 0.00005, 40),
  soulMeshes = new Map();
const soulStatus = new InsectStatus(T, purgScene, { scale: PURGATORY_FRAME.unit });
/** World position of a point of the purgatory arena, `up` local units above its floor. */
const purgWorld = (p, up = 0) =>
  arenaWorld(PURGATORY_FRAME, {
    x: p.x,
    z: p.z,
    y: PURGATORY_FRAME.originY + up * PURGATORY_FRAME.unit,
  });
// The purgatory's posts are used like the office's (docs/purgatory-scene.md): the
// guard (within his reach, without a pass) and the clipboard of the window where
// Saint Pierre serves us. Under the crosshair (or the free cursor), the usable one
// is outlined in signal blue; a click uses it. Nothing else is ever outlined.
const purgatoryPosts = [
  {
    object: purgatory.guard,
    usable: (body) => !body.vip && nearVipGuard(body) && !vipUI.opened,
    use: openVipPass,
  },
  ...['desk', 'vip'].map((window) => ({
    object: purgatory.clipboards[window],
    usable: (body) => !sheetOpen('papers') && clipboardWindow(soulArena, body) === window,
    use: openPurgatoryPapers,
  })),
];
let aimedPurgatory = null;
const purgatoryRay = new T.Raycaster();
function openPurgatoryPapers() {
  paperSuppressed = false;
  renderPaper();
  return true;
}
// An aircraft standing in Saint Pierre's sky (on the cloud), with a free seat and
// within reach: a soul climbs aboard and lives again (docs/purgatory-sky.md).
const boardingPosts = new Map();
function soulBoardingPosts(body) {
  const at = new T.Vector3().copy(purgWorld(body));
  const posts = [];
  for (const v of snap?.vehicles || []) {
    const model = fleetModels.get(v.id);
    if (!model?.visible || !(v.state.hp > 0) || !inSky(v.state.p?.[1] ?? 0)) continue;
    const taken = new Set((v.seats || []).map((s) => s.seat));
    if (!VEHICLES[v.type]?.seats.some((seat) => !taken.has(seat))) continue;
    if (at.distanceTo(new T.Vector3().fromArray(v.state.p)) > MAP.metres(8)) continue;
    let post = boardingPosts.get(v.id);
    if (!post || post.object !== model) {
      post = {
        object: model,
        usable: () => true,
        use: () => {
          action('soul-board', { vehicle: v.id });
          return true;
        },
      };
      boardingPosts.set(v.id, post);
    }
    posts.push(post);
  }
  return posts;
}
function updateAimedPurgatory() {
  const body = vipSelf();
  let next = null;
  const usable = body
    ? [...purgatoryPosts.filter((post) => post.usable(body)), ...soulBoardingPosts(body)]
    : [];
  if (usable.length) {
    const rect = canvas.getBoundingClientRect();
    const free = document.pointerLockElement !== canvas && aimMouse;
    purgCamera.updateMatrixWorld();
    purgatoryRay.setFromCamera(
      new T.Vector2(
        free ? ((aimMouse[0] - rect.left) / rect.width) * 2 - 1 : 0,
        free ? 1 - ((aimMouse[1] - rect.top) / rect.height) * 2 : 0,
      ),
      purgCamera,
    );
    const hit = purgatoryRay.intersectObjects(
      usable.map((post) => post.object),
      true,
    )[0];
    next = hit ? usable.find((post) => post.object.getObjectById(hit.object.id)) : null;
  }
  if (next !== aimedPurgatory) {
    aimedPurgatory?.highlight.hide();
    if (next) {
      next.highlight ??= new PostHighlight(T, next.object, {
        seats: [],
        local: [0, 0, 0],
        radius: 0,
        outline: { meshes: [] },
      });
      next.highlight.show();
    }
  }
  aimedPurgatory = next;
}
function soulSlot(i) {
  return { x: i % 2 ? 1.1 : -1.1, z: 3 + Math.floor(i / 2) * 2.8 };
}
function soulImpact(e) {
  if (e.kind === 'stamp') sound.play('stamp', purgWorld(e, 1.2), { ref: 7 });
}
// The soul jumps and walks exactly like the office walker (src/office/sortie.ts stepWalker).
function jumpPurgatory() {
  const self = soulArena?.bodies.find((b) => b.kind === 'player' && b.entity === id && !b.gone);
  return !!self && jumpWalker(self);
}
function physicalPurgatory(dt, now) {
  if (!soulArena || !snap) return;
  const self = soulArena.bodies.find((b) => b.kind === 'player' && b.entity === id && !b.gone);
  if (!self) return;
  self.input = soulIntent();
  self.inputAt = soulArena.time;
  remoteBodies(soulArena, 'soul');
  advancePurgatory(soulArena, soulArena.time + dt * 1000, id);
  stepWalker(self, dt, walkers(), PURGATORY_FRAME);

  soulBody = { x: self.x, z: self.z, vx: self.vx, vz: self.vz, face: self.face };
  for (const event of snap.arena?.events || [])
    if (event.id > soulEventSeen) {
      soulEventSeen = event.id;
      if (event.origin !== id && Date.now() + clockOffset - event.at < 1000) soulImpact(event);
    }
  // Saint Pierre walks behind the counter to the window he serves.
  const served = deskOccupant(soulArena);
  purgatory.update(dt, now, {
    saintX: saintWindowX(served),
    vip: !!self.vip,
    servedAt: served ? { x: served.x, z: served.z } : null,
    stamping: served?.kind === 'enemy' && served.served > 0,
    ...staffSouls(soulArena),
  });
  const active = new Set();
  for (const b of soulArena.bodies) {
    if (b.gone || isStaff(b.enemyType)) continue;
    active.add(b.id);
    let g = soulMeshes.get(b.id);
    if (!g) {
      g =
        b.kind === 'player' ? makeWalker(b.entity, WALK_WORLDS.purgatory) : soulInsect(b.enemyType);
      g.position.copy(purgWorld(b));
      purgScene.add(g);
      soulMeshes.set(b.id, g);
    }
    const floorY = b.y ?? PURGATORY_FRAME.originY;
    const at = purgWorld(b);
    g.position.x += (at.x - g.position.x) * (1 - Math.exp(-20 * dt));
    g.position.z += (at.z - g.position.z) * (1 - Math.exp(-20 * dt));
    // Height is not eased for our own body (it is simulated every frame): a jump keeps its apex.
    if (b.kind === 'player')
      g.position.y =
        b.entity === id
          ? floorY
          : g.position.y + (floorY - g.position.y) * (1 - Math.exp(-30 * dt));
    if (b.kind === 'player') {
      const speed = poseWalker(g, b, dt, {
        falling: b.grounded === false,
        vy: (b.vy || 0) / MAP.ratio,
      });
      if (b.grounded !== false) walkerSteps(b, speed, purgWorld(b, 0.1), 'step:' + b.id, 6);
    } else {
      // Insects hover in the queue.
      g.rotation.x = Math.sin(now * 0.009 + b.id) * 0.06;
      g.position.y = purgatory.hover + Math.sin(now * 0.008 + b.id) * 0.08 * PURGATORY_FRAME.unit;
    }
  }
  for (const b of soulArena.bodies)
    if (b.kind === 'enemy' && !b.gone && !isStaff(b.enemyType)) {
      const g = soulMeshes.get(b.id);
      // A long queue stands still beyond the first places, which are the ones in view.
      if (b.z < ANIMATED_QUEUE)
        g?.userData.animate?.(dt, { speed: walkSpeed(WALK_WORLDS.purgatory, b) });
      if (g) soulStatus.update(b.id, g, b.health, b.maxHealth || 100, purgCamera, now / 1000);
    }
  const statusKeep = new Set(
    soulArena.bodies.filter((b) => b.kind === 'enemy' && !b.gone).map((b) => b.id),
  );
  staffStatus(soulArena, purgCamera, now, statusKeep);
  soulStatus.keep(statusKeep);
  for (const [k, g] of soulMeshes)
    if (!active.has(k)) {
      purgScene.remove(g);
      g.traverse((o) => {
        // The player character's geometry and texture are shared by everyone.
        if (o.userData.meshyShared) return;
        o.geometry?.dispose();
        if (o.material?.map) o.material.map.dispose();
      });
      soulMeshes.delete(k);
    }
  const rendered = soulMeshes.get(self.id)?.position || new T.Vector3().copy(purgWorld(self));
  groundCamera(purgCamera, rendered, dt, true);
  renderPurgatory();
}
// The queue's places that are animated (arena units from the desk): the rest stand still.
const ANIMATED_QUEUE = 48 * QUEUE_SPACING;
const turrets = [];
let stations = [];

function reconcileEquipment(next) {
  // Stable slot indices are assigned transactionally by the shared room.
  for (let i = 0; i < turrets.length; i++)
    if (
      !next[i] ||
      next[i].kind !== turrets[i]?.userData.kind ||
      next[i].slot !== turrets[i]?.userData.slot
    ) {
      const gun = turrets[i];
      if (!gun) continue;
      scene.remove(gun);
      // Meshy geometry (howitzer, Castor parts) is shared by every instance.
      gun.traverse((o) => o.userData.meshyShared || o.geometry?.dispose());
      const at = colliders.indexOf(gun.userData.collider);
      if (at >= 0) colliders.splice(at, 1);
      gun.userData.highlight?.dispose();
      turrets[i] = null;
    }
  stations = next;
  for (const [i, st] of stations.entries()) {
    if (turrets[i] || st.kind === 'retired') continue;
    const gun = isFixedDca(st.kind)
      ? makeFixedDca(T, st)
      : isFortification(st.kind)
        ? makeFortificationStation(T, st)
        : installationModel(st);
    scene.add(gun);
    gun.rotation.y = st.angle || 0;
    gun.userData.kind = st.kind;
    gun.userData.slot = st.slot;
    const radius = isFortification(st.kind) ? FORTIFICATIONS.antitank.footprint : MAP.metres(2);
    const collider =
      st.kind === 'refuel' || st.kind === 'bed'
        ? makeInstallationCollider(T, gun)
        : isFixedDca(st.kind)
          ? makeInstallationCollider(T, gun.userData.baseMesh)
          : new T.Box3(
              new T.Vector3(st.x - radius, st.y, st.z - radius),
              new T.Vector3(
                st.x + radius,
                st.y +
                  (st.kind === 'antitank'
                    ? MAP.metres(2.2)
                    : isFortification(st.kind)
                      ? 0.04
                      : MAP.metres(0.8)),
                st.z + radius,
              ),
            );
    colliders.push(collider);
    gun.userData.collider = collider;
    const person = humanoid('#91b4a0');
    person.scale.setScalar(1.8 / 2.46);
    person.position.fromArray(gun.userData.seat || [0, -0.75, 1]);
    person.rotation.y = Math.PI;
    (gun.userData.yaw || gun).add(person);
    person.visible = false;
    gun.userData.person = person;
    gun.userData.shotAt = 0;
    turrets[i] = gun;
  }
}
const tankCannonSeat = () => myVehicle?.type === 'tank' && crewSeat === 'cannon';
function clampTurretPitch(value, min, max) {
  const antiAir =
    isFixedDca(stations[turretIndex]?.kind) ||
    (myVehicle?.type === 'flaktruck' && crewSeat === 'cannon');
  return T.MathUtils.clamp(value, antiAir ? FLAK.minPitch : min, antiAir ? FLAK.maxPitch : max);
}
function turretDirection(aim = turretAim) {
  return new T.Vector3(
    -Math.sin(aim.yaw) * Math.cos(aim.pitch),
    Math.sin(aim.pitch),
    -Math.cos(aim.yaw) * Math.cos(aim.pitch),
  );
}
function weaponDirection() {
  if (myVehicle?.type === 'castor' && crewSeat === 'pilot') return mouseDirection.clone();
  if (myVehicle?.type === 'tank' && crewSeat === 'pilot')
    return hullGunDirection(T, me.quaternion, mouseDirection);
  if (isRotorcraft(myVehicle?.type) && crewSeat === 'pilot')
    return new T.Vector3(0, 0, -1).applyQuaternion(me.quaternion);
  const d = turretDirection(
    myVehicle?.type === 'helicopter' && crewSeat === 'copilot' ? heliTurretAim : turretAim,
  );
  return myVehicle && crewSeat !== 'pilot' ? d.applyQuaternion(me.quaternion) : d;
}
// Player-facing names: only real DCA posts are called DCA.
function stationLabel(st) {
  if (!st) return 'Poste';
  return isFixedDca(st.kind)
    ? SHOP[st.kind].name
    : st.kind === 'antitank'
      ? 'Canon lourd anti-matériel'
      : st.name || FORTIFICATIONS[st.kind]?.name || 'Poste';
}
async function vehicleAction(path, extra = {}) {
  if (vehicleBusy || respawnAt) return;
  const exiting = path === 'vehicle-exit' || (path === 'turret' && turretIndex >= 0);
  const backup = exiting ? optimisticExit() : null;
  vehicleBusy = true;
  try {
    const result = await api(path, {
      id,
      ground: groundReport(),
      damageSince: damageSeen,
      ...extra,
    });
    optimisticExitPending = false;
    accept(result, true);
    captureMouse();
  } catch (e) {
    if (backup) backup();
    notify(e.message, 3);
  } finally {
    optimisticExitPending = false;
    vehicleBusy = false;
  }
}
function optimisticExit() {
  const previous = {
    snap,
    onFoot,
    myVehicle,
    crewSeat,
    turretIndex,
    landed,
    bodies: baseArena.bodies,
  };
  const self = snap.pilots.find((p) => p.id === id),
    vehicle = myVehicle,
    pose = vehicle ? (crewSeat === 'pilot' ? localMotion() : vehicle.state) : null,
    // Out of a vehicle that touches the ground and is (nearly) still: at its door. Out of one
    // that moves, on the ground or not: where it is, carrying its speed.
    grounded = vehicle
      ? !!(crewSeat === 'pilot' ? landed : vehicle.state.landed) &&
        Math.hypot(...pose.v) <= MAP.metres(3)
      : true,
    p = vehicle
      ? grounded
        ? exitSpot({ ...vehicle, state: pose }, crewSeat, office.decor)
        : { x: pose.p[0], y: pose.p[1], z: pose.p[2] }
      : stationExit(stations[turretIndex]);
  const walkSpawn = {
    x: (p.x - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT,
    z: (OFFICE_LAYOUT.base.originZ - p.z) / ACTOR_UNIT,
    y: p.y,
    parachute: false,
    airborne: !grounded,
    vx: pose?.v[0] || 0,
    vy: pose?.v[1] || 0,
    vz: pose?.v[2] || 0,
  };
  const body = baseBody({ ...self, walkSpawn }, Date.now() + clockOffset);
  baseArena.bodies = [...baseArena.bodies.filter((b) => b.entity !== id), body];
  snap = structuredClone(snap);
  const preview = snap.pilots.find((p) => p.id === id);
  preview.mode = 'foot';
  preview.vehicle_id = null;
  preview.seat = null;
  preview.state.turret = null;
  for (const v of snap.vehicles) v.seats = v.seats.filter((s) => s.pilot !== id);
  onFoot = true;
  aircraftFire.invalidate();
  myVehicle = null;
  crewSeat = null;
  turretIndex = -1;
  landed = false;
  groundView.scene = '';
  optimisticExitPending = true;
  return () => {
    snap = previous.snap;
    onFoot = previous.onFoot;
    myVehicle = previous.myVehicle;
    crewSeat = previous.crewSeat;
    turretIndex = previous.turretIndex;
    landed = previous.landed;
    baseArena.bodies = previous.bodies;
    optimisticExitPending = false;
  };
}
function interactVehicle() {
  if (myVehicle) {
    vehicleAction('vehicle-exit', { state: localMotion() });
    return;
  }
  if (turretIndex >= 0) {
    vehicleAction('turret');
    return;
  }
  if (useAimedPost()) return;
  notify(aimedPost ? 'Ce poste est occupé.' : 'Visez le poste à occuper, puis cliquez.', 2);
}
async function chooseEquipment(index) {
  if (vehicleBusy || boardingBusy || boardingSelectionBusy) return;
  selectedEquipment = index;
  boardingOpen = false;
  boardingSelectionBusy = true;
  const timing = beginBoardingFeedback('dca', stationLabel(stations[index]));
  releaseMouse();
  renderPaper();
  try {
    timing.mark('request');
    const response = await api('equipment-select', { id, station: index, ground: groundReport() });
    timing.mark('confirmed');
    accept(response);
    boardingOpen = snap.pilots.find((p) => p.id === id)?.state.equipmentBoarding?.station === index;
    renderPaper();
  } catch (e) {
    boardingOpen = false;
    notify(e.message, 3);
    renderPaper();
  } finally {
    boardingSelectionBusy = false;
    renderPaper();
    finishBoardingFeedback(timing, boardingOpen ? 'ready' : 'failed');
  }
}
$('vehicleInteract').onclick = interactVehicle;
$('parachuteToggle').onclick = () => {
  if (toggleParachute(selfBase())) renderShop();
};
$('turretFire').onpointerdown = (e) => {
  e.preventDefault();
  e.currentTarget.setPointerCapture(e.pointerId);
  uiWeaponFire = true;
};
$('turretFire').onpointerup = $('turretFire').onpointercancel = () => (uiWeaponFire = false);
// Castor volant vertical view: straight down under the helicopter, its nose
// at the top of the screen. The eye stays at a fixed height above the landing
// surface (wheel: zoom), so the drop preview keeps its size at any altitude.
function airViewCamera(dt) {
  const yaw = headingOf(me.quaternion.toArray());
  const ground = airdropSurface(
    colliders,
    me.position.x,
    me.position.z,
    Math.max(0, me.position.y - VEHICLES.flyingcastor.gear),
  );
  const eye = new T.Vector3(me.position.x, ground + airViewHeight, me.position.z);
  followMoving(camera.position, eye, new T.Vector3(vel.x, 0, vel.z), 10, dt);
  camera.up
    .lerp(new T.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), 1 - Math.exp(-10 * dt))
    .normalize();
  camera.lookAt(camera.position.clone().add(new T.Vector3(0, -1, 0)));
  camera.updateMatrixWorld();
}
function updateVehicles(dt) {
  const visible = joined && !respawnAt,
    crew = !!myVehicle && crewSeat !== 'pilot';
  $('sortieControls').classList.toggle('hidden', !visible);
  $('parachuteToggle').classList.toggle(
    'hidden',
    !visible || !!myVehicle || turretIndex >= 0 || selfBase()?.grounded !== false,
  );
  $('parachuteToggle').textContent = selfBase()?.parachute
    ? 'Replier · Espace'
    : 'Parachute · Espace';
  $('vehicleInteract').classList.toggle('hidden', turretIndex < 0);
  $('turretFire').classList.toggle(
    'hidden',
    turretIndex < 0 && (!crew || isPassengerSeat(crewSeat)),
  );
  // Only the DCA has a time fuse; the heavy gun has none.
  $('flakControls').classList.toggle(
    'hidden',
    turretIndex < 0 || stations[turretIndex]?.kind !== 'dca',
  );
  $('fuseDistance').textContent =
    formatDistance(MAP.metres(rangeReadout(flakRange).metres)) + ' · Shift / Ctrl';
  const occupiedStation = turretIndex >= 0 ? stations[turretIndex] : null;
  $('vehicleState').textContent =
    turretIndex >= 0
      ? stationLabel(occupiedStation) +
        ' · ' +
        Math.round(occupiedStation.hp ?? hp) +
        ' PV · ' +
        (occupiedStation.kind === 'dcaRapid' ? 'Balles ' : 'Obus ') +
        Math.floor(occupiedStation.ammo ?? 0) +
        '/' +
        (FORTIFICATIONS[occupiedStation.kind]?.ammo ?? FIXED_DCA[occupiedStation.kind]?.ammo ?? 0)
      : myVehicle
        ? VEHICLES[myVehicle.type].name +
          ' · ' +
          SEAT_NAMES[crewSeat] +
          ' · ' +
          Math.round(hp) +
          ' PV · Carburant ' +
          Math.ceil(remainingFuel()) +
          ' s · Munitions ' +
          (myVehicle.supplies?.ammo[currentAmmoKey()] !== undefined
            ? aircraftFire.available(myVehicle.id, crewSeat, myVehicle.supplies, currentAmmoKey())
            : '—') +
          (myVehicle.supplies?.ammo.bomb !== undefined
            ? ' · Bombes ' + Math.floor(myVehicle.supplies.ammo.bomb) + ' · Espace'
            : '') +
          (myVehicle.type === 'tank'
            ? ' · HE ' +
              Math.floor(myVehicle.supplies.ammo.he) +
              ' / AP ' +
              Math.floor(myVehicle.supplies.ammo.ap) +
              ' · Actif ' +
              (availableShell(myVehicle.supplies.ammo, selectedShell) || 'vide') +
              ' · Clic : canon · Espace : coaxiale'
            : '') +
          (myVehicle.supplies?.servicing ? ' · Ravitaillement' : '')
        : selfBase()?.parachute
          ? 'Descente sous voile'
          : 'Échelle ' + MAP.numerator + '/' + MAP.denominator + ' · À pied';
  if (!visible) return;
  // Castor volant passengers: no gun, a chase view they turn with the mouse
  // (or the vertical view, V).
  if (crew && isPassengerSeat(crewSeat)) {
    me.visible = true;
    $('crosshair').classList.toggle('hidden', !airView());
    if (airView()) airViewCamera(dt);
    else {
      const orbit = new T.Quaternion()
        .setFromAxisAngle(new T.Vector3(0, 1, 0), headingOf(me.quaternion.toArray()))
        .multiply(
          new T.Quaternion().setFromEuler(
            new T.Euler(T.MathUtils.clamp(turretAim.pitch, -1.2, 0.6), turretAim.yaw, 0, 'YXZ'),
          ),
        );
      followClear(
        me.position,
        me.position
          .clone()
          .add(new T.Vector3(0, 7, 21).multiplyScalar(ACTOR_UNIT).applyQuaternion(orbit)),
        vel,
        dt,
      );
      camera.up.set(0, 1, 0);
      camera.lookAt(
        me.position
          .clone()
          .add(new T.Vector3(0, 0, -60).multiplyScalar(ACTOR_UNIT).applyQuaternion(orbit)),
      );
    }
  } else if (crew) {
    if (myVehicle.type === 'helicopter' && crewSeat === 'copilot') {
      // Space: the guided missile (a second press detonates it); the click keeps the MG.
      const pressed = !!keys.Space && controlFocus.active && canCapture();
      if (pressed && !missilePressed) useHeliMissile();
      missilePressed = pressed;
    } else missilePressed = false;
    const observing =
      myVehicle.type === 'tank' && crewSeat === 'cannon' && !!keys.KeyC && controlFocus.active;
    if (
      ['tank', 'flaktruck'].includes(myVehicle.type) &&
      crewSeat === 'cannon' &&
      (mouseFire || uiWeaponFire) &&
      !observing &&
      canCapture()
    )
      fireHeavy();
    if (controlFocus.active && !observing) {
      turretAim.pitch = clampTurretPitch(
        turretAim.pitch,
        crewSeat === 'ventral'
          ? -1.5
          : myVehicle?.type === 'helicopter'
            ? HELI.minPitch
            : myVehicle?.type === 'tank'
              ? -0.65
              : -0.05,
        crewSeat === 'ventral'
          ? -0.05
          : myVehicle?.type === 'helicopter'
            ? HELI.maxPitch
            : tankCannonSeat()
              ? TANK_GUN_MAX_PITCH
              : 1.2,
      );
    }
    if (myVehicle.type === 'helicopter' && crewSeat === 'copilot') {
      if (controlFocus.active && canCapture()) stepHeliAim(heliTurretAim, turretAim, dt);
      else Object.assign(turretAim, heliTurretAim);
    }
    const dir = weaponDirection(),
      mount =
        me.userData.turrets[
          crewSeat === 'ventral' ? 2 : crewSeat === 'tail' || crewSeat === 'top' ? 1 : 0
        ],
      up = new T.Vector3(0, 1, 0).applyQuaternion(me.quaternion);
    aimGun(T, mount, dir, mount.parent.getWorldQuaternion(new T.Quaternion()));
    if (myVehicle.type === 'tank' && crewSeat === 'cannon') {
      applyGunRecoil(mount.userData.barrel, gunRecoilFor(myVehicle.id));
      mount.updateWorldMatrix(true, true);
    }
    const scoped = ['tank', 'flaktruck'].includes(myVehicle.type) && crewSeat === 'cannon';
    const view =
      myVehicle.type === 'helicopter'
        ? heliGunnerView(mount, dir, up)
        : scoped
          ? tankSight(T, mount, dir, up, observing ? freeLook : null)
          : gunnerView(T, mount, dir, up, crewSeat === 'ventral');
    if (scoped)
      me.visible = true; // the gun and the hull stay in view, over the shoulder
    else if (myVehicle.type === 'helicopter') me.visible = true;
    camera.position.copy(view.eye);
    camera.up.copy(up);
    if (myVehicle.type === 'flaktruck') mount.userData.pitch.getWorldQuaternion(camera.quaternion);
    else camera.lookAt(view.target);
    $('crosshair').classList.remove('hidden', 'offscreen');
    shooting =
      myVehicle.type !== 'flaktruck' &&
      !observing &&
      // The tank gunner's Space is the coaxial MG (secondary); everyone else fires with the click.
      ((controlFocus.active && (scoped ? keys.Space : mouseFire)) || (!scoped && uiWeaponFire)) &&
      canCapture() &&
      hasAmmo();
    const burst = advanceAutomaticFire(
      cooldown,
      dt,
      (myVehicle.type === 'helicopter'
        ? HELI.gunInterval
        : myVehicle.type === 'tank'
          ? TANK_MG[currentAmmoKey()].interval
          : 0.09) *
        (1 / (snap?.balance?.fireRate ?? 1)),
      shooting,
    );
    cooldown = burst.cooldown;
    for (let shot = 0; shot < burst.shots; shot++)
      bullet(view.muzzle, spreadDirection(T, dir), TRACER_COLOR, true);
  }
  for (let index = 0; index < turrets.length; index++) {
    const gun = turrets[index];
    if (!gun) continue;
    const station = stations[index],
      occupant = snap?.pilots.find(
        (p) => p.life === 'alive' && p.mode === 'turret' && p.state.turret === index,
      );
    const heavyDca = station.kind === 'dcaHeavy';
    const self = index === turretIndex;
    gun.userData.person.visible = !!occupant && isFixedDca(station.kind) && !(self && heavyDca);
    if (gun.userData.person.visible) {
      wearAppearance(gun.userData.person, occupant.id);
      gun.userData.person.userData.animate?.(dt, { seated: true });
    }
    const howitzer = gun.userData.howitzer;
    howitzer?.tick(dt); // recoil keeps returning to battery after the gunner leaves
    if (!self && !occupant) {
      gun.userData.rapidCooldown = 0;
      gun.userData.rapidQueue?.clear();
      continue;
    }
    const motion = self ? null : remoteMotion(occupant);
    let dir = self
      ? turretDirection()
      : new T.Vector3().fromArray(motion.turretDirection || [0, 0.3, -1]).normalize();
    // Issue #113: the howitzer slews at its traverse/elevation rates and fires
    // where its barrel really points; other guns follow the aim directly.
    if (howitzer) dir = howitzer.aim(dt, dir, gun.quaternion);
    else {
      gun.userData.yaw.userData.pitch = gun.userData.pitch;
      aimGun(T, gun.userData.yaw, dir, gun.quaternion);
    }
    gun.updateWorldMatrix(true, true);
    const muzzleNode = gun.userData.muzzles[gun.userData.barrel % gun.userData.muzzles.length];
    const muzzle = muzzleNode.getWorldPosition(new T.Vector3());
    const interval =
      (FORTIFICATIONS[station.kind]?.interval ?? FIXED_DCA[station.kind]?.interval) /
      (snap?.balance?.fireRate ?? 1);
    if (self) {
      if (controlFocus.active) {
        if (station.kind === 'dca') flakRange = advanceFuse(flakRange, keys, dt);
        turretAim.pitch = clampTurretPitch(
          turretAim.pitch,
          howitzer ? HOWITZER.minPitch : -0.1,
          howitzer ? HOWITZER.maxPitch : 1.35,
        );
      }
      camera.up.set(0, 1, 0);
      if (howitzer) {
        // Gunner's view from behind the breech, looking where the crew aims.
        const aim = turretDirection(),
          back = new T.Vector3(aim.x, 0, aim.z).normalize();
        camera.position
          .set(station.x, station.y + MAP.metres(2.6), station.z)
          .addScaledVector(back, -MAP.metres(4.5));
        camera.lookAt(camera.position.clone().addScaledVector(aim, MAP.metres(100)));
      } else if (heavyDca) {
        positionHeavyFlakSight(T, camera, gun);
      } else {
        camera.position.set(station.x, station.y + MAP.metres(5), station.z);
        if (isFixedDca(station.kind)) gun.userData.pitch.getWorldQuaternion(camera.quaternion);
        else camera.lookAt(camera.position.clone().addScaledVector(dir, MAP.metres(100)));
      }
      shooting = ((controlFocus.active && mouseFire) || uiWeaponFire) && (station.ammo ?? 0) >= 1;
      if (station.kind === 'dcaRapid') {
        fireRapidDca(station, gun, dir, dt, interval, shooting, true);
      } else if (shooting && performance.now() > gun.userData.shotAt) {
        gun.userData.shotAt = performance.now() + interval * 1000;
        gun.userData.barrel++;
        const incarnation = snap.pilots.find((p) => p.id === id)?.incarnation;
        if (howitzer || heavyDca) {
          howitzer?.fire();
          const weapon = heavyDca ? 'dcaHeavy' : 'antitank';
          combatEffects.muzzle(muzzle, dir, muzzleNode);
          sound.play('flak', muzzle, { ref: 35 });
          const shot = id + ':' + weapon + ':' + ++shotSequence,
            aim = dir.clone().normalize().toArray(),
            launchAt = serverClock.now(performance.now()) ?? Date.now() + clockOffset;
          launchLocal({
            shot,
            weapon,
            vehicle: null,
            station: index,
            shooter: id,
            p: heavyDca ? heavyDcaMuzzle(station, aim) : howitzerMuzzle(station, aim),
            ...(heavyDca ? { proximity: mobileProximity } : {}),
            v: aim.map((v) => v * HEAVY[weapon].speed),
            age: 0,
            at: launchAt,
            updated: launchAt,
            wave: snap.wave,
            radiusFactor: 1,
            bonus: 1,
          });
          api(heavyDca ? 'heavy-dca-fire' : 'antitank-fire', {
            station: index,
            shot,
            incarnation,
            direction: aim,
            ...(heavyDca ? { proximity: mobileProximity } : {}),
          })
            .then((v) => accept(v))
            .catch((e) => {
              localShots.delete(shot);
              notify(e.message, 2);
            });
        } else {
          const shot = bullet(muzzle, dir, TRACER_COLOR, true, true, muzzleNode);
          if (shot) action('fixed-dca-fire', { station: index, shot, incarnation });
        }
      }
    } else if (station.kind === 'dcaRapid') {
      fireRapidDca(station, gun, dir, dt, interval, motion.fire, false);
    } else if (motion.fire && (station.ammo ?? 0) >= 1 && performance.now() > gun.userData.shotAt) {
      gun.userData.shotAt = performance.now() + interval * 1000;
      gun.userData.barrel++;
      if (howitzer || heavyDca) {
        // The shell itself arrives with the recorded launch.
        howitzer?.fire();
        combatEffects.muzzle(muzzle, dir, muzzleNode);
        sound.play('flak', muzzle, { ref: 35 });
      } else bullet(muzzle, dir, TRACER_COLOR, false, true, muzzleNode);
    }
  }
}
function fireRapidDca(station, gun, direction, dt, interval, firing, owned) {
  const state = gun.userData;
  const queue = owned ? (state.rapidQueue ??= new Map()) : null;
  const ammo = Math.max(
    0,
    Math.floor((state.rapidReserve?.at >= snap.now ? state.rapidReserve.ammo : station.ammo) ?? 0) -
      (state.pendingRounds || 0) -
      (queue?.size || 0),
  );
  const burst = advanceAutomaticFire(state.rapidCooldown, dt, interval, firing && ammo > 0);
  state.rapidCooldown = burst.cooldown;
  state.shotAt = performance.now() + burst.cooldown * 1000;
  for (let i = 0; i < Math.min(ammo, burst.shots, 8 - (queue?.size || 0)); i++) {
    const muzzle = state.muzzles[state.barrel++ % state.muzzles.length];
    const authorization = owned ? { accepted: null, impact: null } : null;
    const shot = emitBullet(
      muzzle.getWorldPosition(new T.Vector3()),
      spreadDirection(T, direction),
      TRACER_COLOR,
      owned,
      false,
      {
        velocity: new T.Vector3(),
        weapon: 'dcaRapid',
        projectile: 'rapidDca',
        baseDamage: RAPID_DCA_DAMAGE,
        authorization,
      },
      muzzle,
    );
    if (queue && shot) queue.set(shot, authorization);
  }
  const now = performance.now();
  if (!queue?.size || (firing && queue.size < 8 && now < (state.nextRapidReport ?? 0))) return;
  state.nextRapidReport = now + 50;
  const shots = queue;
  state.rapidQueue = new Map();
  state.pendingRounds = (state.pendingRounds || 0) + shots.size;
  const incarnation = snap.pilots.find((p) => p.id === id)?.incarnation;
  const epoch = snap.base?.epoch;
  function resolveRounds(accepted) {
    for (const [shot, authorization] of shots) {
      authorization.accepted = snap?.base?.epoch === epoch && accepted.includes(shot);
      if (authorization.accepted) authorization.impact?.();
    }
  }
  api('fixed-dca-fire', { station: station.slot, shots: [...shots.keys()], incarnation })
    .then(({ accepted, ammo, at }) => {
      if (!(state.rapidReserve?.at > at)) state.rapidReserve = { ammo, at };
      resolveRounds(accepted);
    })
    .catch((error) => {
      resolveRounds([]);
      notify(error.message, 2);
    })
    .finally(() => (state.pendingRounds -= shots.size));
}
$('fuseMinus').onclick = () => (flakRange = fuseRange(flakRange - FLAK.step));
$('fusePlus').onclick = () => (flakRange = fuseRange(flakRange + FLAK.step));

const serviceZones = new ServiceZones(T, scene);
const engineSmoke = new EngineSmoke(T, scene);
// Ribbons of air over the wings of every plane, from the approach of the stall (docs/air-ribbons.md).
const airRibbons = new AirRibbons(T, scene);
function updateBaseWorld(dt, now) {
  if (!baseArena || !snap) return;
  for (const event of snap.base?.events || [])
    if (event.id > baseAudioSeq) {
      baseAudioSeq = event.id;
      if (!respawnAt && event.origin !== id && Date.now() + clockOffset - event.at < 1000) {
        const p = baseWorld(event);
        sound.play('stamp', { ...p, y: p.y + 1.3 }, { ref: 8 });
      }
    }
  const body = selfBase();
  if (onFoot && !respawnAt && body && turretIndex < 0) {
    body.input = baseIntent();
    body.inputAt = baseArena.time;
  }
  remoteBodies(baseArena, 'base');
  advanceBase(baseArena, baseArena.time + dt * 1000, id);
  if (body && onFoot && !respawnAt && turretIndex < 0) {
    const fromY = body.y ?? OFFICE_LAYOUT.base.deckY;
    const impact = stepWalker(body, dt, walkers());
    // Off the edge of Saint Pierre's cloud: the fall leads back into the office,
    // above the base (src/office/sky-passage.ts).
    const w = baseWorld(body),
      fall = { x: w.x, y: body.y, z: w.z };
    if (
      skyPassage(fromY, fall, null, OFFICE_LAYOUT.bounds, {
        x: OFFICE_LAYOUT.base.originX,
        z: OFFICE_LAYOUT.base.originZ,
      }).moved
    ) {
      body.x = (fall.x - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT;
      body.z = (OFFICE_LAYOUT.base.originZ - fall.z) / ACTOR_UNIT;
      body.y = fall.y;
      notify('Chute du nuage · Espace : parachute', 3);
    }
    if (impact?.damage)
      action('fall-impact', {
        speed: impact.speed,
        shot: id + ':fall:' + ++shotSequence,
        incarnation: snap.pilots.find((p) => p.id === id)?.incarnation,
      });
  }
  const active = new Set();
  for (const b of baseArena.bodies) {
    if (b.gone || (b.entity === id && turretIndex >= 0)) continue;
    active.add(b.entity);
    let g = basePeople.get(b.entity);
    if (!g) {
      g = makeWalker(b.entity, WALK_WORLDS.office);
      scene.add(g);
      basePeople.set(b.entity, g);
      const w = baseWorld(b);
      g.position.set(w.x, w.y, w.z);
      g.rotation.y = walkerYaw(WALK_WORLDS.office, b.face);
    }
    const w = baseWorld(b);
    g.position.lerp(new T.Vector3(w.x, w.y, w.z), 1 - Math.exp(-20 * dt));
    // Our own body is simulated every frame: its height is not eased, so a jump keeps its apex.
    if (b.entity === id) g.position.y = w.y;
    if (!g.userData.chute) {
      const chute = new T.Group();
      const canopy = new T.Mesh(
        new T.SphereGeometry(1.6, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
        mat('#eee6bb'),
      );
      canopy.position.y = 4;
      chute.add(canopy);
      for (const x of [-1, 1])
        for (const z of [-1, 1]) {
          const rope = new T.Line(
            new T.BufferGeometry().setFromPoints([
              new T.Vector3(x, 4, z),
              new T.Vector3(x * 0.3, 1.6, z * 0.2),
            ]),
            new T.LineBasicMaterial({ color: '#eee9cb' }),
          );
          chute.add(rope);
        }
      g.add(chute);
      g.userData.chute = chute;
    }
    g.userData.chute.visible = !!b.parachute;
    // The facing snaps to the input; the model turns toward it smoothly.
    const speed = poseWalker(g, b, dt, {
      falling: b.grounded === false,
      parachute: !!b.parachute,
      vy: (b.vy || 0) / MAP.ratio,
    });
    if (!respawnAt) walkerSteps(b, speed, w, 'base-step:' + b.entity, 7);
  }
  for (const [id, g] of basePeople)
    if (!active.has(id)) {
      scene.remove(g);
      basePeople.delete(id);
    }
  if (onFoot && !respawnAt && body && !myVehicle && turretIndex < 0) {
    const g = basePeople.get(id),
      w = g?.position || baseWorld(body);
    groundCamera(camera, w, dt);
    renderPaper();
  }
  updateAimedPost();
}
// Everything usable is used by aiming at it (src/vehicles/seat-posts.ts, docs/ui-guidelines.md):
// vehicle posts, fixed defences and beds. The object under the crosshair (or the free
// cursor) gets an outline, signal blue when free; a click or the interaction key uses it.
let aimedPost = null,
  shownPost = null;
const postHighlights = new Map();
const postRay = new T.Raycaster();
/** Station (fixed defence or bed) usable from where the player stands. */
function usableStation(st, w, body) {
  if (st.kind === 'bed') return !!body.grounded && bedAccess(w, st);
  return (isFixedDca(st.kind) || (isFortification(st.kind) && st.hp > 0)) && stationAccess(w, st);
}
/** Smallest aiming sphere of a turret, in world units (its model is tiny). */
const TURRET_AIM_RADIUS = 0.012;
/** Aiming sphere of an installation, in world space (its bounding sphere, tightened). */
function stationSphere(gun) {
  if (!gun.userData.aimSphere) {
    const box = new T.Box3();
    gun.updateMatrixWorld(true);
    gun.traverseVisible((o) => o.isMesh && box.expandByObject(o));
    const sphere = box.getBoundingSphere(new T.Sphere());
    sphere.radius *= 0.8;
    gun.userData.aimSphere = sphere;
  }
  return gun.userData.aimSphere;
}
function updateAimedPost() {
  const body = selfBase();
  let next = null;
  if (
    onFoot &&
    !respawnAt &&
    !myVehicle &&
    turretIndex < 0 &&
    body &&
    !body.parachute &&
    !boardingOpen &&
    !boardingSelectionBusy &&
    !bankUI.opened &&
    !bedUI.opened &&
    !purchaseUI.opened &&
    !vipUI.opened &&
    !upgradeUI.opened
  ) {
    const rect = canvas.getBoundingClientRect();
    const free = document.pointerLockElement !== canvas && aimMouse;
    camera.updateMatrixWorld();
    postRay.setFromCamera(
      new T.Vector2(
        free ? ((aimMouse[0] - rect.left) / rect.width) * 2 - 1 : 0,
        free ? 1 - ((aimMouse[1] - rect.top) / rect.height) * 2 : 0,
      ),
      camera,
    );
    const w = baseWorld(body),
      origin = postRay.ray.origin.toArray(),
      direction = postRay.ray.direction.toArray();
    for (const v of snap?.vehicles || []) {
      if (!SEAT_POSTS[v.type] || !vehicleAccess(w, v)) continue;
      const g = fleetModels.get(v.id);
      if (!g) continue;
      g.updateMatrixWorld(true);
      const k = g.getWorldScale(new T.Vector3()).x;
      const block = postRay.intersectObject(g, true)[0];
      const hit = aimPost(
        origin,
        direction,
        SEAT_POSTS[v.type].map((post) => ({
          seat: post.seats[0],
          centre: g.localToWorld(new T.Vector3(...post.local)).toArray(),
          radius: post.radius * k,
        })),
        block ? { point: block.point.toArray(), distance: block.distance } : null,
      );
      if (!hit || (next && hit.distance >= next.distance)) continue;
      next = { ...hit, vehicle: v };
    }
    for (const [index, st] of stations.entries()) {
      const gun = turrets[index];
      if (!gun || !usableStation(st, w, body)) continue;
      const sphere = stationSphere(gun);
      const hit = pickPost(origin, direction, [
        { seat: 'station', centre: sphere.center.toArray(), radius: sphere.radius },
      ]);
      if (hit && (!next || hit.distance < next.distance)) next = { ...hit, station: index };
    }
    for (const st of snap?.groundDefense?.structures || []) {
      const model = groundDefenseUI.sentries.get(String(st.id))?.container;
      if (!model || !upgradeInReach(st, w)) continue;
      const sphere = stationSphere(model);
      const hit = pickPost(origin, direction, [
        {
          seat: 'turret',
          centre: sphere.center.toArray(),
          radius: Math.max(sphere.radius, TURRET_AIM_RADIUS),
        },
      ]);
      if (hit && (!next || hit.distance < next.distance)) next = { ...hit, turret: st, model };
    }
  }
  const key = !next
    ? null
    : next.turret
      ? 'turret:' + next.turret.id
      : next.vehicle
        ? next.vehicle.id + ':' + next.seat
        : 'station:' + next.station + ':' + stations[next.station].slot;
  if (shownPost && shownPost !== key) postHighlight(shownPost)?.hide();
  aimedPost = next;
  shownPost = key;
  const label = $('postLabel');
  if (!next) {
    label.hidden = true;
    postSelection.color = null;
    return;
  }
  let highlight, names;
  if (next.turret) {
    // The whole turret is outlined; a free post needs no label.
    next.model.userData.highlight ??= new PostHighlight(T, next.model, {
      seats: [],
      local: [0, 0, 0],
      radius: 0,
      outline: { meshes: [] },
    });
    highlight = next.model.userData.highlight;
    names = [];
  } else if (next.vehicle) {
    highlight = postHighlights.get(key);
    if (!highlight) {
      highlight = new PostHighlight(
        T,
        fleetModels.get(next.vehicle.id),
        SEAT_POSTS[next.vehicle.type].find((post) => post.seats[0] === next.seat),
      );
      postHighlights.set(key, highlight);
    }
    names = freeSeat(highlight.post, next.vehicle.seats)
      ? []
      : next.vehicle.seats
          .filter((s) => highlight.post.seats.includes(s.seat))
          .map((s) => snap.pilots.find((p) => p.id === s.pilot)?.name);
  } else {
    const gun = turrets[next.station];
    // The whole installation is outlined (no mesh names: every visible part).
    gun.userData.highlight ??= new PostHighlight(T, gun, {
      seats: [],
      local: [0, 0, 0],
      radius: 0,
      outline: { meshes: [] },
    });
    highlight = gun.userData.highlight;
    const occupant = snap.pilots.find(
      (p) => p.mode === 'turret' && p.state.turret === next.station,
    );
    names = occupant ? [occupant.name] : [];
  }
  highlight.show();
  const taken = names.length > 0;
  postSelection.color = taken ? TAKEN_COLOR : SIGNAL_COLOR;
  // A taken post names its occupants; a free post needs no text.
  label.hidden = !taken;
  if (taken) {
    label.textContent = names.filter(Boolean).join(', ') || 'Occupé';
    const free = document.pointerLockElement !== canvas && aimMouse;
    label.style.left = (free ? aimMouse[0] : innerWidth / 2) + 'px';
    label.style.top = (free ? aimMouse[1] : innerHeight / 2) + 'px';
  }
}
function postHighlight(key) {
  if (key.startsWith('turret:'))
    return groundDefenseUI.sentries.get(key.slice(7))?.container.userData.highlight;
  if (!key.startsWith('station:')) return postHighlights.get(key);
  const [, index, slot] = key.split(':');
  const gun = turrets[+index];
  return gun && String(gun.userData.slot) === slot ? gun.userData.highlight : null;
}
/** Uses the aimed object when it is free (boarding form, station, bed); true when handled. */
function useAimedPost() {
  if (!aimedPost || !onFoot || myVehicle || respawnAt) return false;
  if (aimedPost.turret) {
    upgradeUI.openTurret(
      aimedPost.turret,
      snap.pilots.find((p) => p.id === id),
    );
    return upgradeUI.opened;
  }
  if (aimedPost.station !== undefined) {
    const st = stations[aimedPost.station];
    if (!st) return false;
    if (st.kind === 'bed') {
      bedUI.open(
        st,
        snap.pilots.find((p) => p.id === id),
      );
      return true;
    }
    if (snap.pilots.some((p) => p.mode === 'turret' && p.state.turret === aimedPost.station))
      return false;
    chooseEquipment(aimedPost.station);
    return true;
  }
  const { vehicle } = aimedPost;
  const post = SEAT_POSTS[vehicle.type].find((p) => p.seats[0] === aimedPost.seat);
  const seat = post && freeSeat(post, vehicle.seats);
  if (!seat) return false;
  chooseVehicle({ ...vehicle, entrySeat: seat }, seat);
  return true;
}
function currentRoster() {
  return snap?.roster || wavePlan(room, snap?.wave || 0, snap?.started || 0).roster;
}
function damageEnemy(enemy, amount, shot, point, report = action) {
  if (localKills.has(enemy)) return;
  const profile = currentRoster()[enemy];
  if (!profile) return;
  const damage =
    (localEnemyDamage.get(enemy) || 0) +
    Math.max(1, Math.min(800, amount)) * (snap.balance?.damage ?? 1);
  localEnemyDamage.set(enemy, damage);
  bloodEffects.burst(point, { size: insectScale(profile.type, INSECT_SCALE, profile.size) });
  report('hit', { wave: snap.wave, enemy, amount, shot });
  if (damage >= profile.hp) {
    localKills.add(enemy);
    fallEnemy(enemy);
    sound.play('confirm', point, { ref: 10, cooldown: 0.06, key: 'kill' });
    if (profile.type !== 'midge') notify(profile.name + ' intercepté', 0.7);
  } else sound.play('ricochet', point, { ref: 10 });
}
let entryNoticeWave = -1;
function enemies(now) {
  if (!snap) return;
  // Smoothed, monotonic server time: re-anchoring on each reply made swarms
  // jump by the variation of its transit time (see server-clock.js).
  const serverNow =
    serverClock.now(performance.now()) ??
    (snap.sentAt ? snap.sentAt + performance.now() - snap.receivedAt : now + clockOffset);
  const active = new Set(),
    t = (serverNow - snap.started) / 1000,
    roster = currentRoster(),
    frame = snap.phase === 'combat' ? swarmFrame(roster, t, groundMotion.sample(serverNow)) : [];
  for (let i = 0; i < frame.length; i++) {
    const state = frame[i];
    if (!state || localKills.has(i)) continue;
    active.add(i);
    const profile = roster[i];
    let g = insects.get(i);
    if (g && (g.userData.enemyWave !== snap.wave || g.userData.enemyType !== profile.type)) {
      scene.remove(g);
      g.traverse((o) => o.geometry?.dispose());
      for (const material of g.userData.disposables || []) material.dispose();
      insects.delete(i);
      g = null;
    }
    if (!g) {
      g =
        profile.type === 'midge' && midgeBatch.enabled
          ? midgeBatch.create(profile.phase)
          : walkerBatch.enabled && walkerBatch.handles(profile.type)
            ? walkerBatch.create(profile.type, profile.phase)
            : flyerBatch.handles(profile.type)
              ? flyerBatch.create(profile.type, profile.phase)
              : insect(profile.type);
      g.userData.enemyWave = snap.wave;
      g.userData.enemyType = profile.type;
      g.userData.entryStatus = entryStatus(profile, t);
      if (
        g.userData.entryStatus === 'in-flight' &&
        !profile.debug &&
        entryNoticeWave !== snap.wave
      ) {
        entryNoticeWave = snap.wave;
        notify('Ennemis déjà en route · découverte tardive de la vague', 4);
      }
      g.scale.setScalar(insectScale(profile.type, INSECT_SCALE, profile.size));
      insects.set(i, g);
    }
    // An instanced midge has no meshes or animation hierarchy in the scene.
    // Update only its inexpensive logical transform used by impacts, audio and HUD.
    if (g.userData.instancedMidge || g.userData.instancedWalker || g.userData.instancedFlyer) {
      const [x, y, z] = state.p;
      const dx = x - g.position.x,
        dy = y - g.position.y,
        dz = z - g.position.z;
      const dt = Math.max(0.01, (now - (g.userData.lastMoveAt || now - 16)) / 1000);
      const velocity = g.userData.velocity || (g.userData.velocity = new T.Vector3());
      velocity.set(dx / dt, dy / dt, dz / dt);
      // Debug dummy: still, facing its placer, walking or beating its wings in place.
      if (profile.dummy) {
        if (g.userData.instancedWalker)
          walkerBatch.treadmill(g, state.dir, profile.travelSpeed || profile.speedMps, dt);
        else {
          midgeHeading.fromArray(state.dir).normalize();
          g.quaternion.setFromUnitVectors(midgeForward, midgeHeading);
        }
      }
      // Walkers turn on the floor plane and step with the distance covered.
      else if (g.userData.instancedWalker) walkerBatch.step(g, dx, dz, dt);
      else if (g.userData.hasPosition && dx * dx + dy * dy + dz * dz > 1e-12) {
        midgeHeading.set(dx, dy, dz).normalize();
        midgeTarget.setFromUnitVectors(midgeForward, midgeHeading);
        g.quaternion.slerp(midgeTarget, 0.25);
      }
      g.position.set(x, y, z);
      g.userData.lastMoveAt = now;
      g.userData.hasPosition = true;
      continue;
    }
    const next = new T.Vector3().fromArray(state.p),
      delta = next.clone().sub(g.position);
    if (g.userData.hasPosition && delta.lengthSq() > 1e-12) {
      const target = new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 0, -1),
        delta.normalize(),
      );
      g.quaternion.slerp(target, 0.25);
    }
    g.userData.velocity = next
      .clone()
      .sub(g.position)
      .divideScalar(Math.max(0.01, (now - (g.userData.lastMoveAt || now - 16)) / 1000));
    g.userData.lastMoveAt = now;
    g.position.copy(next);
    if (profile.ground) {
      g.rotation.x = 0;
      g.rotation.z = 0;
    }
    for (const [j, leg] of (g.userData.legs || []).entries())
      leg.rotation.y = Math.sin(now * 0.025 + profile.phase + j) * 0.3;
    g.userData.hasPosition = true;
    // Rigged midge outside the GPU batch (no WebGL): pose its flight cycle.
    g.userData.flight?.animate(now, profile.phase);
    g.userData.wings.forEach(
      (w, j) => (w.rotation.z = Math.sin(now * 0.065 + profile.phase) * (j ? 1 : -1) * 0.65),
    );
  }
  for (const [i, g] of insects)
    if (active.has(i) && !roster[i].dummy) {
      const profile = roster[i];
      insectStatus.update(
        i,
        g,
        profile.hp - (localEnemyDamage.get(i) || 0),
        profile.hp,
        camera,
        performance.now() / 1000,
        insectScale(profile.type, 1, profile.size),
      );
    }
  insectStatus.keep(new Set([...active].filter((i) => !roster[i].dummy)));
  for (const [i, g] of insects)
    if (!active.has(i)) {
      scene.remove(g);
      g.traverse((o) => o.geometry?.dispose());
      for (const material of g.userData.disposables || []) material.dispose();
      insects.delete(i);
    }
  insectBoxes()?.sync(insects, localKills);
  $('enemies').textContent =
    snap.phase === 'combat' && snap.total > snap.kills.length + snap.leaked
      ? 'Ennemis restants'
      : 'Aucun ennemi restant';
}
function vehicleModel(v) {
  let g = fleetModels.get(v.id);
  if (!g) {
    g =
      v.type === 'castor'
        ? makeCastor()
        : v.type === 'flyingcastor'
          ? makeFlyingCastor()
          : v.type === 'helicopter'
            ? makeHelicopter('#7b8155')
            : v.type === 'flaktruck'
              ? makeFlakTruck('#7b8155')
              : v.type === 'spitfire'
                ? makeSpitfire('#7b8155')
                : v.type === 'tank'
                  ? makeTank('#7b8155')
                  : v.type === 'interceptor'
                    ? makeStuka('#7b8155')
                    : v.type === 'bomber'
                      ? makeBomber('#c5ba92')
                      : v.type === 'medbomber'
                        ? makeMediumBomber()
                        : v.type === 'lightfighter'
                          ? makeLightFighter()
                          : makePlane('#7b8155');
    paintVehicle(
      T,
      g,
      v.supplies?.sequence || 0,
      isBomber(v.type)
        ? '#c5ba92'
        : ['interceptor', 'tank'].includes(v.type)
          ? '#8eb7c6'
          : '#e3ebc0',
    );
    g.scale.setScalar(vehicleUnit(v.type));
    g.userData.vehicleType = v.type;

    fleetModels.set(v.id, g);
    others.set(v.id, g);
  }
  return g;
}
// The rounds another player fired since last frame: their own round numbers when their motion
// carries the counter (src/combat/remote-rounds.ts), else a local cadence with no identity (null).
const remoteRounds = new RemoteRounds();
function remoteFired(model, role, shooter, motion, dt, interval, firing) {
  if (shooter && Number.isInteger(motion.rounds)) {
    remoteRounds.observe(shooter, motion.rounds);
    applyRemoteSkids(shooter, motion);
    return remoteRounds.release(shooter, dt, interval);
  }
  return Array.from({ length: remoteShotCount(model, role, dt, interval, firing) }, () => null);
}
// A ricochet the shooter reports against a moving surface: the named round turns there.
const appliedSkids = new Set();
function applyRemoteSkids(shooter, motion) {
  if (!Array.isArray(motion.skids)) return;
  for (const entry of motion.skids) {
    const [round, bounces, px, py, pz, vx, vy, vz] = entry;
    const key = shooter + ':' + round + ':' + bounces;
    if (appliedSkids.has(key) || !entry.every?.(Number.isFinite)) continue;
    appliedSkids.add(key);
    if (appliedSkids.size > 512) appliedSkids.delete(appliedSkids.values().next().value);
    const b = trails.find((t) => !t.owned && t.shooter === shooter && t.round === round);
    if (!b || b.bounces >= bounces) continue;
    b.m.position.set(px, py, pz);
    b.v.set(vx, vy, vz);
    b.bounces = bounces;
    updateTracer(T, b.m, b.v.clone().normalize(), camera);
    hitEffects.burst(b.m.position, camera, { key });
  }
}
function remoteShotCount(model, role, dt, interval, firing) {
  model.userData.remoteCooldowns ??= new Map();
  const result = advanceAutomaticFire(
    model.userData.remoteCooldowns.get(role) || 0,
    dt,
    interval,
    firing,
  );
  model.userData.remoteCooldowns.set(role, result.cooldown);
  return result.shots;
}
// The display of the vehicles others drive or the server keeps (src/engine/net/pose-smoother.ts).
const poseSmoothers = new Map();
function updateOthers(dt) {
  if (!snap) return;
  const active = new Set();
  for (const v of snap.vehicles || []) {
    active.add(v.id);
    const g = vehicleModel(v),
      pilot = v.seats.find((s) => s.seat === 'pilot'),
      p = snap.pilots.find((p) => p.id === pilot?.pilot),
      motion = p ? remoteMotion(p) : v.state,
      isSelf = myVehicle?.id === v.id && crewSeat === 'pilot';
    if (!isSelf) {
      // Nobody aboard: the server's state, as old as its snapshot; carried on at its own speed.
      const age = p
        ? 0
        : Math.min(0.25, Math.max(0, (performance.now() - (snap.receivedAt || 0)) / 1000));
      const velocity = motion.v || [0, 0, 0];
      const raw = motion.p.map((x, i) => x + velocity[i] * age);
      const pos = new T.Vector3().fromArray(raw);
      let smoother = poseSmoothers.get(v.id);
      if (!smoother) poseSmoothers.set(v.id, (smoother = new PoseSmoother()));
      if (g.position.distanceTo(pos) > MAP.metres(30)) {
        g.position.copy(pos);
        smoother.reset();
      } else g.position.fromArray(smoother.update(raw, velocity, dt));
      g.quaternion.slerp(new T.Quaternion().fromArray(motion.q), 1 - Math.exp(-24 * dt));
    }
    if (g.userData.trailer)
      g.userData.trailer.rotation.set(motion.trailerPitch || 0, motion.trailerAngle || 0, 0, 'YXZ');
    if (g.userData.truckWheels) {
      const forward = new T.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
      const velocity = isSelf ? vel : new T.Vector3().fromArray(motion.v);
      const ground = trackGroundMotion(
        (g.userData.wheelMemory ??= {}),
        Math.atan2(-forward.x, -forward.z),
        velocity.dot(forward),
        dt,
      );
      animateDrivenWheels(
        g.userData.truckWheels,
        {
          steer: isSelf ? (myVehicle?.state.steer ?? 0) : motion.steer || 0,
          ...ground,
        },
        {
          scale: ACTOR_UNIT,
          pivotZ: TRUCK_STEER_PIVOT,
          wheelbase: TRUCK_WHEELBASE,
          radius: TRUCK_WHEEL_RADIUS,
        },
        dt,
      );
      animateRollingWheels(
        g.userData.trailerWheels,
        ground.forwardSpeed * Math.cos(motion.trailerAngle || 0),
        { scale: ACTOR_UNIT, radius: TRAILER_WHEEL_RADIUS },
        dt,
      );
    }
    if (g.userData.suspension)
      updateSuspension(g, g.userData.suspension, g.userData.tracks, solids(), TRACK_HALF, dt);
    if (g.userData.runningGear) {
      const forward = new T.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
      const velocity = isSelf ? vel : new T.Vector3().fromArray(motion.v);
      animateTrackedWheels(
        g.userData.runningGear,
        trackGroundMotion(
          (g.userData.wheelMemory ??= {}),
          Math.atan2(-forward.x, -forward.z),
          velocity.dot(forward),
          dt,
        ),
        vehicleUnit(v.type),
        dt,
      );
    }
    if (g.userData.wheels && !g.userData.fixedWheels) {
      const forward = new T.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
      const velocity = isSelf ? vel : new T.Vector3().fromArray(motion.v);
      animateCastorWheels(
        g.userData.wheels,
        trackGroundMotion(
          (g.userData.wheelMemory ??= {}),
          Math.atan2(-forward.x, -forward.z),
          velocity.dot(forward),
          dt,
        ),
        { scale: ACTOR_UNIT, turnRate: VEHICLES[v.type].turn },
        dt,
      );
    }
    if (v.type === 'castor') {
      const mount = g.userData.turrets[0];
      aimGun(
        T,
        mount,
        isSelf
          ? mouseDirection.clone()
          : new T.Vector3().fromArray(motion.turretDirection || [0, 0, -1]),
        mount.parent.getWorldQuaternion(new T.Quaternion()),
      );
    }
    if (g.userData.rotor) {
      const rotation =
        dt * (v.state.engine && v.supplies.fuel > 0 ? 35 * (motion.rotorPower ?? 1) : 0);
      g.userData.rotor.rotation.y += rotation;
      if (g.userData.counterRotor) g.userData.counterRotor.rotation.y -= rotation;
      // Own Castor volant in the vertical view: hide the hull over the drop point.
      const hull = g.userData.counterRotor && g.getObjectByName('meshy-flying-castor-body');
      if (hull) hull.visible = !(airView() && myVehicle?.id === v.id);
      if (g.userData.tailRotor) g.userData.tailRotor.rotation.x += rotation * 4;
    }
    if (v.type === 'tank') {
      trackTankShots();
      applyGunRecoil(g.userData.turrets[0].userData.barrel, gunRecoilFor(v.id));
    }
    g.userData.animateGun?.(dt, performance.now() < (g.userData.gunFiredUntil || 0));
    updateInscriptions(T, g, v, snap.pilots);
    g.visible = v.state.hp > 0;
    if (!isSelf && g.userData.wheels) poseWheels(g, parkedCompression(g, !!v.state.landed));
    // Damage shows as engine smoke, never as a change of shape.
    if (!VEHICLES[v.type].ground && g.visible)
      engineSmoke.emit(g, damageRatio(isSelf ? hp : v.state.hp, VEHICLES[v.type].maxHP || 100), dt);
    if (PLANE_TYPES.has(v.type))
      airRibbons.emit(
        v.id,
        v.type,
        g,
        isSelf ? vel : new T.Vector3().fromArray(motion.v || [0, 0, 0]),
        planeSpec(v.type).params,
        g.visible && v.state.hp > 0 && !(isSelf ? landed : (motion.landed ?? v.state.landed)),
        dt,
      );
    for (const prop of g.userData.props || [g.userData.prop])
      if (!isSelf)
        prop.rotation.z +=
          dt *
          (v.state.engine && v.supplies?.fuel > 0 && v.seats.some((s) => s.seat === 'pilot')
            ? 45
            : 0);
    if (['bomber', 'medbomber', 'tank', 'flaktruck', 'helicopter'].includes(v.type))
      for (const [i, seat] of (v.type === 'helicopter'
        ? ['copilot']
        : v.type === 'flaktruck'
          ? ['cannon']
          : v.type === 'tank'
            ? ['cannon', 'top']
            : v.type === 'medbomber'
              ? ['dorsal', 'tail', 'ventral']
              : ['dorsal']
      ).entries()) {
        const occ = v.seats.find((s) => s.seat === seat),
          gunner = snap.pilots.find((p) => p.id === occ?.pilot);
        if (!gunner) continue;
        const m = gunner.id === id ? localMotion() : remoteMotion(gunner);
        const mount = g.userData.turrets[i];
        aimGun(
          T,
          mount,
          new T.Vector3().fromArray(m.turretDirection || [0, 0, -1]),
          mount.parent.getWorldQuaternion(new T.Quaternion()),
        );
        const remoteRoundList =
          gunner.id === id
            ? []
            : remoteFired(
                g,
                seat + ':' + gunner.id,
                gunner.id,
                m,
                dt,
                (v.type === 'helicopter'
                  ? HELI.gunInterval
                  : v.type === 'tank'
                    ? TANK_MG[seat === 'cannon' ? 'coax' : seat].interval
                    : 0.09) *
                  (1 / (snap?.balance?.fireRate ?? 1)),
                !!m.fire &&
                  v.supplies?.ammo[v.type === 'tank' && seat === 'cannon' ? 'coax' : seat] >= 1,
              );
        for (const round of remoteRoundList) {
          const o = (
            v.type === 'tank' && seat === 'cannon'
              ? mount.userData.coaxMuzzle
              : mount.userData.muzzle
          ).getWorldPosition(new T.Vector3());
          bullet(
            o,
            new T.Vector3().fromArray(m.turretDirection || [0, 0, -1]),
            vehicleColor(v),
            false,
            false,
            v.type === 'tank' && seat === 'cannon'
              ? mount.userData.coaxMuzzle
              : mount.userData.muzzles?.[0] || mount.userData.muzzle,
            { shooter: gunner.id, round },
          );
        }
      }
    const remotePilotRounds =
      !isSelf && !isBomber(v.type)
        ? remoteFired(
            g,
            'pilot:' + (p?.id || ''),
            // The Spitfire's rounds are six-gun salvos on a cadence of their own.
            v.type === 'spitfire' ? null : p?.id,
            motion,
            dt,
            (v.type === 'castor' ? 0.16 : pilotFireInterval(v.type)) *
              (1 / (snap?.balance?.fireRate ?? 1)),
            !!motion.fire && v.supplies?.ammo.pilot >= 1,
          )
        : [];
    for (const round of remotePilotRounds) {
      const direction =
        v.type === 'castor'
          ? new T.Vector3().fromArray(motion.turretDirection || [0, 0, -1]).normalize()
          : v.type === 'tank' && motion.turretDirection
            ? hullGunDirection(T, g.quaternion, new T.Vector3().fromArray(motion.turretDirection))
            : new T.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
      if (v.type === 'spitfire') {
        g.updateWorldMatrix(true, true);
        g.userData.remoteSalvos ??= new GunSalvos();
        g.userData.remoteSalvos.enqueue(
          v.id,
          performance.now(),
          Math.min(6, Math.floor(v.supplies.ammo.pilot)),
        );
      } else {
        const muzzle = nextPilotMuzzle(T, g);
        if (muzzle)
          bullet(
            muzzle,
            direction,
            vehicleColor(v),
            false,
            false,
            nearestWeaponMuzzle(T, g, muzzle),
            { shooter: p?.id, round },
          );
      }
    }
    if (v.type === 'spitfire' && g.userData.remoteSalvos)
      g.userData.remoteSalvos.update(
        !isSelf && motion.fire ? v.id : null,
        performance.now(),
        (index) =>
          bullet(
            g.userData.muzzles[index].getWorldPosition(new T.Vector3()),
            new T.Vector3(0, 0, -1).applyQuaternion(g.quaternion),
            vehicleColor(v),
            false,
            false,
            g.userData.muzzles[index],
          ),
      );
  }
  serviceZones.update(serviceZoneList(stations, snap.vehicles || []), (zone) =>
    zone.vehicle !== undefined ? fleetModels.get(zone.vehicle)?.position : null,
  );
  for (const [k, g] of fleetModels)
    if (!active.has(k)) {
      scene.remove(g);
      g.traverse((o) => {
        o.geometry?.dispose();
        o.material?.map?.dispose();
        o.material?.dispose?.();
      });
      fleetModels.delete(k);
      poseSmoothers.delete(k);
      airRibbons.forget(k);
      others.delete(k);
      for (const key of [...postHighlights.keys()])
        if (key.startsWith(k + ':')) postHighlights.delete(key);
    }
}
function bullet(
  pos,
  dir,
  color = TRACER_COLOR,
  owned = false,
  aa = false,
  muzzleNode = null,
  tag = null,
) {
  muzzleNode ??= owned && myVehicle ? nearestWeaponMuzzle(T, me, pos) : null;
  if (muzzleNode) pos = muzzleNode.getWorldPosition(new T.Vector3());
  if (owned && !aa && myVehicle) {
    if (aircraftFire.available(myVehicle.id, crewSeat, myVehicle.supplies, currentAmmoKey()) < 1)
      return;
    const launch = {
      vehicle: myVehicle.id,
      wave: snap?.wave,
      weapon: currentAmmoKey(),
      projectile:
        myVehicle.type === 'castor'
          ? 'castorGun'
          : myVehicle.type === 'tank'
            ? TANK_MG[currentAmmoKey()].projectile
            : 'mg',
      baseDamage:
        myVehicle.type === 'castor'
          ? CASTOR_GUN_DAMAGE
          : myVehicle.type === 'tank'
            ? TANK_MG[currentAmmoKey()].damage
            : 75,
      velocity: crewSeat === 'pilot' ? vel.clone() : new T.Vector3().fromArray(myVehicle.state.v),
    };
    const vehicle = myVehicle.id,
      seat = crewSeat,
      origin = pos.clone(),
      direction = dir.clone();
    if (aircraftFire.fire(vehicle, seat, myVehicle.supplies, currentAmmoKey()))
      emitBullet(
        origin,
        direction,
        vehicleColor(myVehicle),
        owned,
        aa,
        launch,
        muzzleNode,
        false,
        tag,
      );
    return;
  }
  return emitBullet(pos, dir, color, owned, aa, null, muzzleNode, false, tag);
}
// Rounds this player has fired, in the order they left (reported in the motion state).
let roundsFired = 0;
// Ricochets off moving surfaces (tank, beetle), reported for the other players for a short while.
const recentSkids = [];
const SKID_REPORT_MS = 600;
function skidReport(now) {
  while (recentSkids.length && now - recentSkids[0].at > SKID_REPORT_MS) recentSkids.shift();
  return recentSkids.length ? recentSkids.slice(-8).map((k) => k.entry) : undefined;
}
const tracerPool = new TracerPool(T, scene, 256, { instanced: renderer.isWebGPURenderer === true });
const gunSalvos = new GunSalvos();
let spitSoundAt = -Infinity;
const aircraftFire = new AircraftFire(
  (request) => api('aircraft-fire', { id, ...request }),
  () => {
    if (!joined || respawnAt || deathPending || !myVehicle || myVehicle.state.hp <= 0) return null;
    const self = snap?.pilots.find((p) => p.id === id);
    if (self?.life !== 'alive') return null;
    return JSON.stringify([
      room,
      id,
      self.incarnation,
      snap.mission_started,
      snap.wave,
      myVehicle.id,
      crewSeat,
    ]);
  },
  {
    session:
      globalThis.crypto?.randomUUID?.() ||
      Date.now().toString(36) + '-' + Math.random().toString(36).slice(2),
  },
);
// Tracer, muzzle flash and recoil of one automatic-turret round, from its real muzzle.
function sentryShotVisual(sentry, target, fallback, silent) {
  const shot = groundDefenseUI.sentryShot(sentry, target);
  if (!shot && !fallback) return;
  const origin = shot?.position || new T.Vector3().fromArray(fallback);
  const direction =
    shot?.direction ||
    new T.Vector3()
      .fromArray(target || fallback)
      .sub(origin)
      .normalize();
  if (direction.lengthSq() > 0) {
    emitBullet(origin, direction, TRACER_COLOR, false, false, null, null, silent);
    combatEffects.muzzle(origin, direction);
  }
}
function emitBullet(
  pos,
  dir,
  color,
  owned,
  aa,
  launch = null,
  muzzleNode = null,
  silent = false,
  tag = null,
) {
  const stamp = performance.now(),
    cue = stamp - spitSoundAt >= 40 || aa;
  if (!respawnAt && cue && !silent) {
    sound.play(aa ? 'flak' : 'shot', pos, { ref: aa ? 35 : 12 });
    spitSoundAt = stamp;
  }
  if (trails.length >= 256) {
    const old = trails.shift();
    scene.remove(old.m);
    old.m.userData.dispose();
  }
  const m = tracerPool.acquire(pos, dir, color, aa);
  if (!m) return;
  if ((owned || muzzleNode) && cue) combatEffects.muzzle(pos, dir, muzzleNode);
  if (muzzleNode) {
    let root = muzzleNode;
    while (root.parent && root.parent !== scene) root = root.parent;
    root.userData.gunFiredUntil = performance.now() + 100;
  }
  const typeId = launch?.projectile ?? (aa ? 'flak' : 'mg'),
    kind = PROJECTILES[typeId];
  const velocity = dir.clone().multiplyScalar(MAP.metres(kind.speed));
  if (launch) velocity.add(launch.velocity);
  else if (!aa && owned && myVehicle)
    velocity.add(crewSeat === 'pilot' ? vel : new T.Vector3().fromArray(myVehicle.state.v));
  trails.push({
    m,
    v: velocity,
    life: kind.lifetime,
    shell: aa,
    travelled: 0,
    fuse: MAP.metres(flakRange),
    originVehicle: launch?.vehicle || myVehicle?.id || null,
    owned,
    shot: id + (launch?.weapon === 'dcaRapid' ? ':rapid:' : ':') + ++shotSequence,
    wave: launch?.wave ?? snap?.wave,
    projectile: typeId,
    bounces: 0,
    // Own rounds are numbered (reported in `rounds`); another player's carry their number.
    shooter: owned ? id : (tag?.shooter ?? null),
    round: owned && !aa ? ++roundsFired : (tag?.round ?? null),
    baseDamage: launch?.baseDamage ?? kind.damage,
    weapon: launch?.weapon,
    authorization: launch?.authorization,
  });
  if (trails.length > 256) {
    const old = trails.shift();
    scene.remove(old.m);
    old.m.userData.dispose();
  }
  return trails.at(-1).shot;
}
function shoot(forward) {
  if (myVehicle?.type === 'spitfire') {
    const count = Math.min(
      6,
      aircraftFire.available(myVehicle.id, crewSeat, myVehicle.supplies, currentAmmoKey()),
    );
    if (count) gunSalvos.enqueue(myVehicle.id + ':' + crewSeat, performance.now(), count);
    return;
  }
  const muzzle = nextPilotMuzzle(T, me);
  if (muzzle) bullet(muzzle, spreadDirection(T, forward), TRACER_COLOR, true);
}
// Targets of shots in Saint Pierre's sky (docs/purgatory-sky.md), drawn only there.
function purgatoryTargets() {
  if (!skyView || !snap?.arena) return [];
  const u = PURGATORY_FRAME.unit,
    out = [];
  for (const b of snap.arena.bodies) {
    if (b.gone || b.kind !== 'enemy' || isStaff(b.enemyType)) continue;
    const g = soulMeshes.get(b.id);
    const c = g ? g.position : new T.Vector3().copy(purgWorld(b)).setY(purgatory.hover);
    out.push({ kind: 'soul', key: b.id, center: c.toArray(), radius: 0.8 * u, staff: false });
  }
  for (const role of STAFF_ROLES) {
    const soul = snap.arena.bodies.find((b) => !b.gone && b.enemyType === role);
    if (!soul && snap.staff?.[role]?.down) continue;
    const c = (role === 'saint' ? purgatory.saint : purgatory.guard)
      .getWorldPosition(new T.Vector3())
      .add(new T.Vector3(0, 1.3 * u, 0));
    out.push(
      soul
        ? { kind: 'soul', key: soul.id, center: c.toArray(), radius: 0.9 * u, staff: true }
        : { kind: 'staff', key: role, center: c.toArray(), radius: 0.9 * u, staff: true },
    );
  }
  return out;
}
// The sky's targets as volumes in Rapier (sky-targets.ts), brought up to date once a frame.
let skyTargets = null,
  skyTargetsFrame = -1;
function skyBoxes() {
  if (!skyTargets && rapier) skyTargets = new SkyTargets(T, rapier);
  if (skyTargets && skyTargetsFrame !== frameIndex) {
    skyTargetsFrame = frameIndex;
    skyTargets.sync(purgatoryTargets());
  }
  return skyTargets;
}
function nearestSkyHit(origin, dir, far) {
  return skyBoxes()?.nearest(origin, dir, far) ?? null;
}
function skyBlastHits(point, radius) {
  return skyBoxes()?.blast(point, radius) ?? [];
}
function reportSkyHits(shot, targets) {
  if (targets.length) action('purgatory-hit', { shot, targets });
}
function explosion(b, point) {
  const radius = MAP.metres(FLAK.lightRadius);
  reportSkyHits(b.shot, skyBlastHits(point, radius));
  combatEffects.blast(point, radius);
  effectSeen.add(b.shot);
  sound.play('crash', point, { ref: 22 });
  action('blast', { shot: b.shot, p: point.toArray(), radius });
  const exposed = (position) => {
    const delta = position.clone().sub(point),
      length = delta.length();
    if (length < 1e-9) return true;
    // Ignore the surface the blast stands on (3 cm) and the target's own (2 cm).
    const skip = MAP.metres(0.03),
      dir = delta.normalize();
    const ray = new T.Ray(point.clone().addScaledVector(dir, skip), dir);
    return solidRayDistance(ray, length - skip - MAP.metres(0.02)) === Infinity;
  };
  for (const [enemy, g] of insects) {
    if (
      b.wave !== snap.wave ||
      localKills.has(enemy) ||
      g.position.distanceTo(point) > radius ||
      !exposed(g.position)
    )
      continue;
    damageEnemy(
      enemy,
      blastDamage(g.position.distanceTo(point), radius),
      b.shot + ':' + enemy,
      g.position,
    );
  }
  for (const v of snap?.vehicles || []) {
    const g = fleetModels.get(v.id);
    if (!g?.visible) continue;
    const damage = blastDamage(g.position.distanceTo(point), radius);
    if (damage && exposed(g.position))
      action('friendly-hit', { vehicle: v.id, shot: b.shot + ':' + v.id, amount: damage });
  }
  for (const p of snap?.pilots || []) {
    if (p.life !== 'alive' || p.vehicle_id) continue;
    const body = baseArena?.bodies.find((b) => b.entity === p.id),
      pos =
        p.mode === 'turret'
          ? new T.Vector3(
              stations[p.state.turret].x,
              stations[p.state.turret].y + MAP.metres(1),
              stations[p.state.turret].z,
            )
          : body
            ? new T.Vector3(...Object.values(baseWorld(body))).add(
                new T.Vector3(0, MAP.metres(0.9), 0),
              )
            : null;
    if (!pos) continue;
    const amount = blastDamage(pos.distanceTo(point), radius);
    if (amount && exposed(pos))
      action('friendly-hit', { target: p.id, shot: b.shot + ':' + p.id, amount });
  }
}
const rapidImpacts = [];
let nextRapidImpactReport = 0;
function queueRapidImpact(_path, impact) {
  rapidImpacts.push(impact);
}
function flushRapidImpacts(now) {
  if (!rapidImpacts.length || now < nextRapidImpactReport) return;
  nextRapidImpactReport = now + 50;
  const impacts = rapidImpacts.splice(0, 16);
  api('fixed-dca-impacts', { impacts }).catch((error) => {
    if (error.status === 429 && rapidImpacts.length < 64) rapidImpacts.unshift(...impacts);
    else notify(error.message, 2);
  });
}
// The ground vehicles (Castor, medium tank, anti-air truck) are driven by the Rapier physics engine, loaded behind
// the loading screen (see homeReady): the module, the rig of the vehicle type we drive,
// and one rig per empty vehicle of these types that this client simulates as the room's
// host (see docs/physics-engine.md).
let rapier = null;
const RAPIER_RIGS = { castor: CastorRig, tank: TankRig, flaktruck: TruckRig };
// The fixed-wing aircraft (PLANE_TYPES) are flown by the same engine (src/vehicles/plane-physics.ts,
// docs/plane-physics.md) and the helicopters by src/vehicles/heli-physics.ts.
let planeRig = null;
let heliRig = null;
const drivenRigs = new Map();

// Vehicles and pilots a shot can hit, prepared once per frame (matrices, solid
// meshes, padded box) instead of once per projectile and per slice.
const projectileRay = new T.Raycaster();
let frameTargets = null;
function solidTargets() {
  if (frameTargets) return frameTargets;
  frameTargets = [];
  for (const v of snap?.vehicles || []) {
    const model = fleetModels.get(v.id);
    const target = model?.visible && solidTarget(T, model, { vehicle: v.id });
    if (target) frameTargets.push(target);
  }
  for (const p of snap?.pilots || []) {
    if (p.id === id || p.life !== 'alive' || p.vehicle_id) continue;
    const model =
      p.mode === 'turret' ? turrets[p.state.turret]?.userData.person : basePeople.get(p.id);
    const target = model?.visible && solidTarget(T, model, { target: p.id });
    if (target) frameTargets.push(target);
  }
  return frameTargets;
}
function stepProjectiles(dt) {
  frameTargets = null;
  const n = Math.max(1, Math.ceil(dt * 120));
  for (let i = 0; i < n; i++) stepProjectileSlice(dt / n);
  frameTargets = null;
}
// The material a bullet meets and the surface normal there, for the ricochet decision.
function contactOf(hit) {
  if (hit.wall) return { material: 'decor', normal: hit.normal };
  if (hit.vehicle) {
    const type = snap?.vehicles.find((v) => v.id === hit.vehicle)?.type;
    const normal = hit.face?.normal
      ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).toArray()
      : null;
    return { material: vehicleMaterial(type), normal };
  }
  if (hit.id !== undefined) {
    const model = insects.get(hit.id);
    const type = currentRoster()[hit.id]?.type;
    const normal = model
      ? hit.point.clone().sub(model.getWorldPosition(new T.Vector3())).toArray()
      : null;
    return { material: insectMaterial(type), normal };
  }
  return null;
}
// What a bullet's contact does when it may skid: the effects and the new flight, or null (it hits).
function ricochetOf(b, hit, dir) {
  const contact = contactOf(hit);
  if (!contact?.normal) return null;
  const result = bounce(dir.toArray(), contact.normal, b.projectile, contact.material, b.bounces);
  if (!result) return null;
  return {
    apply(travelled) {
      hitEffects.burst(hit.point, camera, { key: b.shot + ':' + b.bounces });
      sound.play('ricochet', hit.point, { ref: 12, cooldown: 0.05, key: 'ricochet' });
      b.travelled += travelled;
      b.life -= SLICE_DT;
      if (result.kind === 'spent') b.life = 0;
      else {
        const speed = b.v.length() * result.speedFactor;
        b.v.fromArray(result.direction).normalize().multiplyScalar(speed);
        const n = new T.Vector3().fromArray(contact.normal).normalize();
        if (n.dot(dir) > 0) n.negate();
        b.m.position.copy(hit.point).addScaledVector(n, MAP.metres(0.02));
        b.bounces++;
        updateTracer(T, b.m, b.v.clone().normalize(), camera);
        // Static surfaces bounce the same way for everyone; a moving one (tank, beetle) is
        // only known here, so the other players are told which round turned where.
        if (b.owned && b.round && contact.material !== 'decor')
          recentSkids.push({
            at: performance.now(),
            entry: [b.round, b.bounces, ...b.m.position.toArray(), ...b.v.toArray()],
          });
      }
      if (b.life <= 0) {
        scene.remove(b.m);
        b.m.userData.dispose();
        trails.splice(trails.indexOf(b), 1);
      }
    },
  };
}
let SLICE_DT = 1 / 120;
function stepProjectileSlice(dt) {
  SLICE_DT = dt;
  for (let i = trails.length - 1; i >= 0; i--) {
    const b = trails[i],
      origin = b.m.position.clone();
    const before = b.v.clone();
    stepBallisticVelocity(b.v, dt, b.shell);
    const displacement = before.add(b.v).multiplyScalar(dt / 2);
    let distance = displacement.length();
    const dir = displacement.normalize();
    updateTracer(T, b.m, dir, camera);
    let fused = false;
    if (b.shell && b.travelled + distance >= b.fuse) {
      distance = Math.max(0, b.fuse - b.travelled);
      fused = true;
    }
    if (b.owned && !respawnAt) {
      let hit = null;
      projectileRay.set(origin, dir);
      projectileRay.near = 0;
      projectileRay.far = distance;
      hit = nearestSolidHit(T, projectileRay, solidTargets(), b.originVehicle);
      const wallHit = solidRayHit(projectileRay.ray, distance);
      if (wallHit && (!hit || wallHit.distance < hit.distance))
        hit = {
          point: origin.clone().addScaledVector(dir, wallHit.distance),
          distance: wallHit.distance,
          wall: true,
          normal: wallHit.normal,
        };
      const blocker = hit;
      const insect =
        insectBoxes()?.nearest(origin, dir, blocker?.distance ?? distance, localKills) ?? null;
      hit = insect || blocker;
      // Saint Pierre's sky: the queue's souls, Saint Pierre and the guard (src/combat/sky-targets.ts).
      const soulHit = !b.shell ? nearestSkyHit(origin, dir, hit?.distance ?? distance) : null;
      if (soulHit) {
        const point = origin.clone().addScaledVector(dir, soulHit.distance);
        hitEffects.burst(point, camera, { key: b.shot });
        sound.play('impact', point, { ref: 12 });
        reportSkyHits(b.shot, [[soulHit.target.kind, soulHit.target.key, b.baseDamage ?? 75]]);
        b.life = 0;
        hit = null;
        distance = soulHit.distance;
      }
      const skid = hit && !b.shell ? ricochetOf(b, hit, dir) : null;
      if (skid) {
        skid.apply(hit.distance);
        continue;
      }
      if (hit) {
        if (b.shell) {
          const impact = shellImpact(hit, b.travelled + hit.distance, MAP.metres(FLAK.minRange));
          if (impact.kind === 'blast') explosion(b, hit.point);
          else if (impact.kind === 'direct') {
            if (hit.id === undefined || b.wave !== snap.wave) hitEffects.burst(hit.point, camera);
            if (hit.vehicle || hit.target)
              action('friendly-hit', {
                vehicle: hit.vehicle,
                target: hit.target,
                shot: b.shot,
                amount: impact.damage,
              });
            else if (hit.id !== undefined && b.wave === snap.wave)
              damageEnemy(hit.id, impact.damage, b.shot, hit.point);
          } else hitEffects.burst(hit.point, camera);
        } else {
          const enemyHit =
            !hit.wall && hit.id !== undefined && b.wave === snap.wave && !localKills.has(hit.id);
          if (!enemyHit) hitEffects.burst(hit.point, camera, { key: b.shot });
          sound.play('impact', hit.point, { ref: 12 });
          const report = b.authorization ? queueRapidImpact : action;
          const apply = () => {
            if (hit.vehicle)
              report('friendly-hit', { vehicle: hit.vehicle, shot: b.shot, weapon: b.weapon });
            else if (hit.target)
              report('friendly-hit', { target: hit.target, shot: b.shot, weapon: b.weapon });
            else if (enemyHit && b.wave === snap?.wave)
              damageEnemy(hit.id, b.baseDamage, b.shot, hit.point, report);
          };
          if (b.authorization?.accepted === null) b.authorization.impact = apply;
          else if (b.authorization?.accepted !== false) apply();
        }
        b.life = 0;
        fused = false;
      } else if (fused) explosion(b, origin.clone().addScaledVector(dir, distance));
    }
    if (!b.owned && !b.shell) {
      // Tracers of other players are display only: they skid off the fixed decor like any
      // bullet, or end on it, and never hurt.
      projectileRay.set(origin, dir);
      projectileRay.near = 0;
      projectileRay.far = distance;
      const wallHit = solidRayHit(projectileRay.ray, distance);
      const skid = wallHit
        ? ricochetOf(
            b,
            {
              wall: true,
              point: origin.clone().addScaledVector(dir, wallHit.distance),
              distance: wallHit.distance,
              normal: wallHit.normal,
            },
            dir,
          )
        : null;
      if (skid) {
        skid.apply(wallHit.distance);
        continue;
      }
      if (wallHit) {
        distance = wallHit.distance;
        hitEffects.burst(origin.clone().addScaledVector(dir, distance), camera, {
          key: b.shot,
        });
        b.life = 0;
      }
    }
    b.m.position.addScaledVector(dir, distance);
    b.travelled += distance;
    b.life -= dt;
    if (fused) b.life = 0;
    if (b.life <= 0) {
      scene.remove(b.m);
      b.m.userData.dispose();
      trails.splice(i, 1);
    }
  }
}

// Fixed timestep flight: thrust, quadratic drag, gravity, angle-of-attack lift, wind-relative velocity.
function physics(dt) {
  if (respawnAt || onFoot || !myVehicle) return;
  if (isRotorcraft(myVehicle.type)) {
    if (crewSeat !== 'pilot') return;
    const active = controlFocus.active && canCapture();
    // Vertical view: keyboard only, the mouse no longer steers.
    const keyboardOnly = airView();
    const state = {
      ...localMotion(),
      collective: heliCollective,
      rotorPower: heliRotorPower,
      fuelAvailable: remainingFuel() > 0,
    };
    const collective = active
      ? Number(!!(keys.ShiftLeft || keys.ShiftRight)) -
        Number(!!(keys.ControlLeft || keys.ControlRight))
      : 0;
    // Z/S force the pitch and Q/D force the roll, each on its own: without
    // Z/S the pitch keeps following the mouse height (orbiting a target).
    const pitchKeys = keys.KeyS || keys.ArrowDown || keys.KeyZ || keys.ArrowUp;
    const rollKeys = keys.KeyQ || keys.ArrowLeft || keys.KeyD || keys.ArrowRight;
    const heliControls = {
      collective,
      pitch:
        active && !pitchKeys && !keyboardOnly
          ? undefined
          : active
            ? Number(!!(keys.KeyS || keys.ArrowDown)) - Number(!!(keys.KeyZ || keys.ArrowUp))
            : 0,
      roll:
        active && !rollKeys && !keyboardOnly
          ? undefined
          : active
            ? Number(!!(keys.KeyQ || keys.ArrowLeft)) - Number(!!(keys.KeyD || keys.ArrowRight))
            : 0,
      direction: active && !keyboardOnly ? mouseDirection.toArray() : null,
      yaw: keyboardOnly && active ? Number(!!keys.KeyE) - Number(!!keys.KeyA) : 0,
    };
    if (rapier && HELI_TYPES.has(myVehicle.type)) {
      // The physics engine flies it (src/vehicles/heli-physics.ts); before the engine has loaded, the old step.
      if (heliRig?.spec.type !== myVehicle.type) {
        heliRig?.physics.dispose();
        heliRig = new HeliRig(rapier, myVehicle.type);
      }
      heliRig.physics.useDecor(office.decor);
      state.omega = omega.clone().applyQuaternion(me.quaternion).toArray();
      heliRig.step(state, heliControls, colliders, Math.min(dt, 0.1), VEHICLES[myVehicle.type]);
      omega
        .fromArray(state.omega)
        .applyQuaternion(me.quaternion.clone().fromArray(state.q).invert());
    } else stepHelicopter(T, state, heliControls, solids(), dt, VEHICLES[myVehicle.type]);
    {
      const at = { x: state.p[0], y: state.p[1], z: state.p[2] };
      if (flightPassage(me.position.y, at)) state.p = [at.x, at.y, at.z];
    }
    if (keyboardOnly) mouseDirection.set(0, 0, -1).applyQuaternion(me.quaternion);
    if (state.hp <= 0) {
      crash();
      return;
    }
    me.position.fromArray(state.p);
    me.quaternion.fromArray(state.q);
    vel.fromArray(state.v);
    heliCollective = state.collective;
    heliRotorPower = state.rotorPower;
    myVehicle.state.collective = state.collective;
    landed = state.landed;
    gas = state.gas;
    shooting = false;
    if (myVehicle.type === 'helicopter' && active && !keys.KeyC && mouseFire) fireHeavy('rocket');
    return;
  }
  if (VEHICLES[myVehicle.type].ground) {
    const active = controlFocus.active && canCapture(),
      manual = flightInput(keys, active);
    const state = { ...localMotion(), fuelAvailable: remainingFuel() > 0 };
    const drive = { forward: -manual.pitch, turn: manual.roll || -manual.yaw };
    if (!drivenRigs.has(myVehicle.type))
      drivenRigs.set(myVehicle.type, new RAPIER_RIGS[myVehicle.type](rapier));
    drivenRigs.get(myVehicle.type).physics?.useDecor(office.decor);
    drivenRigs.get(myVehicle.type).step(state, drive, colliders, dt, VEHICLES[myVehicle.type]);
    if (state.hp <= 0) {
      crash();
      return;
    }
    me.position.fromArray(state.p);
    me.quaternion.fromArray(state.q);
    vel.fromArray(state.v);
    myVehicle.state.trailerAngle = state.trailerAngle || 0;
    myVehicle.state.trailerPitch = state.trailerPitch || 0;
    myVehicle.state.steer = state.steer || 0;
    me.userData.trailer?.rotation.set(state.trailerPitch || 0, state.trailerAngle || 0, 0, 'YXZ');
    landed = state.landed;
    gas = state.gas;
    shooting = ['tank', 'castor'].includes(myVehicle.type) && active && hasAmmo() && mouseFire;
    const burst = advanceAutomaticFire(
      cooldown,
      dt,
      (myVehicle.type === 'castor' ? 0.16 : TANK_MG.pilot.interval) *
        (1 / (snap?.balance?.fireRate ?? 1)),
      shooting,
    );
    cooldown = burst.cooldown;
    for (let shot = 0; shot < burst.shots; shot++)
      shoot(
        myVehicle.type === 'castor'
          ? mouseDirection.clone()
          : myVehicle.type === 'tank'
            ? hullGunDirection(T, me.quaternion, mouseDirection)
            : new T.Vector3(0, 0, -1).applyQuaternion(me.quaternion),
      );
    return;
  }
  const active = controlFocus.active && canCapture();
  const manual = flightInput(keys, active);
  if (active && keys.Space && myVehicle.supplies.ammo.bomb !== undefined) fireHeavy('bomb');
  const assisted = active;
  const auto = assisted
    ? mouseFlightControls(T, { q: me.quaternion, omega, direction: mouseDirection }, flightTuning)
    : { pitch: 0, roll: 0, yaw: 0 };
  const steering = airplaneSteering(auto, manual);
  const { pitch, roll, yaw } = steering;
  gas = T.MathUtils.clamp(gas + manual.throttle * dt * 0.4, 0, 1);
  const wind = new T.Vector3();
  const usePlane = !!rapier && PLANE_TYPES.has(myVehicle.type);
  let forward, stall, previousPosition, landing;
  if (usePlane) {
    if (planeRig?.spec.type !== myVehicle.type) {
      planeRig?.physics.dispose();
      planeRig = new PlaneRig(rapier, myVehicle.type);
    }
    planeRig.physics.useDecor(office.decor);
    const state = {
      p: me.position.toArray(),
      q: me.quaternion.toArray(),
      v: vel.toArray(),
      omega: omega.clone().applyQuaternion(me.quaternion).toArray(),
      hp,
      gas,
      fuelAvailable: engine && remainingFuel() > 0,
    };
    previousPosition = me.position.clone();
    planeRig.step(
      state,
      { pitch, roll, yaw },
      colliders,
      Math.min(dt, 0.1),
      VEHICLES[myVehicle.type],
    );
    me.position.fromArray(state.p);
    me.quaternion.fromArray(state.q);
    vel.fromArray(state.v);
    // The instructor reads body rates; the engine keeps the angular velocity in the world.
    omega.fromArray(state.omega).applyQuaternion(me.quaternion.clone().invert());
    forward = new T.Vector3(0, 0, -1).applyQuaternion(me.quaternion);
    // The wheels follow the springs and turn with the ground speed.
    poseWheels(
      me,
      planeRig.compression,
      state.landed
        ? (-vel.dot(forward) * dt) / ((me.userData.wheelRadius ?? 0.285) * ACTOR_UNIT)
        : 0,
    );
    stall = planeRig.stall;
    landing = {
      landed: state.landed,
      hard: state.impact > PLANE_CRASH_IMPACT,
      impact: state.impact,
    };
    landed = !!state.landed;
  } else {
    ({ forward, stall } = stepFlight(
      T,
      {
        q: me.quaternion,
        vel,
        omega,
        wind,
        gas,
        wing,
        engine: engine && remainingFuel() > 0,
        pitch,
        roll,
        yaw,
        scale: MAP.ratio,
        profile: VEHICLES[myVehicle?.type || 'fighter'],
      },
      dt,
    ));
    previousPosition = me.position.clone();
    me.position.addScaledVector(vel, dt);
    landing = resolveLanding(
      T,
      {
        position: me.position,
        vel,
        q: me.quaternion,
        omega,
        gear: VEHICLES[myVehicle?.type || 'fighter'].gear,
      },
      previousPosition,
      solids(),
      dt,
    );
    landed = landing.landed;
    if (landed) {
      // Rolling friction and rudder/taxi steering. Pull back with enough airspeed to lift off.
      vel.x *= Math.exp(-dt * ROLLING_FRICTION);
      vel.z *= Math.exp(-dt * ROLLING_FRICTION);
      if (gas < 0.12) {
        const speed = vel.length();
        vel.multiplyScalar(Math.max(0, 1 - (MAP.metres(6) * dt) / Math.max(1e-9, speed)));
      }
      me.rotateY(-yaw * dt * 0.7);
      if (pitch > 0 && vel.length() > MAP.metres(LIFTOFF_SPEED)) {
        me.rotateX(dt * 0.7);
        vel.y = MAP.metres(2);
        me.position.y += 0.16 * ACTOR_UNIT;
        landed = false;
      }
    }
  }
  for (const prop of me.userData.props || [me.userData.prop])
    prop.rotation.z += dt * gas * (engine && remainingFuel() > 0 ? 70 : 0);
  $('stallWarning').classList.toggle('hidden', stall > 0.8);
  shooting = active && myVehicle && !isBomber(myVehicle.type) && hasAmmo() && mouseFire;
  const burst = advanceAutomaticFire(
    cooldown,
    dt,
    pilotFireInterval(myVehicle?.type || 'fighter') * (1 / (snap?.balance?.fireRate ?? 1)),
    shooting && hp > 0,
  );
  cooldown = burst.cooldown;
  for (let shot = 0; shot < burst.shots; shot++) shoot(forward);
  damageCd -= dt;
  const p = me.position;
  // Through the clouds into Saint Pierre's sky and back (src/office/sky-passage.ts).
  if (flightPassage(previousPosition.y, p)) previousPosition.copy(p);
  // With the physics engine, only its contacts (walls and floor included) hurt: the speed
  // change of the contact is the damage, and nothing else moves the aircraft. The old step
  // (before the engine has loaded) keeps its own rules.
  let collision = usePlane
    ? landing.impact > 2.5
    : !!landing.hard || p.y < 0.4 * ACTOR_UNIT || outOfFlight(p, OFFICE_LAYOUT.bounds);
  // Anything solid (boxes, props' triangles) within 0.3 of the point, or crossed by the step; the
  // surface it has just landed on is below that padding.
  if (!collision && !usePlane) {
    const ground = solids();
    const pad = 0.3 * ACTOR_UNIT,
      lift = landed ? 0.2 * ACTOR_UNIT : 0;
    collision =
      !!ground?.segment(previousPosition.toArray(), p.toArray()) ||
      ground?.nearest([p.x, p.y + lift, p.z], pad) != null;
  }
  // A destroying impact never waits for the cooldown of a lighter one.
  if (collision && (damageCd <= 0 || (usePlane && landing.hard))) {
    const impact = usePlane ? landing.impact * 2 : vel.length() / MAP.ratio;
    sound.play(impact > 30 ? 'crash' : 'impact', p, { ref: 12 });
    hp = Math.max(0, hp - impact * 2.1);
    damageCd = 0.65;
    if (hp <= 0 || impact > 30) {
      crash();
      return;
    }
    if (!usePlane) {
      vel.multiplyScalar(-0.45);
      p.addScaledVector(vel, 0.2);
    }
  }
}
const radar = $('radar').getContext('2d');
function drawRadar() {
  radar.clearRect(0, 0, 220, 220);
  radar.fillStyle = '#54766640';
  for (const box of colliders)
    if (box.max.y > 0.01 && box.max.y < OFFICE_LAYOUT.bounds.ceiling * 0.9)
      radar.fillRect(
        110 + box.min.x / 0.04,
        110 + (box.min.z / 0.04) * 0.88,
        (box.max.x - box.min.x) / 0.04,
        ((box.max.z - box.min.z) / 0.04) * 0.88,
      );
  groundDefenseUI.drawRadar(radar, snap?.groundDefense);
  radar.strokeStyle = '#77988740';
  radar.lineWidth = 1;
  for (let i = 22; i < 220; i += 44) {
    radar.beginPath();
    radar.moveTo(i, 0);
    radar.lineTo(i, 220);
    radar.moveTo(0, i);
    radar.lineTo(220, i);
    radar.stroke();
  }
  function dot(p, c, r) {
    radar.fillStyle = c;
    radar.beginPath();
    radar.arc(110 + p.x / 0.04, 110 + (p.z / 0.04) * 0.88, r, 0, Math.PI * 2);
    radar.fill();
  }
  for (const station of stations.filter((s) => s.kind === 'radar')) {
    const x = 110 + station.x / 0.04,
      z = 110 + (station.z / 0.04) * 0.88;
    radar.strokeStyle = '#a1d7bd65';
    radar.beginPath();
    radar.ellipse(x, z, 2 / 0.04, (2 / 0.04) * 0.88, 0, 0, Math.PI * 2);
    radar.stroke();
    const angle = performance.now() * 0.0006;
    radar.beginPath();
    radar.moveTo(x, z);
    radar.lineTo(x + Math.cos(angle) * 50, z + Math.sin(angle) * 44);
    radar.stroke();
  }
  dot(new T.Vector3(OFFICE_LAYOUT.bin.x, 0, OFFICE_LAYOUT.bin.z), '#eee5ae', 5);
  for (const g of insects.values())
    if (inRadarCoverage(g.position, stations)) dot(g.position, '#efaa74', 3);
  for (const g of basePeople.values()) if (g.visible) dot(g.position, '#8abbb2', 2);
  for (const g of others.values()) dot(g.position, '#8abbb2', 3);
  for (const st of stations) dot(st, '#f5da91', 2);
  const playerPosition =
    stations[turretIndex] ?? (onFoot && selfBase() ? baseWorld(selfBase()) : me.position);
  dot(playerPosition, '#d5ef73', 4);
  const heading =
    turretIndex >= 0
      ? turretAim.yaw
      : onFoot
        ? groundView.yaw
        : new T.Euler().setFromQuaternion(me.quaternion, 'YXZ').y;
  const px = 110 + playerPosition.x / 0.04,
    pz = 110 + (playerPosition.z / 0.04) * 0.88;
  radar.strokeStyle = '#d5ef73';
  radar.beginPath();
  radar.moveTo(px, pz);
  radar.lineTo(px - Math.sin(heading) * 10, pz - Math.cos(heading) * 10);
  radar.stroke();
  radar.font = '10px sans-serif';
  radar.fillStyle = '#9fb9a5';
  radar.fillText('RADAR / BUREAU 01', 9, 15);
}
let lastCountdownTick = null;
let lastSwarmAudioAt = -Infinity;
let activeSwarmAudioKeys = new Set();
function updateAudio() {
  if (!joined) return;
  const purg = spectating ? observationRealm !== 'office' : !!respawnAt,
    activeCamera = purg ? purgCamera : camera,
    sceneName = purg ? 'purgatory' : 'flight',
    changed = sound.scene !== sceneName;
  sound.distanceScale = purg ? PURGATORY_FRAME.unit : ACTOR_UNIT;
  sound.setScene(sceneName);
  activeCamera.updateMatrixWorld();
  sound.listener(
    activeCamera.position,
    new T.Vector3(0, 0, -1).applyQuaternion(activeCamera.quaternion),
    new T.Vector3(0, 1, 0).applyQuaternion(activeCamera.quaternion),
  );
  if (changed) {
    const pos = purg ? purgWorld({ x: soulBody?.x || 0, z: soulBody?.z || 4 }, 1.3) : me.position;
    sound.play('spawn', pos, { ref: purg ? 8 : 16, level: 0.65 });
  }
  const keep = new Set();
  if (!purg) {
    keep.add('office-ambience');
    sound.loop('office-ambience', 'ambience', { x: -2, y: 1.2, z: 1.1 }, { ref: 500 });
    const seconds =
      snap?.phase === 'prep' && snap.next_wave_at > 0
        ? Math.ceil((snap.next_wave_at - Date.now() - clockOffset) / 1000)
        : null;
    if (seconds !== lastCountdownTick && seconds > 0 && seconds <= 3)
      sound.play('tick', camera.position, { ref: 8 });
    lastCountdownTick = seconds;
    if (
      myVehicle &&
      myVehicle.state.hp > 0 &&
      (crewSeat === 'pilot' ? engine : myVehicle.state.engine) &&
      remainingFuel() > 0
    ) {
      keep.add('engine-self');
      sound.loop('engine-self', 'engine', me.position, {
        rate: 0.65 + (crewSeat === 'pilot' ? gas : myVehicle.state.gas || 0) * 1.2,
        level: 0.65 * (isRotorcraft(myVehicle.type) ? (myVehicle.state.rotorPower ?? 1) : 1),
        ref: 14,
        priority: 2,
      });
    }
    // Every crewed plane gets a logical engine loop; the voice manager keeps
    // the loudest ones real and the others virtual.
    const planes = [...others.entries()].filter(
      ([key, g]) =>
        g.visible &&
        key !== myVehicle?.id &&
        snap?.vehicles.find((v) => v.id === key)?.seats.length > 0,
    );
    for (const [id, g] of planes) {
      const pilot = snap?.vehicles.find((p) => p.id === id);
      if (pilot?.state.engine === 0 || pilot?.supplies?.fuel <= 0) continue;
      const key = 'engine-' + id;
      keep.add(key);
      sound.loop(key, 'engine', g.position, {
        rate:
          0.8 +
          Math.min(
            1.2,
            new T.Vector3().fromArray(pilot?.state.v || [0, 0, 0]).length() / MAP.metres(50),
          ),
        ref: 10,
      });
    }
    for (const v of snap?.vehicles || []) {
      const g = fleetModels.get(v.id);
      if (!g?.visible) continue;
      const state = myVehicle?.id === v.id && crewSeat === 'pilot' ? localMotion() : v.state,
        forward = new T.Vector3(0, 0, -1).applyQuaternion(g.quaternion),
        speed = new T.Vector3().fromArray(state.v).length() / MAP.ratio,
        intensity = diveIntensity(speed, forward.y, VEHICLES[v.type].maxSpeed);
      if (v.type === 'interceptor' && v.seats.length && intensity > 0.01) {
        const key = 'dive-' + v.id;
        keep.add(key);
        sound.loop(key, 'dive', g.position, {
          rate: 0.7 + intensity * 0.8,
          level: intensity,
          ref: 22,
        });
      }
    }
    // Air rubbing along stalling wings: silent in normal flight, hissing as the stall nears.
    for (const v of snap?.vehicles || []) {
      const flow = airRibbons.levels.get(v.id),
        g = fleetModels.get(v.id);
      if (!flow || flow.level < 0.03 || !g?.visible || !v.seats.length) continue;
      const own = myVehicle?.id === v.id;
      const key = 'airflow-' + v.id;
      keep.add(key);
      sound.loop(key, 'airflow', own ? me.position : g.position, {
        rate: 0.8 + 0.5 * flow.level,
        level: flow.level ** 1.4,
        ref: own ? 14 : 10,
        ...(own ? { priority: 2 } : {}),
      });
    }
    // Stable audio regions for dense swarms: refresh positions/gain at 10 Hz.
    // Existing HRTF panners smooth motion between audio refreshes.
    const audioTime = performance.now();
    if (changed || audioTime - lastSwarmAudioAt >= 100) {
      lastSwarmAudioAt = audioTime;
      const sources = swarmAudioGroups(insects, activeCamera.position, {
        cellSize: MAP.metres(40),
        maxDistance: MAP.metres(1500),
        maxSources: 5,
        preferred: activeSwarmAudioKeys,
      });
      activeSwarmAudioKeys = new Set(sources.map((source) => source.key));
      for (const source of sources)
        sound.loop(source.key, 'insect', source.position, {
          ref: 20,
          level: source.level,
          rate: source.rate,
        });
    }
    for (const gun of groundDefenseUI.gatlingSounds(activeCamera.position)) {
      keep.add(gun.key);
      sound.loop(gun.key, 'gatling', gun.position, { rate: gun.rate, level: gun.level, ref: 10 });
    }
    for (const key of activeSwarmAudioKeys) keep.add(key);
  } else {
    activeSwarmAudioKeys.clear();
    lastSwarmAudioAt = -Infinity;
    for (const b of (soulArena?.bodies || []).filter((b) => b.kind === 'enemy' && !b.gone)) {
      const key = 'soul-bug-' + b.id;
      keep.add(key);
      sound.loop(key, 'insect', purgWorld(b, 0.9), { ref: 5, level: 0.6, rate: 0.8 });
    }
  }
  sound.keep(keep);
}
let prev = performance.now(),
  acc = 0;
const powerText = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
function updateCountdown() {
  const seconds = Math.max(
    0,
    Math.ceil(((snap?.next_wave_at || 0) - Date.now() - clockOffset) / 1000),
  );
  waveCouncil.countdown(seconds);
  if (snap?.phase !== 'prep') {
    $('start').disabled = false;
    return;
  }
  $('phaseText').textContent = snap.mission_started
    ? 'Prochaine vague dans ' + seconds + ' s'
    : 'Lancez la préparation de la première vague.';
  $('start').textContent = !snap.mission_started
    ? 'Lancer la partie →'
    : 'Lancer la vague maintenant →';
  $('start').disabled = !!snap.mission_started && !snap.preparation;
}
const meView = new RenderInterpolation();
const meTarget = {
  read: () => [...me.position.toArray(), ...me.quaternion.toArray()],
  write: (p) => {
    me.position.set(p[0], p[1], p[2]);
    me.quaternion.set(p[3], p[4], p[5], p[6]);
  },
};
function frame(now) {
  requestAnimationFrame(frame);
  frameIndex++;
  const dt = Math.min(Math.max(0, (now - prev) / 1000), 0.25);
  prev = now;
  const zoomFov = holdZoom.fov(zoomScope());
  if (camera.fov !== zoomFov) {
    camera.fov = zoomFov;
    camera.updateProjectionMatrix();
  }
  groundDefenseUI.update();
  if (!respawnAt)
    for (const round of groundDefenseUI.takeGatlingShots())
      sentryShotVisual(round.id, round.target, null, true);
  forecastScene.update(
    snap,
    groundDefenseUI.active && groundDefenseUI.enabled() ? groundDefenseUI.candidate : null,
    now,
  );
  hitEffects.update(dt, camera);
  bloodEffects.update(dt);
  combatEffects.update(dt, camera);
  crashEffects.update(dt, solids());
  if (joined) {
    renderDeliveries();
    enemies(Date.now());
    updateOthers(dt);
    engineSmoke.update(dt);
    airRibbons.update(dt, camera);
    updateOrdnance(dt);
    acc += dt;
    // The vehicle I drive is shown between its last two physics steps (src/engine/net/render-interpolation.ts):
    // the screen's frames and the 120 Hz steps do not line up, and the raw last step stutters.
    meView.restore(meTarget);
    const smooth = !!myVehicle && !onFoot && !respawnAt && crewSeat === 'pilot';
    if (!smooth) meView.reset();
    while (acc >= 1 / 120) {
      if (smooth) meView.step(meTarget, () => physics(1 / 120));
      else physics(1 / 120);
      acc -= 1 / 120;
    }
    if (smooth && !onFoot && !respawnAt && myVehicle) meView.show(meTarget, acc * 120);
    if (turretIndex >= 0) {
      $('crosshair').classList.remove('hidden');
      $('crosshair').classList.remove('offscreen');
    }
    if (!respawnAt && now > msgUntil)
      $('notice').textContent = controlFocus.active
        ? ''
        : 'Curseur libre · Cliquez dans le décor pour reprendre';
    if (myVehicle && !onFoot && !respawnAt) {
      const assisted = true;
      if (assisted) mouseCameraRotation(T, mouseDirection, mouseCameraQ, dt);
      else if (controlFocus.active && !keys.KeyC) {
        mouseDirection.set(0, 0, -1).applyQuaternion(me.quaternion);
        mouseCameraQ.copy(me.quaternion);
      }
      if (!keys.KeyC || !controlFocus.active) {
        freeLook.yaw *= Math.exp(-12 * dt);
        freeLook.pitch *= Math.exp(-12 * dt);
      }
      const baseQ = assisted ? mouseCameraQ : me.quaternion;
      const orbit = baseQ
        .clone()
        .multiply(
          new T.Quaternion().setFromEuler(new T.Euler(freeLook.pitch, freeLook.yaw, 0, 'YXZ')),
        );
      if (airView()) airViewCamera(dt);
      else if (castorTopView()) {
        const pose = topViewPose(T, me.position, topViewHeight);
        followMoving(camera.position, pose.eye, new T.Vector3(vel.x, 0, vel.z), 10, dt);
        camera.up.lerp(pose.up, 1 - Math.exp(-10 * dt)).normalize();
        camera.lookAt(pose.target);
        camera.updateMatrixWorld();
        // The light machine gun fires at the floor point under the cursor.
        const ground = topViewGroundPoint(
          T,
          camera,
          topCursor,
          me.position.y - VEHICLES.castor.gear,
        );
        if (ground) {
          ground.y += MAP.metres(0.5);
          const from = me.position.clone().add(new T.Vector3(0, 2 * ACTOR_UNIT, 0));
          if (ground.distanceToSquared(from) > 1e-10)
            mouseDirection.copy(ground.sub(from).normalize());
        }
      } else {
        const offset = (
          myVehicle?.type === 'flyingcastor'
            ? new T.Vector3(0, 7, 21)
            : new T.Vector3(0, myVehicle?.type === 'castor' ? 6 : 3.5, 11)
        )
          .multiplyScalar(ACTOR_UNIT)
          .applyQuaternion(orbit);
        followClear(me.position, me.position.clone().add(offset), vel, dt);
        camera.up.set(0, 1, 0).applyQuaternion(orbit);
        camera.lookAt(
          me.position
            .clone()
            .add(new T.Vector3(0, 0, -60).multiplyScalar(ACTOR_UNIT).applyQuaternion(orbit)),
        );
      }
    }
    updateAimHUD();
    $('speed').textContent = formatSpeed(vel.length());
    $('alt').textContent = formatDistance(me.position.y);
    $('gas').textContent = Math.round(gas * 100);
    $('health').textContent = Math.max(0, Math.round(hp)) + ' PV';
    $('hpbar').style.width = (hp / vehicleMaxHP(myVehicle?.type)) * 100 + '%';
    networkStatus();
    drawRadar();
    updateCountdown();
  } else {
    $('altitudeFog').style.opacity = 0;
    serviceZones.update([]);
    engineSmoke.clear();
    airRibbons.clear();
    const lobbyBase = OFFICE_LAYOUT.base;
    camera.position.set(
      lobbyBase.originX + 0.15 + Math.sin(now * 0.00008) * 0.08,
      lobbyBase.deckY + 0.18,
      lobbyBase.originZ + 0.47,
    );
    camera.lookAt(lobbyBase.originX, lobbyBase.deckY + 0.01, lobbyBase.originZ - 0.08);
    me.userData.prop.rotation.z += dt * 15;
  }
  stepProjectiles(dt);
  flushRapidImpacts(now);
  if (respawnAt) {
    $('mouseAim').classList.add('hidden');
    $('mouseHint').classList.add('hidden');
    canvas.classList.remove('mouseFlight');
  }
  if (joined) updateBaseWorld(dt, now);
  updateVehicles(dt);
  updatePlacement();
  updateDebugTools();
  for (const model of turrets) if (model?.userData.dish) animateRadar(model, dt, joined);
  updateFallingEnemies(dt);
  updateContextHUD();
  midgeBatch.flush(insects, now);
  walkerBatch.flush(insects);
  flyerBatch.flush(insects, now);
  tracerPool.flush();
  // One world, one scene (src/office/arena-frame.ts): the camera's altitude chooses whether
  // the office or Saint Pierre's sky is drawn (src/office/sky-passage.ts).
  trackSelfPosition();
  updateDeathSequence(dt);
  const dead = !!respawnAt && !!soulBody && !spectating;
  if (dead) {
    physicalPurgatory(dt, now);
    updateAimedPurgatory();
  }
  const view = spectating && observationCamera ? observationCamera : dead ? purgCamera : camera;
  const sky = joined && inSky(view.position.y);
  setSkyView(sky);
  // The queue's souls, Saint Pierre and the guard, seen from the sky by the living.
  if (sky && !dead) observedPurgatory(dt);
  $('altitudeFog').style.opacity = joined && !dead ? passageWhiteness(view.position.y) : 0;
  if (sky) purgatory.prerender(renderer, view);
  renderer.render(scene, view);
  if (dead) {
    postSelection.color = aimedPurgatory ? SIGNAL_COLOR : null;
    postSelection.render(scene, view);
  }
  appearancePicker.draw(renderer, dt);
  // Outline of the aimed post, over the office frame only (src/vehicles/post-highlight.ts).
  if (!spectating && !respawnAt) postSelection.render(scene, camera);
  fpsCounter.draw(renderer, dt);
  updateAudio();
  gunSalvos.update(
    !spectating && canCapture() && myVehicle?.type === 'spitfire' && !respawnAt
      ? myVehicle.id + ':' + crewSeat
      : null,
    now,
    (index) => {
      const node = me.userData.muzzles[index];
      me.updateWorldMatrix(true, true);
      bullet(
        node.getWorldPosition(new T.Vector3()),
        spreadDirection(T, new T.Vector3(0, 0, -1).applyQuaternion(me.quaternion)),
        vehicleColor(myVehicle),
        true,
      );
    },
  );
  updateTankReticle();
}
requestAnimationFrame(frame);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  if (observationCamera) {
    observationCamera.aspect = camera.aspect;
    observationCamera.updateProjectionMatrix();
  }
  renderer.setSize(innerWidth, innerHeight);
});

let placementKind = 'dca';
let placingEquipment = false,
  placementCandidate = null,
  purchaseBusy = false,
  placementToken = null;
const ghosts = {
  ...Object.fromEntries(Object.keys(FIXED_DCA).map((kind) => [kind, makeFixedDca(T, { kind })])),
  refuel: installationModel({ kind: 'refuel', x: 0, y: 0, z: 0 }),
  radar: installationModel({ kind: 'radar', x: 0, y: 0, z: 0 }),
  bed: installationModel({ kind: 'bed', x: 0, y: 0, z: 0 }),
  fighter: makePlane('#badb84'),
  bomber: makeBomber('#badb84'),
  lightfighter: makeLightFighter(),
  medbomber: makeMediumBomber(),
  interceptor: makeStuka('#badb84'),
  helicopter: makeHelicopter('#badb84'),
  flaktruck: makeFlakTruck('#badb84'),
  castor: makeCastor(),
  flyingcastor: makeFlyingCastor(),
  tank: makeTank('#badb84'),
  spitfire: makeSpitfire('#badb84'),
};
let ghost = ghosts.dca;
for (const [kind, model] of Object.entries(ghosts)) {
  if (VEHICLES[kind]) model.scale.setScalar(vehicleUnit(kind));
  if (isFixedDca(kind)) scene.add(model);
  model.visible = false;
  model.traverse((o) => {
    if (o.isMesh) {
      o.material = o.material.clone();
      o.material.transparent = true;
      o.material.opacity = 0.45;
      o.material.depthWrite = false;
      o.userData.projectileSolid = false;
    }
  });
}
// In Saint Pierre's sky (dead or alive): no bank, no workshop, no construction
// (docs/purgatory-sky.md); they come back in the office.
function inHeaven() {
  return !!respawnAt || skyView;
}
function heavenRefuses() {
  if (!inHeaven()) return false;
  notify('Ni banque, ni atelier, ni construction dans le ciel de Saint Pierre', 2);
  return true;
}
function toggleShop() {
  if ($('shop').classList.contains('hidden') && heavenRefuses()) return;
  if (
    flightTuningUI.opened ||
    bankUI.opened ||
    bedUI.opened ||
    purchaseUI.opened ||
    vipUI.opened ||
    upgradeUI.opened
  )
    return;
  if (!joined || respawnAt || sheetOpen('papers')) return;
  if (placingEquipment) cancelPlacement();
  debugTools.cancel();
  const open = $('shop').classList.contains('hidden');
  $('shop').classList.toggle('hidden', !open);
  if (open) {
    releaseMouse();
    renderShop();
  } else captureMouse();
}
function renderShop() {
  if (!snap) return;
  $('wallet').textContent = snap.lab?.enabled ? '∞ $ · LAB' : snap.dollars + ' $';
  $('shopBalance').textContent = snap.lab?.enabled
    ? 'Ressources illimitées · Laboratoire'
    : snap.dollars + ' $ · Caisse commune';
  const key = JSON.stringify([
    snap.dollars,
    snap.lab?.enabled,
    snap.equipment?.length,
    snap.purchases,
    !!myVehicle,
    turretIndex,
    selfBase()?.grounded,
    purchaseBusy,
  ]);
  if ($('shopItems').dataset.key === key) return;
  $('shopItems').dataset.key = key;
  $('shopItems').replaceChildren();
  for (const column of shopColumns()) {
    const section = document.createElement('section'),
      heading = document.createElement('h3');
    heading.textContent = column.title;
    section.append(heading);
    for (const item of column.items)
      if (globalThis.MOUCHERON_UDP || !['dcaRapid', 'dcaHeavy'].includes(item))
        section.append(shopCard(item));
    $('shopItems').append(section);
  }
  // Debug mode: dummies and live enemies to place (debug-tools.ts).
  $('shopItems').classList.toggle('debugShop', !!snap.lab?.enabled);
  if (snap.lab?.enabled) $('shopItems').append(...debugTools.shopSections());
}
let shopThumbs;
function shopPicture(item, holder) {
  try {
    shopThumbs ||= new ShopThumbnails(T);
    shopThumbs.picture(item).then((url) => {
      if (!url) return;
      const img = new Image();
      img.alt = '';
      img.src = url;
      holder.replaceChildren(img);
    });
  } catch {
    // No second GPU context available: the card simply has no picture.
  }
}
function shopCard(item) {
  const profile = SHOP[item],
    card = document.createElement('button'),
    picture = document.createElement('div'),
    title = document.createElement('h4'),
    cost = document.createElement('strong'),
    owned = !myVehicle && snap.purchases?.find((o) => o.owner === id && o.item === item),
    price = shopPrice(item, purchaseCount(snap, item), snap.balance);
  card.type = 'button';
  card.className = 'shopCard';
  card.dataset.item = item;
  picture.className = 'shopPicture';
  shopPicture(item, picture);
  title.textContent = profile.name;
  cost.textContent = owned ? 'Déjà payé · Reprendre la pose' : price + ' $';
  card.disabled =
    purchaseBusy ||
    (!owned && snap.dollars < price) ||
    (['placement', 'vehicle'].includes(profile.kind) &&
      !myVehicle &&
      (turretIndex >= 0 || selfBase()?.grounded === false));
  card.onclick = () => {
    if (['placement', 'vehicle'].includes(profile.kind)) {
      if (owned) beginPlacement(owned);
      else
        purchaseUI.open(
          item,
          snap.pilots.find((p) => p.id === id),
        );
    } else purchase(item);
  };
  card.append(picture, title, cost);
  return card;
}
async function purchase(item) {
  if (purchaseBusy) return;
  if (SHOP[item]?.kind === 'placement') return;
  purchaseBusy = true;
  renderShop();
  try {
    accept(
      await api('buy', {
        id,
        item,
        expectedPrice: shopPrice(item, purchaseCount(snap, item), snap.balance),
        request:
          globalThis.crypto?.randomUUID?.() ||
          Date.now().toString(36) +
            '-' +
            Math.random().toString(36).slice(2) +
            '-' +
            Math.random().toString(36).slice(2),
        ground: groundReport(),
        position: placementCandidate,
      }),
    );
    sound.play('board', camera.position, { ref: 8 });
  } catch (e) {
    notify(e.message, 4);
  } finally {
    purchaseBusy = false;
    renderShop();
  }
}
function cancelPlacement() {
  placingEquipment = false;
  placementCandidate = null;
  placementToken = null;
  ghost.visible = false;
}
function cameraPlacement(reach) {
  const b = selfBase();
  return (
    b &&
    aimPlacement(baseWorld(b), camera.position, camera.getWorldDirection(new T.Vector3()), reach)
  );
}
function updatePlacement() {
  if (!placingEquipment) return;
  const body = selfBase();
  if (!body || myVehicle || turretIndex >= 0 || respawnAt) {
    cancelPlacement();
    return;
  }
  const w = { ...baseWorld(body), face: body.face };
  const reach = PLACEMENT_REACH;
  const p = reachClampedPlacement(
      w,
      camera.position,
      camera.getWorldDirection(new T.Vector3()),
      reach * PLACEMENT_PREVIEW_FRACTION,
      (origin, direction) => aimPlacement(w, origin, direction, reach),
      (x, y, z) => new T.Vector3(x, y, z),
    ),
    candidate =
      body.grounded !== false && p
        ? supportedPlacement(
            { ...p, angle: placementFacing(w, p) },
            solids(),
            [
              ...stations,
              ...(snap?.vehicles || [])
                .filter((v) => v.state.landed)
                .map((v) => ({
                  x: v.state.p[0],
                  y: v.state.p[1],
                  z: v.state.p[2],
                  clearance: (VEHICLES[v.type].span * ACTOR_UNIT) / 2,
                })),
            ],
            placementKind,
          )
        : null;
  placementCandidate = candidate;
  ghost.visible = !!p;
  if (p) ghost.rotation.y = candidate?.angle ?? placementFacing(w, p);
  if (p) ghost.position.set(p.x, (candidate?.y ?? w.y) + (VEHICLES[placementKind]?.gear || 0), p.z);
  ghost.traverse((o) => {
    if (o.isMesh) o.material.color.set(candidate ? '#badb84' : '#e87b68');
  });
}
$('shopOpen').onclick = toggleShop;
$('shopClose').onclick = toggleShop;

const fallingEnemies = [];
function disposeCorpse(corpse) {
  scene.remove(corpse.g);
  sound.endFollowing(corpse.soundKey);
  corpse.g.traverse((o) => o.geometry?.dispose());
  for (const m of corpse.materials) m.dispose();
}
function fallEnemy(enemy) {
  let g = insects.get(enemy);
  if (!g) return;
  insects.delete(enemy);
  insectStatus.remove(enemy);
  if (g.userData.instancedMidge || g.userData.instancedWalker || g.userData.instancedFlyer) {
    // Only up to 80 fallen bodies need real meshes; living insects stay batched.
    const corpse = insect(g.userData.enemyType);
    // A walker falls in the stride it was taking.
    if (g.userData.instancedWalker) corpse.userData.walk.pose(g.userData.walkPhase);
    corpse.position.copy(g.position);
    corpse.quaternion.copy(g.quaternion);
    corpse.scale.copy(g.scale);
    corpse.userData.velocity = g.userData.velocity;
    g = corpse;
  }
  const clones = new Map();
  g.traverse((o) => {
    if (o.isMesh) {
      if (!clones.has(o.material)) {
        const m = o.material.clone();
        m.transparent = true;
        m.userData.fadeBase = m.opacity;
        m.depthWrite = false;
        clones.set(o.material, m);
      }
      o.material = clones.get(o.material);
    }
  });
  for (const material of g.userData.disposables || []) material.dispose();
  fallingEnemies.push({
    g,
    ground: !!currentRoster()[enemy]?.ground,
    soundKey: 'fall:' + snap.wave + ':' + enemy,
    sounded: false,
    landed: false,
    materials: [...clones.values()],
    age: 0,
    v: (g.userData.velocity || new T.Vector3())
      .clone()
      .clampLength(0, MAP.metres(30))
      .multiplyScalar(0.4),
  });
  while (fallingEnemies.length > 80) disposeCorpse(fallingEnemies.shift());
}
function updateFallingEnemies(dt) {
  for (let i = fallingEnemies.length - 1; i >= 0; i--) {
    const c = fallingEnemies[i];
    c.age += dt;
    if (!c.ground && !c.sounded) {
      c.sounded = true;
      if (!respawnAt) sound.followOnce(c.soundKey, 'fall', c.g.position, { ref: 18 });
    }
    if (!c.ground && c.sounded && !respawnAt) sound.moveFollowing(c.soundKey, c.g.position);

    const previous = c.g.position.y;
    c.v.y -= MAP.metres(REFERENCE.gravity) * dt;
    c.v.multiplyScalar(Math.exp(-0.35 * dt));
    c.g.position.addScaledVector(c.v, dt);
    // The top of whatever it falls onto, from just above where it was.
    const from = previous + INSECT_SCALE;
    const floor = Math.max(
      0,
      solids()?.surfaceBelow(c.g.position.x, from, c.g.position.z, from + 1, 0) ?? 0,
    );
    if (c.g.position.y < floor + INSECT_SCALE * 0.25) {
      c.g.position.y = floor + INSECT_SCALE * 0.25;
      c.v.set(0, 0, 0);
      if (!c.landed) {
        c.landed = true;
        sound.endFollowing(c.soundKey);
      }
    } else {
      c.g.rotation.x += dt * 2.6;
      c.g.rotation.z += dt * 1.7;
    }
    const opacity = Math.max(0, 1 - c.age / 4);
    for (const m of c.materials) m.opacity = (m.userData.fadeBase ?? 1) * opacity;
    if (c.age >= 4) {
      disposeCorpse(c);
      fallingEnemies.splice(i, 1);
    }
  }
}

// Issue #106: tracers no longer carry a per-vehicle colour.
function vehicleColor() {
  return new T.Color(TRACER_COLOR);
}
let crewRenderKey = '';
function renderCrew() {
  const self = snap?.pilots.find((p) => p.id === id),
    panel = $('crewPanel');
  if (!panel) return;
  const vehicle = snap?.vehicles.find((v) => v.id === self?.vehicle_id);
  const previous = activeTransfer?.id;
  activeTransfer =
    snap?.seatRequests?.find(
      (r) =>
        (r.requester === id && r.status === 'signing') ||
        (r.recipient === id && r.status === 'offered'),
    ) || null;
  if (activeTransfer && activeTransfer.id !== previous) {
    boardingOpen = true;
    releaseMouse();
    paperContext = '';
  }
  panel.classList.toggle('hidden', !vehicle || VEHICLES[vehicle.type].seats.length < 2);
  const renderKey = JSON.stringify([
    self?.vehicle_id,
    self?.seat,
    vehicle?.seats,
    snap?.seatRequests,
  ]);
  if (renderKey === crewRenderKey) return;
  crewRenderKey = renderKey;
  panel.replaceChildren();
  if (!vehicle) return;
  const title = document.createElement('strong');
  title.textContent = 'Postes du ' + VEHICLES[vehicle.type].name;
  panel.append(title);
  const pending = snap.seatRequests?.find((r) => r.requester === id || r.recipient === id);
  if (pending) {
    const status = document.createElement('p');
    status.textContent =
      pending.status === 'offered'
        ? 'Demande signée · attente du collègue'
        : 'Contrat de transfert à signer';
    panel.append(status);
    const cancel = document.createElement('button');
    cancel.textContent = pending.recipient === id ? 'Refuser l’échange' : 'Annuler la demande';
    cancel.onclick = () => action('seat-reject', { request: pending.id });
    panel.append(cancel);
    if (activeTransfer) {
      const open = document.createElement('button');
      open.textContent = 'Ouvrir le contrat';
      open.onclick = () => {
        boardingOpen = true;
        renderPaper();
      };
      panel.append(open);
    }
  } else
    for (const seat of VEHICLES[vehicle.type].seats) {
      const occupant = vehicle.seats.find((s) => s.seat === seat),
        button = document.createElement('button');
      button.textContent =
        '[' +
        (VEHICLES[vehicle.type].seats.indexOf(seat) + 1) +
        '] ' +
        SEAT_NAMES[seat] +
        (occupant
          ? ' · ' + (snap.pilots.find((p) => p.id === occupant.pilot)?.name || 'Occupé')
          : ' · Libre') +
        (seat === self.seat ? ' · Vous' : '');
      button.disabled = seat === self.seat;
      button.classList.toggle('currentSeat', seat === self.seat);
      button.onclick = () => action('seat-request', { seat });
      panel.append(button);
    }
}

const deliveryModels = new Map();
function renderDeliveries() {
  const active = new Set();
  for (const delivery of snap?.deliveries || []) {
    active.add(delivery.token);
    let model = deliveryModels.get(delivery.token);
    if (!model) {
      model = new T.Group();
      const crate = new T.Mesh(
        new T.BoxGeometry(MAP.metres(4), MAP.metres(3), MAP.metres(4)),
        new T.MeshStandardMaterial({ color: '#bb8c44' }),
      );
      model.add(crate);
      const canopy = new T.Mesh(
        new T.SphereGeometry(MAP.metres(5), 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
        new T.MeshStandardMaterial({ color: '#e2d6ad', side: T.DoubleSide }),
      );
      canopy.position.y = MAP.metres(7);
      model.add(canopy);
      scene.add(model);
      deliveryModels.set(delivery.token, model);
    }
    model.position.set(
      delivery.x,
      deliveryHeightAt(delivery, Date.now() + clockOffset),
      delivery.z,
    );
  }
  for (const [token, model] of deliveryModels)
    if (!active.has(token)) {
      scene.remove(model);
      model.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      deliveryModels.delete(token);
    }
}
function remainingFuel() {
  const supply = myVehicle?.supplies;
  if (!supply) return 300;
  if (supply.servicing) return supply.fuel;
  const age = Math.max(0, (performance.now() - (snap.receivedAt || performance.now())) / 1000);
  const consumption = isRotorcraft(myVehicle.type)
    ? (crewSeat === 'pilot' ? landed : myVehicle.state.landed)
      ? 0
      : 1
    : crewSeat === 'pilot'
      ? gas
      : myVehicle.state.gas || 0;
  const powered = crewSeat === 'pilot' ? engine : myVehicle.state.engine;
  return Math.max(0, supply.fuel - (powered ? consumption * age : 0));
}
function installationModel(st) {
  const g = st.kind === 'bed' ? makeBed(T) : makeServiceStation(T, st.kind);
  g.position.set(st.x, st.y, st.z);
  g.scale.setScalar(MAP.ratio);
  scene.add(g);
  return g;
}

function heliAimPoint() {
  const direction = weaponDirection(),
    origin = camera.position.clone(),
    ray = new T.Ray(origin, direction);
  const reach = MAP.metres(250);
  const distance = Math.min(reach, solidRayDistance(ray, reach));
  return origin.addScaledVector(direction, distance).toArray();
}
function activeMissile() {
  for (const shot of localShots.values())
    if (shot.weapon === 'missile' && shot.vehicle === myVehicle?.id) return shot;
  return snap?.ordnance?.find((s) => s.weapon === 'missile' && s.vehicle === myVehicle?.id);
}
function useHeliMissile() {
  const missile = activeMissile();
  if (!missile) return fireHeavy('missile');
  // Only its shooter detonates a missile, where it is now.
  if (localShots.get(missile.shot) === missile) detonateLocalMissile(missile);
}
function heliGunnerView(mount, dir, up) {
  mount.updateWorldMatrix(true, true);
  const muzzle = mount.userData.muzzle.getWorldPosition(new T.Vector3());
  const right = dir.clone().cross(up).normalize();
  return {
    eye: muzzle
      .clone()
      .addScaledVector(dir, -MAP.metres(0.7))
      .addScaledVector(right, -MAP.metres(0.25))
      .addScaledVector(up, MAP.metres(0.15)),
    target: muzzle.clone().addScaledVector(dir, MAP.metres(250)),
    muzzle,
  };
}
function currentAmmoKey() {
  if (myVehicle?.type === 'helicopter') return crewSeat === 'pilot' ? 'rocket' : 'copilot';
  if (myVehicle?.type === 'flaktruck') return 'proximity';
  return myVehicle?.type === 'tank' && crewSeat === 'cannon' ? 'coax' : crewSeat;
}
function hasAmmo() {
  return (
    !myVehicle ||
    aircraftFire.available(myVehicle.id, crewSeat, myVehicle.supplies, currentAmmoKey()) >= 1
  );
}
const predictedReloads = new Map();
const reloadKey = (vehicle, weapon) => vehicle.id + ':' + heavyLane(weapon);
const reloadNow = () => serverClock.now(performance.now()) ?? Date.now() + clockOffset;
const predictedReadyAt = (vehicle, weapon) => predictedReloads.get(reloadKey(vehicle, weapon)) || 0;
function nextHeavyTime(vehicle, weapon) {
  return heavyReadyAt(
    vehicle,
    weapon,
    snap?.balance?.fireRate ?? 1,
    predictedReadyAt(vehicle, weapon),
  );
}
// Heavy weapons are simulated by their shooter (src/combat/heavy-sim.ts): the shell
// leaves the displayed muzzle at once, flies and collides in this browser, and
// its impact (damage included, friends too) is reported to the server, which
// only debits ammunition and cadence and informs the other players.
const rocketSides = new Map();
function launchVehicle() {
  // The pose the shooter sees: its own aircraft, or the pilot's as displayed.
  const pilot = myVehicle.seats?.find?.((s) => s.seat === 'pilot')?.pilot;
  const motion =
    crewSeat === 'pilot'
      ? { p: me.position.toArray(), q: me.quaternion.toArray(), v: vel.toArray() }
      : pilot && pilot !== id
        ? remoteMotion(
            snap.pilots.find((p) => p.id === pilot) || { id: pilot, state: myVehicle.state },
          )
        : myVehicle.state;
  const side = -(rocketSides.get(myVehicle.id) || -1);
  return {
    ...myVehicle,
    state: { ...myVehicle.state, p: [...motion.p], q: [...motion.q], v: [...motion.v] },
    rocketSide: side,
    proximity: mobileProximity,
  };
}
function launchLocal(projectile) {
  projectile.bonus *= snap?.balance?.damage ?? 1;
  localShots.set(projectile.shot, projectile);
  return projectile;
}
// Main-gun recoil: seen on every client from the shell's launch record, felt by the machine
// that simulates the hull (its driver, or the room host when nobody drives).
const gunKicks = new Map(),
  kickSeen = new Set();
function noteTankShot(vehicleId, shot, aim, atMs) {
  if (kickSeen.has(shot)) return;
  kickSeen.add(shot);
  if (kickSeen.size > 400) kickSeen.delete(kickSeen.values().next().value);
  gunKicks.set(vehicleId, atMs);
  // A tank nobody drives is the server's (src/vehicles/server/ecs-host.ts): it applies the recoil itself.
  if (myVehicle?.id === vehicleId && crewSeat === 'pilot') drivenRigs.get('tank')?.kick?.(aim);
}
function trackTankShots() {
  const now = serverClock.now(performance.now()) ?? Date.now() + clockOffset;
  for (const record of snap?.ordnance || []) {
    if (kickSeen.has(record.shot)) continue;
    const owner = snap.vehicles.find((v) => v.id === record.vehicle);
    if (owner?.type !== 'tank' || !HEAVY[record.weapon] || record.weapon === 'bomb') continue;
    const age = now - record.at;
    if (age > 600) kickSeen.add(record.shot);
    else {
      const n = Math.hypot(...record.v) || 1;
      noteTankShot(
        record.vehicle,
        record.shot,
        record.v.map((x) => x / n),
        performance.now() - Math.max(0, age),
      );
    }
  }
}
function gunRecoilFor(vehicleId) {
  const at = gunKicks.get(vehicleId);
  return at === undefined ? 0 : recoilAmount((performance.now() - at) / 1000);
}
async function fireHeavy(weapon = null) {
  if (
    !joined ||
    respawnAt ||
    !myVehicle ||
    !controlFocus.active ||
    !canCapture() ||
    (myVehicle.type === 'helicopter' && crewSeat === 'pilot' && keys.KeyC) ||
    (myVehicle.type === 'tank' && crewSeat === 'cannon' && keys.KeyC)
  )
    return;
  weapon ??=
    myVehicle.type === 'flaktruck' && crewSeat === 'cannon'
      ? 'proximity'
      : myVehicle.type === 'tank' && crewSeat === 'cannon'
        ? availableShell(myVehicle.supplies.ammo, selectedShell)
        : crewSeat === 'pilot'
          ? 'bomb'
          : null;
  if (!weapon || !HEAVY[weapon] || (myVehicle.supplies.ammo[weapon] || 0) < 1) return;
  if (reloadNow() < nextHeavyTime(myVehicle, weapon)) return;
  if (weapon === 'missile' && activeMissile()) return;
  const state = localMotion(),
    shot = id + ':heavy:' + ++shotSequence,
    direction = weaponDirection().toArray(),
    occupation = snap.pilots.find((p) => p.id === id).occupation,
    now = serverClock.now(performance.now()) ?? Date.now() + clockOffset;
  predictedReloads.set(
    reloadKey(myVehicle, weapon),
    now + (heavyInterval(weapon, myVehicle.type) * 1000) / (snap?.balance?.fireRate ?? 1),
  );
  const vehicle = launchVehicle();
  if (weapon === 'rocket') rocketSides.set(myVehicle.id, vehicle.rocketSide);
  if (myVehicle.type === 'tank' && crewSeat === 'cannon')
    noteTankShot(myVehicle.id, shot, direction, performance.now());
  const projectile = launchLocal(
    createOrdnance({ shot, weapon, vehicle, shooter: id, direction, now, wave: snap.wave }),
  );
  if (weapon === 'missile') projectile.occupation = occupation;
  myVehicle.supplies.ammo[weapon] = Math.max(0, (myVehicle.supplies.ammo[weapon] || 0) - 1);
  sound.play(weapon === 'bomb' ? 'exit' : 'flak', me.position, { ref: 25 });
  try {
    accept(
      await api('heavy-fire', {
        id,
        vehicle: myVehicle.id,
        occupation,
        state,
        weapon,
        proximity: mobileProximity,
        shot,
        direction,
      }),
    );
    selectedShell = availableShell(myVehicle?.supplies?.ammo || {}, selectedShell) || selectedShell;
  } catch (e) {
    // Refused (stock, cadence, seat): this shell never existed.
    localShots.delete(shot);
    notify(e.message, 2);
  }
}
// What this shooter's browser sees, for its own shells.
function heavyWorld() {
  const kills = new Set(snap?.kills || []);
  for (const k of localKills) kills.add(k);
  const roster = currentRoster(),
    cache = new Map();
  const pose = (v) => {
    const pilot = v.seats?.find?.((s) => s.seat === 'pilot')?.pilot;
    const motion =
      pilot === id && crewSeat === 'pilot'
        ? { p: me.position.toArray(), q: me.quaternion.toArray() }
        : pilot
          ? remoteMotion(snap.pilots.find((p) => p.id === pilot) || { id: pilot, state: v.state })
          : v.state;
    return { id: v.id, type: v.type, state: { p: motion.p, q: motion.q, hp: v.state.hp } };
  };
  const players = [];
  for (const p of snap?.pilots || []) {
    if (p.life !== 'alive' || p.vehicle_id) continue;
    if (p.mode === 'turret') {
      const station = snap.equipment?.[p.state?.turret];
      if (station) players.push({ id: p.id, p: [station.x, station.y + MAP.metres(1), station.z] });
      continue;
    }
    const body = baseArena?.bodies.find((b) => b.entity === p.id && !b.gone);
    if (!body) continue;
    const w = baseWorld(body);
    players.push({ id: p.id, p: [w.x, w.y + MAP.metres(0.9), w.z] });
  }
  return {
    // Boxes and props (their triangles once the decor world exists), in Rapier (solid-query.ts).
    solidSegment: (a, b) => solids()?.segment(a, b) ?? null,
    solidNearest: (point, radius) => solids()?.nearest(point, radius) ?? null,
    roster,
    killed: (i) => kills.has(i),
    frames: (time, projectile) => {
      if (snap?.phase !== 'combat' || projectile.wave !== snap.wave) return [];
      const at = Math.round(time / 50) * 50;
      if (!cache.has(at))
        cache.set(at, swarmFrame(roster, (at - snap.started) / 1000, groundMotion.sample(at)));
      return cache.get(at);
    },
    vehicles: (snap?.vehicles || []).map(pose),
    players,
    equipment: snap?.equipment || [],
    guidance: (projectile) =>
      projectile.shooter === id &&
      myVehicle?.id === projectile.vehicle &&
      crewSeat === 'copilot' &&
      !respawnAt
        ? weaponDirection().toArray()
        : null,
    missileLost: (projectile) => {
      const v = snap?.vehicles.find((x) => x.id === projectile.vehicle);
      return !v || v.state.hp <= 0;
    },
  };
}
// Local effects of an own impact, at once; the server confirms for others.
function showHeavyImpact(report) {
  effectSeen.add(report.shot);
  const point = new T.Vector3().fromArray(report.p);
  if (report.kind === 'piercing') hitEffects.burst(point, camera);
  else {
    combatEffects.blast(point, report.radius);
    sound.play('crash', point, { ref: 20 });
  }
  const roster = currentRoster();
  for (const [index, amount] of report.enemies) {
    if (localKills.has(index) || !roster[index]) continue;
    const damage = (localEnemyDamage.get(index) || 0) + amount;
    localEnemyDamage.set(index, damage);
    if (damage >= roster[index].hp) {
      localKills.add(index);
      fallEnemy(index);
    }
  }
}
// Armour-piercing shell: each enemy crossed is hit and reported at once, the
// shell flies on (it keeps 80 % of its damage per enemy, see stepHeavy).
function flushPierces(projectile) {
  const enemies = projectile.fresh;
  if (!enemies?.length) return;
  projectile.fresh = [];
  const report = {
    shot: projectile.shot,
    weapon: 'ap',
    partial: true,
    kind: 'piercing',
    p: enemies.at(-1)[2],
    radius: 0,
    enemies,
    vehicles: [],
    players: [],
    kills: [],
  };
  showHeavyImpact(report);
  action('heavy-impact', report);
}
// A shell that ricocheted: effect here, and the new flight for the server and the other players.
function flushBounces(projectile) {
  const skids = projectile.skids;
  if (!skids?.length) return;
  projectile.skids = [];
  for (const skid of skids) {
    hitEffects.burst(new T.Vector3().fromArray(skid.at), camera, {
      key: projectile.shot + ':' + skid.bounces,
    });
    sound.play('ricochet', new T.Vector3().fromArray(skid.at), { ref: 20 });
  }
  const { p, v, age, updated, bounces } = skids.at(-1);
  action('heavy-bounce', { shot: projectile.shot, p, v, age, updated, bounces });
}
function finishHeavy(projectile, impact, world) {
  if (projectile.weapon === 'missile') {
    predictedReloads.set(
      projectile.vehicle + ':missile',
      reloadNow() + 2000 / (snap?.balance?.fireRate ?? 1),
    );
  }
  localShots.delete(projectile.shot);
  if (!impact) {
    action('heavy-impact', { shot: projectile.shot, fizzle: true });
    return;
  }
  const report = heavyImpact(projectile, impact.hit, impact.frames, impact.point, world);
  if (report.kind !== 'piercing')
    reportSkyHits(
      projectile.shot,
      skyBlastHits(new T.Vector3(...report.p), Math.max(report.radius || 0, MAP.metres(4))),
    );
  showHeavyImpact(report);
  action('heavy-impact', report);
}
function updateLocalHeavy() {
  if (!localShots.size || !snap) return;
  const now = serverClock.now(performance.now()) ?? Date.now() + clockOffset,
    world = heavyWorld();
  for (const projectile of [...localShots.values()]) {
    const impact = stepHeavy(projectile, now, world);
    flushPierces(projectile);
    flushBounces(projectile);
    if (impact || projectile.done) finishHeavy(projectile, impact, world);
  }
}
function detonateLocalMissile(projectile) {
  const now = serverClock.now(performance.now()) ?? Date.now() + clockOffset,
    world = heavyWorld();
  const impact = stepHeavy(projectile, now, world);
  if (impact || projectile.done) return finishHeavy(projectile, impact, world);
  finishHeavy(
    projectile,
    { hit: {}, point: projectile.p, frames: world.frames(now, projectile) },
    world,
  );
}
// Neutral shell colours by weapon, identical for every player (issue #106).
const SHELL_COLORS = Object.fromEntries(
  Object.entries(PROJECTILES).flatMap(([name, p]) => (p.color ? [[name, p.color]] : [])),
);
// Other players' shells: flown here from their recorded launch, for display.
const remoteFlights = new Map();
function displayedShots() {
  const shots = [...localShots.values()],
    now = serverClock.now(performance.now()) ?? Date.now() + clockOffset,
    listed = new Set();
  for (const record of snap?.ordnance || []) {
    listed.add(record.shot);
    if (record.shooter === id || localShots.has(record.shot) || effectSeen.has(record.shot))
      continue;
    let flight = remoteFlights.get(record.shot);
    // A ricochet reported by the shooter (heavy-bounce) replaces the flight from the new launch.
    if (!flight || (record.bounces ?? 0) !== (flight.bounces ?? 0))
      remoteFlights.set(record.shot, (flight = structuredClone(record)));
    const owner = snap.pilots.find((p) => p.id === record.shooter);
    const relayed = owner && remoteMotion(owner)?.missile;
    if (record.weapon === 'missile' && relayed?.shot === record.shot) {
      flight.p = [...relayed.p];
      flight.v = [...relayed.v];
      flight.updated = now;
    } else
      while (flight.updated < now) {
        const dt = Math.min(1 / 60, (now - flight.updated) / 1000);
        integrateOrdnance(flight, dt);
        flight.updated += dt * 1000;
      }
    shots.push(flight);
  }
  for (const shot of remoteFlights.keys()) if (!listed.has(shot)) remoteFlights.delete(shot);
  return shots;
}
const ordnanceModels = new Map();
const missileExhaust = new MissileExhaust(T, scene);
function updateOrdnance(dt) {
  const active = new Set();
  const exhaustPositions = new Map();
  updateLocalHeavy();
  for (const shot of displayedShots()) {
    active.add(shot.shot);
    let model = ordnanceModels.get(shot.shot);
    if (!model) {
      model =
        shot.weapon === 'bomb'
          ? makeBomb()
          : new T.Mesh(
              shot.weapon === 'ap'
                ? new T.ConeGeometry(MAP.metres(0.22), MAP.metres(1.8), 8)
                : new T.CylinderGeometry(MAP.metres(0.16), MAP.metres(0.32), MAP.metres(1.2), 8),
              new T.MeshBasicMaterial({ color: SHELL_COLORS[shot.weapon] || SHELL_COLORS.he }),
            );
      if (shot.weapon === 'bomb') model.scale.setScalar(MAP.metres(0.8));
      model.userData.projectileSolid = false;
      scene.add(model);
      ordnanceModels.set(shot.shot, model);
      if (shot.weapon === 'rocket' || shot.weapon === 'missile')
        missileExhaust.attach(shot.shot, model, shot.weapon);
    }
    model.position.fromArray(shot.p);
    if (shot.weapon === 'rocket' || shot.weapon === 'missile')
      exhaustPositions.set(shot.shot, model.position);
    if (Math.hypot(...shot.v) > 1e-8)
      model.quaternion.setFromUnitVectors(
        shot.weapon === 'bomb' ? new T.Vector3(0, 0, -1) : new T.Vector3(0, 1, 0),
        new T.Vector3().fromArray(shot.v).normalize(),
      );
  }
  missileExhaust.update(dt, exhaustPositions);
  for (const [id, model] of ordnanceModels)
    if (!active.has(id)) {
      const hasExhaust = missileExhaust.emitters.has(id);
      missileExhaust.detach(id);
      scene.remove(model);
      model.traverse((o) => {
        if (!hasExhaust || o === model) {
          o.geometry?.dispose();
          o.material?.dispose();
        }
      });
      ordnanceModels.delete(id);
    }
}

const contextHUD = new ContextHUD($('contextHUD'));
const reloadHUD = new ReloadHUD($('reloadArcs'));
function updateContextHUD() {
  const modal = !canCapture();
  const model =
    joined && !modal
      ? equipmentHUD({
          vehicle: myVehicle,
          seat: crewSeat,
          turret: turretIndex >= 0,
          station: stations[turretIndex]?.kind || 'dca',
          stationAmmo: stations[turretIndex]?.ammo ?? 0,
          dead: !!respawnAt,
          hp: crewSeat === 'pilot' ? hp : (myVehicle?.state.hp ?? hp),
          speed: vel.length(),
          altitude: Math.max(0, me.position.y),
          gas,
          fuel: remainingFuel(),
          ammo: myVehicle
            ? aircraftFire.available(myVehicle.id, crewSeat, myVehicle.supplies, currentAmmoKey())
            : 0,
          shell: selectedShell,
          range: flakRange,
          proximity: mobileProximity,
          ready:
            turretIndex >= 0
              ? performance.now() >= (turrets[turretIndex]?.userData.shotAt ?? 0)
              : !myVehicle ||
                reloadNow() >=
                  nextHeavyTime(
                    myVehicle,
                    myVehicle.type === 'tank'
                      ? selectedShell
                      : currentAmmoKey() === 'rocket'
                        ? 'rocket'
                        : currentAmmoKey() === 'missile'
                          ? 'missile'
                          : 'bomb',
                  ),
          stall: !$('stallWarning').classList.contains('hidden'),
        })
      : null;
  contextHUD.update(model);
  let arcs =
    !modal && !respawnAt
      ? seatReloads({
          vehicle: myVehicle,
          seat: crewSeat,
          now: reloadNow(),
          fireRate: snap?.balance?.fireRate ?? 1,
          automaticCooldown: cooldown,
          predicted: (weapon) => predictedReadyAt(myVehicle, weapon),
          missileInFlight: !!activeMissile(),
        })
      : [];
  if (!modal && !respawnAt && turretIndex >= 0) {
    const station = stations[turretIndex],
      gun = turrets[turretIndex];
    const duration =
      ((station?.kind === 'antitank'
        ? HEAVY.antitank.interval
        : (FIXED_DCA[station?.kind]?.interval ?? FORTIFICATIONS[station?.kind]?.interval ?? 0.09)) *
        1000) /
      (snap?.balance?.fireRate ?? 1);
    arcs = [
      {
        weapon: station?.kind || 'dca',
        progress: reloadProgress(performance.now(), gun?.userData.shotAt || 0, duration),
      },
    ];
  }
  reloadHUD.update(arcs);
  const stats =
    !modal && !respawnAt
      ? cursorStats({
          vehicle: myVehicle,
          seat: crewSeat,
          hp:
            crewSeat === 'pilot'
              ? Math.min(hp, myVehicle?.state.hp ?? hp)
              : (myVehicle?.state.hp ?? hp),
          speed: Math.hypot(
            ...(crewSeat === 'pilot' ? vel.toArray() : myVehicle?.state.v || [0, 0, 0]),
          ),
          ammo: myVehicle
            ? aircraftFire.available(myVehicle.id, crewSeat, myVehicle.supplies, currentAmmoKey())
            : 0,
        })
      : null;
  const alerts =
    myVehicle && !respawnAt
      ? reserveAlerts({
          ...myVehicle,
          state: { ...myVehicle.state, hp: stats?.hp ?? myVehicle.state.hp },
          supplies: { ...myVehicle.supplies, fuel: remainingFuel() },
        })
      : [];
  if (turretIndex >= 0 && !respawnAt)
    alerts.push(
      ...reserveAlerts({
        type: 'dca',
        state: { hp },
        supplies: { ammo: { cannon: stations[turretIndex]?.ammo ?? 0 } },
      }),
    );
  if (myVehicle?.type === 'helicopter' && crewSeat === 'copilot') {
    const status = missileStatus(myVehicle, snap?.ordnance || [], Date.now() + clockOffset);
    if (status) alerts.push(status);
  }
  $('reserveAlerts').replaceChildren(
    ...alerts.map((text) => {
      const line = document.createElement('div');
      line.textContent = text;
      return line;
    }),
  );
  $('cursorStats').classList.toggle('hidden', !stats);
  if (stats) {
    $('cursorSpeed').textContent = formatSpeed(stats.speed);
    $('cursorHealth').textContent = Math.ceil(stats.hp) + ' PV';
    $('cursorAmmo').textContent = cursorAmmoText({
      vehicle: myVehicle,
      seat: crewSeat,
      ammo: stats.ammo,
      proximity: mobileProximity,
      guiding: !!activeMissile(),
    });
    setBar($('cursorHPbar'), stats.hp, vehicleMaxHP(myVehicle?.type));
    setBar(
      $('cursorAmmoBar'),
      stats.ammo,
      Math.max(1, ammoCapacity(myVehicle.type, currentAmmoKey(), snap.balance)),
    );
    $('cursorAmmoBar').classList.toggle(
      'hidden',
      ammoCapacity(myVehicle.type, currentAmmoKey(), snap.balance) <= 0,
    );
    const fuelPercent = Math.max(
      0,
      Math.min(100, (remainingFuel() / (300 * (snap.balance?.fuel ?? 1))) * 100),
    );
    const power = Math.max(
      0,
      Math.min(100, (crewSeat === 'pilot' ? gas : myVehicle.state.gas || 0) * 100),
    );
    setBar($('cursorFuel'), fuelPercent, 100);
    setGaugeLabel($('cursorFuelLabel'), 'Carburant ', Math.round(fuelPercent) + ' %');
    setBar($('cursorGas'), power, 100);
    setGaugeLabel($('cursorGasLabel'), 'Gaz ', Math.round(power) + ' %');
    $('cursorStats').style.left = 'calc(' + ($('crosshair').style.left || '50%') + ' + 30px)';
    $('cursorStats').style.top = 'calc(' + ($('crosshair').style.top || '50%') + ' + 22px)';
  }
  $('commandHelp').classList.toggle('hidden', !joined);
  // No bank nor workshop in Saint Pierre's sky (docs/purgatory-sky.md).
  for (const button of ['shopOpen', 'bankOpen']) $(button).hidden = inHeaven();
  const builder = castorBuilder(),
    castorBuilding = !!builder;
  $('commandHelp').textContent = controlHints({
    vehicle: myVehicle,
    seat: crewSeat,
    station: turretIndex >= 0 ? stations[turretIndex]?.kind || 'dca' : null,
    dead: !!respawnAt,
    heaven: inHeaven(),
    airborne: selfBase()?.grounded === false,
    placing: placingEquipment,
    observing: spectating,
    build: groundDefenseUI.available(),
    wheel: !!groundDefenseUI.radial,
    building: groundDefenseUI.active
      ? {
          mode: groundDefenseUI.mode,
          castor: castorBuilding,
          air: !!builder?.air,
          anchored: !!(castorBuilding ? groundDefenseUI.trailAnchor : groundDefenseUI.anchor),
        }
      : null,
  });
  const range = model?.readout;
  $('aimRange').classList.toggle('hidden', !range);
  if (range) {
    $('aimDistance').textContent = formatDistance(MAP.metres(range.metres));
    $('aimGauge').value = range.fraction;
    $('aimRange').style.left = `calc(${$('crosshair').style.left || '50%'} + 25px)`;
    $('aimRange').style.top = `calc(${$('crosshair').style.top || '50%'} + 18px)`;
  }
}
const flightTuningUI = new FlightTuningUI({
  root: $('flightSettingsPanel'),
  document,
  storage: flightStorage,
  initial: flightTuning,
  onChange: (settings) => {
    flightTuning = settings;
  },
  onOpen: () => {
    releaseMouse();
    clearControls();
    cancelPlacement();
    $('shop').classList.add('hidden');
    renderPaper();
  },
  onClose: (resume) => {
    renderPaper();
    if (resume) captureMouse();
  },
});
$('flightSettingsOpen').onclick = () => {
  if (
    !joined ||
    bankUI.opened ||
    bedUI.opened ||
    purchaseUI.opened ||
    vipUI.opened ||
    upgradeUI.opened ||
    boardingBusy ||
    boardingSelectionBusy
  )
    return;
  flightTuningUI.open();
};
const debugTools = new DebugTools({
  T,
  scene,
  document,
  camera,
  command: async (body) => {
    try {
      accept(await api('lab', { id, epoch: snap.base.epoch, ...body }));
      return true;
    } catch (error) {
      notify(error.message, 3);
      return false;
    }
  },
  notify,
  aimSurface: () => {
    const origin = camera.getWorldPosition(new T.Vector3());
    const point = aimPlacement(
      origin,
      origin,
      camera.getWorldDirection(new T.Vector3()),
      MAP.metres(1000),
    );
    return point && new T.Vector3(point.x, point.y, point.z);
  },
  closeShop: () => {
    $('shop').classList.add('hidden');
    captureMouse();
  },
  names: Object.fromEntries(Object.entries(ENEMY_TYPES).map(([k, e]) => [k, e.name])),
  grounded: Object.fromEntries(Object.entries(ENEMY_TYPES).map(([k, e]) => [k, !!e.ground])),
  symbols: speciesSymbols,
  sentryRange: SENTRY.range,
});
// Debug mode: placement marker, hit volumes, turret and sugar ranges, collision
// volumes of the room, dummy damage.
// Two local views, independent of the room's debug mode (which restarts the game): the
// volumes (hit boxes, collision boxes, ranges) and the physics (rigid bodies, springs,
// forces, see physics-debug.ts). Each button remembers its state in this browser.
const physicsOverlay = new PhysicsOverlay(T, scene);
// The enemies' hit volumes ("Volumes" view), drawn from their Rapier world.
const hitVolumesOverlay = new PhysicsOverlay(T, scene);
const views = { volumes: false, physics: false };
function setupViewToggles() {
  for (const [key, id] of [
    ['volumes', 'viewVolumes'],
    ['physics', 'viewPhysics'],
  ]) {
    const button = $(id);
    try {
      views[key] = localStorage.getItem('view.' + key) === '1';
    } catch {
      // storage unavailable: the view starts off
    }
    const show = () => button.setAttribute('aria-pressed', String(views[key]));
    show();
    button.addEventListener('click', () => {
      views[key] = !views[key];
      show();
      try {
        localStorage.setItem('view.' + key, views[key] ? '1' : '0');
      } catch {
        // not persisted
      }
    });
  }
}
setupViewToggles();
function physicsRigs() {
  const rigs = [];
  if (planeRig) rigs.push(planeRig);
  if (heliRig) rigs.push(heliRig);
  for (const rig of drivenRigs.values()) rigs.push(rig);
  return rigs;
}
function updateDebugTools() {
  const lab = joined && !!snap?.lab?.enabled;
  const on = joined && views.volumes;
  physicsOverlay.update(physicsRigs(), joined && views.physics);
  if (debugTools.active && !lab) debugTools.cancel();
  else if (debugTools.active) debugTools.render();
  hitVolumesOverlay.update(on && insectBoxes() ? [insectBoxes()] : [], on);
  debugTools.showRanges(snap?.groundDefense?.structures, on);
  debugTools.showColliders(colliders, on, office.decorWire);
  if (snap)
    debugTools.showDummyDamage(
      lab ? insects : new Map(),
      currentRoster(),
      (i) => localEnemyDamage.get(i) || 0,
      snap.wave,
      performance.now() / 1000,
    );
}
const labUI = new LabUI({
  button: $('labOpen'),
  snapshot: () => (joined ? snap : null),
  command: (body) => api('lab', { id, ...body }),
  accept,
  notify,
});
const bankUI = new BankUI({
  root: $('bank'),
  document,
  snapshot: () => snap,
  command: (path, body) => api(path, { id, ...body }),
  accept,
  onOpen: () => {
    releaseMouse();
    cancelPlacement();
    $('shop').classList.add('hidden');
    renderPaper();
  },
  onClose: () => {
    renderPaper();
    captureMouse();
  },
  onSigned: () => sound.play('stamp', paperSource(), { ref: 6 }),
});
function toggleBank() {
  if (spectating) return;
  if (!bankUI.opened && heavenRefuses()) return;
  if (
    flightTuningUI.opened ||
    bedUI.opened ||
    purchaseUI.opened ||
    vipUI.opened ||
    upgradeUI.opened
  )
    return;
  if (!joined || boardingBusy || boardingSelectionBusy) return;
  if (bankUI.opened) bankUI.close();
  else bankUI.open();
}
$('bankOpen').onclick = toggleBank;

const bedUI = new BedUI({
  root: $('bedPanel'),
  snapshot: () => snap,
  command: (body) => api('bed-contract', { id, ...body }),
  accept,
  ground: groundReport,
  onOpen: () => {
    releaseMouse();
    $('shop').classList.add('hidden');
    renderPaper();
  },
  onClose: () => {
    renderPaper();
    captureMouse();
  },
});

// VIP lane pass (docs/purgatory-queue.md): E next to the guard opens the slip.
const vipUI = new VipPassUI({
  root: $('vipPanel'),
  snapshot: () => snap,
  command: (body) => api('vip-pass', { id, ...body }),
  accept,
  ground: groundReport,
  onOpen: () => {
    releaseMouse();
    renderPaper();
  },
  onClose: () => {
    renderPaper();
    captureMouse();
  },
});
function vipSelf() {
  if (!respawnAt || spectating) return null;
  return soulArena?.bodies.find((b) => b.kind === 'player' && b.entity === id && !b.gone) || null;
}
// Refit order of an automatic turret (docs/gatling-turret.md): signed on paper, paid
// from the common fund; the server refits it (fully repaired and reloaded).
const upgradeUI = new UpgradeUI({
  root: $('upgradePanel'),
  snapshot: () => snap,
  command: () =>
    api('ground-defense', {
      id,
      epoch: snap.base.epoch,
      ground: groundReport(),
      action: 'upgrade',
      target: upgradeUI.turret.id,
      variant: upgradeUI.variant(),
    }),
  accept,
  ground: groundReport,
  onOpen: () => {
    releaseMouse();
    $('shop').classList.add('hidden');
    renderPaper();
  },
  onClose: () => {
    renderPaper();
    captureMouse();
  },
});
function openVipPass() {
  const body = vipSelf();
  if (!body || body.vip || !nearVipGuard(body) || vipUI.opened) return false;
  vipUI.open(
    { slot: -1 },
    snap.pilots.find((p) => p.id === id),
  );
  return vipUI.opened;
}

const interactionTiming = new InteractionTiming();
function beginBoardingFeedback(kind, seat) {
  const timing = interactionTiming.begin(kind);
  $('boardingPending').textContent = 'Préparation du dossier · ' + (SEAT_NAMES[seat] || seat) + '…';
  $('boardingPending').classList.remove('hidden');
  timing.mark('feedback');
  return timing;
}
function finishBoardingFeedback(timing, status) {
  $('boardingPending').classList.add('hidden');
  timing.finish(status);
}
// Read-only development diagnostics; no body positions, names or credentials.
Object.defineProperty(globalThis, 'moucheronInteractionTimings', {
  get: () => structuredClone(interactionTiming.records),
});

function beginPlacement(order) {
  cancelPlacement();
  placementToken = order.token;
  placementKind = order.item;
  ghost = ghosts[order.item];
  placingEquipment = true;
  $('shop').classList.add('hidden');
  notify('Achat payé · clic gauche : poser · clic droit ou Échap : conserver', 4);
  captureMouse();
}
async function placePurchased() {
  updatePlacement();
  if (!placementCandidate || !placementToken || purchaseBusy || !canCapture()) return;
  purchaseBusy = true;
  const token = placementToken;
  try {
    const self = snap.pilots.find((p) => p.id === id);
    accept(
      await api('place-purchase', {
        id,
        token,
        epoch: snap.base.epoch,
        incarnation: self.incarnation,
        ground: groundReport(),
        position: placementCandidate,
      }),
    );
    cancelPlacement();
    sound.play('board', camera.position, { ref: 8 });
  } catch (e) {
    notify(e.message, 4);
  } finally {
    purchaseBusy = false;
    renderShop();
  }
}
const purchaseUI = new PurchaseUI({
  root: $('purchasePanel'),
  snapshot: () => snap,
  ground: groundReport,
  command: (body) =>
    api('purchase-sign', {
      id,
      ...body,
      item: purchaseUI.item,
      request: purchaseUI.request,
      expectedPrice: purchaseUI.price,
    }),
  accept,
  onOpen: () => {
    releaseMouse();
    $('shop').classList.add('hidden');
    renderPaper();
  },
  onClose: () => {
    renderPaper();
    const order = snap?.purchases?.find((o) => o.token === purchaseUI.request && o.owner === id);
    if (order && !purchaseUI.invalidated) beginPlacement(order);
    else {
      if (myVehicle && !purchaseUI.invalidated)
        notify('Colis en descente · 1 m/s dans la pièce', 6);
      captureMouse();
    }
  },
});

let reticleKey = '';
// Gauge bars are plain boxes: native <progress> ignores a 4 px height in most browsers.
function setBar(element, value, max) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  element.firstElementChild.style.width = ratio * 100 + '%';
}
function setGaugeLabel(element, label, value) {
  const strong = document.createElement('strong');
  strong.textContent = value;
  element.replaceChildren(label, strong);
}
function updateTankReticle() {
  const shown =
    joined &&
    !spectating &&
    myVehicle?.type === 'tank' &&
    crewSeat === 'cannon' &&
    !keys.KeyC &&
    !respawnAt &&
    canCapture();
  const root = $('tankReticle');
  root.classList.toggle('hidden', !shown);
  if (!shown) return;
  const direction = weaponDirection(),
    weapon = availableShell(myVehicle.supplies.ammo, selectedShell) || selectedShell;
  const carrier = myVehicle.state.v,
    key = JSON.stringify([
      weapon,
      direction.toArray().map((n) => Math.round(n * 100)),
      carrier.map((n) => Math.round(n * 1000)),
      camera.fov,
      innerWidth,
      innerHeight,
    ]);
  if (reticleKey === key) return;
  reticleKey = key;
  root.replaceChildren();
  const origin = me.userData.turrets[0].userData.muzzle.getWorldPosition(new T.Vector3());
  let previousLabelY = -Infinity;
  for (const mark of ballisticMarks(weapon, direction.toArray(), carrier)) {
    const projected = origin.clone().add(new T.Vector3().fromArray(mark.point)).project(camera);
    if (Math.abs(projected.y) > 0.9 || Math.abs(projected.x) > 0.9 || projected.z > 1) continue;
    const pixelY = ((50 - projected.y * 50) * innerHeight) / 100;
    if (Math.abs(pixelY - innerHeight / 2) < 12 || Math.abs(pixelY - previousLabelY) < 14) continue;
    previousLabelY = pixelY;
    const tick = document.createElement('span');
    tick.textContent = '— ' + formatDistance(mark.metres);
    tick.style.left = 'calc(' + (50 + projected.x * 50) + '% + 12px)';
    tick.style.top = 50 - projected.y * 50 + '%';
    root.append(tick);
  }
}

function freezeObservation(realm) {
  observationRealm = realm;
  observationCamera = (realm === 'office' ? camera : purgCamera).clone();
  observationCamera.updateMatrixWorld();
  spectating = true;
  clearControls();
  releaseMouse();
  gunSalvos.clear();
  for (const name of ['papers', 'paperBackdrop', 'bank', 'bedPanel', 'purchasePanel', 'shop'])
    $(name).classList.add('hidden');
  startDeathSequence(realm);
}
// Death is a passage, not an end (docs/purgatory-sky.md): the camera stays on the
// scene while the character, a translucent ghost, rises toward the sky; then a fade
// to black, and the purgatory opens on the soul, by the sofa on the VIP side.
const DEATH_RISE = 2.6, // seconds of rising
  DEATH_FADE = 0.7; // seconds of each fade
let deathSequence = null,
  enteringPurgatory = false;
// Where this player was at the last frame (bodies are gone once the death is known).
const lastSelfPosition = new T.Vector3();
function trackSelfPosition() {
  if (spectating) return;
  if (respawnAt) {
    const b = soulArena?.bodies.find((b) => b.entity === id && !b.gone);
    if (b) lastSelfPosition.copy(purgWorld(b)).setY(b.y ?? PURGATORY_FRAME.originY);
    return;
  }
  const body = selfBase();
  if (onFoot && !myVehicle && body) lastSelfPosition.copy(baseWorld(body));
  else if (myVehicle) lastSelfPosition.copy(me.position);
}
function deathPoint() {
  return lastSelfPosition.clone();
}
function startDeathSequence(realm) {
  endDeathSequence();
  const ghost = makeWalker(id, WALK_WORLDS.office);
  ghost.traverse((o) => {
    if (!o.isMesh) return;
    const ghostly = (m) => {
      const c = m.clone();
      c.transparent = true;
      c.opacity = 0.45;
      c.depthWrite = false;
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(ghostly) : ghostly(o.material);
    o.castShadow = false;
  });
  const from = deathPoint();
  ghost.position.copy(from);
  scene.add(ghost);
  deathSequence = { start: performance.now(), ghost, from, sent: false, arrived: 0 };
  $('deathFade').style.opacity = 0;
}
function endDeathSequence() {
  if (!deathSequence) return;
  scene.remove(deathSequence.ghost);
  deathSequence.ghost.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [o.material].flat()) m.dispose();
  });
  deathSequence = null;
  $('deathFade').style.opacity = 0;
}
async function enterPurgatory() {
  const self = snap?.pilots.find((p) => p.id === id);
  if (enteringPurgatory || !self?.state.awaitingPurgatory) return;
  enteringPurgatory = true;
  try {
    accept(await api('enter-purgatory', { id, incarnation: self.incarnation }));
  } catch (e) {
    notify(e.message, 3);
    if (deathSequence) deathSequence.sent = false; // tried again next frame
  } finally {
    enteringPurgatory = false;
  }
}
function updateDeathSequence(dt) {
  const d = deathSequence;
  if (!d) return;
  const t = (performance.now() - d.start) / 1000;
  // Rising faster and faster, fading a little, the camera following it.
  d.ghost.position.y = d.from.y + MAP.metres(1.2) * t * t;
  d.ghost.userData.animate?.(dt, { speed: 0, falling: true, vy: 2 });
  if (spectating && observationCamera) {
    const look = new T.Matrix4().lookAt(
      observationCamera.position,
      d.ghost.position,
      T.Object3D.DEFAULT_UP,
    );
    observationCamera.quaternion.slerp(
      new T.Quaternion().setFromRotationMatrix(look),
      1 - Math.exp(-3 * dt),
    );
    observationCamera.updateMatrixWorld();
  }
  let black = Math.max(0, Math.min(1, (t - DEATH_RISE) / DEATH_FADE));
  if (black >= 1 && !d.sent) {
    d.sent = true;
    enterPurgatory();
  }
  // In the purgatory (the soul is there): the fade opens on it.
  if (!spectating && respawnAt && soulBody) {
    d.arrived ||= performance.now();
    black = 1 - (performance.now() - d.arrived) / 1000 / DEATH_FADE;
    if (black <= 0) return endDeathSequence();
  }
  $('deathFade').style.opacity = String(Math.max(0, Math.min(1, black)));
}
// The real insect model, standing in the purgatory queue: the rig faces -Z, the
// soul's heading is +Z, so it sits in a turned pivot, and it is fitted to the
// soul's size (the office scale would make a rat fill the room).
function soulInsect(type = 'midge') {
  if (!ENEMY_TYPES[type]) type = 'midge';
  const outer = new T.Group(),
    model = insect(type);
  model.rotation.y = Math.PI;
  outer.add(model);
  outer.updateMatrixWorld(true);
  const size = new T.Box3().setFromObject(model).getSize(new T.Vector3()),
    longest = Math.max(size.x, size.z, 1e-6),
    wanted = Math.min(1.9, Math.max(0.45, 0.8 * Math.sqrt(ENEMY_TYPES[type].size)));
  model.scale.multiplyScalar(wanted / longest);
  // Sized in the purgatory's local units, drawn in the world.
  outer.scale.setScalar(PURGATORY_FRAME.unit);
  outer.userData.disposables = model.userData.disposables;
  outer.userData.animate = (dt, info) => model.userData.animate?.(dt, info);
  return outer;
}

// Life bars of Saint Pierre and the guard: hurt at their posts, or as souls in the queue.
function staffStatus(arena, view, now, keep) {
  for (const role of STAFF_ROLES) {
    const anchor = role === 'saint' ? purgatory.saint : purgatory.guard;
    const soul = arena?.bodies.find((b) => !b.gone && b.enemyType === role);
    const staff = snap?.staff?.[role];
    if (soul) {
      soulStatus.update(soul.id, anchor, soul.health, STAFF_HP, view, now / 1000);
      keep.add(soul.id);
    } else if (staff && !staff.down && staff.hp < STAFF_HP) {
      soulStatus.update('staff:' + role, anchor, staff.hp, STAFF_HP, view, now / 1000);
      keep.add('staff:' + role);
    }
  }
}
/** Saint Pierre's and the guard's souls in the queue, when killed (docs/purgatory-sky.md). */
function staffSouls(arena) {
  const soul = (role) => {
    const b = arena?.bodies.find((b) => !b.gone && b.enemyType === role);
    return b ? { x: b.x, z: b.z, face: b.face } : null;
  };
  return { saintSoul: soul('saint'), guardSoul: soul('vipGuard') };
}
function observedPurgatory(dt) {
  const arena = snap?.arena;
  const served = arena ? deskOccupant(arena) : null;
  purgatory.update(dt, performance.now(), {
    saintX: saintWindowX(served),
    vip: false,
    servedAt: served ? { x: served.x, z: served.z } : null,
    stamping: served?.kind === 'enemy' && served.served > 0,
    ...staffSouls(arena),
  });
  const active = new Set();
  for (const body of arena?.bodies || []) {
    // Saint Pierre and the guard walk as themselves (purgatory.update).
    if (body.entity === id || body.gone || isStaff(body.enemyType)) continue;
    active.add(body.id);
    let model = soulMeshes.get(body.id);
    if (!model) {
      model =
        body.kind === 'player'
          ? makeWalker(body.entity, WALK_WORLDS.purgatory)
          : soulInsect(body.enemyType);
      purgScene.add(model);
      soulMeshes.set(body.id, model);
      model.rotation.y = body.face || 0;
    }
    model.position.copy(purgWorld(body));
    if (body.kind === 'player') model.position.y = body.y ?? PURGATORY_FRAME.originY;
    else model.position.y = purgatory.hover;
    if (body.kind === 'player') poseWalker(model, body, dt);
    else model.userData.animate?.(dt, { speed: walkSpeed(WALK_WORLDS.purgatory, body) });
  }
  for (const [key, model] of soulMeshes)
    if (!active.has(key)) {
      purgScene.remove(model);
      soulMeshes.delete(key);
    }
  const keep = new Set(
    (arena?.bodies || []).filter((b) => b.kind === 'enemy' && !b.gone).map((b) => b.id),
  );
  const view = spectating && observationCamera ? observationCamera : camera;
  for (const b of arena?.bodies || []) {
    const g = soulMeshes.get(b.id);
    if (g && b.kind === 'enemy' && !b.gone)
      soulStatus.update(b.id, g, b.health, b.maxHealth || 100, view, performance.now() / 1000);
  }
  staffStatus(arena, view, performance.now(), keep);
  soulStatus.keep(keep);
}

// Shader programs are compiled the first time a material is drawn, which froze
// the game for about 150 ms when the first shot appeared. Draw one of each fire
// effect (tracer batches, impact, blood, muzzle flash, blast) in front of the
// camera, through the real render path, while the loading screen still covers
// the canvas; then expire them. Nothing else is touched: no sound, no network.
function warmShaders() {
  if (!renderer.isWebGPURenderer) return;
  const forward = new T.Vector3(0, 0, -1).applyQuaternion(camera.quaternion),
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

// Readiness for the initial loader: selected appearance and its first draw, and
// the Rapier physics engine (4 MB), which the Castor cannot be driven without.
const characterReady = loadCharacter(appearancePicker.value).then(
  () =>
    new Promise((resolve) =>
      requestAnimationFrame(() => {
        try {
          warmShaders();
        } catch (error) {
          console.warn('Shader warm-up skipped', error);
        }
        appearancePicker.draw(renderer, 0);
        resolve();
      }),
    ),
);
const rapierReady = loadRapier(() => import('@dimforge/rapier3d-compat')).then((RAPIER) => {
  rapier = RAPIER;
  office.buildDecor(RAPIER);
});
export const homeReady = Promise.all([characterReady, rapierReady]).then(() => {});
