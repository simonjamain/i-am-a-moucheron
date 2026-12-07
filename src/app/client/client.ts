import { makeSoulView } from '../../mechanics/purgatory-queue/client/souls.view.ts';
import type { Untyped } from '../../common/types.ts';
import type { FallingCorpse } from '../../mechanics/swarm/client/enemy.frame.ts';
import { createGameWorld } from '../../engine/ecs/ecs.ts';
import { makeSwarmView } from '../../catalog/client/swarm-models.ts';
import { equipGuns } from '../../mechanics/machine-gun/client/vehicle-guns.system.ts';
import { FleetView } from '../../mechanics/vehicle/client/fleet.view.ts';
import { createInput } from './input.ts';
import { createFrame } from './client-schedule.ts';
import { createConnection } from './connection.ts';
import { createPurchase } from '../../mechanics/shop/client/purchase.frame.ts';
import { createLife } from '../../mechanics/player/client/life.frame.ts';
import { createBoarding } from '../../mechanics/seating/client/boarding.frame.ts';
import { createCombatFrame } from '../../mechanics/projectile/client/combat.frame.ts';
import { createDeathSequence } from '../../mechanics/player/client/death-sequence.frame.ts';
import { createPostAim } from '../../mechanics/turret/client/post-aim.frame.ts';
import { createBaseWorld } from '../../mechanics/base/client/base-world.frame.ts';
import { createAudioFrame } from '../../mechanics/sound/client/audio.frame.ts';
import { createSnapshotAccept } from './accept-snapshot.ts';
import { createVehicleFrame } from '../../mechanics/vehicle/client/vehicle.frame.ts';
import { createPlacementFrame } from '../../mechanics/builder/client/placement.frame.ts';
import { createEconomyFrame } from '../../mechanics/shop/client/economy.frame.ts';
import { createPurgatoryFrame } from '../../mechanics/purgatory-queue/client/purgatory.frame.ts';
import { createEnemyFrame } from '../../mechanics/swarm/client/enemy.frame.ts';
import { createHudFrame } from './hud-frame.ts';
import { createHeavyWeapons } from '../../mechanics/heavy-gun/client/heavy-weapons.frame.ts';
import { createGunfire } from '../../mechanics/machine-gun/client/gunfire.frame.ts';
import { createPilotStep } from '../../mechanics/vehicle/client/pilot.frame.ts';
import { createExplosion } from '../../mechanics/heavy-gun/client/explosion.view.ts';
import { createProjectileStep } from '../../mechanics/projectile/client/projectile-step.system.ts';
import { prepareCreatureVat } from '../../mechanics/swarm/creature-batch.view.ts';
import { MIDGE_CREATURE } from '../../elements/creatures/midge/client/midge.view.ts';
import { WALKERS } from '../../catalog/client/walker-batch.ts';
import { FLYERS, FlyerBatch } from '../../catalog/client/flyer-batch.ts';
import { SolidQuery } from '../../engine/physics/solid-query.ts';
import { WalkerWorld } from '../../engine/physics/walker-world.ts';
import { heavyLane } from '../../mechanics/magazine/client/reload.hud.ts';
import {
  installOfficeFog,
  applyOfficeFog,
  OFFICE_HAZE,
} from '../../world/office/office-fog.view.ts';
import { createWaveLaunch } from '../../mechanics/waves/client/wave-launch.frame.ts';
import { WaveForecastScene } from '../../mechanics/waves/wave-forecast.view.ts';
import { createGroundDefenseControls } from '../../mechanics/builder/client/build-tool-setup.ui.ts';
import { GroundMotionTrack } from '../../mechanics/ground-walk/ground-motion.rules.ts';
import { LabUI } from './lab-ui.ts';
import { createDebugViews } from './debug-views.ts';
import { mountChangelog } from './changelog.ts';
import { GunSalvos } from '../../mechanics/machine-gun/salvos.rules.ts';
import { makePlacementGhosts } from '../../mechanics/builder/client/placement-ghosts.view.ts';
import { TracerPool } from '../../mechanics/machine-gun/tracers.view.ts';
import { MOBILE_FUSE } from '../../mechanics/turret/mobile-flak.rules.ts';
import { InteractionTiming } from '../../common/interaction-timing.ts';
import { followMoving } from '../../mechanics/chase-camera/camera-follow.rules.ts';
import { clearEye } from '../../mechanics/chase-camera/camera-clearance.rules.ts';
import {
  GROUND_VIEW_DISTANCE,
  GROUND_VIEW_PITCH,
} from '../../mechanics/walking/personal-aim.rules.ts';
import { createPaperForms } from '../../mechanics/paperwork/client/paper-forms.frame.ts';
import { createSignaturePad } from '../../mechanics/paperwork/client/signature-pad.ui.ts';
import { ContextHUD } from './hud.ts';
import { createAircraftFireLink } from '../../mechanics/machine-gun/client/aircraft-fire-link.frame.ts';
import { InsectStatus } from '../../mechanics/insect-hits/insect-status.view.ts';
import { BloodEffects } from '../../mechanics/insect-hits/blood-effects.view.ts';
import { RewardQueue } from '../../mechanics/bank/rewards.rules.ts';
import {
  stepBallisticVelocity,
  toggleParachute,
} from '../../mechanics/projectile/ballistics.rules.ts';
import { PURGATORY_FRAME, arenaWorld } from '../../mechanics/walking/arena-frame.rules.ts';
import { updateTracer } from '../../mechanics/machine-gun/tracers.view.ts';
import { wavePlan } from '../../mechanics/waves/waves.rules.ts';
import { ACTOR_UNIT, INSECT_SCALE, FLAK, WALK_WORLDS } from '../../common/scale.ts';
import { AIR_VIEW_HEIGHT } from '../../mechanics/delivery/airdrop.rules.ts';
import { fuseRange, CombatEffects } from '../../mechanics/heavy-gun/blast.rules.ts';
import {
  DEFAULT_LAYOUT_ID,
  setActiveLayout,
  isLayoutId,
} from '../../world/office/office-layouts.rules.ts';
import { HitEffects } from '../../mechanics/insect-hits/insect-hits.rules.ts';
import { InsectHitboxes } from '../../mechanics/insect-hits/insect-hitboxes.rules.ts';
import { ControlFocus } from '../../common/control-focus.ts';
import { createRenderer } from '../../engine/render/renderer.ts';
import { SelectionOutline } from '../../mechanics/seating/post-highlight.view.ts';
import { renderInfo } from '../../engine/render/render-info.ts';
import { createPrimitives } from '../../engine/render/primitives.ts';
import { createVehicleModels } from '../../catalog/client/vehicle-models.ts';
import { createInsectModels } from '../../catalog/client/insect-models.ts';
import { makeHumanoid } from '../../mechanics/appearance/client/humanoid.view.ts';
import { makeBomb as makeBombModel } from '../../mechanics/heavy-gun/client/bomb.view.ts';
import { loadCharacter } from '../../mechanics/appearance/client/character.view.ts';
import { createAppearancePicker } from '../../mechanics/appearance/client/appearance-picker.ui.ts';
import { createWalkers } from '../../mechanics/walking/client/walkers.frame.ts';
import { MidgeBatch } from '../../elements/creatures/midge/client/midge-batch.view.ts';
import { WalkerBatch } from '../../catalog/client/walker-batch.ts';
import { createOffice } from '../../world/office/office.view.ts';
import { createWalkNetwork } from '../../mechanics/walking/client/walk-network.frame.ts';
import { baseWorld, aircraftPose } from '../../mechanics/base/base.rules.ts';
import { GameSound } from '../../mechanics/sound/client/game-sound.sound.ts';
import {
  InPurgatory,
  OnDeck,
  walkerOfPlayer,
  type WalkBody,
} from '../../mechanics/walking/walk-arena.components.ts';
import {
  clipboardWindow,
  nearVipGuard,
} from '../../mechanics/purgatory-queue/purgatory-queue.rules.ts';
import { createPurgatoryScene } from '../../world/purgatory/client/purgatory-scene.view.ts';
import { ServerClock } from '../../engine/net/server-clock.ts';
import { createRemoteShots } from '../../mechanics/machine-gun/client/remote-shots.view.ts';
import { HoldZoom } from '../../mechanics/heavy-gun/fuse.input.ts';
import { loadRapier } from '../../engine/physics/physics-world.ts';
import { ServiceZones } from '../../mechanics/supply-point/service-zones.view.ts';
import { EngineSmoke } from '../../mechanics/durability/engine-smoke.view.ts';
import { AirRibbons } from '../../mechanics/flight/air-ribbons.view.ts';
import { resetTopCursor, TOP_VIEW_HEIGHT } from '../../mechanics/builder/client/top-view.view.ts';
import { CrashEffects } from '../../mechanics/durability/crash-effects.view.ts';
import * as THREE from 'three/webgpu';
import { loadFlightTuning } from '../../mechanics/flight/flight-tuning.rules.ts';
import { createFlightTuningPanel } from '../../mechanics/flight/client/flight-tuning-panel.frame.ts';
import { withAccessors } from './with-accessors.ts';
import type { FlyingRound } from '../../mechanics/machine-gun/client/gunfire.frame.ts';
import type { MotionTrack } from '../../engine/net/network.ts';
import type { PostHighlight } from '../../mechanics/seating/post-highlight.view.ts';
import type { HeavyProjectile } from '../../mechanics/heavy-gun/heavy-sim.system.ts';
import type { ClientState } from './client-state.ts';
import type { LocalPlayer } from '../../mechanics/player/local-player.components.ts';
import { pilotOf } from '../../mechanics/player/pilot.components.ts';
import { buildsFrom } from '../../catalog/vehicles.ts';
import { crewPostOf } from '../../mechanics/turret/client/crew-posts.rules.ts';
// The game's state on this client: data for what changes (`ClientState`), accessors for the
// rest. The modules moved out of this file receive it as their context (docs/code-structure.md).
let flightStorage: Storage | undefined;
try {
  flightStorage = localStorage;
} catch {
  // Private browsing may disable localStorage entirely.
}
// `office` is set during start-up below, before anything reads it.
const state: Omit<ClientState, 'office'> = {
  flightTuning: loadFlightTuning(flightStorage),
  // An empty stand-in until the player's plane is built, below the model makers.
  me: new THREE.Object3D(),
  // An empty stand-in until the placement ghosts are built, below the model makers.
  ghost: new THREE.Object3D(),
  flightStorage,
  storedPlan: null,
  solidWorld: null,
  solidWorldSize: -1,
  solidWorldFrame: -1,
  frameIndex: 0,
  walkWorld: null,
  walkWorldSize: -1,
  walkWorldFrame: -1,
  insectHitboxes: null,
  joined: false,
  id: '',
  snap: null,
  clockOffset: 0,
  lastSnap: 0,
  room: '',
  spectating: false,
  observationCamera: null,
  observationRealm: 'office',
  deathPending: false,
  localKills: new Set(),
  localEnemyDamage: new Map(),
  lastWave: -1,
  vehicleBusy: false,
  damageSeen: 0,
  shotSequence: 0,
  baseArena: null,
  baseRevision: -1,
  baseAudioSeq: 0,
  boardingOpen: false,
  boardingBusy: false,
  boardingSelectionBusy: false,
  paperContext: '',
  soulArena: null,
  soulArenaRevision: -1,
  soulEventSeen: 0,
  reconnecting: false,
  identityKey: null,
  peerMotion: null,
  mouseFire: false,
  uiWeaponFire: false,
  mousePrevious: null,
  aimMouse: null,
  walkingSight: false,
  storedAppearance: null,
  transport: 'udp',
  msgUntil: 0,
  paperShown: false,
  paperLingerUntil: 0,
  paperLingerTimer: 0,
  soulBody: null,
  signatureForm: -1,
  paperSuppressed: true,
  paperSubmission: null,
  activeTransfer: null,
  skyView: false,
  flightEntry: null,
  aimedPurgatory: null,
  stations: [],
  aimedPost: null,
  shownPost: null,
  entryNoticeWave: -1,
  roundsFired: 0,
  spitSoundAt: -Infinity,
  skyTargets: null,
  skyTargetsFrame: -1,
  nextRapidImpactReport: 0,
  rapier: null,
  frameTargets: null,
  lastCountdownTick: null,
  lastSwarmAudioAt: -Infinity,
  activeSwarmAudioKeys: new Set(),
  lastFrameAt: 0,
  physicsBacklogSeconds: 0,
  placementKind: 'dca',
  placingEquipment: false,
  placementCandidate: null,
  purchaseBusy: false,
  placementToken: null,
  shopThumbs: undefined,
  crewRenderKey: '',
  reticleKey: '',
  deathSequence: null,
  enteringPurgatory: false,
};
// prettier-ignore
const game = withAccessors(state as ClientState, {
  get jumpPurgatory() { return jumpPurgatory; },
  get keyBindings() { return keyBindings; },
  get placePurchased() { return placePurchased; },
  get toggleBank() { return toggleBank; },
  get toggleShop() { return toggleShop; },
  get useAimedPost() { return useAimedPost; },
  get vehicleAction() { return vehicleAction; },
  get drawRadar() { return drawRadar; },
  get enemies() { return enemies; },
  get flushRapidImpacts() { return flushRapidImpacts; },
  get forecastScene() { return forecastScene; },
  get holdZoom() { return holdZoom; },
  get mouseCameraQ() { return mouseCameraQ; },
  get observedPurgatory() { return observedPurgatory; },
  get physicalPurgatory() { return physicalPurgatory; },
  get physics() { return physics; },
  get renderDeliveries() { return renderDeliveries; },
  get renderer() { return renderer; },
  get setSkyView() { return setSkyView; },
  get stepProjectiles() { return stepProjectiles; },
  get trackSelfPosition() { return trackSelfPosition; },
  get updateAimHUD() { return updateAimHUD; },
  get updateAimedPurgatory() { return updateAimedPurgatory; },
  get updateAudio() { return updateAudio; },
  get updateBaseWorld() { return updateBaseWorld; },
  get updateContextHUD() { return updateContextHUD; },
  get updateDeathSequence() { return updateDeathSequence; },
  get updateDebugViews() { return updateDebugViews; },
  get updateFallingEnemies() { return updateFallingEnemies; },
  get updateOrdnance() { return updateOrdnance; },
  get updateOthers() { return updateOthers; },
  get updateTankReticle() { return updateTankReticle; },
  get updateVehicles() { return updateVehicles; },
  get zoomScope() { return zoomScope; },
  get appearancePicker() { return appearancePicker; },
  get paperInkHint() { return paperInkHint; },
  get updatePlacement() { return updatePlacement; },
  get lastSelfPosition() { return lastSelfPosition; },
  get castCamera() { return castCamera; },
  get chooseEquipment() { return chooseEquipment; },
  get interactionTiming() { return interactionTiming; },
  get ownMissileMotion() { return ownMissileMotion; },
  get skidReport() { return skidReport; },
  get submitDeath() { return submitDeath; },
  get emitBullet() { return emitBullet; },
  get heavyWorld() { return heavyWorld; },
  get noteTankShot() { return noteTankShot; },
  get stepProjectileSlice() { return stepProjectileSlice; },
  get endDeathSequence() { return endDeathSequence; },
  get enterPurgatory() { return enterPurgatory; },
  get postHighlight() { return postHighlight; },
  get postSelection() { return postSelection; },
  get stationSphere() { return stationSphere; },
  get usableStation() { return usableStation; },
  get baseIntent() { return baseIntent; },
  get material() { return material; },
  get updateAimedPost() { return updateAimedPost; },
  get walkerYaw() { return walkerYaw; },
  get clientWorld() { return clientWorld; },
  get selfSoul() { return selfSoul; },
  get applyLayout() { return applyLayout; },
  get bloodEffects() { return bloodEffects; },
  get clearControls() { return clearControls; },
  get crashEffects() { return crashEffects; },
  get fallEnemy() { return fallEnemy; },
  get freezeObservation() { return freezeObservation; },
  get labUI() { return labUI; },
  get motionTracks() { return motionTracks; },
  get networkStatus() { return networkStatus; },
  get rapidImpacts() { return rapidImpacts; },
  get reconcileEquipment() { return reconcileEquipment; },
  get renderCrew() { return renderCrew; },
  get renderPurgatory() { return renderPurgatory; },
  get renderShop() { return renderShop; },
  get resetMouseAim() { return resetMouseAim; },
  get respawn() { return respawn; },
  get rewardQueue() { return rewardQueue; },
  get sentryShotVisual() { return sentryShotVisual; },
  get spawnPos() { return spawnPos; },
  get track() { return track; },
  get updateCountdown() { return updateCountdown; },
  get waveCouncil() { return waveCouncil; },
  get airRibbons() { return airRibbons; },
  get airViewCamera() { return airViewCamera; },
  get bullet() { return bullet; },
  get clampTurretPitch() { return clampTurretPitch; },
  get engineSmoke() { return engineSmoke; },
  get fireRapidDca() { return fireRapidDca; },
  get followClear() { return followClear; },
  get freeLook() { return freeLook; },
  get gunRecoilFor() { return gunRecoilFor; },
  get heliGunnerView() { return heliGunnerView; },
  get heliTurretAim() { return heliTurretAim; },
  get launchLocal() { return launchLocal; },
  get postHighlights() { return postHighlights; },
  get remoteFired() { return remoteFired; },
  get serviceZones() { return serviceZones; },
  get trackTankShots() { return trackTankShots; },
  get turretDirection() { return turretDirection; },
  get useHeliMissile() { return useHeliMissile; },
  get wearAppearance() { return wearAppearance; },
  get ghosts() { return ghosts; },
  get bankUI() { return bankUI; },
  get bedUI() { return bedUI; },
  get beginBoardingFeedback() { return beginBoardingFeedback; },
  get beginPlacement() { return beginPlacement; },
  get cancelPlacement() { return cancelPlacement; },
  get captureMouse() { return captureMouse; },
  get clearSignature() { return clearSignature; },
  get debugTools() { return debugTools; },
  get finishBoardingFeedback() { return finishBoardingFeedback; },
  get flightTuningUI() { return flightTuningUI; },
  get groundReport() { return groundReport; },
  get heavenRefuses() { return heavenRefuses; },
  get humanoid() { return humanoid; },
  get inkReady() { return inkReady; },
  get purchaseUI() { return purchaseUI; },
  get redrawInk() { return redrawInk; },
  get releaseMouse() { return releaseMouse; },
  get sheetOpen() { return sheetOpen; },
  get stationLabel() { return stationLabel; },
  get upgradeUI() { return upgradeUI; },
  get vipUI() { return vipUI; },
  get groundActive() { return groundActive; },
  get groundCamera() { return groundCamera; },
  get makeWalker() { return makeWalker; },
  get poseWalker() { return poseWalker; },
  get purgCamera() { return purgCamera; },
  get purgWorld() { return purgWorld; },
  get purgatory() { return purgatory; },
  get purgatoryPosts() { return purgatoryPosts; },
  get remoteBodies() { return remoteBodies; },
  get renderPaper() { return renderPaper; },
  get souls() { return souls; },
  get soulStatus() { return soulStatus; },
  get vipSelf() { return vipSelf; },
  get openPaperForm() { return openPaperForm; },
  get paperSource() { return paperSource; },
  get submitPaper() { return submitPaper; },
  get walkerSteps() { return walkerSteps; },
  get walkers() { return walkers; },
  get disposeCorpse() { return disposeCorpse; },
  get fallingEnemies() { return fallingEnemies; },
  get flyerBatch() { return flyerBatch; },
  get insect() { return insect; },
  get insectStatus() { return insectStatus; },
  get midgeBatch() { return midgeBatch; },
  get walkerBatch() { return walkerBatch; },
  get activeMissile() { return activeMissile; },
  get basePeople() { return basePeople; },
  get canvas() { return canvas; },
  get castorBuilder() { return castorBuilder; },
  get castorTopView() { return castorTopView; },
  get contextHUD() { return contextHUD; },
  get groundDefenseUI() { return groundDefenseUI; },
  get groundView() { return groundView; },
  get inHeaven() { return inHeaven; },
  get nextHeavyTime() { return nextHeavyTime; },
  get radar() { return radar; },
  get selfBase() { return selfBase; },
  get topCursor() { return topCursor; },
  get cameraPlacement() { return cameraPlacement; },
  get aimPlacement() { return aimPlacement; },
  get turretAim() { return turretAim; },
  get turrets() { return turrets; },
  get $() { return $; },
  get THREE() { return THREE; },
  get accept() { return accept; },
  get action() { return action; },
  get airView() { return airView; },
  get aircraftFire() { return aircraftFire; },
  get api() { return api; },
  get camera() { return camera; },
  get canCapture() { return canCapture; },
  get colliders() { return colliders; },
  get combatEffects() { return combatEffects; },
  get controlFocus() { return controlFocus; },
  get crash() { return crash; },
  get currentAmmoKey() { return currentAmmoKey; },
  get currentRoster() { return currentRoster; },
  get damageEnemy() { return damageEnemy; },
  get detonateLocalMissile() { return detonateLocalMissile; },
  get displayedShots() { return displayedShots; },
  get effectSeen() { return effectSeen; },
  get explosion() { return explosion; },
  get fireHeavy() { return fireHeavy; },
  get fleet() { return fleet; },
  get flightPassage() { return flightPassage; },
  get groundMotion() { return groundMotion; },
  get gunKicks() { return gunKicks; },
  get gunSalvos() { return gunSalvos; },
  get hasAmmo() { return hasAmmo; },
  get hitEffects() { return hitEffects; },
  get insectBoxes() { return insectBoxes; },
  get insects() { return swarm.models; },
  get swarm() { return swarm; },
  get keys() { return keys; },
  get kickSeen() { return kickSeen; },
  get localMotion() { return localMotion; },
  get localPlayer() { return localPlayer; },
  get localShots() { return localShots; },
  get makeBomb() { return makeBomb; },
  get mouseDirection() { return mouseDirection; },
  get nearestSkyHit() { return nearestSkyHit; },
  get notify() { return notify; },
  get omega() { return omega; },
  get pilotPositions() { return blastPilotPositions; },
  get predictedReadyAt() { return predictedReadyAt; },
  get predictedReloads() { return predictedReloads; },
  get queueRapidImpact() { return queueRapidImpact; },
  get recentSkids() { return recentSkids; },
  get reloadKey() { return reloadKey; },
  get reloadNow() { return reloadNow; },
  get remainingFuel() { return remainingFuel; },
  get remoteMotion() { return remoteMotion; },
  get remoteShotCount() { return remoteShotCount; },
  get reportSkyHits() { return reportSkyHits; },
  get respawnAt() { return localPlayer.respawnAt; },
  get scene() { return scene; },
  get serverClock() { return serverClock; },
  get shoot() { return shoot; },
  get skyBlastHits() { return skyBlastHits; },
  get solidRayDistance() { return solidRayDistance; },
  get solidRayHit() { return solidRayHit; },
  get solidTargets() { return solidTargets; },
  get solids() { return solids; },
  get sound() { return sound; },
  get stepBallisticVelocity() { return stepBallisticVelocity; },
  get tracerPool() { return tracerPool; },
  get trails() { return trails; },
  get updateLocalHeavy() { return updateLocalHeavy; },
  get updateTracer() { return updateTracer; },
  get vehicleColor() { return vehicleColor; },
  get velocity() { return velocity; },
  get weaponDirection() { return weaponDirection; },
});
// A page element by id; index.html holds every id the game asks for.
const $ = <Element extends HTMLElement = HTMLElement>(id: string): Element =>
    document.getElementById(id) as Element,
  canvas = $('view'),
  scene = new THREE.Scene();
