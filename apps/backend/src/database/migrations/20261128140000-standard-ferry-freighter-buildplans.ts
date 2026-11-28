import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Standard configurations of ferries and freighters as admin buildplans, so shop (Hutt deal)
 * ships spawn in the same fit as hangar and salvage ships. Hulls missing from the database
 * are skipped; existing buildplan names are kept.
 */
const STANDARD_FITS: Record<string, Array<{ slotId: string; commodityId: number }>> = {
  "REBEL_SHUTTLE_U_WING": [
    {
      "slotId": "fighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "fighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "fighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "fighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "fighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "fighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "fighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "fighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "fighter-weapons-1",
      "commodityId": 10701
    },
    {
      "slotId": "fighter-weapons-2",
      "commodityId": 10801
    }
  ],
  "EMPIRE_SHUTTLE_LAMBDA": [
    {
      "slotId": "fighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "fighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "fighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "fighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "fighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "fighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "fighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "fighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "fighter-weapons-2",
      "commodityId": 10801
    },
    {
      "slotId": "fighter-weapons-1",
      "commodityId": 10731
    }
  ],
  "SALVAGE_SHUTTLE_SHEATHIPEDE": [
    {
      "slotId": "fighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "fighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "fighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "fighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "fighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "fighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "fighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "fighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "fighter-weapons-1",
      "commodityId": 10701
    },
    {
      "slotId": "fighter-weapons-2",
      "commodityId": 10801
    }
  ],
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
      "slotId": "freighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "freighter-weapons-1",
      "commodityId": 10701
    }
  ],
  "NEUTRAL_FREIGHTER_YT1300": [
    {
      "slotId": "freighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "freighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "freighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "freighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "freighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "freighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "freighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "freighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "freighter-weapons-1",
      "commodityId": 10701
    }
  ],
  "NEUTRAL_FREIGHTER_YT3100": [
    {
      "slotId": "freighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "freighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "freighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "freighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "freighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "freighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "freighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "freighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "freighter-weapons-1",
      "commodityId": 10701
    }
  ],
  "REBEL_FREIGHTER_GR75": [
    {
      "slotId": "freighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "freighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "freighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "freighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "freighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "freighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "freighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "freighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "freighter-weapons-1",
      "commodityId": 10701
    }
  ],
  "EMPIRE_FREIGHTER_ETA": [
    {
      "slotId": "freighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "freighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "freighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "freighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "freighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "freighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "freighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "freighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "freighter-weapons-1",
      "commodityId": 10731
    }
  ],
  "REBEL_FREIGHTER_BFF1": [
    {
      "slotId": "freighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "freighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "freighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "freighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "freighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "freighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "freighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "freighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "freighter-weapons-1",
      "commodityId": 10701
    }
  ],
  "EMPIRE_FREIGHTER_MOSE": [
    {
      "slotId": "freighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "freighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "freighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "freighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "freighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "freighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "freighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "freighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "freighter-weapons-1",
      "commodityId": 10731
    }
  ]
};

export class StandardShipBuildplans20261128140000 implements MigrationInterface {
  name = 'StandardShipBuildplans20261128140000';

  async up(runner: QueryRunner): Promise<void> {
    for (const [key, modules] of Object.entries(STANDARD_FITS)) {
      await runner.query(
        `INSERT INTO admin_ship_buildplans ("name", "shipClassId", "moduleSelections")
         SELECT 'Standard ' || "name", "id", $2::jsonb FROM ship_class_defs WHERE "key" = $1
         ON CONFLICT DO NOTHING`,
        [key, JSON.stringify(modules)],
      );
    }
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `DELETE FROM admin_ship_buildplans WHERE "shipClassId" IN (SELECT "id" FROM ship_class_defs WHERE "key" = ANY($1))
         AND "name" LIKE 'Standard %'`,
      [Object.keys(STANDARD_FITS)],
    );
  }
}
