// Measures the aircraft models for the physics (src/mechanics/flight/plane.physics.ts): where the main
// wheels are, where the tail rests on the ground, and a box around each part of the
// airframe, all in model units (x to the right, y up, the nose towards -z). Writes
// src/mechanics/flight/aircraft-geometry.data.ts. The biplane fighter keeps its hand-fitted values (checked by
// the user in flight); the others are measured on the mesh islands.
//
//   node scripts/measure-aircraft.mjs [--dry-run]
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { components, decode } from './split-vehicle-parts.mjs';

export const MODELS = {
  bomber: ['src/elements/vehicles/bomber/client/bomber.data.ts', 'BIPLANE_BOMBER_DATA'],
  lightfighter: ['src/elements/vehicles/light-fighter/client/light-fighter.data.ts', 'M1_DATA'],
  medbomber: ['src/elements/vehicles/medium-bomber/client/medium-bomber.data.ts', 'B3_DATA'],
  interceptor: ['src/elements/vehicles/interceptor/client/interceptor.data.ts', 'MODEL_DATA'],
  spitfire: ['src/elements/vehicles/spitfire/client/spitfire.data.ts', 'MODEL_DATA'],
};
// The medium bomber's fuselage island also holds the dorsal turret and the fin: one box around
// it all is far too bulky. Three volumes instead, nose / body / fin, fitted on the model.
const BOX_SPLITS = {
  medbomber: {
    part0: [
      { name: 'nose', half: [0.45, 0.525, 0.7], at: [0, 0.025, -4.0] },
      { name: 'body', half: [0.65, 0.75, 3.15], at: [0, 0.45, -0.15] },
      { name: 'fin', half: [0.15, 0.81, 0.8], at: [0, 1.61, 3.4] },
    ],
  },
};
const r3 = (value) => +value.toFixed(3);
// The biplane fighter, fitted by hand on its model (same values as the first flight tests).
const FIGHTER = {
  wheels: [
    { x: -0.775, y: -0.765, z: -1.546, radius: 0.285 },
    { x: 0.775, y: -0.765, z: -1.546, radius: 0.285 },
  ],
  ground: -1.05,
  tail: { y: -0.03, z: 2.0 },
  com: [0, 0.15, -0.9],
  boxes: [
    { name: 'fuselage', half: [0.4, 0.525, 1.285], at: [0, 0.185, -0.685] },
    { name: 'rearFuselage', half: [0.14, 0.235, 0.6], at: [0, 0.045, 0.6] },
    { name: 'fin', half: [0.05, 0.45, 0.3], at: [0, 0.5, 1.9] },
    { name: 'upperWing', half: [2.8, 0.09, 0.455], at: [0, 0.74, -0.655] },
    { name: 'lowerWing', half: [2.68, 0.11, 0.4], at: [0, -0.13, -0.88] },
    { name: 'tail', half: [0.92, 0.045, 0.31], at: [0, 0.215, 1.67] },
  ],
};

