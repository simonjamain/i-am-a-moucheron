// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { WalkBody } from '../walk-arena.ts';
import type { Boarding } from '../../vehicles/client/boarding.ts';
import type { Arena } from '../walk-arena.ts';
import type { RoomAction } from '../../engine/net/room-command.ts';
import { OnDeck, walkersOf } from '../walk-arena.ts';
import type { GameWorld } from '../../engine/ecs/ecs.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { WalkWorld } from '../../common/scale.ts';
import type { XYZ } from '../../common/types.ts';
import type { WalkerWorld } from '../../engine/physics/walker-world.ts';
import type { GameSound } from '../../sound/client/game-sound.ts';
import type { LocalPlayer } from '../../player/local-player.ts';
import type { Untyped } from '../../common/types.ts';
import { ACTOR_UNIT } from '../../common/scale.ts';
import { MAP } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../layout.ts';
import * as THREE from 'three/webgpu';
import { WALK_WORLDS } from '../../common/scale.ts';
import { advanceBase } from '../base.ts';
import { baseWorld } from '../base.ts';
import { skyPassage } from '../sky-passage.ts';
import { stepWalker } from '../sortie.ts';
import { pilotOf } from '../../player/pilot.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface BaseWorldContext {
  readonly clientWorld: GameWorld;
  readonly action: RoomAction;
  baseArena: Arena | null;
  baseAudioSeq: number;
  readonly baseIntent: () => {
    x: number;
    z: number;
  };
  readonly basePeople: Map<any, any>;
  readonly camera: THREE.PerspectiveCamera;
  clockOffset: number;
  readonly groundCamera: Boarding['groundCamera'];
  id: string;
  readonly localPlayer: LocalPlayer;
  readonly makeWalker: (entity: string, world: WalkWorld) => THREE.Group<THREE.Object3DEventMap>;
  readonly mat: (color: THREE.ColorRepresentation) => THREE.MeshStandardMaterial;
  readonly notify: (message: string, seconds?: number) => void;
  readonly poseWalker: (
    model: Untyped,
    body: Untyped,
    deltaSeconds: number,
    state?: Untyped,
  ) => number;
  readonly remoteBodies: (arena: Untyped, scene: 'base' | 'soul') => void;
  readonly renderPaper: () => void;
  readonly scene: THREE.Scene<THREE.Object3DEventMap>;
  readonly selfBase: () => WalkBody | undefined;
  shotSequence: number;
  snap: RoomSnapshot | null;
  readonly sound: GameSound;
  readonly updateAimedPost: () => void;
  readonly walkerSteps: (body: Untyped, speed: number, at: XYZ, key: string, ref?: number) => void;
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
          const p = baseWorld(event);
          ctx.sound.play('stamp', { ...p, y: p.y + 1.3 }, { ref: 8 });
        }
      }
    const body = ctx.selfBase();
    if (
      ctx.localPlayer.onFoot &&
      !ctx.localPlayer.respawnAt &&
      body &&
      ctx.localPlayer.turret < 0
    ) {
      body.input = ctx.baseIntent();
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
      // above the base (src/office/sky-passage.ts).
      const w = baseWorld(body),
        fall = { x: w.x, y: body.y, z: w.z };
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
      let g = ctx.basePeople.get(body.entity);
      if (!g) {
        g = ctx.makeWalker(body.entity!, WALK_WORLDS.office);
        ctx.scene.add(g);
        ctx.basePeople.set(body.entity, g);
        const w = baseWorld(body);
        g.position.set(w.x, w.y, w.z);
        g.rotation.y = ctx.walkerYaw(WALK_WORLDS.office, body.face);
      }
      const w = baseWorld(body);
      g.position.lerp(new THREE.Vector3(w.x, w.y, w.z), 1 - Math.exp(-20 * deltaSeconds));
      // Our own body is simulated every frame: its height is not eased, so a jump keeps its apex.
      if (body.entity === ctx.id) g.position.y = w.y;
      if (!g.userData.chute) {
        const chute = new THREE.Group();
        const canopy = new THREE.Mesh(
          new THREE.SphereGeometry(1.6, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
          ctx.mat('#eee6bb'),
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
        g.add(chute);
        g.userData.chute = chute;
      }
      g.userData.chute.visible = !!body.parachute;
      // The facing snaps to the input; the model turns toward it smoothly.
      const speed = ctx.poseWalker(g, body, deltaSeconds, {
        falling: body.grounded === false,
        parachute: !!body.parachute,
        vy: (body.vy || 0) / MAP.ratio,
      });
      if (!ctx.localPlayer.respawnAt)
        ctx.walkerSteps(body, speed, w, 'base-step:' + body.entity, 7);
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
      const g = ctx.basePeople.get(ctx.id),
        w = g?.position || baseWorld(body);
      ctx.groundCamera(ctx.camera, w, deltaSeconds);
      ctx.renderPaper();
    }
    ctx.updateAimedPost();
  }
  return { updateBaseWorld };
}

/** The functions this module gives the game. */
export type BaseWorld = ReturnType<typeof createBaseWorld>;
