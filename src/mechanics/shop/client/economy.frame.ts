// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { showText } from '../../../engine/dom-text.ts';
import { seatName } from '../../seating/seat-names.rules.ts';
import type { PaperForms } from '../../paperwork/client/paper-forms.frame.ts';
import { CONTRACTS } from '../../paperwork/client/contracts.rules.ts';
import { ContractBook } from '../../paperwork/client/contracts.rules.ts';
import { isKeyOf } from '../../../engine/net/received.ts';
import type { Purchase } from './purchase.frame.ts';
import type { Boarding } from '../../seating/client/boarding.frame.ts';
import type { Arena } from '../../walking/walk-arena.components.ts';
import type { EquipmentStation } from '../shop.rules.ts';
import type { ShopKey } from '../../../catalog/shop.ts';
import type { SeatRequest } from '../../vehicle/room-vehicle.components.ts';
import type { PlacementFrame } from '../../builder/client/placement.frame.ts';
import type { RoomApi } from '../../../engine/net/room-command.ts';
import type { GameWorld } from '../../../engine/ecs/ecs.ts';
import type { WalkBody } from '../../walking/walk-arena.components.ts';
import type { OwnBodyReport } from '../../walking/walk-arena.components.ts';
import type { ContractDoc } from '../../paperwork/client/contracts.rules.ts';
import type { OfficeCollider } from '../../../world/office/office.view.ts';
import type { ControlFocus } from '../../../common/control-focus.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { GameSound } from '../../sound/client/game-sound.sound.ts';
import type { FlightTuningUI } from '../../flight/client/flight-tuning.ui.ts';
import type { BankUI } from '../../bank/client/bank.ui.ts';
import type { PurchaseUI } from './purchase.ui.ts';
import type { LocalPlayer } from '../../player/local-player.components.ts';
import { FORTIFICATIONS } from '../../../catalog/fortifications.ts';
import { MAP } from '../../../common/scale.ts';
import { SHOP } from '../../../catalog/shop.ts';
import { ShopThumbnails } from '../../../catalog/client/shop-thumbs.ts';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { litMaterial } from '../../../engine/render/materials.ts';
import {
  disposeModel,
  eulerRotation,
  group,
  nodeData,
  orientationOf,
} from '../../../engine/render/scene-nodes.ts';
import { boundsOf } from '../../../engine/physics/oriented-collider.ts';
import { VEHICLES } from '../../../catalog/vehicles.ts';
import { baseWorld } from '../../base/base.rules.ts';
import { contractKey } from '../../paperwork/client/contracts.rules.ts';
import { deliveryHeightAt } from '../../delivery/delivery.components.ts';
import { deskOccupant } from '../../purgatory-queue/purgatory-queue.rules.ts';
import { isFixedDca } from '../../../catalog/fixed-flak.ts';
import { isFortification } from '../../../catalog/fortifications.ts';
import { stationModel } from '../../../catalog/client/station-models.ts';
import { makeInstallationCollider } from '../../../catalog/client/service-stations.ts';
import { purchaseCount } from '../shop.rules.ts';
import { shopColumns } from '../shop-catalog.rules.ts';
import { shopPrice } from '../shop.rules.ts';
import { stamp } from '../../paperwork/client/paper-form.ui.ts';
import { stationAccess } from '../../base/sortie.rules.ts';
import { vehicleAccess } from '../../seating/vehicle-doors.rules.ts';
import { pilotOf } from '../../player/pilot.components.ts';
import { toggleParachute } from '../../projectile/ballistics.rules.ts';

// Installations whose whole model stops a player; the others, a box around their foot.
const MODEL_COLLIDERS: ReadonlySet<string> = new Set(['refuel', 'bed']);

