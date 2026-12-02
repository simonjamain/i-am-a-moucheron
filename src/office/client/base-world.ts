// @ts-nocheck -- moved as is from ../../app/client/client.js; to be typed.
// Moved out of client.js with its state passed as a context (docs/code-structure.md).
import { ACTOR_UNIT } from '../../common/scale.ts';
import { MAP } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../layout.ts';
import * as T from 'three/webgpu';
import { WALK_WORLDS } from '../../common/scale.ts';
import { advanceBase } from '../base.ts';
import { baseWorld } from '../base.ts';
import { skyPassage } from '../sky-passage.ts';
import { stepWalker } from '../sortie.ts';

/** What these functions read from the game: action, baseIntent, basePeople, camera, groundCamera, localPlayer, makeWalker, mat, notify, poseWalker, remoteBodies, renderPaper, scene, selfBase, sound, updateAimedPost, walkerSteps, walkerYaw, walkers. */
export function createBaseWorld(ctx) {
  function updateBaseWorld(dt, now) {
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
    advanceBase(ctx.baseArena, ctx.baseArena.time + dt * 1000, ctx.id);
    if (
      body &&
      ctx.localPlayer.onFoot &&
      !ctx.localPlayer.respawnAt &&
      ctx.localPlayer.turret < 0
    ) {
      const fromY = body.y ?? OFFICE_LAYOUT.base.deckY;
      const impact = stepWalker(body, dt, ctx.walkers());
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
          incarnation: ctx.snap.pilots.find((p) => p.id === ctx.id)?.incarnation,
        });
    }
    const active = new Set();
    for (const b of ctx.baseArena.bodies) {
      if (b.gone || (b.entity === ctx.id && ctx.localPlayer.turret >= 0)) continue;
      active.add(b.entity);
      let g = ctx.basePeople.get(b.entity);
      if (!g) {
        g = ctx.makeWalker(b.entity, WALK_WORLDS.office);
        ctx.scene.add(g);
        ctx.basePeople.set(b.entity, g);
        const w = baseWorld(b);
        g.position.set(w.x, w.y, w.z);
        g.rotation.y = ctx.walkerYaw(WALK_WORLDS.office, b.face);
      }
      const w = baseWorld(b);
      g.position.lerp(new T.Vector3(w.x, w.y, w.z), 1 - Math.exp(-20 * dt));
      // Our own body is simulated every frame: its height is not eased, so a jump keeps its apex.
      if (b.entity === ctx.id) g.position.y = w.y;
      if (!g.userData.chute) {
        const chute = new T.Group();
        const canopy = new T.Mesh(
          new T.SphereGeometry(1.6, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
          ctx.mat('#eee6bb'),
        );
        canopy.position.y = 4;
        chute.add(canopy);
        for (const x of [-1, 1])
          for (const z of [-1, 1]) {
            const rope = new T.Line(
              new T.BufferGeometry().setFromPoints([
                new T.Vector3(x, 4, z),
                new T.Vector3(x * 0.3, 1.6, z * 0.2),
              ]),
              new T.LineBasicMaterial({ color: '#eee9cb' }),
            );
            chute.add(rope);
          }
        g.add(chute);
        g.userData.chute = chute;
      }
      g.userData.chute.visible = !!b.parachute;
      // The facing snaps to the input; the model turns toward it smoothly.
      const speed = ctx.poseWalker(g, b, dt, {
        falling: b.grounded === false,
        parachute: !!b.parachute,
        vy: (b.vy || 0) / MAP.ratio,
      });
      if (!ctx.localPlayer.respawnAt) ctx.walkerSteps(b, speed, w, 'base-step:' + b.entity, 7);
    }
    for (const [id, g] of ctx.basePeople)
      if (!active.has(id)) {
        ctx.scene.remove(g);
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
      ctx.groundCamera(ctx.camera, w, dt);
      ctx.renderPaper();
    }
    ctx.updateAimedPost();
  }
  return { updateBaseWorld };
}
