// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import type { EnemyFrame, FallingCorpse } from '../../creatures/client/enemy-frame.ts';
import type { MotionTrack } from '../../engine/net/network.ts';
import type { FlyingRound } from '../../combat/client/gunfire.ts';
import type { GameWorld } from '../../engine/ecs/ecs.ts';
import { OnDeck, acceptArena } from '../../office/walk-arena.ts';
import { acceptPurgatory } from '../../purgatory/purgatory-queue.ts';
import type { Boarding } from '../../vehicles/client/boarding.ts';
import type { CombatFrame } from '../../combat/client/combat-frame.ts';
import type { EconomyFrame } from '../../economy/client/economy-frame.ts';
import type { Life } from '../../player/client/life.ts';
import type { EquipmentStation } from '../../economy/equipment.ts';
import type { Arena } from '../../office/walk-arena.ts';
import type { AircraftFire } from '../../combat/aircraft-fire.ts';
import type { CombatEffects } from '../../combat/combat.ts';
import type { GunSalvos } from '../../combat/salvos.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { BloodEffects } from '../../creatures/blood-effects.ts';
import type { GroundMotionTrack } from '../../creatures/ground-motion.ts';
import type { HitEffects } from '../../creatures/insect-hits.ts';
import type { InsectStatus } from '../../creatures/insect-status.ts';
import type { GroundDefenseUI } from '../../defenses/client/ground-defense-ui.ts';
import type { UpgradeUI } from '../../defenses/client/upgrade-ui.ts';
import type { BankUI } from '../../economy/client/bank-ui.ts';
import type { BedUI } from '../../economy/client/bed-ui.ts';
import type { PurchaseUI } from '../../economy/client/purchase-ui.ts';
import type { ArrivalSignals } from '../../economy/reserve-feedback.ts';
import type { RewardQueue } from '../../economy/rewards.ts';
import type { ServerClock } from '../../engine/net/server-clock.ts';
import type { SolidQuery } from '../../engine/physics/solid-query.ts';
import type { VipPassUI } from '../../purgatory/client/vip-pass-ui.ts';
import type { GameSound } from '../../sound/client/game-sound.ts';
import type { FleetView } from '../../vehicles/client/fleet-view.ts';
import type { CrashEffects } from '../../vehicles/crash-effects.ts';
import type { WaveCouncilUI } from '../../waves/client/wave-council-ui.ts';
import type { LabUI } from './lab-ui.ts';
import type { LocalPlayer } from '../../player/local-player.ts';
import { UdpClient } from '../../engine/net/udp-client.ts';
import { FLAK } from '../../common/scale.ts';
import { INSECT_SCALE } from '../../common/scale.ts';
import { MAP } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../office/layout.ts';
import { SEAT_NAMES } from '../../vehicles/fleet.ts';
import * as THREE from 'three/webgpu';
import { VEHICLES } from '../../vehicles/fleet.ts';
import { insectScale } from '../../creatures/insect-status.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface SnapshotAcceptContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly clientWorld: GameWorld;
  readonly aircraftFire: AircraftFire;
  readonly applyLayout: (planId: string) => void;
  readonly arrivalSignals: ArrivalSignals;
  readonly bankUI: BankUI;
  baseArena: Arena | null;
  baseAudioSeq: number;
  baseRevision: number;
  readonly bedUI: BedUI<RoomSnapshot>;
  readonly bloodEffects: BloodEffects;
  boardingOpen: boolean;
  readonly camera: THREE.PerspectiveCamera;
  readonly clearControls: () => void;
  clockOffset: number;
  readonly combatEffects: CombatEffects;
  readonly crash: () => void;
  readonly crashEffects: CrashEffects;
  damageSeen: number;
  deathPending: boolean;
  readonly disposeCorpse: Life['disposeCorpse'];
  readonly effectSeen: Set<number | string>;
  entryNoticeWave: number;
  readonly fallEnemy: EnemyFrame['fallEnemy'];
  readonly fallingEnemies: FallingCorpse[];
  readonly fleet: FleetView;
  readonly freezeObservation: Life['freezeObservation'];
  readonly groundDefenseUI: GroundDefenseUI;
  readonly groundMotion: GroundMotionTrack;
  readonly groundView: {
    yaw: number;
    pitch: number;
    distance: number;
    scene: string;
    pointer: number | null;
    x: number;
    y: number;
  };
  readonly gunSalvos: GunSalvos<unknown>;
  readonly heliTurretAim: {
    yaw: number;
    pitch: number;
  };
  readonly hitEffects: HitEffects;
  id: string;
  readonly insectStatus: InsectStatus;
  readonly insects: Map<number, THREE.Object3D<THREE.Object3DEventMap>>;
  readonly labUI: LabUI;
  lastSnap: number;
  lastWave: number;
  localEnemyDamage: Map<number, number>;
  localKills: Set<number>;
  readonly localPlayer: LocalPlayer;
  me: THREE.Object3D;
  readonly motionTracks: Map<string, MotionTrack>;
  readonly networkStatus: () => void;
  readonly notify: (message: string, seconds?: number) => void;
  readonly omega: THREE.Vector3;
  paperContext: string;
  paperSuppressed: boolean;
  peerMotion: UdpClient | null;
  readonly powerText: (v: number) => string;
  readonly purchaseUI: PurchaseUI;
  readonly rapidImpacts: object[];
  readonly reconcileEquipment: EconomyFrame['reconcileEquipment'];
  readonly renderCrew: () => void;
  readonly renderPurgatory: () => void;
  readonly renderShop: () => void;
  readonly resetMouseAim: () => void;
  readonly respawn: () => void;
  readonly rewardQueue: RewardQueue;
  readonly scene: THREE.Scene<THREE.Object3DEventMap>;
  readonly sentryShotVisual: CombatFrame['sentryShotVisual'];
  readonly serverClock: ServerClock;
  snap: RoomSnapshot | null;
  readonly solids: () => SolidQuery | null;
  soulArena: Arena | null;
  soulArenaRevision: number;
  soulBody: { x: number; z: number; vx: number; vz: number; face: number } | null;
  soulEventSeen: number;
  readonly sound: GameSound;
  readonly spawnPos: THREE.Vector3;
  spectating: boolean;
  readonly stationLabel: Boarding['stationLabel'];
  stations: EquipmentStation[];
  readonly trails: FlyingRound[];
  readonly turretAim: {
    yaw: number;
    pitch: number;
  };
  readonly updateCountdown: () => void;
  readonly upgradeUI: UpgradeUI;
  readonly vel: THREE.Vector3;
  readonly vipUI: VipPassUI;
  readonly waveCouncil: WaveCouncilUI;
  readonly track: (peer: string) => MotionTrack;
}

