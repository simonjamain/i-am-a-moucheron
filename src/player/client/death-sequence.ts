// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { ClientGame } from '../../app/client/client.ts';
import { MAP } from '../../common/scale.ts';
import * as THREE from 'three/webgpu';

/** What these functions read from the game: $, DEATH_FADE, DEATH_RISE, endDeathSequence, enterPurgatory, localPlayer. */
export function createDeathSequence(ctx: ClientGame) {
  function updateDeathSequence(deltaSeconds: any) {
    const d = ctx.deathSequence;
    if (!d) return;
    const t = (performance.now() - d.start) / 1000;
    // Rising faster and faster, fading a little, the camera following it.
    d.ghost.position.y = d.from.y + MAP.metres(1.2) * t * t;
    d.ghost.userData.animate?.(deltaSeconds, { speed: 0, falling: true, vy: 2 });
    if (ctx.spectating && ctx.observationCamera) {
      const look = new THREE.Matrix4().lookAt(
        ctx.observationCamera.position,
        d.ghost.position,
        THREE.Object3D.DEFAULT_UP,
      );
      ctx.observationCamera.quaternion.slerp(
        new THREE.Quaternion().setFromRotationMatrix(look),
        1 - Math.exp(-3 * deltaSeconds),
      );
      ctx.observationCamera.updateMatrixWorld();
    }
    let black = Math.max(0, Math.min(1, (t - ctx.DEATH_RISE) / ctx.DEATH_FADE));
    if (black >= 1 && !d.sent) {
      d.sent = true;
      ctx.enterPurgatory();
    }
    // In the purgatory (the soul is there): the fade opens on it.
    if (!ctx.spectating && ctx.localPlayer.respawnAt && ctx.soulBody) {
      d.arrived ||= performance.now();
      black = 1 - (performance.now() - d.arrived) / 1000 / ctx.DEATH_FADE;
      if (black <= 0) return ctx.endDeathSequence();
    }
    ctx.$('deathFade').style.opacity = String(Math.max(0, Math.min(1, black)));
  }
  return { updateDeathSequence };
}