scene.background = new THREE.Color(OFFICE_HAZE);
installOfficeFog(THREE);
scene.fog = new THREE.FogExp2(OFFICE_HAZE, 0.018);
applyOfficeFog(THREE, scene);
// Issue #104: no visible audio controls. Sound starts at the standard volume as
// soon as the browser allows it (first user gesture); old saved settings ignored.
const audioSettings = { volume: 0.55, muted: false };

const sound = new GameSound(audioSettings);
const rewardQueue = new RewardQueue(() => sound.play('dollar', camera.position, { ref: 100000 }));
setInterval(() => rewardQueue.tick(performance.now()), 40);
sound.followPage(document);
const renderer = await createRenderer(THREE, canvas as HTMLCanvasElement);
const postSelection = new SelectionOutline(THREE, renderer);

const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.00005, 40);
const holdZoom = new HoldZoom();
const zoomScope = () =>
  game.joined &&
  !localPlayer.respawnAt &&
  (localPlayer.vehicle || localPlayer.turret >= 0) &&
  controlFocus.active
    ? JSON.stringify([
        localPlayer.vehicle?.id,
        localPlayer.seat,
        localPlayer.turret,
        pilotOf(game.snap, game.id)?.occupation,
      ])
    : null;
camera.position.set(-1.65, 1.05, 2.6);
const hitEffects = new HitEffects(THREE, scene, { scale: ACTOR_UNIT });
const bloodEffects = new BloodEffects(THREE, scene);
const insectStatus = new InsectStatus(THREE, scene, { scale: INSECT_SCALE });
const combatEffects = new CombatEffects(THREE, scene);
const crashEffects = new CrashEffects(THREE, scene, {
  sound: (kind, position) => sound.play(kind, position, { ref: 30 }),
  blast: (position) => combatEffects.blast(position),
});
const { material, box, cylinder, ball, textLabel, boxWithOwnMaterial } = createPrimitives(
  THREE,
  scene,
);
const vehicleModels = createVehicleModels(THREE, scene);
const { insect } = createInsectModels(THREE, scene);
const humanoid = (appearance?: unknown) => makeHumanoid(THREE, appearance);
const makeBomb = () => makeBombModel(THREE, { ball, box });
// The room's plan is fixed once it is created: `?plan=` or the last choice picks
// the one to open; joining an existing room switches to that room's plan.
const planParam = new URLSearchParams(location.search).get('plan');

