// Methods of Game for this domain; `this` is the Game (attached to its prototype).
import { ACTOR_UNIT } from '../../common/scale.ts';
import { AIRDROP_KINDS } from '../../economy/airdrop.ts';
import { EcsVehicleHost } from './ecs-host.ts';
import { FUEL_SECONDS } from '../../economy/logistics.ts';
import { MAP } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../office/layout.ts';
import { VEHICLES } from '../fleet.ts';
import { advancePaidService } from '../../economy/paid-service.ts';
import { airdropCommand } from '../../economy/airdrop.ts';
import { airdropSurface } from '../../economy/airdrop.ts';
import { baseWorld } from '../../office/base.ts';
import { burnFuel } from '../../economy/logistics.ts';
import { collisionDamage } from '../vehicle-care.ts';
import { enemySizeFactor } from '../../common/scale.ts';
import { exitSpot } from '../../player/exit-spot.ts';
import { fullAmmo } from '../../economy/logistics.ts';
import { groundCommand } from '../../defenses/ground-defense-state.ts';
import { headingOf } from '../../economy/airdrop.ts';
import { inSky } from '../../office/sky-passage.ts';
import { isHosted } from './ecs-host.ts';
import { layoutSolids } from '../../office/layouts.ts';
import { money } from '../../common/balance.ts';
import { purgatorySolids } from '../../office/sky-passage.ts';
import { segmentSphere } from '../../combat/ordnance.ts';
import { sweptSphereMayTouch } from '../../engine/physics/swept-broadphase.ts';
import { validMotion } from '../../engine/net/network.ts';
import { vehicleAccess } from '../fleet.ts';
import { vehicleEntry } from '../fleet.ts';
import { vehiclePad } from '../fleet.ts';
import {
  AIRBORNE_MS,
  SETTLE_MS,
  STARTER_GAP_MS,
  decorFor,
  groundFor,
  initialStation,
  physicsEngine,
  requireGame,
  signature,
  uid,
  values,
} from '../../app/server/game.js';

