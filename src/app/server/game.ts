import { COMMANDS } from './commands.ts';
import type { SessionRosterMeta } from './session.ts';
import { ROOM_SCHEDULE } from './room-schedule.ts';
import { inFlight, launchOf, rebound } from '../../combat/server/ordnance.ts';
import { parcels } from '../../economy/server/deliveries.ts';
import {
  clearGroundUnits,
  escapedEnemies,
  groundPoses,
  groundUnitsView,
} from '../../creatures/server/ground-walk.ts';
import {
  PlayerSoul,
  addSoul,
  leaveQueue,
  soulOfPlayer,
  souls,
} from '../../purgatory/server/souls.ts';
import { ROOM_STEP_SECONDS, closeRoomWorld, newRoom, type Room } from '../../common/server/room.ts';
import { initialState, realmOf, type Pilot } from '../../player/pilot.ts';
import type { CommandHandler } from './commands.ts';
import {
  isFiniteNumber,
  isInteger,
  isKeyOf,
  isVector,
  type Received,
} from '../../engine/net/received.ts';
import type { MotionState } from '../../engine/net/network.ts';
import type {
  JoinReply,
  RoomSnapshot,
  RoomState,
  SnapshotSoul,
} from '../../common/room-snapshot.ts';
import type { Launch } from '../../combat/ordnance.ts';
import type { WavePlan } from '../../waves/waves.ts';
import {
  addPlayer,
  carryPlayers,
  crewOf,
  occupantOf,
  playerById,
  playerView,
  roomPlayers,
} from '../../player/server/room-players.ts';

/** The methods each domain attaches to Game's prototype (src/<domain>/server/*-methods.ts). */
/** What a connection already holds of the wave's roster, and whether its state may be shared. */
export interface SnapshotOptions {
  rosterKey?: string | null;
  rosterMeta?: SessionRosterMeta | null;
  /** A pushed state may reuse the room's snapshot of a moment ago (`snapshotShareMs`). */
  share?: boolean;
}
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
import { groundSnapshot, structureCount } from '../../defenses/server/structures.ts';
import { stationAt, stationList, stationOf } from '../../economy/server/stations.ts';
import { Magazine } from '../../common/server/components.ts';
import { randomUUID } from 'node:crypto';
import { MAP } from '../../common/scale.ts';
import {
  setActiveLayout,
  isLayoutId,
  DEFAULT_LAYOUT_ID,
  layoutSolids,
} from '../../office/layouts.ts';
import { VEHICLES, vehicleMaxHP, TRAILER_LIMITS } from '../../vehicles/fleet.ts';
import { baseWorld, deckWalker, leaveDeck, reconcileBase } from '../../office/base.ts';
import {
  InPurgatory,
  OnDeck,
  arenaView,
  bodyView,
  relayBodyReport,
  removeWalker,
  walkerById,
  type BodyReport,
  type WalkBody,
} from '../../office/walk-arena.ts';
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
import { isFortification } from '../../defenses/ground-fortifications.ts';
import { RAPID_DCA_DAMAGE, isFixedDca } from '../../defenses/fixed-dca.ts';
import { validMotion } from '../../engine/net/network.ts';
import { snapshotRosterCore, snapshotRosterKey } from '../../engine/net/snapshot-wire.ts';
import { appendDebugEnemy, debugPlacement, standingDummies } from '../client/debug-enemies.ts';
import { PROJECTILES } from '../../combat/projectiles.ts';
import type { Collider } from '../../engine/physics/oriented-collider.ts';

const LAB_FUNDS = 1000000000;
export const clone = <Value>(value: Value): Value => structuredClone(value);
// Production sharing window of pushed states between players of a room.
export const SNAPSHOT_SHARE_MS = 50;
// A pilot without any message for this long leaves the room.
export const PRESENCE_MS = 12000;
// Resumable games keep a silent pilot (hidden after PRESENCE_MS) and its seat
// this long, so that a reconnecting player gets it back. 'leave' ends it at once.
export const RESUME_MS = 30000;
import { requireGame } from '../../engine/net/require-game.ts';
import { amountOf, isSigned } from '../../engine/net/received.ts';
import { initialStation } from '../../economy/equipment.ts';
import {
  replaceState,
  roomVehicles,
  stateView,
  vehicleById,
  vehicleView,
  type RoomVehicle,
  vehicleOf,
} from '../../vehicles/server/room-vehicles.ts';

