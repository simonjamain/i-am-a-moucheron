// What a vehicle's recipe tells the paperwork (`paperwork`).
import type { SeatName } from '../vehicle/vehicle-profile.components.ts';

/** How the forms of a vehicle's crew posts (boarding, seat change) name them. */
export interface CrewPaperwork {
  /** The role each seat signs for; every passenger seat signs as `passenger`. */
  readonly roles: Readonly<Partial<Record<SeatName | 'passenger', string>>>;
  /** The paragraph its forms end with, when not the office's usual reminder. */
  readonly note?: string;
}
