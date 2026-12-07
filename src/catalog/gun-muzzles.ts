import { heavyDcaMuzzle } from '../elements/defenses/heavy-flak/heavy-flak.rules.ts';
import { howitzerMuzzle } from '../elements/defenses/antitank/howitzer.rules.ts';

type Muzzle = (
  station: { x: number; y: number; z: number },
  direction: readonly number[],
) => number[];
/** Where a fixed heavy gun's shell leaves its barrel, by the gun's kind and aim. */
export const GUN_MUZZLES: Readonly<Record<'antitank' | 'dcaHeavy', Muzzle>> = Object.freeze({
  antitank: howitzerMuzzle,
  dcaHeavy: heavyDcaMuzzle,
});