// One synchronous domain operation is one atomic turn of Node's event loop.
// No SQL adapter, database, disk state or asynchronous transaction boundary.
export interface Game extends DomainMethods {}
export class Game {
  rooms: Map<string, Room>;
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
  }: {
    now?: () => number;
    solids?: Collider[] | null;
    roomTTL?: number;
    maxRooms?: number;
    snapshotShareMs?: number;
    resumable?: boolean;
  } = {}) {
    this.rooms = new Map();
    this.now = now;
    // > 0: the pushed states of one room share a snapshot built at most this many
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
    return roomPlayers(room.world).filter((player) => player.seen > this.now() - PRESENCE_MS);
  }
  // A number from 1 to 65535 that no present pilot of the room has (src/engine/net/motion-wire.ts).
  motionIndex(room: Room) {
    const used = new Set(roomPlayers(room.world).map((player) => player.motionIndex));
    do room.motionSequence = (room.motionSequence % 65535) + 1;
    while (used.has(room.motionSequence));
    return room.motionSequence;
  }
  join(body: Received): JoinReply {
    const code = String(body.code || 'BUREAU').toUpperCase();
    requireGame(/^[A-Z0-9]{3,10}$/.test(code), 'Code : 3 à 10 lettres ou chiffres.', 400);
    this.sweep();
    let room = this.rooms.get(code);
    if (!room) {
      requireGame(this.rooms.size < this.maxRooms, 'Le serveur est complet.', 503);
      // The plan is chosen by whoever opens the room, then fixed for its life.
      this.rooms.set(
        code,
        (room = newRoom(
          code,
          this.now(),
          typeof body.layout === 'string' && isLayoutId(body.layout)
            ? body.layout
            : DEFAULT_LAYOUT_ID,
        )),
      );
    }
    this.use(room);
    this.advance(room);
    // Reconnection: reattach the same pilot (body, seat, life, papers) while it
    // is still present. Never creates another pilot: the caller reloads instead.
    if (body.resume !== undefined) {
      const resumed =
        typeof body.resume === 'string' ? playerById(room.world, body.resume) : undefined;
      requireGame(
        this.resumable &&
          typeof body.resume === 'string' &&
          resumed &&
          resumed.seen > this.now() - RESUME_MS &&
          typeof body.resumeKey === 'string' &&
          room.identityTokens.get(resumed.id) === body.resumeKey,
        'Session expirée : rechargez la page.',
        410,
      );
      resumed.seen = this.now();
      room.touched = this.now();
      return clone({
        id: resumed.id,
        resumeKey: body.resumeKey,
        resumed: true,
        state: resumed.state,
        snapshot: this.snapshot(room),
      });
    }
    const active = this.live(room),
      used = new Set(active.map((activePilot) => activePilot.bay));
    requireGame(active.length < 100, 'La partie est complète (100 pilotes).');
    let bay = 0;
    while (used.has(bay)) bay++;
    const resumeKey =
      typeof body.resumeKey === 'string' && room.bedContracts.has(body.resumeKey)
        ? body.resumeKey
        : randomUUID();
    if (!room.bedContracts.has(resumeKey)) {
      if (room.bedContracts.size >= 2048) {
        const activeTokens = new Set(room.identityTokens.values());
        for (const key of room.bedContracts.keys())
          if (key !== room.balanceOwnerToken && !activeTokens.has(key)) {
            room.bedContracts.delete(key);
            room.playerColors.delete(key);
            break;
          }
      }
      room.bedContracts.set(resumeKey, null);
    }
    const pilot = {
      id: randomUUID(),
      // The pilot's number in the room's motion batches (2 bytes instead of its id, 16).
      motionIndex: this.motionIndex(room),
      bedId: room.bedContracts.get(resumeKey),
      room: code,
      name:
        String(body.name || 'Pilote')
          .trim()
          .slice(0, 20) || 'Pilote',
      // Character picked on the home screen; unknown values fall back to the default.
      appearance: appearanceId(body.appearance),
      bay,
      colorSequence:
        room.playerColors.get(resumeKey) ||
        (room.playerColors.set(resumeKey, ++room.playerSequence), room.playerSequence),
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
    room.balanceOwnerToken ??= resumeKey;
    const player = addPlayer(room.world, pilot);
    room.identityTokens.set(pilot.id, resumeKey);
    room.touched = this.now();
    return clone({ id: player.id, resumeKey, state: player.state, snapshot: this.snapshot(room) });
  }
  player(code: string, id: string) {
    const room = this.rooms.get(code),
      player = room && playerById(room.world, id);
    requireGame(room && player, 'Connexion expirée. Rechargez la page.', 401);
    return { room: this.use(room), player };
  }
  release(room: Room, player: Pilot) {
    player.occupation++;
    player.vehicle_id = null;
    player.seat = null;
  }
  disconnect(code: string, id: string) {
    const room = this.rooms.get(code),
      player = room && playerById(room.world, id);
    if (!room || !player) return;
    this.use(room);
    // A resumable pilot stays until its presence expires (advance() then
    // releases its seat and refunds its orders), unless a connection resumes it.
    if (this.resumable) return;
    this.release(room, player);
    player.seen = this.now() - (PRESENCE_MS + 1);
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
    reconcileBase(room.world, room.base, this.live(room), this.now());
    room.base.time = this.now();
    room.base.revision = (room.base.revision || 0) + 1;
    const body = player ? deckWalker(room.world, player.id) : undefined;
    if (body)
      relayBodyReport(room.world, OnDeck, room.base, body, report as BodyReport | null, this.now());
    return body;
  }
  // The soul leaves the queue, once. A freed staff soul goes back to its post, unhurt; an
  // insect's pays the team.
  releaseSoul(room: Room, soul: WalkBody) {
    if (walkerById(room.world, InPurgatory, soul.id) !== soul) return;
    removeWalker(room.world, InPurgatory, soul);
    if (isStaff(soul.enemyType)) room.staff[soul.enemyType] = { hp: STAFF_HP, down: false };
    else if (soul.kind === 'enemy')
      this.reward(room, ENEMY_TYPES[soul.enemyType as keyof typeof ENEMY_TYPES].power);
  }
  reward(room: Room, amount: number) {
    const credit = money(amount, room.balance.rewards);
    room.dollars = money(room.dollars + credit);
    const accumulated = money((room.rewardFraction || 0) + credit);
    room.rewardCount += Math.floor(accumulated);
    room.rewardFraction = money(accumulated % 1);
  }

  // Brings the room up to now by whole steps of ROOM_STEP_SECONDS (none when less than a step
  // has passed). The room loop (src/app/server/index.js) calls it 30 times a second, and every
  // command before it acts, so that it acts on the room as of its arrival.
  advance(room: Room) {
    this.use(room);
    if (room.lab.enabled) room.dollars = LAB_FUNDS;
    const now = this.now();
    const steps = room.clock.due(now);
    for (let stepIndex = 0; stepIndex < steps; stepIndex++) {
      // Each step runs at its own time: the last one ended `pendingSeconds` ago.
      const stepEndSeconds =
        room.clock.pendingSeconds + (steps - 1 - stepIndex) * ROOM_STEP_SECONDS;
      // The room's systems, in order: src/app/server/room-schedule.ts.
      ROOM_SCHEDULE.run(room.world, ROOM_STEP_SECONDS, {
        game: this,
        room,
        now: now - stepEndSeconds * 1000,
      });
    }
    if (room.lab.enabled) room.dollars = LAB_FUNDS;
  }
  resetRoom(room: Room, lab = room.lab) {
    const identities = room.identityTokens;
    const balance = room.balance;
    const owner = room.balanceOwnerToken;
    const revision = room.balanceRevision;
    let restarted!: Room;
    const pilots = carryPlayers(room.world, () => {
      closeRoomWorld(room);
      restarted = newRoom(room.code, this.now(), room.layout);
      return restarted.world;
    });
    Object.assign(room, restarted);
    room.balance = balance;
    room.balanceOwnerToken = owner;
    room.balanceRevision = revision + 1;
    room.lab = lab;
    room.dollars = lab.enabled ? LAB_FUNDS : balance.startingMoney;
    room.identityTokens = identities;
    room.playerSequence = Math.max(0, ...pilots.map((pilot) => pilot.colorSequence || 0));
    for (const pilot of pilots)
      room.playerColors.set(identities.get(pilot.id) ?? pilot.id, pilot.colorSequence);
    for (const token of identities.values()) room.bedContracts.set(token, null);
    for (const pilot of pilots)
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
      } catch (error) {
        requireGame(false, (error as Error).message, 400);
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
    const players = Math.max(1, roomPlayers(room.world).length);
    room.upcomingPlan = prepareRoster(room.wave + 1, room.balance, undefined, players);
    room.preparation = {
      id: randomUUID(),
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
  // Room snapshot for one player. The room part (everything but the roster) is
  // cloned once; with snapshotShareMs and `share`, the pushed states of all players
  // reuse it for at most that long instead of rebuilding and cloning the room
  // per player. A command's reply rebuilds it, so its effects are seen at once.
  snapshot(
    room: Room,
    { rosterKey = null, rosterMeta = null, share = false }: SnapshotOptions = {},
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
            (rosterMeta.revision ?? Infinity) < room.rosterRevision &&
            typeof rosterMeta.total === 'number' &&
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
    // The queue's insects travel as short rows in the arena (queueView): only the people here.
    const playerSouls: SnapshotSoul[] = souls(room.world, PlayerSoul).map((soul) => ({
      id: soul.id,
      kind: 'player',
      entity: soul.entity!,
      name: soul.name ?? '',
      paper: soul.paper,
      vip: soul.vip,
      hp: soul.health,
      body: bodyView(soul),
    }));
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
        .map((player) => player.id),
      wave: room.wave,
      started: room.started,
      phase: room.phase,
      infestation: room.infestation,
      mission_started: room.mission_started,
      next_wave_at: room.next_wave_at,
      preparation: room.preparation,
      groundNavigationActive: room.groundEnabled || structureCount(room.world) > 0,
      dollars: room.dollars,
      bank: room.bank,
      rewardCount: room.rewardCount,
      equipment: stationList(room.world),
      groundDefense: groundSnapshot(room.world, room.groundDefense),
      groundAgents: room.groundEnabled ? groundUnitsView(room.world) : {},
      deliveries: parcels(room.world),
      pendingInstallations,
      purchases,
      initialStation: initialStation(),
      kills: valuesSet(room.kills),
      pilots: activePilots.map(playerView),
      vehicles: [...roomVehicles(room.world)].map((vehicle) =>
        vehicleView(vehicle, crewOf(room.world, vehicle.id)),
      ),
      seatRequests: [...room.requests.values()],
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
      arena: queueView(room.world, room.purgatory),
      base: arenaView(room.world, OnDeck, room.base),
      staff: room.staff,
      damage: [] as Room['damageEvents'],
    });
  }
  assign(room: Room, player: Pilot, vehicle: RoomVehicle, seat: string, token?: string) {
    this.release(room, player);
    player.occupation++;
    player.vehicle_id = vehicle.id;
    player.seat = seat;
    player.mode = seat === 'pilot' ? 'flight' : 'crew';
    player.board_paper = 2;
    player.state = {
      ...player.state,
      ...stateView(vehicle.state),
      vehicle: vehicle.id,
      seat,
      fire: false,
      boarding: null,
      permits: [...new Set([...(player.state.permits || []), vehicle.id])],
    };
  }
  kill(room: Room, player: Pilot, incarnation: unknown) {
    if (player.state.awaitingPurgatory) return;
    if (incarnation !== undefined && incarnation !== null && incarnation !== player.incarnation)
      return;
    if (incarnation == null && player.life === 'dead') return;
    // A death in the purgatory sends the soul back to the end of the queue
    // (papers to sign again), after the same observation as an office death.
    const before = realmOf(player);
    const deathPosition = this.playerPosition(room, player) || player.state.p;
    this.release(room, player);
    leaveDeck(room.world, player.id);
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
    const reported = body.state as MotionState & Received,
      old = player.state,
      flying = player.life === 'alive' && player.mode === 'flight' && body.mode === 'flight';
    const safe = {
      ...old,
      p: flying ? reported.p : old.p,
      q: flying ? reported.q : old.q,
      v: flying ? reported.v : old.v,
      hp: Math.max(0, Math.min(vehicleMaxHP(vehicleOf(room, player)?.type ?? ''), reported.hp)),
      type: vehicleOf(room, player)?.type,
      rotorPower: isFiniteNumber(reported.rotorPower)
        ? Math.max(0, Math.min(1, reported.rotorPower))
        : 1,
      collective: isFiniteNumber(reported.collective)
        ? Math.max(-1, Math.min(1, reported.collective))
        : 0,
      wing: reported.wing,
      engine: reported.engine,
      fire: (flying || ['crew', 'turret'].includes(player.mode)) && reported.fire,
      // Rounds fired so far and the ricochets off moving surfaces reported lately: the other
      // players replay them (src/combat/remote-rounds.ts). Only their shape is checked.
      rounds:
        isInteger(reported.rounds) && reported.rounds >= 0
          ? Math.min(reported.rounds, 2 ** 31 - 1)
          : 0,
      skids: Array.isArray(reported.skids)
        ? reported.skids.filter((skid: unknown) => isVector(skid, 8)).slice(0, 8)
        : undefined,
      ground: reported.ground || null,
      gas: isFiniteNumber(reported.gas)
        ? Math.max(0, Math.min(1, reported.gas))
        : (old.gas ?? 0.65),
      omega: isVector(reported.omega) ? reported.omega : old.omega || [0, 0, 0],
      trailerAngle: isFiniteNumber(reported.trailerAngle)
        ? Math.max(-TRAILER_LIMITS.yaw, Math.min(TRAILER_LIMITS.yaw, reported.trailerAngle))
        : 0,
      trailerPitch: isFiniteNumber(reported.trailerPitch)
        ? Math.max(-TRAILER_LIMITS.pitch, Math.min(TRAILER_LIMITS.pitch, reported.trailerPitch))
        : 0,
      steer: isFiniteNumber(reported.steer) ? Math.max(-1, Math.min(1, reported.steer)) : 0,
      landed: flying ? !!reported.landed : !!old.landed,
      aimPoint:
        isVector(reported.aimPoint) &&
        reported.aimPoint.every((component) => Math.abs(component) < 10000)
          ? [...reported.aimPoint]
          : undefined,
      turretDirection: isVector(reported.turretDirection) ? reported.turretDirection : [0, 0.3, -1],
    };
    player.state = safe;
    const vehicle = vehicleOf(room, player);
    if (vehicle && player.seat === 'pilot' && flying) {
      replaceState(vehicle.state, {
        ...safe,
        hp: safe.hp === vehicle.reportedHP ? vehicle.state.hp : Math.min(vehicle.state.hp, safe.hp),
        type: vehicle.type,
      });
      vehicle.reportedHP = safe.hp;
      if (!vehicle.state.landed || vehicle.state.hp <= 0) vehicle.ready = 0;
    }
    this.groundReport(room, player, body.ground);
  }
  /** A walking or dead player's report of its body (and, as the scene's host, of its NPCs). */
  groundReport(room: Room, player: Pilot, report: unknown) {
    if (player.state.awaitingPurgatory) return;
    if (player.life === 'alive' && player.mode === 'foot')
      this.base(room, player, report as Received | null);
    if (player.life === 'dead') this.purgatory(room, player, report);
  }
  command(
    code: string,
    id: string,
    path: string,
    body: Received = {},
    options: SnapshotOptions = {},
  ) {
    const { room, player } = this.player(code, id);
    this.advance(room);
    requireGame(!!playerById(room.world, id), 'Connexion expirée. Rechargez la page.', 401);
    player.seen = this.now();
    room.touched = this.now();
    requireGame(
      !player.state.awaitingPurgatory ||
        [
          'ground-report',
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
    const answer = handler(this, room, player, body, options);
    if (answer) return answer.reply;
    return this.stateOf(room, player, options);
  }
  /**
   * The room's state as one player's connection pushes it (GameSession.pushState): players of a
   * room share one snapshot built at most `snapshotShareMs` earlier.
   */
  state(code: string, id: string, options: SnapshotOptions = {}) {
    const { room, player } = this.player(code, id);
    this.advance(room);
    requireGame(!!playerById(room.world, id), 'Connexion expirée. Rechargez la page.', 401);
    return this.stateOf(room, player, { ...options, share: true });
  }
  private stateOf(room: Room, player: Pilot, options: SnapshotOptions) {
    const result = this.snapshot(room, options);
    result.damage = clone(
      room.damageEvents.filter((damageEvent) => damageEvent.target === player.id),
    );
    return result;
  }

  rememberGroundOrder(room: Room, key: string | null | undefined) {
    if (!key) return;
    room.groundDefenseOrders.set(key, true);
    if (room.groundDefenseOrders.size > 2048)
      room.groundDefenseOrders.delete(room.groundDefenseOrders.keys().next().value!);
  }
  fixedDcaFire(room: Room, player: Pilot, body: Received) {
    const gun = stationOf(room.world, body.station);
    requireGame(
      player.life === 'alive' &&
        player.mode === 'turret' &&
        Number.isInteger(body.station) &&
        player.state.turret === body.station &&
        gun !== undefined &&
        (isFixedDca(gun?.kind) || (isFortification(gun?.kind) && (gun.hp ?? 0) > 0)) &&
        player.incarnation === body.incarnation,
      'Occupez ce poste pour tirer.',
    );
    // The heavy gun fires server shells only (antitank-fire), never client rounds.
    requireGame(!['antitank', 'dcaHeavy'].includes(gun.kind), 'Le canon lourd tire des obus.');
    if (gun.kind === 'dcaRapid')
      return this.rapidDcaFire(room, player, stationAt(room.world, body.station)!, body.shots);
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
    Magazine.ammo.set(stationAt(room.world, body.station)!, ammo - 1);
    room.fixedDcaShots.add(key);
  }

  purchaseSnapshot(room: Room) {
    return {
      equipment: stationList(room.world),
      deliveries: parcels(room.world),
      pendingInstallations: Object.fromEntries(
        Object.keys(SHOP).map((item) => [
          item,
          [...room.purchases.values()].filter((order) => order.item === item && !order.placed)
            .length,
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

  endOrdnance(room: Room, shot: Launch, now: number) {
    if (shot.weapon !== 'missile') return;
    const vehicle = shot.vehicle === null ? undefined : vehicleById(room.world, shot.vehicle);
    if (vehicle) vehicle.arm({ nextMissileAt: now + 2000 / room.balance.fireRate });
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
    rebound(room.world, shot, {
      p: [...body.p],
      v: [...body.v],
      age: body.age,
      updated: body.updated,
      bounces: body.bounces,
    });
  }

  playerPosition(room: Room, player: Pilot): number[] | null {
    if (player.mode === 'turret') {
      const station = stationOf(room.world, player.state.turret);
      return station ? [station.x, station.y + MAP.metres(1), station.z] : null;
    }
    const body = deckWalker(room.world, player.id),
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
      enemy = plan.roster[index];
    if (!enemy) return false;
    room.kills.add(index);
    addSoul(room, 'enemy', room.wave + ':' + index, enemy.name, enemy.type);
    if (enemy.onDeath?.spawn) {
      const at = (this.now() - room.started) / 1000;
      const location = position || swarmFrame(plan.roster, at, groundPoses(room.world))[index]?.p;
      if (location) {
        const children = spawnOffspring(
          enemy,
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
        impact.vehicle
          ? vehicleById(room.world, impact.vehicle) !== undefined
          : !!playerById(room.world, impact.target)
      ) {
        try {
          this.friendly(room, player, impact);
        } catch (error) {
          // The target can disappear or move between realms before arrival.
          if ((error as { status?: number }).status !== 409) throw error;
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
      enemy = this.plan(room).roster[index];
    if (!enemy) return;
    if (room.kills.has(index)) return;
    const shot = body.shot,
      rapid = typeof shot === 'string' && shot.startsWith(player.id + ':rapid:');
    // Nobody carries a weapon on foot (docs/gameplay.md).
    if (rapid ? !this.rapidImpactAllowed(room, player, shot) : player.mode === 'foot') return;
    const damage = rapid
      ? RAPID_DCA_DAMAGE
      : Math.max(1, amountOf(body.amount) || PROJECTILES.mg.damage);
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
        room.enemyDamage[index] = (room.enemyDamage[index] || 0) + amount;
        if (room.enemyDamage[index] >= enemy.hp) this.defeatEnemy(room, index);
      },
      room.enemyHits,
    );
  }

  // A player on foot on Saint Pierre's cloud is in the purgatory (docs/purgatory-sky.md):
  // a soul of the queue, whatever brought him there, standing where he stepped out.
  toPurgatory(room: Room, player: Pilot, world: { x: number; z: number }) {
    leaveDeck(room.world, player.id);
    leaveQueue(room.world, player.id);
    player.life = 'dead';
    player.incarnation++;
    player.mode = 'foot';
    player.board_paper = 0;
    player.state = { ...initialState(), realm: 'purgatory', awaitingPurgatory: false };
    const at = worldArena(PURGATORY_FRAME, world.x, world.z);
    addSoul(room, 'player', player.id, player.name, undefined, {
      x: Math.max(-9.5, Math.min(9.5, at.x)),
      z: Math.max(0.5, Math.min(78, at.z)),
    });
  }
  // A soul climbs into an aircraft standing in Saint Pierre's sky (on the cloud): it
  // leaves the queue and lives again, in that seat (docs/purgatory-sky.md).
  soulBoard(room: Room, player: Pilot, request: Received) {
    requireGame(
      player.life === 'dead' && realmOf(player) === 'purgatory',
      'Seule une âme peut embarquer ici.',
    );
    const vehicle =
      typeof request.vehicle === 'string' ? vehicleById(room.world, request.vehicle) : undefined;
    requireGame(
      vehicle && vehicle.state.hp > 0 && inSky(vehicle.state.p?.[1] ?? 0),
      'Appareil hors du ciel.',
    );
    const seat = VEHICLES[vehicle.type].seats.find(
      (seat) => !occupantOf(room.world, vehicle.id, seat),
    );
    requireGame(seat, 'Aucune place libre.');
    leaveQueue(room.world, player.id);
    player.life = 'alive';
    player.health = 100;
    player.incarnation++;
    player.board_paper = 0;
    player.state = initialState();
    this.assign(room, player, vehicle, seat);
  }
  vipPass(room: Room, player: Pilot, body: Received) {
    requireGame(
      player.life === 'dead' && realmOf(player) === 'purgatory' && isSigned(body.signature),
      'Signez le coupe-file au purgatoire.',
    );
    requireGame(!room.staff.vipGuard.down, 'Le vigile est mort : l’accès VIP est fermé.');
    requireGame(
      body.epoch === room.base.epoch && body.incarnation === player.incarnation,
      'Partie ou décès périmés.',
    );
    const soul = soulOfPlayer(room.world, player.id);
    requireGame(soul, 'Âme absente de la file.');
    if (soul.vip) return;
    const price = vipPrice(room.wave);
    requireGame(
      Math.round(room.dollars * 100) >= price * 100,
      `Caisse commune insuffisante : le coupe-file coûte ${price} $.`,
    );
    room.dollars = money(room.dollars - price);
    soul.vip = true;
  }
}
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(purgatoryMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(economyMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(combatMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(vehicleMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(groundMethods));
function valuesSet<Value>(set: Set<Value>) {
  return [...set];
}
