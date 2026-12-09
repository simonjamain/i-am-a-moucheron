// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { LocalPlayer } from '../local-player.components.ts';
import { MAP } from '../../../common/scale.ts';
import { Quaternion, type Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { nodeData } from '../../../engine/render/scene-nodes.ts';
import { lookRotation } from '../../../engine/orientation.ts';

const DEATH_RISE = 2.6, // seconds of rising
  DEATH_FADE = 0.7; // seconds of each fade

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface DeathSequenceContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  deathSequence: {
    start: number;
    ghost: TransformNode;
    from: Vector3;
    sent: boolean;
    arrived: number;
  } | null;
  readonly endDeathSequence: () => void;
  readonly enterPurgatory: () => Promise<void>;
  readonly localPlayer: LocalPlayer;
  observationCamera: TargetCamera | null;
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
    nodeData(sequence.ghost).animate?.(deltaSeconds, { speed: 0, falling: true, vy: 2 });
    if (ctx.spectating && ctx.observationCamera) {
      const rotation = (ctx.observationCamera.rotationQuaternion ??= new Quaternion());
      Quaternion.SlerpToRef(
        rotation,
        lookRotation(sequence.ghost.position.subtract(ctx.observationCamera.position)),
        1 - Math.exp(-3 * deltaSeconds),
        rotation,
      );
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