try {
  game.storedPlan = localStorage.getItem('moucheron-plan');
} catch {}
setActiveLayout(
  isLayoutId(planParam)
    ? planParam
    : isLayoutId(game.storedPlan)
      ? game.storedPlan
      : DEFAULT_LAYOUT_ID,
);
game.office = createOffice(THREE, scene, { box, cylinder });
game.office.bakeShadows(renderer);
const colliders = game.office.colliders;
// Swaps the drawn room and its colliders in place (shared arrays keep working).
function applyLayout(planId: string) {
  if (!isLayoutId(planId) || planId === game.office.layout.id) return;
  setActiveLayout(planId);
  game.office.dispose();
  game.office = createOffice(THREE, scene, { box, cylinder });
  game.office.bakeShadows(renderer);
  game.office.buildDecor(game.rapier);
  colliders.splice(0, colliders.length, ...game.office.colliders, ...purgatory.colliders);
  game.office.root.visible = !game.skyView;
}
// Nearest solid along a ray (unit direction), within `far`: the boxes (shell,
// floor, constructions, and the pack props until the decor world is built), then
// the props' real triangles (office.decor, see office-collision.physics.ts). Infinity
// when nothing is hit. Purgatory boxes have no decor world.
// The boxes live in a Rapier world (solid-query.ts), refreshed once a frame and whenever the
// list changes length; the props' triangles are queried in the decor world.

