import { COMMANDS } from './commands.ts';
import { ROOM_SCHEDULE } from './room-schedule.ts';
import { inFlight } from '../../mechanics/heavy-gun/server/ordnance.entities.ts';
import { parcels } from '../../mechanics/delivery/server/deliveries.entities.ts';
import {
  escapedEnemies,
  groundUnitsView,
} from '../../mechanics/ground-walk/server/ground-walk.entities.ts';
import { PlayerSoul, souls } from '../../mechanics/purgatory-queue/server/souls.entities.ts';
import { ROOM_STEP_SECONDS, closeRoomWorld, newRoom, type Room } from '../../common/server/room.ts';
import {
  freshPost,
  initialState,
  type Pilot,
  type PilotState,
} from '../../mechanics/player/pilot.components.ts';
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
import { playerMethods, type MotionReport } from '../../mechanics/player/server/player.commands.ts';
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
  type ArenaSnapshot,
  type BodyReport,
} from '../../mechanics/walking/walk-arena.components.ts';
import { queueView } from '../../mechanics/purgatory-queue/purgatory-queue.rules.ts';
import { initialStation } from '../../mechanics/shop/shop.rules.ts';
import { SHOP } from '../../catalog/shop.ts';
import type { Collider } from '../../engine/physics/oriented-collider.ts';

export const clone = <Value>(value: Value): Value => structuredClone(value);
// A pilot without any message for this long leaves the room; a pilot whose connection is open
// (or waiting to come back) is present all the same (src/app/server/game-room.ts).
export const PRESENCE_MS = 12000;
// A dropped connection keeps its pilot and seat this long, for the browser to reconnect
// (src/app/server/game-room.ts); leaving on purpose ends it at once.
export const RECONNECT_SECONDS = 30;

