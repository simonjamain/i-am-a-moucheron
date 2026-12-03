import { COMMANDS } from './commands.ts';
import { ROOM_SCHEDULE, closeRoomWorld } from './room-schedule.ts';
import { inFlight, launchOf } from '../../combat/server/ordnance.ts';
import { parcels } from '../../economy/server/deliveries.ts';
import {
  clearGroundUnits,
  escapedEnemies,
  groundUnits,
  groundUnitsView,
} from '../../creatures/server/ground-walk.ts';
import {
  PlayerSoul,
  addSoul,
  leaveQueue,
  souls,
  soulsOfPlayer,
} from '../../purgatory/server/souls.ts';
import { newRoom, vehicleOf, type Room } from './room-state.ts';
import { initialState, type Pilot } from '../../player/pilot.ts';
import type { RoomVehicle } from '../../vehicles/room-vehicle.ts';
import type { StatsSource } from './stats.ts';
import type { CommandHandler } from './commands.ts';
import {
  isFiniteNumber,
  isInteger,
  isKeyOf,
  isSafeInteger,
  isVector,
  type Received,
} from './received.ts';
import type { MotionState } from '../../engine/net/network.ts';
import type { Soul } from '../../purgatory/soul.ts';
import type { RoomSnapshot, RoomState } from '../../common/room-snapshot.ts';
import type { Launch } from '../../combat/ordnance.ts';
import type { WavePlan, WaveEnemy } from '../../waves/waves.ts';

/** The methods each domain attaches to Game's prototype (src/<domain>/server/*-methods.ts). */
type DomainMethods = typeof combatMethods &
  typeof economyMethods &
  typeof groundMethods &
  typeof purgatoryMethods &
  typeof vehicleMethods;
import { purgatoryMethods } from '../../purgatory/server/purgatory-methods.ts';
import { economyMethods } from '../../economy/server/economy-methods.ts';
import { combatMethods } from '../../combat/server/combat-methods.ts';
import { vehicleMethods } from '../../vehicles/server/vehicle-methods.ts';
import { groundMethods } from '../../defenses/server/ground-methods.ts';
import { appearanceId } from '../../characters/character-appearances.ts';
import { prepareRoster, forecast } from '../../waves/server/wave-preparation.ts';
import { money } from '../../common/balance.ts';
import { groundSnapshot } from '../../defenses/ground-defense-state.ts';
import { randomUUID } from 'node:crypto';
import { MAP } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../office/layout.ts';
import {
  setActiveLayout,
  isLayoutId,
  DEFAULT_LAYOUT_ID,
  layoutSolids,
  LAYOUTS,
} from '../../office/layouts.ts';
import { loadRapier } from '../../engine/physics/physics-world.ts';
import { DecorCollision } from '../../office/office-collision.ts';
import { MODEL_DATA } from '../../office/office-pack-data.ts';
import { VEHICLES, vehicleMaxHP, TRAILER_LIMITS } from '../../vehicles/fleet.ts';
import { baseWorld, reconcileBase } from '../../office/base.ts';
import { SolidQuery } from '../../engine/physics/solid-query.ts';
import { relayBodyReport, type BodyReport } from '../../office/walk-arena.ts';
import { queueView, isStaff, STAFF_HP, vipPrice } from '../../purgatory/purgatory-queue.ts';
import { inSky } from '../../office/sky-passage.ts';
import { PURGATORY_FRAME, worldArena } from '../../office/arena-frame.ts';
import {
  wavePlan,
  ENEMY_TYPES,
  swarmFrame,
  spawnOffspring,
  assignMidgeSwarmSizes,
  MAX_OFFSPRING_ROSTER,
} from '../../waves/waves.ts';
import { SHOP } from '../../economy/equipment.ts';
import { FORTIFICATIONS, isFortification } from '../../defenses/ground-fortifications.ts';
import { FIXED_DCA, RAPID_DCA_DAMAGE, isFixedDca } from '../../defenses/fixed-dca.ts';
import { validMotion } from '../../engine/net/network.ts';
import { snapshotRosterCore, snapshotRosterKey } from '../../engine/net/snapshot-wire.ts';
import { appendDebugEnemy, debugPlacement, standingDummies } from '../client/debug-enemies.ts';
import { PROJECTILES } from '../../combat/projectiles.ts';
import { StatsLedger } from './stats.ts';
import type { Collider } from '../../engine/physics/oriented-collider.ts';

