// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { showText } from '../../../engine/dom-text.ts';
import type { Life } from '../../player/client/life.frame.ts';
import type { WaveEnemy } from '../../waves/waves.rules.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { ServerClock } from '../../../engine/net/server-clock.ts';
import type { SolidQuery } from '../../../engine/physics/solid-query.ts';
import type { GameSound } from '../../sound/client/game-sound.sound.ts';
import type { GroundMotionTrack } from '../../ground-walk/ground-motion.rules.ts';
import type { InsectHitboxes } from '../../insect-hits/insect-hitboxes.rules.ts';
import type { InsectStatus } from '../../insect-hits/insect-status.view.ts';
import type { WalkerBatch } from '../../../catalog/client/walker-batch.ts';
import type { SwarmView } from './swarm.view.ts';
import type { LocalPlayer } from '../../player/local-player.components.ts';
import { INSECT_SCALE } from '../../../common/scale.ts';
import { MAP } from '../../../common/scale.ts';
import { REFERENCE } from '../../../common/scale.ts';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import {
  disposeModel,
  eulerRotation,
  nodeData,
  orientationOf,
} from '../../../engine/render/scene-nodes.ts';
import type { CreatureRig } from '../../../engine/render/rigged-creature.ts';
import { entryStatus } from '../../waves/waves.rules.ts';
import { insectScale } from '../../insect-hits/insect-status.view.ts';
import { swarmFrame } from '../../waves/waves.rules.ts';
import type { InsectModels } from '../../../catalog/client/insect-models.ts';

/** An insect shot down, falling then fading on the floor. */
export interface FallingCorpse {
  model: TransformNode;
  /** A ground insect: it drops where it stands, without the falling sound. */
  ground: boolean;
  soundKey: string;
  sounded: boolean;
  landed: boolean;
  /** Its meshes, faded through their visibility. */
  meshes: AbstractMesh[];
  age: number;
  v: Vector3;
  /** Gives the model back to be the next corpse of its species, instead of disposing of it. */
  release?: () => void;
}
/** Corpse models kept for the next insects shot down, all species together. */
const SPARE_CORPSES = 80;

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface EnemyFrameContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly camera: TargetCamera;
  clockOffset: number;
  readonly disposeCorpse: Life['disposeCorpse'];
  entryNoticeWave: number;
  readonly groundMotion: GroundMotionTrack;
  readonly insect: InsectModels['insect'];
  readonly insectBoxes: () => InsectHitboxes | null;
  readonly insectStatus: InsectStatus;
  readonly insects: Map<number, TransformNode>;
  localEnemyDamage: Map<number, number>;
  localKills: Set<number>;
  readonly localPlayer: LocalPlayer;
  readonly room: string;
  readonly notify: (message: string, seconds?: number) => void;
  readonly serverClock: ServerClock;
  snap: RoomSnapshot | null;
  readonly solids: () => SolidQuery | null;
  readonly sound: GameSound;
  readonly swarm: SwarmView;
  readonly walkerBatch: WalkerBatch;
}

