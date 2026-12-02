// Moved out of client.js with its state passed as a context (docs/code-structure.md).
import { ENEMY_TYPES } from '../../waves/waves.ts';
import { MAP } from '../../common/scale.ts';
import { PURGATORY_FRAME } from '../../office/arena-frame.ts';
import { PostHighlight } from '../../vehicles/post-highlight.ts';
import { STAFF_ROLES } from '../purgatory-queue.ts';
import { SkyTargets } from '../../combat/sky-targets.ts';
import * as THREE from 'three/webgpu';
import { VEHICLES } from '../../vehicles/fleet.ts';
import { WALK_WORLDS } from '../../common/scale.ts';
import { advancePurgatory } from '../purgatory-queue.ts';
import { deskOccupant } from '../purgatory-queue.ts';
import { inSky } from '../../office/sky-passage.ts';
import { isStaff } from '../purgatory-queue.ts';
import { jumpWalker } from '../../engine/physics/field-physics.ts';
import { saintWindowX } from '../purgatory-queue.ts';
import { stepWalker } from '../../office/sortie.ts';
import { walkSpeed } from '../../common/scale.ts';

/** What these functions read from the game: $, ANIMATED_QUEUE, accept, action, aimMouse, aimedPurgatory, api, boardingPosts, camera, canvas, clockOffset, deathSequence, enteringPurgatory, fleetModels, frameIndex, groundActive, groundCamera, groundView, id, insect, keys, localPlayer, makeWalker, notify, observationCamera, paperSuppressed, poseWalker, purgCamera, purgScene, purgWorld, purgatory, purgatoryPosts, purgatoryRay, rapier, remoteBodies, renderPaper, skyTargets, skyTargetsFrame, skyView, snap, soulArena, soulBody, soulEventSeen, soulMeshes, soulStatus, sound, spectating, staffStatus, vipSelf, walkerSteps, walkers. */
export function createPurgatoryFrame(ctx: any) {
  function soulIntent() {
    if (!ctx.groundActive() || ctx.spectating) return { x: 0, z: 0 };
    let x =
        Number(!!(ctx.keys.ArrowRight || ctx.keys.KeyD)) -
        Number(!!(ctx.keys.ArrowLeft || ctx.keys.KeyA || ctx.keys.KeyQ)),
      z =
        Number(!!(ctx.keys.ArrowDown || ctx.keys.KeyS)) -
        Number(!!(ctx.keys.ArrowUp || ctx.keys.KeyW || ctx.keys.KeyZ));
    const n = Math.max(1, Math.hypot(x, z)),
      c = Math.cos(ctx.groundView.yaw),
      sn = Math.sin(ctx.groundView.yaw);
    return {
      x: (x * c + z * sn) / n,
      z: (z * c - x * sn) / n,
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
      ctx.soulStatus.clear();
      ctx.soulBody = null;
      ctx.renderPaper();
      return;
    }
    const q = ctx.snap?.souls || [],
      i = q.findIndex((x: any) => x.entity === ctx.id && x.kind === 'player'),
      self = q[i];
    if (self && !ctx.soulBody) {
      const p = self.body || soulSlot(i);
      ctx.soulBody = { x: p.x, z: p.z, vx: p.vx || 0, vz: p.vz || 0, face: p.face ?? Math.PI };
    }
    ctx.renderPaper();
  }
  function openPurgatoryPapers() {
    ctx.paperSuppressed = false;
    ctx.renderPaper();
    return true;
  }
  function soulBoardingPosts(body: any) {
    const at = new THREE.Vector3().copy(ctx.purgWorld(body));
    const posts = [];
    for (const v of ctx.snap?.vehicles || []) {
      const model = ctx.fleetModels.get(v.id);
      if (!model?.visible || !(v.state.hp > 0) || !inSky(v.state.p?.[1] ?? 0)) continue;
      const taken = new Set((v.seats || []).map((s: any) => s.seat));
      if (!VEHICLES[v.type as keyof typeof VEHICLES]?.seats.some((seat: any) => !taken.has(seat)))
        continue;
      if (at.distanceTo(new THREE.Vector3().fromArray(v.state.p)) > MAP.metres(8)) continue;
      let post = ctx.boardingPosts.get(v.id);
      if (!post || post.object !== model) {
        post = {
          object: model,
          usable: () => true,
          use: () => {
            ctx.action('soul-board', { vehicle: v.id });
            return true;
          },
        };
        ctx.boardingPosts.set(v.id, post);
      }
      posts.push(post);
    }
    return posts;
  }
  function updateAimedPurgatory() {
    const body = ctx.vipSelf();
    let next = null;
    const usable = body
      ? [...ctx.purgatoryPosts.filter((post: any) => post.usable(body)), ...soulBoardingPosts(body)]
      : [];
    if (usable.length) {
      const rect = ctx.canvas.getBoundingClientRect();
      const free = document.pointerLockElement !== ctx.canvas && ctx.aimMouse;
      ctx.purgCamera.updateMatrixWorld();
      ctx.purgatoryRay.setFromCamera(
        new THREE.Vector2(
          free ? ((ctx.aimMouse[0] - rect.left) / rect.width) * 2 - 1 : 0,
          free ? 1 - ((ctx.aimMouse[1] - rect.top) / rect.height) * 2 : 0,
        ),
        ctx.purgCamera,
      );
      const hit = ctx.purgatoryRay.intersectObjects(
        usable.map((post: any) => post.object),
        true,
      )[0];
      next = hit ? usable.find((post: any) => post.object.getObjectById(hit.object.id)) : null;
    }
    if (next !== ctx.aimedPurgatory) {
      ctx.aimedPurgatory?.highlight.hide();
      if (next) {
        next.highlight ??= new PostHighlight(THREE, next.object, {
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
  function soulSlot(i: any) {
    return { x: i % 2 ? 1.1 : -1.1, z: 3 + Math.floor(i / 2) * 2.8 };
  }
  function soulImpact(e: any) {
    if (e.kind === 'stamp') ctx.sound.play('stamp', ctx.purgWorld(e, 1.2), { ref: 7 });
  }
  // The soul jumps and walks exactly like the office walker (src/office/sortie.ts stepWalker).
  function jumpPurgatory() {
    const self = ctx.soulArena?.bodies.find(
      (body: any) => body.kind === 'player' && body.entity === ctx.id && !body.gone,
    );
    return !!self && jumpWalker(self);
  }
  function physicalPurgatory(deltaSeconds: any, now: any) {
    if (!ctx.soulArena || !ctx.snap) return;
    const self = ctx.soulArena.bodies.find(
      (body: any) => body.kind === 'player' && body.entity === ctx.id && !body.gone,
    );
    if (!self) return;
    self.input = soulIntent();
    self.inputAt = ctx.soulArena.time;
    ctx.remoteBodies(ctx.soulArena, 'soul');
    advancePurgatory(ctx.soulArena, ctx.soulArena.time + deltaSeconds * 1000, ctx.id);
    stepWalker(self, deltaSeconds, ctx.walkers(), PURGATORY_FRAME);

    ctx.soulBody = { x: self.x, z: self.z, vx: self.vx, vz: self.vz, face: self.face };
    for (const event of ctx.snap.arena?.events || [])
      if (event.id > ctx.soulEventSeen) {
        ctx.soulEventSeen = event.id;
        if (event.origin !== ctx.id && Date.now() + ctx.clockOffset - event.at < 1000)
          soulImpact(event);
      }
    // Saint Pierre walks behind the counter to the window he serves.
    const served = deskOccupant(ctx.soulArena);
    ctx.purgatory.update(deltaSeconds, now, {
      saintX: saintWindowX(served),
      vip: !!self.vip,
      servedAt: served ? { x: served.x, z: served.z } : null,
      stamping: served?.kind === 'enemy' && served.served > 0,
      ...staffSouls(ctx.soulArena),
    });
    const active = new Set();
    for (const body of ctx.soulArena.bodies) {
      if (body.gone || isStaff(body.enemyType)) continue;
      active.add(body.id);
      let g = ctx.soulMeshes.get(body.id);
      if (!g) {
        g =
          body.kind === 'player'
            ? ctx.makeWalker(body.entity, WALK_WORLDS.purgatory)
            : soulInsect(body.enemyType);
        g.position.copy(ctx.purgWorld(body));
        ctx.purgScene.add(g);
        ctx.soulMeshes.set(body.id, g);
      }
      const floorY = body.y ?? PURGATORY_FRAME.originY;
      const at = ctx.purgWorld(body);
      g.position.x += (at.x - g.position.x) * (1 - Math.exp(-20 * deltaSeconds));
      g.position.z += (at.z - g.position.z) * (1 - Math.exp(-20 * deltaSeconds));
      // Height is not eased for our own body (it is simulated every frame): a jump keeps its apex.
      if (body.kind === 'player')
        g.position.y =
          body.entity === ctx.id
            ? floorY
            : g.position.y + (floorY - g.position.y) * (1 - Math.exp(-30 * deltaSeconds));
      if (body.kind === 'player') {
        const speed = ctx.poseWalker(g, body, deltaSeconds, {
          falling: body.grounded === false,
          vy: (body.vy || 0) / MAP.ratio,
        });
        if (body.grounded !== false)
          ctx.walkerSteps(body, speed, ctx.purgWorld(body, 0.1), 'step:' + body.id, 6);
      } else {
        // Insects hover in the queue.
        g.rotation.x = Math.sin(now * 0.009 + body.id) * 0.06;
        g.position.y =
          ctx.purgatory.hover + Math.sin(now * 0.008 + body.id) * 0.08 * PURGATORY_FRAME.unit;
      }
    }
    for (const body of ctx.soulArena.bodies)
      if (body.kind === 'enemy' && !body.gone && !isStaff(body.enemyType)) {
        const g = ctx.soulMeshes.get(body.id);
        // A long queue stands still beyond the first places, which are the ones in view.
        if (body.z < ctx.ANIMATED_QUEUE)
          g?.userData.animate?.(deltaSeconds, { speed: walkSpeed(WALK_WORLDS.purgatory, body) });
        if (g)
          ctx.soulStatus.update(
            body.id,
            g,
            body.health,
            body.maxHealth || 100,
            ctx.purgCamera,
            now / 1000,
          );
      }
    const statusKeep = new Set(
      ctx.soulArena.bodies
        .filter((body: any) => body.kind === 'enemy' && !body.gone)
        .map((b: any) => b.id),
    );
    ctx.staffStatus(ctx.soulArena, ctx.purgCamera, now, statusKeep);
    ctx.soulStatus.keep(statusKeep);
    for (const [k, soulMesh] of ctx.soulMeshes)
      if (!active.has(k)) {
        ctx.purgScene.remove(soulMesh);
        soulMesh.traverse((o: any) => {
          // The player character's geometry and texture are shared by everyone.
          if (o.userData.meshyShared) return;
          o.geometry?.dispose();
          if (o.material?.map) o.material.map.dispose();
        });
        ctx.soulMeshes.delete(k);
      }
    const rendered =
      ctx.soulMeshes.get(self.id)?.position || new THREE.Vector3().copy(ctx.purgWorld(self));
    ctx.groundCamera(ctx.purgCamera, rendered, deltaSeconds, true);
    renderPurgatory();
  }
  // Targets of shots in Saint Pierre's sky (docs/purgatory-sky.md), drawn only there.
  function purgatoryTargets() {
    if (!ctx.skyView || !ctx.snap?.arena) return [];
    const u = PURGATORY_FRAME.unit,
      out = [];
    for (const body of ctx.snap.arena.bodies) {
      if (body.gone || body.kind !== 'enemy' || isStaff(body.enemyType)) continue;
      const g = ctx.soulMeshes.get(body.id);
      const c = g
        ? g.position
        : new THREE.Vector3().copy(ctx.purgWorld(body)).setY(ctx.purgatory.hover);
      out.push({ kind: 'soul', key: body.id, center: c.toArray(), radius: 0.8 * u, staff: false });
    }
    for (const role of STAFF_ROLES) {
      const soul = ctx.snap.arena.bodies.find((body: any) => !body.gone && body.enemyType === role);
      if (!soul && ctx.snap.staff?.[role]?.down) continue;
      const c = (role === 'saint' ? ctx.purgatory.saint : ctx.purgatory.guard)
        .getWorldPosition(new THREE.Vector3())
        .add(new THREE.Vector3(0, 1.3 * u, 0));
      out.push(
        soul
          ? { kind: 'soul', key: soul.id, center: c.toArray(), radius: 0.9 * u, staff: true }
          : { kind: 'staff', key: role, center: c.toArray(), radius: 0.9 * u, staff: true },
      );
    }
    return out;
  }
  function skyBoxes() {
    if (!ctx.skyTargets && ctx.rapier) ctx.skyTargets = new SkyTargets(THREE, ctx.rapier);
    if (ctx.skyTargets && ctx.skyTargetsFrame !== ctx.frameIndex) {
      ctx.skyTargetsFrame = ctx.frameIndex;
      ctx.skyTargets.sync(purgatoryTargets());
    }
    return ctx.skyTargets;
  }
  function nearestSkyHit(origin: any, dir: any, far: any) {
    return skyBoxes()?.nearest(origin, dir, far) ?? null;
  }
  function skyBlastHits(point: any, radius: any) {
    return skyBoxes()?.blast(point, radius) ?? [];
  }
  function reportSkyHits(shot: any, targets: any) {
    if (targets.length) ctx.action('purgatory-hit', { shot, targets });
  }
  async function enterPurgatory() {
    const self = ctx.snap?.pilots.find((pilot: any) => pilot.id === ctx.id);
    if (ctx.enteringPurgatory || !self?.state.awaitingPurgatory) return;
    ctx.enteringPurgatory = true;
    try {
      ctx.accept(await ctx.api('enter-purgatory', { id: ctx.id, incarnation: self.incarnation }));
    } catch (error: any) {
      ctx.notify(error.message, 3);
      if (ctx.deathSequence) ctx.deathSequence.sent = false; // tried again next frame
    } finally {
      ctx.enteringPurgatory = false;
    }
  }
  // The real insect model, standing in the purgatory queue: the rig faces -Z, the
  // soul's heading is +Z, so it sits in a turned pivot, and it is fitted to the
  // soul's size (the office scale would make a rat fill the room).
  function soulInsect(type: any = 'midge') {
    if (!ENEMY_TYPES[type as keyof typeof ENEMY_TYPES]) type = 'midge';
    const outer = new THREE.Group(),
      model = ctx.insect(type);
    model.rotation.y = Math.PI;
    outer.add(model);
    outer.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()),
      longest = Math.max(size.x, size.z, 1e-6),
      wanted = Math.min(
        1.9,
        Math.max(0.45, 0.8 * Math.sqrt(ENEMY_TYPES[type as keyof typeof ENEMY_TYPES].size)),
      );
    model.scale.multiplyScalar(wanted / longest);
    // Sized in the purgatory's local units, drawn in the world.
    outer.scale.setScalar(PURGATORY_FRAME.unit);
    outer.userData.disposables = model.userData.disposables;
    outer.userData.animate = (deltaSeconds: any, info: any) =>
      model.userData.animate?.(deltaSeconds, info);
    return outer;
  }
  /** Saint Pierre's and the guard's souls in the queue, when killed (docs/purgatory-sky.md). */
  function staffSouls(arena: any) {
    const soul = (role: any) => {
      const b = arena?.bodies.find((body: any) => !body.gone && body.enemyType === role);
      return b ? { x: b.x, z: b.z, face: b.face } : null;
    };
    return { saintSoul: soul('saint'), guardSoul: soul('vipGuard') };
  }
  function observedPurgatory(deltaSeconds: any) {
    const arena = ctx.snap?.arena;
    const served = arena ? deskOccupant(arena) : null;
    ctx.purgatory.update(deltaSeconds, performance.now(), {
      saintX: saintWindowX(served),
      vip: false,
      servedAt: served ? { x: served.x, z: served.z } : null,
      stamping: served?.kind === 'enemy' && served.served > 0,
      ...staffSouls(arena),
    });
    const active = new Set();
    for (const body of arena?.bodies || []) {
      // Saint Pierre and the guard walk as themselves (purgatory.update).
      if (body.entity === ctx.id || body.gone || isStaff(body.enemyType)) continue;
      active.add(body.id);
      let model = ctx.soulMeshes.get(body.id);
      if (!model) {
        model =
          body.kind === 'player'
            ? ctx.makeWalker(body.entity, WALK_WORLDS.purgatory)
            : soulInsect(body.enemyType);
        ctx.purgScene.add(model);
        ctx.soulMeshes.set(body.id, model);
        model.rotation.y = body.face || 0;
      }
      model.position.copy(ctx.purgWorld(body));
      if (body.kind === 'player') model.position.y = body.y ?? PURGATORY_FRAME.originY;
      else model.position.y = ctx.purgatory.hover;
      if (body.kind === 'player') ctx.poseWalker(model, body, deltaSeconds);
      else
        model.userData.animate?.(deltaSeconds, { speed: walkSpeed(WALK_WORLDS.purgatory, body) });
    }
    for (const [key, model] of ctx.soulMeshes)
      if (!active.has(key)) {
        ctx.purgScene.remove(model);
        ctx.soulMeshes.delete(key);
      }
    const keep = new Set(
      (arena?.bodies || []).filter((b: any) => b.kind === 'enemy' && !b.gone).map((b: any) => b.id),
    );
    const view = ctx.spectating && ctx.observationCamera ? ctx.observationCamera : ctx.camera;
    for (const b of arena?.bodies || []) {
      const g = ctx.soulMeshes.get(b.id);
      if (g && b.kind === 'enemy' && !b.gone)
        ctx.soulStatus.update(
          b.id,
          g,
          b.health,
          b.maxHealth || 100,
          view,
          performance.now() / 1000,
        );
    }
    ctx.staffStatus(arena, view, performance.now(), keep);
    ctx.soulStatus.keep(keep);
  }
  return {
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
