// The game's changing state on this client, the base of the `game` object that client.ts
// assembles: the modules read it through their context (docs/code-structure.md). Fields will
// leave it as their domain becomes ECS entities and components of the client world (docs/ecs.md).
import type { CombatTarget } from '../../mechanics/projectile/client/combat.frame.ts';
import type { PaperSubmission } from '../../mechanics/shop/client/economy.frame.ts';
import type { SeatRequest } from '../../mechanics/vehicle/room-vehicle.components.ts';
import type { PlacementPoint } from '../../mechanics/shop/shop.rules.ts';
import type { PurgatoryPost } from '../../mechanics/purgatory-queue/client/purgatory.frame.ts';
import type { ObservationRealm } from '../../mechanics/player/client/life.frame.ts';
import type { Arena } from '../../mechanics/walking/walk-arena.components.ts';
import type { AimedPost } from '../../mechanics/turret/client/post-aim.frame.ts';
import type { EquipmentStation } from '../../mechanics/shop/shop.rules.ts';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { createGameWorld, type GameWorld } from '../../engine/ecs/ecs.ts';
import type { Havok } from '../../engine/physics/havok.ts';
import { ServerClock } from '../../engine/net/server-clock.ts';
import type { LocalPlayer } from '../../mechanics/player/local-player.components.ts';
import { FLAK } from '../../common/scale.ts';
import { MOBILE_FUSE } from '../../mechanics/turret/mobile-flak.rules.ts';
import {
  resetTopCursor,
  TOP_VIEW_HEIGHT,
  type TopCursor,
} from '../../mechanics/builder/client/top-view.view.ts';
import { AIR_VIEW_HEIGHT } from '../../mechanics/delivery/airdrop.rules.ts';
import {
  GROUND_VIEW_DISTANCE,
  GROUND_VIEW_PITCH,
} from '../../mechanics/walking/personal-aim.rules.ts';
import { GroundMotionTrack } from '../../mechanics/ground-walk/ground-motion.rules.ts';
import { GunSalvos } from '../../mechanics/machine-gun/salvos.rules.ts';
import type { FlyingRound } from '../../mechanics/machine-gun/client/gunfire.frame.ts';
import { loadFlightTuning } from '../../mechanics/flight/flight-tuning.rules.ts';
import type { SkyTargets } from '../../mechanics/projectile/sky-targets.rules.ts';
import type { ShopThumbnails } from '../../catalog/client/shop-thumbs.ts';
import type { GameConnection } from '../../engine/net/game-connection.ts';
import type { createOffice } from '../../world/office/office.view.ts';
import type { FlightTuning } from '../../mechanics/flight/flight-tuning.rules.ts';
import type { PlanarPoint } from '../../mechanics/base/sky-passage.rules.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';

