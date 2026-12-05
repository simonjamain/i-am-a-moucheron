// Manned engineer structures, built from a Castor (docs/gameplay.md, « Défenses terrestres »).
export const FORTIFICATIONS = Object.freeze({
  antitank: Object.freeze({
    name: 'Canon anti-matériel',
    // Its name once built, as a post a player takes.
    postName: 'Canon lourd anti-matériel',
    cost: 14,
    hp: 180,
    ammo: 50,
    interval: 1.8,
    // Server shell (HEAVY.antitank): faster and harder-hitting than the tank HE
    // shell, with a much smaller blast.
    damage: 800,
    maxPerRoom: 8,
    // Map-unit radius swept by the player-scale howitzer (muzzle 3.4 m from the
    // axle, #113): placement spacing and collision box.
    footprint: 0.0105,
    // Height of the box players bump into (metres).
    colliderHeight: 2.2,
    // Its crew circle stands just outside the 3.4 m swept around the axle (office/sortie.ts).
    reach: { entryMetres: 4.5, accessMetres: 6 },
  }),
});
export type FortificationKind = keyof typeof FORTIFICATIONS;
export const isFortification = (kind: unknown): kind is FortificationKind =>
  Object.hasOwn(FORTIFICATIONS, kind as PropertyKey);
