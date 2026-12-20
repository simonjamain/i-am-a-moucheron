// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { FallingCorpse } from '../../swarm/client/enemy.frame.ts';
import type { RoomApi } from '../../../engine/net/room-command.ts';
import type { VehicleMotion } from '../../vehicle/room-vehicle.components.ts';
import type { GunSalvos } from '../../machine-gun/salvos.rules.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { WalkWorld } from '../../../common/scale.ts';
import type { GameSound } from '../../sound/client/game-sound.sound.ts';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { createViewCamera } from '../../../engine/render/renderer.ts';
import { disposeModel, orientationOf } from '../../../engine/render/scene-nodes.ts';
import { castShadow } from '../../../engine/render/shadows.ts';
import type { XYZ } from '../../../common/types.ts';
import type { LocalPlayer } from '../local-player.components.ts';
import { MAP } from '../../../common/scale.ts';
import { WALK_WORLDS } from '../../../common/scale.ts';
import { pilotOf } from '../pilot.components.ts';
import { baseWorld } from '../../base/base.rules.ts';
import type { WalkBody } from '../../walking/walk-arena.components.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface LifeContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly accept: (reply: unknown, force?: boolean) => void;
  readonly api: RoomApi;
  boardingOpen: boolean;
  readonly camera: TargetCamera;
  readonly clearControls: () => void;
  deathPending: boolean;
  deathSequence: {
    start: number;
    ghost: TransformNode;
    from: Vector3;
    sent: boolean;
    arrived: number;
  } | null;
  readonly gunSalvos: GunSalvos<unknown>;
  id: string;
  readonly lastSelfPosition: Vector3;
  readonly vehicleMotion: () => VehicleMotion | null;
  readonly localPlayer: LocalPlayer;
  readonly makeWalker: (entity: string, world: WalkWorld) => TransformNode;
  me: TransformNode;
  readonly notify: (message: string, seconds?: number) => void;
  observationCamera: TargetCamera | null;
  observationRealm: ObservationRealm;
  readonly omega: Vector3;
  readonly purgCamera: TargetCamera;
  readonly releaseMouse: () => void;
  readonly resetMouseAim: () => void;
  snap: RoomSnapshot | null;
  readonly sound: GameSound;
  readonly spawnPos: Vector3;
  spectating: boolean;
  readonly velocity: Vector3;
  readonly skyView: boolean;
  readonly selfBase: () => WalkBody | undefined;
  readonly selfSoul: () => WalkBody | undefined;
  readonly purgWorld: (point: { x: number; z: number }, up?: number) => XYZ;
}

/** Where a dead player's frozen camera looks from: the office or the purgatory. */
export type ObservationRealm = 'office' | 'purgatory';

/** How often a death the server has not acknowledged is sent again, in milliseconds. */
const DEATH_RETRY_MS = 1500;

export function createLife(ctx: LifeContext) {
  // The frozen view of a dead player, one camera reused from death to death.
  let observation: TargetCamera | null = null;
  setInterval(() => {
    if (ctx.deathPending) submitDeath();
  }, DEATH_RETRY_MS);
  async function submitDeath() {
    if (!ctx.deathPending) return;
    try {
      ctx.accept(
        await ctx.api('death', {
          id: ctx.id,
          incarnation: pilotOf(ctx.snap, ctx.id)?.incarnation,
          vehicleMotion: ctx.vehicleMotion(),
        }),
      );
    } catch (error) {
      ctx.notify('Connexion au purgatoire…', 2);
    }
  }
  function respawn() {
    ctx.me.position.copyFrom(ctx.spawnPos);
    orientationOf(ctx.me).copyFrom(Quaternion.Identity());
    ctx.velocity.set(0, 0, -MAP.metres(25));
    ctx.omega.set(0, 0, 0);
    ctx.localPlayer.hp = 100;
    ctx.localPlayer.wing = 1;
    ctx.localPlayer.engine = 1;
    ctx.localPlayer.gas = 0.65;
    ctx.localPlayer.respawnAt = 0;
    ctx.resetMouseAim();
    ctx.localPlayer.onFoot = true;
    ctx.boardingOpen = false;
    ctx.me.setEnabled(false);
    ctx.notify('De retour à pied à la base', 2);
  }
  function disposeCorpse(corpse: FallingCorpse) {
    if (corpse.release) corpse.release();
    else disposeModel(corpse.model);
    ctx.sound.endFollowing(corpse.soundKey);
  }
  function freezeObservation(realm: ObservationRealm) {
    ctx.observationRealm = realm;
    const source = realm === 'office' ? ctx.camera : ctx.purgCamera;
    observation ??= createViewCamera(source.getScene(), 'observation-camera');
    observation.position.copyFrom(source.position);
    observation.rotationQuaternion!.copyFrom(source.rotationQuaternion!);
    observation.fov = source.fov;
    observation.minZ = source.minZ;
    observation.maxZ = source.maxZ;
    ctx.observationCamera = observation;
    ctx.spectating = true;
    ctx.clearControls();
    ctx.releaseMouse();
    ctx.gunSalvos.clear();
    for (const name of ['papers', 'paperBackdrop', 'bank', 'bedPanel', 'purchasePanel', 'shop'])
      ctx.$(name).classList.add('hidden');
    startDeathSequence();
  }
  function deathPoint() {
    return ctx.lastSelfPosition.clone();
  }
  function startDeathSequence() {
    endDeathSequence();
    const ghost = ctx.makeWalker(ctx.id, WALK_WORLDS.office);
    for (const mesh of ghost.getChildMeshes(false)) {
      mesh.visibility = 0.45;
      castShadow(mesh, false, mesh.receiveShadows);
    }
    const from = deathPoint();
    ghost.position.copyFrom(from);
    ctx.deathSequence = { start: performance.now(), ghost, from, sent: false, arrived: 0 };
    ctx.$('deathFade').style.opacity = '0';
  }
  function endDeathSequence() {
    if (!ctx.deathSequence) return;
    disposeModel(ctx.deathSequence.ghost);
    ctx.deathSequence = null;
    ctx.$('deathFade').style.opacity = '0';
  }
  /** Notes where this player is, for the death sequence (bodies are gone once the death is known). */
  function trackSelfPosition() {
    if (ctx.spectating) return;
    if (ctx.localPlayer.respawnAt) {
      const soul = ctx.selfSoul();
      if (soul) {
        const at = ctx.purgWorld(soul);
        ctx.lastSelfPosition.set(at.x, soul.y, at.z);
      }
      return;
    }
    const body = ctx.selfBase();
    if (ctx.localPlayer.onFoot && !ctx.localPlayer.vehicle && body) {
      const at = baseWorld(body);
      ctx.lastSelfPosition.set(at.x, at.y, at.z);
    } else if (ctx.localPlayer.vehicle) ctx.lastSelfPosition.copyFrom(ctx.me.position);
  }
  // In Saint Pierre's sky (dead or alive): no bank, no workshop, no construction
  // (docs/purgatory-sky.md); they come back in the office.
  function inHeaven() {
    return !!ctx.localPlayer.respawnAt || ctx.skyView;
  }
  function heavenRefuses() {
    if (!inHeaven()) return false;
    ctx.notify('Ni banque, ni atelier, ni construction dans le ciel de Saint Pierre', 2);
    return true;
  }
  return {
    trackSelfPosition,
    inHeaven,
    heavenRefuses,
    startDeathSequence,
    endDeathSequence,
    submitDeath,
    respawn,
    deathPoint,
    disposeCorpse,
    freezeObservation,
  };
}

/** The functions this module gives the game. */
export type Life = ReturnType<typeof createLife>;
