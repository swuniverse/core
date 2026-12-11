import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { FactionEntity } from '../faction/entities/faction.entity';
import { GameDataService } from '../game-data/game-data.service';
import { ANOMALY_MASS_BY_CLASS } from './anomaly-mass';
import { seedCrewSpeciesCatalog } from '../../database/crew-species-catalog';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { createDroidCrew } from './droid-crew';
import { Spacecraft, SpacecraftStatus } from './entities/spacecraft.entity';

@Injectable()
export class ShipClassService {
  private readonly logger = new Logger(ShipClassService.name);

  constructor(
    @InjectRepository(ShipClassDef)
    private readonly shipClassRepo: Repository<ShipClassDef>,
    @InjectRepository(FactionEntity)
    private readonly factionRepo: Repository<FactionEntity>,
    private readonly gameData: GameDataService,
  ) {}

  /**
   * Ship classes whose key changed. The deploy starts the new backend before the
   * migration container runs, so the rename must also happen here, ahead of the upsert:
   * otherwise the seeder creates the new key as a second row and existing ships stay behind.
   */
  private static readonly LEGACY_KEYS: Array<[string, string]> = [
    ['REBEL_FREIGHTER_YT', 'REBEL_FREIGHTER_HAWK'],
    ['EMPIRE_FREIGHTER_GOZANTI', 'EMPIRE_FREIGHTER_ZETA'],
    ['EMPIRE_FREIGHTER_IMPERIAL', 'EMPIRE_FREIGHTER_ETA'],
    ['EMPIRE_FREIGHTER_HEAVY', 'EMPIRE_FREIGHTER_MOSE'],
    // Corvette/frigate line-up (STU class names retired): the 410 hulls are corvettes,
    // the 910 hulls frigates. Renaming keeps ids, so existing ships follow.
    ['REBEL_ESCORT_HAMMERHEAD', 'REBEL_CORVETTE_HAMMERHEAD'],
    ['REBEL_FRIGATE_PELTA', 'REBEL_CORVETTE_DEFENDER'],
    ['REBEL_SCOUT_HWK_290', 'REBEL_CORVETTE_BRAHATOK'],
    ['REBEL_CORVETTE_CR90', 'REBEL_FRIGATE_CR90'],
    ['REBEL_CRUISER_NEBULON_B', 'REBEL_FRIGATE_NEBULON_B'],
    ['EMPIRE_SCOUT_RAIDER', 'EMPIRE_CORVETTE_LISTENER'],
    // Fighter line-up: A-Wing becomes the Y-Wing, the LAAT slot becomes the B-Wing.
    ['REBEL_FIGHTER_A_WING', 'REBEL_FIGHTER_Y_WING'],
    ['REBEL_SHUTTLE_LAAT', 'REBEL_FIGHTER_B_WING'],
    // Destroyer line-up: the light cruisers carry their real names.
    ['REBEL_DESTROYER_DREADNOUGHT', 'REBEL_DESTROYER_MC40A'],
    ['EMPIRE_DESTROYER_PRAETOR', 'EMPIRE_DESTROYER_ARQUITENS'],
    ['EMPIRE_DESTROYER_INTERDICTOR', 'EMPIRE_DESTROYER_ARRESTOR'],
  ];

  /**
   * `currentKeys`: the classes of the game data. An old key that is a class again (for example Lancer after the
   * corvette line-up) is never renamed or deleted: the rename would swap two classes at every start.
   */
  private async renameLegacyKeys(currentKeys: ReadonlySet<string> = new Set()): Promise<void> {
    for (const [oldKey, newKey] of ShipClassService.LEGACY_KEYS) {
      if (currentKeys.has(oldKey)) continue;
      const legacy = await this.shipClassRepo.findOne({ where: { key: oldKey } });
      if (!legacy) continue;
      const fresh = await this.shipClassRepo.findOne({ where: { key: newKey } });
      if (fresh) {
        try {
          // A row created by an earlier seed run has no references yet.
          await this.shipClassRepo.delete({ id: fresh.id });
        } catch {
          continue;
        }
      }
      await this.shipClassRepo.update({ id: legacy.id }, { key: newKey });
    }
  }

