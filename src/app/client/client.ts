// The game in the browser, assembled: the client's state, then the stage it is drawn on, then
// each module in turn, whose functions and objects join the `game` object that every module
// reads as its context (docs/code-structure.md). A module only reads, while it starts, what the
// modules before it gave; the rest it reads when it runs. Then the frame loop starts.
import { createClientState, type ClientState } from './client-state.ts';
import { createStage, type Stage } from './stage.ts';
import { createWorldQueries } from '../../world/client/world-queries.physics.ts';
import { createPlacementFrame } from '../../mechanics/builder/client/placement.frame.ts';
import { createWalkers } from '../../mechanics/walking/client/walkers.frame.ts';
import { createBoarding } from '../../mechanics/seating/client/boarding.frame.ts';
import { createBuilderFrame } from '../../mechanics/builder/client/builder.frame.ts';
import { VEHICLE_PROFILES } from '../../catalog/vehicles.ts';
import { createPurgatoryFrame } from '../../mechanics/purgatory-queue/client/purgatory.frame.ts';
import { createInput } from './input.ts';
import { createWalkNetwork } from '../../mechanics/walking/client/walk-network.frame.ts';
import { createConnection } from './connection.ts';
import { createCombatFrame } from '../../mechanics/projectile/client/combat.frame.ts';
import { createControls } from './controls.ts';
import { createPurchase } from '../../mechanics/shop/client/purchase.frame.ts';
import { createHudFrame } from './hud-frame.ts';
import { createSnapshotAccept } from './accept-snapshot.ts';
import { createWaveLaunch } from '../../mechanics/waves/client/wave-launch.frame.ts';
import { createGroundDefenseControls } from '../../mechanics/builder/client/build-tool-setup.ui.ts';
import { createLife } from '../../mechanics/player/client/life.frame.ts';
import { createEconomyFrame } from '../../mechanics/shop/client/economy.frame.ts';
import { createSignaturePad } from '../../mechanics/paperwork/client/signature-pad.ui.ts';
import { createVehicleFrame } from '../../mechanics/vehicle/client/vehicle.frame.ts';
import { createBaseWorld } from '../../mechanics/base/client/base-world.frame.ts';
import { createPostAim } from '../../mechanics/turret/client/post-aim.frame.ts';
import { createEnemyFrame } from '../../mechanics/swarm/client/enemy.frame.ts';
import { createRemoteShots } from '../../mechanics/machine-gun/client/remote-shots.view.ts';
import { createGunfire } from '../../mechanics/machine-gun/client/gunfire.frame.ts';
import { createAircraftFireLink } from '../../mechanics/machine-gun/client/aircraft-fire-link.frame.ts';
import { createExplosion } from '../../mechanics/heavy-gun/client/explosion.view.ts';
import { createProjectileStep } from '../../mechanics/projectile/client/projectile-step.system.ts';
import { createPilotStep } from '../../mechanics/vehicle/client/pilot.frame.ts';
import { createAudioFrame } from '../../mechanics/sound/client/audio.frame.ts';
import { createHeavyWeapons } from '../../mechanics/heavy-gun/client/heavy-weapons.frame.ts';
import { createFlightTuningPanel } from '../../mechanics/flight/client/flight-tuning-panel.frame.ts';
import { createDebugViews } from './debug-views.ts';
import { createPaperForms } from '../../mechanics/paperwork/client/paper-forms.frame.ts';
import { createDeathSequence } from '../../mechanics/player/client/death-sequence.frame.ts';
import { createFrame } from './client-schedule.ts';
import { loadCharacter } from '../../mechanics/appearance/client/character.view.ts';
import { loadPhysics } from '../../engine/physics/havok.ts';

