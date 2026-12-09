// How a vehicle is named on its hull, as its recipe declares it (`livery`).

/**
 * Where a vehicle's name plates sit, on both sides of its fuselage (model units): plate width,
 * distance from the axis, height, and position along the hull for each seat (`along`), else
 * `alongOthers`. Fuselage centre 0.31 high on the fighter, 0.5 on the bomber.
 */
export interface Nameplate {
  width: number;
  side: number;
  height: number;
  along: Readonly<Record<string, number>>;
  alongOthers: number;
}
/** A vehicle's name plates, when they differ from the defaults. */
export interface Livery {
  nameplate?: Nameplate;
}