function solids() {
  if (!game.rapier) return null;
  if (!game.solidWorld) game.solidWorld = new SolidQuery(game.rapier);
  if (game.solidWorldFrame !== game.frameIndex || game.solidWorldSize !== colliders.length) {
    game.solidWorld.sync(colliders, game.office.decor);
    game.solidWorldFrame = game.frameIndex;
    game.solidWorldSize = colliders.length;
  }
  return game.solidWorld;
}
// Where people walk: the same solids and the decor's triangles for Rapier's character
// controller (walker-world.ts), refreshed like the ray queries.

function walkers() {
  if (!game.walkWorld) game.walkWorld = new WalkerWorld(game.rapier!);
  if (game.walkWorldFrame !== game.frameIndex || game.walkWorldSize !== colliders.length) {
    game.walkWorld.sync(colliders, game.office.decor);
    game.walkWorldFrame = game.frameIndex;
    game.walkWorldSize = colliders.length;
  }
  return game.walkWorld;
}
const solidRayOrigin = [0, 0, 0],
  solidRayDirection = [0, 0, 0];
function solidRayHit(ray: THREE.Ray, far: number) {
  ray.origin.toArray(solidRayOrigin);
  ray.direction.toArray(solidRayDirection);
  return solids()?.hit(solidRayOrigin, solidRayDirection, far) ?? null;
}
function solidRayDistance(ray: THREE.Ray, far: number) {
  return solidRayHit(ray, far)?.distance ?? Infinity;
}
// Camera clearance (camera-clearance.rules.ts): the nearest solid between a followed point and
// the wanted eye, in the office or in the purgatory.
function castCamera() {
  return (origin: THREE.Vector3Like, direction: THREE.Vector3Like, far: number) =>
    solidRayDistance(
      new THREE.Ray(
        new THREE.Vector3(origin.x, origin.y, origin.z),
        new THREE.Vector3(direction.x, direction.y, direction.z),
      ),
      far,
    );
}
// Chase camera: follows the wanted eye (eased), but never ends behind a solid.
function followClear(
  target: THREE.Vector3Like,
  wanted: THREE.Vector3Like,
  velocity: THREE.Vector3,
  deltaSeconds: number,
) {
  const cast = castCamera();
  const eye = clearEye(target, wanted, cast);
  followMoving(camera.position, eye, velocity, 10, deltaSeconds);
  const safe = clearEye(target, camera.position, cast);
  camera.position.set(safe.x, safe.y, safe.z);
}
const { aimPlacement, cancelPlacement, cameraPlacement, updatePlacement, beginPlacement } =
  createPlacementFrame(game);

