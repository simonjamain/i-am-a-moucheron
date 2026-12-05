import type { Three } from '../../common/types.ts';
import { tsl, type Node } from './gpu-passes.ts';

// Shared TSL building blocks of every volumetric cloud (sky clouds, floor cloud): value
// noise, fractal noise, two-lobe Henyey-Greenstein phase. Written as plain functions that
// build nodes: octave counts are known when a shader is built, so the loops are unrolled.

export interface CloudNodes {
  hash3(point: Node): Node;
  noise(point: Node): Node;
  /** Fractal Brownian motion with a fixed number of octaves (at most 4). */
  fbm(point: Node, octaves: number): Node;
  /** Henyey-Greenstein phase function. */
  henyeyGreenstein(cosine: Node, anisotropy: number): Node;
}

export function cloudNodes(THREE: Three): CloudNodes {
  const { Fn, float, vec3, mix } = tsl(THREE);
  const hash3 = Fn(([input]: Node[]) => {
    const cell = input.mul(0.3183099).add(0.1).fract().mul(17).toVar();
    return cell.x.mul(cell.y).mul(cell.z).mul(cell.x.add(cell.y).add(cell.z)).fract();
  });
  const noise = Fn(([x]: Node[]) => {
    const cell = x.floor(),
      fraction = x.fract();
    const smooth = fraction.mul(fraction).mul(float(3).sub(fraction.mul(2)));
    const corner = (dx: number, dy: number, dz: number) => hash3(cell.add(vec3(dx, dy, dz)));
    return mix(
      mix(
        mix(corner(0, 0, 0), corner(1, 0, 0), smooth.x),
        mix(corner(0, 1, 0), corner(1, 1, 0), smooth.x),
        smooth.y,
      ),
      mix(
        mix(corner(0, 0, 1), corner(1, 0, 1), smooth.x),
        mix(corner(0, 1, 1), corner(1, 1, 1), smooth.x),
        smooth.y,
      ),
      smooth.z,
    );
  });
  return {
    hash3,
    noise,
    fbm(point, octaves) {
      let sum: Node = float(0),
        amplitude = 0.5,
        sample = point;
      for (let octave = 0; octave < octaves; octave++) {
        sum = sum.add(noise(sample).mul(amplitude));
        sample = sample.mul(2.03).add(vec3(1.7, 9.2, 3.1));
        amplitude *= 0.5;
      }
      return sum;
    },
    henyeyGreenstein(cosine, anisotropy) {
      const anisotropySquared = anisotropy * anisotropy;
      return float((1 - anisotropySquared) / (4 * Math.PI)).div(
        float(1 + anisotropySquared)
          .sub(cosine.mul(2 * anisotropy))
          .pow(1.5),
      );
    },
  };
}
