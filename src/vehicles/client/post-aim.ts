// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { ClientGame } from '../../app/client/client.ts';
import { PostHighlight } from '../post-highlight.ts';
import { SEAT_POSTS } from '../seat-posts.ts';
import { SIGNAL_COLOR } from '../post-highlight.ts';
import * as THREE from 'three/webgpu';
import { TAKEN_COLOR } from '../post-highlight.ts';
import { aimPost } from '../seat-posts.ts';
import { baseWorld } from '../../office/base.ts';
import { freeSeat } from '../seat-posts.ts';
import { pickPost } from '../seat-posts.ts';
import { upgradeInReach } from '../../defenses/ground-sentry.ts';
import { vehicleAccess } from '../fleet.ts';
import { pilotOf } from '../../player/pilot.ts';

/** What these functions read from the game: $, bankUI, bedUI, camera, canvas, fleet, groundDefenseUI, localPlayer, postHighlight, postHighlights, postRay, postSelection, purchaseUI, selfBase, stationSphere, TURRET_AIM_RADIUS, turrets, upgradeUI, usableStation, vipUI. */
export function createPostAim(ctx: ClientGame) {
  function updateAimedPost() {
    const body = ctx.selfBase();
    let next: any = null;
    if (
      ctx.localPlayer.onFoot &&
      !ctx.localPlayer.respawnAt &&
      !ctx.localPlayer.vehicle &&
      ctx.localPlayer.turret < 0 &&
      body &&
      !body.parachute &&
      !ctx.boardingOpen &&
      !ctx.boardingSelectionBusy &&
      !ctx.bankUI.opened &&
      !ctx.bedUI.opened &&
      !ctx.purchaseUI.opened &&
      !ctx.vipUI.opened &&
      !ctx.upgradeUI.opened
    ) {
      const rect = ctx.canvas.getBoundingClientRect();
      const free = document.pointerLockElement !== ctx.canvas && ctx.aimMouse;
      ctx.camera.updateMatrixWorld();
      ctx.postRay.setFromCamera(
        new THREE.Vector2(
          free ? ((free[0] - rect.left) / rect.width) * 2 - 1 : 0,
          free ? 1 - ((free[1] - rect.top) / rect.height) * 2 : 0,
        ),
        ctx.camera,
      );
      const w = baseWorld(body),
        origin = ctx.postRay.ray.origin.toArray(),
        direction = ctx.postRay.ray.direction.toArray();
      for (const v of ctx.snap?.vehicles || []) {
        if (!SEAT_POSTS[v.type] || !vehicleAccess(w, v)) continue;
        const g = ctx.fleet.modelOf(v.id);
        if (!g) continue;
        g.updateMatrixWorld(true);
        const k = g.getWorldScale(new THREE.Vector3()).x;
        const block = ctx.postRay.intersectObject(g, true)[0];
        const hit = aimPost(
          origin,
          direction,
          SEAT_POSTS[v.type].map((post: any) => ({
            seat: post.seats[0],
            centre: g.localToWorld(new THREE.Vector3(...post.local)).toArray(),
            radius: post.radius * k,
          })),
          block ? { point: block.point.toArray(), distance: block.distance } : null,
        );
        if (!hit || (next && hit.distance >= next.distance)) continue;
        next = { ...hit, vehicle: v };
      }
      for (const [index, station] of ctx.stations.entries()) {
        const gun = ctx.turrets[index];
        if (!gun || !ctx.usableStation(station, w, body)) continue;
        const sphere = ctx.stationSphere(gun);
        const hit = pickPost(origin, direction, [
          { seat: 'station', centre: sphere.center.toArray(), radius: sphere.radius },
        ]);
        if (hit && (!next || hit.distance < next.distance)) next = { ...hit, station: index };
      }
      for (const st of ctx.snap?.groundDefense?.structures || []) {
        const model = ctx.groundDefenseUI.sentries.get(String(st.id))?.container;
        if (!model || !upgradeInReach(st, w)) continue;
        const sphere = ctx.stationSphere(model);
        const hit = pickPost(origin, direction, [
          {
            seat: 'turret',
            centre: sphere.center.toArray(),
            radius: Math.max(sphere.radius, ctx.TURRET_AIM_RADIUS),
          },
        ]);
        if (hit && (!next || hit.distance < next.distance)) next = { ...hit, turret: st, model };
      }
    }
    const key = !next
      ? null
      : next.turret
        ? 'turret:' + next.turret.id
        : next.vehicle
          ? next.vehicle.id + ':' + next.seat
          : 'station:' + next.station + ':' + ctx.stations[next.station].slot;
    if (ctx.shownPost && ctx.shownPost !== key) ctx.postHighlight(ctx.shownPost)?.hide();
    ctx.aimedPost = next;
    ctx.shownPost = key;
    const label = ctx.$('postLabel');
    if (!next) {
      label.hidden = true;
      ctx.postSelection.color = null;
      return;
    }
    let highlight: any, names;
    if (next.turret) {
      // The whole turret is outlined; a free post needs no label.
      next.model.userData.highlight ??= new PostHighlight(THREE, next.model, {
        seats: [],
        local: [0, 0, 0],
        radius: 0,
        outline: { meshes: [] },
      });
      highlight = next.model.userData.highlight;
      names = [];
    } else if (next.vehicle) {
      highlight = ctx.postHighlights.get(key);
      if (!highlight) {
        highlight = new PostHighlight(
          THREE,
          ctx.fleet.modelOf(next.vehicle.id)!,
          SEAT_POSTS[next.vehicle.type].find((post: any) => post.seats[0] === next.seat)!,
        );
        ctx.postHighlights.set(key, highlight);
      }
      names = freeSeat(highlight.post, next.vehicle.seats)
        ? []
        : next.vehicle.seats
            .filter((seat: any) => highlight.post.seats.includes(seat.seat))
            .map((s: any) => pilotOf(ctx.snap, s.pilot)?.name);
    } else {
      const gun = ctx.turrets[next.station];
      // The whole installation is outlined (no mesh names: every visible part).
      gun.userData.highlight ??= new PostHighlight(THREE, gun, {
        seats: [],
        local: [0, 0, 0],
        radius: 0,
        outline: { meshes: [] },
      });
      highlight = gun.userData.highlight;
      const occupant = ctx.snap?.pilots.find(
        (pilot) => pilot.mode === 'turret' && pilot.state.turret === next.station,
      );
      names = occupant ? [occupant.name] : [];
    }
    highlight.show();
    const taken = names.length > 0;
    ctx.postSelection.color = taken ? TAKEN_COLOR : SIGNAL_COLOR;
    // A taken post names its occupants; a free post needs no text.
    label.hidden = !taken;
    if (taken) {
      label.textContent = names.filter(Boolean).join(', ') || 'Occupé';
      const free = document.pointerLockElement !== ctx.canvas && ctx.aimMouse;
      label.style.left = (free ? free[0] : innerWidth / 2) + 'px';
      label.style.top = (free ? free[1] : innerHeight / 2) + 'px';
    }
  }
  return { updateAimedPost };
}
