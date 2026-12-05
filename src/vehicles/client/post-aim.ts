// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { WalkBody } from '../../office/walk-arena.ts';
import type { Boarding } from './boarding.ts';
import type { EquipmentStation } from '../../economy/equipment.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { GroundDefenseUI } from '../../defenses/client/ground-defense-ui.ts';
import type { UpgradeUI } from '../../defenses/client/upgrade-ui.ts';
import type { BankUI } from '../../economy/client/bank-ui.ts';
import type { BedUI } from '../../economy/client/bed-ui.ts';
import type { PurchaseUI } from '../../economy/client/purchase-ui.ts';
import type { VipPassUI } from '../../purgatory/client/vip-pass-ui.ts';
import type { SelectionOutline } from '../post-highlight.ts';
import type { FleetView } from './fleet-view.ts';
import type { LocalPlayer } from '../../player/local-player.ts';
import type { VehicleRecord } from '../room-vehicle.ts';
import type { UpgradeTurret } from '../../defenses/client/upgrade-ui.ts';
import { PostHighlight } from '../post-highlight.ts';
import { SEAT_POSTS } from '../seat-posts.ts';
import { SIGNAL_COLOR } from '../post-highlight.ts';
import * as THREE from 'three/webgpu';
import { TAKEN_COLOR } from '../post-highlight.ts';
import { aimPost } from '../seat-posts.ts';
import { baseWorld } from '../../office/base.ts';
import { freeSeat } from '../seat-posts.ts';
import { pickPost } from '../seat-posts.ts';
import { isTurret, upgradeInReach } from '../../defenses/ground-sentry.ts';
import { vehicleAccess } from '../fleet.ts';
import { pilotOf } from '../../player/pilot.ts';

/** Smallest aiming sphere of a turret, in world units (its model is tiny). */
const TURRET_AIM_RADIUS = 0.012;

/** The post a player on foot aims at: a vehicle's seat, a station of the base or a sentry. */
export type AimedPost = { seat: string; distance: number } & (
  | { vehicle: VehicleRecord; station?: never; turret?: never }
  | { station: number; vehicle?: never; turret?: never }
  | { turret: UpgradeTurret; model: THREE.Object3D; vehicle?: never; station?: never }
);

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface PostAimContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  aimMouse: [number, number] | null;
  aimedPost: AimedPost | null;
  readonly bankUI: BankUI;
  readonly bedUI: BedUI<RoomSnapshot>;
  boardingOpen: boolean;
  boardingSelectionBusy: boolean;
  readonly camera: THREE.PerspectiveCamera;
  readonly canvas: HTMLElement;
  readonly fleet: FleetView;
  readonly groundDefenseUI: GroundDefenseUI;
  readonly localPlayer: LocalPlayer;
  readonly postHighlight: Boarding['postHighlight'];
  readonly postHighlights: Map<string, PostHighlight>;
  readonly postRay: THREE.Raycaster;
  readonly postSelection: SelectionOutline;
  readonly purchaseUI: PurchaseUI;
  readonly selfBase: () => WalkBody | undefined;
  shownPost: string | null;
  snap: RoomSnapshot | null;
  readonly stationSphere: Boarding['stationSphere'];
  stations: EquipmentStation[];
  readonly turrets: (THREE.Object3D | null)[];
  readonly upgradeUI: UpgradeUI;
  readonly usableStation: Boarding['usableStation'];
  readonly vipUI: VipPassUI;
}

export function createPostAim(ctx: PostAimContext) {
  function updateAimedPost() {
    const body = ctx.selfBase();
    let next: AimedPost | null = null;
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
      const position = baseWorld(body),
        origin = ctx.postRay.ray.origin.toArray(),
        direction = ctx.postRay.ray.direction.toArray();
      for (const vehicle of ctx.snap?.vehicles || []) {
        if (!SEAT_POSTS[vehicle.type] || !vehicleAccess(position, vehicle)) continue;
        const model = ctx.fleet.modelOf(vehicle.id);
        if (!model) continue;
        model.updateMatrixWorld(true);
        const modelScale = model.getWorldScale(new THREE.Vector3()).x;
        const block = ctx.postRay.intersectObject(model, true)[0];
        const hit = aimPost(
          origin,
          direction,
          SEAT_POSTS[vehicle.type].map((post) => ({
            seat: post.seats[0],
            centre: model.localToWorld(new THREE.Vector3(...post.local)).toArray(),
            radius: post.radius * modelScale,
          })),
          block ? { point: block.point.toArray(), distance: block.distance } : null,
        );
        if (!hit || (next && hit.distance >= next.distance)) continue;
        next = { ...hit, vehicle };
      }
      for (const [index, station] of ctx.stations.entries()) {
        const gun = ctx.turrets[index];
        if (!gun || !ctx.usableStation(station, position, body)) continue;
        const sphere = ctx.stationSphere(gun);
        const hit = pickPost(origin, direction, [
          { seat: 'station', centre: sphere.center.toArray(), radius: sphere.radius },
        ]);
        if (hit && (!next || hit.distance < next.distance)) next = { ...hit, station: index };
      }
      for (const st of ctx.snap?.groundDefense?.structures || []) {
        const model = ctx.groundDefenseUI.sentries.get(String(st.id))?.container;
        if (!model || !isTurret(st.kind) || !upgradeInReach(st, position)) continue;
        const sphere = ctx.stationSphere(model);
        const hit = pickPost(origin, direction, [
          {
            seat: 'turret',
            centre: sphere.center.toArray(),
            radius: Math.max(sphere.radius, TURRET_AIM_RADIUS),
          },
        ]);
        if (hit && (!next || hit.distance < next.distance))
          next = { ...hit, turret: { id: st.id, kind: st.kind }, model };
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
    let highlight: PostHighlight, names: (string | undefined)[];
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
      const seatKey = key!;
      let seatHighlight = ctx.postHighlights.get(seatKey);
      if (!seatHighlight) {
        seatHighlight = new PostHighlight(
          THREE,
          ctx.fleet.modelOf(next.vehicle.id)!,
          SEAT_POSTS[next.vehicle.type].find((post) => post.seats[0] === next.seat)!,
        );
        ctx.postHighlights.set(seatKey, seatHighlight);
      }
      highlight = seatHighlight;
      names = freeSeat(highlight.post, next.vehicle.seats)
        ? []
        : next.vehicle.seats
            .filter((seat) => highlight.post.seats.includes(seat.seat))
            .map((seat) => pilotOf(ctx.snap, seat.pilot)?.name);
    } else {
      const gun = ctx.turrets[next.station];
      if (!gun) return;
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
