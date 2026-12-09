import type { Engine } from '@babylonjs/core/Engines/engine.js';
import { MAX_PIXEL_RATIO } from './renderer.ts';

/**
 * Plain-text report of how this browser draws the game, for players who do not
 * see everything (rings, tracers...): WebGL version, GPU, MSAA, texture limit, pixel ratio.
 * Copied to the clipboard from the "Nouveautés" dialog.
 */
export function renderInfo(
  engine: Engine,
  env: Record<string, unknown> = globalThis as Record<string, unknown>,
): string[] {
  const lines: string[] = [];
  const info = engine.getInfo();
  lines.push(
    'Rendu : ' +
      ('WebGL ' + engine.webGLVersion) +
      (engine._gl?.isContextLost() ? ' (contexte perdu)' : ''),
  );
  lines.push('GPU : ' + String(info.renderer || 'inconnu'));
  if (info.vendor) lines.push('Fabricant : ' + String(info.vendor));
  const caps = engine.getCaps();
  lines.push('MSAA : ' + String(caps.maxMSAASamples) + ' échantillons au plus');
  lines.push('Texture max : ' + String(caps.maxTextureSize));
  lines.push(
    'Pixel ratio utilisé : ' + String(Math.min(Number(env.devicePixelRatio) || 1, MAX_PIXEL_RATIO)),
  );
  const nav = (env.navigator ?? {}) as Record<string, unknown>;
  lines.push(
    'Écran : ' +
      String(env.innerWidth) +
      '×' +
      String(env.innerHeight) +
      ' @' +
      String(env.devicePixelRatio),
  );
  lines.push(
    'Cœurs : ' +
      String(nav.hardwareConcurrency ?? '?') +
      ', mémoire : ' +
      String(nav.deviceMemory ?? '?') +
      ' Go',
  );
  lines.push('Navigateur : ' + String(nav.userAgent ?? '?'));
  return lines;
}
