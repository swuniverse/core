import type { MigrationInterface, QueryRunner } from 'typeorm';

const TIE_HULLS = [800000287, 800000291, 800000292];

/** TIEs have no hyperdrive: their hulls travel as freight. They stay with their owner, like before. */
export class TransportableTieHulls1800691200000 implements MigrationInterface {
  name = 'TransportableTieHulls1800691200000';

  async up(q: QueryRunner): Promise<void> {
    await this.set(q, true);
  }

  async down(q: QueryRunner): Promise<void> {
    await this.set(q, false);
  }

  private async set(q: QueryRunner, value: boolean): Promise<void> {
    await q.query(`UPDATE commodity_defs SET "isBeamable" = $1, visible = $1, bound = $1 WHERE id = ANY($2)`, [value, TIE_HULLS]);
  }
}