  /**
   * The deploy starts the new backend before the migrations run, so the seeder creates the columns it writes
   * itself (the migration of the same name is idempotent) before it touches the class table.
   */
  private async ensureModelColumns(): Promise<void> {
    const manager = this.shipClassRepo.manager;
    await manager.query(`ALTER TABLE "ship_class_defs" ADD COLUMN IF NOT EXISTS "buildMode" character varying(16) NOT NULL DEFAULT 'MODULE'`);
    await manager.query(`ALTER TABLE "ship_class_defs" ADD COLUMN IF NOT EXISTS "sizeClass" integer NOT NULL DEFAULT 1`);
  }

  /**
   * Hull classes have a fixed hull: every ship of such a class, however it was built, gets the class hull value as its
   * maximum, and its current hull never exceeds it. Runs after every seeding, so it also corrects ships built with modules.
   */
  private async pullHullClassShipsToClassHull(): Promise<void> {
    await this.shipClassRepo.manager.query(
      `UPDATE "spacecraft" s
          SET "hullMax" = c."hullBase", "hull" = LEAST(s."hull", c."hullBase")
         FROM "ship_class_defs" c
        WHERE c."id" = s."shipClassId" AND c."buildMode" = 'HULL' AND s."kind" = 'SHIP' AND s."hullMax" <> c."hullBase"`,
    );
  }

  /**
   * Droid ships follow the crew of their class on every start. Whoever lacks crew because the class needs more
   * now gets the difference as droids, once: afterwards requirement and class agree.
   */
  private async manDroidShips(): Promise<void> {
    const { manager } = this.shipClassRepo;
    const outdated: Array<{ id: number }> = await manager.query(
      `SELECT s."id" FROM "spacecraft" s JOIN "ship_class_defs" c ON c."id" = s."shipClassId"
        WHERE c."buildMode" = 'DROID' AND s."kind" = 'SHIP' AND s."crewRequired" <> c."crewMin" ORDER BY s."id"`,
    );
    // The backend starts before the migration that adds the droid species.
    if (outdated.length) await seedCrewSpeciesCatalog(manager);
    for (const { id } of outdated) {
      await manager.transaction(async (tx) => {
        const ship = await tx.findOneOrFail(Spacecraft, { where: { id }, lock: { mode: 'pessimistic_write' } });
        const hull = await tx.findOneByOrFail(ShipClassDef, { id: ship.shipClassId });
        if (ship.crewRequired === hull.crewMin) return;
        ship.crewRequired = hull.crewMin;
        ship.crewMax = Math.max(ship.crewMax, hull.crewMax);
        await tx.save(Spacecraft, ship);
        if (ship.status === SpacecraftStatus.DESTROYED) return;
        const aboard = await tx.countBy(CrewAssignment, { spacecraftId: id });
        await createDroidCrew(tx, this.gameData, ship.userId, hull.crewMin - aboard, { spacecraftId: id });
      });
    }
    if (outdated.length) this.logger.log(`${outdated.length} Droidenschiffe an den Crewbedarf ihrer Klasse angepasst`);
  }

