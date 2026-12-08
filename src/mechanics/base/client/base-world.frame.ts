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
import * as THREE from 'three/webgpu';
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
  readonly basePeople: Map<string, THREE.Object3D>;
  readonly camera: THREE.PerspectiveCamera;
  clockOffset: number;
  readonly groundCamera: Boarding['groundCamera'];
  id: string;
  readonly localPlayer: LocalPlayer;
  readonly makeWalker: (entity: string, world: WalkWorld) => THREE.Group<THREE.Object3DEventMap>;
  readonly material: (color: THREE.ColorRepresentation) => THREE.MeshStandardMaterial;
  readonly notify: (message: string, seconds?: number) => void;
  readonly poseWalker: (
    model: THREE.Object3D,
    body: WalkBody,
    deltaSeconds: number,
    state?: object,
  ) => number;
  readonly remoteBodies: (arena: Arena, scene: 'base' | 'soul') => void;
  readonly renderPaper: () => void;
  readonly scene: THREE.Scene<THREE.Object3DEventMap>;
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
        ctx.scene.add(model);
        ctx.basePeople.set(body.entity!, model);
        const worldPosition = baseWorld(body);
        model.position.set(worldPosition.x, worldPosition.y, worldPosition.z);
        model.rotation.y = ctx.walkerYaw(WALK_WORLDS.office, body.face);
      }
      const bodyPosition = baseWorld(body);
      model.position.lerp(
        new THREE.Vector3(bodyPosition.x, bodyPosition.y, bodyPosition.z),
        1 - Math.exp(-20 * deltaSeconds),
      );
      // Our own body is simulated every frame: its height is not eased, so a jump keeps its apex.
      if (body.entity === ctx.id) model.position.y = bodyPosition.y;
      if (!model.userData.chute) {
        const chute = new THREE.Group();
        const canopy = new THREE.Mesh(
          new THREE.SphereGeometry(1.6, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
          ctx.material('#eee6bb'),
        );
        canopy.position.y = 4;
        chute.add(canopy);
        for (const x of [-1, 1])
          for (const z of [-1, 1]) {
            const rope = new THREE.Line(
              new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(x, 4, z),
                new THREE.Vector3(x * 0.3, 1.6, z * 0.2),
              ]),
              new THREE.LineBasicMaterial({ color: '#eee9cb' }),
            );
            chute.add(rope);
          }
        model.add(chute);
        model.userData.chute = chute;
      }
      model.userData.chute.visible = !!body.parachute;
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
        ctx.scene.remove(basePerson);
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
