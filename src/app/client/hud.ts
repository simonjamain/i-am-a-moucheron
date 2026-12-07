import { MOBILE_FUSE } from '../../mechanics/turret/mobile-flak.rules.ts';
import { stationPanel } from '../../mechanics/manned-gun/client/station-panels.hud.ts';
import { vehiclePanel } from '../../mechanics/vehicle/client/vehicle.hud.ts';
import type { Shell } from '../../mechanics/magazine/armament.rules.ts';

/** The vehicle fields read by the equipment HUD (a room vehicle or snapshot entry). */
export interface EquipmentVehicle {
  id: string;
  type: string;
  supplies?: { ammo?: Partial<Record<string, number>>; servicing?: unknown } | null;
}
/** What the player is using this frame, as client.ts gathers it. */
export interface EquipmentOptions {
  vehicle?: EquipmentVehicle | null;
  seat?: string | null;
  turret?: boolean;
  station?: string;
  stationAmmo?: number;
  dead?: boolean;
  hp?: number;
  speed?: number;
  altitude?: number;
  gas?: number;
  fuel?: number;
  ammo?: number;
  /** Rounds left in one of the vehicle's magazines, as this client predicts them. */
  rounds?: (magazine: string) => number;
  /** The vehicle's heavy weapon can fire again. */
  heavyReady?: (weapon: string) => boolean;
  shell?: Shell;
  range?: number;
  proximity?: number;
  ready?: boolean;
  stall?: boolean;
}
/** Two HUD rails: label, summary, then detail rows (shown while expanded). */
export interface EquipmentModel {
  scope: string;
  left: string[];
  right: string[];
  readout?: { metres: number; fraction: number };
  alert?: string;
  /** A change of this value opens the details (the loaded shell). */
  focus?: string;
}
type Side = 'left' | 'right';
interface Rail {
  side: Side;
  label: Element;
  summary: Element;
  details: Element;
}

function equipmentModel({
  vehicle,
  seat,
  turret = false,
  station = 'dca',
  stationAmmo = 0,
  dead = false,
  hp = 100,
  speed = 0,
  altitude = 0,
  gas = 0,
  fuel = 0,
  rounds = () => 0,
  heavyReady = () => true,
  shell = 'he',
  range = 300,
  proximity = MOBILE_FUSE.initial,
  ready = true,
  stall = false,
}: EquipmentOptions): EquipmentModel | null {
  if (dead || (!vehicle && !turret)) return null;
  const health = `${Math.round(hp)} PV`;
  if (turret)
    return stationPanel(station, { rounds: stationAmmo, ready, range, proximity, health });
  if (!vehicle) return null; // unreachable: no vehicle implies a turret
  const panel = vehiclePanel(vehicle.type, seat, {
    speed,
    altitude,
    gas,
    fuelSeconds: fuel,
    stall,
    health,
    servicing: !!vehicle.supplies?.servicing,
    shell,
    proximityReferenceMetres: proximity,
    rounds,
    ready: heavyReady,
  });
  return panel && { scope: vehicle.id + ':' + seat, ...panel };
}

export function equipmentHUD(options: EquipmentOptions): EquipmentModel | null {
  const model = equipmentModel(options);
  if (model)
    model.alert = [
      Math.floor((options.hp ?? 100) / 10),
      (options.fuel as number) < 30,
      !!options.stall,
      (options.ammo as number) < 1,
      !!options.vehicle?.supplies?.servicing,
    ].join(':');
  return model;
}

// Details open for a short time on meaningful changes; per-frame speed updates
// must not keep them expanded indefinitely.
export class ContextHUD {
  root: Element;
  rails: Rail[];
  clock: () => number;
  signature: string;
  until: number;
  constructor(root: Element, clock = () => performance.now()) {
    this.root = root;
    this.rails = (['left', 'right'] as const).map((side) => ({
      side,
      label: root.querySelector(`[data-hud="${side}-0"]`)!,
      summary: root.querySelector(`[data-hud="${side}-1"]`)!,
      details: root.querySelector(`[data-hud-details="${side}"]`)!,
    }));
    this.clock = clock;
    this.signature = '';
    this.until = 0;
  }
  update(model: EquipmentModel | null): void {
    this.root.classList.toggle('hidden', !model);
    if (!model) {
      this.signature = '';
      return;
    }
    const signature = JSON.stringify([
      model.scope,
      model.left[0],
      model.right[0],
      model.focus ?? null,
      model.readout?.metres,
      model.alert,
    ]);
    if (signature !== this.signature) {
      this.signature = signature;
      this.until = this.clock() + 2500;
    }
    this.root.classList.toggle('expanded', this.clock() < this.until);
    for (const { side, label, summary, details } of this.rails) {
      const values = model[side];
      if (label.textContent !== values[0]) label.textContent = values[0];
      if (summary.textContent !== values[1]) summary.textContent = values[1];
      const rows = values.length - 2;
      if (details.children.length !== rows) {
        details.replaceChildren(
          ...Array.from({ length: rows }, () => details.ownerDocument.createElement('p')),
        );
      }
      for (let index = 0; index < rows; index++) {
        const row = details.children[index];
        const value = values[index + 2];
        if (row.textContent !== value) row.textContent = value;
      }
    }
  }
  reveal(): void {
    this.until = this.clock() + 2500;
  }
}