  /**
   * Rows that point at a ship class that does not exist (there is no foreign key): such a ship has no name and no
   * graphic. Every table with a `shipClassId` is checked; the result lists table, class id and number of rows.
   */
  async findOrphanClassReferences(): Promise<Array<{ table: string; shipClassId: number; count: number }>> {
    const manager = this.shipClassRepo.manager;
    const tables: Array<{ table_name: string }> = await manager.query(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE column_name = 'shipClassId' AND table_schema = current_schema()`,
    );
    const orphans: Array<{ table: string; shipClassId: number; count: number }> = [];
    for (const { table_name: table } of tables) {
      const rows: Array<{ shipClassId: number; count: string }> = await manager.query(
        `SELECT "shipClassId", COUNT(*) AS count FROM "${table}" WHERE "shipClassId" IS NOT NULL AND "shipClassId" NOT IN (SELECT "id" FROM "ship_class_defs") GROUP BY "shipClassId"`,
      );
      for (const row of rows) orphans.push({ table, shipClassId: row.shipClassId, count: Number(row.count) });
    }
    return orphans;
  }

  private async reportOrphanClassReferences(): Promise<void> {
    const orphans = await this.findOrphanClassReferences();
    for (const { table, shipClassId, count } of orphans) {
      this.logger.error(`${count} Eintrag/Einträge in ${table} verweisen auf die fehlende Schiffsklasse ${shipClassId}`);
    }
  }

  async seedDefaults(): Promise<void> {
    await this.ensureModelColumns();
    const yamlDefs = this.gameData.getShipClassDefs();
    await this.renameLegacyKeys(new Set(yamlDefs.map((def) => def.key)));
    const factions = await this.factionRepo.find();
    const factionMap = new Map(factions.map((f) => [f.key, f.id]));

    for (const [key, anomalyMass] of Object.entries(ANOMALY_MASS_BY_CLASS)) {
      await this.shipClassRepo.update({ key }, { anomalyMass });
    }
    const activeKeys = yamlDefs.map((def) => def.key);
    if (activeKeys.length > 0) {
      await this.shipClassRepo.update(
        { key: Not(In(activeKeys)) },
        { isNpc: true, starterAllowed: false },
      );
    }
    for (const def of yamlDefs) {
      const definition = {
        key: def.key,
        name: def.name,
        category: def.category,
        role: def.role,
        buildMode: def.buildMode ?? 'MODULE',
        sizeClass: def.sizeClass ?? 1,
        factionId: def.factionKey ? (factionMap.get(def.factionKey) ?? null) : null,
        unlockTechId: def.unlockTechId,
        buildTimeTicks: def.buildTimeTicks,
        anomalyMass: ANOMALY_MASS_BY_CLASS[def.key] ?? null,
        cargoCapacity: def.cargoCapacity,
        crewMin: def.crewMin,
        crewMax: def.crewMax,
        hullBase: def.hullBase,
        shieldBase: def.shieldBase,
        epsBase: def.epsBase,
        batteryBase: def.batteryBase,
        reactorBase: def.reactorBase,
        warpdriveBase: def.warpdriveBase,
        evadeBase: def.evadeBase,
        hitChanceBase: def.hitChanceBase,
        sensorRangeBase: def.sensorRangeBase,
        torpedoStorageBase: def.torpedoStorageBase,
        flightEnergyCost: def.flightEnergyCost,
        prestige: def.prestige,
        shuttleSlots: def.shuttleSlots ?? 0,
        starterAllowed: def.starterAllowed,
        isNpc: def.isNpc,
        isColonizer: def.isColonizer ?? false,
        colonizerTier: def.colonizerTier ?? null,
        colonizationBuildingId: def.colonizationBuildingId ?? null,
      };

      const existing = await this.shipClassRepo.findOne({
        where: { key: definition.key },
      });

      if (existing) {
        const crewMaxDelta = definition.crewMax - existing.crewMax;
        if (crewMaxDelta !== 0) {
          // Existing hulls follow a changed crew limit (passenger seats, jump seats) but never drop below their crew.
          await this.shipClassRepo.manager.query(
            `UPDATE "spacecraft" SET "crewMax" = GREATEST("crew", "crewRequired", "crewMax" + $2) WHERE "shipClassId" = $1`,
            [existing.id, crewMaxDelta],
          );
        }
        Object.assign(existing, definition);
        await this.shipClassRepo.save(existing);
      } else {
        await this.shipClassRepo.save(this.shipClassRepo.create(definition));
      }
    }
    await this.pullHullClassShipsToClassHull();
    await this.manDroidShips();
    await this.reportOrphanClassReferences();
  }


  findAll(): Promise<ShipClassDef[]> {
    return this.shipClassRepo.find({
      where: { isNpc: false },
      order: { id: 'ASC' },
    });
  }

  findById(id: number): Promise<ShipClassDef | null> {
    return this.shipClassRepo.findOneBy({ id });
  }
}
