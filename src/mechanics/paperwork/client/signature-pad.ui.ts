// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
// The signature pad of the paper documents: the pen's points, their ink, and the gestures.
// Lifting the pen once the stroke is long enough signs the document (submitPaper).
import { showText } from '../../../engine/dom-text.ts';
import { clamp } from '../../../engine/clamp.ts';
import type { GameSound } from '../../sound/client/game-sound.sound.ts';
import type { EconomyFrame } from '../../shop/client/economy.frame.ts';

/** A point of the signature, in the pad's unit square; `joined` (1) links it to the previous one. */
type SignaturePoint = [x: number, y: number, joined: number];

export interface SignaturePadContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly boardingBusy: boolean;
  readonly boardingSelectionBusy: boolean;
  readonly sound: GameSound;
  readonly paperInkHint: EconomyFrame['paperInkHint'];
  readonly paperSource: EconomyFrame['paperSource'];
  readonly submitPaper: EconomyFrame['submitPaper'];
}

/** Below this distance (pad widths), a pen move adds no point. */
const PEN_STEP = 0.003;
/** Past this many points, every other joined point is dropped. */
const MAX_POINTS = 180;

export function createSignaturePad(ctx: SignaturePadContext) {
  const pad = ctx.$<HTMLCanvasElement>('signature');
  const ink = pad.getContext('2d')!;
  let points: SignaturePoint[] = [];
  let pointer: number | null = null;

  function inkReady() {
    let length = 0;
    for (let signaturePointIndex = 1; signaturePointIndex < points.length; signaturePointIndex++)
      if (points[signaturePointIndex][2])
        length += Math.hypot(
          points[signaturePointIndex][0] - points[signaturePointIndex - 1][0],
          points[signaturePointIndex][1] - points[signaturePointIndex - 1][1],
        );
    return points.length >= 2 && length > 0.12;
  }
  function clearSignature() {
    const captured = pointer;
    pointer = null;
    if (captured !== null && pad.hasPointerCapture?.(captured)) pad.releasePointerCapture(captured);
    points = [];
    if (ctx.$('inkState')) showText(ctx.$('inkState'), ctx.paperInkHint());
    ink.clearRect(0, 0, pad.width, pad.height);
    ctx.$<HTMLButtonElement>('signSubmit').disabled = true;
  }
  function signaturePoint(event: PointerEvent): [x: number, y: number] {
    const rect = pad.getBoundingClientRect();
    return [
      clamp((event.clientX - rect.left) / rect.width, 0, 1),
      clamp((event.clientY - rect.top) / rect.height, 0, 1),
    ];
  }
  function redrawInk() {
    ink.clearRect(0, 0, pad.width, pad.height);
    ink.strokeStyle = '#183832';
    ink.lineWidth = 2.8;
    ink.lineCap = 'round';
    ink.lineJoin = 'round';
    ink.beginPath();
    for (let signaturePointIndex = 0; signaturePointIndex < points.length; signaturePointIndex++) {
      const point = points[signaturePointIndex],
        x = point[0] * pad.width,
        y = point[1] * pad.height;
      if (!point[2]) ink.moveTo(x, y);
      else {
        const previous = points[signaturePointIndex - 1];
        ink.quadraticCurveTo(
          previous[0] * pad.width,
          previous[1] * pad.height,
          (previous[0] + point[0]) * 0.5 * pad.width,
          (previous[1] + point[1]) * 0.5 * pad.height,
        );
      }
    }
    ink.stroke();
    ctx.$<HTMLButtonElement>('signSubmit').disabled = !inkReady() || ctx.boardingBusy;
    showText(ctx.$('inkState'), inkReady() ? 'Relâchez pour signer' : ctx.paperInkHint());
  }

  function farFromLast(point: [x: number, y: number]) {
    const previous = points.at(-1);
    return !previous || Math.hypot(point[0] - previous[0], point[1] - previous[1]) >= PEN_STEP;
  }
  pad.onpointerdown = (event) => {
    event.preventDefault();
    if (ctx.boardingBusy || ctx.boardingSelectionBusy || pointer !== null) return;
    pointer = event.pointerId;
    try {
      pad.setPointerCapture(event.pointerId);
    } catch {}
    points.push([...signaturePoint(event), 0]);
  };
  pad.onpointermove = (event) => {
    if (pointer !== event.pointerId) return;
    const point = signaturePoint(event);
    if (!farFromLast(point)) return;
    points.push([...point, 1]);
    if (points.length > MAX_POINTS)
      points = points.filter(
        (kept, pointIndex, all) =>
          !kept[2] || pointIndex % 2 === 0 || pointIndex === all.length - 1,
      );
    ctx.sound.play('paper', ctx.paperSource(), { key: 'pen', cooldown: 0.09, level: 0.45, ref: 6 });
    redrawInk();
  };
  pad.onpointerup = (event) => {
    if (pointer !== event.pointerId) return;
    const point = signaturePoint(event);
    if (farFromLast(point)) {
      points.push([...point, 1]);
      redrawInk();
    }
    pointer = null;
    if (inkReady()) ctx.submitPaper();
  };
  pad.onpointercancel = () => clearSignature();
  pad.onlostpointercapture = () => {
    pointer = null;
  };

  return { inkReady, clearSignature, redrawInk };
}
