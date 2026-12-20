// This entry has no static imports: the HTML loading screen paints before any
// game modules arrive. Load the detailed fly first, then the full game graph.
// (Type-only imports are erased: still no static import at runtime.)
import type {
  Quaternion as Rotation,
  Vector3 as Point,
} from '@babylonjs/core/Maths/math.vector.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

/** The part of the midge rig the loading screen animates. */
interface LoadingFly {
  container: TransformNode;
  animate(milliseconds: number): void;
}
/** The fly's pose when the departure starts. */
interface Departure {
  at: number;
  position: Point;
  rotation: Rotation;
  facing: Rotation;
}
const loading = document.getElementById('loading')!;
let stop = () => {};
let depart = () => {};
let visibleSince = performance.now();
const wait = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));
try {
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const [
    { Quaternion, Vector3 },
    { HemisphericLight },
    { Color3 },
    { createEngine, createScene, createViewCamera, drawFrame },
    { createMidgeRig },
  ] = await Promise.all([
    import('@babylonjs/core/Maths/math.vector.js'),
    import('@babylonjs/core/Lights/hemisphericLight.js'),
    import('@babylonjs/core/Maths/math.color.js'),
    import('../../engine/render/renderer.ts'),
    import('../../elements/creatures/midge/client/midge.view.ts'),
  ]);
  try {
    const canvas = document.createElement('canvas');
    loading.prepend(canvas);
    const engine = createEngine(canvas, { alpha: true });
    const scene = createScene(engine, null);
    const sky = new HemisphericLight('sky', new Vector3(0, 1, 0), scene);
    sky.diffuse = Color3.FromHexString('#fff6da').toLinearSpace();
    sky.groundColor = Color3.FromHexString('#36564b').toLinearSpace();
    sky.intensity = 3 / Math.PI;
    const camera = createViewCamera(scene, 'loading-camera');
    camera.fov = (40 * Math.PI) / 180;
    camera.minZ = 0.1;
    camera.position.set(0, 0, 13);
    scene.activeCamera = camera;
    const fly: LoadingFly = createMidgeRig(scene);
    fly.container.scaling.setAll(0.7);
    const orientation = (fly.container.rotationQuaternion ??= new Quaternion());
    let active = true;
    let exit: Departure | null = null;
    depart = () => {
      exit = {
        at: performance.now(),
        position: fly.container.position.clone(),
        rotation: orientation.clone(),
        facing: Quaternion.RotationYawPitchRoll(Math.PI, 0, 0),
      };
    };
    visibleSince = performance.now();
    function frame(milliseconds: number): void {
      if (!active) return;
      engine.resize();
      const aspect = innerWidth / innerHeight;
      const seconds = milliseconds / 1000,
        angle = seconds * 1.1;
      if (exit) {
        const progress = Math.min(1, Math.max(0, (milliseconds - exit.at) / 1400));
        const turn = Math.min(1, progress / 0.3);
        Quaternion.SlerpToRef(
          exit.rotation,
          exit.facing,
          turn * turn * (3 - 2 * turn),
          orientation,
        );
        // First face the viewer, then accelerate through the camera plane.
        const flight = Math.max(0, (progress - 0.2) / 0.8) ** 2;
        fly.container.position.set(
          exit.position.x * (1 - flight),
          exit.position.y * (1 - flight),
          exit.position.z + (16 - exit.position.z) * flight,
        );
      } else {
        fly.container.position.set(
          Math.cos(angle) * Math.min(4, aspect * 2.3),
          Math.sin(angle) * 1.5,
          Math.sin(angle * 2) * 0.5,
        );
        Quaternion.RotationYawPitchRollToRef(
          -Math.PI / 2 - angle,
          0.12 * Math.sin(seconds),
          0.15 * Math.sin(seconds * 2),
          orientation,
        );
      }
      fly.animate(milliseconds);
      drawFrame(engine, () => scene.render());
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    stop = () => {
      active = false;
      engine.dispose();
      canvas.remove();
    };
  } catch {
    // A missing GPU context must not block loading: the game reports it on its own.
  }
  // The game is ready once its appearance, its physics and every texture and model of its
  // scene are (client.ts); a resource that never arrives ends the wait after 30 s.
  const module = (await import('./client.ts')) as { homeReady: Promise<unknown> };
  await Promise.race([
    module.homeReady,
    wait(30000).then(() => {
      throw Error('Certaines ressources n’ont pas pu être chargées.');
    }),
  ]);
  // The fly-by also plays under prefers-reduced-motion: many PCs report it
  // without the user having chosen it, and it replaced the exit by a bare fade.
  // Let a cached load still show the model, without extending slow loads.
  await wait(Math.max(0, 900 - (performance.now() - visibleSince)));
  const lobby = document.getElementById('lobby');
  const wasInert = lobby?.inert as boolean;
  if (lobby) lobby.inert = true;
  document.body.classList.remove('booting');
  depart();
  loading.classList.add('departing');
  // A timer also completes when a background tab pauses animation frames.
  await wait(1400);
  stop();
  loading.remove();
  if (lobby) lobby.inert = wasInert;
} catch {
  stop();
  document.getElementById('loadingError')!.hidden = false;
  document.getElementById('loadingRetry')!.onclick = () => location.reload();
}