game.me = vehicleModels.fighter();
game.me.scale.setScalar(ACTOR_UNIT);
game.me.visible = false;
const trails: FlyingRound[] = [];
// The insects' hit volumes (sphere for a midge, capsule for the others) in a Rapier world, moved
// onto their models every frame (insect-hitboxes.rules.ts); only shots look at them.

function insectBoxes() {
  if (!game.insectHitboxes && game.rapier)
    game.insectHitboxes = new InsectHitboxes(THREE, game.rapier);
  return game.insectHitboxes;
}
const groundMotion = new GroundMotionTrack();
// Prepare animation textures cooperatively before starting the main loop.
// Awaiting microtasks alone would still freeze the loading screen.
const midgeVat = renderer.isWebGPURenderer ? await prepareCreatureVat(THREE, MIDGE_CREATURE) : null;
const walkerVats: Record<string, Awaited<ReturnType<typeof prepareCreatureVat>>> = {};
if (renderer.isWebGPURenderer)
  for (const [type, walker] of Object.entries(WALKERS))
    walkerVats[type] = await prepareCreatureVat(THREE, walker.creature);
const flyerVats: Record<string, Awaited<ReturnType<typeof prepareCreatureVat>>> = {};
if (renderer.isWebGPURenderer)
  for (const [type, flyer] of Object.entries(FLYERS))
    flyerVats[type] = await prepareCreatureVat(THREE, flyer.creature);
const midgeBatch = new MidgeBatch(THREE, scene, {
  enabled: !!renderer.isWebGPURenderer,
  vat: midgeVat,
});
const walkerBatch = new WalkerBatch(THREE, scene, {
  enabled: !!renderer.isWebGPURenderer,
  vats: walkerVats,
});
const flyerBatch = new FlyerBatch(THREE, scene, {
  enabled: !!renderer.isWebGPURenderer,
  vats: flyerVats,
});
// The client's one ECS world (docs/ecs.md): the room's vehicles, the swarm and the souls of the
// purgatory's queue are its entities, each with the systems of its view.
const clientWorld = createGameWorld();
// The swarm as entities of the client's world (src/mechanics/swarm/client/swarm.view.ts).
const swarm = makeSwarmView(clientWorld, THREE, {
  scene,
  midgeBatch,
  walkerBatch,
  flyerBatch,
  insect,
});
game.me.position.fromArray(aircraftPose(0).p);
const localPlayer: LocalPlayer = {
  selectedVehicle: null,
  selectedSeat: 'pilot',
  flakRange: FLAK.range,
  selectedShell: 'he',
  missilePressed: false,
  mobileProximity: MOBILE_FUSE.initial,
  selectedEquipment: null,
  castorTacticalView: false,
  topViewHeight: TOP_VIEW_HEIGHT,
  airViewOn: false,
  airViewHeight: AIR_VIEW_HEIGHT,
  optimisticExitPending: false,
  wing: 1,
  engine: 1,
  heliCollective: 0,
  heliRotorPower: 1,
  cooldown: 0,
  shooting: false,
  damageCd: 0,
  vehicle: null,
  seat: null,
  turret: -1,
  onFoot: true,
  respawnAt: 0,
  hp: 100,
  landed: false,
  gas: 0.65,
};

