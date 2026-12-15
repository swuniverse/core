import { MigrationInterface, QueryRunner } from 'typeorm';
import { loadFrozenGameData } from './support/frozen-game-data';

export class FabricationGameData20261222090000 implements MigrationInterface {
  name = 'FabricationGameData1797930000000';
  async up(runner: QueryRunner): Promise<void> {
    const data = loadFrozenGameData('fabrication');
    await runner.query(`
      CREATE TABLE module_defs (
        name text PRIMARY KEY, description text NOT NULL, category text NOT NULL,
        "maxLevel" int NOT NULL, "public" jsonb NOT NULL, secret jsonb NOT NULL,
        costs jsonb NOT NULL, research jsonb, "fileKey" text NOT NULL, "sortOrder" int NOT NULL
      );
      CREATE TABLE fabrication_items (
        "itemKey" text PRIMARY KEY, "queueType" text NOT NULL CHECK ("queueType" IN ('MODULE','TORPEDO')),
        "displayName" text NOT NULL, "outputCommodityId" int NOT NULL, "outputAmount" int NOT NULL,
        "buildingFunctionIds" int[] NOT NULL, "durationSeconds" int NOT NULL,
        "moduleType" text REFERENCES module_defs(name), options jsonb NOT NULL, "sortOrder" int NOT NULL
      );
      CREATE TABLE fabrication_item_costs (
        "itemKey" text REFERENCES fabrication_items("itemKey") ON DELETE CASCADE,
        position int NOT NULL, "commodityId" int NOT NULL, amount int NOT NULL,
        PRIMARY KEY ("itemKey", position)
      );
      CREATE TABLE module_stats (
        "outputCommodityId" int PRIMARY KEY, "stuModuleId" int NOT NULL, "stuName" text NOT NULL,
        level int NOT NULL, "upgradeFactor" int NOT NULL, "downgradeFactor" int NOT NULL,
        crew int NOT NULL, type int NOT NULL, "energyCost" int NOT NULL, "defaultFactor" int NOT NULL,
        "factionId" int, "systemType" int, "npcCommodity" boolean, bound boolean, source text,
        "sortOrder" int NOT NULL
      )
    `);
    await data.import(runner);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE fabrication_item_costs, fabrication_items, module_stats, module_defs');
  }
}
