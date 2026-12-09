// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { WalkBody } from '../../walking/walk-arena.components.ts';
import type { Boarding } from '../../seating/client/boarding.frame.ts';
import type { Arena } from '../../walking/walk-arena.components.ts';
import type { RoomAction } from '../../../engine/net/room-command.ts';
import { OnDeck, walkersOf } from '../../walking/walk-arena.components.ts';
import type { GameWorld } from '../../../engine/ecs/ecs.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { WalkWorld } from '../../../common/scale.ts';
import type { XYZ } from '../../../common/types.ts';
import type { WalkerWorld } from '../../../engine/physics/walker-world.ts';
import type { GameSound } from '../../sound/client/game-sound.sound.ts';
import type { LocalPlayer } from '../../player/local-player.components.ts';
import { ACTOR_UNIT } from '../../../common/scale.ts';
import { MAP } from '../../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../../world/office/office-layout.rules.ts';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { Material } from '@babylonjs/core/Materials/material.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { disposeModel, eulerRotation, nodeData } from '../../../engine/render/scene-nodes.ts';
import { makeParachute } from '../../walking/client/parachute.view.ts';
import { WALK_WORLDS } from '../../../common/scale.ts';
import { advanceBase } from '../base.rules.ts';
import { baseWorld } from '../base.rules.ts';
import { skyPassage } from '../sky-passage.rules.ts';
import { stepWalker } from '../sortie.rules.ts';
import { pilotOf } from '../../player/pilot.components.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface BaseWorldContext {
  readonly clientWorld: GameWorld;
  readonly action: RoomAction;
  baseArena: Arena | null;
  baseAudioSeq: number;
  readonly soulIntent: () => { x: number; z: number };
  readonly basePeople: Map<string, TransformNode>;
  readonly camera: TargetCamera;
  clockOffset: number;
  readonly groundCamera: Boarding['groundCamera'];
  id: string;
  readonly localPlayer: LocalPlayer;
  readonly makeWalker: (entity: string, world: WalkWorld) => TransformNode;
  readonly material: (color: string) => Material;
  readonly notify: (message: string, seconds?: number) => void;
  readonly poseWalker: (
    model: TransformNode,
    body: WalkBody,
    deltaSeconds: number,
    state?: object,
  ) => number;
  readonly remoteBodies: (arena: Arena, scene: 'base' | 'soul') => void;
  readonly renderPaper: () => void;
  readonly selfBase: () => WalkBody | undefined;
  shotSequence: number;
  snap: RoomSnapshot | null;
  readonly sound: GameSound;
  readonly updateAimedPost: () => void;
  readonly walkerSteps: (body: WalkBody, speed: number, at: XYZ, key: string, ref?: number) => void;
  readonly walkerYaw: (world: WalkWorld, face: number) => number;
  readonly walkers: () => WalkerWorld;
}