export const vehicleMethods = {
  fleet(this: any, room: any) {
    // The parked ones are judged by advanceParked (with its tolerance); the others, here.
    for (const vehicle of room.vehicles.values())
      if (!vehicle.state.landed && !vehicle.hosted) vehicle.ready = 0;
    // A replacement starter at most every STARTER_GAP_MS per type: whatever happens to the
    // vehicles, the pad never refills in a loop.
    room.starterAt ??= {};
    const used: Record<string, boolean> = {};
    for (const vehicle of room.vehicles.values())
      if (vehicle.origin === 'starter' && vehicle.seats.size) vehicle.used = true;
    for (const vehicle of room.vehicles.values())
      if (vehicle.origin === 'starter') used[vehicle.type] = !!vehicle.used;
    for (const type of ['fighter', 'bomber', 'tank'])
      if (
        !values(room.vehicles).some(
          (v: any) => v.type === type && v.origin === 'starter' && v.ready && v.state.hp > 0,
        ) &&
        // None left, or a pilot has used the previous one: replace at once. Otherwise (it died
        // or left the pad unflown) wait, so that nothing can refill the pad in a loop.
        (used[type as keyof typeof used] !== false ||
          this.now() - (room.starterAt[type] ?? -Infinity) >= STARTER_GAP_MS)
      ) {
        room.starterAt[type] = this.now();
        this.createVehicle(room, type, 'starter');
      }
    for (const vehicle of room.vehicles.values()) {
      const now = Math.max(this.now(), vehicle.updated);
      // Fuel burns here; refuelling and rearming are the paid service below.
      vehicle.supplies = {
        ...vehicle.supplies,
        fuel: burnFuel(
          vehicle.supplies.fuel,
          vehicle.state,
          vehicle.type,
          (now - vehicle.updated) / 1000,
          room.balance,
        ),
        ammo: { ...vehicle.supplies.ammo },
        servicing: false,
        revision: vehicle.supplies.revision + 1,
      };
      vehicle.updated = now;
    }
    const now = this.now();
    const elapsed = Math.max(0, now - (room.lastPaidServiceAt ?? room.created));
    if (elapsed >= 1000) {
      const result = advancePaidService(
        values(room.vehicles),
        [...room.equipment, initialStation()],
        room.dollars,
        room.balance,
        Math.min(5, Math.floor(elapsed / 1000)),
        room.groundDefense,
      );
      room.dollars = result.dollars;
      room.lastPaidServiceAt = now;
      if (!room.lab.enabled)
        for (const [item, dollars] of Object.entries(result.spentBy))
          this.stats.service(room, item, dollars);
    }
  },
  createVehicle(this: any, room: any, type: any, origin: any = 'purchase', placement: any = null) {
    const id = uid(),
      state = vehiclePad(type);
    const near = values(room.vehicles).filter((v: any) => v.type === type && v.state.hp > 0).length;
    if (placement) {
      state.p = [
        placement.x,
        placement.y + VEHICLES[type as keyof typeof VEHICLES].gear,
        placement.z,
      ];
      if (Number.isFinite(placement.angle))
        state.q = [0, Math.sin(placement.angle / 2), 0, Math.cos(placement.angle / 2)];
    } else {
      // A starter only counts the vehicles still standing on its pad: a replacement must not
      // be born inside the one it replaces (the physics would blow both up).
      const reach = MAP.metres(
        VEHICLES[type as keyof typeof VEHICLES].span +
          VEHICLES[type as keyof typeof VEHICLES].length,
      );
      const crowd =
        origin === 'starter'
          ? values(room.vehicles).filter(
              (v: any) =>
                v.type === type &&
                v.state.hp > 0 &&
                Math.hypot(v.state.p[0] - state.p[0], v.state.p[2] - state.p[2]) < reach,
            ).length
          : near;
      if (crowd) {
        state.p[0] += (crowd % 4) * MAP.metres(VEHICLES[type as keyof typeof VEHICLES].span + 5);
        state.p[2] +=
          Math.ceil(crowd / 4) * MAP.metres(VEHICLES[type as keyof typeof VEHICLES].length + 5);
      }
    }
    const vehicle: Record<string, any> = {
      id,
      origin,
      room: room.code,
      type,
      state,
      ready: 1,
      created: this.now(),
      seats: new Map(),
      updated: this.now(),
      shots: new Set(),
      supplies: {
        fuel: FUEL_SECONDS * room.balance.fuel,
        ammo: fullAmmo(type, room.balance),
        sequence: ++room.sequence,
        revision: 0,
      },
    };
    // Born in the room's physics world like any parked vehicle: it settles on the pad, then
    // sleeps. `settleUntil`: while it settles it cannot count as having left the pad.
    if (isHosted(type)) {
      vehicle.hosted = true;
      vehicle.settleUntil = vehicle.created + SETTLE_MS;
    }
    room.vehicles.set(id, vehicle);
    return vehicle;
  },
  // Castor volant drop: paid now, validated on a copy, built when it lands on
  // the first surface below the helicopter (refunded if the spot got taken).
  airdrop(this: any, room: any, vehicle: any, kind: any) {
    requireGame(AIRDROP_KINDS.includes(kind), 'Le Castor volant ne largue pas de mur LEGO.');
    const [x, y, z] = vehicle.state.p;
    const fromY = y - VEHICLES.flyingcastor.gear;
    const command = airdropCommand(kind, { x, z, yaw: headingOf(vehicle.state.q) });
    const landingY = airdropSurface(groundFor(room.layout, this.solids), x, z, Math.max(0, fromY));
    let price: any;
    try {
      price = groundCommand(
        structuredClone(room.groundDefense),
        command,
        [x, z],
        room.dollars,
        this.now(),
        {
          castor: true,
          y: landingY,
        },
      ).price;
    } catch (error: any) {
      requireGame(false, error.message, 400);
    }
    room.dollars = money(room.dollars - price);
    const now = this.now();
    room.groundDefense.drops ??= [];
    room.groundDefense.drops.push({
      id: 'drop-' + ++room.groundDefense.dropSeq,
      kind,
      command,
      price,
      x,
      z,
      angle: command.angle ?? 0,
      fromY: Math.max(landingY, fromY),
      landingY,
      startedAt: now,
      at: now,
    });
    room.groundDefense.revision++;
  },
  vehicleContacts(this: any, room: any, now: any) {
    if (room.phase !== 'combat') {
      for (const vehicle of room.vehicles.values()) {
        vehicle.contacts = [];
        vehicle.contactWave = room.wave;
        vehicle.contactPosition = [...vehicle.state.p];
      }
      return;
    }
    const plan = this.plan(room),
      frames = this.contactFrames(room, plan, now);
    for (const vehicle of room.vehicles.values()) {
      if (vehicle.state.hp <= 0) continue;
      const previous =
        vehicle.contactWave === room.wave
          ? vehicle.contactPosition || vehicle.state.p
          : vehicle.state.p;
      const contacts: any[] = [],
        latched = new Set(vehicle.contactWave === room.wave ? vehicle.contacts : []);
      frames.forEach((frame: any, i: any) => {
        // Debug dummies never wear vehicles down (their HP is symbolic).
        if (!frame || room.kills.has(i) || plan.roster[i].dummy) return;
        const radius = MAP.metres(
          plan.roster[i].size * 0.7 * enemySizeFactor(plan.roster[i].type) + 0.3,
        );
        // Fast conservative swept AABB reject; never skip an exact contact.
        if (!sweptSphereMayTouch(previous, vehicle.state.p, frame.p, radius)) return;
        const touching =
          Math.hypot(...vehicle.state.p.map((n: any, j: any) => n - frame.p[j])) <= radius;
        const impact =
          touching || segmentSphere(previous, vehicle.state.p, frame.p, radius) !== null;
        if (impact && !latched.has(i)) {
          vehicle.state.hp = Math.max(
            0,
            vehicle.state.hp - collisionDamage(plan.roster[i].hp, room.enemyDamage[i] || 0),
          );
        }
        if (impact) contacts.push(i);
      });
      vehicle.contacts = contacts;
      vehicle.contactWave = room.wave;
      vehicle.contactPosition = [...vehicle.state.p];
    }
  },
  vehicle(this: any, r: any, p: any, path: any, request: any) {
    if (path === 'vehicle-exit') {
      const v = r.vehicles.get(p.vehicle_id);
      requireGame(v, 'Vous n’êtes pas à bord.');
      if (p.seat === 'pilot' && request.state && validMotion(request.state))
        v.state = { ...v.state, ...request.state, hp: Math.min(v.state.hp, request.state.hp) };
      // Leaving is always possible. Touching the ground and (nearly) still: at the door;
      // otherwise where the vehicle is, carrying its speed.
      const grounded = !!v.state.landed && Math.hypot(...v.state.v) <= MAP.metres(3);
      // The server parks the vehicle the driver leaves (src/vehicles/server/ecs-host.ts): brakes on, engine off.
      if (p.seat === 'pilot' && isHosted(v.type)) {
        v.hosted = true;
        v.state = { ...v.state, gas: 0 };
      }
      // At the door, or the nearest free spot when a prop or a desk's edge is there (exit-spot.ts).
      const e = grounded ? exitSpot(v, p.seat, decorFor(r.layout)) : vehicleEntry(v, p.seat);
      const occupants = [p];
      for (const mate of occupants) {
        const pos = grounded ? e : { x: v.state.p[0], y: v.state.p[1], z: v.state.p[2] };
        // Stepping out on Saint Pierre's cloud: one joins the purgatory's queue, like a
        // soul (docs/purgatory-sky.md); signing at his desk leads back down.
        if (grounded && inSky(pos.y)) {
          this.release(r, mate);
          this.toPurgatory(r, mate, pos);
          continue;
        }
        mate.state.walkSpawn = {
          x: (pos.x - OFFICE_LAYOUT.base.originX) / ACTOR_UNIT,
          z: (OFFICE_LAYOUT.base.originZ - pos.z) / ACTOR_UNIT,
          y: pos.y,
          parachute: false,
          airborne: !grounded,
          vx: v.state.v[0],
          vy: v.state.v[1],
          vz: v.state.v[2],
        };
        this.release(r, mate);
        mate.mode = 'foot';
        Object.assign(mate.state, { vehicle: null, seat: null, fire: false, parked: null });
      }
      return;
    }
    const v = r.vehicles.get(request.vehicle),
      seat = request.seat || 'pilot';
    requireGame(
      p.life === 'alive' && p.mode === 'foot' && v,
      'Approchez d’un appareil disponible.',
    );
    const body = this.base(r, p, request.ground);
    requireGame(body && vehicleAccess(baseWorld(body), v), 'Approchez-vous de cet appareil.');
    requireGame(VEHICLES[v.type as keyof typeof VEHICLES].seats.includes(seat), 'Poste invalide.');
    requireGame(!v.seats.has(seat), 'Ce poste est occupé.');
    if (path === 'vehicle-select') {
      if (p.state.boarding?.vehicle === v.id && p.state.boarding.seat === seat) return;
      p.state.equipmentBoarding = null;
      p.state.boarding = { vehicle: v.id, seat, token: uid() };
      p.board_paper = 0;
      return;
    }
    requireGame(signature(request.signature), 'Tracez votre signature dans le cadre.');
    requireGame(
      p.state.boarding?.vehicle === v.id && p.state.boarding.seat === seat,
      'Choisissez cet appareil avant de signer.',
    );
    requireGame(
      request.form === p.board_paper + 1 && request.form <= 2,
      'Signez les documents dans l’ordre.',
    );
    if (request.form === 2) this.assign(r, p, v, seat, p.state.boarding.token);
    else p.board_paper = 1;
  },
  seat(this: any, room: any, player: any, path: any, body: any) {
    if (path === 'seat-request') {
      const v = room.vehicles.get(player.vehicle_id);
      requireGame(
        player.life === 'alive' &&
          v &&
          body.seat !== player.seat &&
          VEHICLES[v.type as keyof typeof VEHICLES].seats.includes(body.seat),
        'Choisissez un autre poste de votre appareil.',
      );
      requireGame(
        !values(room.requests).some((q: any) => q.requester === player.id),
        'Terminez ou annulez votre demande actuelle.',
      );
      const q = {
        id: uid(),
        room: room.code,
        vehicle: v.id,
        requester: player.id,
        recipient: v.seats.get(body.seat) || null,
        from_seat: player.seat,
        to_seat: body.seat,
        created: this.now(),
        status: 'signing',
      };
      room.requests.set(q.id, q);
      return;
    }
    const q = room.requests.get(body.request);
    requireGame(
      q &&
        ['signing', 'offered'].includes(q.status) &&
        [q.requester, q.recipient].includes(player.id),
      'Demande expirée.',
    );
    if (path === 'seat-reject') {
      q.status = 'cancelled';
      return;
    }
    requireGame(signature(body.signature), 'Signez le contrat de transfert.');
    requireGame(
      player.id === (q.status === 'signing' ? q.requester : q.recipient),
      'La signature de l’autre joueur est nécessaire.',
    );
    if (q.status === 'signing' && q.recipient) {
      q.status = 'offered';
      return;
    }
    const v = room.vehicles.get(q.vehicle),
      a = room.pilots.get(q.requester),
      other = room.pilots.get(q.recipient);
    requireGame(
      v &&
        v.seats.get(q.from_seat) === q.requester &&
        (q.recipient ? v.seats.get(q.to_seat) === q.recipient : !v.seats.has(q.to_seat)),
      'Postes modifiés : transfert annulé.',
    );
    v.seats.delete(q.from_seat);
    v.seats.delete(q.to_seat);
    this.assign(room, a, v, q.to_seat, q.id + ':' + a.id);
    if (other) this.assign(room, other, v, q.from_seat, q.id + ':' + other.id);
    q.status = 'completed';
  },
  // Heavy weapons are simulated by their shooter (src/combat/heavy-sim.ts): the room
  // keeps each launch (origin, velocity, time) for the other players' display
  // and forgets it on its impact report or after its lifetime plus a delay.
  // Parked vehicles (the pilot left them): the room's physics world brings them to rest
  // where they stand, brakes on, and the engine puts them to sleep. Only vehicles left by
  // a pilot are simulated; the others keep their state without any computation.
  advanceParked(this: any, room: any, now: any) {
    const hosted = [];
    for (const vehicle of room.vehicles.values()) {
      if (!vehicle.hosted) continue;
      if (vehicle.seats.has('pilot') || vehicle.state.hp <= 0) {
        vehicle.hosted = false;
        continue;
      }
      hosted.push({ id: vehicle.id, type: vehicle.type, state: vehicle.state });
    }
    if (!hosted.length) {
      room.ecsHost?.sync([]);
      return;
    }
    const R = physicsEngine();
    if (!R) return; // still loading: the vehicle stays where it was left
    // The room's hosted vehicles (src/vehicles/server/ecs-host.ts). Vacant aircraft also rest on Saint Pierre's
    // cloud (docs/purgatory-sky.md).
    room.ecsHost ??= new EcsVehicleHost(
      R,
      decorFor(room.layout),
      [...(this.fixedSolids ?? layoutSolids()), ...purgatorySolids()],
      room.world,
    );
    room.ecsHost.sync(hosted);
    const updates = room.ecsHost.step(now);
    for (const update of updates) {
      const v = room.vehicles.get(update.id);
      if (!v) continue;
      v.state = { ...v.state, ...update.state, ...(update.destroyed ? { hp: 0 } : {}) };
      if (update.destroyed) v.hosted = false;
      // Left the pad: dead, or in the air for a while once it has settled (a bounce or a
      // gust on the pad is not leaving it).
      if (v.state.landed || now < (v.settleUntil ?? 0)) v.airSince = null;
      else v.airSince ??= now;
      if (v.state.hp <= 0 || (v.airSince !== null && now - v.airSince >= AIRBORNE_MS)) v.ready = 0;
    }
  },
};
