// A soul of the purgatory's queue, as the room keeps it and its snapshots send it.

/** A soul's record, as the room keeps it and its snapshots send it. */
export interface Soul {
  id: number;
  room: string;
  kind: 'player' | 'enemy';
  /** The player's id, or the insect's (`wave:index`) or staff member's (`staff:role`). */
  entity: string;
  name: string;
  realm: string;
  /** Enemy type (src/waves/waves.ts), or the staff role. */
  enemy_type: string;
  place: number;
  /** Forms signed at the desk. */
  paper: number;
  status: 'waiting' | 'gone';
  /** Damage taken in the queue (staff souls only). */
  damage: number;
  /** Holds the VIP lane pass. */
  vip?: boolean;
  /** Where a player who stepped out on the cloud appears in the arena. */
  spawn?: { x: number; z: number };
}
