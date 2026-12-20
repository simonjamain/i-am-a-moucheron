// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { Havok } from '../../../engine/physics/havok.ts';
import type { Boarding } from '../../seating/client/boarding.frame.ts';
import type { Arena } from '../../walking/walk-arena.components.ts';
import type { RoomAction, RoomApi } from '../../../engine/net/room-command.ts';
import { InPurgatory, walkersOf, type WalkBody } from '../../walking/walk-arena.components.ts';
import type { GameWorld } from '../../../engine/ecs/ecs.ts';
import type { PurgatoryScene } from '../../../world/purgatory/client/purgatory-scene.view.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { XYZ } from '../../../common/types.ts';
import { InsectStatus } from '../../insect-hits/insect-status.view.ts';
import type { WalkerWorld } from '../../../engine/physics/walker-world.ts';
import type { GameSound } from '../../sound/client/game-sound.sound.ts';
import type { FleetView } from '../../vehicle/client/fleet.view.ts';
import { makeSoulView, type SoulFrame } from './souls.view.ts';
import type { LocalPlayer } from '../../player/local-player.components.ts';
import type { ArenaEvent } from '../../walking/walk-arena.components.ts';
import { ENEMY_TYPES } from '../../waves/waves.rules.ts';
import { MAP } from '../../../common/scale.ts';
import { isKeyOf } from '../../../engine/net/received.ts';
import { PURGATORY_FRAME } from '../../walking/arena-frame.rules.ts';
import { PostHighlight } from '../../seating/post-highlight.view.ts';
import { QUEUE_SPACING, STAFF_HP, STAFF_ROLES, type StaffRole } from '../purgatory-queue.rules.ts';
import { SkyTargets, type SkyTarget } from '../../projectile/sky-targets.rules.ts';
import type { InsectId } from '../../insect-hits/insect-hitboxes.rules.ts';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { createViewCamera } from '../../../engine/render/renderer.ts';
import { nearestRayMeshHit } from '../../../engine/render/mesh-ray.ts';
import {
  eulerRotation,
  nodeData,
  rayFromCamera,
  worldBounds,
  worldPosition,
} from '../../../engine/render/scene-nodes.ts';
import { VEHICLES } from '../../../catalog/vehicles.ts';
import { seatsOf } from '../../seating/seat-posts.rules.ts';
import { WALK_WORLDS, type WalkWorld } from '../../../common/scale.ts';
import { arenaWorld } from '../../walking/arena-frame.rules.ts';
import { clipboardWindow, nearVipGuard } from '../purgatory-queue.rules.ts';
import { advancePurgatory } from '../purgatory-queue.rules.ts';
import { deskOccupant } from '../purgatory-queue.rules.ts';
import { inSky } from '../../base/sky-passage.rules.ts';
import { isStaff } from '../purgatory-queue.rules.ts';
import { jumpWalker } from '../../walking/walker-fall.rules.ts';
import { saintWindowX } from '../purgatory-queue.rules.ts';
import { stepWalker } from '../../base/sortie.rules.ts';
import { walkSpeed } from '../../../common/scale.ts';
import { pilotOf } from '../../player/pilot.components.ts';
import type { InsectModels } from '../../../catalog/client/insect-models.ts';

// The queue's places that are animated (arena units from the desk): the rest stand still.
const ANIMATED_QUEUE = 48 * QUEUE_SPACING;

