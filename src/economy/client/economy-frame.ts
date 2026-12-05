// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { CONTRACTS } from './contracts.ts';
import { ContractBook } from './contracts.ts';
import { isKeyOf } from '../../engine/net/received.ts';
import type { Purchase } from './purchase.ts';
import type { Boarding } from '../../vehicles/client/boarding.ts';
import type { Arena } from '../../office/walk-arena.ts';
import type { EquipmentStation, ShopKey } from '../equipment.ts';
import type { SeatRequest } from '../../vehicles/room-vehicle.ts';
import type { PlacementFrame } from '../../defenses/client/placement-frame.ts';
import type { RoomApi } from '../../engine/net/room-command.ts';
import type { GameWorld } from '../../engine/ecs/ecs.ts';
import type { WalkBody } from '../../office/walk-arena.ts';
import type { OwnBodyReport } from '../../office/walk-arena.ts';
import type { ContractDoc } from './contracts.ts';
import type { OfficeCollider } from '../../office/office.ts';
import type { ControlFocus } from '../../common/control-focus.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { UpgradeUI } from '../../defenses/client/upgrade-ui.ts';
import type { VipPassUI } from '../../purgatory/client/vip-pass-ui.ts';
import type { GameSound } from '../../sound/client/game-sound.ts';
import type { FlightTuningUI } from '../../vehicles/client/flight-tuning-ui.ts';
import type { BankUI } from './bank-ui.ts';
import type { BedUI } from './bed-ui.ts';
import type { PurchaseUI } from './purchase-ui.ts';
import type { LocalPlayer } from '../../player/local-player.ts';
import { FORTIFICATIONS } from '../../defenses/ground-fortifications.ts';
import { MAP } from '../../common/scale.ts';
import { SEAT_NAMES } from '../../vehicles/fleet.ts';
import { SHOP } from '../equipment.ts';
import { ShopThumbnails } from './shop-thumbs.ts';
import * as THREE from 'three/webgpu';
import { VEHICLES } from '../../vehicles/fleet.ts';
import { baseWorld } from '../../office/base.ts';
import { contractKey } from './contracts.ts';
import { deliveryHeightAt } from '../delivery.ts';
import { deskOccupant } from '../../purgatory/purgatory-queue.ts';
import { isFixedDca } from '../../defenses/fixed-dca.ts';
import { isFortification } from '../../defenses/ground-fortifications.ts';
import { makeFixedDca } from '../../defenses/client/fixed-dca-model.ts';
import { makeFortificationStation } from '../../defenses/client/fortification-model.ts';
import { makeInstallationCollider } from './station-model.ts';
import { purchaseCount } from '../equipment.ts';
import { shopColumns } from '../shop-catalog.ts';
import { shopPrice } from '../equipment.ts';
import { stamp } from './paper-form.ts';
import { stationAccess } from '../../office/sortie.ts';
import { vehicleAccess } from '../../vehicles/fleet.ts';
import { pilotOf } from '../../player/pilot.ts';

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
  readonly clientWorld: GameWorld;
  readonly selfSoul: () => WalkBody | undefined;
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly accept: (reply: unknown, force?: boolean) => void;
  activeTransfer: SeatRequest | null;
  // Purchases and placement
  readonly api: RoomApi;
  readonly bankUI: BankUI;
  readonly bedUI: BedUI<RoomSnapshot>;
  readonly beginBoardingFeedback: Boarding['beginBoardingFeedback'];
  readonly beginPlacement: PlacementFrame['beginPlacement'];
  boardingBusy: boolean;
  boardingOpen: boolean;
  boardingSelectionBusy: boolean;
  readonly camera: THREE.PerspectiveCamera;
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
  readonly humanoid: (
    color?: THREE.ColorRepresentation,
    _unused?: boolean,
    appearance?: unknown,
  ) => THREE.Group;
  id: string;
  readonly inkReady: () => boolean;
  readonly installationModel: Boarding['installationModel'];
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
  readonly purchase: Purchase['purchase'];
  purchaseBusy: boolean;
  readonly purchaseUI: PurchaseUI;
  readonly redrawInk: () => void;
  readonly releaseMouse: () => void;
  room: string;
  readonly scene: THREE.Scene<THREE.Object3DEventMap>;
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
  readonly turrets: (THREE.Object3D | null)[];
  readonly upgradeUI: UpgradeUI;
  vehicleBusy: boolean;
  readonly vipUI: VipPassUI;
}