export interface ClientState {
  // Storage and settings
  flightStorage: Storage | undefined;
  flightTuning: FlightTuning;
  // Scene and physics
  /** The client's one ECS world (docs/ecs.md): the room's vehicles, the swarm and the souls
   * of the purgatory's queue are its entities, each with the systems of its view. */
  clientWorld: GameWorld;
  office: ReturnType<typeof createOffice>;
  havok: Havok | null;
  frameIndex: number;
  skyTargets: SkyTargets | null;
  skyTargetsFrame: number;
  frameTargets: CombatTarget[] | null;
  /** Model of the vehicle this player flies or drives. */
  me: TransformNode;
  /** When the last frame started (performance.now(), milliseconds). */
  lastFrameAt: number;
  /** Frame time not yet simulated by the fixed 1/120 s physics steps. */
  physicsBacklogSeconds: number;
  // Connection and snapshots
  joined: boolean;
  id: string;
  room: string;
  snap: RoomSnapshot | null;
  clockOffset: number;
  lastSnap: number;
  reconnecting: boolean;
  identityKey: string | null;
  /** The connection to the server: UDP, or its TCP fallback. */
  peerMotion: GameConnection | null;
  // Observation and death
  spectating: boolean;
  observationCamera: TargetCamera | null;
  observationRealm: ObservationRealm;
  deathPending: boolean;
  deathSequence: {
    start: number;
    ghost: TransformNode;
    from: Vector3;
    sent: boolean;
    arrived: number;
  } | null;
  enteringPurgatory: boolean;
  // Combat
  localKills: Set<number>;
  localEnemyDamage: Map<number, number>;
  lastWave: number;
  damageSeen: number;
  shotSequence: number;
  roundsFired: number;
  spitSoundAt: number;
  nextRapidImpactReport: number;
  // Arenas
  baseArena: Arena | null;
  baseRevision: number;
  baseAudioSeq: number;
  soulArena: Arena | null;
  soulArenaRevision: number;
  soulEventSeen: number;
  soulBody: { x: number; z: number; vx: number; vz: number; face: number } | null;
  // Vehicles and posts
  vehicleBusy: boolean;
  boardingOpen: boolean;
  boardingBusy: boolean;
  boardingSelectionBusy: boolean;
  flightEntry: PlanarPoint | null;
  stations: EquipmentStation[];
  aimedPost: AimedPost | null;
  shownPost: string | null;
  aimedPurgatory: PurgatoryPost | null;
  crewRenderKey: string;
  reticleKey: string;
  skyView: boolean;
  // The local player (vehicle, seat, turret, on foot, life, aims, views)
  localPlayer: LocalPlayer;
  turretAim: { yaw: number; pitch: number };
  heliTurretAim: { yaw: number; pitch: number };
  /** Where this player was at the last frame (bodies are gone once the death is known). */
  lastSelfPosition: Vector3;
  spawnPos: Vector3;
  /** Velocity and angular velocity of the vehicle this player drives. */
  velocity: Vector3;
  omega: Vector3;
  /** Shared ground camera: yaw is world-space in both scenes; baseIntent maps back to deck coordinates. */
  groundView: {
    yaw: number;
    pitch: number;
    distance: number;
    scene: string;
    pointer: number | null;
    x: number;
    y: number;
  };
  topCursor: TopCursor;
  // Shared views of the world
  /** Bodies drawn on the office deck, by player. */
  basePeople: Map<string, TransformNode>;
  turrets: (TransformNode | null)[];
  /** Rounds in flight, own and others'. */
  trails: FlyingRound[];
  gunSalvos: GunSalvos;
  groundMotion: GroundMotionTrack;
  serverClock: ServerClock;
  /** Effects of the snapshot already played, by id. */
  effectSeen: Set<number | string>;
  // Input
  keys: Record<string, boolean>;
  keyBindings: Map<string, string>;
  freeLook: { yaw: number; pitch: number };
  mouseDirection: Vector3;
  mouseCameraQ: Quaternion;
  mouseFire: boolean;
  uiWeaponFire: boolean;
  mousePrevious: [number, number] | null;
  aimMouse: [number, number] | null;
  walkingSight: boolean;
  // Messages and HUD
  msgUntil: number;
  entryNoticeWave: number;
  lastCountdownTick: number | null;
  lastSwarmAudioAt: number;
  activeSwarmAudioKeys: Set<string>;
  // Paper, signature and transfers
  paperContext: string;
  paperShown: boolean;
  paperLingerUntil: number;
  paperLingerTimer: ReturnType<typeof setTimeout> | 0;
  paperSuppressed: boolean;
  paperSubmission: PaperSubmission | null;
  signatureForm: number;
  activeTransfer: SeatRequest | null;
  // Purchases and placement
  purchaseBusy: boolean;
  placementKind: string;
  placingEquipment: boolean;
  placementCandidate: PlacementPoint | null;
  placementToken: string | null;
  shopThumbs: ShopThumbnails | undefined;
}

/**
 * The state of a client that has just started, without its office and its plane (built with the
 * stage).
 */
