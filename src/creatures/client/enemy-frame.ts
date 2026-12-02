// Moved out of client.js with its state passed as a context (docs/code-structure.md).
import { INSECT_SCALE } from '../../common/scale.ts';
import { MAP } from '../../common/scale.ts';
import { REFERENCE } from '../../common/scale.ts';
import * as THREE from 'three/webgpu';
import { entryStatus } from '../../waves/waves.ts';
import { insectScale } from '../insect-status.ts';
import { swarmFrame } from '../../waves/waves.ts';

/** What these functions read from the game: $, camera, clockOffset, currentRoster, disposeCorpse, entryNoticeWave, fallingEnemies, flyerBatch, groundMotion, insect, insectBoxes, insectStatus, insects, localEnemyDamage, localKills, localPlayer, midgeBatch, midgeForward, midgeHeading, midgeTarget, notify, scene, serverClock, snap, solids, sound, walkerBatch. */
export function createEnemyFrame(ctx: any) {
  function enemies(now: any) {
    if (!ctx.snap) return;
    // Smoothed, monotonic server time: re-anchoring on each reply made swarms
    // jump by the variation of its transit time (see server-clock.js).
    const serverNow =
      ctx.serverClock.now(performance.now()) ??
      (ctx.snap.sentAt
        ? ctx.snap.sentAt + performance.now() - ctx.snap.receivedAt
        : now + ctx.clockOffset);
    const active = new Set(),
      t = (serverNow - ctx.snap.started) / 1000,
      roster = ctx.currentRoster(),
      frame =
        ctx.snap.phase === 'combat'
          ? swarmFrame(roster, t, ctx.groundMotion.sample(serverNow))
          : [];
    for (let i = 0; i < frame.length; i++) {
      const state = frame[i];
      if (!state || ctx.localKills.has(i)) continue;
      active.add(i);
      const profile = roster[i];
      let g = ctx.insects.get(i);
      if (g && (g.userData.enemyWave !== ctx.snap.wave || g.userData.enemyType !== profile.type)) {
        ctx.scene.remove(g);
        g.traverse((o: any) => o.geometry?.dispose());
        for (const material of g.userData.disposables || []) material.dispose();
        ctx.insects.delete(i);
        g = null;
      }
      if (!g) {
        g =
          profile.type === 'midge' && ctx.midgeBatch.enabled
            ? ctx.midgeBatch.create(profile.phase)
            : ctx.walkerBatch.enabled && ctx.walkerBatch.handles(profile.type)
              ? ctx.walkerBatch.create(profile.type, profile.phase)
              : ctx.flyerBatch.handles(profile.type)
                ? ctx.flyerBatch.create(profile.type, profile.phase)
                : ctx.insect(profile.type);
        g.userData.enemyWave = ctx.snap.wave;
        g.userData.enemyType = profile.type;
        g.userData.entryStatus = entryStatus(profile, t);
        if (
          g.userData.entryStatus === 'in-flight' &&
          !profile.debug &&
          ctx.entryNoticeWave !== ctx.snap.wave
        ) {
          ctx.entryNoticeWave = ctx.snap.wave;
          ctx.notify('Ennemis déjà en route · découverte tardive de la vague', 4);
        }
        g.scale.setScalar(insectScale(profile.type, INSECT_SCALE, profile.size));
        ctx.insects.set(i, g);
      }
      // An instanced midge has no meshes or animation hierarchy in the scene.
      // Update only its inexpensive logical transform used by impacts, audio and HUD.
      if (g.userData.instancedMidge || g.userData.instancedWalker || g.userData.instancedFlyer) {
        const [x, y, z] = state.p;
        const dx = x - g.position.x,
          dy = y - g.position.y,
          dz = z - g.position.z;
        const dt = Math.max(0.01, (now - (g.userData.lastMoveAt || now - 16)) / 1000);
        const velocity = g.userData.velocity || (g.userData.velocity = new THREE.Vector3());
        velocity.set(dx / dt, dy / dt, dz / dt);
        // Debug dummy: still, facing its placer, walking or beating its wings in place.
        if (profile.dummy) {
          if (g.userData.instancedWalker)
            ctx.walkerBatch.treadmill(g, state.dir, profile.travelSpeed || profile.speedMps, dt);
          else {
            ctx.midgeHeading.fromArray(state.dir).normalize();
            g.quaternion.setFromUnitVectors(ctx.midgeForward, ctx.midgeHeading);
          }
        }
        // Walkers turn on the floor plane and step with the distance covered.
        else if (g.userData.instancedWalker) ctx.walkerBatch.step(g, dx, dz, dt);
        else if (g.userData.hasPosition && dx * dx + dy * dy + dz * dz > 1e-12) {
          ctx.midgeHeading.set(dx, dy, dz).normalize();
          ctx.midgeTarget.setFromUnitVectors(ctx.midgeForward, ctx.midgeHeading);
          g.quaternion.slerp(ctx.midgeTarget, 0.25);
        }
        g.position.set(x, y, z);
        g.userData.lastMoveAt = now;
        g.userData.hasPosition = true;
        continue;
      }
      const next = new THREE.Vector3().fromArray(state.p),
        delta = next.clone().sub(g.position);
      if (g.userData.hasPosition && delta.lengthSq() > 1e-12) {
        const target = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 0, -1),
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
        (wing: any, j: any) =>
          (wing.rotation.z = Math.sin(now * 0.065 + profile.phase) * (j ? 1 : -1) * 0.65),
      );
    }
    for (const [i, insect] of ctx.insects)
      if (active.has(i) && !roster[i].dummy) {
        const profile = roster[i];
        ctx.insectStatus.update(
          i,
          insect,
          profile.hp - (ctx.localEnemyDamage.get(i) || 0),
          profile.hp,
          ctx.camera,
          performance.now() / 1000,
          insectScale(profile.type, 1, profile.size),
        );
      }
    ctx.insectStatus.keep(new Set([...active].filter((i: any) => !roster[i].dummy)));
    for (const [i, insect] of ctx.insects)
      if (!active.has(i)) {
        ctx.scene.remove(insect);
        insect.traverse((o: any) => o.geometry?.dispose());
        for (const material of insect.userData.disposables || []) material.dispose();
        ctx.insects.delete(i);
      }
    ctx.insectBoxes()?.sync(ctx.insects, ctx.localKills);
    ctx.$('enemies').textContent =
      ctx.snap.phase === 'combat' && ctx.snap.total > ctx.snap.kills.length + ctx.snap.leaked
        ? 'Ennemis restants'
        : 'Aucun ennemi restant';
  }
  function fallEnemy(enemy: any) {
    let g = ctx.insects.get(enemy);
    if (!g) return;
    ctx.insects.delete(enemy);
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
      soundKey: 'fall:' + ctx.snap.wave + ':' + enemy,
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
