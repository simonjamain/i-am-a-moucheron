// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { FallingCorpse } from '../../swarm/client/enemy.frame.ts';
import type { RoomApi } from '../../../engine/net/room-command.ts';
import type { LocalMotion } from '../../seating/client/boarding.frame.ts';
import type { GunSalvos } from '../../machine-gun/salvos.rules.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { WalkWorld } from '../../../common/scale.ts';
import type { GameSound } from '../../sound/client/game-sound.sound.ts';
import type * as THREE from 'three/webgpu';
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
  readonly camera: THREE.PerspectiveCamera;
  readonly clearControls: () => void;
  deathPending: boolean;
  deathSequence: {
    start: number;
    ghost: THREE.Object3D;
    from: THREE.Vector3;
    sent: boolean;
    arrived: number;
  } | null;
  readonly gunSalvos: GunSalvos<unknown>;
  id: string;
  readonly lastSelfPosition: THREE.Vector3;
  readonly localMotion: () => LocalMotion;
  readonly localPlayer: LocalPlayer;
  readonly makeWalker: (entity: string, world: WalkWorld) => THREE.Group<THREE.Object3DEventMap>;
  me: THREE.Object3D;
  readonly notify: (message: string, seconds?: number) => void;
  observationCamera: THREE.PerspectiveCamera | null;
  observationRealm: ObservationRealm;
  readonly omega: THREE.Vector3;
  readonly purgCamera: THREE.PerspectiveCamera;
  readonly releaseMouse: () => void;
  readonly resetMouseAim: () => void;
  readonly scene: THREE.Scene<THREE.Object3DEventMap>;
  snap: RoomSnapshot | null;
  readonly sound: GameSound;
  readonly spawnPos: THREE.Vector3;
  spectating: boolean;
  readonly velocity: THREE.Vector3;
  readonly skyView: boolean;
  readonly selfBase: () => WalkBody | undefined;
  readonly selfSoul: () => WalkBody | undefined;
  readonly purgWorld: (point: { x: number; z: number }, up?: number) => THREE.Vector3Like;
}

/** Where a dead player's frozen camera looks from: the office or the purgatory. */
export type ObservationRealm = 'office' | 'purgatory';

/** How often a death the server has not acknowledged is sent again, in milliseconds. */
const DEATH_RETRY_MS = 1500;

export function createLife(ctx: LifeContext) {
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
          state: ctx.localMotion(),
        }),
      );
    } catch (error) {
      ctx.notify('Connexion au purgatoire…', 2);
    }
  }
  function respawn() {
    ctx.me.position.copy(ctx.spawnPos);
    ctx.me.quaternion.identity();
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
    ctx.me.visible = false;
    ctx.notify('De retour à pied à la base', 2);
  }
  function disposeCorpse(corpse: FallingCorpse) {
    ctx.scene.remove(corpse.model);
    ctx.sound.endFollowing(corpse.soundKey);
    corpse.model.traverse((part) => (part as THREE.Mesh).geometry?.dispose());
    for (const material of corpse.materials) material.dispose();
  }
  function freezeObservation(realm: ObservationRealm) {
    ctx.observationRealm = realm;
    ctx.observationCamera = (realm === 'office' ? ctx.camera : ctx.purgCamera).clone();
    ctx.observationCamera.updateMatrixWorld();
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
    ghost.traverse((part) => {
      const mesh = part as THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>;
      if (!mesh.isMesh) return;
      const ghostly = (material: THREE.Material) => {
        const faded = material.clone();
        faded.transparent = true;
        faded.opacity = 0.45;
        faded.depthWrite = false;
        return faded;
      };
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map(ghostly)
        : ghostly(mesh.material);
      mesh.castShadow = false;
    });
    const from = deathPoint();
    ghost.position.copy(from);
    ctx.scene.add(ghost);
    ctx.deathSequence = { start: performance.now(), ghost, from, sent: false, arrived: 0 };
    ctx.$('deathFade').style.opacity = '0';
  }
  function endDeathSequence() {
    if (!ctx.deathSequence) return;
    ctx.scene.remove(ctx.deathSequence.ghost);
    ctx.deathSequence.ghost.traverse((part) => {
      const mesh = part as THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>;
      if (!mesh.isMesh) return;
      for (const material of [mesh.material].flat()) material.dispose();
    });
    ctx.deathSequence = null;
    ctx.$('deathFade').style.opacity = '0';
  }
  /** Notes where this player is, for the death sequence (bodies are gone once the death is known). */
  function trackSelfPosition() {
    if (ctx.spectating) return;
    if (ctx.localPlayer.respawnAt) {
      const soul = ctx.selfSoul();
      if (soul) ctx.lastSelfPosition.copy(ctx.purgWorld(soul)).setY(soul.y);
      return;
    }
    const body = ctx.selfBase();
    if (ctx.localPlayer.onFoot && !ctx.localPlayer.vehicle && body)
      ctx.lastSelfPosition.copy(baseWorld(body));
    else if (ctx.localPlayer.vehicle) ctx.lastSelfPosition.copy(ctx.me.position);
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