/** The paper this player signed, kept while its command is on its way. */
export interface PaperSubmission {
  context: string;
  index: number;
  key: string;
  vehicle: string | null;
  seat: string;
  station: number | null;
  request: string | undefined;
}

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface EconomyFrameContext {
  readonly openPaperForm: PaperForms['openPaperForm'];
  readonly clientWorld: GameWorld;
  readonly selfSoul: () => WalkBody | undefined;
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly accept: (reply: unknown, force?: boolean) => void;
  activeTransfer: SeatRequest | null;
  // Purchases and placement
  readonly api: RoomApi;
  readonly bankUI: BankUI;
  readonly beginBoardingFeedback: Boarding['beginBoardingFeedback'];
  readonly beginPlacement: PlacementFrame['beginPlacement'];
  boardingBusy: boolean;
  boardingOpen: boolean;
  boardingSelectionBusy: boolean;
  readonly camera: TargetCamera;
  readonly cancelPlacement: () => void;
  readonly canvas: HTMLElement;
  readonly captureMouse: () => Promise<void>;
  readonly clearSignature: () => void;
  clockOffset: number;
  readonly colliders: OfficeCollider[];
  readonly controlFocus: ControlFocus;
  /** The lab's tools (src/app/client/debug-tools.ts): its shop items and placement. */
  readonly debugTools: { cancel(): void; shopSections(): HTMLElement[] };
  readonly finishBoardingFeedback: Boarding['finishBoardingFeedback'];
  readonly flightTuningUI: FlightTuningUI;
  readonly groundReport: () => OwnBodyReport | null;
  readonly heavenRefuses: () => boolean;
  readonly humanoid: (appearance?: unknown) => TransformNode;
  id: string;
  readonly inkReady: () => boolean;
  joined: boolean;
  readonly localPlayer: LocalPlayer;
  readonly notify: (message: string, seconds?: number) => void;
  paperContext: string;
  paperLingerTimer: ReturnType<typeof setTimeout> | 0;
  paperLingerUntil: number;
  paperShown: boolean;
  paperSubmission: PaperSubmission | null;
  paperSuppressed: boolean;
  placingEquipment: boolean;
  purchaseBusy: boolean;
  readonly purchaseUI: PurchaseUI;
  readonly redrawInk: () => void;
  readonly releaseMouse: () => void;
  room: string;
  readonly scene: Scene;
  readonly selfBase: () => WalkBody | undefined;
  readonly sheetOpen: Purchase['sheetOpen'];
  shopThumbs: ShopThumbnails | undefined;
  signatureForm: number;
  snap: RoomSnapshot | null;
  soulArena: Arena | null;
  readonly sound: GameSound;
  spectating: boolean;
  readonly stationLabel: Boarding['stationLabel'];
  stations: EquipmentStation[];
  readonly turrets: (TransformNode | null)[];
  vehicleBusy: boolean;
}