export function createSnapshotAccept(ctx: SnapshotAcceptContext) {
  function accept(reply: unknown, force = false) {
    const s = reply as RoomSnapshot;
    // Every reply is a clock sample, even one too old to apply.
    if (s.receivedAt !== undefined && Number.isFinite(s.receivedAt))
      ctx.serverClock.observe(s.sentAt ?? s.now, s.receivedAt);
    if (ctx.localPlayer.optimisticExitPending && !force) return;
    if (
      ctx.snap &&
      (s.now < ctx.snap.now ||
        (s.now === ctx.snap.now && (s.balanceRevision ?? 0) < (ctx.snap.balanceRevision ?? 0)))
    )
      return;
    // A joined room keeps the plan it was created with.
    if (s.layout) ctx.applyLayout(s.layout);
    // GameSession omits unchanged rosters on repeated sync replies.
    // Reuse the previously acknowledged roster before any snapshot consumer runs.
    if (
      !s.roster &&
      ctx.snap &&
      s.wave === ctx.snap.wave &&
      s.started === ctx.snap.started &&
      s.rosterRevision === ctx.snap.rosterRevision
    )
      s.roster = ctx.snap.roster;
    ctx.peerMotion?.observe(s, ctx.id);
    const previous = ctx.snap;
    if (previous && previous.base?.epoch !== s.base?.epoch) {
      ctx.gunSalvos.clear();
      ctx.clearControls();
      for (const trail of ctx.trails) {
        ctx.scene.remove(trail.m);
        trail.m.userData.dispose();
      }
      ctx.trails.length = 0;
      ctx.rapidImpacts.length = 0;
      ctx.aircraftFire.invalidate();
      ctx.entryNoticeWave = -1;
    }
    const wasDead = !!ctx.localPlayer.respawnAt;
    const self = s.pilots.find((pilot) => pilot.id === ctx.id);
    const previousSelf = previous?.pilots.find((pilot) => pilot.id === ctx.id);
    const worldChanged = previousSelf?.incarnation !== self?.incarnation;
    if (
      worldChanged ||
      previous?.wave !== s.wave ||
      previous?.mission_started !== s.mission_started ||
      previousSelf?.life !== self?.life ||
      previousSelf?.vehicle_id !== self?.vehicle_id ||
      previousSelf?.seat !== self?.seat
    )
      ctx.aircraftFire.invalidate();
    if (worldChanged) {
      ctx.baseArena = null;
      ctx.baseRevision = -1;
      if (self?.state.spawnMessage) ctx.notify(self.state.spawnMessage, 5);
      ctx.groundView.scene = '';
      ctx.soulArena = null;
      ctx.soulBody = null;
      ctx.soulArenaRevision = -1;
      ctx.paperContext = '';
      ctx.paperSuppressed = true;
    }
    if (self && (worldChanged || self.mode === 'foot')) ctx.localPlayer.hp = self.health;
    if (self?.state.awaitingPurgatory && !ctx.spectating)
      ctx.freezeObservation(previousSelf?.life === 'dead' ? 'purgatory' : 'office');
    if (!self?.state.awaitingPurgatory && !ctx.deathPending) ctx.spectating = false;
    // The death passage speaks through the scene and the bottom-left line (no panel).
    ctx.$('deathWatch').classList.add('hidden');
    if (self?.life === 'dead') {
      ctx.localPlayer.respawnAt = 1;
      ctx.localPlayer.hp = self.health ?? 100;
      ctx.me.visible = false;
      ctx.deathPending = false;
      ctx.localPlayer.vehicle = null;
      ctx.localPlayer.seat = null;
      ctx.localPlayer.turret = -1;
      ctx.localPlayer.onFoot = true;
    } else if (wasDead && !ctx.deathPending) {
      ctx.spawnPos.fromArray(self?.state.p || ctx.spawnPos.toArray());
      ctx.respawn();
    }
    ctx.rewardQueue.observe(s.rewardCount, !!previous && previous.base?.epoch !== s.base?.epoch);
    if (
      previous?.balance &&
      previous.balance.enemyHP !== s.balance?.enemyHP &&
      previous.wave === s.wave
    ) {
      const ratio = s.balance.enemyHP / previous.balance.enemyHP;
      for (const [enemy, damage] of ctx.localEnemyDamage)
        ctx.localEnemyDamage.set(enemy, damage * ratio);
    }
    ctx.groundMotion.observe(s);
    ctx.snap = s;
    ctx.bedUI.observe(self);
    ctx.purchaseUI.observe(self);
    ctx.upgradeUI.observe(self);
    ctx.vipUI.observe(self);
    ctx.renderCrew();
    ctx.reconcileEquipment([...(s.equipment || []), s.initialStation].filter(Boolean));
    ctx.renderShop();
    ctx.bankUI.render();
    ctx.labUI.render();
    const baseRevision = s.base?.revision;
    if (baseRevision !== undefined && baseRevision > ctx.baseRevision) {
      if (ctx.baseArena?.epoch !== s.base.epoch) ctx.baseAudioSeq = 0;
      ctx.baseArena = acceptArena(ctx.clientWorld, OnDeck, ctx.baseArena, s.base, ctx.id);
      ctx.baseRevision = baseRevision;
    }
    if (self?.life === 'alive') {
      const previousVehicle = ctx.localPlayer.vehicle?.id,
        previousSeat = ctx.localPlayer.seat,
        foot = self.mode !== 'flight' && self.mode !== 'turret',
        oldTurret = ctx.localPlayer.turret;
      ctx.localPlayer.vehicle =
        s.vehicles?.find((vehicle) => vehicle.id === self.vehicle_id) || null;
      ctx.localPlayer.seat = self.seat || null;
      ctx.localPlayer.turret = self.mode === 'turret' ? self.state.turret : -1;
      if (ctx.localPlayer.vehicle) {
        if (
          previousVehicle !== ctx.localPlayer.vehicle.id ||
          previousSeat !== ctx.localPlayer.seat
        ) {
          ctx.me.visible = false;
          ctx.me = ctx.fleet.model(ctx.localPlayer.vehicle);
          ctx.me.position.fromArray(ctx.localPlayer.vehicle.state.p);
          ctx.me.quaternion.fromArray(ctx.localPlayer.vehicle.state.q);
          ctx.vel.fromArray(ctx.localPlayer.vehicle.state.v);
          ctx.omega.set(0, 0, 0);
          ctx.localPlayer.hp = ctx.localPlayer.vehicle.state.hp;
          ctx.localPlayer.wing = ctx.localPlayer.vehicle.state.wing ?? 1;
          ctx.localPlayer.engine = ctx.localPlayer.vehicle.state.engine ?? 1;
          ctx.localPlayer.landed = !!ctx.localPlayer.vehicle.state.landed;
          ctx.localPlayer.gas =
            ctx.localPlayer.vehicle.state.gas ?? (ctx.localPlayer.landed ? 0 : 0.65);
          ctx.localPlayer.heliCollective = ctx.localPlayer.vehicle.state.collective || 0;
          ctx.localPlayer.heliRotorPower = ctx.localPlayer.vehicle.state.rotorPower ?? 1;
          ctx.localPlayer.airViewOn = false;
          ctx.boardingOpen = false;
          ctx.groundView.scene = '';
          // The biplane bomber's rear gunner starts looking backward, like the tail gunner.
          ctx.turretAim.yaw =
            ctx.localPlayer.seat === 'tail' ||
            (ctx.localPlayer.vehicle.type === 'bomber' && ctx.localPlayer.seat === 'dorsal')
              ? Math.PI
              : 0;
          ctx.turretAim.pitch =
            ctx.localPlayer.seat === 'ventral'
              ? -0.65
              : ctx.localPlayer.vehicle.type === 'helicopter'
                ? -0.1
                : 0.15;
          Object.assign(ctx.heliTurretAim, ctx.turretAim);
          ctx.localPlayer.missilePressed = false;
          ctx.resetMouseAim();
          ctx.sound.play('board', ctx.me.position, { ref: 10 });
          ctx.notify(
            VEHICLES[ctx.localPlayer.vehicle.type as keyof typeof VEHICLES].name +
              ' · ' +
              SEAT_NAMES[ctx.localPlayer.seat as keyof typeof SEAT_NAMES],
            3,
          );
        }
        ctx.localPlayer.hp = ctx.localPlayer.vehicle.state.hp;
        if (ctx.localPlayer.vehicle.supplies?.servicing) {
          ctx.localPlayer.engine = ctx.localPlayer.vehicle.state.engine ?? 1;
          ctx.localPlayer.wing = ctx.localPlayer.vehicle.state.wing ?? 1;
        }
        if (ctx.localPlayer.hp <= 0 && ctx.localPlayer.seat === 'pilot') ctx.crash();
      }
      if (foot && !ctx.localPlayer.onFoot) {
        ctx.boardingOpen = false;
        ctx.groundView.scene = '';
        ctx.localPlayer.landed = false;
      }
      if (ctx.localPlayer.turret >= 0 && oldTurret !== ctx.localPlayer.turret) {
        ctx.boardingOpen = false;
        ctx.groundView.scene = '';
        ctx.sound.play('board', ctx.camera.position, { ref: 8 });
        ctx.turretAim.yaw = 0;
        const kind = ctx.stations[ctx.localPlayer.turret]?.kind;
        ctx.turretAim.pitch = kind === 'antitank' ? 0.05 : 0.2;
        ctx.notify(
          kind === 'antitank'
            ? 'Canon lourd · Souris : pointer (lent) · Clic : obus · F : sortir'
            : ctx.stationLabel(ctx.stations[ctx.localPlayer.turret]) +
                ' · ' +
                (kind === 'dcaRapid'
                  ? 'Clic : balles'
                  : kind === 'dcaHeavy'
                    ? 'Molette : proximité · Clic : obus'
                    : 'Molette / [ ] : fusée · Clic : obus') +
                ' · F : sortir',
          4,
        );
      }
      if (previousVehicle && !ctx.localPlayer.vehicle) {
        ctx.localPlayer.hp = self.state.hp ?? 100;
        ctx.sound.play('exit', ctx.camera.position, { ref: 8 });
      }
      ctx.localPlayer.onFoot = foot;
      if (self.state.boarding) {
        ctx.localPlayer.selectedVehicle = self.state.boarding.vehicle;
        ctx.localPlayer.selectedSeat = self.state.boarding.seat;
      }
    }
    for (const e of s.effects || []) {
      if (ctx.effectSeen.has(e.id) || (e.shot !== undefined && ctx.effectSeen.has(e.shot)))
        continue;
      ctx.effectSeen.add(e.id);
      if (e.kind === 'crash')
        ctx.crashEffects.add(
          e,
          ctx.fleet.model({ id: e.vehicle, type: e.type, supplies: { sequence: 0 } }),
          Date.now() + ctx.clockOffset,
          ctx.solids(),
        );
      if (e.kind === 'piercing')
        ctx.hitEffects.burst(new THREE.Vector3().fromArray(e.p), ctx.camera);
      // Issue #108: Castor auto-turret shots are visible to everyone, from the
      // model's real muzzle: tracer, flash and recoil.
      if (
        e.kind === 'sentry-shot' &&
        !ctx.localPlayer.respawnAt &&
        Date.now() + ctx.clockOffset - e.at < 400
      ) {
        // Gatling: rounds are released one by one by the frame loop at the
        // weapon's cadence, under one continuous sound loop (no sound per round).
        if (
          e.turret !== 'gatling' ||
          !ctx.groundDefenseUI.noteGatlingBurst(e.sentry, e.shots, e.target)
        )
          ctx.sentryShotVisual(e.sentry, e.target, e.p, e.turret === 'gatling');
      }
      if (e.kind === 'blast') {
        ctx.combatEffects.blast(
          new THREE.Vector3().fromArray(e.p),
          e.radius || MAP.metres(FLAK.radius),
        );
        ctx.sound.play('crash', { x: e.p[0], y: e.p[1], z: e.p[2] }, { ref: 20 });
      }
    }
    if (ctx.effectSeen.size > 512) ctx.effectSeen.delete(ctx.effectSeen.values().next().value!);
    for (const event of s.damage || []) {
      if (event.id <= ctx.damageSeen) continue;
      ctx.damageSeen = event.id;
      if (ctx.localPlayer.respawnAt) continue;
      ctx.sound.play('impact', ctx.camera.position, { ref: 12 });
      ctx.notify('Tir allié ! −' + event.amount + ' PV', 1);
      if (ctx.localPlayer.hp <= 0) ctx.crash();
    }
    // Cumulative server damage reveals hits by other players without replaying
    // already rendered local impacts or old damage on a late join.
    const replicatedBlood = new Set();
    if (
      !ctx.localPlayer.respawnAt &&
      previous &&
      s.wave === previous.wave &&
      s.base?.epoch === previous.base?.epoch
    )
      for (const [enemy, damage] of Object.entries(s.enemyDamage || {}) as [string, number][]) {
        const index = Number(enemy);
        if (
          damage <= (previous.enemyDamage[index] || 0) ||
          damage <= (ctx.localEnemyDamage.get(index) || 0)
        )
          continue;
        const model = ctx.insects.get(index);
        const profile = s.roster?.[index];
        if (model && profile) {
          ctx.bloodEffects.burst(model.position, {
            size: insectScale(profile.type, INSECT_SCALE, profile.size),
          });
          replicatedBlood.add(index);
        }
      }
    if (!ctx.localPlayer.respawnAt && previous && s.wave === previous.wave)
      for (const killed of s.kills)
        if (!previous.kills.includes(killed)) {
          const pos = ctx.insects.get(killed)?.position;
          if (pos) {
            if (!replicatedBlood.has(killed)) {
              const profile = s.roster?.[killed];
              if (profile)
                ctx.bloodEffects.burst(pos, {
                  size: insectScale(profile.type, INSECT_SCALE, profile.size),
                });
            }
            ctx.fallEnemy(killed);
            ctx.sound.play('impact', pos, {
              key: 'kill:' + s.wave + ':' + killed,
              cooldown: 2,
              ref: 9,
            });
          }
        }
    if (!ctx.localPlayer.respawnAt && previous && s.wave > previous.wave)
      ctx.sound.play(
        'alarm',
        {
          x: OFFICE_LAYOUT.base.originX,
          y: OFFICE_LAYOUT.base.deckY + MAP.metres(5),
          z: OFFICE_LAYOUT.base.originZ,
        },
        { ref: 500 },
      );
    if (!ctx.localPlayer.respawnAt && previous && previous.phase === 'combat' && s.phase === 'prep')
      ctx.sound.play('clear', ctx.camera.position, { ref: 8 });
    if (!ctx.localPlayer.respawnAt && previous && previous.phase !== 'lost' && s.phase === 'lost')
      ctx.sound.play('defeat', ctx.camera.position, { ref: 10 });
    const soulRevision = s.arena?.revision;
    if (s.arena && soulRevision !== undefined && soulRevision > ctx.soulArenaRevision) {
      if (ctx.soulArena?.epoch !== s.arena.epoch) ctx.soulEventSeen = 0;
      ctx.soulArena = acceptPurgatory(ctx.clientWorld, ctx.soulArena, s.arena, ctx.id);
      ctx.soulArenaRevision = soulRevision;
    }
    // The connection takes the motion indexes: its batches name pilots by them
    // (src/engine/net/motion-wire.ts).
    ctx.peerMotion?.reconcile(s.pilots);
    const active = new Set(s.pilots.map((pilot) => pilot.id));
    for (const key of ctx.motionTracks.keys()) if (!active.has(key)) ctx.motionTracks.delete(key);
    for (const pilot of s.pilots)
      if (pilot.id !== ctx.id && !ctx.peerMotion?.fresh(pilot.id))
        ctx
          .track(pilot.id)
          .push(
            pilot.state,
            performance.now() - Math.max(0, s.now - pilot.seen),
            pilot.seen,
            'snapshot',
          );
    ctx.renderPurgatory();
    ctx.lastSnap = Date.now();
    if (
      s.phase === 'combat' &&
      (!previous || previous.phase !== 'combat') &&
      (s.sentAt || s.now) - s.started > 3000
    )
      ctx.notify('Vague en cours · ces ennemis sont déjà en route', 4);
    if (s.wave !== ctx.lastWave) {
      ctx.hitEffects.clear();
      ctx.bloodEffects.clear();
      ctx.insectStatus.clear();
      for (const fallingEnemy of ctx.fallingEnemies) ctx.disposeCorpse(fallingEnemy);
      ctx.fallingEnemies.length = 0;
      ctx.localKills.clear();
      ctx.localEnemyDamage.clear();
      ctx.lastWave = s.wave;
    }
    s.kills.forEach((kill) => ctx.localKills.add(kill));
    for (const [enemy, damage] of Object.entries(s.enemyDamage || {}) as [string, number][])
      ctx.localEnemyDamage.set(
        Number(enemy),
        Math.max(ctx.localEnemyDamage.get(Number(enemy)) || 0, damage),
      );
    ctx.networkStatus();
    ctx.$('threat').textContent = 'MENACE ' + ctx.powerText(s.difficulty);
    ctx.$('wave').textContent = String(s.wave).padStart(2, '0');
    // Debug mode cannot be lost: show the bin's remaining HP, even negative.
    ctx.$('infest').textContent = s.lab?.enabled
      ? ctx.powerText(20 - (s.infestation + s.leakedPower)) + ' / 20 PV'
      : ctx.powerText(s.infestation + s.leakedPower) + ' / 20';
    ctx.$('infest').previousElementSibling!.textContent = s.lab?.enabled
      ? 'Poubelle'
      : 'Infestation';
    for (const arrived of ctx.arrivalSignals.update(
      s.code + ':' + s.base?.epoch + ':' + s.wave,
      s.arrived || [],
    ))
      ctx.sound.play('tick', ctx.camera.position, {
        ref: 1000,
        key: 'arrival:' + s.wave + ':' + arrived,
      });
    ctx.$('players').replaceChildren(
      ...s.pilots.map((pilot) => {
        const e = document.createElement('div');
        e.textContent = (pilot.id === ctx.id ? '● Vous · ' : '○ ') + pilot.name;
        return e;
      }),
    );
    ctx.$('phaseTitle').textContent =
      s.phase === 'combat'
        ? 'Interception'
        : s.phase === 'lost'
          ? 'Infestation critique'
          : 'Préparation';
    ctx.$('phaseText').textContent =
      s.phase === 'combat'
        ? 'Protégez la poubelle.'
        : s.phase === 'lost'
          ? 'Le bureau est envahi.'
          : 'Prêts ? Lancez la prochaine vague.';
    ctx.$('phaseBox').classList.toggle('in-combat', s.phase === 'combat');
    if (previous && (previous.phase !== s.phase || previous.wave !== s.wave))
      ctx.notify(
        s.phase === 'combat'
          ? `Vague ${s.wave} · Interception`
          : s.phase === 'lost'
            ? 'Infestation critique'
            : `Vague ${s.wave} terminée · Préparation`,
        3,
      );
    ctx.$('start').classList.toggle('hidden', s.phase === 'combat');
    ctx.$('start').textContent = s.phase === 'lost' ? 'Nouvelle partie →' : 'Lancer la vague →';
    ctx.waveCouncil.accept(s, ctx.id);
    ctx.updateCountdown();
  }
  return { accept };
}
