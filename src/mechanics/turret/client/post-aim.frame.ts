// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { showText } from '../../../engine/dom-text.ts';
import type { PaperForms } from '../../paperwork/client/paper-forms.frame.ts';
import type { WalkBody } from '../../walking/walk-arena.components.ts';
import type { Boarding } from '../../seating/client/boarding.frame.ts';
import type { EquipmentStation } from '../../shop/shop.rules.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { GroundDefenseUI } from '../../builder/client/build-tool.ui.ts';
import type { SelectionOutline } from '../../seating/post-highlight.view.ts';
import type { FleetView } from '../../vehicle/client/fleet.view.ts';
import type { LocalPlayer } from '../../player/local-player.components.ts';
import type { VehicleRecord } from '../../vehicle/room-vehicle.components.ts';
import type { UpgradeTurret } from '../../auto-turret/client/upgrade.ui.ts';
import { PostHighlight } from '../../seating/post-highlight.view.ts';
import { SIGNAL_COLOR } from '../../seating/post-highlight.view.ts';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { nearestRayMeshHit } from '../../../engine/render/mesh-ray.ts';
import { nodeData, rayFromCamera, toWorld } from '../../../engine/render/scene-nodes.ts';
import { TAKEN_COLOR } from '../../seating/post-highlight.view.ts';
import { aimPost } from '../../seating/seat-posts.rules.ts';
import { baseWorld } from '../../base/base.rules.ts';
import { freeSeat } from '../../seating/seat-posts.rules.ts';
import { pickPost } from '../../seating/seat-posts.rules.ts';
import { isTurret, upgradeInReach } from '../../../catalog/turrets.ts';
import { VEHICLE_PROFILES } from '../../../catalog/vehicles.ts';
import { vehicleAccess } from '../../seating/vehicle-doors.rules.ts';
import { pilotOf } from '../../player/pilot.components.ts';

/** Smallest aiming sphere of a turret, in world units (its model is tiny). */
const TURRET_AIM_RADIUS = 0.012;