export const uid = () => randomUUID();
export const values = <Value>(collection: { values(): Iterable<Value> }): Value[] => [
  ...collection.values(),
];
const LAB_FUNDS = 1000000000;
export const clone = <Value>(value: Value): Value => structuredClone(value);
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
let rapier: any = null;
let rapierLoading: Promise<unknown> | null = null;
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
export function groundFor(layoutId: string, solids: readonly Collider[]) {
  if (!rapier) return null;
  let ground = grounds.get(layoutId);
  if (!ground) grounds.set(layoutId, (ground = new SolidQuery(rapier)));
  ground.sync(solids, decorFor(layoutId));
  return ground;
}
const decors = new Map();
export function decorFor(layoutId: string) {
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
export function declaredDamage(amount: unknown) {
  const value = Number(amount);
  return Number.isFinite(value) ? value : 0;
}
export { requireGame } from './require-game.ts';
import { requireGame } from './require-game.ts';
export const world = (p: Pilot) =>
  p.state.awaitingPurgatory ? 'observation' : p.life === 'alive' ? 'office' : 'purgatory';
export const signature = (s: unknown): s is true => s === true;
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

// One synchronous domain operation is one atomic turn of Node's event loop.
// No SQL adapter, database, disk state or asynchronous transaction boundary.
export interface Game extends DomainMethods {}
export class Game {
  rooms: Map<string, Room>;
  stats: StatsLedger;
  now: () => number;
  snapshotShareMs: number;
  resumable: boolean;
  fixedSolids: Collider[] | null;
  roomTTL: number;
  maxRooms: number;
  constructor({
    now = Date.now,
    solids = null,
    roomTTL = 30 * 60_000,
    maxRooms = 128,
    snapshotShareMs = 0,
    resumable = false,
    stats = new StatsLedger(),
  }: {
    now?: () => number;
    solids?: Collider[] | null;
    roomTTL?: number;
    maxRooms?: number;
    snapshotShareMs?: number;
    resumable?: boolean;
    stats?: StatsLedger;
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
  use(room: Room) {
    setActiveLayout(room.layout);
    return room;
  }
  live(room: Room) {
    return values(room.pilots).filter((p) => p.seen > this.now() - PRESENCE_MS);
  }
  // A number from 1 to 65535 that no present pilot of the room has (src/engine/net/motion-wire.ts).
  motionIndex(room: Room) {
    const used = new Set([...room.pilots.values()].map((p) => p.motionIndex));
    do room.motionSequence = (room.motionSequence % 65535) + 1;
    while (used.has(room.motionSequence));
    return room.motionSequence;
  }
  join(b: Received) {
    const code = String(b.code || 'BUREAU').toUpperCase();
    requireGame(/^[A-Z0-9]{3,10}$/.test(code), 'Code : 3 à 10 lettres ou chiffres.', 400);
    this.sweep();
    let r = this.rooms.get(code);
    if (!r) {
      requireGame(this.rooms.size < this.maxRooms, 'Le serveur est complet.', 503);
      // The plan is chosen by whoever opens the room, then fixed for its life.
      this.rooms.set(
        code,
        (r = newRoom(
          code,
          this.now(),
          typeof b.layout === 'string' && isLayoutId(b.layout) ? b.layout : DEFAULT_LAYOUT_ID,
        )),
      );
    }
    this.use(r);
    this.advance(r);
    // Reconnection: reattach the same pilot (body, seat, life, papers) while it
    // is still present. Never creates another pilot: the caller reloads instead.
    if (b.resume !== undefined) {
      const resumed = typeof b.resume === 'string' ? r.pilots.get(b.resume) : undefined;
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
  player(code: string, id: string) {
    const r = this.rooms.get(code),
      p = r?.pilots.get(id);
    requireGame(r && p, 'Connexion expirée. Rechargez la page.', 401);
    return { r: this.use(r), p };
  }
  release(room: Room, player: Pilot) {
    player.occupation++;
    const v = vehicleOf(room, player);
    if (player.seat !== null && v?.seats.get(player.seat) === player.id)
      v.seats.delete(player.seat);
    player.vehicle_id = null;
    player.seat = null;
  }
  disconnect(code: string, id: string) {
    const r = this.rooms.get(code),
      p = r?.pilots.get(id);
    if (!r || !p) return;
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
        closeRoomWorld(room);
        this.rooms.delete(code);
      }
  }

  // `report` is the player's motion report, as received: relayBodyReport checks its shape.
  base(room: Room, player: Pilot | null = null, report: unknown = null) {
    // The pilots as they are: their states are read, never copied through JSON.
    reconcileBase(room.base, this.live(room), this.now());
    room.base.time = this.now();
    room.base.revision = (room.base.revision || 0) + 1;
    const body = player && room.base.bodies.find((body) => body.entity === player.id);
    if (body) relayBodyReport(room.base, body, report as BodyReport | null, this.now());
    return body;
  }
  releaseSoul(room: Room, s: Soul | undefined) {
    // A body whose soul already left the queue (the arena keeps it until its next update).
    if (s?.status !== 'waiting') return;
    s.status = 'gone';
    // A freed staff soul goes back to its post, unhurt; an insect's pays the team.
    if (isStaff(s.enemy_type)) room.staff[s.enemy_type] = { hp: STAFF_HP, down: false };
    else if (s.kind === 'enemy')
      this.reward(room, ENEMY_TYPES[s.enemy_type as keyof typeof ENEMY_TYPES].power);
  }
  reward(room: Room, amount: number) {
    const credit = money(amount, room.balance.rewards);
    room.dollars = money(room.dollars + credit);
    const accumulated = money((room.rewardFraction || 0) + credit);
    room.rewardCount += Math.floor(accumulated);
    room.rewardFraction = money(accumulated % 1);
  }

  // ------------------------------------------------------------ statistiques
  // Poste tenu par un pilote vivant : { item, seat }, ou null (docs/stats.md).
  statSeat(room: Room, player: Pilot) {
    if (player.life !== 'alive') return null;
    if (player.mode === 'turret') {
      const kind = room.equipment[player.state?.turret]?.kind;
      return kind ? { item: kind, seat: 'operator' } : null;
    }
    const v = player.vehicle_id ? room.vehicles.get(player.vehicle_id) : null;
    if (v && player.seat) return { item: v.type, seat: player.seat };
    return null;
  }
  hitSource(room: Room, player: Pilot, body: Received, rapid: boolean) {
    const seat = this.statSeat(room, player);
    if (!seat) return null;
    if (rapid) return { ...seat, weapon: 'rapid' };
    return { ...seat, weapon: typeof body.weapon === 'string' ? body.weapon.slice(0, 24) : 'mg' };
  }
  heavySource(room: Room, player: Pilot, shot: Launch) {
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
  creditEnemy(
    room: Room,
    source: StatsSource | null,
    index: number,
    enemy: WaveEnemy,
    amount: number,
  ) {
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
  advance(room: Room) {
    this.use(room);
    if (room.lab.enabled) room.dollars = LAB_FUNDS;
    const now = this.now();
    // The room's systems, in order: src/app/server/room-schedule.ts.
    const deltaSeconds = Math.max(0, now - room.advancedAt) / 1000;
    room.advancedAt = now;
    ROOM_SCHEDULE.run(room.world, deltaSeconds, { game: this, room, now });
    if (room.lab.enabled) room.dollars = LAB_FUNDS;
  }
  resetRoom(room: Room, lab = room.lab) {
    this.stats.discard(room);
    const pilots = room.pilots;
    const identities = room.identityTokens;
    const balance = room.balance;
    const owner = room.balanceOwnerToken;
    const revision = room.balanceRevision;
    closeRoomWorld(room);
    Object.assign(room, newRoom(room.code, this.now(), room.layout));
    room.balance = balance;
    room.balanceOwnerToken = owner;
    room.balanceRevision = revision + 1;
    room.lab = lab;
    room.dollars = lab.enabled ? LAB_FUNDS : balance.startingMoney;
    room.pilots = pilots;
    room.identityTokens = identities;
    room.playerSequence = Math.max(0, ...values(pilots).map((pilot) => pilot.colorSequence || 0));
    for (const pilot of pilots.values())
      room.playerColors.set(identities.get(pilot.id) ?? pilot.id, pilot.colorSequence);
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
  setLabWave(room: Room, wave: number) {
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
    clearGroundUnits(room.world);
    room.groundWave = -1;
    room.groundAt = 0;
    room.ordnanceShots.clear();
    room.fixedDcaShots.clear();
    room.rapidDcaShots.clear();
    this.prepareWave(room);
  }
  labCommand(room: Room, body: Received) {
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
      } catch (error: any) {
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
  plan(room: Room): WavePlan {
    return room.plan || wavePlan(room.code, room.wave, room.started);
  }
  prepareWave(room: Room) {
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
  startWave(room: Room) {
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
  snapshot(
    room: Room,
    {
      rosterKey = null,
      rosterMeta = null,
      share = false,
    }: { rosterKey?: string | null; rosterMeta?: any; share?: boolean } = {},
  ): RoomSnapshot {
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
  roomSnapshot(room: Room): RoomState {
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
    const playerSouls = [];
    // The queue's insects travel as short rows in the arena (queueView): only the people here.
    for (const soul of souls(room.world, PlayerSoul)) {
      if (soul.status !== 'waiting') continue;
      const body = bodies.get(soul.id);
      if (body)
        playerSouls.push({
          ...soul,
          hp: body.health,
          body,
        });
    }
    for (const enemy of escapedEnemies(room.world, room, plan.roster, now)) arrived.push(enemy.id);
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
      groundAgents: room.groundEnabled ? groundUnitsView(room.world) : {},
      deliveries: parcels(room.world),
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
      ordnance: inFlight(room.world),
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
      souls: playerSouls,
      arena: queueView(room.purgatory),
      base: room.base,
      staff: room.staff,
      damage: [] as Room['damageEvents'],
    });
  }
  assign(room: Room, player: Pilot, v: RoomVehicle, seat: string, token?: string) {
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
  kill(room: Room, player: Pilot, incarnation: unknown) {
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
    leaveQueue(room.world, player.id);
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
  sync(room: Room, player: Pilot, body: Received) {
    if (player.state.awaitingPurgatory) return;
    if (
      (body.incarnation !== undefined && body.incarnation !== player.incarnation) ||
      (body.occupation !== undefined && body.occupation !== player.occupation)
    )
      return;
    requireGame(validMotion(body.state), 'État invalide.', 400);
    const s = body.state as MotionState & Received,
      old = player.state,
      flying = player.life === 'alive' && player.mode === 'flight' && body.mode === 'flight';
    const safe = {
      ...old,
      p: flying ? s.p : old.p,
      q: flying ? s.q : old.q,
      v: flying ? s.v : old.v,
      hp: Math.max(0, Math.min(vehicleMaxHP(vehicleOf(room, player)?.type ?? ''), s.hp)),
      type: vehicleOf(room, player)?.type,
      rotorPower: isFiniteNumber(s.rotorPower) ? Math.max(0, Math.min(1, s.rotorPower)) : 1,
      collective: isFiniteNumber(s.collective) ? Math.max(-1, Math.min(1, s.collective)) : 0,
      wing: s.wing,
      engine: s.engine,
      fire: (flying || ['crew', 'turret'].includes(player.mode)) && s.fire,
      // Rounds fired so far and the ricochets off moving surfaces reported lately: the other
      // players replay them (src/combat/remote-rounds.ts). Only their shape is checked.
      rounds: isInteger(s.rounds) && s.rounds >= 0 ? Math.min(s.rounds, 2 ** 31 - 1) : 0,
      skids: Array.isArray(s.skids)
        ? s.skids.filter((skid: unknown) => isVector(skid, 8)).slice(0, 8)
        : undefined,
      ground: s.ground || null,
      gas: isFiniteNumber(s.gas) ? Math.max(0, Math.min(1, s.gas)) : (old.gas ?? 0.65),
      omega: isVector(s.omega) ? s.omega : old.omega || [0, 0, 0],
      trailerAngle: isFiniteNumber(s.trailerAngle)
        ? Math.max(-TRAILER_LIMITS.yaw, Math.min(TRAILER_LIMITS.yaw, s.trailerAngle))
        : 0,
      trailerPitch: isFiniteNumber(s.trailerPitch)
        ? Math.max(-TRAILER_LIMITS.pitch, Math.min(TRAILER_LIMITS.pitch, s.trailerPitch))
        : 0,
      steer: isFiniteNumber(s.steer) ? Math.max(-1, Math.min(1, s.steer)) : 0,
      landed: flying ? !!s.landed : !!old.landed,
      aimPoint:
        isVector(s.aimPoint) && s.aimPoint.every((component) => Math.abs(component) < 10000)
          ? [...s.aimPoint]
          : undefined,
      turretDirection: isVector(s.turretDirection) ? s.turretDirection : [0, 0.3, -1],
    };
    player.state = safe;
    const v = vehicleOf(room, player);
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
    if (player.life === 'alive' && player.mode === 'foot')
      this.base(room, player, body.ground as Received | null);
    if (player.life === 'dead')
      this.arena(room, 'purgatory', player, body.ground as Received | null);
  }
  command(code: string, id: string, path: string, b: Received = {}, options: any = {}) {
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
    requireGame(isKeyOf(COMMANDS, path), 'Action inconnue.', 404);
    const handler: CommandHandler = COMMANDS[path];
    const answer = handler(this, r, p, b, options, path);
    if (answer) return answer.reply;
    const result = this.snapshot(r, { ...options, share: path === 'sync' });
    result.damage = clone(
      r.damageEvents.filter(
        (damageEvent) =>
          damageEvent.target === p.id &&
          damageEvent.id > (isSafeInteger(b.damageSince) ? b.damageSince : 0),
      ),
    );
    return result;
  }

  rememberGroundOrder(room: Room, key: string | null | undefined) {
    if (!key) return;
    room.groundDefenseOrders.set(key, true);
    if (room.groundDefenseOrders.size > 2048)
      room.groundDefenseOrders.delete(room.groundDefenseOrders.keys().next().value!);
  }
  // Occupiable posts are also equipment slots (signatures, seats, refills).
  registerFortification(room: Room, id: string) {
    const structure = room.groundDefense.structures.find((structure) => structure.id === id);
    // Built by the same command (groundDefenseCommand): it stands.
    if (!structure?.position) return;
    // The same object as the ground defense's: what the post spends, the structure loses.
    const station = Object.assign(structure, {
      slot: room.equipment.length,
      x: structure.position[0]!,
      y: Math.max(0.00005, structure.y || 0),
      z: structure.position[1]!,
      name: FORTIFICATIONS[structure.kind as keyof typeof FORTIFICATIONS].name,
    });
    room.equipment.push(station);
  }

  fixedDcaFire(room: Room, player: Pilot, body: Received) {
    const gun = isInteger(body.station) ? room.equipment[body.station] : undefined;
    requireGame(
      player.life === 'alive' &&
        player.mode === 'turret' &&
        Number.isInteger(body.station) &&
        player.state.turret === body.station &&
        gun !== undefined &&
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
    const ammo = gun.ammo ?? 0;
    requireGame(ammo >= 1, 'Cette arme est à court de munitions.');
    requireGame(room.fixedDcaShots.size < 128000, 'Trop de tirs enregistrés.', 429);
    gun.ammo = ammo - 1;
    gun.lastShotAt = this.now();
    room.fixedDcaShots.add(key);
  }

  purchaseSnapshot(room: Room) {
    return {
      equipment: room.equipment,
      deliveries: parcels(room.world),
      pendingInstallations: Object.fromEntries(
        Object.keys(SHOP).map((k) => [
          k,
          values(room.purchases).filter((o) => o.item === k && !o.placed).length,
        ]),
      ),
    };
  }

  placePurchase(room: Room, player: Pilot, body: Received) {
    const order = typeof body.token === 'string' ? room.purchases.get(body.token) : undefined;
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

  installEquipment(
    room: Room,
    kind: string,
    placement: { x: number; y: number; z: number; angle?: number },
  ) {
    room.equipment.push({
      ...placement,
      kind,
      name: SHOP[kind as keyof typeof SHOP].name,
      slot: room.equipment.length,
      ...(isFixedDca(kind) ? { ammo: FIXED_DCA[kind].ammo } : {}),
    });
  }

  endOrdnance(room: Room, shot: Launch, now: number) {
    if (shot.weapon !== 'missile') return;
    const v = shot.vehicle === null ? undefined : room.vehicles.get(shot.vehicle);
    if (v) v.nextMissileAt = now + 2000 / room.balance.fireRate;
  }
  // A shell that ricocheted: its flight restarts from the shooter's new position and velocity,
  // for the players who fly it from the record. Same trust as the impact.
  heavyBounce(room: Room, player: Pilot, body: Received) {
    requireGame(typeof body.shot === 'string' && body.shot.length <= 120, 'Rebond invalide.', 400);
    const shot = launchOf(room.world, player.id, body.shot);
    if (!shot) return;
    requireGame(
      isVector(body.p) &&
        isVector(body.v) &&
        isFiniteNumber(body.age) &&
        isFiniteNumber(body.updated) &&
        isInteger(body.bounces),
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

  playerPosition(room: Room, player: Pilot): number[] | null {
    if (player.mode === 'turret') {
      const s = room.equipment[player.state.turret];
      return s ? [s.x, s.y + MAP.metres(1), s.z] : null;
    }
    const body = room.base.bodies?.find((body) => body.entity === player.id),
      position = body && baseWorld(body);
    return position ? [position.x, position.y + MAP.metres(0.9), position.z] : null;
  }

  once(room: Room, key: string, action: () => void, ledger: Set<string> = room.hits) {
    if (ledger.has(key)) return;
    requireGame(ledger.size < 128000, 'Limite d’impacts atteinte ; relancez la partie.', 429);
    action();
    ledger.add(key);
  }
  defeatEnemy(room: Room, index: number, position: number[] | null | undefined = null) {
    if (room.kills.has(index)) return false;
    const plan = this.plan(room),
      e = plan.roster[index];
    if (!e) return false;
    room.kills.add(index);
    addSoul(room, 'enemy', room.wave + ':' + index, e.name, 'purgatory', e.type);
    if (e.onDeath?.spawn) {
      const at = (this.now() - room.started) / 1000;
      const location = position || swarmFrame(plan.roster, at, groundUnits(room.world))[index]?.p;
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
  rapidDcaImpacts(room: Room, player: Pilot, impacts: unknown) {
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
        } catch (error: any) {
          // The target can disappear or move between realms before arrival.
          if (error.status !== 409) throw error;
        }
      }
    }
    return {};
  }
  rapidImpactAllowed(room: Room, player: Pilot, shot: string) {
    return room.rapidDcaShots.has(player.id + ':' + player.incarnation + ':' + shot);
  }
  hit(room: Room, player: Pilot, body: Received) {
    if (player.life !== 'alive' || room.phase !== 'combat' || body.wave !== room.wave) return;
    if (!isInteger(body.enemy)) return;
    const index = body.enemy,
      e = this.plan(room).roster[index];
    if (!e) return;
    if (room.kills.has(index)) return;
    const shot = body.shot,
      rapid = typeof shot === 'string' && shot.startsWith(player.id + ':rapid:');
    // Nobody carries a weapon on foot (docs/gameplay.md).
    if (rapid ? !this.rapidImpactAllowed(room, player, shot) : player.mode === 'foot') return;
    const damage = rapid
      ? RAPID_DCA_DAMAGE
      : Math.max(1, declaredDamage(body.amount) || PROJECTILES.mg.damage);
    const amount = damage * room.balance.damage;
    this.once(
      room,
      JSON.stringify([
        'enemy',
        room.wave,
        index,
        player.id,
        String(body.shot || 'legacy').slice(0, 120),
      ]),
      () => {
        this.creditEnemy(room, this.hitSource(room, player, body, rapid), index, e, amount);
        room.enemyDamage[index] = (room.enemyDamage[index] || 0) + amount;
        if (room.enemyDamage[index] >= e.hp) this.defeatEnemy(room, index);
      },
      room.enemyHits,
    );
  }

  // A player on foot on Saint Pierre's cloud is in the purgatory (docs/purgatory-sky.md):
  // a soul of the queue, whatever brought him there, standing where he stepped out.
  toPurgatory(room: Room, player: Pilot, world: { x: number; z: number }) {
    for (const arena of [room.base, room.purgatory])
      if (arena.bodies) arena.bodies = arena.bodies.filter((body) => body.entity !== player.id);
    leaveQueue(room.world, player.id);
    player.life = 'dead';
    player.incarnation++;
    player.mode = 'foot';
    player.board_paper = 0;
    player.state = { ...initialState(), realm: 'purgatory', awaitingPurgatory: false };
    const at = worldArena(PURGATORY_FRAME, world.x, world.z),
      soul = addSoul(room, 'player', player.id, player.name);
    soul.spawn = { x: Math.max(-9.5, Math.min(9.5, at.x)), z: Math.max(0.5, Math.min(78, at.z)) };
  }
  // A soul climbs into an aircraft standing in Saint Pierre's sky (on the cloud): it
  // leaves the queue and lives again, in that seat (docs/purgatory-sky.md).
  soulBoard(room: Room, p: Pilot, request: Received) {
    requireGame(p.life === 'dead' && world(p) === 'purgatory', 'Seule une âme peut embarquer ici.');
    const v = typeof request.vehicle === 'string' ? room.vehicles.get(request.vehicle) : undefined;
    requireGame(v && v.state.hp > 0 && inSky(v.state.p?.[1] ?? 0), 'Appareil hors du ciel.');
    const seat = VEHICLES[v.type].seats.find((seat) => !v.seats.has(seat));
    requireGame(seat, 'Aucune place libre.');
    for (const soul of soulsOfPlayer(room.world, p.id))
      if (soul.status === 'waiting') {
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
  vipPass(room: Room, player: Pilot, body: Received) {
    requireGame(
      player.life === 'dead' && world(player) === 'purgatory' && signature(body.signature),
      'Signez le coupe-file au purgatoire.',
    );
    requireGame(!room.staff.vipGuard.down, 'Le vigile est mort : l’accès VIP est fermé.');
    requireGame(
      body.epoch === room.base.epoch && body.incarnation === player.incarnation,
      'Partie ou décès périmés.',
    );
    const s = soulsOfPlayer(room.world, player.id).find(
      (s) => s.realm === 'purgatory' && s.status === 'waiting',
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
function valuesSet<Value>(s: Set<Value>) {
  return [...s];
}
