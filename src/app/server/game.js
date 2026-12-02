import { purgatoryMethods } from '../../purgatory/server/purgatory-methods.ts';
import { economyMethods } from '../../economy/server/economy-methods.ts';
import { combatMethods } from '../../combat/server/combat-methods.ts';
import { vehicleMethods } from '../../vehicles/server/vehicle-methods.ts';
import { groundMethods } from '../../defenses/server/ground-methods.ts';
import { appearanceId } from '../../characters/character-appearances.ts';
import { prepareRoster, forecast } from '../../waves/server/wave-preparation.ts';
import { feedingPoint } from '../../defenses/ground-defense-state.ts';
import { DEFAULT_BALANCE, money } from '../../common/balance.ts';
import { deliveryStart, deliveryLanding, deliveryHeightAt } from '../../economy/delivery.ts';
import {
  newGroundDefense,
  groundCommand,
  groundSnapshot,
  groundFlow,
  damageBarricade,
  floorStructures,
} from '../../defenses/ground-defense-state.ts';
import { advanceGroundCrowd } from '../../creatures/ground-crowd.ts';
import { clampProximity } from '../../vehicles/mobile-flak.ts';
import { collisionDamage } from '../../vehicles/vehicle-care.ts';
import { purchaseCount } from '../../economy/equipment.ts';
import { bedAccess, bedSpawn } from '../../economy/beds.ts';
import { impactDamage } from '../../engine/physics/field-physics.ts';
import { randomUUID } from 'node:crypto';
import { MAP, ACTOR_UNIT, FLAK, enemySizeFactor } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../office/layout.ts';
import {
  setActiveLayout,
  isLayoutId,
  DEFAULT_LAYOUT_ID,
  layoutSolids,
  LAYOUTS,
} from '../../office/layouts.ts';
import { loadRapier } from '../../engine/physics/physics-world.ts';
import { EcsVehicleHost, isHosted } from '../../vehicles/server/ecs-host.ts';
import { exitSpot } from '../../player/exit-spot.ts';
import { DecorCollision } from '../../office/office-collision.ts';
import { MODEL_DATA } from '../../office/office-pack-data.ts';
import {
  VEHICLES,
  vehiclePad,
  vehicleEntry,
  vehicleAccess,
  vehicleMaxHP,
  TRAILER_LIMITS,
} from '../../vehicles/fleet.ts';
import { AIRDROP_KINDS, airdropCommand, airdropSurface, headingOf } from '../../economy/airdrop.ts';
import { baseWorld, baseBody, reconcileBase } from '../../office/base.ts';
import { SolidQuery } from '../../engine/physics/solid-query.ts';
import { relayBodyReport } from '../../office/walk-arena.ts';
import {
  createSoul,
  queueView,
  advancePurgatory,
  deskOccupant,
  inVipDesk,
  isStaff,
  SOUL_ENTRANCE,
  STAFF_HP,
  STAFF_ROLES,
  VIP_LANE,
  vipPrice,
} from '../../purgatory/purgatory-queue.ts';
import { inSky, purgatorySolids } from '../../office/sky-passage.ts';
import { PURGATORY_FRAME, worldArena } from '../../office/arena-frame.ts';
import {
  wavePlan,
  ENEMY_TYPES,
  swarmFrame,
  spawnOffspring,
  assignMidgeSwarmSizes,
  MAX_OFFSPRING_ROSTER,
} from '../../waves/waves.ts';
import { SHOP, shopPrice } from '../../economy/equipment.ts';
import { advancePaidService } from '../../economy/paid-service.ts';
import { SENTRY, GATLING, isTurret, fireGroundSentries } from '../../defenses/ground-sentry.ts';
import { FORTIFICATIONS, isFortification } from '../../defenses/ground-fortifications.ts';
import {
  FIXED_DCA,
  RAPID_DCA_DAMAGE,
  heavyDcaMuzzle,
  isFixedDca,
} from '../../defenses/fixed-dca.ts';
import { fullAmmo, ammoCapacity, burnFuel, FUEL_SECONDS } from '../../economy/logistics.ts';
import { stationAccess, stationExit } from '../../office/sortie.ts';
import { howitzerMuzzle } from '../../defenses/howitzer-geometry.ts';
import { validMotion } from '../../engine/net/network.ts';
import { snapshotRosterCore, snapshotRosterKey } from '../../engine/net/snapshot-wire.ts';
import { appendDebugEnemy, debugPlacement, standingDummies } from '../client/debug-enemies.ts';
import { newBank, signLoan, settleLoans } from '../../economy/bank.ts';
import { canUseWeapon, HEAVY, TANK_MG, availableShell } from '../../combat/armament.ts';
import { PROJECTILES } from '../../combat/projectiles.ts';
import { sweptSphereMayTouch } from '../../engine/physics/swept-broadphase.ts';
import { createOrdnance, segmentSphere } from '../../combat/ordnance.ts';
import { StatsLedger } from './stats.ts';

export const uid = () => randomUUID();
export const values = (m) => [...m.values()];
const LAB_FUNDS = 1000000000;
const clone = (x) => structuredClone(x);
// Maximum age of cached enemy positions used for vehicle contacts (≤ 20 Hz).
export const CONTACT_FRAME_MS = 50;
// Production sharing window of sync snapshots between players of a room.
export const SNAPSHOT_SHARE_MS = 50;
// A pilot without any message for this long leaves the room.
export const PRESENCE_MS = 12000;
// Resumable games keep a silent pilot (hidden after PRESENCE_MS) and its seat
// this long, so that a reconnecting player gets it back. 'leave' ends it at once.
export const RESUME_MS = 30000;
// A launch whose impact has not been reported is forgotten this long after
// the end of its lifetime.
export const IMPACT_GRACE_MS = 3000;
// Parked-vehicle settling: grace after creation, airborne time before a vehicle counts as
// having left the pad, and the minimum gap between two replacement starters of a type.
export const SETTLE_MS = 5000;
export const AIRBORNE_MS = 1500;
export const STARTER_GAP_MS = 10000;
// Active launches kept per room: only protects the room, the shooters simulate them.
export const MAX_ORDNANCE = 10_000;
// Physics of the vehicles nobody drives (src/vehicles/server/ecs-host.ts). The engine (a 4 MB WebAssembly
// module) is loaded the first time a pilot leaves such an aircraft, and the decor's
// triangles of a layout are built once per process (about 150 ms).
let rapier = null;
let rapierLoading = null;
export function physicsEngine() {
  rapierLoading ??= loadRapier(() => import('@dimforge/rapier3d-compat')).then(
    (R) => (rapier = R),
    (error) => {
      console.warn('Physique serveur indisponible :', error?.message ?? error);
    },
  );
  return rapier;
}
// Airdrops and deliveries query the solids synchronously: the server awaits this at start-up.
export const loadServerPhysics = () => (physicsEngine(), rapierLoading);
// One query world per layout for the airdrops and deliveries (boxes and props' triangles).
const grounds = new Map();
export function groundFor(layoutId, solids) {
  if (!rapier) return null;
  let ground = grounds.get(layoutId);
  if (!ground) grounds.set(layoutId, (ground = new SolidQuery(rapier)));
  ground.sync(solids, decorFor(layoutId));
  return ground;
}
const decors = new Map();
export function decorFor(layoutId) {
  if (!rapier) return null;
  let decor = decors.get(layoutId);
  if (!decor) {
    const layout = LAYOUTS.find((l) => l.id === layoutId);
    decor = layout ? new DecorCollision(rapier, MODEL_DATA, layout.props) : null;
    decors.set(layoutId, decor);
  }
  return decor;
}
// Damage an impact declares. Clients are trusted (docs/trust-model.md): no ceiling, only a
// finite number; 0 for anything else, so the caller's default applies.
export function declaredDamage(amount) {
  const value = Number(amount);
  return Number.isFinite(value) ? value : 0;
}
export function requireGame(ok, message, status = 409) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
export const world = (p) =>
  p.state.awaitingPurgatory ? 'observation' : p.life === 'alive' ? 'office' : 'purgatory';