const effectSeen = new Set<number | string>();

const turretAim = { yaw: 0, pitch: 0.2 };
const heliTurretAim = { yaw: 0, pitch: -0.1 };

const topCursor = resetTopCursor({});

// The V top view belongs to the Castor driver only.
const castorTopView = () =>
  localPlayer.castorTacticalView &&
  buildsFrom(localPlayer.vehicle?.type) === 'rear' &&
  localPlayer.seat === 'pilot' &&
  !localPlayer.respawnAt;
// Castor volant vertical view (V, pilot and passengers): the camera looks
// straight down under the helicopter, its nose at the top of the screen; the
// pilot flies with the keyboard only (A/E turn the helicopter).

const airView = () =>
  localPlayer.airViewOn &&
  buildsFrom(localPlayer.vehicle?.type) === 'airdrop' &&
  !localPlayer.respawnAt;

const basePeople = new Map<string, THREE.Object3D>();
const { wearAppearance, makeWalker, walkerYaw, poseWalker, walkerSteps } = createWalkers(game);
function baseIntent() {
  const intent = soulIntent();
  return { x: intent.x, z: -intent.z };
}
/** This player's body on the office deck. */
function selfBase() {
  return game.baseArena ? walkerOfPlayer(clientWorld, OnDeck, game.id) : undefined;
}
/** This player's soul in the purgatory. */
function selfSoul() {
  return game.soulArena ? walkerOfPlayer(clientWorld, InPurgatory, game.id) : undefined;
}
const {
  vehicleAction,
  interactVehicle,
  useAimedPost,
  beginBoardingFeedback,
  finishBoardingFeedback,
  castorBuilder,
  localMotion,
  remainingFuel,
  hasAmmo,
  currentAmmoKey,
  crash,
  flightPassage,
  heliGunnerView,
  turretDirection,
  clampTurretPitch,
  weaponDirection,
  airViewCamera,
  groundCamera,
  vehicleColor,
  stationLabel,
  stationSphere,
  usableStation,
  postHighlight,
} = createBoarding(game);

// Shared ground camera: yaw is world-space in both scenes; baseIntent maps back to deck coordinates.
const groundView: {
  yaw: number;
  pitch: number;
  distance: number;
  scene: string;
  pointer: number | null;
  x: number;
  y: number;
} = {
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
    game.joined &&
    !game.spectating &&
    ((localPlayer.onFoot && !localPlayer.vehicle) ||
      localPlayer.turret >= 0 ||
      !!localPlayer.respawnAt) &&
    !sheetOpen('papers') &&
    !$<HTMLDialogElement>('changelogDialog').open &&
    !$<HTMLDialogElement>('waveCouncil').open &&
    !sheetOpen('bedPanel') &&
    !sheetOpen('purchasePanel') &&
    $('flightSettingsPanel').classList.contains('hidden') &&
    $('bank').classList.contains('hidden') &&
    $('shop').classList.contains('hidden') &&
    controlFocus.active
  );
}
const {
  soulIntent,
  renderPurgatory,
  openPurgatoryPapers,
  updateAimedPurgatory,
  jumpPurgatory,
  physicalPurgatory,
  nearestSkyHit,
  skyBlastHits,
  reportSkyHits,
  enterPurgatory,
  soulInsect,
  observedPurgatory,
} = createPurgatoryFrame(game);

canvas.style.touchAction = 'none';
createInput(game);

const { groundReport, remoteBodies } = createWalkNetwork(game);
// Reconnection state (see reconnect()); declared early: networkStatus() reads it.

const serverClock = new ServerClock();
// Own heavy shells in flight, simulated here (see fireHeavy()).
const localShots = new Map<string, HeavyProjectile>();

const motionTracks = new Map<string, MotionTrack>();
const { networkStatus, api, action, track } = createConnection(game);

const {
  fireRapidDca,
  displayedShots,
  trackTankShots,
  damageEnemy,
  solidTargets,
  sentryShotVisual,
  updateLocalHeavy,
  detonateLocalMissile,
  flushRapidImpacts,
  queueRapidImpact,
  stepProjectiles,
  skidReport,
  gunRecoilFor,
  remoteShotCount,
  ownMissileMotion,
  blastPilotPositions,
} = createCombatFrame(game);

function remoteMotion(motion: Untyped) {
  return motionTracks.get(motion.id)?.sample(performance.now()) || motion.state;
}
const velocity = new THREE.Vector3(0, 0, 0),
  omega = new THREE.Vector3(),
  keys: Record<string, boolean> = {},
  spawnPos = new THREE.Vector3(-48, 16, 62);

const mouseDirection = new THREE.Vector3(0, 0, -1),
  mouseCameraQ = new THREE.Quaternion();
function resetMouseAim() {
  mouseDirection.set(0, 0, -1).applyQuaternion(game.me.quaternion);
  mouseCameraQ.copy(game.me.quaternion);
  game.mousePrevious = null;
}
function clearControls() {
  if (crewPostOf(localPlayer)?.sight === 'chin') Object.assign(turretAim, heliTurretAim);
  gunSalvos.clear();
  freeLook.yaw = 0;
  freeLook.pitch = 0;
  holdZoom.reset();
  game.uiWeaponFire = false;
  game.mouseFire = false;
  localPlayer.shooting = false;
  game.mousePrevious = null;
  for (const key of Object.keys(keys)) keys[key] = false;
  keyBindings.clear();
}
const keyBindings = new Map<string, string>(),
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
const { placePurchased, sheetOpen, renderPlanPicker, openVipPass } = createPurchase(game);

