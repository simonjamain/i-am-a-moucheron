// The game's changing state on this client, held by the `game` object of client.ts beside its
// accessors to constants and functions. The modules moved out of client.ts read it through
// their context (docs/code-structure.md). Fields will leave it as their domain becomes ECS
// entities and components of the client world (docs/tasks/refactoring.md).
import type * as THREE from 'three/webgpu';
import type { SolidQuery } from '../../engine/physics/solid-query.ts';
import type { WalkerWorld } from '../../engine/physics/walker-world.ts';
import type { InsectHitboxes } from '../../creatures/insect-hitboxes.ts';
import type { SkyTargets } from '../../combat/sky-targets.ts';
import type { ShopThumbnails } from '../../economy/client/shop-thumbs.ts';
import type { PeerMotion } from '../../engine/net/network.ts';
import type { UdpClient } from '../../engine/net/udp-client.ts';
import type { createOffice } from '../../office/office.ts';
import type { FlightTuning } from '../../vehicles/flight-tuning.ts';
import type { PlanarPoint } from '../../office/sky-passage.ts';
import type { Shell } from '../../combat/armament.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';

/**
 * A value not typed yet (vehicle models, arenas, papers): named so that what is left to type
 * can be found. Snapshots are typed (`RoomSnapshot`, src/common/room-snapshot.ts).
 */
export type Untyped = any;

/** The local player's controls and situation (seat, views, aim), read by most systems. */
declare global {
  /** Set by the server's page when it relays motion itself (UDP, src/app/server/client-assets.ts). */
  var MOUCHERON_UDP: boolean | undefined;
}

export interface LocalPlayer {
  selectedVehicle: string | null;
  selectedSeat: string;
  flakRange: number;
  selectedShell: Shell;
  missilePressed: boolean;
  mobileProximity: number;
  selectedEquipment: number | null;
  castorTacticalView: boolean;
  topViewHeight: number;
  airViewOn: boolean;
  airViewHeight: number;
  optimisticExitPending: boolean;
  wing: number;
  engine: number;
  heliCollective: number;
  heliRotorPower: number;
  cooldown: number;
  shooting: boolean;
  damageCd: number;
  /** The vehicle this player is in, as the last snapshot gives it. */
  vehicle: Untyped;
  seat: string | null;
  turret: number;
  onFoot: boolean;
  respawnAt: number;
  hp: number;
  landed: boolean;
  gas: number;
}

export interface ClientState {
  // Storage and settings
  flightStorage: Storage | undefined;
  flightTuning: FlightTuning;
  storedPlan: string | null;
  storedAppearance: string | null;
  // Scene and physics
  office: ReturnType<typeof createOffice>;
  rapier: typeof import('@dimforge/rapier3d-compat') | null;
  solidWorld: SolidQuery | null;
  solidWorldSize: number;
  solidWorldFrame: number;
  frameIndex: number;
  walkWorld: WalkerWorld | null;
  walkWorldSize: number;
  walkWorldFrame: number;
  insectHitboxes: InsectHitboxes | null;
  skyTargets: SkyTargets | null;
  skyTargetsFrame: number;
  frameTargets: Untyped[] | null;
  /** Model of the vehicle this player flies or drives. */
  me: Untyped;
  prev: number;
  acc: number;
  // Connection and snapshots
  joined: boolean;
  id: string;
  room: string;
  snap: RoomSnapshot | null;
  clockOffset: number;
  lastSnap: number;
  pending: boolean;
  nextSync: number;
  reconnecting: boolean;
  identityKey: string | null;
  /** The UDP (or its TCP fallback) connection when the server runs one, WebRTC otherwise. */
  peerMotion: UdpClient | PeerMotion | null;
  signalSince: number;
  transport: 'udp' | 'tcp';
  // Observation and death
  spectating: boolean;
  observationCamera: THREE.PerspectiveCamera | null;
  observationRealm: string;
  deathPending: boolean;
  deathSequence: {
    start: number;
    ghost: THREE.Object3D;
    from: THREE.Vector3;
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
  baseArena: Untyped;
  baseRevision: number;
  baseAudioSeq: number;
  soulArena: Untyped;
  soulArenaRevision: number;
  soulEventSeen: number;
  soulBody: { x: number; z: number; vx: number; vz: number; face: number } | null;
  appearanceIndex: { pilots: Untyped; byId: Map<string, unknown> };
  // Vehicles and posts
  vehicleBusy: boolean;
  boardingOpen: boolean;
  boardingBusy: boolean;
  boardingSelectionBusy: boolean;
  flightEntry: PlanarPoint | null;
  stations: Untyped[];
  aimedPost: Untyped;
  shownPost: string | null;
  aimedPurgatory: Untyped;
  crewRenderKey: string;
  reticleKey: string;
  skyView: boolean;
  // Input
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
  paperSubmission: Untyped;
  signatureForm: number;
  signaturePoints: Untyped[];
  signaturePointer: number | null;
  activeTransfer: Untyped;
  // Purchases and placement
  purchaseBusy: boolean;
  placementKind: string;
  placingEquipment: boolean;
  placementCandidate: Untyped;
  placementToken: string | null;
  ghost: Untyped;
  shopThumbs: ShopThumbnails | undefined;
}
