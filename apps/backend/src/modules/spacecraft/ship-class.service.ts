import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { resolveShipClassFactions } from '../game-data/ship-building-sync';
import { GameDataService } from '../game-data/game-data.service';

@Injectable()
export class ShipClassService {
  private readonly logger = new Logger(ShipClassService.name);

  constructor(
    @InjectRepository(ShipClassDef)
    private readonly shipClassRepo: Repository<ShipClassDef>,
    _gameData?: GameDataService,
  ) {}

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

  /**
   * Ship classes live in the database (sh-AUD-02c); the start only reconciles derived state. `factionId` follows
   * `factionKey` once FactionService has created the faction (a fresh database migrates before that).
   */
  async seedDefaults(): Promise<void> {
    await resolveShipClassFactions(this.shipClassRepo.manager);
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
