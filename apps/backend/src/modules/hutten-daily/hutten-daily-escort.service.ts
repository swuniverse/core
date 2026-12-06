import { BadRequestException, Inject, Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { COMBAT_RELATIONS } from '../alert-reaction/alert-reaction.service';
import { NpcKey } from '../auth/npc-account.service';
import { BattleResolverService } from '../combat/battle-resolver.service';
import { CombatCause } from '../combat/combat-cause';
import { CombatService } from '../combat/combat.service';
import { NpcFleetService } from '../npc-fleet/npc-fleet.service';
import { AlertState, Spacecraft } from '../spacecraft/entities/spacecraft.entity';
import { MOVEMENT_REACTIONS, type MovementReaction, type MovementReactionContext } from '../spacecraft/movement-reaction.port';
import { SpacecraftDestructionService } from '../spacecraft/spacecraft-destruction.service';
import { HuttenDailyAssignment, type HuttenAssignmentParams } from './entities/hutten-daily-assignment.entity';
import { deleteWareEverywhere } from './hutten-daily-cleanup';
import { HuttenDailyRoostDealService } from './hutten-daily-roost-deal.service';
import { PIRATE_HULL_KEY, PIRATE_PLAN_HULL_KEY } from './hutten-daily-hunt.service';
import { planChaserWaves, rollInt } from './hutten-daily.logic';
import { HUTTEN_DAILY_POOL, HUTTEN_GOOD_COMMODITY_IDS, type HuttenMissionDef } from './hutten-daily.pool';
import { HUTTEN_DAILY_RANDOM, HuttenDailyService } from './hutten-daily.service';
import type { HuttenScenarioPort } from './hutten-daily.scenarios';

export const ESCORT_FREIGHTER_HULL_KEY = 'NEUTRAL_FREIGHTER_YT1300';
export const ESCORT_FREIGHTER_NAME = 'Hutten-Frachter';
/** Energie, die der Frachter pro Feld verbraucht (Klasse: `flightEnergyCost`). */
export const ESCORT_FLIGHT_ENERGY = 2;
/** Netzwerk-IDs der Basishandelsnetze: 1 Imperium, 2 Rebellen. */
const FACTION_NETWORK_ID: Record<string, number> = { GALACTIC_EMPIRE: 1, REBEL_ALLIANCE: 2 };

type Escort = NonNullable<HuttenAssignmentParams['escort']>;

/**
 * Szenario "Geleitschutz" (Auftrag 08): Am Fraktionshandelsposten des Spielers wartet ein Hutten-Frachter (nur für ihn
 * sichtbar) mit 1× Cargo. Sobald ein Schiff des Spielers auf seinem Feld ist, folgt er ihm Feld für Feld zum Roost
 * (reicht seine Energie nicht mehr, bleibt er stehen). Nach 2 bis 8 Feldern greifen Piraten (K-52, in Wellen, höchstens
 * 6) den **Frachter** an, nicht den Spieler; die Piraten **verfolgen** ihn danach Feld für Feld und greifen bei jedem Schritt
 * erneut an, bis sie zerstört sind. Wird der Frachter zerstört oder vom Spieler gezielt angegriffen, scheitert der
 * Auftrag. Erreicht er den Roost, wird die Ware ins Handelskonto gebucht und der Deal erscheint.
 */
@Injectable()
export class HuttenDailyEscortService implements HuttenScenarioPort, MovementReaction, OnModuleInit {
  private readonly logger = new Logger(HuttenDailyEscortService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly moduleRef: ModuleRef,
    private readonly npcFleet: NpcFleetService,
    private readonly roostDeal: HuttenDailyRoostDealService,
    private readonly battleResolver: BattleResolverService,
    private readonly destruction: SpacecraftDestructionService,
    private readonly combat: CombatService,
    @Inject(MOVEMENT_REACTIONS) private readonly reactions: MovementReaction[],
    @Optional() @Inject(HUTTEN_DAILY_RANDOM) private readonly random: () => number = Math.random,
  ) {}

  onModuleInit(): void {
    if (!this.reactions.includes(this)) this.reactions.push(this);
    this.destruction.registerPrivateShipDestroyedListener((info) => this.onFreighterDestroyed(info.shipId, info.privateToUserId));
    this.combat.registerPrivateShipAttackListener((info) => this.onFreighterAttacked(info.attackerUserId, info.defenderId));
  }

  async start(assignment: HuttenDailyAssignment, mission: HuttenMissionDef): Promise<Partial<HuttenAssignmentParams>> {
    const scenario = mission.scenario;
    if (scenario.type !== 'escort') return {};
    const users: Array<{ faction: string | null }> = await this.dataSource.query(`SELECT faction FROM users WHERE id = $1`, [assignment.userId]);
    const networkId = FACTION_NETWORK_ID[users[0]?.faction ?? ''] ?? 2;
    const posts: Array<{ locationId: number }> = await this.dataSource.query(
      `SELECT "locationId" FROM trade_posts WHERE "networkId" = $1 AND "isActive" = true ORDER BY id LIMIT 1`,
      [networkId],
    );
    const roost: Array<{ id: number; locationId: number }> = await this.dataSource.query(
      `SELECT tp.id, tp."locationId" FROM trade_posts tp JOIN users u ON u.id = tp."ownerId" WHERE u."npcKey" = 'HUTT_CARTEL' ORDER BY tp.id LIMIT 1`,
    );
    if (!posts[0] || !roost[0]) throw new BadRequestException('Handelsposten für den Geleitschutz nicht gefunden');
    const commodityId = HUTTEN_GOOD_COMMODITY_IDS[scenario.good];
    const freighter = await this.npcFleet.spawnPrivateShip({
      owner: NpcKey.HUTT_CARTEL,
      hullKey: ESCORT_FREIGHTER_HULL_KEY,
      name: ESCORT_FREIGHTER_NAME,
      locationId: posts[0].locationId,
      visibleTo: assignment.userId,
      cargo: [{ commodityId, amount: 1 }],
    });
    const total = rollInt(scenario.pirates.min, scenario.pirates.max, this.random);
    const escort: Escort = {
      freighterId: freighter.id,
      roostLocationId: roost[0].locationId,
      roostPostId: roost[0].id,
      commodityId,
      joined: false,
      shipId: null,
      playerLocationId: null,
      fieldsMoved: 0,
      pirates: {
        plan: planChaserWaves(Math.min(total, scenario.pirates.maxTotal), scenario.pirates.maxTotal, this.random),
        spawned: 0,
        nextWaveAt: rollInt(scenario.firstWaveAfterFields.min, scenario.firstWaveAfterFields.max, this.random),
        shipIds: [],
      },
      arrived: false,
      dealId: null,
    };
    return { escort };
  }

  async afterTransition(context: MovementReactionContext): Promise<void> {
    for (const participant of context.participants) {
      try {
        await this.onShipMoved(participant.userId, participant.id, participant.locationId);
      } catch (error) {
        this.logger.error(`Geleitschutz fehlgeschlagen: ${error instanceof Error ? error.message : error}`);
      }
    }
  }

  private async onShipMoved(userId: number, shipId: number, locationId: number): Promise<void> {
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const rows: Array<{ id: number }> = await repo.query(
      `SELECT id FROM hutten_daily_assignments
       WHERE "userId" = $1 AND status = 'ACCEPTED' AND params->'escort' IS NOT NULL
         AND (params->'escort'->>'arrived') = 'false'
       ORDER BY id DESC LIMIT 1`,
      [userId],
    );
    if (!rows[0]) return;
    const assignment = await repo.findOneByOrFail({ id: rows[0].id });
    const escort = assignment.params.escort!;
    const mission = HUTTEN_DAILY_POOL.find((m) => m.key === assignment.missionKey);
    if (!mission) return;
    const freighterRows: Array<{ locationId: number; energy: number }> = await this.dataSource.query(
      `SELECT "locationId", energy FROM spacecraft WHERE id = $1`,
      [escort.freighterId],
    );
    const freighter = freighterRows[0];
    if (!freighter) return; // zerstört: das Scheitern läuft über den Zerstörungs-Haken

    if (!escort.joined) {
      // Abgeholt: ein Schiff des Spielers steht auf dem Feld des Frachters.
      if (freighter.locationId !== locationId) return;
      escort.joined = true;
      escort.shipId = shipId;
      escort.playerLocationId = locationId;
      await this.saveEscort(assignment, escort);
      return;
    }
    if (shipId !== escort.shipId) return;
    const wasTogether = freighter.locationId === escort.playerLocationId;
    escort.playerLocationId = locationId;
    if (freighter.locationId === locationId || !wasTogether) {
      // Wieder vereint oder abgehängt: der Frachter bleibt, wo er ist.
      await this.saveEscort(assignment, escort);
      return;
    }
    if (freighter.energy < ESCORT_FLIGHT_ENERGY) {
      await this.saveEscort(assignment, escort); // Energie leer: er bleibt stehen
      return;
    }
    await this.dataSource.query(`UPDATE spacecraft SET "locationId" = $2, energy = energy - $3 WHERE id = $1`, [
      escort.freighterId, locationId, ESCORT_FLIGHT_ENERGY,
    ]);
    escort.fieldsMoved += 1;
    if (locationId === escort.roostLocationId) {
      await this.arrive(assignment, escort, mission);
      return;
    }
    // Die Piraten verfolgen den Frachter Feld für Feld und greifen ihn bei jedem Schritt wieder an; nach der
    // geplanten Zahl Felder kommt die nächste Welle dazu.
    const spawnWave = escort.pirates.spawned < escort.pirates.plan.length && escort.fieldsMoved >= escort.pirates.nextWaveAt;
    if (spawnWave) escort.pirates.nextWaveAt = escort.fieldsMoved + rollInt(1, 3, this.random);
    await this.engage(escort, locationId, spawnWave);
    await this.saveEscort(assignment, escort);
  }

  private async saveEscort(assignment: HuttenDailyAssignment, escort: Escort): Promise<void> {
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const fresh = await repo.findOneByOrFail({ id: assignment.id });
    // Nur die Felder dieses Szenarios überschreiben; spätere Änderungen (z. B. Deal) bleiben erhalten.
    fresh.params = { ...fresh.params, escort: { ...fresh.params.escort!, ...escort } };
    await repo.save(fresh);
  }

  /**
   * Die Piraten greifen den Frachter auf seinem Feld an: überlebende Piraten folgen ihm auf das neue Feld, eine neue
   * Welle (Alarmstufe Rot, für alle sichtbar) kommt hinzu. Der Kampf richtet sich gegen den Frachter, nicht gegen den Spieler.
   */
  private async engage(escort: Escort, locationId: number, spawnWave: boolean): Promise<void> {
    const alive: Array<{ id: number }> = escort.pirates.shipIds.length
      ? await this.dataSource.query(`SELECT id FROM spacecraft WHERE id = ANY($1::int[])`, [escort.pirates.shipIds])
      : [];
    const followers = alive.map((row) => row.id);
    if (followers.length) await this.dataSource.query(`UPDATE spacecraft SET "locationId" = $2 WHERE id = ANY($1::int[])`, [followers, locationId]);
    const created: number[] = [];
    if (spawnWave) {
      const size = escort.pirates.plan[escort.pirates.spawned];
      for (let i = 0; i < size; i += 1) {
        const ship = await this.npcFleet.spawnPrivateShip({
          owner: NpcKey.PIRATES,
          hullKey: PIRATE_HULL_KEY,
          planHullKey: PIRATE_PLAN_HULL_KEY,
          name: 'K-52 Strongarm',
          locationId,
          visibleTo: null,
          alert: AlertState.RED,
        });
        created.push(ship.id);
      }
      escort.pirates.spawned += 1;
    }
    escort.pirates.shipIds = [...followers, ...created];
    await this.fight(escort);
  }

  /** Kampf der Piraten gegen den Frachter: alle Piraten, die auf dem Feld des Frachters stehen, greifen an. */
  private async fight(escort: Escort): Promise<void> {
    if (escort.pirates.shipIds.length === 0) return;
    const repo = this.dataSource.getRepository(Spacecraft);
    const ships = await repo.find({ where: { id: In([escort.freighterId, ...escort.pirates.shipIds]) }, relations: COMBAT_RELATIONS });
    const freighter = ships.find((ship) => ship.id === escort.freighterId);
    if (!freighter) return;
    const attackers = ships.filter((ship) => escort.pirates.shipIds.includes(ship.id) && ship.locationId === freighter.locationId);
    if (attackers.length === 0) return;
    await this.battleResolver.resolve({
      attackers,
      defenders: [freighter],
      initiatorShipId: attackers[0].id,
      targetShipId: freighter.id,
      attackerUserId: attackers[0].userId,
      defenderUserId: freighter.userId,
      cause: CombatCause.ALERT_RED,
    });
  }

  /** Aufruf des Verfolgungslaufs: Piraten, die den Frachter erreicht haben, greifen ihn an. */
  async fightFreighter(assignmentId: number): Promise<void> {
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const assignment = await repo.findOneBy({ id: assignmentId });
    const escort = assignment?.params.escort;
    if (!assignment || !escort || assignment.status !== 'ACCEPTED' || escort.arrived) return;
    const alive: Array<{ id: number }> = escort.pirates.shipIds.length
      ? await this.dataSource.query(`SELECT id FROM spacecraft WHERE id = ANY($1::int[])`, [escort.pirates.shipIds])
      : [];
    escort.pirates.shipIds = alive.map((row) => row.id);
    await this.fight(escort);
    await this.saveEscort(assignment, escort);
  }

  /** Der Frachter ist am Roost: Ware ins Handelskonto des Spielers, Deal am Roost, Frachter weg. */
  private async arrive(assignment: HuttenDailyAssignment, escort: Escort, mission: HuttenMissionDef): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO trade_account_storage ("tradePostId", "userId", "commodityId", amount)
       VALUES ($1, $2, $3, 1)
       ON CONFLICT ("tradePostId", "userId", "commodityId") DO UPDATE SET amount = trade_account_storage.amount + 1`,
      [escort.roostPostId, assignment.userId, escort.commodityId],
    );
    escort.arrived = true;
    await this.saveEscort(assignment, escort);
    const fresh = await this.dataSource.getRepository(HuttenDailyAssignment).findOneByOrFail({ id: assignment.id });
    const dealId = await this.roostDeal.open(fresh, mission, escort.commodityId);
    await this.saveEscort(assignment, { ...escort, dealId });
    await this.npcFleet.removePrivateShip(escort.freighterId, assignment.userId);
  }

  /** Der Frachter wurde zerstört: der Auftrag scheitert. */
  async onFreighterDestroyed(shipId: number, privateToUserId: number | null): Promise<void> {
    if (privateToUserId == null) return;
    await this.failIfEscort(privateToUserId, shipId);
  }

  /** Der Spieler greift seinen Frachter gezielt an: der Auftrag scheitert. */
  async onFreighterAttacked(attackerUserId: number, defenderId: number): Promise<void> {
    await this.failIfEscort(attackerUserId, defenderId);
  }

  private async failIfEscort(userId: number, freighterId: number): Promise<void> {
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const rows: Array<{ id: number }> = await repo.query(
      `SELECT id FROM hutten_daily_assignments
       WHERE "userId" = $1 AND status = 'ACCEPTED' AND (params->'escort'->>'freighterId')::int = $2
         AND (params->'escort'->>'arrived') = 'false'
       ORDER BY id DESC LIMIT 1`,
      [userId, freighterId],
    );
    if (!rows[0]) return;
    await this.moduleRef.get(HuttenDailyService, { strict: false }).failAssignment(rows[0].id);
  }

  async cleanup(assignment: HuttenDailyAssignment): Promise<void> {
    const escort = assignment.params.escort;
    if (!escort) return;
    await this.npcFleet.removePrivateShip(escort.freighterId, assignment.userId);
    for (const shipId of escort.pirates.shipIds) await this.npcFleet.removePublicNpcShip(shipId, NpcKey.PIRATES);
    await this.dataSource.transaction(async (manager) => {
      await manager.query(`DELETE FROM spacecraft_wrecks WHERE "ownerUserId" = $1`, [assignment.userId]);
      if (escort.dealId != null)
        await manager.query(`DELETE FROM trade_deals WHERE id = $1 AND "forUserId" = $2`, [escort.dealId, assignment.userId]);
      await deleteWareEverywhere(manager, assignment.userId, escort.commodityId);
    });
    this.logger.log(`Geleitschutz von Spieler ${assignment.userId} aufgeräumt`);
  }
}