export function createClientState(): Omit<ClientState, 'office' | 'me'> {
  let flightStorage: Storage | undefined;
  try {
    flightStorage = localStorage;
  } catch {
    // Private browsing may disable localStorage entirely.
  }
  return {
    flightTuning: loadFlightTuning(flightStorage),
    clientWorld: createGameWorld(),
    flightStorage,
    frameIndex: 0,
    joined: false,
    id: '',
    snap: null,
    clockOffset: 0,
    lastSnap: 0,
    room: '',
    spectating: false,
    observationCamera: null,
    observationRealm: 'office',
    deathPending: false,
    localKills: new Set(),
    localEnemyDamage: new Map(),
    lastWave: -1,
    vehicleBusy: false,
    damageSeen: 0,
    shotSequence: 0,
    baseArena: null,
    baseRevision: -1,
    baseAudioSeq: 0,
    boardingOpen: false,
    boardingBusy: false,
    boardingSelectionBusy: false,
    paperContext: '',
    soulArena: null,
    soulArenaRevision: -1,
    soulEventSeen: 0,
    reconnecting: false,
    identityKey: null,
    peerMotion: null,
    mouseFire: false,
    uiWeaponFire: false,
    mousePrevious: null,
    aimMouse: null,
    walkingSight: false,
    msgUntil: 0,
    paperShown: false,
    paperLingerUntil: 0,
    paperLingerTimer: 0,
    soulBody: null,
    signatureForm: -1,
    paperSuppressed: true,
    paperSubmission: null,
    activeTransfer: null,
    skyView: false,
    flightEntry: null,
    aimedPurgatory: null,
    stations: [],
    aimedPost: null,
    shownPost: null,
    entryNoticeWave: -1,
    roundsFired: 0,
    spitSoundAt: -Infinity,
    skyTargets: null,
    skyTargetsFrame: -1,
    nextRapidImpactReport: 0,
    havok: null,
    frameTargets: null,
    lastCountdownTick: null,
    lastSwarmAudioAt: -Infinity,
    activeSwarmAudioKeys: new Set(),
    lastFrameAt: 0,
    physicsBacklogSeconds: 0,
    placementKind: 'dca',
    placingEquipment: false,
    placementCandidate: null,
    purchaseBusy: false,
    placementToken: null,
    shopThumbs: undefined,
    crewRenderKey: '',
    reticleKey: '',
    deathSequence: null,
    enteringPurgatory: false,
    localPlayer: {
      selectedVehicle: null,
      selectedSeat: 'pilot',
      flakRange: FLAK.range,
      selectedShell: 'he',
      missilePressed: false,
      mobileProximity: MOBILE_FUSE.initial,
      selectedEquipment: null,
      castorTacticalView: false,
      topViewHeight: TOP_VIEW_HEIGHT,
      airViewOn: false,
      airViewHeight: AIR_VIEW_HEIGHT,
      optimisticExitPending: false,
      wing: 1,
      engine: 1,
      heliCollective: 0,
      heliRotorPower: 1,
      cooldown: 0,
      shooting: false,
      damageCd: 0,
      vehicle: null,
      seat: null,
      turret: -1,
      onFoot: true,
      respawnAt: 0,
      hp: 100,
      landed: false,
      gas: 0.65,
    },
    turretAim: { yaw: 0, pitch: 0.2 },
    heliTurretAim: { yaw: 0, pitch: -0.1 },
    lastSelfPosition: new Vector3(),
    spawnPos: new Vector3(-48, 16, 62),
    velocity: new Vector3(),
    omega: new Vector3(),
    groundView: {
      yaw: 0,
      pitch: GROUND_VIEW_PITCH,
      distance: GROUND_VIEW_DISTANCE.initial,
      scene: '',
      pointer: null,
      x: 0,
      y: 0,
    },
    topCursor: resetTopCursor({}),
    basePeople: new Map(),
    turrets: [],
    trails: [],
    gunSalvos: new GunSalvos(),
    groundMotion: new GroundMotionTrack(),
    serverClock: new ServerClock(),
    effectSeen: new Set(),
    keys: {},
    keyBindings: new Map(),
    freeLook: { yaw: 0, pitch: 0 },
    mouseDirection: new Vector3(0, 0, -1),
    mouseCameraQ: new Quaternion(),
  };
}