export function createBaseWorld(ctx: BaseWorldContext) {
  function updateBaseWorld(deltaSeconds: number, now: number) {
    if (!ctx.baseArena || !ctx.snap) return;
    for (const event of ctx.snap.base?.events || [])
      if (event.id > ctx.baseAudioSeq) {
        ctx.baseAudioSeq = event.id;
        if (
          !ctx.localPlayer.respawnAt &&
          event.origin !== ctx.id &&
          Date.now() + ctx.clockOffset - event.at < 1000
        ) {
          const position = baseWorld(event);
          ctx.sound.play('stamp', { ...position, y: position.y + 1.3 }, { ref: 8 });
        }
      }
    const body = ctx.selfBase();
    if (
      ctx.localPlayer.onFoot &&
      !ctx.localPlayer.respawnAt &&
      body &&
      ctx.localPlayer.turret < 0
    ) {
      // Same keys as a soul's, mapped back to deck coordinates.
      const intent = ctx.soulIntent();
      body.input = { x: intent.x, z: -intent.z };
      body.inputAt = ctx.baseArena.time;
    }
    ctx.remoteBodies(ctx.baseArena, 'base');
    advanceBase(ctx.clientWorld, ctx.baseArena, ctx.baseArena.time + deltaSeconds * 1000, ctx.id);
    if (
      body &&
      ctx.localPlayer.onFoot &&
      !ctx.localPlayer.respawnAt &&
      ctx.localPlayer.turret < 0
    ) {
      const fromY = body.y;
      const impact = stepWalker(body, deltaSeconds, ctx.walkers());
      // Off the edge of Saint Pierre's cloud: the fall leads back into the office,
      // above the base (src/mechanics/base/sky-passage.rules.ts).
      const worldPosition = baseWorld(body),
        fall = { x: worldPosition.x, y: body.y, z: worldPosition.z };
      if (
        skyPassage(fromY, fall, null, OFFICE_LAYOUT.bounds, {
          x: OFFICE_LAYOUT.base.originX,
          z: OFFICE_LAYOUT.base.originZ,
        }).moved
      ) {
        body.x = (fall.x - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT;
        body.z = (OFFICE_LAYOUT.base.originZ - fall.z) / ACTOR_UNIT;
        body.y = fall.y;
        ctx.notify('Chute du nuage · Espace : parachute', 3);
      }
      if (impact?.damage)
        ctx.action('fall-impact', {
          speed: impact.speed,
          shot: ctx.id + ':fall:' + ++ctx.shotSequence,
          incarnation: pilotOf(ctx.snap, ctx.id)?.incarnation,
        });
    }
    const active = new Set();
    for (const body of walkersOf(ctx.clientWorld, OnDeck)) {
      if (body.gone || (body.entity === ctx.id && ctx.localPlayer.turret >= 0)) continue;
      active.add(body.entity);
      let model = ctx.basePeople.get(body.entity!);
      if (!model) {
        model = ctx.makeWalker(body.entity!, WALK_WORLDS.office);
        ctx.basePeople.set(body.entity!, model);
        const worldPosition = baseWorld(body);
        model.position.set(worldPosition.x, worldPosition.y, worldPosition.z);
        eulerRotation(model).y = ctx.walkerYaw(WALK_WORLDS.office, body.face);
      }
      const bodyPosition = baseWorld(body);
      Vector3.LerpToRef(
        model.position,
        new Vector3(bodyPosition.x, bodyPosition.y, bodyPosition.z),
        1 - Math.exp(-20 * deltaSeconds),
        model.position,
      );
      // Our own body is simulated every frame: its height is not eased, so a jump keeps its apex.
      if (body.entity === ctx.id) model.position.y = bodyPosition.y;
      const parts = nodeData(model);
      parts.chute ??= makeParachute(model.getScene(), ctx.material, model);
      (parts.chute as TransformNode).setEnabled(!!body.parachute);
      // The facing snaps to the input; the model turns toward it smoothly.
      const speed = ctx.poseWalker(model, body, deltaSeconds, {
        falling: body.grounded === false,
        parachute: !!body.parachute,
        vy: (body.vy || 0) / MAP.ratio,
      });
      if (!ctx.localPlayer.respawnAt)
        ctx.walkerSteps(body, speed, bodyPosition, 'base-step:' + body.entity, 7);
    }
    for (const [id, basePerson] of ctx.basePeople)
      if (!active.has(id)) {
        disposeModel(basePerson);
        ctx.basePeople.delete(id);
      }
    if (
      ctx.localPlayer.onFoot &&
      !ctx.localPlayer.respawnAt &&
      body &&
      !ctx.localPlayer.vehicle &&
      ctx.localPlayer.turret < 0
    ) {
      const model = ctx.basePeople.get(ctx.id),
        worldPosition = model?.position || baseWorld(body);
      ctx.groundCamera(ctx.camera, worldPosition, deltaSeconds);
      ctx.renderPaper();
    }
    ctx.updateAimedPost();
  }
  return { updateBaseWorld };
}

/** The functions this module gives the game. */
export type BaseWorld = ReturnType<typeof createBaseWorld>;
