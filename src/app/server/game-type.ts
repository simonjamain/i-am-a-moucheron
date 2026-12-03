// The type of the server's Game: the class of src/app/server/game.js with the methods each
// domain attaches to its prototype (src/<domain>/server/*-methods.ts).
import type { Game as GameCore } from './game.js';
import type { combatMethods } from '../../combat/server/combat-methods.ts';
import type { economyMethods } from '../../economy/server/economy-methods.ts';
import type { groundMethods } from '../../defenses/server/ground-methods.ts';
import type { purgatoryMethods } from '../../purgatory/server/purgatory-methods.ts';
import type { vehicleMethods } from '../../vehicles/server/vehicle-methods.ts';

export type Game = GameCore &
  typeof combatMethods &
  typeof economyMethods &
  typeof groundMethods &
  typeof purgatoryMethods &
  typeof vehicleMethods;