/** The post a player on foot aims at: a vehicle's seat, a station of the base or a sentry. */
export type AimedPost = { seat: string; distance: number } & (
  | { vehicle: VehicleRecord; station?: never; turret?: never }
  | { station: number; vehicle?: never; turret?: never }
  | { turret: UpgradeTurret; model: TransformNode; vehicle?: never; station?: never }
);

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface PostAimContext {
  readonly openPaperForm: PaperForms['openPaperForm'];
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  aimMouse: [number, number] | null;
  aimedPost: AimedPost | null;
  boardingOpen: boolean;
  boardingSelectionBusy: boolean;
  readonly camera: TargetCamera;
  readonly canvas: HTMLElement;
  readonly fleet: FleetView;
  readonly groundDefenseUI: GroundDefenseUI;
  readonly localPlayer: LocalPlayer;
  readonly postHighlight: Boarding['postHighlight'];
  readonly postHighlights: Map<string, PostHighlight>;
  readonly postSelection: SelectionOutline;
  readonly selfBase: () => WalkBody | undefined;
  shownPost: string | null;
  snap: RoomSnapshot | null;
  readonly stationSphere: Boarding['stationSphere'];
  stations: EquipmentStation[];
  readonly turrets: (TransformNode | null)[];
  readonly usableStation: Boarding['usableStation'];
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
      !ctx.openPaperForm()
    ) {
      const free = document.pointerLockElement !== ctx.canvas && ctx.aimMouse;
      // The canvas is measured (a layout read) only for a free cursor; a locked one aims at the centre.
      const rect = free ? ctx.canvas.getBoundingClientRect() : null;
      const ray = rayFromCamera(
        free && rect ? ((free[0] - rect.left) / rect.width) * 2 - 1 : 0,
        free && rect ? 1 - ((free[1] - rect.top) / rect.height) * 2 : 0,
        ctx.camera,
      );
      const position = baseWorld(body),
        origin = ray.origin.asArray(),
        direction = ray.direction.asArray();
      for (const vehicle of ctx.snap?.vehicles || []) {
        if (!vehicleAccess(position, vehicle)) continue;
        const model = ctx.fleet.modelOf(vehicle.id);
        if (!model) continue;
        model.computeWorldMatrix(true);
        const modelScale = model.absoluteScaling.x;
        const block = nearestRayMeshHit(
          ray.origin,
          ray.direction,
          Infinity,
          model.getChildMeshes(false),
        );
        const hit = aimPost(
          origin,
          direction,
          VEHICLE_PROFILES[vehicle.type].seating.posts.map((post) => ({
            seat: post.seats[0],
            centre: toWorld(model, {
              x: post.local[0],
              y: post.local[1],
              z: post.local[2],
            }).asArray(),
            radius: post.radius * modelScale,
          })),
          block ? { point: block.point.asArray(), distance: block.distance } : null,
        );
        if (!hit || (next && hit.distance >= next.distance)) continue;
        next = { ...hit, vehicle };
      }
      for (const [index, station] of ctx.stations.entries()) {
        const gun = ctx.turrets[index];
        if (!gun || !ctx.usableStation(station, position, body)) continue;
        const sphere = ctx.stationSphere(gun);
        const hit = pickPost(origin, direction, [
          { seat: 'station', centre: sphere.center.asArray(), radius: sphere.radius },
        ]);
        if (hit && (!next || hit.distance < next.distance)) next = { ...hit, station: index };
      }
      for (const station of ctx.snap?.groundDefense?.structures || []) {
        const model = ctx.groundDefenseUI.turrets.containerOf(station.id);
        if (!model || !isTurret(station.kind) || !upgradeInReach(station, position)) continue;
        const sphere = ctx.stationSphere(model);
        const hit = pickPost(origin, direction, [
          {
            seat: 'turret',
            centre: sphere.center.asArray(),
            radius: Math.max(sphere.radius, TURRET_AIM_RADIUS),
          },
        ]);
        if (hit && (!next || hit.distance < next.distance))
          next = { ...hit, turret: { id: station.id, kind: station.kind }, model };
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
      highlight = nodeData(next.model).highlight ??= new PostHighlight(next.model, {
        seats: [],
        local: [0, 0, 0],
        radius: 0,
        outline: { meshes: [] },
      });
      names = [];
    } else if (next.vehicle) {
      const seatKey = key!;
      let seatHighlight = ctx.postHighlights.get(seatKey);
      if (!seatHighlight) {
        seatHighlight = new PostHighlight(
          ctx.fleet.modelOf(next.vehicle.id)!,
          VEHICLE_PROFILES[next.vehicle.type].seating.posts.find(
            (post) => post.seats[0] === next.seat,
          )!,
        );
        ctx.postHighlights.set(seatKey, seatHighlight);
      }
      highlight = seatHighlight;
      names = freeSeat(highlight.post, next.vehicle.seats)
        ? []
        : next.vehicle.seats
            .filter((seat) => highlight.post.seats.some((name) => name === seat.seat))
            .map((seat) => pilotOf(ctx.snap, seat.pilot)?.name);
    } else {
      const gun = ctx.turrets[next.station];
      if (!gun) return;
      // The whole installation is outlined (no mesh names: every visible part).
      highlight = nodeData(gun).highlight ??= new PostHighlight(gun, {
        seats: [],
        local: [0, 0, 0],
        radius: 0,
        outline: { meshes: [] },
      });
      const occupant = ctx.snap?.pilots.find(
        (pilot) => pilot.mode === 'turret' && pilot.post.turret === next.station,
      );
      names = occupant ? [occupant.name] : [];
    }
    highlight.show();
    const taken = names.length > 0;
    ctx.postSelection.color = taken ? TAKEN_COLOR : SIGNAL_COLOR;
    // A taken post names its occupants; a free post needs no text.
    label.hidden = !taken;
    if (taken) {
      showText(label, names.filter(Boolean).join(', ') || 'Occupé');
      const free = document.pointerLockElement !== ctx.canvas && ctx.aimMouse;
      label.style.left = (free ? free[0] : innerWidth / 2) + 'px';
      label.style.top = (free ? free[1] : innerHeight / 2) + 'px';
    }
  }
  return { updateAimedPost };
}
