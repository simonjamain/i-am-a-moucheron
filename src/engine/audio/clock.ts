// Default timers: scheduling on setInterval (keeps running in background tabs),
// spatial updates on requestAnimationFrame when the platform has it.
import type { AudioTimers } from './types.ts';

export function defaultTimers(): AudioTimers {
  const scope = globalThis as typeof globalThis & {
    requestAnimationFrame?: (callback: () => void) => number;
    cancelAnimationFrame?: (handle: number) => void;
  };
  const timers: AudioTimers = {
    setInterval: (callback, milliseconds) => setInterval(callback, milliseconds),
    clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
  };
  if (scope.requestAnimationFrame && scope.cancelAnimationFrame) {
    const request = scope.requestAnimationFrame.bind(scope),
      cancel = scope.cancelAnimationFrame.bind(scope);
    timers.requestFrame = (callback) => request(callback);
    timers.cancelFrame = (handle) => cancel(handle as number);
  }
  return timers;
}

/** Calls `callback` at every frame until the returned function is called. */
export function frameLoop(timers: AudioTimers, callback: () => void): () => void {
  const request = timers.requestFrame,
    cancel = timers.cancelFrame;
  if (!request || !cancel) return () => {};
  let handle: unknown,
    running = true;
  const frame = () => {
    if (!running) return;
    handle = request(frame);
    callback();
  };
  handle = request(frame);
  return () => {
    running = false;
    cancel(handle);
  };
}
