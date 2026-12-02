// The order of a room's step on the server (Game.advance): one place to read it. Each step
// is `(game, room, now)`; the domain methods it calls live in src/<domain>/server/.
import { isFortification } from '../../defenses/ground-fortifications.ts';
import { money } from '../../common/balance.ts';
import { settleLoans } from '../../economy/bank.ts';
import { PRESENCE_MS, RESUME_MS } from './game.js';

type Step = (game: any, r: any, now: number) => void;

/** A destroyed hull or fortification takes its crew with it, even if their client left. */
const crewOfWrecks: Step = (game, r, now) => {
  // A destroyed hull can arrive through motion before the client's death
  // command. Resolve its crew here even if that client disconnects.
  for (const p of r.pilots.values()) {
    if (p.mode !== 'turret' || p.life !== 'alive') continue;
    const station = r.equipment[p.state.turret];
    if (isFortification(station?.kind) && station.hp <= 0) game.kill(r, p, p.incarnation);
  }
  for (const v of r.vehicles.values())
    if (v.state.hp <= 0) {
      if (!v.statLost && !r.lab.enabled) {
        v.statLost = true;
        game.stats.loss(r, v.type);
      }
      for (const id of [...v.seats.values()]) {
        const mate = r.pilots.get(id);
        if (mate) game.kill(r, mate, mate.incarnation);
        else for (const [seat, occupant] of v.seats) if (occupant === id) v.seats.delete(seat);
      }
    }
};

/** Players silent for too long leave the room; their unplaced orders are refunded. */
const absentPlayers: Step = (game, r, now) => {
  for (const [id, p] of r.pilots)
    if (p.seen <= now - (game.resumable ? RESUME_MS : PRESENCE_MS)) {
      game.release(r, p);
      for (const s of r.souls.values())
        if (s.kind === 'player' && s.entity === id) s.status = 'gone';
      r.pilots.delete(id);
      r.identityTokens.delete(id);
      for (const [token, order] of r.purchases)
        if (order.owner === id && !order.placed) {
          r.dollars += order.price;
          r.purchases.delete(token);
        }
    }
};

/** A transfer request whose people moved or that waited two minutes is cancelled. */
const staleRequests: Step = (game, r, now) => {
  for (const q of r.requests.values())
    if (['signing', 'offered'].includes(q.status)) {
      const a = r.pilots.get(q.requester),
        b = r.pilots.get(q.recipient);
      if (
        now - q.created > 120000 ||
        !a ||
        a.life !== 'alive' ||
        a.vehicle_id !== q.vehicle ||
        a.seat !== q.from_seat ||
        (q.recipient &&
          (!b || b.life !== 'alive' || b.vehicle_id !== q.vehicle || b.seat !== q.to_seat))
      )
        q.status = 'cancelled';
    }
};

/** Wave start, then the end of a wave once every enemy is killed or escaped. */
const waves: Step = (game, r, now) => {
  if (r.phase === 'prep' && r.mission_started && r.next_wave_at && now >= r.next_wave_at)
    game.startWave(r);
  const plan = game.plan(r);
  const escaped = plan.roster.filter(
    (e: any, i: any) =>
      !r.kills.has(i) &&
      (e.ground && r.groundEnabled
        ? r.groundAgents[e.id]?.arrived === true
        : (now - r.started) / 1000 >= e.spawn + e.duration),
  );
  if (r.phase === 'combat' && r.kills.size + escaped.length >= plan.roster.length) {
    const leaked = escaped.reduce((n: any, e: any) => n + e.power, 0);
    r.infestation = money(r.infestation + leaked);
    if (!r.lab.enabled)
      game.stats.flush(r, {
        wave: r.wave,
        n: r.pilots.size,
        power: plan.roster.reduce((n: any, e: any) => n + e.power, 0),
        killed: plan.roster.reduce(
          (n: any, e: any, i: any) => n + (r.kills.has(i) ? e.power : 0),
          0,
        ),
        leaked,
        lost: r.infestation >= 20,
      });
    // Debug mode: bin damage keeps counting, but the room cannot be lost.
    r.phase = r.infestation >= 20 && !r.lab.enabled ? 'lost' : 'prep';
    r.next_wave_at = now + r.balance.pause * 1000;
    if (r.phase === 'prep') {
      game.prepareWave(r);
    }
    r.dollars = Math.round(r.dollars * 100 - settleLoans(r.bank, r.wave)) / 100;
  }
};

/** Effects and damage events older than 15 s, souls gone. */
const pruneEvents: Step = (game, r, now) => {
  r.effects = r.effects.filter((e: any) => e.at > now - 15000);
  r.damageEvents = r.damageEvents.filter((e: any) => e.at > now - 15000).slice(-256);
  for (const [id, s] of r.souls) if (s.status === 'gone') r.souls.delete(id);
};

/** An empty wreck emits its crash once and leaves after 15 s. */
const retireWrecks: Step = (game, r, now) => {
  for (const [id, v] of r.vehicles) {
    if (v.state.hp <= 0 && !v.seats.size) {
      if (!v.crashEmitted) {
        v.crashEmitted = true;
        r.effects.push({
          id: ++r.effectSeq,
          kind: 'crash',
          vehicle: v.id,
          type: v.type,
          p: v.state.p,
          q: v.state.q,
          v: v.state.v,
          at: now,
        });
      }
      v.retiredAt ??= now;
      if (now - v.retiredAt > 15000) r.vehicles.delete(id);
    }
  }
};

/** Completed administrative records need no permanent archive on the server. */
const closedRecords: Step = (game, r, now) => {
  // Completed administrative records need no permanent archive on the server.
  for (const [id, q] of r.requests)
    if (!['signing', 'offered'].includes(q.status)) r.requests.delete(id);
};

export const ROOM_STEPS: readonly Step[] = [
  (game, r, now) => game.sampleStats(r, now),
  (game, r, now) => game.advanceGround(r, now),
  (game, r, now) => game.advanceSentries(r, now),
  (game, r, now) => game.expireOrdnance(r, now),
  (game, r, now) => game.advanceParked(r, now),
  (game, r, now) => game.vehicleContacts(r, now),
  crewOfWrecks,
  absentPlayers,
  staleRequests,
  waves,
  (game, r, now) => game.advanceDeliveries(r, now),
  (game, r, now) => game.advanceGroundDrops(r, now),
  (game, r) => game.fleet(r),
  (game, r) => game.base(r),
  (game, r) => game.arena(r, 'purgatory'),
  pruneEvents,
  retireWrecks,
  closedRecords,
];
