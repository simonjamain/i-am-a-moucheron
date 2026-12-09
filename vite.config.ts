// Browser client build (docs/operations.md): src/index.html is the entry, dist/ the output
// the game server serves. The version comes from Git (scripts/build-info.ts).
import { defineConfig } from 'vite';
import { writeBuildInfo } from './scripts/build-info.ts';

const { version } = writeBuildInfo();

export default defineConfig({
  root: 'src',
  build: { outDir: '../dist', emptyOutDir: true, target: 'esnext', chunkSizeWarningLimit: 16384 },
  // Havok finds its WebAssembly file next to its own script, which pre-bundling would move.
  optimizeDeps: { exclude: ['@babylonjs/havok'] },
  plugins: [
    {
      name: 'game-version',
      transformIndexHtml: (html) => html.replaceAll('__GAME_VERSION__', String(version)),
    },
  ],
});
