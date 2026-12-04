// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { Life } from '../../player/client/life.ts';
import type { WaveEnemy } from '../../waves/waves.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { ServerClock } from '../../engine/net/server-clock.ts';
import type { SolidQuery } from '../../engine/physics/solid-query.ts';
import type { GameSound } from '../../sound/client/game-sound.ts';
import type { GroundMotionTrack } from '../ground-motion.ts';
import type { InsectHitboxes } from '../insect-hitboxes.ts';
import type { InsectStatus } from '../insect-status.ts';
import type { WalkerBatch } from '../walker-batch.ts';
import type { SwarmView } from './swarm-view.ts';
import type { LocalPlayer } from '../../player/local-player.ts';
import { INSECT_SCALE } from '../../common/scale.ts';
import { MAP } from '../../common/scale.ts';
import { REFERENCE } from '../../common/scale.ts';
import * as THREE from 'three/webgpu';
import { entryStatus } from '../../waves/waves.ts';
import { insectScale } from '../insect-status.ts';
import { swarmFrame } from '../../waves/waves.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface EnemyFrameContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly camera: THREE.PerspectiveCamera;
  clockOffset: number;
  readonly currentRoster: () => WaveEnemy[];
  readonly disposeCorpse: Life['disposeCorpse'];
  entryNoticeWave: number;
  readonly fallingEnemies: any[];
  readonly groundMotion: GroundMotionTrack;
  readonly insect: (type?: string) => THREE.Group;
  readonly insectBoxes: () => InsectHitboxes | null;
  readonly insectStatus: InsectStatus;
  readonly insects: Map<number, THREE.Object3D<THREE.Object3DEventMap>>;
  localEnemyDamage: Map<number, number>;
  localKills: Set<number>;
  readonly localPlayer: LocalPlayer;
  readonly notify: (message: string, seconds?: number) => void;
  readonly serverClock: ServerClock;
  snap: RoomSnapshot | null;
  readonly solids: () => SolidQuery | null;
  readonly sound: GameSound;
  readonly swarm: SwarmView;
  readonly walkerBatch: WalkerBatch;
}

export function createEnemyFrame(ctx: EnemyFrameContext) {
  function enemies(now: any) {
    const snap = ctx.snap;
    if (!snap) return;
    // Smoothed, monotonic server time: re-anchoring on each reply made swarms
    // jump by the variation of its transit time (see server-clock.js).
    const serverNow =
      ctx.serverClock.now(performance.now()) ??
      (snap.sentAt
        ? snap.sentAt + performance.now() - (snap.receivedAt ?? performance.now())
        : now + ctx.clockOffset);
    const t = (serverNow - snap.started) / 1000,
      roster = ctx.currentRoster(),
      states =
        snap.phase === 'combat' ? swarmFrame(roster, t, ctx.groundMotion.sample(serverNow)) : [];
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
        barScale: (profile: any) => insectScale(profile.type, 1, profile.size),
      },
      (_index: number, _model: any, profile: any) => {
        if (
          entryStatus(profile, t) === 'in-flight' &&
          !profile.debug &&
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
  function fallEnemy(enemy: any) {
    let g = ctx.swarm.remove(enemy);
    if (!g) return;
    ctx.insectStatus.remove(enemy);
    if (g.userData.instancedMidge || g.userData.instancedWalker || g.userData.instancedFlyer) {
      // Only up to 80 fallen bodies need real meshes; living insects stay batched.
      const corpse = ctx.insect(g.userData.enemyType);
      // A walker falls in the stride it was taking.
      if (g.userData.instancedWalker) corpse.userData.walk.pose(g.userData.walkPhase);
      corpse.position.copy(g.position);
      corpse.quaternion.copy(g.quaternion);
      corpse.scale.copy(g.scale);
      corpse.userData.velocity = g.userData.velocity;
      g = corpse;
    }
    const clones = new Map();
    g.traverse((o: any) => {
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
    ctx.fallingEnemies.push({
      g,
      ground: !!ctx.currentRoster()[enemy]?.ground,
      soundKey: 'fall:' + ctx.snap?.wave + ':' + enemy,
      sounded: false,
      landed: false,
      materials: [...clones.values()],
      age: 0,
      v: (g.userData.velocity || new THREE.Vector3())
        .clone()
        .clampLength(0, MAP.metres(30))
        .multiplyScalar(0.4),
    });
    while (ctx.fallingEnemies.length > 80) ctx.disposeCorpse(ctx.fallingEnemies.shift());
  }
  function updateFallingEnemies(deltaSeconds: any) {
    for (let i = ctx.fallingEnemies.length - 1; i >= 0; i--) {
      const c = ctx.fallingEnemies[i];
      c.age += deltaSeconds;
      if (!c.ground && !c.sounded) {
        c.sounded = true;
        if (!ctx.localPlayer.respawnAt)
          ctx.sound.followOnce(c.soundKey, 'fall', c.g.position, { ref: 18 });
      }
      if (!c.ground && c.sounded && !ctx.localPlayer.respawnAt)
        ctx.sound.moveFollowing(c.soundKey, c.g.position);

      const previous = c.g.position.y;
      c.v.y -= MAP.metres(REFERENCE.gravity) * deltaSeconds;
      c.v.multiplyScalar(Math.exp(-0.35 * deltaSeconds));
      c.g.position.addScaledVector(c.v, deltaSeconds);
      // The top of whatever it falls onto, from just above where it was.
      const from = previous + INSECT_SCALE;
      const floor = Math.max(
        0,
        ctx.solids()?.surfaceBelow(c.g.position.x, from, c.g.position.z, from + 1, 0) ?? 0,
      );
      if (c.g.position.y < floor + INSECT_SCALE * 0.25) {
        c.g.position.y = floor + INSECT_SCALE * 0.25;
        c.v.set(0, 0, 0);
        if (!c.landed) {
          c.landed = true;
          ctx.sound.endFollowing(c.soundKey);
        }
      } else {
        c.g.rotation.x += deltaSeconds * 2.6;
        c.g.rotation.z += deltaSeconds * 1.7;
      }
      const opacity = Math.max(0, 1 - c.age / 4);
      for (const material of c.materials)
        material.opacity = (material.userData.fadeBase ?? 1) * opacity;
      if (c.age >= 4) {
        ctx.disposeCorpse(c);
        ctx.fallingEnemies.splice(i, 1);
      }
    }
  }
  return { enemies, fallEnemy, updateFallingEnemies };
}
