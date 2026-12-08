// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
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
import * as THREE from 'three/webgpu';
import { entryStatus } from '../../waves/waves.rules.ts';
import { insectScale } from '../../insect-hits/insect-status.view.ts';
import { swarmFrame, wavePlan } from '../../waves/waves.rules.ts';
import type { InsectModels } from '../../../catalog/client/insect-models.ts';

/** An insect shot down, falling then fading on the floor. */
export interface FallingCorpse {
  model: THREE.Object3D;
  /** A ground insect: it drops where it stands, without the falling sound. */
  ground: boolean;
  soundKey: string;
  sounded: boolean;
  landed: boolean;
  materials: THREE.Material[];
  age: number;
  v: THREE.Vector3;
}

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface EnemyFrameContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly camera: THREE.PerspectiveCamera;
  clockOffset: number;
  readonly disposeCorpse: Life['disposeCorpse'];
  entryNoticeWave: number;
  readonly groundMotion: GroundMotionTrack;
  readonly insect: InsectModels['insect'];
  readonly insectBoxes: () => InsectHitboxes | null;
  readonly insectStatus: InsectStatus;
  readonly insects: Map<number, THREE.Object3D<THREE.Object3DEventMap>>;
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
  /** The current wave's insects: the snapshot's roster, else the room's plan for that wave. */
  function currentRoster(): WaveEnemy[] {
    return (
      ctx.snap?.roster || wavePlan(ctx.room, ctx.snap?.wave || 0, ctx.snap?.started || 0).roster
    );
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
    ctx.$('enemies').textContent =
      snap.phase === 'combat' && snap.total > snap.kills.length + snap.leaked
        ? 'Ennemis restants'
        : 'Aucun ennemi restant';
  }
  function fallEnemy(enemy: number) {
    let model = ctx.swarm.remove(enemy);
    if (!model) return;
    ctx.insectStatus.remove(enemy);
    if (
      model.userData.instancedMidge ||
      model.userData.instancedWalker ||
      model.userData.instancedFlyer
    ) {
      // Only up to 80 fallen bodies need real meshes; living insects stay batched.
      const corpse = ctx.insect(model.userData.enemyType);
      // A walker falls in the stride it was taking.
      if (model.userData.instancedWalker) corpse.userData.walk.pose(model.userData.walkPhase);
      corpse.position.copy(model.position);
      corpse.quaternion.copy(model.quaternion);
      corpse.scale.copy(model.scale);
      corpse.userData.velocity = model.userData.velocity;
      model = corpse;
    }
    const clones = new Map<THREE.Material, THREE.Material>();
    model.traverse((part) => {
      const mesh = part as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      if (!mesh.isMesh) return;
      let faded = clones.get(mesh.material);
      if (!faded) {
        faded = mesh.material.clone();
        faded.transparent = true;
        faded.userData.fadeBase = faded.opacity;
        faded.depthWrite = false;
        clones.set(mesh.material, faded);
      }
      mesh.material = faded;
    });
    for (const material of model.userData.disposables || []) material.dispose();
    fallingEnemies.push({
      model,
      ground: !!currentRoster()[enemy]?.ground,
      soundKey: 'fall:' + ctx.snap?.wave + ':' + enemy,
      sounded: false,
      landed: false,
      materials: [...clones.values()],
      age: 0,
      v: (model.userData.velocity || new THREE.Vector3())
        .clone()
        .clampLength(0, MAP.metres(30))
        .multiplyScalar(0.4),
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
      corpse.v.multiplyScalar(Math.exp(-0.35 * deltaSeconds));
      corpse.model.position.addScaledVector(corpse.v, deltaSeconds);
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
        corpse.model.rotation.x += deltaSeconds * 2.6;
        corpse.model.rotation.z += deltaSeconds * 1.7;
      }
      const opacity = Math.max(0, 1 - corpse.age / 4);
      for (const material of corpse.materials)
        material.opacity = (material.userData.fadeBase ?? 1) * opacity;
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