/** Something a soul can use in the purgatory: the guard, a clipboard, an aircraft in the sky. */
export interface PurgatoryPost {
  object: TransformNode;
  usable: (body: WalkBody) => boolean;
  use: () => boolean;
  highlight?: PostHighlight;
}

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface PurgatoryFrameContext {
  readonly clientWorld: GameWorld;
  readonly selfSoul: () => WalkBody | undefined;
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly accept: (reply: unknown, force?: boolean) => void;
  readonly action: RoomAction;
  aimMouse: [number, number] | null;
  aimedPurgatory: PurgatoryPost | null;
  readonly api: RoomApi;
  readonly camera: TargetCamera;
  readonly canvas: HTMLElement;
  clockOffset: number;
  deathSequence: {
    start: number;
    ghost: TransformNode;
    from: Vector3;
    sent: boolean;
    arrived: number;
  } | null;
  enteringPurgatory: boolean;
  // Combat
  readonly fleet: FleetView;
  frameIndex: number;
  readonly groundActive: () => boolean;
  readonly groundCamera: Boarding['groundCamera'];
  readonly groundView: {
    yaw: number;
    pitch: number;
    distance: number;
    scene: string;
    pointer: number | null;
    x: number;
    y: number;
  };
  id: string;
  readonly insect: InsectModels['insect'];
  readonly keys: Record<string, boolean>;
  readonly localPlayer: LocalPlayer;
  readonly notify: (message: string, seconds?: number) => void;
  observationCamera: TargetCamera | null;
  paperSuppressed: boolean;
  readonly poseWalker: (
    model: TransformNode,
    body: WalkBody,
    deltaSeconds: number,
    state?: object,
  ) => number;
  readonly purgatory: PurgatoryScene;
  readonly makeWalker: (entity: string, world: WalkWorld) => TransformNode;
  readonly sheetOpen: (kind: string) => boolean;
  readonly openVipPass: () => boolean;
  readonly vipUI: { readonly opened: boolean };
  havok: Havok | null;
  readonly remoteBodies: (arena: Arena, scene: 'base' | 'soul') => void;
  readonly renderPaper: () => void;
  skyTargets: SkyTargets | null;
  skyTargetsFrame: number;
  skyView: boolean;
  // Input
  snap: RoomSnapshot | null;
  soulArena: Arena | null;
  soulBody: { x: number; z: number; vx: number; vz: number; face: number } | null;
  soulEventSeen: number;
  readonly sound: GameSound;
  spectating: boolean;
  readonly walkerSteps: (body: WalkBody, speed: number, at: XYZ, key: string, ref?: number) => void;
  readonly walkers: () => WalkerWorld;
}

