// Shared GLSL building blocks of every volumetric cloud (sky clouds, floor cloud): value
// noise, fractal noise, two-lobe Henyey-Greenstein phase. A shader pastes `CLOUD_NOISE` in
// front of its own functions; octave counts are constants, so the loops unroll.

const glslFloat = (value: number): string =>
  Number.isInteger(value) ? `${value}.0` : String(value);

export const CLOUD_NOISE = /* glsl */ `
float cloudHash3(vec3 point) {
  vec3 cell = fract(point * 0.3183099 + 0.1) * 17.0;
  return fract(cell.x * cell.y * cell.z * (cell.x + cell.y + cell.z));
}
float cloudNoise(vec3 point) {
  vec3 cell = floor(point), fraction = fract(point);
  vec3 smoothed = fraction * fraction * (3.0 - 2.0 * fraction);
  return mix(
    mix(mix(cloudHash3(cell), cloudHash3(cell + vec3(1, 0, 0)), smoothed.x),
        mix(cloudHash3(cell + vec3(0, 1, 0)), cloudHash3(cell + vec3(1, 1, 0)), smoothed.x), smoothed.y),
    mix(mix(cloudHash3(cell + vec3(0, 0, 1)), cloudHash3(cell + vec3(1, 0, 1)), smoothed.x),
        mix(cloudHash3(cell + vec3(0, 1, 1)), cloudHash3(cell + vec3(1, 1, 1)), smoothed.x), smoothed.y),
    smoothed.z);
}
`;

/** GLSL expression: fractal Brownian motion of `point` (an expression) with a fixed number of octaves. */
export function cloudFbm(point: string, octaves: number): string {
  const terms: string[] = [];
  let amplitude = 0.5,
    sample = `(${point})`;
  for (let octave = 0; octave < octaves; octave++) {
    terms.push(`cloudNoise(${sample}) * ${glslFloat(amplitude)}`);
    sample = `(${sample} * 2.03 + vec3(1.7, 9.2, 3.1))`;
    amplitude *= 0.5;
  }
  return `(${terms.join(' + ')})`;
}

/** GLSL expression: Henyey-Greenstein phase of `cosine` (an expression). */
export function henyeyGreenstein(cosine: string, anisotropy: number): string {
  const squared = anisotropy * anisotropy;
  return `(${glslFloat((1 - squared) / (4 * Math.PI))} / pow(${glslFloat(1 + squared)} - (${cosine}) * ${glslFloat(2 * anisotropy)}, 1.5))`;
}
