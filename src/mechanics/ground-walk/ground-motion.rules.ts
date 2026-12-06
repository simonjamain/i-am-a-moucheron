import type { GroundPose } from '../waves/waves.rules.ts';
// Ground creatures are simulated by the server; display a short history of
// authoritative poses instead of holding each snapshot until the next sync.
export const GROUND_VISUAL_DELAY_MS = 300;

type GroundUnits = Record<number, GroundPose>;
interface GroundFrame {
  time: number;
  units: GroundUnits;
}
/** Snapshot fields read by the track; the rest of the room snapshot is ignored. */
export interface GroundSnapshot {
  code?: string;
  base?: { epoch?: string };
  wave?: number;
  started?: number | boolean;
  phase?: string;
  sentAt?: number;
  now?: number;
  groundAgents?: GroundUnits;
}
export type GroundSampler = (id: number) => GroundPose | undefined;

export class GroundMotionTrack {
  key: string | null;
  frames: GroundFrame[];
  constructor() {
    this.key = null;
    this.frames = [];
  }

  observe(snapshot: GroundSnapshot): void {
    const key = [
      snapshot.code,
      snapshot.base?.epoch,
      snapshot.wave,
      snapshot.started,
      snapshot.phase,
    ].join(':');
    if (key !== this.key) {
      this.key = key;
      this.frames = [];
    }
    if (snapshot.phase !== 'combat') return;
    // Number.isFinite below rejects a missing timestamp; tsc cannot narrow through it.
    const time = (snapshot.sentAt ?? snapshot.now) as number;
    if (!Number.isFinite(time) || (this.frames.length && time <= this.frames.at(-1)!.time)) return;
    // Retain the parsed snapshot, not another deep copy of every ground agent.
    this.frames.push({ time, units: snapshot.groundAgents || {} });
    while (this.frames.length > 2 && (this.frames.length > 12 || this.frames[1].time < time - 1000))
      this.frames.shift();
  }

  sample(serverNow: number): GroundSampler {
    const frames = this.frames;
    if (!frames.length) return () => undefined;
    const target = serverNow - GROUND_VISUAL_DELAY_MS;
    if (!Number.isFinite(target) || target <= frames[0].time) {
      const units = frames[0].units;
      return (id: number) => units[id];
    }
    let next = 1;
    while (next < frames.length && frames[next].time < target) next++;
    if (next === frames.length || frames[next].time === target) {
      const units = frames[Math.min(next, frames.length - 1)].units;
      return (id: number) => units[id];
    }
    const older = frames[next - 1];
    const newer = frames[next];
    const fraction = (target - older.time) / (newer.time - older.time);
    return (id: number): GroundPose | undefined => {
      const before = older.units[id];
      const after = newer.units[id];
      // A newly spawned agent has no earlier pose to blend from. Likewise,
      // don't interpolate across a missing or already-arrived entity.
      if (!before) return after;
      if (!after || before.arrived) return before;
      const position = [
        before.p[0] + (after.p[0] - before.p[0]) * fraction,
        before.p[1] + (after.p[1] - before.p[1]) * fraction,
      ];
      const dx = before.dir[0] + (after.dir[0] - before.dir[0]) * fraction;
      const dz = before.dir[1] + (after.dir[1] - before.dir[1]) * fraction;
      const length = Math.hypot(dx, dz);
      return {
        p: position,
        dir: length > 0 ? [dx / length, dz / length] : after.dir,
        arrived: false,
      };
    };
  }
}
