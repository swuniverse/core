import { MigrationInterface, QueryRunner } from 'typeorm';

/** Droid market at the Hutt post (STU `stu_orion_auction`). */
export class AddDroidAuctions20261216100000 implements MigrationInterface {
  name = 'AddDroidAuctions20261216100000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE droid_auctions (
      id serial PRIMARY KEY,
      name varchar(255) NOT NULL,
      rank varchar NOT NULL,
      skills jsonb NOT NULL,
      "wantCommodityId" integer,
      "bidderId" integer REFERENCES users(id),
      amount integer NOT NULL DEFAULT 0,
      "startsAt" timestamptz NOT NULL,
      "endsAt" timestamptz NOT NULL,
      "completedAt" timestamptz,
      CONSTRAINT "CHK_droid_auctions_amount" CHECK (amount >= 0 AND ("bidderId" IS NULL) = (amount = 0)))`);
    await q.query(`CREATE INDEX "IDX_droid_auctions_open" ON droid_auctions ("completedAt", "endsAt")`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE droid_auctions`);
  }
}
