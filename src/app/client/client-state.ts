// The game's changing state on this client, held by the `game` object of client.ts beside its
// accessors to constants and functions. The modules moved out of client.ts read it through
// their context (docs/code-structure.md). Fields will leave it as their domain becomes ECS
// entities and components of the client world (docs/ecs.md).
import type { SignaturePoint } from '../../economy/client/purchase.ts';
import type { Pilot } from '../../player/pilot.ts';
import type { CombatTarget } from '../../combat/client/combat-frame.ts';
import type { PaperSubmission } from '../../economy/client/economy-frame.ts';
import type { SeatRequest } from '../../vehicles/room-vehicle.ts';
import type { PlacementPoint } from '../../economy/equipment.ts';
import type { PurgatoryPost } from '../../purgatory/client/purgatory-frame.ts';
import type { ObservationRealm } from '../../player/client/life.ts';
import type { Arena } from '../../office/walk-arena.ts';
import type { AimedPost } from '../../vehicles/client/post-aim.ts';
import type { EquipmentStation } from '../../economy/equipment.ts';
import type * as THREE from 'three/webgpu';
import type { SolidQuery } from '../../engine/physics/solid-query.ts';
import type { WalkerWorld } from '../../engine/physics/walker-world.ts';
import type { InsectHitboxes } from '../../creatures/insect-hitboxes.ts';
import type { SkyTargets } from '../../combat/sky-targets.ts';
import type { ShopThumbnails } from '../../economy/client/shop-thumbs.ts';
import type { UdpClient } from '../../engine/net/udp-client.ts';
import type { createOffice } from '../../office/office.ts';
import type { FlightTuning } from '../../vehicles/flight-tuning.ts';
import type { PlanarPoint } from '../../office/sky-passage.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';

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
  frameTargets: CombatTarget[] | null;
  /** Model of the vehicle this player flies or drives. */
  me: THREE.Object3D;
  prev: number;
  acc: number;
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
  peerMotion: UdpClient | null;
  transport: 'udp' | 'tcp';
  // Observation and death
  spectating: boolean;
  observationCamera: THREE.PerspectiveCamera | null;
  observationRealm: ObservationRealm;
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
  baseArena: Arena | null;
  baseRevision: number;
  baseAudioSeq: number;
  soulArena: Arena | null;
  soulArenaRevision: number;
  soulEventSeen: number;
  soulBody: { x: number; z: number; vx: number; vz: number; face: number } | null;
  appearanceIndex: { pilots: readonly Pilot[] | undefined | null; byId: Map<string, unknown> };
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
  paperSubmission: PaperSubmission | null;
  signatureForm: number;
  signaturePoints: SignaturePoint[];
  signaturePointer: number | null;
  activeTransfer: SeatRequest | null;
  // Purchases and placement
  purchaseBusy: boolean;
  placementKind: string;
  placingEquipment: boolean;
  placementCandidate: PlacementPoint | null;
  placementToken: string | null;
  ghost: THREE.Object3D;
  shopThumbs: ShopThumbnails | undefined;
}