/** Everything the modules read: the client's state and what each module gives. */
type ClientGame = ClientState &
  Stage &
  ReturnType<typeof createWorldQueries> &
  ReturnType<typeof createPlacementFrame> &
  ReturnType<typeof createWalkers> &
  ReturnType<typeof createBoarding> &
  ReturnType<typeof createBuilderFrame> &
  ReturnType<typeof createPurgatoryFrame> &
  ReturnType<typeof createWalkNetwork> &
  ReturnType<typeof createConnection> &
  ReturnType<typeof createCombatFrame> &
  ReturnType<typeof createControls> &
  ReturnType<typeof createPurchase> &
  ReturnType<typeof createHudFrame> &
  ReturnType<typeof createSnapshotAccept> &
  ReturnType<typeof createWaveLaunch> &
  ReturnType<typeof createGroundDefenseControls> &
  ReturnType<typeof createLife> &
  ReturnType<typeof createEconomyFrame> &
  ReturnType<typeof createSignaturePad> &
  ReturnType<typeof createVehicleFrame> &
  ReturnType<typeof createBaseWorld> &
  ReturnType<typeof createPostAim> &
  ReturnType<typeof createEnemyFrame> &
  ReturnType<typeof createRemoteShots> &
  ReturnType<typeof createGunfire> &
  ReturnType<typeof createPilotStep> &
  ReturnType<typeof createAudioFrame> &
  ReturnType<typeof createHeavyWeapons> &
  ReturnType<typeof createFlightTuningPanel> &
  ReturnType<typeof createDebugViews> &
  ReturnType<typeof createPaperForms> &
  ReturnType<typeof createDeathSequence> & {
    aircraftFire: ReturnType<typeof createAircraftFireLink>;
    explosion: ReturnType<typeof createExplosion>;
    stepProjectileSlice: ReturnType<typeof createProjectileStep>;
  };

// Filled in below, module by module, before the first frame.
const game = createClientState() as ClientGame;
/** Adds what a module gives to the game; each name is given once. */
function install(part: object) {
  for (const name of Object.keys(part))
    if (name in game) throw new Error(`game.${name} is given twice`);
  Object.assign(game, part);
}

install(await createStage(game));
install(createWorldQueries(game, game.colliders));
install(createPlacementFrame(game));
install(createWalkers(game));
install(createBoarding(game));
install(createBuilderFrame(game, VEHICLE_PROFILES));
install(createPurgatoryFrame(game));
createInput(game);
install(createWalkNetwork(game));
install(createConnection(game));
install(createCombatFrame(game));
install(createControls(game));
install(createPurchase(game));
install(createHudFrame(game));
install(createSnapshotAccept(game));
install(createWaveLaunch(game));
install(createGroundDefenseControls(game));
install(createLife(game));
install(createEconomyFrame(game));
install(createSignaturePad(game));
install(createVehicleFrame(game));
install(createBaseWorld(game));
install(createPostAim(game));
install(createEnemyFrame(game));
install(createRemoteShots(game));
install(createGunfire(game));
install({ aircraftFire: createAircraftFireLink(game) });
install({ explosion: createExplosion(game) });
install({ stepProjectileSlice: createProjectileStep(game) });
install(createPilotStep(game));
install(createAudioFrame(game));
install(createHeavyWeapons(game));
install(createFlightTuningPanel(game));
install(createDebugViews(game));
install(createPaperForms(game));
install(createDeathSequence(game));

game.lastFrameAt = performance.now();
requestAnimationFrame(createFrame(game).frame);

// Readiness for the initial loader: the selected appearance and its first draw, the Havok
// physics engine, which the Castor cannot be driven without, and the scene's textures and models.
const characterReady = loadCharacter(game.appearancePicker.value).then(
  () =>
    new Promise<void>((resolve) =>
      requestAnimationFrame(() => {
        let warmed: Promise<void>;
        try {
          warmed = game.warmShaders();
        } catch (error) {
          console.warn('Shader warm-up skipped', error);
          warmed = Promise.resolve();
        }
        game.appearancePicker.draw(0);
        void warmed.then(resolve);
      }),
    ),
);
const physicsReady = loadPhysics().then((havok) => {
  game.havok = havok;
  game.office.buildDecor(havok);
});
export const homeReady = Promise.all([
  characterReady,
  physicsReady,
  game.scene.whenReadyAsync(),
]).then(() => {});