export const signature = (s) => s === true;
export const SENTRY_SOURCE = Object.freeze({ item: 'sentry', seat: 'auto', weapon: 'sentry' });
export const GATLING_SOURCE = Object.freeze({ item: 'gatling', seat: 'auto', weapon: 'gatling' });
export const initialState = () => ({
  p: [OFFICE_LAYOUT.base.originX, OFFICE_LAYOUT.base.departureY, OFFICE_LAYOUT.base.originZ - 8],
  q: [0, 0, 0, 1],
  v: [0, 0, -12],
  hp: 100,
  wing: 1,
  engine: 1,
  fire: false,
});
export function initialStation() {
  const b = OFFICE_LAYOUT.base;
  return {
    x: b.originX + b.refuelOffsetX,
    y: b.deckY + 0.00005,
    z: b.originZ + b.refuelOffsetZ,
    slot: -1,
    kind: 'refuel',
    name: 'Ravitaillement Alpha',
    free: true,
  };
}
function roomState(code, now, layout = DEFAULT_LAYOUT_ID) {
  setActiveLayout(layout);
  return {
    code,
    layout,
    balance: { ...DEFAULT_BALANCE },
    lab: { enabled: false },
    balanceRevision: 0,
    rosterRevision: 0,
    balanceOwnerToken: null,
    plan: null,
    upcomingPlan: null,
    preparation: null,
    created: now,
    touched: now,
    wave: 0,
    started: 0,
    phase: 'prep',
    infestation: 0,
    mission_started: 0,
    next_wave_at: 0,
    dollars: 0,
    rewardCount: 0,
    bank: newBank(),
    pilots: new Map(),
    // Last motion index given (see Game.motionIndex).
    motionSequence: 0,
    vehicles: new Map(),
    requests: new Map(),
    souls: new Map(),
    orders: new Map(),
    playerColors: new Map(),
    playerSequence: 0,
    purchases: new Map(),
    deliveries: [],
    bedContracts: new Map(),
    identityTokens: new Map(),
    hits: new Set(),
    kills: new Set(),
    enemyDamage: {},
    equipment: [],
    groundDefense: newGroundDefense(),
    groundDefenseOrders: new Map(),
    sentryClock: 0,
    groundEnabled: false,
    groundAgents: {},
    groundWave: -1,
    groundAt: 0,
    groundNavigation: null,
    groundNavRevision: -1,
    groundBaitFlows: new Map(),
    effects: [],
    ordnance: [],
    ordnanceShots: new Set(),
    fixedDcaShots: new Set(),
    rapidDcaShots: new Map(),
    damageEvents: [],
    damageSeq: 0,
    enemyHits: new Set(),
    sequence: 0,
    soulSeq: 0,
    effectSeq: 0,
    base: { epoch: uid() },
    purgatory: { epoch: uid() },
    // Saint Pierre and the VIP guard (docs/purgatory-sky.md): alive at their posts.
    staff: { saint: { hp: STAFF_HP, down: false }, vipGuard: { hp: STAFF_HP, down: false } },
  };
}

// What clients need to draw ground insects: position, heading and arrival.
// Steering memory (baits tasted, meals, tapes, wall attacks) stays on the
// server. Precision: 1e-6 map unit (~0.05 % of an ant), 1e-4 for the heading.
const roundTo = (digits) => (value) => +value.toFixed(digits);
const position = roundTo(6),
  heading = roundTo(4);
export function groundAgentsView(agents) {
  const view = {};
  for (const [id, unit] of Object.entries(agents))
    view[id] = {
      p: [position(unit.p[0]), position(unit.p[1])],
      dir: [heading(unit.dir[0]), heading(unit.dir[1])],
      ...(unit.arrived ? { arrived: true } : {}),
    };
  return view;
}

// One synchronous domain operation is one atomic turn of Node's event loop.
// No SQL adapter, database, disk state or asynchronous transaction boundary.
export class Game {
  constructor({
    now = Date.now,
    solids = null,
    roomTTL = 30 * 60_000,
    maxRooms = 128,
    snapshotShareMs = 0,
    resumable = false,
    stats = new StatsLedger(),
  } = {}) {
    this.rooms = new Map();
    // Puissance pratique des équipements (docs/stats.md).
    this.stats = stats;
    this.now = now;
    // > 0: `sync` replies of one room share a snapshot built at most this many
    // ms earlier (see snapshot()). 0 keeps one exact snapshot per command.
    this.snapshotShareMs = snapshotShareMs;
    // true: a closed connection leaves its pilot in place for the presence
    // delay (PRESENCE_MS), so that a new connection can resume it (join with
    // `resume`). false: the pilot expires and releases its seat at once.
    this.resumable = resumable;
    // Colliders of the room being handled; a fixed list (tests) overrides them.
    this.fixedSolids = solids;
    this.roomTTL = roomTTL;
    this.maxRooms = maxRooms;
  }
  get solids() {
    return this.fixedSolids ?? layoutSolids();
  }
  set solids(list) {
    this.fixedSolids = list;
  }
  // Every operation on a room runs with that room's layout active.
  use(r) {
    setActiveLayout(r.layout);
    return r;
  }
  live(r) {
    return values(r.pilots).filter((p) => p.seen > this.now() - PRESENCE_MS);
  }
  // A number from 1 to 65535 that no present pilot of the room has (src/engine/net/motion-wire.ts).
  motionIndex(r) {
    const used = new Set([...r.pilots.values()].map((p) => p.motionIndex));
    do r.motionSequence = (r.motionSequence % 65535) + 1;
    while (used.has(r.motionSequence));
    return r.motionSequence;
  }
  join(b) {
    const code = String(b.code || 'BUREAU').toUpperCase();
    requireGame(/^[A-Z0-9]{3,10}$/.test(code), 'Code : 3 à 10 lettres ou chiffres.', 400);
    this.sweep();
    let r = this.rooms.get(code);
    if (!r) {
      requireGame(this.rooms.size < this.maxRooms, 'Le serveur est complet.', 503);
      // The plan is chosen by whoever opens the room, then fixed for its life.
      this.rooms.set(
        code,
        (r = roomState(code, this.now(), isLayoutId(b.layout) ? b.layout : DEFAULT_LAYOUT_ID)),
      );
    }
    this.use(r);
    this.advance(r);
    // Reconnection: reattach the same pilot (body, seat, life, papers) while it
    // is still present. Never creates another pilot: the caller reloads instead.
    if (b.resume !== undefined) {
      const resumed = r.pilots.get(b.resume);
      requireGame(
        this.resumable &&
          typeof b.resume === 'string' &&
          resumed &&
          resumed.seen > this.now() - RESUME_MS &&
          typeof b.resumeKey === 'string' &&
          r.identityTokens.get(resumed.id) === b.resumeKey,
        'Session expirée : rechargez la page.',
        410,
      );
      resumed.seen = this.now();
      r.touched = this.now();
      return clone({
        id: resumed.id,
        resumeKey: b.resumeKey,
        resumed: true,
        state: resumed.state,
        snapshot: this.snapshot(r),
      });
    }
    const active = this.live(r),
      used = new Set(active.map((p) => p.bay));
    requireGame(active.length < 100, 'La partie est complète (100 pilotes).');
    let bay = 0;
    while (used.has(bay)) bay++;
    const resumeKey =
      typeof b.resumeKey === 'string' && r.bedContracts.has(b.resumeKey) ? b.resumeKey : uid();
    if (!r.bedContracts.has(resumeKey)) {
      if (r.bedContracts.size >= 2048) {
        const activeTokens = new Set(r.identityTokens.values());
        for (const key of r.bedContracts.keys())
          if (key !== r.balanceOwnerToken && !activeTokens.has(key)) {
            r.bedContracts.delete(key);
            r.playerColors.delete(key);
            break;
          }
      }
      r.bedContracts.set(resumeKey, null);
    }
    const p = {
      id: uid(),
      // The pilot's number in the room's motion batches (2 bytes instead of its id, 16).
      motionIndex: this.motionIndex(r),
      bedId: r.bedContracts.get(resumeKey),
      room: code,
      name:
        String(b.name || 'Pilote')
          .trim()
          .slice(0, 20) || 'Pilote',
      // Character picked on the home screen; unknown values fall back to the default.
      appearance: appearanceId(b.appearance),
      bay,
      colorSequence:
        r.playerColors.get(resumeKey) ||
        (r.playerColors.set(resumeKey, ++r.playerSequence), r.playerSequence),
      seen: this.now(),
      life: 'alive',
      mode: 'foot',
      health: 100,
      incarnation: 0,
      board_paper: 0,
      vehicle_id: null,
      seat: null,
      occupation: 0,
      state: initialState(),
    };
    r.balanceOwnerToken ??= resumeKey;
    r.pilots.set(p.id, p);
    r.identityTokens.set(p.id, resumeKey);
    r.touched = this.now();
    return clone({ id: p.id, resumeKey, state: p.state, snapshot: this.snapshot(r) });
  }
  player(code, id) {
    const r = this.rooms.get(code),
      p = r?.pilots.get(id);
    requireGame(p, 'Connexion expirée. Rechargez la page.', 401);
    return { r: this.use(r), p };
  }
  release(r, p) {
    p.occupation++;
    const v = r.vehicles.get(p.vehicle_id);
    if (v?.seats.get(p.seat) === p.id) v.seats.delete(p.seat);
    p.vehicle_id = null;
    p.seat = null;
  }
  disconnect(code, id) {
    const r = this.rooms.get(code),
      p = r?.pilots.get(id);
    if (!p) return;
    this.use(r);
    // A resumable pilot stays until its presence expires (advance() then
    // releases its seat and refunds its orders), unless a connection resumes it.
    if (this.resumable) return;
    this.release(r, p);
    p.seen = this.now() - (PRESENCE_MS + 1);
  }
  sweep() {
    for (const [code, r] of this.rooms)
      if (!this.live(r).length && this.now() - r.touched > this.roomTTL) {
        r.ecsHost?.dispose();
        this.rooms.delete(code);
      }
  }

