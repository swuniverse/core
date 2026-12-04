import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * sh-AUD-09b follow-up: runtimeSystems.SHIELDS/EPS carried an unread copy of
 * spacecraft.shields/energy that went stale after combat. The columns are the only source.
 */
export class DropShieldEpsRuntimeMirror1796385600000 implements MigrationInterface {
  name = 'DropShieldEpsRuntimeMirror1796385600000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `UPDATE "spacecraft"
          SET "runtimeSystems" = "runtimeSystems"
            #- '{SHIELDS,current}' #- '{SHIELDS,max}'
            #- '{EPS,current}' #- '{EPS,max}'
        WHERE "runtimeSystems" #> '{SHIELDS,current}' IS NOT NULL
           OR "runtimeSystems" #> '{SHIELDS,max}' IS NOT NULL
           OR "runtimeSystems" #> '{EPS,current}' IS NOT NULL
           OR "runtimeSystems" #> '{EPS,max}' IS NOT NULL`,
    );
  }

  async down(): Promise<void> {
    // Nothing to restore: the mirror was never read and is rebuilt from no source.
  }
}
