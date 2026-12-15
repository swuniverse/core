import { Faction } from '@swuniverse/shared';
import { FactionEntity } from '../../modules/faction/entities/faction.entity';
import { isPlayerFactionKey } from '../../modules/faction/faction.service';
import { connectIntegrationDatabase } from './database';
import { createIntegrationDataSource } from './data-source';

describe('integration database connection', () => {
  it('discovers migrations but no specs, helpers or fixtures', async () => {
    const url = process.env.INTEGRATION_DATABASE_URL;
    if (!url) throw new Error('INTEGRATION_DATABASE_URL missing');
    const source = await createIntegrationDataSource(url).initialize();
    try {
      const names = source.migrations.map(
        (migration) => migration.name ?? migration.constructor.name,
      );
      expect(names).toContain('RepairColonyPopulationStats20260625100000');
      expect(names).toContain('MigrateBonusFieldBuildings20260702100000');
      expect(names).toContain('AddSpacecraftTakeovers20261102090000');
      expect(names.every((name) => /\d{13,14}$/.test(name ?? ''))).toBe(true);
    } finally {
      await source.destroy();
    }
  });

  it('provides both factions before any reset and does not duplicate them on reconnect', async () => {
    const first = await connectIntegrationDatabase();
    let second;
    try {
      const factions = await first
        .getRepository(FactionEntity)
        .find({ order: { key: 'ASC' } });
      // Other suites sharing this database may already have seeded the non-player factions.
      expect(
        factions
          .filter(({ key }) => isPlayerFactionKey(key))
          .map(({ key, name }) => ({ key, name })),
      ).toEqual(
        [
          { key: Faction.GALACTIC_EMPIRE, name: 'Galaktisches Imperium' },
          { key: Faction.REBEL_ALLIANCE, name: 'Rebellenallianz' },
        ].sort((a, b) => a.key.localeCompare(b.key)),
      );
      expect(new Set(factions.map(({ key }) => key)).size).toBe(factions.length);
      second = await connectIntegrationDatabase();
      expect(
        await second
          .getRepository(FactionEntity)
          .find({ order: { key: 'ASC' } }),
      ).toEqual(factions);
    } finally {
      if (second?.isInitialized) await second.destroy();
      await first.destroy();
    }
  });

  it('clears the preceding suite before the standard-plan seed can encounter changed class references', async () => {
    const first = await connectIntegrationDatabase();
    let second;
    try {
      const [before] = await first.query(`SELECT p.id,p.name,c.key FROM admin_ship_buildplans p
        JOIN ship_class_defs c ON c.id=p."shipClassId" ORDER BY p.id LIMIT 1`);
      const [other] = await first.query('SELECT id FROM ship_class_defs WHERE key<>$1 ORDER BY id LIMIT 1',[before.key]);
      await first.query('UPDATE admin_ship_buildplans SET "shipClassId"=$1 WHERE id=$2',[other.id,before.id]);
      second = await connectIntegrationDatabase();
      expect(await second.query(`SELECT p.name,c.key FROM admin_ship_buildplans p
        JOIN ship_class_defs c ON c.id=p."shipClassId" WHERE p.name=$1`,[before.name])).toEqual([{name:before.name,key:before.key}]);
    } finally {
      if (second?.isInitialized) await second.destroy();
      await first.destroy();
    }
  });
});