function canCapture() {
  return (
    game.joined &&
    !game.spectating &&
    !sheetOpen('papers') &&
    !$<HTMLDialogElement>('changelogDialog').open &&
    !$<HTMLDialogElement>('waveCouncil').open &&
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

const { updateContextHUD, updateAimHUD, drawRadar, updateTankReticle } = createHudFrame(game);

updateControlHUD();
const params = new URLSearchParams(location.search);
if (params.has('room'))
  $<HTMLInputElement>('code').value = params
    .get('room')!
    .replace(/[^a-z0-9]/gi, '')
    .slice(0, 10);
$<HTMLInputElement>('name').value = localStorage.getItem('moucheron-name') || '';

try {
  game.storedAppearance = localStorage.getItem('moucheron-appearance');
} catch {}
const appearancePicker = createAppearancePicker(THREE, {
  root: $('appearance'),
  shade: $('shade'),
  label: $('appearanceName'),
  prev: $('appearancePrev'),
  next: $('appearanceNext'),
  initial: game.storedAppearance,
  onChange(value) {
    try {
      localStorage.setItem('moucheron-appearance', value);
    } catch {}
  },
});

const { accept } = createSnapshotAccept(game);

renderPlanPicker();
const { waveCouncil, updateCountdown } = createWaveLaunch(game);
const forecastScene = new WaveForecastScene(THREE, scene, textLabel);
const { groundDefenseUI } = createGroundDefenseControls(game);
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
  const report = renderInfo(THREE, renderer as Parameters<typeof renderInfo>[1]).join('\n');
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

function notify(message: string, seconds = 2) {
  $('notice').textContent = message;
  game.msgUntil = performance.now() + seconds * 1000;
}
const { endDeathSequence, submitDeath, respawn, disposeCorpse, freezeObservation } =
  createLife(game);

// Paper dossier state.

$('paperClose').onclick = (event) => {
  if (game.boardingBusy) return;
  game.boardingOpen = false;
  clearSignature();
  game.paperContext = '';
  if (localPlayer.respawnAt) game.paperSuppressed = true;
  renderPaper();
  if (event?.isTrusted) captureMouse();
};
const {
  paperInkHint,
  paperSource,
  renderPaper,
  submitPaper,
  reconcileEquipment,
  chooseEquipment,
  toggleShop,
  renderShop,
  renderDeliveries,
  toggleBank,
} = createEconomyFrame(game);
$('signSubmit').onclick = submitPaper;
const { inkReady, clearSignature, redrawInk } = createSignaturePad(game);

// The purgatory's decor: an administration on a cloud (docs/purgatory-scene.md).
const purgatory = createPurgatoryScene(THREE, {
  box: boxWithOwnMaterial,
  shaders: !!renderer.isWebGPURenderer,
});
// One world (src/mechanics/walking/arena-frame.rules.ts): the purgatory's place is part of the office's scene,
// drawn when the camera is in Saint Pierre's sky (setSkyView), and its cloud and counter
// are solids like the office's (aircraft land on the cloud, walkers stand on it).
scene.add(purgatory.place);
purgatory.place.visible = false;
// Souls and the queue's insects belong to the purgatory's place (world coordinates).
const purgScene = purgatory.place,
  purgColliders = purgatory.colliders;
colliders.push(...purgColliders);
const officeLook = { background: scene.background, fog: scene.fog, fogNode: scene.fogNode };

function setSkyView(on: boolean) {
  if (on === game.skyView) return;
  game.skyView = on;
  purgatory.place.visible = on;
  game.office.root.visible = !on;
  for (const light of scene.children)
    if (light instanceof THREE.HemisphereLight || light instanceof THREE.DirectionalLight)
      light.visible = !on;
  scene.background = on ? purgatory.look.background : officeLook.background;
  scene.fog = on ? purgatory.look.fog : officeLook.fog;
  scene.fogNode = on ? purgatory.look.fogNode : officeLook.fogNode;
}
// Where this player's flight came up from the office (null: it never did).

// Saint Pierre's cloud lies in the office's world (src/mechanics/walking/arena-frame.rules.ts): same camera range.
const purgCamera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.00005, 40);
// The queue's souls as entities of a client ECS world (src/mechanics/purgatory-queue/client/souls.view.ts).
const souls = makeSoulView(clientWorld, {
  place: purgScene,
  person: (entity) => makeWalker(entity, WALK_WORLDS.purgatory),
  insect: soulInsect,
});
const soulStatus = new InsectStatus(THREE, purgScene, { scale: PURGATORY_FRAME.unit });
/** World position of a point of the purgatory arena, `up` local units above its floor. */
const purgWorld = (point: { x: number; z: number }, up = 0) =>
  arenaWorld(PURGATORY_FRAME, {
    x: point.x,
    z: point.z,
    y: PURGATORY_FRAME.originY + up * PURGATORY_FRAME.unit,
  });
// The purgatory's posts are used like the office's (docs/purgatory-scene.md): the
// guard (within his reach, without a pass) and the clipboard of the window where
// Saint Pierre serves us. Under the crosshair (or the free cursor), the usable one
// is outlined in signal blue; a click uses it. Nothing else is ever outlined.
const purgatoryPosts = [
  {
    object: purgatory.guard,
    usable: (body: WalkBody) => !body.vip && nearVipGuard(body) && !vipUI.opened,
    use: openVipPass,
  },
  ...(['desk', 'vip'] as const).map((window) => ({
    object: purgatory.clipboards[window],
    usable: (body: WalkBody) =>
      !sheetOpen('papers') &&
      !!game.soulArena &&
      clipboardWindow(clientWorld, game.soulArena, body) === window,
    use: openPurgatoryPapers,
  })),
];

const turrets: (THREE.Object3D | null)[] = [];

$('vehicleInteract').onclick = interactVehicle;
$('parachuteToggle').onclick = () => {
  if (toggleParachute(selfBase())) renderShop();
};
$('turretFire').onpointerdown = (event) => {
  event.preventDefault();
  $('turretFire').setPointerCapture(event.pointerId);
  game.uiWeaponFire = true;
};
$('turretFire').onpointerup = $('turretFire').onpointercancel = () => (game.uiWeaponFire = false);
const { updateVehicles, updateOthers, renderCrew } = createVehicleFrame(game);

$('fuseMinus').onclick = () =>
  (localPlayer.flakRange = fuseRange(localPlayer.flakRange - FLAK.step));
$('fusePlus').onclick = () =>
  (localPlayer.flakRange = fuseRange(localPlayer.flakRange + FLAK.step));

const serviceZones = new ServiceZones(THREE, scene);
const engineSmoke = new EngineSmoke(THREE, scene);
// Ribbons of air over the wings of every plane, from the approach of the stall (docs/air-ribbons.md).
const airRibbons = new AirRibbons(THREE, scene);
const { updateBaseWorld } = createBaseWorld(game);

// Everything usable is used by aiming at it (src/mechanics/seating/seat-posts.rules.ts, docs/ui-guidelines.md):
// vehicle posts, fixed defences and beds. The object under the crosshair (or the free
// cursor) gets an outline, signal blue when free; a click or the interaction key uses it.

const postHighlights = new Map<string, PostHighlight>();
// The room's vehicles as entities of a client ECS world (src/mechanics/vehicle/client/fleet.view.ts).
const fleet = new FleetView(
  clientWorld,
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
const { updateAimedPost } = createPostAim(game);

function currentRoster() {
  return (
    game.snap?.roster || wavePlan(game.room, game.snap?.wave || 0, game.snap?.started || 0).roster
  );
}

const { enemies, fallEnemy, updateFallingEnemies } = createEnemyFrame(game);

// The rounds another player fired since last frame: their own round numbers when their motion
// carries the counter (src/mechanics/machine-gun/remote-rounds.rules.ts), else a local cadence with no identity (null).
// Other players' rounds and their reported ricochets (src/mechanics/machine-gun/client/remote-shots.view.ts).
const { remoteFired } = createRemoteShots(game);
const { bullet, emitBullet, shoot } = createGunfire(game);

// Rounds this player has fired, in the order they left (reported in the motion state).

// Ricochets off moving surfaces (tank, beetle), reported for the other players for a short while.
const recentSkids: { at: number; entry: number[] }[] = [];
const tracerPool = new TracerPool(THREE, scene, 256, {
  instanced: renderer.isWebGPURenderer === true,
});
const gunSalvos = new GunSalvos();
const aircraftFire = createAircraftFireLink(game);
// The sky's targets as volumes in Rapier (sky-targets.rules.ts), brought up to date once a frame.

// A shell's blast (src/mechanics/heavy-gun/client/explosion.view.ts).
const explosion = createExplosion(game);
const rapidImpacts: object[] = [];

// Rapier, loaded behind the loading screen (see homeReady), moves every vehicle this client
// drives (docs/physics-engine.md).

// The vehicle this client drives or flies is an entity of `fleet` (src/mechanics/vehicle/client/fleet.view.ts):
// ground rigs, planes (src/mechanics/flight/plane.physics.ts) and helicopters (src/mechanics/rotor/helicopter.physics.ts).

// Vehicles and pilots a shot can hit, prepared once per frame (matrices, solid
// meshes, padded box) instead of once per projectile and per slice.

// The material a bullet meets and the surface normal there, for the ricochet decision.
// One slice of every live trail (src/mechanics/projectile/client/projectile-step.system.ts).
const stepProjectileSlice = createProjectileStep(game);

const { physics } = createPilotStep(game);

const radar = $<HTMLCanvasElement>('radar').getContext('2d')!;

const { updateAudio } = createAudioFrame(game);

game.lastFrameAt = performance.now();
const { frame } = createFrame(game);

requestAnimationFrame(frame);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  if (game.observationCamera) {
    game.observationCamera.aspect = camera.aspect;
    game.observationCamera.updateProjectionMatrix();
  }
  renderer.setSize(innerWidth, innerHeight);
});

