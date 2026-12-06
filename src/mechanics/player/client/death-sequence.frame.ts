// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { LocalPlayer } from '../local-player.components.ts';
import { MAP } from '../../../common/scale.ts';
import * as THREE from 'three/webgpu';

const DEATH_RISE = 2.6, // seconds of rising
  DEATH_FADE = 0.7; // seconds of each fade

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface DeathSequenceContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  deathSequence: {
    start: number;
    ghost: THREE.Object3D;
    from: THREE.Vector3;
    sent: boolean;
    arrived: number;
  } | null;
  readonly endDeathSequence: () => void;
  readonly enterPurgatory: () => Promise<void>;
  readonly localPlayer: LocalPlayer;
  observationCamera: THREE.PerspectiveCamera | null;
  soulBody: { x: number; z: number; vx: number; vz: number; face: number } | null;
  spectating: boolean;
}

export function createDeathSequence(ctx: DeathSequenceContext) {
  function updateDeathSequence(deltaSeconds: number) {
    const sequence = ctx.deathSequence;
    if (!sequence) return;
    const elapsedSeconds = (performance.now() - sequence.start) / 1000;
    // Rising faster and faster, fading a little, the camera following it.
    sequence.ghost.position.y = sequence.from.y + MAP.metres(1.2) * elapsedSeconds * elapsedSeconds;
    sequence.ghost.userData.animate?.(deltaSeconds, { speed: 0, falling: true, vy: 2 });
    if (ctx.spectating && ctx.observationCamera) {
      const look = new THREE.Matrix4().lookAt(
        ctx.observationCamera.position,
        sequence.ghost.position,
        THREE.Object3D.DEFAULT_UP,
      );
      ctx.observationCamera.quaternion.slerp(
        new THREE.Quaternion().setFromRotationMatrix(look),
        1 - Math.exp(-3 * deltaSeconds),
      );
      ctx.observationCamera.updateMatrixWorld();
    }
    let black = Math.max(0, Math.min(1, (elapsedSeconds - DEATH_RISE) / DEATH_FADE));
    if (black >= 1 && !sequence.sent) {
      sequence.sent = true;
      ctx.enterPurgatory();
    }
    // In the purgatory (the soul is there): the fade opens on it.
    if (!ctx.spectating && ctx.localPlayer.respawnAt && ctx.soulBody) {
      sequence.arrived ||= performance.now();
      black = 1 - (performance.now() - sequence.arrived) / 1000 / DEATH_FADE;
      if (black <= 0) return ctx.endDeathSequence();
    }
    ctx.$('deathFade').style.opacity = String(Math.max(0, Math.min(1, black)));
  }
  return { updateDeathSequence };
}

/** The functions this module gives the game. */
export type DeathSequence = ReturnType<typeof createDeathSequence>;
