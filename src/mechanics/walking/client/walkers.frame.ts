// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
// One person on foot, whatever the world (office or purgatories): same model, size,
// facing, gait, footsteps and camera, from scale.ts WALK_WORLDS. Each wears the
// appearance its pilot picked on the home screen.
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { eulerRotation, nodeData } from '../../../engine/render/scene-nodes.ts';
import type { WalkWorld } from '../../../common/scale.ts';
import type { XYZ } from '../../../common/types.ts';
import type { Pilot } from '../../player/pilot.components.ts';
import {
  InPurgatory,
  OnDeck,
  walkerOfPlayer,
  type Arena,
  type WalkBody,
} from '../walk-arena.components.ts';
import type { GameWorld } from '../../../engine/ecs/ecs.ts';
import type { GameSound } from '../../sound/client/game-sound.sound.ts';
import { humanoidScale, walkSpeed } from '../../../common/scale.ts';
import { availableAppearance, turnToward } from '../../appearance/client/character.view.ts';
import { footstepsAudible } from '../../base/base.rules.ts';

export interface WalkersContext {
  readonly id: string;
  readonly snap: { readonly pilots?: readonly Pilot[] } | null;
  readonly sound: GameSound;
  readonly humanoid: (appearance?: unknown) => TransformNode;
  readonly clientWorld: GameWorld;
  readonly baseArena: Arena | null;
  readonly soulArena: Arena | null;
}

/** Below this ground speed (m/s), no footstep is heard. */
const STEP_MIN_SPEED = 1.1;
/** Metres between two footstep sounds. */
const STEP_STRIDE_METRES = 1.76;

export function createWalkers(ctx: WalkersContext) {
  // The pilots' appearances by id, rebuilt when the snapshot's list changes.
  let indexedPilots: readonly Pilot[] | undefined = undefined;
  let appearanceById = new Map<string, unknown>();

  // Appearance a pilot picked on the home screen, drawn once its model is loaded
  // (the default meanwhile; humanoid models swap in place when it arrives).
  function appearanceOf(pilotId: string | null) {
    const pilots = ctx.snap?.pilots;
    if (indexedPilots !== pilots) {
      indexedPilots = pilots;
      appearanceById = new Map((pilots || []).map((pilot) => [pilot.id, pilot.appearance]));
    }
    return availableAppearance(pilotId === null ? undefined : appearanceById.get(pilotId));
  }
  function wearAppearance(model: TransformNode | null | undefined, pilotId: string | null) {
    if (model) nodeData(model).setAppearance?.(appearanceOf(pilotId));
  }
  function makeWalker(entity: string, world: WalkWorld) {
    const model = ctx.humanoid(appearanceOf(entity));
    model.scaling.setAll(humanoidScale(world));
    nodeData(model).walkWorld = world;
    return model;
  }
  function walkerYaw(world: WalkWorld, face: number) {
    return world.mirrorZ ? Math.PI - face : face;
  }
  // Turns the model toward the body's facing and plays its animation; returns the
  // ground speed in m/s. `state`: { falling, parachute } (character.view.ts).
  function poseWalker(
    model: TransformNode,
    body: WalkBody,
    deltaSeconds: number,
    state: object = {},
  ) {
    const world = nodeData(model).walkWorld;
    wearAppearance(model, body.entity);
    const rotation = eulerRotation(model);
    rotation.y = turnToward(rotation.y, walkerYaw(world, body.face || 0), deltaSeconds);
    const speed = walkSpeed(world, body);
    nodeData(model).animate?.(deltaSeconds, { speed, ...state });
    return speed;
  }
  function walkerSteps(body: WalkBody, speed: number, at: XYZ, key: string, ref?: number) {
    if (footstepsAudible(body, speed, STEP_MIN_SPEED))
      ctx.sound.play('step', at, {
        key,
        cooldown: Math.max(0.18, STEP_STRIDE_METRES / speed),
        ref,
      });
  }

  /** This player's body on the office deck. */
  function selfBase() {
    return ctx.baseArena ? walkerOfPlayer(ctx.clientWorld, OnDeck, ctx.id) : undefined;
  }
  /** This player's soul in the purgatory. */
  function selfSoul() {
    return ctx.soulArena ? walkerOfPlayer(ctx.clientWorld, InPurgatory, ctx.id) : undefined;
  }
  return { wearAppearance, makeWalker, walkerYaw, poseWalker, walkerSteps, selfBase, selfSoul };
}
