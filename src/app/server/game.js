import { COMMANDS } from './commands.ts';
import { ROOM_STEPS } from './room-schedule.ts';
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
export const clone = (x) => structuredClone(x);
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
  use(room) {
    setActiveLayout(room.layout);
    return room;
  }
  live(room) {
    return values(room.pilots).filter((p) => p.seen > this.now() - PRESENCE_MS);
  }
  // A number from 1 to 65535 that no present pilot of the room has (src/engine/net/motion-wire.ts).
  motionIndex(room) {
    const used = new Set([...room.pilots.values()].map((p) => p.motionIndex));
    do room.motionSequence = (room.motionSequence % 65535) + 1;
    while (used.has(room.motionSequence));
    return room.motionSequence;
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
  release(room, player) {
    player.occupation++;
    const v = room.vehicles.get(player.vehicle_id);
    if (v?.seats.get(player.seat) === player.id) v.seats.delete(player.seat);
    player.vehicle_id = null;
    player.seat = null;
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
    for (const [code, room] of this.rooms)
      if (!this.live(room).length && this.now() - room.touched > this.roomTTL) {
        room.ecsHost?.dispose();
        this.rooms.delete(code);
      }
  }

  base(room, player = null, report = null) {
    // The pilots as they are: their states are read, never copied through JSON.
    reconcileBase(room.base, this.live(room), this.now());
    room.base.time = this.now();
    room.base.revision = (room.base.revision || 0) + 1;
    const body = player && room.base.bodies.find((body) => body.entity === player.id);
    if (body) relayBodyReport(room.base, body, report, this.now());
    return body;
  }
  soul(room, kind, entity, name, realm = 'purgatory', enemy_type = 'midge') {
    const s = {
      id: ++room.soulSeq,
      room: room.code,
      kind,
      entity,
      name,
      realm,
      enemy_type,
      place: room.soulSeq,
      paper: 0,
      status: 'waiting',
      damage: 0,
    };
    room.souls.set(s.id, s);
    return s;
  }
  releaseSoul(room, s) {
    if (s.status !== 'waiting') return;
    s.status = 'gone';
    // A freed staff soul goes back to its post, unhurt; an insect's pays the team.
    if (isStaff(s.enemy_type)) room.staff[s.enemy_type] = { hp: STAFF_HP, down: false };
    else if (s.kind === 'enemy') this.reward(room, ENEMY_TYPES[s.enemy_type].power);
  }
  reward(room, amount) {
    const credit = money(amount, room.balance.rewards);
    room.dollars = money(room.dollars + credit);
    const accumulated = money((room.rewardFraction || 0) + credit);
    room.rewardCount += Math.floor(accumulated);
    room.rewardFraction = money(accumulated % 1);
  }

  // ------------------------------------------------------------ statistiques
  // Poste tenu par un pilote vivant : { item, seat }, ou null (docs/stats.md).
  statSeat(room, player) {
    if (player.life !== 'alive') return null;
    if (player.mode === 'turret') {
      const kind = room.equipment[player.state?.turret]?.kind;
      return kind ? { item: kind, seat: 'operator' } : null;
    }
    const v = player.vehicle_id ? room.vehicles.get(player.vehicle_id) : null;
    if (v && player.seat) return { item: v.type, seat: player.seat };
    return null;
  }
  hitSource(room, player, body, rapid) {
    const seat = this.statSeat(room, player);
    if (!seat) return null;
    if (rapid) return { ...seat, weapon: 'rapid' };
    return { ...seat, weapon: typeof body.weapon === 'string' ? body.weapon.slice(0, 24) : 'mg' };
  }
  heavySource(room, player, shot) {
    const station = shot.station == null ? null : room.equipment[shot.station];
    if (station?.kind) return { item: station.kind, seat: 'operator', weapon: shot.weapon };
    const v = shot.vehicle ? room.vehicles.get(shot.vehicle) : null;
    if (!v) return null;
    return {
      item: v.type,
      seat: player.vehicle_id === v.id && player.seat ? player.seat : '?',
      weapon: shot.weapon,
    };
  }
  // Credits the shooter's seat with the share of the enemy's power the damage
  // removes: no last-hit bias, nothing for damage beyond the remaining HP.
  creditEnemy(room, source, index, enemy, amount) {
    if (room.lab.enabled || !source || !enemy || !(enemy.hp > 0)) return;
    const done = room.enemyDamage[index] || 0,
      effective = Math.max(0, Math.min(amount, enemy.hp - done));
    if (effective > 0)
      this.stats.credit(
        room,
        source,
        (effective / enemy.hp) * enemy.power,
        enemy.ground ? 'ground' : 'air',
      );
  }
  // Seat-seconds of the crews in combat; the clock only runs during a wave.
  sampleStats(room, now) {
    const dt = this.stats.step(room, now, room.phase === 'combat' && !room.lab.enabled);
    if (!dt) return;
    for (const pilot of room.pilots.values()) {
      const seat = this.statSeat(room, pilot);
      if (seat) this.stats.occupy(room, seat.item, seat.seat, dt);
    }
    for (const vehicle of room.vehicles.values())
      if (vehicle.seats.size && vehicle.state.hp > 0)
        this.stats.vehicleTime(room, vehicle.type, VEHICLES[vehicle.type].seats.length, dt);
  }
  advance(room) {
    this.use(room);
    if (room.lab.enabled) room.dollars = LAB_FUNDS;
    const now = this.now();
    // The order of the room's step: src/app/server/room-schedule.ts.
    for (const step of ROOM_STEPS) step(this, room, now);
    if (room.lab.enabled) room.dollars = LAB_FUNDS;
  }
  resetRoom(room, lab = room.lab) {
    this.stats.discard(room);
    const pilots = room.pilots;
    const identities = room.identityTokens;
    const balance = room.balance;
    const owner = room.balanceOwnerToken;
    const revision = room.balanceRevision;
    room.ecsHost?.dispose();
    room.ecsHost = null;
    Object.assign(room, roomState(room.code, this.now(), room.layout));
    room.balance = balance;
    room.balanceOwnerToken = owner;
    room.balanceRevision = revision + 1;
    room.lab = lab;
    room.dollars = lab.enabled ? LAB_FUNDS : balance.startingMoney;
    room.pilots = pilots;
    room.identityTokens = identities;
    room.playerSequence = Math.max(0, ...values(pilots).map((pilot) => pilot.colorSequence || 0));
    for (const pilot of pilots.values())
      room.playerColors.set(identities.get(pilot.id), pilot.colorSequence);
    for (const token of identities.values()) room.bedContracts.set(token, null);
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
  setLabWave(room, wave) {
    requireGame(
      Number.isSafeInteger(wave) && wave >= 1 && wave <= 100,
      'Vague : entier de 1 à 100.',
      400,
    );
    room.wave = wave - 1;
    room.phase = 'prep';
    room.plan = { budget: 0, roster: [] };
    room.upcomingPlan = null;
    room.preparation = null;
    room.started = 0;
    room.mission_started = 1;
    room.next_wave_at = 0;
    room.infestation = 0;
    room.kills.clear();
    room.enemyDamage = {};
    room.enemyHits.clear();
    room.rosterRevision = 0;
    room.groundEnabled = false;
    room.groundAgents = {};
    room.groundWave = -1;
    room.groundAt = 0;
    room.ordnance = [];
    room.ordnanceShots.clear();
    room.fixedDcaShots.clear();
    room.rapidDcaShots.clear();
    this.prepareWave(room);
  }
  labCommand(room, body) {
    requireGame(body.epoch === room.base.epoch, 'La partie a changé ; rouvrez le mode debug.', 409);
    const action = body.action;
    if (action === 'enable') {
      requireGame(!room.lab.enabled, 'Le mode debug est déjà actif.');
      room.lab.enabled = true;
      room.dollars = LAB_FUNDS;
      if (!room.mission_started) this.setLabWave(room, 1);
      return;
    }
    // Enemies placed from the shop's debug columns (debug-enemies.ts), one per
    // order, appended to the running wave like a brood.
    if (action === 'place' || action === 'clear-dummies') {
      requireGame(room.lab.enabled, 'Activez le mode debug pour poser un ennemi.');
      requireGame(room.phase === 'combat', 'Lancez une vague pour poser un ennemi.');
      const plan = this.plan(room);
      if (action === 'clear-dummies') {
        for (const index of standingDummies(plan.roster, room.kills)) room.kills.add(index);
        return;
      }
      let placement;
      try {
        placement = debugPlacement(body);
      } catch (error) {
        requireGame(false, error.message, 400);
      }
      appendDebugEnemy(plan.roster, placement, {
        time: (this.now() - room.started) / 1000,
        balance: room.balance,
        seq: (room.debugEnemySeq = (room.debugEnemySeq || 0) + 1),
      });
      room.rosterRevision++;
      return;
    }
    // Issue #135: debug is otherwise a plain toggle; the former test tools
    // (cards, waves, scenarios) are gone. Leaving resets the game so no test
    // progress leaks into a normal game.
    requireGame(action === 'exit', 'Action de debug inconnue.', 400);
    requireGame(room.lab.enabled, 'Le mode debug est déjà inactif.');
    this.resetRoom(room, { enabled: false });
  }
  plan(room) {
    return room.plan || wavePlan(room.code, room.wave, room.started);
  }
  prepareWave(room) {
    // N counts every pilot of the room, those in purgatory included.
    const players = Math.max(1, room.pilots.size);
    room.upcomingPlan = prepareRoster(room.wave + 1, room.balance, undefined, players);
    room.preparation = {
      id: uid(),
      wave: room.wave + 1,
      power: money(room.upcomingPlan.budget),
      players,
      groups: forecast(room.upcomingPlan.roster),
    };
  }
  startWave(room) {
    if (room.preparation?.wave !== room.wave + 1) this.prepareWave(room);
    room.phase = 'combat';
    room.wave++;
    room.started = this.now();
    room.plan = room.upcomingPlan;
    room.upcomingPlan = room.preparation = null;
    room.rosterRevision = 0;
    room.next_wave_at = 0;
    room.kills.clear();
    room.enemyDamage = {};
    room.enemyHits.clear();
  }
  // Room snapshot for one reply. The room part (everything but the roster) is
  // cloned once; with snapshotShareMs and `share`, sync replies of all players
  // reuse it for at most that long instead of rebuilding and cloning the room
  // per player. Any other command rebuilds it, so its effects are seen at once.
  snapshot(room, { rosterKey = null, rosterMeta = null, share = false } = {}) {
    const now = this.now(),
      cached = room.sharedSnapshot;
    let roomSnapshot;
    if (
      share &&
      this.snapshotShareMs > 0 &&
      cached &&
      cached.key === snapshotRosterKey(room) &&
      now >= cached.at &&
      now - cached.at < this.snapshotShareMs
    )
      roomSnapshot = cached.room;
    else {
      this.advance(room);
      roomSnapshot = this.roomSnapshot(room);
      room.sharedSnapshot =
        this.snapshotShareMs > 0
          ? { at: now, key: snapshotRosterKey(room), room: roomSnapshot }
          : null;
    }
    const plan = this.plan(room);
    return {
      ...roomSnapshot,
      ...(rosterKey === snapshotRosterKey(room)
        ? {}
        : rosterMeta?.core === snapshotRosterCore(room) &&
            rosterMeta.revision < room.rosterRevision &&
            rosterMeta.total < plan.roster.length
          ? { rosterAdd: clone(plan.roster.slice(rosterMeta.total)) }
          : { roster: clone(plan.roster) }),
      // The reply time stays exact: clients time the swarm from it.
      now,
      sentAt: now,
    };
  }
  roomSnapshot(room) {
    this.use(room);
    const now = this.now(),
      plan = this.plan(room),
      activePilots = this.live(room),
      pendingInstallations = Object.fromEntries(Object.keys(SHOP).map((item) => [item, 0])),
      purchases = [],
      arrived = [];
    for (const order of room.purchases.values())
      if (!order.placed) {
        pendingInstallations[order.item]++;
        const { token, item, owner, price } = order;
        purchases.push({ token, item, owner, price });
      }
    const bodies = new Map(room.purgatory.bodies.map((body) => [body.id, body]));
    const souls = [];
    for (const soul of room.souls.values()) {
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
    const elapsed = (now - room.started) / 1000;
    for (const [index, enemy] of plan.roster.entries())
      if (
        !room.kills.has(index) &&
        (enemy.ground && room.groundEnabled
          ? room.groundAgents[enemy.id]?.arrived === true
          : elapsed >= enemy.spawn + enemy.duration)
      )
        arrived.push(enemy.id);
    const arrivedPower = arrived.reduce((sum, id) => sum + (plan.roster[id]?.power ?? 0), 0);
    return clone({
      code: room.code,
      balance: room.balance,
      ...(room.lab.enabled ? { lab: { enabled: true } } : {}),
      balanceRevision: room.balanceRevision,
      rosterRevision: room.rosterRevision,
      balanceOwner: activePilots
        .filter((activePilot) => room.identityTokens.get(activePilot.id) === room.balanceOwnerToken)
        .map((p) => p.id),
      wave: room.wave,
      started: room.started,
      phase: room.phase,
      infestation: room.infestation,
      mission_started: room.mission_started,
      next_wave_at: room.next_wave_at,
      preparation: room.preparation,
      groundNavigationActive: room.groundEnabled || room.groundDefense.structures.length > 0,
      dollars: room.dollars,
      bank: room.bank,
      rewardCount: room.rewardCount,
      equipment: room.equipment,
      groundDefense: groundSnapshot(room.groundDefense, this.now()),
      groundAgents: room.groundEnabled ? groundAgentsView(room.groundAgents) : {},
      deliveries: room.deliveries,
      pendingInstallations,
      purchases,
      initialStation: initialStation(),
      kills: valuesSet(room.kills),
      pilots: activePilots,
      vehicles: values(room.vehicles).map(
        ({ shots, updated, seats, contacts, contactPosition, contactWave, ...v }) => ({
          ...v,
          seats: [...seats].map(([seat, pilot]) => ({ vehicle: v.id, seat, pilot })),
        }),
      ),
      seatRequests: values(room.requests),
      effects: room.effects.slice(-64),
      ordnance: room.ordnance,
      difficulty: room.wave ? money(plan.budget) : 0,
      enemyDamage: room.enemyDamage,
      layout: room.layout,
      mapScale: { numerator: MAP.numerator, denominator: MAP.denominator },
      total: plan.roster.length,
      arrived,
      leaked: room.phase === 'combat' ? arrived.length : 0,
      leakedPower: room.phase === 'combat' ? money(arrivedPower) : 0,
      now,
      sentAt: now,
      souls,
      arena: queueView(room.purgatory),
      base: room.base,
      staff: room.staff,
      damage: [],
    });
  }
  assign(room, player, v, seat, token) {
    this.release(room, player);
    player.occupation++;
    v.seats.set(seat, player.id);
    player.vehicle_id = v.id;
    player.seat = seat;
    player.mode = seat === 'pilot' ? 'flight' : 'crew';
    player.board_paper = 2;
    player.state = {
      ...player.state,
      ...v.state,
      vehicle: v.id,
      seat,
      parked: null,
      fire: false,
      boarding: null,
      permits: [...new Set([...(player.state.permits || []), v.id])],
    };
  }
  kill(room, player, incarnation) {
    if (player.state.awaitingPurgatory) return;
    if (incarnation !== undefined && incarnation !== null && incarnation !== player.incarnation)
      return;
    if (incarnation == null && player.life === 'dead') return;
    // A death in the purgatory sends the soul back to the end of the queue
    // (papers to sign again), after the same observation as an office death.
    const before = world(player);
    const deathPosition = this.playerPosition(room, player) || player.state.p;
    this.release(room, player);
    for (const arena of [room.base, room.purgatory])
      if (arena.bodies) arena.bodies = arena.bodies.filter((body) => body.entity !== player.id);
    for (const soul of room.souls.values())
      if (soul.kind === 'player' && soul.entity === player.id) soul.status = 'gone';
    player.life = 'dead';
    player.health = 100;
    player.incarnation++;
    player.mode = 'foot';
    player.board_paper = 0;
    player.state = {
      ...initialState(),
      realm: 'purgatory',
      awaitingPurgatory: true,
      observationRealm: before,
      deathPosition,
    };
  }
  sync(room, player, body) {
    if (player.state.awaitingPurgatory) return;
    if (
      (body.incarnation !== undefined && body.incarnation !== player.incarnation) ||
      (body.occupation !== undefined && body.occupation !== player.occupation)
    )
      return;
    requireGame(validMotion(body.state), 'État invalide.', 400);
    const s = body.state,
      old = player.state,
      flying = player.life === 'alive' && player.mode === 'flight' && body.mode === 'flight';
    const safe = {
      ...old,
      p: flying ? s.p : old.p,
      q: flying ? s.q : old.q,
      v: flying ? s.v : old.v,
      hp: Math.max(0, Math.min(vehicleMaxHP(room.vehicles.get(player.vehicle_id)?.type), s.hp)),
      type: room.vehicles.get(player.vehicle_id)?.type,
      rotorPower: Number.isFinite(s.rotorPower) ? Math.max(0, Math.min(1, s.rotorPower)) : 1,
      collective: Number.isFinite(s.collective) ? Math.max(-1, Math.min(1, s.collective)) : 0,
      wing: s.wing,
      engine: s.engine,
      fire: (flying || ['crew', 'turret'].includes(player.mode)) && s.fire,
      // Rounds fired so far and the ricochets off moving surfaces reported lately: the other
      // players replay them (src/combat/remote-rounds.ts). Only their shape is checked.
      rounds: Number.isInteger(s.rounds) && s.rounds >= 0 ? Math.min(s.rounds, 2 ** 31 - 1) : 0,
      skids: Array.isArray(s.skids)
        ? s.skids
            .filter(
              (skid) => Array.isArray(skid) && skid.length === 8 && skid.every(Number.isFinite),
            )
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
    player.state = safe;
    const v = room.vehicles.get(player.vehicle_id);
    if (v && player.seat === 'pilot' && flying) {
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
    if (player.life === 'alive' && player.mode === 'foot') this.base(room, player, body.ground);
    if (player.life === 'dead') this.arena(room, world(player), player, body.ground);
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
    const handler = Object.hasOwn(COMMANDS, path) ? COMMANDS[path] : null;
    if (!handler) requireGame(false, 'Action inconnue.', 404);
    const answer = handler(this, r, p, b, options, path);
    if (answer) return answer.reply;
    const result = this.snapshot(r, { ...options, share: path === 'sync' });
    result.damage = clone(
      r.damageEvents.filter(
        (damageEvent) =>
          damageEvent.target === p.id &&
          damageEvent.id > (Number.isSafeInteger(b.damageSince) ? b.damageSince : 0),
      ),
    );
    return result;
  }

  rememberGroundOrder(room, key) {
    if (!key) return;
    room.groundDefenseOrders.set(key, true);
    if (room.groundDefenseOrders.size > 2048)
      room.groundDefenseOrders.delete(room.groundDefenseOrders.keys().next().value);
  }
  // Occupiable posts are also equipment slots (signatures, seats, refills).
  registerFortification(room, id) {
    const structure = room.groundDefense.structures.find((structure) => structure.id === id);
    structure.slot = room.equipment.length;
    structure.x = structure.position[0];
    structure.y = Math.max(0.00005, structure.y || 0);
    structure.z = structure.position[1];
    structure.name = FORTIFICATIONS[structure.kind].name;
    room.equipment.push(structure);
  }

  advanceGroundDrops(room, now) {
    const drops = room.groundDefense.drops;
    if (!drops?.length) return;
    for (const drop of [...drops]) {
      if (deliveryHeightAt(drop, now) > drop.landingY) continue;
      drops.splice(drops.indexOf(drop), 1);
      try {
        const { ids } = groundCommand(
          room.groundDefense,
          drop.command,
          [drop.x, drop.z],
          drop.price,
          now,
          { castor: true, y: drop.landingY },
        );
        if (isFortification(drop.kind)) this.registerFortification(room, ids[0]);
      } catch {
        room.dollars = money(room.dollars + drop.price); // the spot was taken meanwhile
      }
      room.groundDefense.revision++;
    }
  }

  fixedDcaFire(room, player, body) {
    const gun = room.equipment[body.station];
    requireGame(
      player.life === 'alive' &&
        player.mode === 'turret' &&
        Number.isInteger(body.station) &&
        player.state.turret === body.station &&
        (isFixedDca(gun?.kind) || (isFortification(gun?.kind) && gun.hp > 0)) &&
        player.incarnation === body.incarnation,
      'Occupez ce poste pour tirer.',
    );
    // The heavy gun fires server shells only (antitank-fire), never client rounds.
    requireGame(!['antitank', 'dcaHeavy'].includes(gun.kind), 'Le canon lourd tire des obus.');
    if (gun.kind === 'dcaRapid') return this.rapidDcaFire(room, player, gun, body.shots);
    requireGame(
      typeof body.shot === 'string' && body.shot.length > 0 && body.shot.length <= 120,
      'Identifiant de tir invalide.',
      400,
    );
    const key = player.id + ':' + player.incarnation + ':' + body.shot;
    if (room.fixedDcaShots.has(key)) return;
    requireGame(gun.ammo >= 1, 'Cette arme est à court de munitions.');
    requireGame(room.fixedDcaShots.size < 128000, 'Trop de tirs enregistrés.', 429);
    gun.ammo -= 1;
    gun.lastShotAt = this.now();
    room.fixedDcaShots.add(key);
  }

  purchaseSnapshot(room) {
    return {
      equipment: room.equipment,
      deliveries: room.deliveries,
      pendingInstallations: Object.fromEntries(
        Object.keys(SHOP).map((k) => [
          k,
          values(room.purchases).filter((o) => o.item === k && !o.placed).length,
        ]),
      ),
    };
  }

  advanceDeliveries(room, now) {
    for (const delivery of room.deliveries) {
      const landing = deliveryLanding(delivery, groundFor(room.layout, this.solids), [
        ...room.equipment,
        initialStation(),
        ...values(room.vehicles)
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
      if (VEHICLES[delivery.item]) this.createVehicle(room, delivery.item, 'purchase', landing);
      else this.installEquipment(room, delivery.item, landing);
      delivery.done = true;
    }
    room.deliveries = room.deliveries.filter((delivery) => !delivery.done);
  }
  placePurchase(room, player, body) {
    const order = room.purchases.get(body.token);
    requireGame(order && order.owner === player.id, 'Cet achat ne vous appartient pas.');
    if (order.placed) return;
    requireGame(
      body.epoch === room.base.epoch && body.incarnation === player.incarnation,
      'Corps ou partie périmés.',
    );
    requireGame(
      !inSky(this.playerPosition(room, player)?.[1] ?? 0),
      'On ne pose rien dans le ciel de Saint Pierre.',
    );
    // Use exactly the same placement rules as ordinary purchases, with a private
    // prepaid flag rather than crediting the wallet or temporarily removing an order.
    this.buy(room, player, { ...body, item: order.item, request: 'place:' + body.token }, order);
    order.placed = true;
  }
  // Enemy positions for vehicle contacts. advance() runs on every command of
  // every player (twice per sync); recomputing the whole swarm each time made
  // server cost grow as players × enemies. Positions are reused for at most
  // CONTACT_FRAME_MS, and recomputed at once if the roster, wave or clock
  // goes back. Vehicle segments are still swept exactly on every call.
  contactFrames(room, plan, now) {
    const c = room.contactFrameCache;
    if (
      c &&
      c.roster === plan.roster &&
      c.revision === room.rosterRevision &&
      c.wave === room.wave &&
      c.started === room.started &&
      c.ground === room.groundAgents &&
      c.agents === Object.keys(room.groundAgents).length &&
      now >= c.at &&
      now - c.at < CONTACT_FRAME_MS
    )
      return c.frames;
    const frames = swarmFrame(plan.roster, (now - room.started) / 1000, room.groundAgents);
    room.contactFrameCache = {
      roster: plan.roster,
      revision: room.rosterRevision,
      wave: room.wave,
      started: room.started,
      ground: room.groundAgents,
      agents: Object.keys(room.groundAgents).length,
      at: now,
      frames,
    };
    return frames;
  }

  installEquipment(room, kind, placement) {
    room.equipment.push({
      ...placement,
      kind,
      name: SHOP[kind].name,
      slot: room.equipment.length,
      ...(isFixedDca(kind) ? { ammo: FIXED_DCA[kind].ammo } : {}),
    });
  }

  expireOrdnance(room, now) {
    if (!room.ordnance.length) return;
    room.ordnance = room.ordnance.filter((shot) => {
      const alive = now <= shot.at + HEAVY[shot.weapon].lifetime * 1000 + IMPACT_GRACE_MS;
      if (!alive) this.endOrdnance(room, shot, now);
      return alive;
    });
  }
  endOrdnance(room, shot, now) {
    if (shot.weapon !== 'missile') return;
    const v = room.vehicles.get(shot.vehicle);
    if (v) v.nextMissileAt = now + 2000 / room.balance.fireRate;
  }
  // A shell that ricocheted: its flight restarts from the shooter's new position and velocity,
  // for the players who fly it from the record. Same trust as the impact.
  heavyBounce(room, player, body) {
    requireGame(typeof body.shot === 'string' && body.shot.length <= 120, 'Rebond invalide.', 400);
    const shot = room.ordnance.find((s) => s.shot === body.shot && s.shooter === player.id);
    if (!shot) return;
    const vector = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
    requireGame(
      vector(body.p) &&
        vector(body.v) &&
        Number.isFinite(body.age) &&
        Number.isFinite(body.updated) &&
        Number.isInteger(body.bounces),
      'Rebond invalide.',
      400,
    );
    // Only the latest bounce counts if reports arrive out of order.
    if (body.bounces <= (shot.bounces ?? 0)) return;
    Object.assign(shot, {
      p: [...body.p],
      v: [...body.v],
      age: body.age,
      updated: body.updated,
      bounces: body.bounces,
    });
  }

  playerPosition(room, player) {
    if (player.mode === 'turret') {
      const s = room.equipment[player.state.turret];
      return s ? [s.x, s.y + MAP.metres(1), s.z] : null;
    }
    const body = room.base.bodies?.find((body) => body.entity === player.id),
      position = body && baseWorld(body);
    return position ? [position.x, position.y + MAP.metres(0.9), position.z] : null;
  }

  once(room, key, action, ledger = room.hits) {
    if (ledger.has(key)) return;
    requireGame(ledger.size < 128000, 'Limite d’impacts atteinte ; relancez la partie.', 429);
    action();
    ledger.add(key);
  }
  defeatEnemy(room, index, position = null) {
    if (room.kills.has(index)) return false;
    const plan = this.plan(room),
      e = plan.roster[index];
    if (!e) return false;
    room.kills.add(index);
    this.soul(room, 'enemy', room.wave + ':' + index, e.name, 'purgatory', e.type);
    if (e.onDeath?.spawn) {
      const at = (this.now() - room.started) / 1000;
      const location = position || swarmFrame(plan.roster, at, room.groundAgents)[index]?.p;
      if (location) {
        const children = spawnOffspring(
          e,
          location,
          at,
          room.balance,
          plan.roster.length,
          room.wave,
          Math.max(0, MAX_OFFSPRING_ROSTER - plan.roster.length),
        );
        if (children.length) {
          plan.roster.push(...children);
          assignMidgeSwarmSizes(plan.roster);
          room.rosterRevision++;
        }
      }
    }
    return true;
  }
  rapidDcaImpacts(room, player, impacts) {
    requireGame(Array.isArray(impacts) && impacts.length <= 16, 'Impacts invalides.', 400);
    for (const impact of impacts) {
      if (typeof impact?.shot !== 'string' || !this.rapidImpactAllowed(room, player, impact.shot))
        continue;
      if (Number.isInteger(impact.enemy)) this.hit(room, player, impact);
      else if (
        impact.vehicle ? room.vehicles.has(impact.vehicle) : room.pilots.has(impact.target)
      ) {
        try {
          this.friendly(room, player, impact);
        } catch (error) {
          // The target can disappear or move between realms before arrival.
          if (error.status !== 409) throw error;
        }
      }
    }
    return {};
  }
  rapidImpactAllowed(room, player, shot) {
    return room.rapidDcaShots.has(player.id + ':' + player.incarnation + ':' + shot);
  }
  hit(room, player, body) {
    const e = this.plan(room).roster[body.enemy];
    if (
      player.life !== 'alive' ||
      room.phase !== 'combat' ||
      body.wave !== room.wave ||
      !Number.isInteger(body.enemy) ||
      !e
    )
      return;
    if (room.kills.has(body.enemy)) return;
    const rapid = typeof body.shot === 'string' && body.shot.startsWith(player.id + ':rapid:');
    // Nobody carries a weapon on foot (docs/gameplay.md).
    if (rapid ? !this.rapidImpactAllowed(room, player, body.shot) : player.mode === 'foot') return;
    const damage = rapid
      ? RAPID_DCA_DAMAGE
      : Math.max(1, declaredDamage(body.amount) || PROJECTILES.mg.damage);
    const amount = damage * room.balance.damage;
    this.once(
      room,
      JSON.stringify([
        'enemy',
        room.wave,
        body.enemy,
        player.id,
        String(body.shot || 'legacy').slice(0, 120),
      ]),
      () => {
        this.creditEnemy(room, this.hitSource(room, player, body, rapid), body.enemy, e, amount);
        room.enemyDamage[body.enemy] = (room.enemyDamage[body.enemy] || 0) + amount;
        if (room.enemyDamage[body.enemy] >= e.hp) this.defeatEnemy(room, body.enemy);
      },
      room.enemyHits,
    );
  }

  // A player on foot on Saint Pierre's cloud is in the purgatory (docs/purgatory-sky.md):
  // a soul of the queue, whatever brought him there, standing where he stepped out.
  toPurgatory(room, player, world) {
    for (const arena of [room.base, room.purgatory])
      if (arena.bodies) arena.bodies = arena.bodies.filter((body) => body.entity !== player.id);
    for (const soul of room.souls.values())
      if (soul.kind === 'player' && soul.entity === player.id) soul.status = 'gone';
    player.life = 'dead';
    player.incarnation++;
    player.mode = 'foot';
    player.board_paper = 0;
    player.state = { ...initialState(), realm: 'purgatory', awaitingPurgatory: false };
    const at = worldArena(PURGATORY_FRAME, world.x, world.z),
      soul = this.soul(room, 'player', player.id, player.name);
    soul.spawn = { x: Math.max(-9.5, Math.min(9.5, at.x)), z: Math.max(0.5, Math.min(78, at.z)) };
  }
  // A soul climbs into an aircraft standing in Saint Pierre's sky (on the cloud): it
  // leaves the queue and lives again, in that seat (docs/purgatory-sky.md).
  soulBoard(room, p, request) {
    requireGame(p.life === 'dead' && world(p) === 'purgatory', 'Seule une âme peut embarquer ici.');
    const v = room.vehicles.get(request.vehicle);
    requireGame(v && v.state.hp > 0 && inSky(v.state.p?.[1] ?? 0), 'Appareil hors du ciel.');
    const seat = VEHICLES[v.type].seats.find((seat) => !v.seats.has(seat));
    requireGame(seat, 'Aucune place libre.');
    for (const soul of room.souls.values())
      if (soul.kind === 'player' && soul.entity === p.id && soul.status === 'waiting') {
        soul.status = 'gone';
        const body = room.purgatory.bodies?.find((x) => x.id === soul.id);
        if (body) body.gone = true;
      }
    p.life = 'alive';
    p.health = 100;
    p.incarnation++;
    p.board_paper = 0;
    p.state = initialState();
    this.assign(room, p, v, seat);
  }
  vipPass(room, player, body) {
    requireGame(
      player.life === 'dead' && world(player) === 'purgatory' && signature(body.signature),
      'Signez le coupe-file au purgatoire.',
    );
    requireGame(!room.staff.vipGuard.down, 'Le vigile est mort : l’accès VIP est fermé.');
    requireGame(
      body.epoch === room.base.epoch && body.incarnation === player.incarnation,
      'Partie ou décès périmés.',
    );
    const s = values(room.souls).find(
      (s) =>
        s.kind === 'player' &&
        s.entity === player.id &&
        s.realm === 'purgatory' &&
        s.status === 'waiting',
    );
    requireGame(s, 'Âme absente de la file.');
    if (s.vip) return;
    const price = vipPrice(room.wave);
    requireGame(
      Math.round(room.dollars * 100) >= price * 100,
      `Caisse commune insuffisante : le coupe-file coûte ${price} $.`,
    );
    room.dollars = money(room.dollars - price);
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
