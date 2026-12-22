import type { MigrationInterface, QueryRunner } from 'typeorm';

export class MultiAccount20270109090000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
 CREATE TABLE ma_config (id boolean PRIMARY KEY CHECK(id), enabled boolean NOT NULL DEFAULT false,
 devices boolean NOT NULL DEFAULT true, economy boolean NOT NULL DEFAULT true,
 days int NOT NULL DEFAULT 30, seconds int NOT NULL DEFAULT 120, switches int NOT NULL DEFAULT 5,
 alert int NOT NULL DEFAULT 40, critical int NOT NULL DEFAULT 80);
 INSERT INTO ma_config(id) VALUES(true);
 CREATE TABLE ma_access (id bigserial PRIMARY KEY, player int NOT NULL REFERENCES users ON DELETE CASCADE,
 round int, kind text NOT NULL, browser text, network text, at timestamptz NOT NULL DEFAULT now());
 CREATE INDEX ma_player ON ma_access(player,at);
 CREATE INDEX ma_access_time ON ma_access(at);
 CREATE INDEX ma_browser ON ma_access(browser,at);
 CREATE INDEX ma_network ON ma_access(network,player);
 CREATE TABLE ma_flow (sender int NOT NULL REFERENCES users ON DELETE CASCADE, recipient int NOT NULL REFERENCES users ON DELETE CASCADE,
 kind text NOT NULL, commodity int NOT NULL, amount int NOT NULL, at timestamptz NOT NULL DEFAULT now());
 CREATE INDEX ma_flow_pair ON ma_flow(least(sender,recipient),greatest(sender,recipient),at);
 CREATE INDEX ma_flow_time ON ma_flow(at);
 CREATE TABLE ma_review (a int REFERENCES users ON DELETE CASCADE,b int REFERENCES users ON DELETE CASCADE,
 status text NOT NULL DEFAULT 'Offen', household text NOT NULL DEFAULT 'Kein', PRIMARY KEY(a,b), CHECK(a<b));
 CREATE TABLE ma_log (id bigserial PRIMARY KEY, a int REFERENCES users ON DELETE CASCADE,b int REFERENCES users ON DELETE CASCADE,
 actor int REFERENCES users ON DELETE SET NULL, action text NOT NULL, note text NOT NULL, at timestamptz NOT NULL DEFAULT now());
 CREATE INDEX ma_log_pair ON ma_log(a,b,at);
 `);
  }
  async down(q: QueryRunner) {
    await q.query(
      'DROP TABLE ma_log, ma_review, ma_flow, ma_access, ma_config',
    );
  }
}
