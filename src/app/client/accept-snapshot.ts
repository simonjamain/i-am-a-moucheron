// Moved out of client.ts with its state passed as a context (docs/code-structure.md).
import { showText } from '../../engine/dom-text.ts';
import { crewPost } from '../../mechanics/turret/client/crew-posts.rules.ts';
import { isTurret, turretSpec } from '../../catalog/turrets.ts';
import { seatName } from '../../mechanics/seating/seat-names.rules.ts';
import { ArrivalSignals } from '../../mechanics/magazine/reserve-feedback.rules.ts';
import type { EnemyFrame, FallingCorpse } from '../../mechanics/swarm/client/enemy.frame.ts';
import type { MotionTrack } from '../../engine/net/network.ts';
import type { PilotMotion } from '../../mechanics/player/pilot-motion.rules.ts';
import type { FlyingRound } from '../../mechanics/machine-gun/client/gunfire.frame.ts';
import type { GameWorld } from '../../engine/ecs/ecs.ts';
import { OnDeck, acceptArena } from '../../mechanics/walking/walk-arena.components.ts';
import { acceptPurgatory } from '../../mechanics/purgatory-queue/purgatory-queue.rules.ts';
import type { Boarding } from '../../mechanics/seating/client/boarding.frame.ts';
import type { CombatFrame } from '../../mechanics/projectile/client/combat.frame.ts';
import type { EconomyFrame } from '../../mechanics/shop/client/economy.frame.ts';
import type { Life } from '../../mechanics/player/client/life.frame.ts';
import type { EquipmentStation } from '../../mechanics/shop/shop.rules.ts';
import type { Arena } from '../../mechanics/walking/walk-arena.components.ts';
import type { AircraftFire } from '../../mechanics/machine-gun/aircraft-fire.rules.ts';
import type { CombatEffects } from '../../mechanics/heavy-gun/client/combat-effects.view.ts';
import type { GunSalvos } from '../../mechanics/machine-gun/salvos.rules.ts';
import type { RoomSnapshot } from '../../common/room-snapshot.ts';
import type { BloodEffects } from '../../mechanics/insect-hits/blood-effects.view.ts';
import type { GroundMotionTrack } from '../../mechanics/ground-walk/ground-motion.rules.ts';
import type { HitEffects } from '../../mechanics/insect-hits/hit-effects.view.ts';
import type { InsectStatus } from '../../mechanics/insect-hits/insect-status.view.ts';
import type { GroundDefenseUI } from '../../mechanics/builder/client/build-tool.ui.ts';
import type { UpgradeUI } from '../../mechanics/auto-turret/client/upgrade.ui.ts';
import type { BankUI } from '../../mechanics/bank/client/bank.ui.ts';
import type { BedUI } from '../../mechanics/bed/client/bed.ui.ts';
import type { PurchaseUI } from '../../mechanics/shop/client/purchase.ui.ts';
import type { RewardQueue } from '../../mechanics/bank/rewards.rules.ts';
import type { ServerClock } from '../../engine/net/server-clock.ts';
import type { SolidQuery } from '../../engine/physics/solid-query.ts';
import type { VipPassUI } from '../../mechanics/purgatory-queue/client/vip-pass.ui.ts';
import type { GameSound } from '../../mechanics/sound/client/game-sound.sound.ts';
import type { FleetView } from '../../mechanics/vehicle/client/fleet.view.ts';
import type { CrashEffects } from '../../mechanics/durability/crash-effects.view.ts';
import type { WaveCouncilUI } from '../../mechanics/waves/client/wave-council.ui.ts';
import type { LabUI } from './lab-ui.ts';
import type { LocalPlayer } from '../../mechanics/player/local-player.components.ts';
import type { GameConnection } from '../../engine/net/game-connection.ts';
import { FLAK } from '../../common/scale.ts';
import { INSECT_SCALE } from '../../common/scale.ts';
import { MAP } from '../../common/scale.ts';
import { OFFICE_LAYOUT } from '../../world/office/office-layout.rules.ts';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { orientationOf } from '../../engine/render/scene-nodes.ts';
import { VEHICLES } from '../../catalog/vehicles.ts';
import { insectScale } from '../../mechanics/insect-hits/insect-status.view.ts';
import { mannedGun } from '../../mechanics/manned-gun/manned-gun.rules.ts';
import { mannedGunHints } from '../../mechanics/manned-gun/client/manned-gun.hud.ts';

