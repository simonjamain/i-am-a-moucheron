// The player of this browser: its controls and situation, held by the client's `game`
// (src/app/client/client.ts) and read by most client systems.
import type { Shell } from '../combat/armament.ts';
import type { SnapshotVehicleRecord } from '../common/room-snapshot.ts';

/** The local player's controls and situation (seat, views, aim), read by most systems. */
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
  vehicle: SnapshotVehicleRecord | null;
  seat: string | null;
  turret: number;
  onFoot: boolean;
  respawnAt: number;
  hp: number;
  landed: boolean;
  gas: number;
}
