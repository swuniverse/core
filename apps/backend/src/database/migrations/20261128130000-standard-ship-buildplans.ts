import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Standard configurations of fighters and corvettes as admin buildplans, so shop (Hutt deal)
 * ships spawn in the same fit as hangar and salvage ships. Hulls missing from the database
 * are skipped; existing buildplan names are kept.
 */
const STANDARD_FITS: Record<string, Array<{ slotId: string; commodityId: number }>> = {
  "REBEL_FIGHTER_X_WING": [
    {
      "slotId": "fighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "fighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "fighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "fighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "fighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "fighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "fighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "fighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "fighter-weapons-1",
      "commodityId": 11701
    },
    {
      "slotId": "fighter-weapons-2",
      "commodityId": 10801
    }
  ],
  "REBEL_FIGHTER_Y_WING": [
    {
      "slotId": "fighter-hull-1",
      "commodityId": 11101
    },
    {
      "slotId": "fighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "fighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "fighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "fighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "fighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "fighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "fighter-special-1",
      "commodityId": 10301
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
  "REBEL_FIGHTER_B_WING": [
    {
      "slotId": "fighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "fighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "fighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "fighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "fighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "fighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "fighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "fighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "fighter-weapons-1",
      "commodityId": 11701
    },
    {
      "slotId": "fighter-weapons-2",
      "commodityId": 10801
    }
  ],
  "REBEL_CORVETTE_DEFENDER": [
    {
      "slotId": "corvette-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "corvette-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "corvette-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "corvette-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "corvette-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "corvette-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "corvette-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "corvette-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "corvette-weapons-1",
      "commodityId": 11701
    },
    {
      "slotId": "corvette-weapons-2",
      "commodityId": 10801
    }
  ],
  "REBEL_CORVETTE_HAMMERHEAD": [
    {
      "slotId": "corvette-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "corvette-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "corvette-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "corvette-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "corvette-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "corvette-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "corvette-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "corvette-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "corvette-weapons-1",
      "commodityId": 10701
    },
    {
      "slotId": "corvette-weapons-2",
      "commodityId": 10801
    }
  ],
  "REBEL_CORVETTE_BRAHATOK": [
    {
      "slotId": "corvette-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "corvette-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "corvette-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "corvette-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "corvette-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "corvette-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "corvette-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "corvette-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "corvette-weapons-1",
      "commodityId": 10701
    },
    {
      "slotId": "corvette-weapons-2",
      "commodityId": 10801
    }
  ],
  "EMPIRE_FIGHTER_TIE_LN": [
    {
      "slotId": "fighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "fighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "fighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "fighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "fighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "fighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "fighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "fighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "fighter-weapons-1",
      "commodityId": 11731
    },
    {
      "slotId": "fighter-weapons-2",
      "commodityId": 10801
    }
  ],
  "EMPIRE_FIGHTER_TIE_INTERCEPTOR": [
    {
      "slotId": "fighter-hull-1",
      "commodityId": 11101
    },
    {
      "slotId": "fighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "fighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "fighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "fighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "fighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "fighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "fighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "fighter-weapons-1",
      "commodityId": 10731
    },
    {
      "slotId": "fighter-weapons-2",
      "commodityId": 10801
    }
  ],
  "EMPIRE_FIGHTER_TIE_SA": [
    {
      "slotId": "fighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "fighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "fighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "fighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "fighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "fighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "fighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "fighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "fighter-weapons-1",
      "commodityId": 10731
    },
    {
      "slotId": "fighter-weapons-2",
      "commodityId": 10801
    }
  ],
  "EMPIRE_CORVETTE_RENDILI": [
    {
      "slotId": "corvette-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "corvette-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "corvette-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "corvette-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "corvette-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "corvette-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "corvette-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "corvette-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "corvette-weapons-1",
      "commodityId": 10731
    },
    {
      "slotId": "corvette-weapons-2",
      "commodityId": 10801
    }
  ],
  "EMPIRE_CORVETTE_RAIDER": [
    {
      "slotId": "corvette-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "corvette-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "corvette-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "corvette-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "corvette-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "corvette-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "corvette-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "corvette-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "corvette-weapons-1",
      "commodityId": 11731
    },
    {
      "slotId": "corvette-weapons-2",
      "commodityId": 10801
    }
  ],
  "EMPIRE_CORVETTE_LISTENER": [
    {
      "slotId": "corvette-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "corvette-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "corvette-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "corvette-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "corvette-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "corvette-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "corvette-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "corvette-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "corvette-weapons-1",
      "commodityId": 10731
    },
    {
      "slotId": "corvette-weapons-2",
      "commodityId": 10801
    }
  ],
  "SALVAGE_FIGHTER_N1": [
    {
      "slotId": "fighter-hull-1",
      "commodityId": 10102
    },
    {
      "slotId": "fighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "fighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "fighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "fighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "fighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "fighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "fighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "fighter-weapons-1",
      "commodityId": 11702
    },
    {
      "slotId": "fighter-weapons-2",
      "commodityId": 10801
    }
  ],
  "SALVAGE_FIGHTER_ARC_170": [
    {
      "slotId": "fighter-hull-1",
      "commodityId": 10102
    },
    {
      "slotId": "fighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "fighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "fighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "fighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "fighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "fighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "fighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "fighter-weapons-1",
      "commodityId": 11701
    },
    {
      "slotId": "fighter-weapons-2",
      "commodityId": 10801
    }
  ],
  "SALVAGE_FIGHTER_ETA_2": [
    {
      "slotId": "fighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "fighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "fighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "fighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "fighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "fighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "fighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "fighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "fighter-weapons-1",
      "commodityId": 11731
    },
    {
      "slotId": "fighter-weapons-2",
      "commodityId": 10801
    }
  ],
  "SALVAGE_FIGHTER_DELTA_7": [
    {
      "slotId": "fighter-hull-1",
      "commodityId": 11101
    },
    {
      "slotId": "fighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "fighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "fighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "fighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "fighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "fighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "fighter-special-1",
      "commodityId": 10301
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
  "SALVAGE_FIGHTER_VULTURE_DROID": [
    {
      "slotId": "fighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "fighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "fighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "fighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "fighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "fighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "fighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "fighter-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "fighter-weapons-1",
      "commodityId": 11701
    },
    {
      "slotId": "fighter-weapons-2",
      "commodityId": 10801
    }
  ],
  "SALVAGE_FIGHTER_VULTURE_B_DROID": [
    {
      "slotId": "fighter-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "fighter-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "fighter-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "fighter-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "fighter-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "fighter-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "fighter-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "fighter-special-1",
      "commodityId": 10301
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
  "SALVAGE_CORVETTE_C70_CHARGER": [
    {
      "slotId": "corvette-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "corvette-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "corvette-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "corvette-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "corvette-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "corvette-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "corvette-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "corvette-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "corvette-weapons-1",
      "commodityId": 11701
    },
    {
      "slotId": "corvette-weapons-2",
      "commodityId": 10801
    }
  ],
  "SALVAGE_CORVETTE_LAAT_I": [
    {
      "slotId": "corvette-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "corvette-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "corvette-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "corvette-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "corvette-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "corvette-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "corvette-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "corvette-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "corvette-weapons-1",
      "commodityId": 10701
    },
    {
      "slotId": "corvette-weapons-2",
      "commodityId": 10801
    }
  ],
  "SALVAGE_CORVETTE_ST_70": [
    {
      "slotId": "corvette-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "corvette-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "corvette-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "corvette-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "corvette-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "corvette-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "corvette-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "corvette-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "corvette-weapons-1",
      "commodityId": 11701
    },
    {
      "slotId": "corvette-weapons-2",
      "commodityId": 10801
    }
  ],
  "SALVAGE_CORVETTE_C9979": [
    {
      "slotId": "corvette-hull-1",
      "commodityId": 10101
    },
    {
      "slotId": "corvette-shields-1",
      "commodityId": 10201
    },
    {
      "slotId": "corvette-computer-1",
      "commodityId": 11901
    },
    {
      "slotId": "corvette-sublight-engine-1",
      "commodityId": 10401
    },
    {
      "slotId": "corvette-sensors-1",
      "commodityId": 10601
    },
    {
      "slotId": "corvette-hyperdrive-1",
      "commodityId": 10901
    },
    {
      "slotId": "corvette-reactor-core-1",
      "commodityId": 10501
    },
    {
      "slotId": "corvette-special-1",
      "commodityId": 10301
    },
    {
      "slotId": "corvette-weapons-1",
      "commodityId": 11701
    },
    {
      "slotId": "corvette-weapons-2",
      "commodityId": 10801
    }
  ]
};

export class StandardShipBuildplans20261128130000 implements MigrationInterface {
  name = 'StandardShipBuildplans20261128130000';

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