/** What these functions read from the game (src/app/client/client.ts passes `game`). */
export interface SnapshotAcceptContext {
  readonly $: <Element extends HTMLElement = HTMLElement>(id: string) => Element;
  readonly clientWorld: GameWorld;
  readonly aircraftFire: AircraftFire;
  readonly applyLayout: (planId: string) => void;
  readonly bankUI: BankUI;
  baseArena: Arena | null;
  baseAudioSeq: number;
  baseRevision: number;
  readonly bedUI: BedUI<RoomSnapshot>;
  readonly bloodEffects: BloodEffects;
  boardingOpen: boolean;
  readonly camera: TargetCamera;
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
  readonly insects: Map<number, TransformNode>;
  readonly labUI: LabUI;
  lastSnap: number;
  lastWave: number;
  localEnemyDamage: Map<number, number>;
  localKills: Set<number>;
  readonly localPlayer: LocalPlayer;
  me: TransformNode;
  readonly motionTracks: Map<string, MotionTrack<PilotMotion>>;
  readonly networkStatus: () => void;
  readonly notify: (message: string, seconds?: number) => void;
  readonly omega: Vector3;
  paperContext: string;
  paperSuppressed: boolean;
  peerMotion: GameConnection | null;
  readonly purchaseUI: PurchaseUI;
  readonly rapidImpacts: object[];
  readonly reconcileEquipment: EconomyFrame['reconcileEquipment'];
  readonly renderCrew: () => void;
  readonly renderPurgatory: () => void;
  readonly renderShop: () => void;
  readonly resetMouseAim: () => void;
  readonly respawn: () => void;
  readonly rewardQueue: RewardQueue;
  readonly sentryShotVisual: CombatFrame['sentryShotVisual'];
  readonly serverClock: ServerClock;
  snap: RoomSnapshot | null;
  readonly solids: () => SolidQuery | null;
  soulArena: Arena | null;
  soulArenaRevision: number;
  soulBody: { x: number; z: number; vx: number; vz: number; face: number } | null;
  soulEventSeen: number;
  readonly sound: GameSound;
  readonly spawnPos: Vector3;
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
  readonly velocity: Vector3;
  readonly vipUI: VipPassUI;
  readonly waveCouncil: WaveCouncilUI;
  readonly track: (peer: string) => MotionTrack<PilotMotion>;
}