export function createEnemyFrame(ctx: EnemyFrameContext) {
  // Insects shot down, falling to the floor before they are removed (at most 80 kept).
  const fallingEnemies: FallingCorpse[] = [];
  // A corpse's model serves again: making one (a rig, its bone texture, its shader variant)
  // costs several milliseconds, and a fight shoots down dozens of insects a second.
  const spareCorpses = new Map<string, TransformNode[]>();
  let spareCount = 0;
  function corpseModel(type: string): TransformNode {
    const spare = spareCorpses.get(type)?.pop();
    if (!spare) return ctx.insect(type);
    spareCount--;
    spare.setEnabled(true);
    // Still faded from its last fall: nearly opaque, so that its material keeps its variant.
    for (const mesh of spare.getChildMeshes(false)) mesh.visibility = 0.999;
    return spare;
  }
  function releaseCorpse(type: string, model: TransformNode): void {
    if (spareCount >= SPARE_CORPSES) return disposeModel(model);
    spareCount++;
    model.setEnabled(false);
    const spares = spareCorpses.get(type);
    if (spares) spares.push(model);
    else spareCorpses.set(type, [model]);
  }
  /** The current wave's insects, as the room sends them (none before it has). */
  function currentRoster(): WaveEnemy[] {
    return ctx.snap?.roster || [];
  }
  function enemies(now: number) {
    const snap = ctx.snap;
    if (!snap) return;
    // Smoothed, monotonic server time: re-anchoring on each reply made swarms
    // jump by the variation of its transit time (see server-clock.js).
    const serverNow =
      ctx.serverClock.now(performance.now()) ??
      (snap.sentAt
        ? snap.sentAt + performance.now() - (snap.receivedAt ?? performance.now())
        : now + ctx.clockOffset);
    const waveSeconds = (serverNow - snap.started) / 1000,
      roster = currentRoster(),
      states =
        snap.phase === 'combat'
          ? swarmFrame(roster, waveSeconds, ctx.groundMotion.sample(serverNow))
          : [];
    ctx.swarm.update(
      states,
      roster,
      snap.wave,
      (index: number) => ctx.localKills.has(index),
      {
        now,
        walkerBatch: ctx.walkerBatch,
        insectStatus: ctx.insectStatus,
        camera: ctx.camera,
        damageOf: (index: number) => ctx.localEnemyDamage.get(index) || 0,
        barScale: (profile) => insectScale(profile.type, 1, profile.size),
      },
      (index) => {
        const enemy = roster[index];
        if (
          enemy &&
          entryStatus(enemy, waveSeconds) === 'in-flight' &&
          !enemy.debug &&
          ctx.entryNoticeWave !== snap.wave
        ) {
          ctx.entryNoticeWave = snap.wave;
          ctx.notify('Ennemis déjà en route · découverte tardive de la vague', 4);
        }
      },
    );
    ctx.insectBoxes()?.sync(ctx.insects, ctx.localKills);
    showText(
      ctx.$('enemies'),
      snap.phase === 'combat' && snap.total > snap.kills.length + snap.leaked
        ? 'Ennemis restants'
        : 'Aucun ennemi restant',
    );
  }
  function fallEnemy(enemy: number) {
    let model = ctx.swarm.remove(enemy);
    if (!model) return;
    let release: (() => void) | undefined;
    ctx.insectStatus.remove(enemy);
    const parts = nodeData(model);
    if (parts.instancedMidge || parts.instancedWalker || parts.instancedFlyer) {
      // Only up to 80 fallen bodies need real meshes; living insects stay batched.
      const type: string = parts.enemyType ?? 'midge';
      const corpse = corpseModel(type);
      const rig: CreatureRig = nodeData(corpse).walk ?? nodeData(corpse).flight;
      // A walker falls in the stride it was taking; a corpse no longer moves its limbs.
      if (parts.instancedWalker) rig.pose(parts.walkPhase);
      rig.still();
      release = () => releaseCorpse(type, corpse);
      corpse.position.copyFrom(model.position);
      orientationOf(corpse).copyFrom(orientationOf(model));
      corpse.scaling.copyFrom(model.scaling);
      nodeData(corpse).velocity = parts.velocity;
      model = corpse;
    }
    const velocity: Vector3 = nodeData(model).velocity?.clone() ?? new Vector3();
    const speed = velocity.length();
    if (speed > MAP.metres(30)) velocity.scaleInPlace(MAP.metres(30) / speed);
    fallingEnemies.push({
      model,
      ground: !!currentRoster()[enemy]?.ground,
      soundKey: 'fall:' + ctx.snap?.wave + ':' + enemy,
      sounded: false,
      landed: false,
      meshes: model.getChildMeshes(false),
      age: 0,
      v: velocity.scaleInPlace(0.4),
      release,
    });
    for (const oldest of fallingEnemies.splice(0, fallingEnemies.length - 80))
      ctx.disposeCorpse(oldest);
  }
  function updateFallingEnemies(deltaSeconds: number) {
    for (let corpseIndex = fallingEnemies.length - 1; corpseIndex >= 0; corpseIndex--) {
      const corpse = fallingEnemies[corpseIndex];
      corpse.age += deltaSeconds;
      if (!corpse.ground && !corpse.sounded) {
        corpse.sounded = true;
        if (!ctx.localPlayer.respawnAt)
          ctx.sound.followOnce(corpse.soundKey, 'fall', corpse.model.position, { ref: 18 });
      }
      if (!corpse.ground && corpse.sounded && !ctx.localPlayer.respawnAt)
        ctx.sound.moveFollowing(corpse.soundKey, corpse.model.position);

      const previous = corpse.model.position.y;
      corpse.v.y -= MAP.metres(REFERENCE.gravity) * deltaSeconds;
      corpse.v.scaleInPlace(Math.exp(-0.35 * deltaSeconds));
      corpse.model.position.addInPlace(corpse.v.scale(deltaSeconds));
      // The top of whatever it falls onto, from just above where it was.
      const from = previous + INSECT_SCALE;
      const floor = Math.max(
        0,
        ctx
          .solids()
          ?.surfaceBelow(corpse.model.position.x, from, corpse.model.position.z, from + 1, 0) ?? 0,
      );
      if (corpse.model.position.y < floor + INSECT_SCALE * 0.25) {
        corpse.model.position.y = floor + INSECT_SCALE * 0.25;
        corpse.v.set(0, 0, 0);
        if (!corpse.landed) {
          corpse.landed = true;
          ctx.sound.endFollowing(corpse.soundKey);
        }
      } else {
        const rotation = eulerRotation(corpse.model);
        rotation.x += deltaSeconds * 2.6;
        rotation.z += deltaSeconds * 1.7;
      }
      const opacity = Math.max(0, 1 - corpse.age / 4);
      for (const mesh of corpse.meshes) mesh.visibility = opacity;
      if (corpse.age >= 4) {
        ctx.disposeCorpse(corpse);
        fallingEnemies.splice(corpseIndex, 1);
      }
    }
  }
  return { currentRoster, fallingEnemies, enemies, fallEnemy, updateFallingEnemies };
}

/** The functions this module gives the game. */
export type EnemyFrame = ReturnType<typeof createEnemyFrame>;