const ghosts = makePlacementGhosts(scene, vehicleModels);
game.ghost = ghosts.dca;
// In Saint Pierre's sky (dead or alive): no bank, no workshop, no construction
// (docs/purgatory-sky.md); they come back in the office.
function inHeaven() {
  return !!localPlayer.respawnAt || game.skyView;
}
function heavenRefuses() {
  if (!inHeaven()) return false;
  notify('Ni banque, ni atelier, ni construction dans le ciel de Saint Pierre', 2);
  return true;
}

$('shopOpen').onclick = toggleShop;
$('shopClose').onclick = toggleShop;

const fallingEnemies: FallingCorpse[] = [];

const {
  activeMissile,
  useHeliMissile,
  nextHeavyTime,
  launchLocal,
  noteTankShot,
  fireHeavy,
  heavyWorld,
  updateOrdnance,
} = createHeavyWeapons(game);

const predictedReloads = new Map<string, number>();
const reloadKey = (vehicle: { id: string }, weapon: string) => vehicle.id + ':' + heavyLane(weapon);
const reloadNow = () => serverClock.now(performance.now()) ?? Date.now() + game.clockOffset;
const predictedReadyAt = (vehicle: { id: string }, weapon: string) =>
  predictedReloads.get(reloadKey(vehicle, weapon)) || 0;
// Main-gun recoil: seen on every client from the shell's launch record, felt by the machine
// that simulates the hull (its driver, or the room host when nobody drives).
const gunKicks = new Map<string, number>(),
  kickSeen = new Set();

const contextHUD = new ContextHUD($('contextHUD'));
const { flightTuningUI } = createFlightTuningPanel(game);
const { debugTools, updateDebugViews } = createDebugViews(game);
const labUI = new LabUI({
  button: $('labOpen'),
  snapshot: () => (game.joined ? game.snap : null),
  command: (body) => api('lab', { id: game.id, ...body }),
  accept,
  notify,
});
const { bankUI, bedUI, vipUI, upgradeUI, purchaseUI, openPaperForm } = createPaperForms(game);
$('bankOpen').onclick = toggleBank;

function vipSelf() {
  if (!localPlayer.respawnAt || game.spectating) return null;
  return selfSoul() || null;
}
const interactionTiming = new InteractionTiming();
// Read-only development diagnostics; no body positions, names or credentials.
Object.defineProperty(globalThis, 'moucheronInteractionTimings', {
  get: () => structuredClone(interactionTiming.records),
});

// Death is a passage, not an end (docs/purgatory-sky.md): the camera stays on the
// scene while the character, a translucent ghost, rises toward the sky; then a fade
// to black, and the purgatory opens on the soul, by the sofa on the VIP side.

// Where this player was at the last frame (bodies are gone once the death is known).
const lastSelfPosition = new THREE.Vector3();
function trackSelfPosition() {
  if (game.spectating) return;
  if (localPlayer.respawnAt) {
    const soul = selfSoul();
    if (soul) lastSelfPosition.copy(purgWorld(soul)).setY(soul.y);
    return;
  }
  const body = selfBase();
  if (localPlayer.onFoot && !localPlayer.vehicle && body) lastSelfPosition.copy(baseWorld(body));
  else if (localPlayer.vehicle) lastSelfPosition.copy(game.me.position);
}
const { updateDeathSequence } = createDeathSequence(game);

// Life bars of Saint Pierre and the guard: hurt at their posts, or as souls in the queue.

// Shader programs are compiled the first time a material is drawn, which froze
// the game for about 150 ms when the first shot appeared. Draw one of each fire
// effect (tracer batches, impact, blood, muzzle flash, blast) in front of the
// camera, through the real render path, while the loading screen still covers
// the canvas; then expire them. Nothing else is touched: no sound, no network.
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

// Readiness for the initial loader: selected appearance and its first draw, and
// the Rapier physics engine (4 MB), which the Castor cannot be driven without.
const characterReady = loadCharacter(appearancePicker.value).then(
  () =>
    new Promise<void>((resolve) =>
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
  game.rapier = RAPIER;
  game.office.buildDecor(RAPIER);
});
export const homeReady = Promise.all([characterReady, rapierReady]).then(() => {});
