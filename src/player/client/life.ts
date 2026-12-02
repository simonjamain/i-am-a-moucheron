// @ts-nocheck -- moved as is from ../../app/client/client.js; to be typed.
// Moved out of client.js with its state passed as a context (docs/code-structure.md).
import { MAP } from '../../common/scale.ts';
import { WALK_WORLDS } from '../../common/scale.ts';

/** What these functions read from the game: $, accept, api, camera, clearControls, gunSalvos, lastSelfPosition, localMotion, localPlayer, makeWalker, notify, omega, purgCamera, releaseMouse, resetMouseAim, scene, sound, spawnPos, vel. */
export function createLife(ctx) {
  async function submitDeath() {
    if (!ctx.deathPending) return;
    try {
      ctx.accept(
        await ctx.api('death', {
          id: ctx.id,
          incarnation: ctx.snap?.pilots.find((p) => p.id === ctx.id)?.incarnation,
          state: ctx.localMotion(),
        }),
      );
    } catch (e) {
      ctx.notify('Connexion au purgatoire…', 2);
    }
  }
  function respawn() {
    ctx.me.position.copy(ctx.spawnPos);
    ctx.me.quaternion.identity();
    ctx.vel.set(0, 0, -MAP.metres(25));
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
  function disposeCorpse(corpse) {
    ctx.scene.remove(corpse.g);
    ctx.sound.endFollowing(corpse.soundKey);
    corpse.g.traverse((o) => o.geometry?.dispose());
    for (const m of corpse.materials) m.dispose();
  }
  function freezeObservation(realm) {
    ctx.observationRealm = realm;
    ctx.observationCamera = (realm === 'office' ? ctx.camera : ctx.purgCamera).clone();
    ctx.observationCamera.updateMatrixWorld();
    ctx.spectating = true;
    ctx.clearControls();
    ctx.releaseMouse();
    ctx.gunSalvos.clear();
    for (const name of ['papers', 'paperBackdrop', 'bank', 'bedPanel', 'purchasePanel', 'shop'])
      ctx.$(name).classList.add('hidden');
    startDeathSequence(realm);
  }
  function deathPoint() {
    return ctx.lastSelfPosition.clone();
  }
  function startDeathSequence(realm) {
    endDeathSequence();
    const ghost = ctx.makeWalker(ctx.id, WALK_WORLDS.office);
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
    ctx.scene.add(ghost);
    ctx.deathSequence = { start: performance.now(), ghost, from, sent: false, arrived: 0 };
    ctx.$('deathFade').style.opacity = 0;
  }
  function endDeathSequence() {
    if (!ctx.deathSequence) return;
    ctx.scene.remove(ctx.deathSequence.ghost);
    ctx.deathSequence.ghost.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [o.material].flat()) m.dispose();
    });
    ctx.deathSequence = null;
    ctx.$('deathFade').style.opacity = 0;
  }
  return {
    startDeathSequence,
    endDeathSequence,
    submitDeath,
    respawn,
    deathPoint,
    disposeCorpse,
    freezeObservation,
  };
}