/** The wave a roster belongs to: another name means another roster, not a longer one. */
/** The room code a request names: 3 to 10 letters or digits, BUREAU by default. */
export function roomCode(options: unknown): string {
  const named = options && typeof options === 'object' && (options as Received).code;
  const code = String(named || 'BUREAU').toUpperCase();
  requireGame(/^[A-Z0-9]{3,10}$/.test(code), 'Code : 3 à 10 lettres ou chiffres.', 400);
  return code;
}
export const rosterCore = (room: Room): string =>
  [room.code, room.base.epoch, room.wave, room.started, room.balanceRevision].join(':');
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
  fixedSolids: Collider[] | null;
  roomTTL: number;
  maxRooms: number;
  constructor({
    now = Date.now,
    solids = null,
    roomTTL = 30 * 60_000,
    maxRooms = 128,
  }: {
    now?: () => number;
    solids?: Collider[] | null;
    roomTTL?: number;
    maxRooms?: number;
  } = {}) {
    this.rooms = new Map();
    this.now = now;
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
  /** The room `code` ("BUREAU" when absent), opened with plan `layout` when it does not exist. */
  open(code: string, layout: unknown): Room {
    let room = this.rooms.get(code);
    if (!room) {
      requireGame(this.rooms.size < this.maxRooms, 'Le serveur est complet.', 503);
      // The plan is chosen by whoever opens the room, then fixed for its life.
      this.rooms.set(
        code,
        (room = newRoom(
          code,
          this.now(),
          typeof layout === 'string' && isLayoutId(layout) ? layout : DEFAULT_LAYOUT_ID,
        )),
      );
    }
    return room;
  }
  /** The room closed: its world is released. */
  close(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    closeRoomWorld(room);
    this.rooms.delete(code);
  }
  /** A new pilot joins room `body.code` (opened if need be), named and dressed by `body`. */
  join(body: Received): JoinReply {
    const code = roomCode(body);
    const room = this.open(code, body.layout);
    this.use(room);
    this.advance(room);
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
      awaitingPurgatory: false,
      board_paper: 0,
      vehicle_id: null,
      seat: null,
      occupation: 0,
      state: initialState(),
      post: freshPost(),
    };
    room.balanceOwnerToken ??= resumeKey;
    const player = addPlayer(room.world, pilot);
    room.identityTokens.set(pilot.id, resumeKey);
    room.touched = this.now();
    return clone({ id: player.id, resumeKey, spawn: player.post.spawn });
  }
  player(code: string, id: string) {
    const room = this.rooms.get(code),
      player = room && playerById(room.world, id);
    requireGame(room && player, 'Connexion expirée. Rechargez la page.', 401);
    return { room: this.use(room), player };
  }
  /** Player `id` is still connected, even if its page is too busy to send anything. */
  present(code: string, id: string) {
    const room = this.rooms.get(code),
      player = room && playerById(room.world, id);
    if (player) player.seen = this.now();
  }
  disconnect(code: string, id: string) {
    const room = this.rooms.get(code),
      player = room && playerById(room.world, id);
    if (!room || !player) return;
    this.use(room);
    // The seat is freed at once; the next step removes the pilot and refunds its orders.
    this.release(room, player);
    player.seen = this.now() - (PRESENCE_MS + 1);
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
        awaitingPurgatory: false,
        occupation: pilot.occupation + 1,
        mode: 'foot',
        vehicle_id: null,
        seat: null,
        board_paper: 0,
        state: initialState(),
        post: freshPost(),
        bedId: null,
      });
  }
  /** The room as its players see it: its state and the wave's roster (src/engine/net/room-view.ts). */
  snapshot(room: Room): RoomSnapshot {
    this.advance(room);
    return { ...this.roomSnapshot(room), roster: this.plan(room).roster, damage: [] };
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
    // The queue's rows are made for this snapshot: nothing of the room to protect by a copy,
    // which a long queue would pay at every patch.
    const { queue, ...arena } = queueView(room.world, room.purgatory);
    const state: Omit<RoomState, 'arena'> & { arena: ArenaSnapshot } = clone({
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
      arena,
      base: arenaView(room.world, OnDeck, room.base),
      staff: room.staff,
    });
    return { ...state, arena: { ...state.arena, queue } };
  }
  /**
   * Player `id` of room `code` sends command `path`: its handler's reply, or undefined when the
   * room's state is the answer (the room then sends it before the reply).
   */
  command(code: string, id: string, path: string, body: Received = {}): { reply: unknown } | void {
    const { room, player } = this.player(code, id);
    this.advance(room);
    requireGame(!!playerById(room.world, id), 'Connexion expirée. Rechargez la page.', 401);
    player.seen = this.now();
    room.touched = this.now();
    requireGame(
      !player.awaitingPurgatory ||
        [
          'ground-report',
          'enter-purgatory',
          'reset',
          'lab',
          'start',
          // A shell still in flight when its shooter dies keeps its effect.
          'heavy-impact',
          'heavy-bounce',
          'fixed-dca-impacts',
        ].includes(path),
      'Accédez au purgatoire avant d’agir.',
    );
    requireGame(isKeyOf(COMMANDS, path), 'Action inconnue.', 404);
    const handler: CommandHandler = COMMANDS[path];
    return handler(this, room, player, body);
  }
  /**
   * Player `id`'s motion (checked beforehand), applied unless it was sent before the player's
   * last change of life, post or mode (its `incarnation`, `occupation`, `mode`, vehicle and seat
   * no longer match): null when refused, else whether the vehicle's motion was applied too.
   */
  /**
   * Keeps player `id`'s motion: what it keeps of its own (`kept`), and whether it moved its
   * vehicle; null when the motion is of another life or seat.
   */
  move(
    code: string,
    id: string,
    motion: MotionReport,
  ): { kept: PilotState; vehicleMoved: boolean } | null {
    const { room, player } = this.player(code, id);
    if (
      motion.incarnation !== player.incarnation ||
      motion.occupation !== player.occupation ||
      motion.mode !== player.mode ||
      motion.pilotMotion.vehicle !== player.vehicle_id ||
      motion.pilotMotion.seat !== player.seat
    )
      return null;
    player.seen = this.now();
    room.touched = this.now();
    const vehicleMoved = this.sync(room, player, motion);
    return { kept: player.state, vehicleMoved };
  }
  /** The damage events room `code` keeps for player `id`, newest last. */
  damageOf(code: string, id: string) {
    const room = this.rooms.get(code);
    return room ? room.damageEvents.filter((damageEvent) => damageEvent.target === id) : [];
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
