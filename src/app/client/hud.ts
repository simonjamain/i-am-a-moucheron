import { availableShell, HEAVY } from '../../combat/armament.ts';
import { FIXED_DCA } from '../../defenses/fixed-dca.ts';
import { FORTIFICATIONS } from '../../defenses/ground-fortifications.ts';
import { rangeReadout } from '../../combat/equipment-controls.ts';
import { MAP } from '../../common/scale.ts';
import { MOBILE_FUSE } from '../../vehicles/mobile-flak.ts';
import { formatDistance, formatSpeed } from '../../common/units.ts';
import type { Shell } from '../../combat/armament.ts';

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
}
type Side = 'left' | 'right';
interface Rail {
  side: Side;
  label: Element;
  summary: Element;
  details: Element;
}

const count = (value: number | undefined | null): number => Math.max(0, Math.floor(value || 0));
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
  ammo = 0,
  shell = 'he',
  range = 300,
  proximity = MOBILE_FUSE.initial,
  ready = true,
  stall = false,
}: EquipmentOptions): EquipmentModel | null {
  if (dead || (!vehicle && !turret)) return null;
  const health = `${Math.round(hp)} PV`;
  if (turret && station === 'antitank') {
    const fort = FORTIFICATIONS.antitank;
    return {
      scope: 'antitank',
      left: ['CANON LOURD', 'Élévation −5° à +40°', 'Pointage 45°/s', health],
      right: [
        'ARMEMENT',
        ready ? 'PRÊT' : 'RECHARGE',
        `Obus ${count(stationAmmo)}/${fort.ammo}`,
        `Impact : ${fort.damage} dégâts · rayon ${formatDistance(HEAVY.antitank.radius)}`,
      ],
    };
  }
  if (turret && station === 'dcaRapid')
    return {
      scope: station,
      left: ['DCA HAUTE CADENCE', health],
      right: [
        'ARMEMENT',
        `Balles ${count(stationAmmo)}/${FIXED_DCA.dcaRapid.ammo}`,
        '4 mitrailleuses',
      ],
    };
  if (turret && station === 'dcaHeavy')
    return {
      scope: station,
      left: ['FLAK LOURD', 'PROXIMITÉ', formatDistance(MAP.metres(proximity)), 'Molette', health],
      right: [
        'ARMEMENT',
        ready ? 'PRÊT' : 'RECHARGE',
        `Obus ${count(stationAmmo)}/${FIXED_DCA.dcaHeavy.ammo}`,
        `Souffle : ${formatDistance(HEAVY.dcaHeavy.radius)}`,
      ],
    };
  if (turret) {
    const readout = rangeReadout(range);
    return {
      scope: 'dca',
      left: ['FUSÉE', formatDistance(MAP.metres(readout.metres)), 'Shift + / Ctrl −', health],
      right: [
        'ARMEMENT',
        ready ? 'PRÊT' : 'RECHARGE',
        `Obus ${count(stationAmmo)}/${FIXED_DCA.dca.ammo}`,
        'Impact direct : 200 dégâts',
      ],
      readout,
    };
  }
  if (!vehicle) return null; // unreachable: no vehicle implies a turret
  if (vehicle.type === 'flyingcastor')
    return {
      scope: vehicle.id + ':' + seat,
      left: [
        seat === 'pilot' ? 'PILOTE' : 'PASSAGER',
        formatSpeed(speed),
        health,
        `Carburant ${Math.ceil(fuel)} s`,
      ],
      right: ['SOUTIEN', 'Ravitaillement 50 cm', 'G : larguer', 'V : vue verticale'],
    };
  if (vehicle.type === 'helicopter' || vehicle.type === 'flaktruck') {
    const ammoLoad = vehicle.supplies?.ammo || {};
    return {
      scope: vehicle.id + ':' + seat,
      left: [
        seat === 'pilot' ? 'CONDUITE' : 'VISÉE',
        formatSpeed(speed),
        health,
        `Carburant ${Math.ceil(fuel)} s`,
      ],
      right:
        vehicle.type === 'flaktruck'
          ? [
              'PROXIMITÉ',
              `${count(ammoLoad.proximity)} obus`,
              'Fusée armée à 0,3 s',
              `Molette : ${formatDistance(MAP.metres(MOBILE_FUSE.min))}–${formatDistance(MAP.metres(MOBILE_FUSE.max))}`,
            ]
          : seat === 'pilot'
            ? [
                'ROQUETTES',
                `${count(ammoLoad.rocket)}`,
                'Clic : tirer · C : observer',
                'Stationnaire assisté',
              ]
            : [
                'COPILOTE',
                `${count(ammoLoad.copilot)} balles · ${count(ammoLoad.missile)} missiles`,
                'Maj MG / Ctrl missile',
                'Clic : tir / détonation',
              ],
    };
  }
  const tank = vehicle.type === 'tank',
    supplies = vehicle.supplies?.ammo || {},
    service = vehicle.supplies?.servicing ? 'Ravitaillement en cours' : health,
    flight = [
      tank ? 'CONDUITE' : 'VOL',
      formatSpeed(speed),
      `Altitude ${formatDistance(altitude)} · Gaz ${Math.round(gas * 100)} %`,
      `Carburant ${Math.ceil(fuel)} s · ${stall && !tank ? 'DÉCROCHAGE' : service}`,
    ],
    active = availableShell(supplies, shell),
    heavy = count(active ? supplies[active] : undefined);
  if (tank && seat === 'cannon')
    return {
      scope: vehicle.id + ':' + seat,
      left: [
        'CANON',
        active ? active.toUpperCase() : 'VIDE',
        `HE ${count(supplies.he)} / AP ${count(supplies.ap)}`,
        `Shift HE / Ctrl AP · Clic : tirer · ${ready ? 'prêt' : 'recharge'}`,
      ],
      right: [
        'COAXIALE',
        `${count(ammo)}`,
        `Canon ${heavy} obus · ${health}`,
        'Espace : coaxiale · C maintenu : observer · Clic droit : zoom',
      ],
    };
  if (seat !== 'pilot')
    return {
      scope: vehicle.id + ':' + seat,
      left: ['VISÉE', tank ? '360°' : seat === 'tail' ? 'QUEUE' : 'DORSALE', health, service],
      right: [
        'MITRAILLEUSE',
        `${count(ammo)}`,
        tank ? 'Supérieure · 75 dégâts' : 'Réserve du poste',
        'Clic / Espace : tir · Clic droit : zoom',
      ],
    };
  return {
    scope: vehicle.id + ':' + seat,
    left: flight,
    right: [
      'ARMEMENT',
      supplies.bomb === undefined ? `${count(ammo)}` : `${count(supplies.bomb)} bombes`,
      supplies.bomb === undefined
        ? `Mitrailleuse · ${count(ammo)} balles`
        : `Espace : largage · ${ready ? 'prêt' : 'recharge'}`,
      supplies.pilot === undefined ? 'Espace maintenu : bombes' : `MG ${count(ammo)} · Clic`,
    ],
  };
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
      model.scope.endsWith(':cannon') ? model.left[1] : null,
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