export function createPurgatoryFrame(ctx: PurgatoryFrameContext) {
  // Saint Pierre's cloud lies in the office's world (src/mechanics/walking/arena-frame.rules.ts):
  // same camera range.
  const purgCamera = createViewCamera(ctx.purgatory.place.getScene(), 'purgatoire-camera');
  /** World position of a point of the purgatory arena, `up` local units above its floor. */
  const purgWorld = (point: { x: number; z: number }, up = 0) =>
    arenaWorld(PURGATORY_FRAME, {
      x: point.x,
      z: point.z,
      y: PURGATORY_FRAME.originY + up * PURGATORY_FRAME.unit,
    });
  // The queue's souls as entities of the client's world (souls.view.ts).
  const souls = makeSoulView(ctx.clientWorld, {
    place: ctx.purgatory.place,
    person: (entity) => ctx.makeWalker(entity, WALK_WORLDS.purgatory),
    insect: soulInsect,
  });
  const soulStatus = new InsectStatus(ctx.purgatory.place.getScene(), {
    scale: PURGATORY_FRAME.unit,
    parent: ctx.purgatory.place,
  });
  // The purgatory's posts are used like the office's (docs/purgatory-scene.md): the guard
  // (within his reach, without a pass) and the clipboard of the window where Saint Pierre
  // serves us. Under the crosshair (or the free cursor), the usable one is outlined in signal
  // blue; a click uses it. Nothing else is ever outlined.
  const purgatoryPosts: PurgatoryPost[] = [
    {
      object: ctx.purgatory.guard,
      usable: (body) => !body.vip && nearVipGuard(body) && !ctx.vipUI.opened,
      use: () => ctx.openVipPass(),
    },
    ...(['desk', 'vip'] as const).map((window) => ({
      object: ctx.purgatory.clipboards[window],
      usable: (body: WalkBody) =>
        !ctx.sheetOpen('papers') &&
        !!ctx.soulArena &&
        clipboardWindow(ctx.clientWorld, ctx.soulArena, body) === window,
      use: openPurgatoryPapers,
    })),
  ];
  /** This player's soul, while dead and not watching. */
  function vipSelf() {
    if (!ctx.localPlayer.respawnAt || ctx.spectating) return null;
    return ctx.selfSoul() || null;
  }
  // Saint Pierre's and the guard's health bars, while hurt or fighting.
  function staffStatus(view: Camera, now: number, keep: Set<InsectId>) {
    for (const role of STAFF_ROLES) {
      const anchor = role === 'saint' ? ctx.purgatory.saint : ctx.purgatory.guard;
      const soul = walkersOf(ctx.clientWorld, InPurgatory).find(
        (body) => !body.gone && body.enemyType === role,
      );
      const staff = ctx.snap?.staff?.[role];
      if (soul) {
        soulStatus.update(soul.id, anchor, soul.health, STAFF_HP, view, now / 1000);
        keep.add(soul.id);
      } else if (staff && !staff.down && staff.hp < STAFF_HP) {
        soulStatus.update('staff:' + role, anchor, staff.hp, STAFF_HP, view, now / 1000);
        keep.add('staff:' + role);
      }
    }
  }
  // An aircraft standing in Saint Pierre's sky (on the cloud), with a free seat and
  // within reach: a soul climbs aboard and lives again (docs/purgatory-sky.md).
  const boardingPosts = new Map<string, PurgatoryPost>();
  function soulIntent() {
    if (!ctx.groundActive() || ctx.spectating) return { x: 0, z: 0 };
    let x =
        Number(!!(ctx.keys.ArrowRight || ctx.keys.KeyD)) -
        Number(!!(ctx.keys.ArrowLeft || ctx.keys.KeyA || ctx.keys.KeyQ)),
      z =
        Number(!!(ctx.keys.ArrowDown || ctx.keys.KeyS)) -
        Number(!!(ctx.keys.ArrowUp || ctx.keys.KeyW || ctx.keys.KeyZ));
    const length = Math.max(1, Math.hypot(x, z)),
      cosine = Math.cos(ctx.groundView.yaw),
      sine = Math.sin(ctx.groundView.yaw);
    return {
      x: (x * cosine + z * sine) / length,
      z: (z * cosine - x * sine) / length,
    };
  }
  function renderPurgatory() {
    const dead = !!ctx.localPlayer.respawnAt && !ctx.spectating;
    if (dead || ctx.localPlayer.onFoot) ctx.$('crosshair').classList.remove('hidden');
    document
      .querySelector('.bottomkeys')!
      .classList.toggle('hidden', dead || ctx.localPlayer.onFoot);
    for (const x of ['crosshair', 'flight', 'radar'])
      ctx
        .$(x)
        .classList.toggle(
          'hidden',
          ctx.spectating ||
            (x === 'crosshair'
              ? false
              : dead ||
                (x !== 'radar' &&
                  ctx.localPlayer.onFoot &&
                  ctx.localPlayer.turret < 0 &&
                  !ctx.localPlayer.vehicle)),
        );
    if (
      ctx.localPlayer.turret >= 0 ||
      (ctx.localPlayer.vehicle && ctx.localPlayer.seat !== 'pilot')
    )
      ctx.$('flight').classList.add('hidden');
    for (const x of ['phaseBox', 'actions', 'players'])
      ctx.$(x).classList.toggle('hidden', dead || (ctx.localPlayer.onFoot && x === 'actions'));
    if (!dead) {
      soulStatus.clear();
      ctx.soulBody = null;
      ctx.renderPaper();
      return;
    }
    const queue = ctx.snap?.souls || [],
      place = queue.findIndex((soul) => soul.entity === ctx.id && soul.kind === 'player'),
      self = queue[place];
    if (self && !ctx.soulBody) {
      const position = self.body || soulSlot(place);
      ctx.soulBody = {
        x: position.x,
        z: position.z,
        vx: position.vx || 0,
        vz: position.vz || 0,
        face: position.face ?? Math.PI,
      };
    }
    ctx.renderPaper();
  }
  function openPurgatoryPapers() {
    ctx.paperSuppressed = false;
    ctx.renderPaper();
    return true;
  }
  function soulBoardingPosts(body: WalkBody) {
    const { x, y, z } = purgWorld(body),
      at = new Vector3(x, y, z);
    const posts: PurgatoryPost[] = [];
    for (const vehicle of ctx.snap?.vehicles || []) {
      const model = ctx.fleet.modelOf(vehicle.id);
      if (!model?.isEnabled() || !(vehicle.state.hp > 0) || !inSky(vehicle.state.p?.[1] ?? 0))
        continue;
      const taken = new Set(vehicle.seats.map((seat) => seat.seat));
      if (!seatsOf(VEHICLES[vehicle.type].seating).some((seat) => !taken.has(seat))) continue;
      if (Vector3.Distance(at, Vector3.FromArray(vehicle.state.p)) > MAP.metres(8)) continue;
      let post = boardingPosts.get(vehicle.id);
      if (!post || post.object !== model) {
        post = {
          object: model,
          usable: () => true,
          use: () => {
            ctx.action('soul-board', { vehicle: vehicle.id });
            return true;
          },
        };
        boardingPosts.set(vehicle.id, post);
      }
      posts.push(post);
    }
    return posts;
  }
  function updateAimedPurgatory() {
    const body = vipSelf();
    let next: PurgatoryPost | null = null;
    const usable = body
      ? [...purgatoryPosts.filter((post) => post.usable(body)), ...soulBoardingPosts(body)]
      : [];
    if (usable.length) {
      const free = document.pointerLockElement !== ctx.canvas && ctx.aimMouse;
      // The canvas is measured (a layout read) only for a free cursor; a locked one aims at the centre.
      const rect = free ? ctx.canvas.getBoundingClientRect() : null;
      const ray = rayFromCamera(
        free && rect ? ((free[0] - rect.left) / rect.width) * 2 - 1 : 0,
        free && rect ? 1 - ((free[1] - rect.top) / rect.height) * 2 : 0,
        purgCamera,
      );
      const hit = nearestRayMeshHit(
        ray.origin,
        ray.direction,
        Infinity,
        usable.flatMap((post) => post.object.getChildMeshes(false)),
      );
      next =
        (hit &&
          usable.find(
            (post) => hit.mesh === post.object || hit.mesh.isDescendantOf(post.object),
          )) ||
        null;
    }
    if (next !== ctx.aimedPurgatory) {
      ctx.aimedPurgatory?.highlight?.hide();
      if (next) {
        next.highlight ??= new PostHighlight(next.object, {
          seats: [],
          local: [0, 0, 0],
          radius: 0,
          outline: { meshes: [] },
        });
        next.highlight.show();
      }
    }
    ctx.aimedPurgatory = next;
  }
  function soulSlot(place: number) {
    return { x: place % 2 ? 1.1 : -1.1, z: 3 + Math.floor(place / 2) * 2.8 };
  }
  function soulImpact(event: ArenaEvent) {
    if (event.kind === 'stamp') ctx.sound.play('stamp', purgWorld(event, 1.2), { ref: 7 });
  }
  // The soul jumps and walks exactly like the office walker (src/mechanics/base/sortie.rules.ts stepWalker).
  /** What the souls' systems read (src/mechanics/purgatory-queue/client/souls.view.ts). */
  function soulFrame(now: number, camera: Camera): SoulFrame {
    return {
      now,
      camera,
      place: (body, lift) => purgWorld(body, lift),
      floorY: PURGATORY_FRAME.originY,
      hoverY: ctx.purgatory.hover,
      unit: PURGATORY_FRAME.unit,
      animatedDepth: ANIMATED_QUEUE,
      poseWalker: ctx.poseWalker,
      walkerSteps: (body, speed, at, key) => ctx.walkerSteps(body, speed, at, key, 6),
      insectSpeed: (body) => walkSpeed(WALK_WORLDS.purgatory, body),
      mapRatio: MAP.ratio,
      soulStatus: soulStatus,
    };
  }
  function jumpPurgatory() {
    const self = ctx.selfSoul();
    return !!self && jumpWalker(self);
  }
  function physicalPurgatory(deltaSeconds: number, now: number) {
    if (!ctx.soulArena || !ctx.snap) return;
    const self = ctx.selfSoul();
    if (!self) return;
    self.input = soulIntent();
    self.inputAt = ctx.soulArena.time;
    ctx.remoteBodies(ctx.soulArena, 'soul');
    advancePurgatory(
      ctx.clientWorld,
      ctx.soulArena,
      ctx.soulArena.time + deltaSeconds * 1000,
      ctx.id,
    );
    stepWalker(self, deltaSeconds, ctx.walkers(), PURGATORY_FRAME);

    ctx.soulBody = { x: self.x, z: self.z, vx: self.vx, vz: self.vz, face: self.face };
    for (const event of ctx.snap.arena?.events || [])
      if (event.id > ctx.soulEventSeen) {
        ctx.soulEventSeen = event.id;
        if (event.origin !== ctx.id && Date.now() + ctx.clockOffset - event.at < 1000)
          soulImpact(event);
      }
    // Saint Pierre walks behind the counter to the window he serves.
    const served = deskOccupant(ctx.clientWorld, ctx.soulArena);
    ctx.purgatory.update(deltaSeconds, now, {
      saintX: saintWindowX(served),
      vip: self.vip,
      servedAt: served ? { x: served.x, z: served.z } : null,
      stamping: served?.kind === 'enemy' && served.served > 0,
      ...staffSouls(),
    });
    souls.update(
      (body) => !body.gone && !isStaff(body.enemyType),
      ctx.id,
      'inside',
      deltaSeconds,
      soulFrame(now, purgCamera),
    );
    const statusKeep = new Set<InsectId>(
      walkersOf(ctx.clientWorld, InPurgatory)
        .filter((body) => body.kind === 'enemy' && !body.gone)
        .map((body) => body.id),
    );
    staffStatus(purgCamera, now, statusKeep);
    soulStatus.keep(statusKeep);
    const rendered =
      souls.models.get(self.id)?.position ||
      new Vector3(purgWorld(self).x, purgWorld(self).y, purgWorld(self).z);
    ctx.groundCamera(purgCamera, rendered, deltaSeconds, true);
    renderPurgatory();
  }
  // Targets of shots in Saint Pierre's sky (docs/purgatory-sky.md), drawn only there.
  function purgatoryTargets(): SkyTarget[] {
    if (!ctx.skyView || !ctx.soulArena) return [];
    const unit = PURGATORY_FRAME.unit,
      out: SkyTarget[] = [],
      bodies = walkersOf(ctx.clientWorld, InPurgatory);
    for (const body of bodies) {
      if (body.gone || body.kind !== 'enemy' || isStaff(body.enemyType)) continue;
      const model = souls.models.get(body.id);
      const centre = model
        ? model.position
        : new Vector3(purgWorld(body).x, ctx.purgatory.hover, purgWorld(body).z);
      out.push({
        kind: 'soul',
        key: body.id,
        center: centre.asArray(),
        radius: 0.8 * unit,
        staff: false,
      });
    }
    for (const role of STAFF_ROLES) {
      const soul = bodies.find((body) => !body.gone && body.enemyType === role);
      if (!soul && ctx.snap?.staff?.[role]?.down) continue;
      const centre = worldPosition(
        role === 'saint' ? ctx.purgatory.saint : ctx.purgatory.guard,
      ).addInPlaceFromFloats(0, 1.3 * unit, 0);
      out.push(
        soul
          ? {
              kind: 'soul',
              key: soul.id,
              center: centre.asArray(),
              radius: 0.9 * unit,
              staff: true,
            }
          : { kind: 'staff', key: role, center: centre.asArray(), radius: 0.9 * unit, staff: true },
      );
    }
    return out;
  }
  function skyBoxes() {
    if (!ctx.skyTargets && ctx.havok)
      ctx.skyTargets = new SkyTargets(ctx.purgatory.place.getScene(), ctx.havok);
    if (ctx.skyTargets && ctx.skyTargetsFrame !== ctx.frameIndex) {
      ctx.skyTargetsFrame = ctx.frameIndex;
      ctx.skyTargets.sync(purgatoryTargets());
    }
    return ctx.skyTargets;
  }
  function nearestSkyHit(origin: Vector3, direction: Vector3, far: number) {
    return skyBoxes()?.nearest(origin, direction, far) ?? null;
  }
  function skyBlastHits(point: Vector3, radius: number) {
    return skyBoxes()?.blast(point, radius) ?? [];
  }
  function reportSkyHits(shot: string, targets: readonly unknown[]) {
    if (targets.length) ctx.action('purgatory-hit', { shot, targets });
  }
  async function enterPurgatory() {
    const self = pilotOf(ctx.snap, ctx.id);
    if (ctx.enteringPurgatory || !self?.awaitingPurgatory) return;
    ctx.enteringPurgatory = true;
    try {
      ctx.accept(await ctx.api('enter-purgatory', { id: ctx.id, incarnation: self.incarnation }));
    } catch (error) {
      ctx.notify((error as Error).message, 3);
      if (ctx.deathSequence) ctx.deathSequence.sent = false; // tried again next frame
    } finally {
      ctx.enteringPurgatory = false;
    }
  }
  // The real insect model, standing in the purgatory queue: the rig faces -Z, the
  // soul's heading is +Z, so it sits in a turned pivot, and it is fitted to the
  // soul's size (the office scale would make a rat fill the room).
  function soulInsect(requested = 'midge', still = false) {
    const type = isKeyOf(ENEMY_TYPES, requested) ? requested : 'midge';
    const model = ctx.insect(type, still),
      outer = new TransformNode('purgatoire-insecte', model.getScene());
    eulerRotation(model).y = Math.PI;
    model.parent = outer;
    const { min, max } = worldBounds(model),
      longest = Math.max(max.x - min.x, max.z - min.z, 1e-6),
      wanted = Math.min(1.9, Math.max(0.45, 0.8 * Math.sqrt(ENEMY_TYPES[type].size)));
    model.scaling.scaleInPlace(wanted / longest);
    // Sized in the purgatory's local units, drawn in the world.
    outer.scaling.setAll(PURGATORY_FRAME.unit);
    nodeData(outer).animate = (deltaSeconds: number, info: object) =>
      nodeData(model).animate?.(deltaSeconds, info);
    return outer;
  }
  /** Saint Pierre's and the guard's souls in the queue, when killed (docs/purgatory-sky.md). */
  function staffSouls() {
    const soul = (role: StaffRole) => {
      const body = walkersOf(ctx.clientWorld, InPurgatory).find(
        (body) => !body.gone && body.enemyType === role,
      );
      return body ? { x: body.x, z: body.z, face: body.face } : null;
    };
    return { saintSoul: soul('saint'), guardSoul: soul('vipGuard') };
  }
  function observedPurgatory(deltaSeconds: number) {
    const arena = ctx.soulArena;
    const served = arena ? deskOccupant(ctx.clientWorld, arena) : null;
    ctx.purgatory.update(deltaSeconds, performance.now(), {
      saintX: saintWindowX(served),
      vip: false,
      servedAt: served ? { x: served.x, z: served.z } : null,
      stamping: served?.kind === 'enemy' && served.served > 0,
      ...staffSouls(),
    });
    const view = ctx.spectating && ctx.observationCamera ? ctx.observationCamera : ctx.camera;
    // Saint Pierre and the guard walk as themselves (purgatory.update).
    souls.update(
      (body) => !!arena && body.entity !== ctx.id && !body.gone && !isStaff(body.enemyType),
      ctx.id,
      'watched',
      deltaSeconds,
      soulFrame(performance.now(), view),
    );
    const keep = new Set<InsectId>(
      walkersOf(ctx.clientWorld, InPurgatory)
        .filter((body) => body.kind === 'enemy' && !body.gone)
        .map((body) => body.id),
    );
    staffStatus(view, performance.now(), keep);
    soulStatus.keep(keep);
  }
  return {
    purgCamera,
    purgWorld,
    souls,
    vipSelf,
    soulIntent,
    renderPurgatory,
    openPurgatoryPapers,
    soulBoardingPosts,
    updateAimedPurgatory,
    soulSlot,
    soulImpact,
    jumpPurgatory,
    physicalPurgatory,
    purgatoryTargets,
    skyBoxes,
    nearestSkyHit,
    skyBlastHits,
    reportSkyHits,
    enterPurgatory,
    soulInsect,
    staffSouls,
    observedPurgatory,
  };
}

/** The functions this module gives the game. */
export type PurgatoryFrame = ReturnType<typeof createPurgatoryFrame>;