const powerText = (value: number) => String(Math.round(value * 100) / 100).replace('.', ',');
export function createSnapshotAccept(ctx: SnapshotAcceptContext) {
  const arrivalSignals = new ArrivalSignals();
  function accept(reply: unknown, force = false) {
    const snapshot = reply as RoomSnapshot;
    // Every reply is a clock sample, even one too old to apply.
    if (snapshot.receivedAt !== undefined && Number.isFinite(snapshot.receivedAt))
      ctx.serverClock.observe(snapshot.sentAt ?? snapshot.now, snapshot.receivedAt);
    if (ctx.localPlayer.optimisticExitPending && !force) return;
    if (
      ctx.snap &&
      (snapshot.now < ctx.snap.now ||
        (snapshot.now === ctx.snap.now &&
          (snapshot.balanceRevision ?? 0) < (ctx.snap.balanceRevision ?? 0)))
    )
      return;
    // A joined room keeps the plan it was created with.
    if (snapshot.layout) ctx.applyLayout(snapshot.layout);
    // GameSession omits unchanged rosters on repeated sync replies.
    // Reuse the previously acknowledged roster before any snapshot consumer runs.
    if (
      !snapshot.roster &&
      ctx.snap &&
      snapshot.wave === ctx.snap.wave &&
      snapshot.started === ctx.snap.started &&
      snapshot.rosterRevision === ctx.snap.rosterRevision
    )
      snapshot.roster = ctx.snap.roster;
    ctx.peerMotion?.observe(snapshot, ctx.id);
    const previous = ctx.snap;
    if (previous && previous.base?.epoch !== snapshot.base?.epoch) {
      ctx.gunSalvos.clear();
      ctx.clearControls();
      for (const trail of ctx.trails) trail.tracer.metadata.dispose();
      ctx.trails.length = 0;
      ctx.rapidImpacts.length = 0;
      ctx.aircraftFire.invalidate();
      ctx.entryNoticeWave = -1;
    }
    const wasDead = !!ctx.localPlayer.respawnAt;
    const self = snapshot.pilots.find((pilot) => pilot.id === ctx.id);
    const previousSelf = previous?.pilots.find((pilot) => pilot.id === ctx.id);
    const worldChanged = previousSelf?.incarnation !== self?.incarnation;
    if (
      worldChanged ||
      previous?.wave !== snapshot.wave ||
      previous?.mission_started !== snapshot.mission_started ||
      previousSelf?.life !== self?.life ||
      previousSelf?.vehicle_id !== self?.vehicle_id ||
      previousSelf?.seat !== self?.seat
    )
      ctx.aircraftFire.invalidate();
    if (worldChanged) {
      ctx.baseArena = null;
      ctx.baseRevision = -1;
      if (self?.post.spawnMessage) ctx.notify(self.post.spawnMessage, 5);
      ctx.groundView.scene = '';
      ctx.soulArena = null;
      ctx.soulBody = null;
      ctx.soulArenaRevision = -1;
      ctx.paperContext = '';
      ctx.paperSuppressed = true;
    }
    if (self && (worldChanged || self.mode === 'foot')) ctx.localPlayer.hp = self.health;
    if (self?.awaitingPurgatory && !ctx.spectating)
      ctx.freezeObservation(previousSelf?.life === 'dead' ? 'purgatory' : 'office');
    if (!self?.awaitingPurgatory && !ctx.deathPending) ctx.spectating = false;
    // The death passage speaks through the scene and the bottom-left line (no panel).
    ctx.$('deathWatch').classList.add('hidden');
    if (self?.life === 'dead') {
      ctx.localPlayer.respawnAt = 1;
      ctx.localPlayer.hp = self.health ?? 100;
      ctx.me.setEnabled(false);
      ctx.deathPending = false;
      ctx.localPlayer.vehicle = null;
      ctx.localPlayer.seat = null;
      ctx.localPlayer.turret = -1;
      ctx.localPlayer.onFoot = true;
    } else if (wasDead && !ctx.deathPending) {
      if (self) ctx.spawnPos.fromArray(self.post.spawn.p);
      ctx.respawn();
    }
    ctx.rewardQueue.observe(
      snapshot.rewardCount,
      !!previous && previous.base?.epoch !== snapshot.base?.epoch,
    );
    if (
      previous?.balance &&
      previous.balance.enemyHP !== snapshot.balance?.enemyHP &&
      previous.wave === snapshot.wave
    ) {
      const ratio = snapshot.balance.enemyHP / previous.balance.enemyHP;
      for (const [enemy, damage] of ctx.localEnemyDamage)
        ctx.localEnemyDamage.set(enemy, damage * ratio);
    }
    ctx.groundMotion.observe(snapshot);
    ctx.snap = snapshot;
    ctx.bedUI.observe(self);
    ctx.purchaseUI.observe(self);
    ctx.upgradeUI.observe(self);
    ctx.vipUI.observe(self);
    ctx.renderCrew();
    ctx.reconcileEquipment(
      [...(snapshot.equipment || []), snapshot.initialStation].filter(Boolean),
    );
    ctx.renderShop();
    ctx.bankUI.render();
    ctx.labUI.render();
    const baseRevision = snapshot.base?.revision;
    if (baseRevision !== undefined && baseRevision > ctx.baseRevision) {
      if (ctx.baseArena?.epoch !== snapshot.base.epoch) ctx.baseAudioSeq = 0;
      ctx.baseArena = acceptArena(ctx.clientWorld, OnDeck, ctx.baseArena, snapshot.base, ctx.id);
      ctx.baseRevision = baseRevision;
    }
    if (self?.life === 'alive') {
      const previousVehicle = ctx.localPlayer.vehicle?.id,
        previousSeat = ctx.localPlayer.seat,
        foot = self.mode !== 'flight' && self.mode !== 'turret',
        oldTurret = ctx.localPlayer.turret;
      ctx.localPlayer.vehicle =
        snapshot.vehicles?.find((vehicle) => vehicle.id === self.vehicle_id) || null;
      ctx.localPlayer.seat = self.seat || null;
      ctx.localPlayer.turret = self.mode === 'turret' ? (self.post.turret ?? -1) : -1;
      if (ctx.localPlayer.vehicle) {
        if (
          previousVehicle !== ctx.localPlayer.vehicle.id ||
          previousSeat !== ctx.localPlayer.seat
        ) {
          ctx.me.setEnabled(false);
          ctx.me = ctx.fleet.model(ctx.localPlayer.vehicle);
          ctx.me.position.fromArray(ctx.localPlayer.vehicle.state.p);
          orientationOf(ctx.me).copyFrom(Quaternion.FromArray(ctx.localPlayer.vehicle.state.q));
          ctx.velocity.fromArray(ctx.localPlayer.vehicle.state.v);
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
          // The gun starts where the seat's post rests (a rear gunner looks backward).
          const { rest } = crewPost(ctx.localPlayer.vehicle.type, ctx.localPlayer.seat ?? '');
          ctx.turretAim.yaw = rest.yaw;
          ctx.turretAim.pitch = rest.pitch;
          Object.assign(ctx.heliTurretAim, ctx.turretAim);
          ctx.localPlayer.missilePressed = false;
          ctx.resetMouseAim();
          ctx.sound.play('board', ctx.me.position, { ref: 10 });
          ctx.notify(
            VEHICLES[ctx.localPlayer.vehicle.type].name + ' · ' + seatName(ctx.localPlayer.seat),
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
        const station = ctx.stations[ctx.localPlayer.turret];
        ctx.turretAim.pitch = mannedGun(station?.kind)?.post.startPitch ?? 0.2;
        ctx.notify(
          [ctx.stationLabel(station), ...mannedGunHints(station?.kind), 'F : sortir'].join(' · '),
          4,
        );
      }
      if (previousVehicle && !ctx.localPlayer.vehicle) {
        ctx.localPlayer.hp = self.health;
        ctx.sound.play('exit', ctx.camera.position, { ref: 8 });
      }
      ctx.localPlayer.onFoot = foot;
      if (self.post.boarding) {
        ctx.localPlayer.selectedVehicle = self.post.boarding.vehicle;
        ctx.localPlayer.selectedSeat = self.post.boarding.seat;
      }
    }
    for (const effect of snapshot.effects || []) {
      if (
        ctx.effectSeen.has(effect.id) ||
        (effect.shot !== undefined && ctx.effectSeen.has(effect.shot))
      )
        continue;
      ctx.effectSeen.add(effect.id);
      if (effect.kind === 'crash')
        ctx.crashEffects.add(
          effect,
          ctx.fleet.model({ id: effect.vehicle, type: effect.type, supplies: { sequence: 0 } }),
          Date.now() + ctx.clockOffset,
          ctx.solids(),
        );
      if (effect.kind === 'piercing') ctx.hitEffects.burst(Vector3.FromArray(effect.p));
      // Issue #108: Castor auto-turret shots are visible to everyone, from the
      // model's real muzzle: tracer, flash and recoil.
      if (
        effect.kind === 'sentry-shot' &&
        !ctx.localPlayer.respawnAt &&
        Date.now() + ctx.clockOffset - effect.at < 400
      ) {
        // Gatling: rounds are released one by one by the frame loop at the
        // weapon's cadence, under one continuous sound loop (no sound per round).
        const burst = isTurret(effect.turret) && turretSpec(effect.turret).exactCadence;
        if (
          !burst ||
          !ctx.groundDefenseUI.turrets.noteBurst(effect.sentry, effect.shots, effect.target)
        )
          ctx.sentryShotVisual(effect.sentry, effect.target, effect.p, burst);
      }
      if (effect.kind === 'blast') {
        ctx.combatEffects.blast(
          Vector3.FromArray(effect.p),
          effect.radius || MAP.metres(FLAK.radius),
        );
        ctx.sound.play('crash', { x: effect.p[0], y: effect.p[1], z: effect.p[2] }, { ref: 20 });
      }
    }
    if (ctx.effectSeen.size > 512) ctx.effectSeen.delete(ctx.effectSeen.values().next().value!);
    for (const event of snapshot.damage || []) {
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
      snapshot.wave === previous.wave &&
      snapshot.base?.epoch === previous.base?.epoch
    )
      for (const [enemy, damage] of Object.entries(snapshot.enemyDamage || {}) as [
        string,
        number,
      ][]) {
        const index = Number(enemy);
        if (
          damage <= (previous.enemyDamage[index] || 0) ||
          damage <= (ctx.localEnemyDamage.get(index) || 0)
        )
          continue;
        const model = ctx.insects.get(index);
        const profile = snapshot.roster?.[index];
        if (model && profile) {
          ctx.bloodEffects.burst(model.position, {
            size: insectScale(profile.type, INSECT_SCALE, profile.size),
          });
          replicatedBlood.add(index);
        }
      }
    // An unchanged list is the very array of the last snapshot (src/engine/net/room-view.ts).
    if (
      !ctx.localPlayer.respawnAt &&
      previous &&
      snapshot.wave === previous.wave &&
      snapshot.kills !== previous.kills
    ) {
      const killedBefore = new Set(previous.kills);
      for (const killed of snapshot.kills)
        if (!killedBefore.has(killed)) {
          const position = ctx.insects.get(killed)?.position;
          if (position) {
            if (!replicatedBlood.has(killed)) {
              const profile = snapshot.roster?.[killed];
              if (profile)
                ctx.bloodEffects.burst(position, {
                  size: insectScale(profile.type, INSECT_SCALE, profile.size),
                });
            }
            ctx.fallEnemy(killed);
            ctx.sound.play('impact', position, {
              key: 'kill:' + snapshot.wave + ':' + killed,
              cooldown: 2,
              ref: 9,
            });
          }
        }
    }
    if (!ctx.localPlayer.respawnAt && previous && snapshot.wave > previous.wave)
      ctx.sound.play(
        'alarm',
        {
          x: OFFICE_LAYOUT.base.originX,
          y: OFFICE_LAYOUT.base.deckY + MAP.metres(5),
          z: OFFICE_LAYOUT.base.originZ,
        },
        { ref: 500 },
      );
    if (
      !ctx.localPlayer.respawnAt &&
      previous &&
      previous.phase === 'combat' &&
      snapshot.phase === 'prep'
    )
      ctx.sound.play('clear', ctx.camera.position, { ref: 8 });
    if (
      !ctx.localPlayer.respawnAt &&
      previous &&
      previous.phase !== 'lost' &&
      snapshot.phase === 'lost'
    )
      ctx.sound.play('defeat', ctx.camera.position, { ref: 10 });
    const soulRevision = snapshot.arena?.revision;
    if (snapshot.arena && soulRevision !== undefined && soulRevision > ctx.soulArenaRevision) {
      if (ctx.soulArena?.epoch !== snapshot.arena.epoch) ctx.soulEventSeen = 0;
      ctx.soulArena = acceptPurgatory(ctx.clientWorld, ctx.soulArena, snapshot.arena, ctx.id);
      ctx.soulArenaRevision = soulRevision;
    }
    // Pilots who left are forgotten by the connection.
    ctx.peerMotion?.reconcile(snapshot.pilots);
    const active = new Set(snapshot.pilots.map((pilot) => pilot.id));
    for (const key of ctx.motionTracks.keys()) if (!active.has(key)) ctx.motionTracks.delete(key);
    for (const pilot of snapshot.pilots)
      if (pilot.id !== ctx.id && !ctx.peerMotion?.fresh(pilot.id))
        ctx
          .track(pilot.id)
          .push(
            { ...pilot.state, missile: null },
            performance.now() - Math.max(0, snapshot.now - pilot.seen),
            pilot.seen,
            'snapshot',
          );
    ctx.renderPurgatory();
    ctx.lastSnap = Date.now();
    if (
      snapshot.phase === 'combat' &&
      (!previous || previous.phase !== 'combat') &&
      (snapshot.sentAt || snapshot.now) - snapshot.started > 3000
    )
      ctx.notify('Vague en cours · ces ennemis sont déjà en route', 4);
    if (snapshot.wave !== ctx.lastWave) {
      ctx.hitEffects.clear();
      ctx.bloodEffects.clear();
      ctx.insectStatus.clear();
      for (const fallingEnemy of ctx.fallingEnemies) ctx.disposeCorpse(fallingEnemy);
      ctx.fallingEnemies.length = 0;
      ctx.localKills.clear();
      ctx.localEnemyDamage.clear();
      ctx.lastWave = snapshot.wave;
    }
    snapshot.kills.forEach((kill) => ctx.localKills.add(kill));
    for (const [enemy, damage] of Object.entries(snapshot.enemyDamage || {}) as [string, number][])
      ctx.localEnemyDamage.set(
        Number(enemy),
        Math.max(ctx.localEnemyDamage.get(Number(enemy)) || 0, damage),
      );
    ctx.networkStatus();
    showText(ctx.$('threat'), 'MENACE ' + powerText(snapshot.difficulty));
    showText(ctx.$('wave'), String(snapshot.wave).padStart(2, '0'));
    // Debug mode cannot be lost: show the bin's remaining HP, even negative.
    showText(
      ctx.$('infest'),
      snapshot.lab?.enabled
        ? powerText(20 - (snapshot.infestation + snapshot.leakedPower)) + ' / 20 PV'
        : powerText(snapshot.infestation + snapshot.leakedPower) + ' / 20',
    );
    showText(
      ctx.$('infest').previousElementSibling!,
      snapshot.lab?.enabled ? 'Poubelle' : 'Infestation',
    );
    for (const arrived of arrivalSignals.update(
      snapshot.code + ':' + snapshot.base?.epoch + ':' + snapshot.wave,
      snapshot.arrived || [],
    ))
      ctx.sound.play('tick', ctx.camera.position, {
        ref: 1000,
        key: 'arrival:' + snapshot.wave + ':' + arrived,
      });
    // The list is rebuilt only when a line changes: a snapshot comes ten times a second.
    const playerLines = snapshot.pilots.map(
        (pilot) => (pilot.id === ctx.id ? '● Vous · ' : '○ ') + pilot.name,
      ),
      playerList = ctx.$('players');
    if (
      playerList.childElementCount !== playerLines.length ||
      playerLines.some((line, index) => playerList.children[index].textContent !== line)
    )
      playerList.replaceChildren(
        ...playerLines.map((line) => {
          const element = document.createElement('div');
          element.textContent = line;
          return element;
        }),
      );
    showText(
      ctx.$('phaseTitle'),
      snapshot.phase === 'combat'
        ? 'Interception'
        : snapshot.phase === 'lost'
          ? 'Infestation critique'
          : 'Préparation',
    );
    showText(
      ctx.$('phaseText'),
      snapshot.phase === 'combat'
        ? 'Protégez la poubelle.'
        : snapshot.phase === 'lost'
          ? 'Le bureau est envahi.'
          : 'Prêts ? Lancez la prochaine vague.',
    );
    ctx.$('phaseBox').classList.toggle('in-combat', snapshot.phase === 'combat');
    if (previous && (previous.phase !== snapshot.phase || previous.wave !== snapshot.wave))
      ctx.notify(
        snapshot.phase === 'combat'
          ? `Vague ${snapshot.wave} · Interception`
          : snapshot.phase === 'lost'
            ? 'Infestation critique'
            : `Vague ${snapshot.wave} terminée · Préparation`,
        3,
      );
    ctx.$('start').classList.toggle('hidden', snapshot.phase === 'combat');
    showText(ctx.$('start'), snapshot.phase === 'lost' ? 'Nouvelle partie →' : 'Lancer la vague →');
    ctx.waveCouncil.accept(snapshot, ctx.id);
    ctx.updateCountdown();
  }
  return { accept };
}