const documents: Readonly<Record<string, ContractDoc[][]>> = Object.fromEntries(
  ['equipment', 'boarding', 'purgatory', 'change', 'exchange-request', 'exchange-accept'].map(
    (context) => [context, CONTRACTS[contractKey(context)]],
  ),
);
export function createEconomyFrame(ctx: EconomyFrameContext) {
  const contractBook = new ContractBook();
  const deliveryModels = new Map<string, THREE.Object3D>();
  // Paper dossier (docs/ui-guidelines.md): every document is signed as it is; only
  // workshop orders ask for a motive.
  function paperInkHint() {
    return 'Signez librement dans le cadre';
  }
  function paperSource() {
    if (ctx.localPlayer.respawnAt) return { x: 0, y: 1.5, z: -1 };
    return ctx.camera.position
      .clone()
      .add(new THREE.Vector3(0, 0, -MAP.metres(2)).applyQuaternion(ctx.camera.quaternion));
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
        index = pilot?.state.equipmentBoarding?.paper || 0;
        eligible =
          ctx.boardingOpen &&
          pilot?.state.equipmentBoarding?.station === ctx.localPlayer.selectedEquipment &&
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
      !ctx.bankUI.opened &&
      !ctx.bedUI.opened &&
      !ctx.purchaseUI.opened &&
      !ctx.vipUI.opened &&
      !ctx.upgradeUI.opened &&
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
          (pilot?.state.boarding?.token || pilot?.state.equipmentBoarding?.token || '');
    if (ctx.paperContext !== key) {
      ctx.$('paperStamp').classList.remove('printed', 'refused');
      ctx.paperContext = key;
      ctx.signatureForm = index;
      ctx.$('paperMessage').textContent = '';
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
    ctx.$('paperTitle').textContent = doc.title;
    ctx.$('paperCode').textContent = doc.code + ' / ' + ctx.room;
    ctx.$('paperIssuer').textContent =
      context !== 'purgatory'
        ? 'Base Alpha · Service des mini-pilotes'
        : 'Guichet de Saint Pierre · Service des âmes';
    ctx.$('paperBody').textContent = doc.text;
    ctx.$('paperOwner').textContent = pilot?.name || 'Pilote';
    ctx.$('paperVehicle').textContent = ctx.activeTransfer
      ? SEAT_NAMES[ctx.activeTransfer.from_seat as keyof typeof SEAT_NAMES] +
        ' ↔ ' +
        SEAT_NAMES[ctx.activeTransfer.to_seat as keyof typeof SEAT_NAMES]
      : context === 'equipment'
        ? ctx.stationLabel(ctx.stations[ctx.localPlayer.selectedEquipment ?? -1])
        : context === 'boarding'
          ? (VEHICLES[
              ctx.snap.vehicles?.find((vehicle) => vehicle.id === ctx.localPlayer.selectedVehicle)
                ?.type as keyof typeof VEHICLES
            ]?.name || 'Appareil') +
            ' · ' +
            SEAT_NAMES[ctx.localPlayer.selectedSeat as keyof typeof SEAT_NAMES]
          : 'Retour à la base Alpha';
    ctx.$('paperProgress').textContent = `${index + 1} sur ${total}`;

    ctx.$<HTMLButtonElement>('signSubmit').disabled = !ctx.inkReady() || ctx.boardingBusy;
    ctx.$('signSubmit').textContent = ctx.boardingBusy
      ? 'Signature apposée…'
      : context !== 'purgatory' && index === 1
        ? 'Signer et monter à bord →'
        : context === 'purgatory' && index === 2
          ? 'Signer et revenir à la base →'
          : 'Déposer le document signé →';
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
    ctx.$('paperMessage').textContent = 'Signature apposée · Transmission du document';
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
      ctx.$('paperMessage').textContent = 'Document validé · Classé dans votre dossier';
      ctx.paperLingerUntil = performance.now() + 900;
    } catch (error) {
      ctx.clearSignature();
      ctx.$('paperStamp').classList.remove('printed', 'refused');
      ctx.$('paperMessage').textContent = (error as Error).message;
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
        next[turretIndex].kind !== ctx.turrets[turretIndex]?.userData.kind ||
        next[turretIndex].slot !== ctx.turrets[turretIndex]?.userData.slot
      ) {
        const gun = ctx.turrets[turretIndex];
        if (!gun) continue;
        ctx.scene.remove(gun);
        // Meshy geometry (howitzer, Castor parts) is shared by every instance.
        gun.traverse(
          (part) => part.userData.meshyShared || (part as THREE.Mesh).geometry?.dispose(),
        );
        const at = ctx.colliders.indexOf(gun.userData.collider);
        if (at >= 0) ctx.colliders.splice(at, 1);
        gun.userData.highlight?.dispose();
        ctx.turrets[turretIndex] = null;
      }
    ctx.stations = next;
    for (const [stationIndex, station] of ctx.stations.entries()) {
      if (ctx.turrets[stationIndex] || station.kind === 'retired') continue;
      const gun = isFixedDca(station.kind)
        ? makeFixedDca(THREE, { ...station, kind: station.kind })
        : isFortification(station.kind)
          ? makeFortificationStation(THREE, station)
          : ctx.installationModel(station);
      ctx.scene.add(gun);
      gun.rotation.y = station.angle || 0;
      gun.userData.kind = station.kind;
      gun.userData.slot = station.slot;
      const fortification = isFortification(station.kind) ? FORTIFICATIONS[station.kind] : null;
      const radius = fortification?.footprint ?? MAP.metres(2),
        height = MAP.metres(fortification?.colliderHeight ?? 0.8);
      const collider = MODEL_COLLIDERS.has(station.kind)
        ? makeInstallationCollider(THREE, gun)
        : isFixedDca(station.kind)
          ? makeInstallationCollider(THREE, gun.userData.baseMesh)
          : new THREE.Box3(
              new THREE.Vector3(station.x - radius, station.y, station.z - radius),
              new THREE.Vector3(station.x + radius, station.y + height, station.z + radius),
            );
      ctx.colliders.push(collider);
      gun.userData.collider = collider;
      const person = ctx.humanoid('#91b4a0');
      person.scale.setScalar(1.8 / 2.46);
      person.position.fromArray(gun.userData.seat || [0, -0.75, 1]);
      person.rotation.y = Math.PI;
      (gun.userData.yaw || gun).add(person);
      person.visible = false;
      gun.userData.person = person;
      gun.userData.shotAt = 0;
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
      ctx.boardingOpen = pilotOf(ctx.snap, ctx.id)?.state.equipmentBoarding?.station === index;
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
    if (
      ctx.flightTuningUI.opened ||
      ctx.bankUI.opened ||
      ctx.bedUI.opened ||
      ctx.purchaseUI.opened ||
      ctx.vipUI.opened ||
      ctx.upgradeUI.opened
    )
      return;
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
    ctx.$('wallet').textContent = ctx.snap.lab?.enabled ? '∞ $ · LAB' : ctx.snap.dollars + ' $';
    ctx.$('shopBalance').textContent = ctx.snap.lab?.enabled
      ? 'Ressources illimitées · Laboratoire'
      : ctx.snap.dollars + ' $ · Caisse commune';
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
      heading.textContent = column.title;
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
      ctx.shopThumbs ||= new ShopThumbnails(THREE);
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
    title.textContent = profile.name;
    cost.textContent = owned ? 'Déjà payé · Reprendre la pose' : price + ' $';
    card.disabled =
      ctx.purchaseBusy ||
      (!owned && snap.dollars < price) ||
      (['placement', 'vehicle'].includes(profile.kind) &&
        !ctx.localPlayer.vehicle &&
        (ctx.localPlayer.turret >= 0 || ctx.selfBase()?.grounded === false));
    card.onclick = () => {
      if (['placement', 'vehicle'].includes(profile.kind)) {
        if (owned) ctx.beginPlacement(owned);
        else ctx.purchaseUI.open(item, pilotOf(ctx.snap, ctx.id));
      } else ctx.purchase(item);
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
        model = new THREE.Group();
        const crate = new THREE.Mesh(
          new THREE.BoxGeometry(MAP.metres(4), MAP.metres(3), MAP.metres(4)),
          new THREE.MeshStandardMaterial({ color: '#bb8c44' }),
        );
        model.add(crate);
        const canopy = new THREE.Mesh(
          new THREE.SphereGeometry(MAP.metres(5), 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
          new THREE.MeshStandardMaterial({ color: '#e2d6ad', side: THREE.DoubleSide }),
        );
        canopy.position.y = MAP.metres(7);
        model.add(canopy);
        ctx.scene.add(model);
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
        ctx.scene.remove(model);
        model.traverse((part) => {
          const mesh = part as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
          mesh.geometry?.dispose();
          mesh.material?.dispose();
        });
        deliveryModels.delete(token);
      }
  }
  function toggleBank() {
    if (ctx.spectating) return;
    if (!ctx.bankUI.opened && ctx.heavenRefuses()) return;
    if (
      ctx.flightTuningUI.opened ||
      ctx.bedUI.opened ||
      ctx.purchaseUI.opened ||
      ctx.vipUI.opened ||
      ctx.upgradeUI.opened
    )
      return;
    if (!ctx.joined || ctx.boardingBusy || ctx.boardingSelectionBusy) return;
    if (ctx.bankUI.opened) ctx.bankUI.close();
    else ctx.bankUI.open();
  }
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
