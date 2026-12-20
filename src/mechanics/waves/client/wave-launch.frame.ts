// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
// Launching the game and its waves: the start button, the countdown to the next wave and
// the wave council (wave-council.ui.ts).
import { showText } from '../../../engine/dom-text.ts';
import { WaveCouncilUI } from './wave-council.ui.ts';
import type { RoomAction } from '../../../engine/net/room-command.ts';
import type { RoomSnapshot } from '../../../common/room-snapshot.ts';
import type { Scene } from '@babylonjs/core/scene.js';
import { WaveForecastScene } from '../wave-forecast.view.ts';

export interface WaveLaunchContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly snap: RoomSnapshot | null;
  readonly clockOffset: number;
  readonly action: RoomAction;
  readonly releaseMouse: () => void;
  readonly scene: Scene;
  readonly textLabel: ConstructorParameters<typeof WaveForecastScene>[1];
}

export function createWaveLaunch(ctx: WaveLaunchContext) {
  // Where the next wave's insects will come from, marked in the office (wave-forecast.view.ts).
  const forecastScene = new WaveForecastScene(ctx.scene, ctx.textLabel);
  const waveCouncil = new WaveCouncilUI({
    document,
    command: ctx.action,
    releaseMouse: ctx.releaseMouse,
  });

  function launchWave() {
    const snapshot = ctx.snap;
    if (snapshot?.phase === 'lost') return ctx.action('reset', { epoch: snapshot.base.epoch });
    if (!snapshot?.mission_started) return ctx.action('start');
    if (snapshot.preparation) return ctx.action('start', { preparation: snapshot.preparation.id });
  }
  ctx.$('start').onclick = launchWave;

  function updateCountdown() {
    const snapshot = ctx.snap;
    const seconds = Math.max(
      0,
      Math.ceil(((snapshot?.next_wave_at || 0) - Date.now() - ctx.clockOffset) / 1000),
    );
    waveCouncil.countdown(seconds);
    const start = ctx.$<HTMLButtonElement>('start');
    if (snapshot?.phase !== 'prep') {
      start.disabled = false;
      return;
    }
    showText(
      ctx.$('phaseText'),
      snapshot.mission_started
        ? 'Prochaine vague dans ' + seconds + ' s'
        : 'Lancez la préparation de la première vague.',
    );
    showText(
      start,
      !snapshot.mission_started ? 'Lancer la partie →' : 'Lancer la vague maintenant →',
    );
    start.disabled = !!snapshot.mission_started && !snapshot.preparation;
  }

  return { forecastScene, waveCouncil, updateCountdown };
}
