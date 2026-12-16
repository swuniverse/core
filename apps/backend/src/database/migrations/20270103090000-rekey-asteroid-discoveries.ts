import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Die Katalog-Migration hat celestial_class_discoveries.classId der Asteroidenklassen
 * auf die neuen Katalog-IDs umgeschrieben, nicht aber den Schluessel "<classId>:AS"
 * in swuTypeKey. Der Schluessel wird aus der classId neu abgeleitet.
 */
export class RekeyAsteroidDiscoveries20270103090000 implements MigrationInterface {
  name = 'RekeyAsteroidDiscoveries20270103090000';

  async up(runner: QueryRunner): Promise<void> {
    // Neu gescannte Asteroiden haben den richtigen Schluessel schon; die alte Zeile wuerde kollidieren.
    await runner.query(`DELETE FROM "celestial_class_discoveries" old
      USING "celestial_class_discoveries" cur
      WHERE old."swuTypeKey" ~ '^[0-9]+:AS$' AND old."swuTypeKey" <> old."classId" || ':AS'
        AND cur."userId" = old."userId" AND cur."swuTypeKey" = cur."classId" || ':AS'
        AND cur."classId" = old."classId"`);
    await runner.query(`UPDATE "celestial_class_discoveries" SET "swuTypeKey" = "classId" || ':AS'
      WHERE "swuTypeKey" ~ '^[0-9]+:AS$' AND "classId" >= 800000000 AND "swuTypeKey" <> "classId" || ':AS'`);
  }

  async down(): Promise<void> {
    throw new Error('Nicht umkehrbar: alte Schluessel sind nicht mehr bekannt');
  }
}
