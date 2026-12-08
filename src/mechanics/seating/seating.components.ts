// A vehicle's crew seats: the recipe's `seating` part, and the component its entity carries
// from its arrival in the room (src/mechanics/vehicle/server/room-vehicles.entities.ts).
import { Refs } from '../../engine/ecs/ecs.ts';
import type { SeatPost } from './seat-posts.rules.ts';

/** A recipe's `seating` part: its seats are those of its posts, in order. */
export interface SeatingSpec {
  /** The posts aimed at to board it (src/mechanics/seating/seat-posts.rules.ts). */
  readonly posts: readonly SeatPost[];
  /** The pilot gets in and out on the left (the pilot's door is otherwise on the right). */
  readonly leftDoor?: true;
  /**
   * Half-width of the fuselage (centreline to hull side, reference metres) of an aircraft whose
   * `span` is the wing or rotor span: the door stands beside the hull, not at the wingtip, so
   * that a vehicle parked at the edge of the void can still be left. Without it, half the
   * `span` (the body width of a ground vehicle or of the Castor volant).
   */
  readonly hullHalfWidth?: number;
}

/** The vehicle has crew seats, as its recipe's `seating` gives them. */
export const Seating = new Refs<SeatingSpec>();
