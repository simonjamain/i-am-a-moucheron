import { COMMANDS } from './commands.ts';
import type { SessionRosterMeta } from './session.ts';
import { ROOM_SCHEDULE } from './room-schedule.ts';
import { inFlight } from '../../mechanics/heavy-gun/server/ordnance.entities.ts';
import { parcels } from '../../mechanics/delivery/server/deliveries.entities.ts';
import {
  escapedEnemies,
  groundUnitsView,
} from '../../mechanics/ground-walk/server/ground-walk.entities.ts';
import { PlayerSoul, souls } from '../../mechanics/purgatory-queue/server/souls.entities.ts';
import { ROOM_STEP_SECONDS, closeRoomWorld, newRoom, type Room } from '../../common/server/room.ts';
import { initialState, type Pilot } from '../../mechanics/player/pilot.components.ts';
import type { CommandHandler } from './commands.ts';
import { isKeyOf, type Received } from '../../engine/net/received.ts';
import type {
  JoinReply,
  RoomSnapshot,
  RoomState,
  SnapshotSoul,
} from '../../common/room-snapshot.ts';
import {
  addPlayer,
  carryPlayers,
  crewOf,
  playerById,
  playerView,
  roomPlayers,
} from '../../mechanics/player/server/room-players.entities.ts';

/** The methods each mechanic attaches to Game's prototype (src/mechanics/<mechanic>/server/*.commands.ts). */
/** What a connection already holds of the wave's roster, and whether its state may be shared. */
export interface SnapshotOptions {
  rosterKey?: string | null;
  rosterMeta?: SessionRosterMeta | null;
  /** A pushed state may reuse the room's snapshot of a moment ago (`snapshotShareMs`). */
  share?: boolean;
}
type DomainMethods = typeof combatMethods &
  typeof economyMethods &
  typeof buildableMethods &
  typeof mannedGunMethods &
  typeof purgatoryMethods &
  typeof vehicleMethods &
  typeof playerMethods &
  typeof waveMethods;
import { purgatoryMethods } from '../../mechanics/purgatory-queue/server/purgatory.commands.ts';
import { economyMethods } from '../../mechanics/shop/server/economy.commands.ts';
import { combatMethods } from '../../mechanics/projectile/server/combat.commands.ts';
import { vehicleMethods } from '../../mechanics/vehicle/server/vehicle.commands.ts';
import { buildableMethods } from '../../mechanics/buildable/server/buildable.commands.ts';
import { mannedGunMethods } from '../../mechanics/manned-gun/server/manned-gun.commands.ts';
import { waveMethods } from '../../mechanics/waves/server/wave.commands.ts';
import { playerMethods } from '../../mechanics/player/server/player.commands.ts';
import { appearanceId } from '../../mechanics/appearance/appearance.rules.ts';
import { LAB_FUNDS, money } from '../../common/balance.ts';
import {
  groundSnapshot,
  structureCount,
} from '../../mechanics/buildable/server/structures.entities.ts';
import { stationList } from '../../mechanics/station/server/stations.entities.ts';
import { randomUUID } from 'node:crypto';
import { MAP } from '../../common/scale.ts';
import {
  setActiveLayout,
  isLayoutId,
  DEFAULT_LAYOUT_ID,
  layoutSolids,
} from '../../world/office/office-layouts.rules.ts';
import { deckWalker, reconcileBase } from '../../mechanics/base/base.rules.ts';
import {
  OnDeck,
  arenaView,
  bodyView,
  relayBodyReport,
  type BodyReport,
} from '../../mechanics/walking/walk-arena.components.ts';
import { queueView } from '../../mechanics/purgatory-queue/purgatory-queue.rules.ts';
import { initialStation } from '../../mechanics/shop/shop.rules.ts';
import { SHOP } from '../../catalog/shop.ts';
import { snapshotRosterCore, snapshotRosterKey } from '../../engine/net/snapshot-wire.ts';
import type { Collider } from '../../engine/physics/oriented-collider.ts';

export const clone = <Value>(value: Value): Value => structuredClone(value);
// Production sharing window of pushed states between players of a room.
export const SNAPSHOT_SHARE_MS = 50;
// A pilot without any message for this long leaves the room.
export const PRESENCE_MS = 12000;
// Resumable games keep a silent pilot (hidden after PRESENCE_MS) and its seat
// this long, so that a reconnecting player gets it back. 'leave' ends it at once.
export const RESUME_MS = 30000;
import { requireGame } from '../../engine/net/require-game.ts';
import {
  roomVehicles,
  vehicleView,
} from '../../mechanics/vehicle/server/room-vehicles.entities.ts';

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

  once(room: Room, key: string, action: () => void, ledger: Set<string> = room.hits) {
    if (ledger.has(key)) return;
    requireGame(ledger.size < 128000, 'Limite d’impacts atteinte ; relancez la partie.', 429);
    action();
    ledger.add(key);
  }
}
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(purgatoryMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(economyMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(combatMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(vehicleMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(buildableMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(mannedGunMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(waveMethods));
Object.defineProperties(Game.prototype, Object.getOwnPropertyDescriptors(playerMethods));
function valuesSet<Value>(set: Set<Value>) {
  return [...set];
}