  base(r, p = null, report = null) {
    // The pilots as they are: their states are read, never copied through JSON.
    reconcileBase(r.base, this.live(r), this.now());
    r.base.time = this.now();
    r.base.revision = (r.base.revision || 0) + 1;
    const body = p && r.base.bodies.find((b) => b.entity === p.id);
    if (body) relayBodyReport(r.base, body, report, this.now());
    return body;
  }
  soul(r, kind, entity, name, realm = 'purgatory', enemy_type = 'midge') {
    const s = {
      id: ++r.soulSeq,
      room: r.code,
      kind,
      entity,
      name,
      realm,
      enemy_type,
      place: r.soulSeq,
      paper: 0,
      status: 'waiting',
      damage: 0,
    };
    r.souls.set(s.id, s);
    return s;
  }
  releaseSoul(r, s) {
    if (s.status !== 'waiting') return;
    s.status = 'gone';
    // A freed staff soul goes back to its post, unhurt; an insect's pays the team.
    if (isStaff(s.enemy_type)) r.staff[s.enemy_type] = { hp: STAFF_HP, down: false };
    else if (s.kind === 'enemy') this.reward(r, ENEMY_TYPES[s.enemy_type].power);
  }
  reward(r, amount) {
    const credit = money(amount, r.balance.rewards);
    r.dollars = money(r.dollars + credit);
    const accumulated = money((r.rewardFraction || 0) + credit);
    r.rewardCount += Math.floor(accumulated);
    r.rewardFraction = money(accumulated % 1);
  }

