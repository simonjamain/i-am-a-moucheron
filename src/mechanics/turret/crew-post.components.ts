// What a crew seat (any seat but the pilot's and the Castor volant's passengers) gives the
// player who takes it. A vehicle recipe overrides the defaults of its seats (`crewPosts`); the
// client reads the result through src/mechanics/turret/client/crew-posts.rules.ts.

export interface CrewPost {
  /** Index of the gun mount the seat aims (`userData.turrets` of the model). */
  mount: number;
  /** Elevation limits of the aim (rad). */
  pitch: { min: number; max: number };
  /** Where the gun points when the player takes the seat (rad; yaw π looks backward). */
  rest: { yaw: number; pitch: number };
  /**
   * The view: over the gun (`gunner`), from under the belly (`belly`), through the heavy
   * gun's scope with the hull in view (`scope`), or the helicopter's chin turret (`chin`).
   */
  sight: 'gunner' | 'belly' | 'scope' | 'chin';
  /** The click fires the heavy gun; the machine gun is then on Space. */
  heavyGun?: boolean;
  /** C: look around through the scope without firing. */
  observe?: boolean;
  /** The barrel recoils after a heavy round. */
  recoil?: boolean;
  /** The camera takes the barrel's elevation (the flak gun's sight). */
  sightOnBarrel?: boolean;
  /** Space: the guided missile, a second press detonates it. */
  missile?: boolean;
  /** R: switches the heavy gun's shell (HE ↔ AP). */
  shells?: boolean;
  /** An anti-aircraft gun: flak elevation limits and a time fuse set with the wheel. */
  antiAir?: boolean;
}