const documents: Readonly<Record<string, ContractDoc[][]>> = Object.fromEntries(
  ['equipment', 'boarding', 'purgatory', 'change', 'exchange-request', 'exchange-accept'].map(
    (context) => [context, CONTRACTS[contractKey(context)]],
  ),
);
export function createEconomyFrame(ctx: EconomyFrameContext) {
  const contractBook = new ContractBook();
  const deliveryModels = new Map<string, TransformNode>();
  let deliveryMaterials: { crate: PBRMaterial; canopy: PBRMaterial } | null = null;
  /** An airdropped crate under its canopy (materials shared by every delivery). */
  function deliveryModel(): TransformNode {
    deliveryMaterials ??= {
      crate: litMaterial(ctx.scene, 'delivery-crate', { color: '#bb8c44' }),
      canopy: litMaterial(ctx.scene, 'delivery-canopy', { color: '#e2d6ad', doubleSided: true }),
    };
    const model = group('delivery', ctx.scene);
    const crate = CreateBox(
      'delivery-crate',
      { width: MAP.metres(4), height: MAP.metres(3), depth: MAP.metres(4) },
      ctx.scene,
    );
    crate.material = deliveryMaterials.crate;
    crate.parent = model;
    const canopy = CreateSphere(
      'delivery-canopy',
      {
        diameter: MAP.metres(10),
        segments: 6,
        slice: 0.5,
        sideOrientation: Mesh.DOUBLESIDE,
      },
      ctx.scene,
    );
    canopy.material = deliveryMaterials.canopy;
    canopy.position.y = MAP.metres(7);
    canopy.parent = model;
    return model;
  }
  // Paper dossier (docs/ui-guidelines.md): every document is signed as it is; only
  // workshop orders ask for a motive.
  function paperInkHint() {
    return 'Signez librement dans le cadre';
  }
  function paperSource() {
    if (ctx.localPlayer.respawnAt) return { x: 0, y: 1.5, z: -1 };
    return ctx.camera.position.add(
      new Vector3(0, 0, -MAP.metres(2)).applyRotationQuaternionInPlace(
        ctx.camera.rotationQuaternion!,
      ),
    );
  }
  function renderPaper() {
    if (!ctx.joined || !ctx.snap) {
      ctx.$('papers').classList.add('hidden');
      ctx.$('paperBackdrop').classList.add('hidden');
      return;
    }
    let context = '',
      index = 0,
      eligible = false;
    const pilot = pilotOf(ctx.snap, ctx.id);
    if (ctx.activeTransfer) {
      context = ctx.activeTransfer.recipient
        ? ctx.activeTransfer.status === 'offered'
          ? 'exchange-accept'
          : 'exchange-request'
        : 'change';
      eligible = ctx.boardingOpen;
      index = 0;
    } else if (ctx.localPlayer.respawnAt) {
      const body = ctx.selfSoul();
      const owner = ctx.soulArena && deskOccupant(ctx.clientWorld, ctx.soulArena);
      eligible = !!body && owner?.id === body.id;
      // The papers open only from the clipboard (openPurgatoryPapers), never by
      // walking into the window's zone.
      if (!eligible) ctx.paperSuppressed = true;
      context = 'purgatory';
      index = body?.paper || 0;
      eligible = eligible && !ctx.paperSuppressed;
    } else if (ctx.localPlayer.onFoot && !ctx.localPlayer.vehicle && ctx.localPlayer.turret < 0) {
      if (ctx.localPlayer.selectedEquipment !== null) {
        context = 'equipment';
        index = pilot?.post.equipmentBoarding?.paper || 0;
        eligible =
          ctx.boardingOpen &&
          pilot?.post.equipmentBoarding?.station === ctx.localPlayer.selectedEquipment &&
          stationAccess(
            baseWorld(ctx.selfBase() || { x: 1e6, z: 1e6 }),
            ctx.stations[ctx.localPlayer.selectedEquipment],
          );
      } else {
        context = 'boarding';
        index = pilot?.board_paper || 0;
        const selectedVehicle = ctx.snap.vehicles?.find(
          (vehicle) => vehicle.id === ctx.localPlayer.selectedVehicle,
        );
        eligible =
          ctx.boardingOpen &&
          !!selectedVehicle &&
          vehicleAccess(baseWorld(ctx.selfBase() || { x: 1e6, z: 1e6 }), selectedVehicle);
      }
    }
    if (ctx.boardingBusy && ctx.paperSubmission) {
      context = ctx.paperSubmission.context;
      index = ctx.paperSubmission.index;
      eligible = true;
    }
    const visible =
      !ctx.openPaperForm() &&
      !ctx.boardingSelectionBusy &&
      eligible &&
      index < documents[context]?.length;
    ctx.$<HTMLButtonElement>('paperClose').disabled = ctx.boardingBusy;
    ctx.paperShown = visible;
    // A stamped or refused sheet stays a moment on screen while the game goes on.
    const lingering = !visible && performance.now() < ctx.paperLingerUntil;
    ctx.$('papers').classList.toggle('hidden', !visible && !lingering);
    ctx.$('papers').classList.toggle('leaving', lingering);
    if (!visible) {
      if (lingering && !ctx.paperLingerTimer)
        ctx.paperLingerTimer = setTimeout(
          () => {
            ctx.paperLingerTimer = 0;
            renderPaper();
          },
          ctx.paperLingerUntil - performance.now() + 20,
        );
      if (!ctx.boardingBusy && !lingering)
        ctx.$('paperStamp').classList.remove('printed', 'refused');
      return;
    }
    if (ctx.controlFocus.active || document.pointerLockElement === ctx.canvas) ctx.releaseMouse();
    const key =
      ctx.boardingBusy && ctx.paperSubmission
        ? ctx.paperSubmission.key
        : context +
          ':' +
          index +
          ':' +
          ctx.id +
          ':' +
          (ctx.activeTransfer?.id ||
            (context === 'equipment'
              ? ctx.localPlayer.selectedEquipment
              : ctx.localPlayer.selectedVehicle)) +
          ':' +
          (pilot?.incarnation || 0) +
          ':' +
          (pilot?.board_paper || 0) +
          ':' +
          (pilot?.post.boarding?.token || pilot?.post.equipmentBoarding?.token || '');
    if (ctx.paperContext !== key) {
      ctx.$('paperStamp').classList.remove('printed', 'refused');
      ctx.paperContext = key;
      ctx.signatureForm = index;
      showText(ctx.$('paperMessage'), '');
      ctx.clearSignature();
      ctx.redrawInk();
    }
    const doc = contractBook.get(
        contractKey(
          context,
          ctx.activeTransfer
            ? ctx.activeTransfer.requester === ctx.id
              ? ctx.activeTransfer.to_seat
              : ctx.activeTransfer.from_seat
            : ctx.localPlayer.selectedSeat,
          context === 'equipment'
            ? ctx.stations[ctx.localPlayer.selectedEquipment ?? -1]?.kind
            : ctx.snap?.vehicles.find(
                (vehicle) =>
                  vehicle.id === (ctx.activeTransfer?.vehicle || ctx.localPlayer.selectedVehicle),
              )?.type,
        ),
        index,
        key,
      ),
      total = documents[context].length;
    showText(ctx.$('paperTitle'), doc.title);
    showText(ctx.$('paperCode'), doc.code + ' / ' + ctx.room);
    showText(
      ctx.$('paperIssuer'),
      context !== 'purgatory'
        ? 'Base Alpha · Service des mini-pilotes'
        : 'Guichet de Saint Pierre · Service des âmes',
    );
    showText(ctx.$('paperBody'), doc.text);
    showText(ctx.$('paperOwner'), pilot?.name || 'Pilote');
    showText(
      ctx.$('paperVehicle'),
      ctx.activeTransfer
        ? seatName(ctx.activeTransfer.from_seat) + ' ↔ ' + seatName(ctx.activeTransfer.to_seat)
        : context === 'equipment'
          ? ctx.stationLabel(ctx.stations[ctx.localPlayer.selectedEquipment ?? -1])
          : context === 'boarding'
            ? (VEHICLES[
                ctx.snap.vehicles?.find((vehicle) => vehicle.id === ctx.localPlayer.selectedVehicle)
                  ?.type as keyof typeof VEHICLES
              ]?.name || 'Appareil') +
              ' · ' +
              seatName(ctx.localPlayer.selectedSeat)
            : 'Retour à la base Alpha',
    );
    ctx.$('paperProgress').textContent = `${index + 1} sur ${total}`;

    ctx.$<HTMLButtonElement>('signSubmit').disabled = !ctx.inkReady() || ctx.boardingBusy;
    showText(
      ctx.$('signSubmit'),
      ctx.boardingBusy
        ? 'Signature apposée…'
        : context !== 'purgatory' && index === 1
          ? 'Signer et monter à bord →'
          : context === 'purgatory' && index === 2
            ? 'Signer et revenir à la base →'
            : 'Déposer le document signé →',
    );
  }
  async function submitPaper() {
    if (ctx.boardingBusy || !ctx.inkReady()) return;
    const signature = true;
    ctx.paperSubmission = {
      context: ctx.activeTransfer
        ? ctx.activeTransfer.recipient
          ? ctx.activeTransfer.status === 'offered'
            ? 'exchange-accept'
            : 'exchange-request'
          : 'change'
        : ctx.localPlayer.respawnAt
          ? 'purgatory'
          : ctx.localPlayer.selectedEquipment !== null
            ? 'equipment'
            : 'boarding',
      index: ctx.signatureForm,
      key: ctx.paperContext,
      vehicle: ctx.localPlayer.selectedVehicle,
      seat: ctx.localPlayer.selectedSeat,
      station: ctx.localPlayer.selectedEquipment,
      request: ctx.activeTransfer?.id,
    };
    ctx.boardingBusy = true;
    showText(ctx.$('paperMessage'), 'Signature apposée · Transmission du document');
    stamp(ctx.$('paperStamp'), 'APPROUVÉ');
    ctx.sound.play('stamp', paperSource(), { ref: 8 });
    renderPaper();
    try {
      const response = ctx.api(
        ctx.activeTransfer
          ? 'seat-sign'
          : ctx.localPlayer.respawnAt
            ? 'sign'
            : ctx.localPlayer.selectedEquipment !== null
              ? 'equipment-sign'
              : 'vehicle-sign',
        {
          id: ctx.id,
          form: ctx.paperSubmission.index + 1,
          signature,
          ground: ctx.groundReport(),
          vehicle: ctx.paperSubmission.vehicle,
          seat: ctx.paperSubmission.seat,
          station: ctx.paperSubmission.station,
          request: ctx.paperSubmission.request,
        },
      );
      const result = await response;
      ctx.paperSubmission = null;
      if (ctx.activeTransfer) ctx.boardingOpen = false;
      ctx.accept(result);
      showText(ctx.$('paperMessage'), 'Document validé · Classé dans votre dossier');
      ctx.paperLingerUntil = performance.now() + 900;
    } catch (error) {
      ctx.clearSignature();
      ctx.$('paperStamp').classList.remove('printed', 'refused');
      showText(ctx.$('paperMessage'), (error as Error).message);
    } finally {
      ctx.boardingBusy = false;
      ctx.paperSubmission = null;

      renderPaper();
      // The dossier is done (boarded, seat changed, back from the purgatory): the
      // mouse is captured again even while the stamped sheet is still leaving.
      if (!ctx.paperShown) ctx.captureMouse();
    }
  }
  function reconcileEquipment(next: EquipmentStation[]) {
    // Stable slot indices are assigned transactionally by the shared room.
    for (let turretIndex = 0; turretIndex < ctx.turrets.length; turretIndex++)
      if (
        !next[turretIndex] ||
        next[turretIndex].kind !== ctx.turrets[turretIndex]?.metadata?.kind ||
        next[turretIndex].slot !== ctx.turrets[turretIndex]?.metadata?.slot
      ) {
        const gun = ctx.turrets[turretIndex];
        if (!gun) continue;
        const parts = nodeData(gun);
        const at = ctx.colliders.indexOf(parts.collider);
        if (at >= 0) ctx.colliders.splice(at, 1);
        parts.highlight?.dispose();
        disposeModel(gun);
        ctx.turrets[turretIndex] = null;
      }
    ctx.stations = next;
    for (const [stationIndex, station] of ctx.stations.entries()) {
      if (ctx.turrets[stationIndex] || station.kind === 'retired') continue;
      const gun = stationModel(ctx.scene, station);
      orientationOf(gun).copyFrom(Quaternion.RotationAxis(Vector3.UpReadOnly, station.angle || 0));
      const parts = nodeData(gun);
      parts.kind = station.kind;
      parts.slot = station.slot;
      const fortification = isFortification(station.kind) ? FORTIFICATIONS[station.kind] : null;
      const radius = fortification?.footprint ?? MAP.metres(2),
        height = MAP.metres(fortification?.colliderHeight ?? 0.8);
      const collider = MODEL_COLLIDERS.has(station.kind)
        ? makeInstallationCollider(gun)
        : isFixedDca(station.kind)
          ? makeInstallationCollider(parts.baseMesh)
          : boundsOf(
              station.x - radius,
              station.y,
              station.z - radius,
              station.x + radius,
              station.y + height,
              station.z + radius,
            );
      ctx.colliders.push(collider);
      parts.collider = collider;
      const person = ctx.humanoid();
      person.scaling.setAll(1.8 / 2.46);
      person.position.fromArray(parts.seat || [0, -0.75, 1]);
      eulerRotation(person).y = Math.PI;
      person.parent = parts.yaw || gun;
      person.setEnabled(false);
      parts.person = person;
      parts.shotAt = 0;
      ctx.turrets[stationIndex] = gun;
    }
  }
  async function chooseEquipment(index: number) {
    if (ctx.vehicleBusy || ctx.boardingBusy || ctx.boardingSelectionBusy) return;
    ctx.localPlayer.selectedEquipment = index;
    ctx.boardingOpen = false;
    ctx.boardingSelectionBusy = true;
    const timing = ctx.beginBoardingFeedback('dca', ctx.stationLabel(ctx.stations[index]));
    ctx.releaseMouse();
    renderPaper();
    try {
      timing.mark('request');
      const response = await ctx.api('equipment-select', {
        id: ctx.id,
        station: index,
        ground: ctx.groundReport(),
      });
      timing.mark('confirmed');
      ctx.accept(response);
      ctx.boardingOpen = pilotOf(ctx.snap, ctx.id)?.post.equipmentBoarding?.station === index;
      renderPaper();
    } catch (error) {
      ctx.boardingOpen = false;
      ctx.notify((error as Error).message, 3);
      renderPaper();
    } finally {
      ctx.boardingSelectionBusy = false;
      renderPaper();
      ctx.finishBoardingFeedback(timing, ctx.boardingOpen ? 'ready' : 'failed');
    }
  }
  function toggleShop() {
    if (ctx.$('shop').classList.contains('hidden') && ctx.heavenRefuses()) return;
    if (ctx.flightTuningUI.opened || ctx.openPaperForm()) return;
    if (!ctx.joined || ctx.localPlayer.respawnAt || ctx.sheetOpen('papers')) return;
    if (ctx.placingEquipment) ctx.cancelPlacement();
    ctx.debugTools.cancel();
    const open = ctx.$('shop').classList.contains('hidden');
    ctx.$('shop').classList.toggle('hidden', !open);
    if (open) {
      ctx.releaseMouse();
      renderShop();
    } else ctx.captureMouse();
  }
  function renderShop() {
    if (!ctx.snap) return;
    showText(ctx.$('wallet'), ctx.snap.lab?.enabled ? '∞ $ · LAB' : ctx.snap.dollars + ' $');
    showText(
      ctx.$('shopBalance'),
      ctx.snap.lab?.enabled
        ? 'Ressources illimitées · Laboratoire'
        : ctx.snap.dollars + ' $ · Caisse commune',
    );
    const key = JSON.stringify([
      ctx.snap.dollars,
      ctx.snap.lab?.enabled,
      ctx.snap.equipment?.length,
      ctx.snap.purchases,
      !!ctx.localPlayer.vehicle,
      ctx.localPlayer.turret,
      ctx.selfBase()?.grounded,
      ctx.purchaseBusy,
    ]);
    if (ctx.$('shopItems').dataset.key === key) return;
    ctx.$('shopItems').dataset.key = key;
    ctx.$('shopItems').replaceChildren();
    for (const column of shopColumns()) {
      const section = document.createElement('section'),
        heading = document.createElement('h3');
      showText(heading, column.title);
      section.append(heading);
      for (const item of column.items)
        if (isKeyOf(SHOP, item)) section.append(shopCard(item, ctx.snap));
      ctx.$('shopItems').append(section);
    }
    // Debug mode: dummies and live enemies to place (debug-tools.ts).
    ctx.$('shopItems').classList.toggle('debugShop', !!ctx.snap.lab?.enabled);
    if (ctx.snap.lab?.enabled) ctx.$('shopItems').append(...ctx.debugTools.shopSections());
  }
  function shopPicture(item: ShopKey, holder: HTMLElement) {
    try {
      ctx.shopThumbs ||= new ShopThumbnails();
      ctx.shopThumbs.picture(item).then((url) => {
        if (!url) return;
        const img = new Image();
        img.alt = '';
        img.src = url;
        holder.replaceChildren(img);
      });
    } catch {
      // No second GPU context available: the card simply has no picture.
    }
  }
  function shopCard(item: ShopKey, snap: RoomSnapshot) {
    const profile = SHOP[item],
      card = document.createElement('button'),
      picture = document.createElement('div'),
      title = document.createElement('h4'),
      cost = document.createElement('strong'),
      owned =
        !ctx.localPlayer.vehicle &&
        snap.purchases.find((purchase) => purchase.owner === ctx.id && purchase.item === item),
      price = shopPrice(item, purchaseCount(snap, item), snap.balance);
    card.type = 'button';
    card.className = 'shopCard';
    card.dataset.item = item;
    picture.className = 'shopPicture';
    shopPicture(item, picture);
    showText(title, profile.name);
    showText(cost, owned ? 'Déjà payé · Reprendre la pose' : price + ' $');
    card.disabled =
      ctx.purchaseBusy ||
      (!owned && snap.dollars < price) ||
      (!ctx.localPlayer.vehicle &&
        (ctx.localPlayer.turret >= 0 || ctx.selfBase()?.grounded === false));
    card.onclick = () => {
      if (owned) ctx.beginPlacement(owned);
      else ctx.purchaseUI.open(item, pilotOf(ctx.snap, ctx.id));
    };
    card.append(picture, title, cost);
    return card;
  }
  function renderDeliveries() {
    const active = new Set();
    for (const delivery of ctx.snap?.deliveries || []) {
      active.add(delivery.token);
      let model = deliveryModels.get(delivery.token);
      if (!model) {
        model = deliveryModel();
        deliveryModels.set(delivery.token, model);
      }
      model.position.set(
        delivery.x,
        deliveryHeightAt(delivery, Date.now() + ctx.clockOffset),
        delivery.z,
      );
    }
    for (const [token, model] of deliveryModels)
      if (!active.has(token)) {
        model.dispose(false, false);
        deliveryModels.delete(token);
      }
  }
  function toggleBank() {
    if (ctx.spectating) return;
    if (!ctx.bankUI.opened && ctx.heavenRefuses()) return;
    const form = ctx.openPaperForm();
    if (ctx.flightTuningUI.opened || (form && form !== ctx.bankUI)) return;
    if (!ctx.joined || ctx.boardingBusy || ctx.boardingSelectionBusy) return;
    if (ctx.bankUI.opened) ctx.bankUI.close();
    else ctx.bankUI.open();
  }
  // The page's buttons for the paper dossier, the shop, the bank and the parachute.
  ctx.$('paperClose').onclick = (event) => {
    if (ctx.boardingBusy) return;
    ctx.boardingOpen = false;
    ctx.clearSignature();
    ctx.paperContext = '';
    if (ctx.localPlayer.respawnAt) ctx.paperSuppressed = true;
    renderPaper();
    if (event?.isTrusted) ctx.captureMouse();
  };
  ctx.$('signSubmit').onclick = submitPaper;
  ctx.$('shopOpen').onclick = toggleShop;
  ctx.$('shopClose').onclick = toggleShop;
  ctx.$('bankOpen').onclick = toggleBank;
  ctx.$('parachuteToggle').onclick = () => {
    if (toggleParachute(ctx.selfBase())) renderShop();
  };
  return {
    paperInkHint,
    paperSource,
    renderPaper,
    submitPaper,
    reconcileEquipment,
    chooseEquipment,
    toggleShop,
    renderShop,
    shopPicture,
    renderDeliveries,
    toggleBank,
  };
}

/** The functions this module gives the game. */
export type EconomyFrame = ReturnType<typeof createEconomyFrame>;
