import type { Received } from '../../engine/net/received.ts';
// Methods of Game for this domain; `this` is the Game (attached to its prototype).
import type { Room } from '../../common/server/room.ts';
import type { Pilot } from '../../player/pilot.ts';
import { ENEMY_TYPES } from '../../waves/waves.ts';
import { SOUL_ENTRANCE } from '../purgatory-queue.ts';
import { STAFF_HP } from '../purgatory-queue.ts';
import { STAFF_ROLES } from '../purgatory-queue.ts';
import { VIP_LANE } from '../purgatory-queue.ts';
import { advancePurgatory } from '../purgatory-queue.ts';
import { createSoul } from '../purgatory-queue.ts';
import { deskOccupant } from '../purgatory-queue.ts';
import { isStaff } from '../purgatory-queue.ts';
import { relayBodyReport } from '../../office/walk-arena.ts';
import { requireGame } from '../../engine/net/require-game.ts';
import { InsectSoul, PlayerSoul, StaffSoul, addSoul, soulOf, souls } from './souls.ts';
import type { Soul } from '../soul.ts';

export const purgatoryMethods = {
  arena(
    this: any,
    room: Room,
    realm: 'purgatory',
    player: Pilot | null = null,
    report: Received | null = null,
  ) {
    const a = room[realm],
      now = this.now();
    const waiting = (soul: Soul) => soul.realm === realm && soul.status === 'waiting';
    // Players first, then the staff, who always walk the queue, then the insects.
    const shown = [
      ...souls(room.world, PlayerSoul).filter(waiting),
      ...souls(room.world, StaffSoul).filter(waiting),
      ...souls(room.world, InsectSoul).filter(waiting),
    ];
    const ids = new Set(shown.map((s) => s.id));
    a.bodies = (a.bodies || []).filter((b) => ids.has(b.id));
    a.events ??= [];
    a.eventSeq ??= 0;
    a.time ??= now;
    for (const [i, s] of shown.entries()) {
      let b = a.bodies.find((body) => body.id === s.id);
      if (!b) {
        b = createSoul(s, i, now);
        // Players appear by the sofa on the VIP side, from where both queues show; one
        // who stepped out of an aircraft on the cloud, there. Saint Pierre's soul comes
        // in by the same entrance and heads for the VIP window (purgatory-queue.ts).
        if (s.kind === 'player' || s.enemy_type === 'saint')
          Object.assign(b, {
            x: s.spawn?.x ?? SOUL_ENTRANCE.x,
            z: s.spawn?.z ?? SOUL_ENTRANCE.z + (i % 4) * 0.6,
            face: -Math.PI / 2,
          });
        a.bodies.push(b);
      }
      b.paper = s.paper;
      b.vip = !!s.vip;
      b.maxHealth = isStaff(s.enemy_type)
        ? STAFF_HP
        : s.kind === 'enemy'
          ? ENEMY_TYPES[s.enemy_type as keyof typeof ENEMY_TYPES].hp
          : 100;
      b.health =
        s.kind === 'enemy' ? b.maxHealth - s.damage : (room.pilots.get(s.entity)?.health ?? 100);
      b.enemyType = s.enemy_type;
    }
    a.obstacles = VIP_LANE;
    a.saintDown = !!room.staff?.saint.down;
    a.vipClosed = !!room.staff?.vipGuard.down;
    a.host =
      shown
        .filter((s: any) => s.kind === 'player')
        .map((s: any) => s.entity)
        .sort()[0] || null;
    if (!a.host) advancePurgatory(a, now);
    else a.time = now;
    const body =
      player && a.bodies.find((body) => body.entity === player.id && body.kind === 'player');
    if (body) relayBodyReport(a, body, report, now);
    const byId = new Map(shown.map((soul) => [soul.id, soul]));
    for (const body of a.bodies) if (body.gone) this.releaseSoul(room, byId.get(body.id));
    a.desk = deskOccupant(a)?.id ?? null;
    a.events = a.events.slice(-128);
    a.revision = (a.revision || 0) + 1;
    return body;
  },
  // VIP lane pass (docs/purgatory-queue.md): a signed slip, paid once from the
  // common fund at the wave's price; refused when the fund cannot pay it.
  // Shots in Saint Pierre's sky (docs/purgatory-sky.md), reported by their shooter
  // (trusted, cooperative game) and applied once per shot and target:
  // - an insect's soul in the queue is freed at once, paying the team as if served;
  // - Saint Pierre or the guard loses life (STAFF_HP); killed, his soul joins the queue;
  // - a staff soul loses life too; freed at STAFF_HP, he goes back to his post.
  // Players' souls are never hurt (no friendly fire on players).
  purgatoryHit(this: any, r: Room, p: Pilot, request: Received) {
    requireGame(p.life === 'alive', 'Les âmes ne tirent pas.');
    requireGame(
      typeof request.shot === 'string' && request.shot.length <= 160,
      'Impact invalide.',
      400,
    );
    const targets = Array.isArray(request.targets) ? request.targets.slice(0, 64) : [];
    for (const target of targets) {
      if (!Array.isArray(target)) continue;
      const [kind, key, value] = target,
        amount = Number.isFinite(value) ? Math.max(0, value) : 0;
      if (kind === 'staff' && STAFF_ROLES.includes(key))
        this.once(r, JSON.stringify(['staff', key, request.shot]), () => {
          const staff = r.staff[key];
          if (staff.down) return;
          staff.hp = Math.max(0, staff.hp - amount);
          if (staff.hp > 0) return;
          staff.down = true;
          addSoul(
            r,
            'enemy',
            'staff:' + key,
            key === 'saint' ? 'Saint Pierre' : 'Vigile',
            'purgatory',
            key,
          );
        });
      else if (kind === 'soul' && Number.isInteger(key))
        this.once(r, JSON.stringify(['soul', key, request.shot]), () => {
          const soul = soulOf(r.world, key);
          if (!soul || soul.status !== 'waiting' || soul.kind !== 'enemy') return;
          if (isStaff(soul.enemy_type)) {
            soul.damage = (soul.damage || 0) + amount;
            if (soul.damage < STAFF_HP) return;
          }
          const body = r.purgatory.bodies?.find((x: any) => x.id === soul.id);
          if (body) body.gone = true;
          this.releaseSoul(r, soul);
        });
    }
  },
};