export function measure(data) {
  const ground = data.bounds[0][1];
  const maxZ = data.bounds[1][2];
  const islands = [];
  for (const part of data.parts) {
    if (part.part !== 'body' && part.part !== 'wing') continue;
    const positions = decode(part.positions, Int16Array),
      indices = decode(part.indices, Uint16Array);
    for (const island of components(part)) {
      // Lowest vertex of the rear half: where the tail would rest.
      let low = null;
      for (const triangle of island.list)
        for (let corner = 0; corner < 3; corner++) {
          const vertex = indices[3 * triangle + corner],
            y = positions[3 * vertex + 1] * 0.0005,
            z = positions[3 * vertex + 2] * 0.0005;
          if (z > 0.55 * maxZ && (!low || y < low.y)) low = { y, z };
        }
      islands.push({ ...island, low });
    }
  }
  // Main wheels: their own parts once split (rig-aircraft-wheels.mjs), else the two big
  // islands at the ground, mirrored about the centre line.
  const split = ['wheelL', 'wheelR'].map((name) => data.parts.find((part) => part.part === name));
  let wheels, wheelSpecs;
  if (split.every(Boolean)) {
    wheels = [];
    wheelSpecs = split.map((part) => {
      const positions = decode(part.positions, Int16Array);
      const min = [Infinity, Infinity, Infinity],
        max = [-Infinity, -Infinity, -Infinity];
      for (let positionIndex = 0; positionIndex < positions.length; positionIndex += 3)
        for (let axis = 0; axis < 3; axis++) {
          const coordinate = positions[positionIndex + axis] * 0.0005 + part.pivot[axis];
          min[axis] = Math.min(min[axis], coordinate);
          max[axis] = Math.max(max[axis], coordinate);
        }
      return {
        x: r3(part.pivot[0]),
        y: r3(part.pivot[1]),
        z: r3(part.pivot[2]),
        radius: r3((max[1] - min[1] + max[2] - min[2]) / 4),
      };
    });
  } else {
    wheels = islands
      .filter(
        (island) =>
          island.min[1] <= ground + 0.02 && island.tris >= 50 && Math.abs(island.centre[0]) > 0.3,
      )
      .sort((first, second) => first.centre[0] - second.centre[0]);
    if (wheels.length !== 2 || wheels[0].centre[0] > 0 || wheels[1].centre[0] < 0)
      throw Error('expected two wheel islands, found ' + wheels.length);
    wheelSpecs = wheels.map((wheel) => ({
      x: r3(wheel.centre[0]),
      y: r3(wheel.centre[1]),
      z: r3(wheel.centre[2]),
      radius: r3((wheel.size[1] + wheel.size[2]) / 4),
    }));
  }
  const rear = islands
    .filter((island) => !wheels.includes(island) && island.low)
    .sort((first, second) => first.low.y - second.low.y)[0].low;
  const wheelZ = (wheelSpecs[0].z + wheelSpecs[1].z) / 2;
  const boxes = islands
    .filter(
      (island) =>
        !wheels.includes(island) &&
        island.min[1] > ground + 0.12 && // legs and hub caps at the ground belong to the gear
        Math.max(...island.size) > 0.3 &&
        island.tris >= 12,
    )
    .map((island, islandIndex) => ({
      name: 'part' + islandIndex,
      half: island.size.map((extent) => Math.max(0.03, extent / 2)),
      at: [...island.centre],
    }))
    // On its three wheels the aircraft rests on the line from the wheel bottoms to the tail
    // tip: a box must stay above it (with a margin) or it would carry the weight instead of
    // the gear. Its lowest edge is raised to the line at its rearmost end.
    .map((box) => {
      const line = (z) => ground + ((rear.y - ground) * (z - wheelZ)) / (rear.z - wheelZ);
      const need = line(box.at[2] + box.half[2]) + 0.08,
        bottom = box.at[1] - box.half[1],
        top = box.at[1] + box.half[1];
      if (bottom >= need) return box;
      if (top - need < 0.06) return null;
      return {
        ...box,
        at: [box.at[0], (top + need) / 2, box.at[2]],
        half: [box.half[0], (top - need) / 2, box.half[2]],
      };
    })
    .filter(Boolean)
    .map((box) => ({ name: box.name, half: box.half.map(r3), at: box.at.map(r3) }));
  return {
    wheels: wheelSpecs,
    ground: r3(ground),
    tail: { y: r3(rear.y), z: r3(rear.z) },
    // Behind the wheels: a fifth of the weight on the tail, as on a tail-dragger.
    com: [0, 0.15, r3(wheelZ + 0.2 * (rear.z - wheelZ))],
    boxes,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = { fighter: FIGHTER };
  for (const [type, [file, name]] of Object.entries(MODELS)) {
    const module = await import(pathToFileURL(file).href);
    out[type] = measure(module[name]);
    const parts = BOX_SPLITS[type];
    if (parts) out[type].boxes = out[type].boxes.flatMap((box) => parts[box.name] ?? [box]);
    console.log(type, JSON.stringify({ ...out[type], boxes: out[type].boxes.length }));
  }
  const text =
    '// Generated by scripts/measure-aircraft.mjs: model units (x right, y up, nose at -z).\n' +
    '// The fighter is fitted by hand; the others are measured on the mesh islands.\n' +
    'export interface AircraftBox {\n  name: string;\n  half: readonly number[];\n  at: readonly number[];\n}\n' +
    'export interface AircraftGeometry {\n  /** Main wheels: hub centre and radius. */\n  wheels: readonly { x: number; y: number; z: number; radius: number }[];\n  /** Height of the wheel bottoms (the ground when the springs are extended). */\n  ground: number;\n  /** Where the tail rests on the ground. */\n  tail: { y: number; z: number };\n  com: readonly number[];\n  boxes: readonly AircraftBox[];\n}\n' +
    'export const AIRCRAFT_GEOMETRY: Readonly<Record<string, AircraftGeometry>> = ' +
    JSON.stringify(out, null, 2) +
    ';\n';
  if (process.argv[2] !== '--dry-run')
    writeFileSync('src/mechanics/flight/aircraft-geometry.data.ts', text);
}