  // ------------------------------------------------------------ statistiques
  // Poste tenu par un pilote vivant : { item, seat }, ou null (docs/stats.md).
  statSeat(r, p) {
    if (p.life !== 'alive') return null;
    if (p.mode === 'turret') {
      const kind = r.equipment[p.state?.turret]?.kind;
      return kind ? { item: kind, seat: 'operator' } : null;
    }
    const v = p.vehicle_id ? r.vehicles.get(p.vehicle_id) : null;
    if (v && p.seat) return { item: v.type, seat: p.seat };
    return null;
  }
  hitSource(r, p, b, rapid) {
    const seat = this.statSeat(r, p);
    if (!seat) return null;
    if (rapid) return { ...seat, weapon: 'rapid' };
    return { ...seat, weapon: typeof b.weapon === 'string' ? b.weapon.slice(0, 24) : 'mg' };
  }
  heavySource(r, p, shot) {
    const station = shot.station == null ? null : r.equipment[shot.station];
    if (station?.kind) return { item: station.kind, seat: 'operator', weapon: shot.weapon };
    const v = shot.vehicle ? r.vehicles.get(shot.vehicle) : null;
    if (!v) return null;
    return {
      item: v.type,
      seat: p.vehicle_id === v.id && p.seat ? p.seat : '?',
      weapon: shot.weapon,
    };
  }
  // Credits the shooter's seat with the share of the enemy's power the damage
  // removes: no last-hit bias, nothing for damage beyond the remaining HP.
  creditEnemy(r, source, index, enemy, amount) {
    if (r.lab.enabled || !source || !enemy || !(enemy.hp > 0)) return;
    const done = r.enemyDamage[index] || 0,
      effective = Math.max(0, Math.min(amount, enemy.hp - done));
    if (effective > 0)
      this.stats.credit(
        r,
        source,
        (effective / enemy.hp) * enemy.power,
        enemy.ground ? 'ground' : 'air',
      );
  }
  // Seat-seconds of the crews in combat; the clock only runs during a wave.
  sampleStats(r, now) {
    const dt = this.stats.step(r, now, r.phase === 'combat' && !r.lab.enabled);
    if (!dt) return;
    for (const p of r.pilots.values()) {
      const seat = this.statSeat(r, p);
      if (seat) this.stats.occupy(r, seat.item, seat.seat, dt);
    }
    for (const v of r.vehicles.values())
      if (v.seats.size && v.state.hp > 0)
        this.stats.vehicleTime(r, v.type, VEHICLES[v.type].seats.length, dt);
  }
  advance(r) {
    this.use(r);
    if (r.lab.enabled) r.dollars = LAB_FUNDS;
    const now = this.now();
    this.sampleStats(r, now);
    this.advanceGround(r, now);
    this.advanceSentries(r, now);
    this.expireOrdnance(r, now);
    this.advanceParked(r, now);
    this.vehicleContacts(r, now);
    // A destroyed hull can arrive through motion before the client's death
    // command. Resolve its crew here even if that client disconnects.
    for (const p of r.pilots.values()) {
      if (p.mode !== 'turret' || p.life !== 'alive') continue;
      const station = r.equipment[p.state.turret];
      if (isFortification(station?.kind) && station.hp <= 0) this.kill(r, p, p.incarnation);
    }
    for (const v of r.vehicles.values())
      if (v.state.hp <= 0) {
        if (!v.statLost && !r.lab.enabled) {
          v.statLost = true;
          this.stats.loss(r, v.type);
        }
        for (const id of [...v.seats.values()]) {
          const mate = r.pilots.get(id);
          if (mate) this.kill(r, mate, mate.incarnation);
          else for (const [seat, occupant] of v.seats) if (occupant === id) v.seats.delete(seat);
        }
      }
    for (const [id, p] of r.pilots)
      if (p.seen <= now - (this.resumable ? RESUME_MS : PRESENCE_MS)) {
        this.release(r, p);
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
    if (r.phase === 'prep' && r.mission_started && r.next_wave_at && now >= r.next_wave_at)
      this.startWave(r);
    const plan = this.plan(r);
    const escaped = plan.roster.filter(
      (e, i) =>
        !r.kills.has(i) &&
        (e.ground && r.groundEnabled
          ? r.groundAgents[e.id]?.arrived === true
          : (now - r.started) / 1000 >= e.spawn + e.duration),
    );
    if (r.phase === 'combat' && r.kills.size + escaped.length >= plan.roster.length) {
      const leaked = escaped.reduce((n, e) => n + e.power, 0);
      r.infestation = money(r.infestation + leaked);
      if (!r.lab.enabled)
        this.stats.flush(r, {
          wave: r.wave,
          n: r.pilots.size,
          power: plan.roster.reduce((n, e) => n + e.power, 0),
          killed: plan.roster.reduce((n, e, i) => n + (r.kills.has(i) ? e.power : 0), 0),
          leaked,
          lost: r.infestation >= 20,
        });
      // Debug mode: bin damage keeps counting, but the room cannot be lost.
      r.phase = r.infestation >= 20 && !r.lab.enabled ? 'lost' : 'prep';
      r.next_wave_at = now + r.balance.pause * 1000;
      if (r.phase === 'prep') {
        this.prepareWave(r);
      }
      r.dollars = Math.round(r.dollars * 100 - settleLoans(r.bank, r.wave)) / 100;
    }
    this.advanceDeliveries(r, now);
    this.advanceGroundDrops(r, now);
    this.fleet(r);
    this.base(r);
    this.arena(r, 'purgatory');
    r.effects = r.effects.filter((e) => e.at > now - 15000);
    r.damageEvents = r.damageEvents.filter((e) => e.at > now - 15000).slice(-256);
    for (const [id, s] of r.souls) if (s.status === 'gone') r.souls.delete(id);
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
    // Completed administrative records need no permanent archive on the server.
    for (const [id, q] of r.requests)
      if (!['signing', 'offered'].includes(q.status)) r.requests.delete(id);
    if (r.lab.enabled) r.dollars = LAB_FUNDS;
  }
  resetRoom(r, lab = r.lab) {
    this.stats.discard(r);
    const pilots = r.pilots;
    const identities = r.identityTokens;
    const balance = r.balance;
    const owner = r.balanceOwnerToken;
    const revision = r.balanceRevision;
    r.ecsHost?.dispose();
    r.ecsHost = null;
    Object.assign(r, roomState(r.code, this.now(), r.layout));
    r.balance = balance;
    r.balanceOwnerToken = owner;
    r.balanceRevision = revision + 1;
    r.lab = lab;
    r.dollars = lab.enabled ? LAB_FUNDS : balance.startingMoney;
    r.pilots = pilots;
    r.identityTokens = identities;
    r.playerSequence = Math.max(0, ...values(pilots).map((pilot) => pilot.colorSequence || 0));
    for (const pilot of pilots.values())
      r.playerColors.set(identities.get(pilot.id), pilot.colorSequence);
    for (const token of identities.values()) r.bedContracts.set(token, null);
    for (const pilot of pilots.values())
      Object.assign(pilot, {
        life: 'alive',
        health: 100,
        incarnation: pilot.incarnation + 1,
        occupation: pilot.occupation + 1,
        mode: 'foot',
        vehicle_id: null,
        seat: null,
        board_paper: 0,
        state: initialState(),
        bedId: null,
      });
  }
  setLabWave(r, wave) {
    requireGame(
      Number.isSafeInteger(wave) && wave >= 1 && wave <= 100,
      'Vague : entier de 1 à 100.',
      400,
    );
    r.wave = wave - 1;
    r.phase = 'prep';
    r.plan = { budget: 0, roster: [] };
    r.upcomingPlan = null;
    r.preparation = null;
    r.started = 0;
    r.mission_started = 1;
    r.next_wave_at = 0;
    r.infestation = 0;
    r.kills.clear();
    r.enemyDamage = {};
    r.enemyHits.clear();
    r.rosterRevision = 0;
    r.groundEnabled = false;
    r.groundAgents = {};
    r.groundWave = -1;
    r.groundAt = 0;
    r.ordnance = [];
    r.ordnanceShots.clear();
    r.fixedDcaShots.clear();
    r.rapidDcaShots.clear();
    this.prepareWave(r);
  }
  labCommand(r, b) {
    requireGame(b.epoch === r.base.epoch, 'La partie a changé ; rouvrez le mode debug.', 409);
    const action = b.action;
    if (action === 'enable') {
      requireGame(!r.lab.enabled, 'Le mode debug est déjà actif.');
      r.lab.enabled = true;
      r.dollars = LAB_FUNDS;
      if (!r.mission_started) this.setLabWave(r, 1);
      return;
    }
    // Enemies placed from the shop's debug columns (debug-enemies.ts), one per
    // order, appended to the running wave like a brood.
    if (action === 'place' || action === 'clear-dummies') {
      requireGame(r.lab.enabled, 'Activez le mode debug pour poser un ennemi.');
      requireGame(r.phase === 'combat', 'Lancez une vague pour poser un ennemi.');
      const plan = this.plan(r);
      if (action === 'clear-dummies') {
        for (const index of standingDummies(plan.roster, r.kills)) r.kills.add(index);
        return;
      }
      let placement;
      try {
        placement = debugPlacement(b);
      } catch (error) {
        requireGame(false, error.message, 400);
      }
      appendDebugEnemy(plan.roster, placement, {
        time: (this.now() - r.started) / 1000,
        balance: r.balance,
        seq: (r.debugEnemySeq = (r.debugEnemySeq || 0) + 1),
      });
      r.rosterRevision++;
      return;
    }
    // Issue #135: debug is otherwise a plain toggle; the former test tools
    // (cards, waves, scenarios) are gone. Leaving resets the game so no test
    // progress leaks into a normal game.
    requireGame(action === 'exit', 'Action de debug inconnue.', 400);
    requireGame(r.lab.enabled, 'Le mode debug est déjà inactif.');
    this.resetRoom(r, { enabled: false });
  }
  plan(r) {
    return r.plan || wavePlan(r.code, r.wave, r.started);
  }
  prepareWave(r) {
    // N counts every pilot of the room, those in purgatory included.
    const players = Math.max(1, r.pilots.size);
    r.upcomingPlan = prepareRoster(r.wave + 1, r.balance, undefined, players);
    r.preparation = {
      id: uid(),
      wave: r.wave + 1,
      power: money(r.upcomingPlan.budget),
      players,
      groups: forecast(r.upcomingPlan.roster),
    };
  }
  startWave(r) {
    if (r.preparation?.wave !== r.wave + 1) this.prepareWave(r);
    r.phase = 'combat';
    r.wave++;
    r.started = this.now();
    r.plan = r.upcomingPlan;
    r.upcomingPlan = r.preparation = null;
    r.rosterRevision = 0;
    r.next_wave_at = 0;
    r.kills.clear();
    r.enemyDamage = {};
    r.enemyHits.clear();
  }
  // Room snapshot for one reply. The room part (everything but the roster) is
  // cloned once; with snapshotShareMs and `share`, sync replies of all players
  // reuse it for at most that long instead of rebuilding and cloning the room
  // per player. Any other command rebuilds it, so its effects are seen at once.
  snapshot(r, { rosterKey = null, rosterMeta = null, share = false } = {}) {
    const now = this.now(),
      cached = r.sharedSnapshot;
    let room;
    if (
      share &&
      this.snapshotShareMs > 0 &&
      cached &&
      cached.key === snapshotRosterKey(r) &&
      now >= cached.at &&
      now - cached.at < this.snapshotShareMs
    )
      room = cached.room;
    else {
      this.advance(r);
      room = this.roomSnapshot(r);
      r.sharedSnapshot =
        this.snapshotShareMs > 0 ? { at: now, key: snapshotRosterKey(r), room } : null;
    }
    const plan = this.plan(r);
    return {
      ...room,
      ...(rosterKey === snapshotRosterKey(r)
        ? {}
        : rosterMeta?.core === snapshotRosterCore(r) &&
            rosterMeta.revision < r.rosterRevision &&
            rosterMeta.total < plan.roster.length
          ? { rosterAdd: clone(plan.roster.slice(rosterMeta.total)) }
          : { roster: clone(plan.roster) }),
      // The reply time stays exact: clients time the swarm from it.
      now,
      sentAt: now,
    };
  }
  roomSnapshot(r) {
    this.use(r);
    const now = this.now(),
      plan = this.plan(r),
      activePilots = this.live(r),
      pendingInstallations = Object.fromEntries(Object.keys(SHOP).map((item) => [item, 0])),
      purchases = [],
      arrived = [];
    for (const order of r.purchases.values())
      if (!order.placed) {
        pendingInstallations[order.item]++;
        const { token, item, owner, price } = order;
        purchases.push({ token, item, owner, price });
      }
    const bodies = new Map(r.purgatory.bodies.map((b) => [b.id, b]));
    const souls = [];
    for (const soul of r.souls.values()) {
      // The queue's insects travel as short rows in the arena (queueView): only the people here.
      if (soul.status !== 'waiting' || soul.kind !== 'player') continue;
      const body = bodies.get(soul.id);
      if (body)
        souls.push({
          ...soul,
          hp: body.health,
          body,
        });
    }
    const elapsed = (now - r.started) / 1000;
    for (const [index, enemy] of plan.roster.entries())
      if (
        !r.kills.has(index) &&
        (enemy.ground && r.groundEnabled
          ? r.groundAgents[enemy.id]?.arrived === true
          : elapsed >= enemy.spawn + enemy.duration)
      )
        arrived.push(enemy.id);
    const arrivedPower = arrived.reduce((sum, id) => sum + (plan.roster[id]?.power ?? 0), 0);
    return clone({
      code: r.code,
      balance: r.balance,
      ...(r.lab.enabled ? { lab: { enabled: true } } : {}),
      balanceRevision: r.balanceRevision,
      rosterRevision: r.rosterRevision,
      balanceOwner: activePilots
        .filter((p) => r.identityTokens.get(p.id) === r.balanceOwnerToken)
        .map((p) => p.id),
      wave: r.wave,
      started: r.started,
      phase: r.phase,
      infestation: r.infestation,
      mission_started: r.mission_started,
      next_wave_at: r.next_wave_at,
      preparation: r.preparation,
      groundNavigationActive: r.groundEnabled || r.groundDefense.structures.length > 0,
      dollars: r.dollars,
      bank: r.bank,
      rewardCount: r.rewardCount,
      equipment: r.equipment,
      groundDefense: groundSnapshot(r.groundDefense, this.now()),
      groundAgents: r.groundEnabled ? groundAgentsView(r.groundAgents) : {},
      deliveries: r.deliveries,
      pendingInstallations,
      purchases,
      initialStation: initialStation(),
      kills: valuesSet(r.kills),
      pilots: activePilots,
      vehicles: values(r.vehicles).map(
        ({ shots, updated, seats, contacts, contactPosition, contactWave, ...v }) => ({
          ...v,
          seats: [...seats].map(([seat, pilot]) => ({ vehicle: v.id, seat, pilot })),
        }),
      ),
      seatRequests: values(r.requests),
      effects: r.effects.slice(-64),
      ordnance: r.ordnance,
      difficulty: r.wave ? money(plan.budget) : 0,
      enemyDamage: r.enemyDamage,
      layout: r.layout,
      mapScale: { numerator: MAP.numerator, denominator: MAP.denominator },
      total: plan.roster.length,
      arrived,
      leaked: r.phase === 'combat' ? arrived.length : 0,
      leakedPower: r.phase === 'combat' ? money(arrivedPower) : 0,
      now,
      sentAt: now,
      souls,
      arena: queueView(r.purgatory),
      base: r.base,
      staff: r.staff,
      damage: [],
    });
  }
  assign(r, p, v, seat, token) {
    this.release(r, p);
    p.occupation++;
    v.seats.set(seat, p.id);
    p.vehicle_id = v.id;
    p.seat = seat;
    p.mode = seat === 'pilot' ? 'flight' : 'crew';
    p.board_paper = 2;
    p.state = {
      ...p.state,
      ...v.state,
      vehicle: v.id,
      seat,
      parked: null,
      fire: false,
      boarding: null,
      permits: [...new Set([...(p.state.permits || []), v.id])],
    };
  }
  kill(r, p, incarnation) {
    if (p.state.awaitingPurgatory) return;
    if (incarnation !== undefined && incarnation !== null && incarnation !== p.incarnation) return;
    if (incarnation == null && p.life === 'dead') return;
    // A death in the purgatory sends the soul back to the end of the queue
    // (papers to sign again), after the same observation as an office death.
    const before = world(p);
    const deathPosition = this.playerPosition(r, p) || p.state.p;
    this.release(r, p);
    for (const arena of [r.base, r.purgatory])
      if (arena.bodies) arena.bodies = arena.bodies.filter((b) => b.entity !== p.id);
    for (const s of r.souls.values())
      if (s.kind === 'player' && s.entity === p.id) s.status = 'gone';
    p.life = 'dead';
    p.health = 100;
    p.incarnation++;
    p.mode = 'foot';
    p.board_paper = 0;
    p.state = {
      ...initialState(),
      realm: 'purgatory',
      awaitingPurgatory: true,
      observationRealm: before,
      deathPosition,
    };
  }
  sync(r, p, b) {
    if (p.state.awaitingPurgatory) return;
    if (
      (b.incarnation !== undefined && b.incarnation !== p.incarnation) ||
      (b.occupation !== undefined && b.occupation !== p.occupation)
    )
      return;
    requireGame(validMotion(b.state), 'État invalide.', 400);
    const s = b.state,
      old = p.state,
      flying = p.life === 'alive' && p.mode === 'flight' && b.mode === 'flight';
    const safe = {
      ...old,
      p: flying ? s.p : old.p,
      q: flying ? s.q : old.q,
      v: flying ? s.v : old.v,
      hp: Math.max(0, Math.min(vehicleMaxHP(r.vehicles.get(p.vehicle_id)?.type), s.hp)),
      type: r.vehicles.get(p.vehicle_id)?.type,
      rotorPower: Number.isFinite(s.rotorPower) ? Math.max(0, Math.min(1, s.rotorPower)) : 1,
      collective: Number.isFinite(s.collective) ? Math.max(-1, Math.min(1, s.collective)) : 0,
      wing: s.wing,
      engine: s.engine,
      fire: (flying || ['crew', 'turret'].includes(p.mode)) && s.fire,
      // Rounds fired so far and the ricochets off moving surfaces reported lately: the other
      // players replay them (src/combat/remote-rounds.ts). Only their shape is checked.
      rounds: Number.isInteger(s.rounds) && s.rounds >= 0 ? Math.min(s.rounds, 2 ** 31 - 1) : 0,
      skids: Array.isArray(s.skids)
        ? s.skids
            .filter((k) => Array.isArray(k) && k.length === 8 && k.every(Number.isFinite))
            .slice(0, 8)
        : undefined,
      ground: s.ground || null,
      gas: Number.isFinite(s.gas) ? Math.max(0, Math.min(1, s.gas)) : (old.gas ?? 0.65),
      omega:
        Array.isArray(s.omega) && s.omega.length === 3 && s.omega.every(Number.isFinite)
          ? s.omega
          : old.omega || [0, 0, 0],
      trailerAngle: Number.isFinite(s.trailerAngle)
        ? Math.max(-TRAILER_LIMITS.yaw, Math.min(TRAILER_LIMITS.yaw, s.trailerAngle))
        : 0,
      trailerPitch: Number.isFinite(s.trailerPitch)
        ? Math.max(-TRAILER_LIMITS.pitch, Math.min(TRAILER_LIMITS.pitch, s.trailerPitch))
        : 0,
      steer: Number.isFinite(s.steer) ? Math.max(-1, Math.min(1, s.steer)) : 0,
      landed: flying ? !!s.landed : !!old.landed,
      aimPoint:
        Array.isArray(s.aimPoint) &&
        s.aimPoint.length === 3 &&
        s.aimPoint.every((v) => Number.isFinite(v) && Math.abs(v) < 10000)
          ? [...s.aimPoint]
          : undefined,
      turretDirection:
        Array.isArray(s.turretDirection) &&
        s.turretDirection.length === 3 &&
        s.turretDirection.every(Number.isFinite)
          ? s.turretDirection
          : [0, 0.3, -1],
    };
    p.state = safe;
    const v = r.vehicles.get(p.vehicle_id);
    if (v && p.seat === 'pilot' && flying) {
      v.state = {
        ...safe,
        hp: safe.hp === v.reportedHP ? v.state.hp : Math.min(v.state.hp, safe.hp),
        type: v.type,
      };
      v.reportedHP = safe.hp;
      if (!v.state.landed || v.state.hp <= 0) v.ready = 0;
    }
    // Motion reports have no vacant aircraft. Avoid sorting all connected pilots
    // 20 times/second per player just to iterate over an empty report list.
    if (p.life === 'alive' && p.mode === 'foot') this.base(r, p, b.ground);
    if (p.life === 'dead') this.arena(r, world(p), p, b.ground);
  }
  command(code, id, path, b = {}, options = {}) {
    const { r, p } = this.player(code, id);
    this.advance(r);
    requireGame(r.pilots.has(id), 'Connexion expirée. Rechargez la page.', 401);
    p.seen = this.now();
    r.touched = this.now();
    requireGame(
      !p.state.awaitingPurgatory ||
        [
          'sync',
          'enter-purgatory',
          'reset',
          'lab',
          'start',
          'leave',
          // A shell still in flight when its shooter dies keeps its effect.
          'heavy-impact',
          'heavy-bounce',
          'fixed-dca-impacts',
        ].includes(path),
      'Accédez au purgatoire avant d’agir.',
    );
    if (path === 'leave') {
      // Deliberate departure (tab closed): free the seat and leave at once.
      this.release(r, p);
      p.seen = this.now() - (RESUME_MS + 1);
    } else if (path === 'enter-purgatory') {
      requireGame(b.incarnation === p.incarnation && p.life === 'dead', 'Décès périmé.');
      if (p.state.awaitingPurgatory) {
        p.state.awaitingPurgatory = false;
        this.soul(r, 'player', p.id, p.name, p.state.realm);
      }
    } else if (path === 'lab') this.labCommand(r, b);
    else if (path === 'ground-defense') this.groundDefenseCommand(r, p, b);
    else if (path === 'sync') this.sync(r, p, b);
    else if (path === 'purchase-sign') this.purchaseSign(r, p, b);
    else if (path === 'place-purchase') this.placePurchase(r, p, b);
    else if (path === 'fixed-dca-fire') {
      const result = this.fixedDcaFire(r, p, b);
      if (result) return result;
    } else if (path === 'antitank-fire' || path === 'heavy-dca-fire')
      this.fixedShellFire(r, p, b, path === 'antitank-fire' ? 'antitank' : 'dcaHeavy');
    else if (path === 'start') {
      if (!r.mission_started && !b.preparation) {
        r.mission_started = 1;
        r.next_wave_at = this.now() + r.balance.initialDelay * 1000;
        this.prepareWave(r);
      } else if (r.phase === 'prep' && r.preparation && b.preparation === r.preparation.id)
        // Any player may launch the announced wave before the countdown ends.
        this.startWave(r);
    } else if (path === 'reset') {
      if (b.epoch !== undefined && b.epoch !== r.base.epoch) return this.snapshot(r, options);
      this.resetRoom(r);
    } else if (path === 'bank-sign') {
      requireGame(
        b.epoch === undefined || b.epoch === r.base.epoch,
        'La partie a changé. Relisez le contrat.',
      );
      requireGame(
        Number.isInteger(b.slot) && b.slot >= 0 && b.slot < 3 && Number.isSafeInteger(b.serial),
        'Contrat bancaire invalide.',
        400,
      );
      requireGame(signature(b.signature), 'Signez le contrat bancaire.');
      try {
        const cents = Math.round(r.dollars * 100);
        r.dollars = (cents + signLoan(r.bank, b.slot, b.serial, cents, r.wave)) / 100;
      } catch (e) {
        requireGame(false, e.message);
      }
    } else if (path === 'bed-contract') {
      requireGame(
        p.life === 'alive' &&
          p.mode === 'foot' &&
          b.incarnation === p.incarnation &&
          b.epoch === r.base.epoch,
        'Corps ou partie périmés.',
      );
      const bed = r.equipment.find((e) => e.kind === 'bed' && e.slot === b.bed),
        body = this.base(r, p, b.ground);
      requireGame(
        bed && body && body.grounded && bedAccess(baseWorld(body), bed),
        'Approchez du lit avant de signer.',
      );
      requireGame(signature(b.signature), 'Signez le contrat personnel.');
      if (b.cancel) requireGame(p.bedId === bed.slot, 'Ce lit n’est pas votre point actif.');
      else requireGame(bedSpawn(bed), 'Lit impraticable.');
      p.bedId = b.cancel ? null : bed.slot;
      r.bedContracts.set(r.identityTokens.get(p.id), p.bedId);
    } else if (path === 'fall-impact') {
      requireGame(
        p.life === 'alive' && p.mode === 'foot' && b.incarnation === p.incarnation,
        'Corps périmé.',
      );
      requireGame(
        typeof b.shot === 'string' &&
          b.shot.length < 160 &&
          Number.isFinite(b.speed) &&
          b.speed >= 0 &&
          b.speed <= 100,
        'Impact invalide.',
        400,
      );
      const impactKey = JSON.stringify(['fall', p.id, p.incarnation, b.shot]);
      if (!r.hits.has(impactKey)) {
        requireGame(r.hits.size < 128000, 'Registre d’impacts saturé.');
        r.hits.add(impactKey);
        // Debug mode: falls never hurt (issue #100).
        if (!r.lab.enabled) p.health = Math.max(0, p.health - impactDamage(b.speed));
        if (!p.health) this.kill(r, p, p.incarnation);
      }
    } else if (path === 'buy') {
      requireGame(SHOP[b.item]?.kind !== 'vehicle', 'Signez le bon puis posez le véhicule.');
      this.buy(r, p, b);
    } else if (['vehicle-select', 'vehicle-sign', 'vehicle-exit'].includes(path))
      this.vehicle(r, p, path, b);
    else if (['equipment-select', 'equipment-sign', 'turret'].includes(path))
      this.equipment(r, p, path, b);
    else if (['seat-request', 'seat-sign', 'seat-reject'].includes(path)) this.seat(r, p, path, b);
    else if (path === 'aircraft-fire') return clone(this.fire(r, p, b));
    else if (path === 'fixed-dca-impacts') return this.rapidDcaImpacts(r, p, b.impacts);
    else if (path === 'heavy-impact') this.heavyImpact(r, p, b);
    else if (path === 'heavy-bounce') this.heavyBounce(r, p, b);
    else if (path === 'heavy-fire') this.heavyFire(r, p, b);
    else if (path === 'hit') this.hit(r, p, b);
    else if (path === 'friendly-hit') this.friendly(r, p, b);
    else if (path === 'vip-pass') this.vipPass(r, p, b);
    else if (path === 'purgatory-hit') this.purgatoryHit(r, p, b);
    else if (path === 'soul-board') this.soulBoard(r, p, b);
    else if (path === 'blast') {
      requireGame(
        p.life === 'alive' &&
          p.mode === 'turret' &&
          typeof b.shot === 'string' &&
          b.shot.length <= 120 &&
          Array.isArray(b.p) &&
          b.p.length === 3 &&
          b.p.every(Number.isFinite),
        'Explosion invalide.',
        400,
      );
      if (!r.effects.some((e) => e.shot === b.shot))
        r.effects.push({
          id: ++r.effectSeq,
          kind: 'blast',
          p: b.p,
          shot: b.shot,
          radius:
            Math.min(MAP.metres(FLAK.lightRadius), Math.max(0, Number(b.radius) || 0)) || undefined,
          at: this.now(),
        });
    } else if (path === 'death') {
      if (
        p.life === 'alive' &&
        p.seat === 'pilot' &&
        (b.incarnation === undefined || b.incarnation === p.incarnation)
      ) {
        const v = r.vehicles.get(p.vehicle_id);
        if (v) {
          if (b.state && validMotion(b.state)) v.state = { ...v.state, ...b.state };
          v.state.hp = 0;
          v.ready = 0;
          for (const id of [...v.seats.values()]) {
            const mate = r.pilots.get(id);
            if (mate && mate !== p) this.kill(r, mate, mate.incarnation);
          }
        }
      }
      this.kill(r, p, b.incarnation);
    } else if (path === 'sign') this.sign(r, p, b);
    else requireGame(false, 'Action inconnue.', 404);
    const result = this.snapshot(r, { ...options, share: path === 'sync' });
    result.damage = clone(
      r.damageEvents.filter(
        (e) =>
          e.target === p.id && e.id > (Number.isSafeInteger(b.damageSince) ? b.damageSince : 0),
      ),
    );
    return result;
  }

  rememberGroundOrder(r, key) {
    if (!key) return;
    r.groundDefenseOrders.set(key, true);
    if (r.groundDefenseOrders.size > 2048)
      r.groundDefenseOrders.delete(r.groundDefenseOrders.keys().next().value);
  }
  // Occupiable posts are also equipment slots (signatures, seats, refills).
  registerFortification(r, id) {
    const structure = r.groundDefense.structures.find((s) => s.id === id);
    structure.slot = r.equipment.length;
    structure.x = structure.position[0];
    structure.y = Math.max(0.00005, structure.y || 0);
    structure.z = structure.position[1];
    structure.name = FORTIFICATIONS[structure.kind].name;
    r.equipment.push(structure);
  }

  advanceGroundDrops(r, now) {
    const drops = r.groundDefense.drops;
    if (!drops?.length) return;
    for (const drop of [...drops]) {
      if (deliveryHeightAt(drop, now) > drop.landingY) continue;
      drops.splice(drops.indexOf(drop), 1);
      try {
        const { ids } = groundCommand(
          r.groundDefense,
          drop.command,
          [drop.x, drop.z],
          drop.price,
          now,
          { castor: true, y: drop.landingY },
        );
        if (isFortification(drop.kind)) this.registerFortification(r, ids[0]);
      } catch {
        r.dollars = money(r.dollars + drop.price); // the spot was taken meanwhile
      }
      r.groundDefense.revision++;
    }
  }

  fixedDcaFire(r, p, b) {
    const gun = r.equipment[b.station];
    requireGame(
      p.life === 'alive' &&
        p.mode === 'turret' &&
        Number.isInteger(b.station) &&
        p.state.turret === b.station &&
        (isFixedDca(gun?.kind) || (isFortification(gun?.kind) && gun.hp > 0)) &&
        p.incarnation === b.incarnation,
      'Occupez ce poste pour tirer.',
    );
    // The heavy gun fires server shells only (antitank-fire), never client rounds.
    requireGame(!['antitank', 'dcaHeavy'].includes(gun.kind), 'Le canon lourd tire des obus.');
    if (gun.kind === 'dcaRapid') return this.rapidDcaFire(r, p, gun, b.shots);
    requireGame(
      typeof b.shot === 'string' && b.shot.length > 0 && b.shot.length <= 120,
      'Identifiant de tir invalide.',
      400,
    );
    const key = p.id + ':' + p.incarnation + ':' + b.shot;
    if (r.fixedDcaShots.has(key)) return;
    requireGame(gun.ammo >= 1, 'Cette arme est à court de munitions.');
    requireGame(r.fixedDcaShots.size < 128000, 'Trop de tirs enregistrés.', 429);
    gun.ammo -= 1;
    gun.lastShotAt = this.now();
    r.fixedDcaShots.add(key);
  }

  purchaseSnapshot(r) {
    return {
      equipment: r.equipment,
      deliveries: r.deliveries,
      pendingInstallations: Object.fromEntries(
        Object.keys(SHOP).map((k) => [
          k,
          values(r.purchases).filter((o) => o.item === k && !o.placed).length,
        ]),
      ),
    };
  }

  advanceDeliveries(r, now) {
    for (const delivery of r.deliveries) {
      const landing = deliveryLanding(delivery, groundFor(r.layout, this.solids), [
        ...r.equipment,
        initialStation(),
        ...values(r.vehicles)
          .filter((v) => v.state.landed)
          .map((v) => ({
            x: v.state.p[0],
            y: v.state.p[1],
            z: v.state.p[2],
            clearance: (VEHICLES[v.type].span * ACTOR_UNIT) / 2,
          })),
      ]);
      delivery.fromY ??= delivery.y;
      delivery.startedAt ??= delivery.at;
      delivery.landingY = landing?.y ?? 0.00005;
      delivery.y = deliveryHeightAt(delivery, now);
      delivery.at = now;
      if (!landing) {
        delivery.y = Math.max(0.00005, delivery.y);
        continue;
      }
      if (delivery.y > landing.y) continue;
      if (VEHICLES[delivery.item]) this.createVehicle(r, delivery.item, 'purchase', landing);
      else this.installEquipment(r, delivery.item, landing);
      delivery.done = true;
    }
    r.deliveries = r.deliveries.filter((d) => !d.done);
  }
  placePurchase(r, p, b) {
    const order = r.purchases.get(b.token);
    requireGame(order && order.owner === p.id, 'Cet achat ne vous appartient pas.');
    if (order.placed) return;
    requireGame(
      b.epoch === r.base.epoch && b.incarnation === p.incarnation,
      'Corps ou partie périmés.',
    );
    requireGame(
      !inSky(this.playerPosition(r, p)?.[1] ?? 0),
      'On ne pose rien dans le ciel de Saint Pierre.',
    );
    // Use exactly the same placement rules as ordinary purchases, with a private
    // prepaid flag rather than crediting the wallet or temporarily removing an order.
    this.buy(r, p, { ...b, item: order.item, request: 'place:' + b.token }, order);
    order.placed = true;
  }
  // Enemy positions for vehicle contacts. advance() runs on every command of
  // every player (twice per sync); recomputing the whole swarm each time made
  // server cost grow as players × enemies. Positions are reused for at most
  // CONTACT_FRAME_MS, and recomputed at once if the roster, wave or clock
  // goes back. Vehicle segments are still swept exactly on every call.
  contactFrames(r, plan, now) {
    const c = r.contactFrameCache;
    if (
      c &&
      c.roster === plan.roster &&
      c.revision === r.rosterRevision &&
      c.wave === r.wave &&
      c.started === r.started &&
      c.ground === r.groundAgents &&
      c.agents === Object.keys(r.groundAgents).length &&
      now >= c.at &&
      now - c.at < CONTACT_FRAME_MS
    )
      return c.frames;
    const frames = swarmFrame(plan.roster, (now - r.started) / 1000, r.groundAgents);
    r.contactFrameCache = {
      roster: plan.roster,
      revision: r.rosterRevision,
      wave: r.wave,
      started: r.started,
      ground: r.groundAgents,
      agents: Object.keys(r.groundAgents).length,
      at: now,
      frames,
    };
    return frames;
  }

  installEquipment(r, kind, placement) {
    r.equipment.push({
      ...placement,
      kind,
      name: SHOP[kind].name,
      slot: r.equipment.length,
      ...(isFixedDca(kind) ? { ammo: FIXED_DCA[kind].ammo } : {}),
    });
  }

  expireOrdnance(r, now) {
    if (!r.ordnance.length) return;
    r.ordnance = r.ordnance.filter((shot) => {
      const alive = now <= shot.at + HEAVY[shot.weapon].lifetime * 1000 + IMPACT_GRACE_MS;
      if (!alive) this.endOrdnance(r, shot, now);
      return alive;
    });
  }
  endOrdnance(r, shot, now) {
    if (shot.weapon !== 'missile') return;
    const v = r.vehicles.get(shot.vehicle);
    if (v) v.nextMissileAt = now + 2000 / r.balance.fireRate;
  }
  // A shell that ricocheted: its flight restarts from the shooter's new position and velocity,
  // for the players who fly it from the record. Same trust as the impact.
  heavyBounce(r, p, b) {
    requireGame(typeof b.shot === 'string' && b.shot.length <= 120, 'Rebond invalide.', 400);
    const shot = r.ordnance.find((s) => s.shot === b.shot && s.shooter === p.id);
    if (!shot) return;
    const vector = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
    requireGame(
      vector(b.p) &&
        vector(b.v) &&
        Number.isFinite(b.age) &&
        Number.isFinite(b.updated) &&
        Number.isInteger(b.bounces),
      'Rebond invalide.',
      400,
    );
    // Only the latest bounce counts if reports arrive out of order.
    if (b.bounces <= (shot.bounces ?? 0)) return;
    Object.assign(shot, {
      p: [...b.p],
      v: [...b.v],
      age: b.age,
      updated: b.updated,
      bounces: b.bounces,
    });
  }

  playerPosition(r, p) {
    if (p.mode === 'turret') {
      const s = r.equipment[p.state.turret];
      return s ? [s.x, s.y + MAP.metres(1), s.z] : null;
    }
    const body = r.base.bodies?.find((b) => b.entity === p.id),
      position = body && baseWorld(body);
    return position ? [position.x, position.y + MAP.metres(0.9), position.z] : null;
  }

  once(r, key, action, ledger = r.hits) {
    if (ledger.has(key)) return;
    requireGame(ledger.size < 128000, 'Limite d’impacts atteinte ; relancez la partie.', 429);
    action();
    ledger.add(key);
  }
  defeatEnemy(r, index, position = null) {
    if (r.kills.has(index)) return false;
    const plan = this.plan(r),
      e = plan.roster[index];
    if (!e) return false;
    r.kills.add(index);
    this.soul(r, 'enemy', r.wave + ':' + index, e.name, 'purgatory', e.type);
    if (e.onDeath?.spawn) {
      const at = (this.now() - r.started) / 1000;
      const location = position || swarmFrame(plan.roster, at, r.groundAgents)[index]?.p;
      if (location) {
        const children = spawnOffspring(
          e,
          location,
          at,
          r.balance,
          plan.roster.length,
          r.wave,
          Math.max(0, MAX_OFFSPRING_ROSTER - plan.roster.length),
        );
        if (children.length) {
          plan.roster.push(...children);
          assignMidgeSwarmSizes(plan.roster);
          r.rosterRevision++;
        }
      }
    }
    return true;
  }
  rapidDcaImpacts(r, p, impacts) {
    requireGame(Array.isArray(impacts) && impacts.length <= 16, 'Impacts invalides.', 400);
    for (const impact of impacts) {
      if (typeof impact?.shot !== 'string' || !this.rapidImpactAllowed(r, p, impact.shot)) continue;
      if (Number.isInteger(impact.enemy)) this.hit(r, p, impact);
      else if (impact.vehicle ? r.vehicles.has(impact.vehicle) : r.pilots.has(impact.target)) {
        try {
          this.friendly(r, p, impact);
        } catch (error) {
          // The target can disappear or move between realms before arrival.
          if (error.status !== 409) throw error;
        }
      }
    }
    return {};
  }
  rapidImpactAllowed(r, p, shot) {
    return r.rapidDcaShots.has(p.id + ':' + p.incarnation + ':' + shot);
  }
  hit(r, p, b) {
    const e = this.plan(r).roster[b.enemy];
    if (
      p.life !== 'alive' ||
      r.phase !== 'combat' ||
      b.wave !== r.wave ||
      !Number.isInteger(b.enemy) ||
      !e
    )
      return;
    if (r.kills.has(b.enemy)) return;
    const rapid = typeof b.shot === 'string' && b.shot.startsWith(p.id + ':rapid:');
    // Nobody carries a weapon on foot (docs/gameplay.md).
    if (rapid ? !this.rapidImpactAllowed(r, p, b.shot) : p.mode === 'foot') return;
    const damage = rapid
      ? RAPID_DCA_DAMAGE
      : Math.max(1, declaredDamage(b.amount) || PROJECTILES.mg.damage);
    const amount = damage * r.balance.damage;
    this.once(
      r,
      JSON.stringify(['enemy', r.wave, b.enemy, p.id, String(b.shot || 'legacy').slice(0, 120)]),
      () => {
        this.creditEnemy(r, this.hitSource(r, p, b, rapid), b.enemy, e, amount);
        r.enemyDamage[b.enemy] = (r.enemyDamage[b.enemy] || 0) + amount;
        if (r.enemyDamage[b.enemy] >= e.hp) this.defeatEnemy(r, b.enemy);
      },
      r.enemyHits,
    );
  }

  // A player on foot on Saint Pierre's cloud is in the purgatory (docs/purgatory-sky.md):
  // a soul of the queue, whatever brought him there, standing where he stepped out.
  toPurgatory(r, p, world) {
    for (const arena of [r.base, r.purgatory])
      if (arena.bodies) arena.bodies = arena.bodies.filter((b) => b.entity !== p.id);
    for (const s of r.souls.values())
      if (s.kind === 'player' && s.entity === p.id) s.status = 'gone';
    p.life = 'dead';
    p.incarnation++;
    p.mode = 'foot';
    p.board_paper = 0;
    p.state = { ...initialState(), realm: 'purgatory', awaitingPurgatory: false };
    const at = worldArena(PURGATORY_FRAME, world.x, world.z),
      soul = this.soul(r, 'player', p.id, p.name);
    soul.spawn = { x: Math.max(-9.5, Math.min(9.5, at.x)), z: Math.max(0.5, Math.min(78, at.z)) };
  }
  // A soul climbs into an aircraft standing in Saint Pierre's sky (on the cloud): it
  // leaves the queue and lives again, in that seat (docs/purgatory-sky.md).
  soulBoard(r, p, b) {
    requireGame(p.life === 'dead' && world(p) === 'purgatory', 'Seule une âme peut embarquer ici.');
    const v = r.vehicles.get(b.vehicle);
    requireGame(v && v.state.hp > 0 && inSky(v.state.p?.[1] ?? 0), 'Appareil hors du ciel.');
    const seat = VEHICLES[v.type].seats.find((seat) => !v.seats.has(seat));
    requireGame(seat, 'Aucune place libre.');
    for (const s of r.souls.values())
      if (s.kind === 'player' && s.entity === p.id && s.status === 'waiting') {
        s.status = 'gone';
        const body = r.purgatory.bodies?.find((x) => x.id === s.id);
        if (body) body.gone = true;
      }
    p.life = 'alive';
    p.health = 100;
    p.incarnation++;
    p.board_paper = 0;
    p.state = initialState();
    this.assign(r, p, v, seat);
  }
  vipPass(r, p, b) {
    requireGame(
      p.life === 'dead' && world(p) === 'purgatory' && signature(b.signature),
      'Signez le coupe-file au purgatoire.',
    );
    requireGame(!r.staff.vipGuard.down, 'Le vigile est mort : l’accès VIP est fermé.');
    requireGame(
      b.epoch === r.base.epoch && b.incarnation === p.incarnation,
      'Partie ou décès périmés.',
    );
    const s = values(r.souls).find(
      (s) =>
        s.kind === 'player' &&
        s.entity === p.id &&
        s.realm === 'purgatory' &&
        s.status === 'waiting',
    );
    requireGame(s, 'Âme absente de la file.');
    if (s.vip) return;
    const price = vipPrice(r.wave);
    requireGame(
      Math.round(r.dollars * 100) >= price * 100,
      `Caisse commune insuffisante : le coupe-file coûte ${price} $.`,
    );
    r.dollars = money(r.dollars - price);
    s.vip = true;
  }
}
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(purgatoryMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(economyMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(combatMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(vehicleMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(groundMethods));
function valuesSet(s) {
  return [...s];
}
