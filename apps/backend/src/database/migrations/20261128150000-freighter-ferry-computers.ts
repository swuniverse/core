import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Hawk, Zeta and Maxillipede standard buildplans get the computer (without it the weapon
 * cannot be used). Updates plans already created by StandardShipBuildplans20261128140000
 * and is harmless when they do not exist.
 */
const FITS: Record<string, Array<{ slotId: string; commodityId: number }>> = {
  "REBEL_FREIGHTER_HAWK": [
    {
      "slotId": "freighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "freighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "freighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "freighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "freighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "freighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "freighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "freighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "freighter-weapons-1",
      "commodityId": 10701
    }
  ],
  "EMPIRE_FREIGHTER_ZETA": [
    {
      "slotId": "freighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "freighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "freighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "freighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "freighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "freighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "freighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "freighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "freighter-weapons-1",
      "commodityId": 10731
    }
  ],
  "SALVAGE_FREIGHTER_MAXILLIPEDE": [
    {
      "slotId": "freighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "freighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "freighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "freighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "freighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "freighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "freighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "freighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "freighter-weapons-1",
      "commodityId": 10701
    }
  ]
};

export class FreighterFerryComputers20261128150000 implements MigrationInterface {
  name = 'FreighterFerryComputers20261128150000';

  async up(runner: QueryRunner): Promise<void> {
    for (const [key, modules] of Object.entries(FITS)) {
      await runner.query(
        `UPDATE admin_ship_buildplans p SET "moduleSelections" = $2::jsonb
           FROM ship_class_defs c
          WHERE c."id" = p."shipClassId" AND c."key" = $1 AND p."name" = 'Standard ' || c."name"`,
        [key, JSON.stringify(modules)],
      );
    }
  }

  async down(): Promise<void> {
    // The computer-less fit was a defect; nothing to restore.
  }
}
