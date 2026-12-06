import 'reflect-metadata';
import { DataSource } from 'typeorm';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from '../../testing/integration/database';
import { Crew, CrewType } from '../../modules/colony/entities/crew.entity';
import { GalaxyField } from '../../modules/starmap/entities/galaxy-field.entity';
import { GalaxyFieldType } from '../../modules/starmap/entities/galaxy-field-type.entity';
import { Layer } from '../../modules/starmap/entities/layer.entity';
import { SpaceLocation } from '../../modules/starmap/entities/space-location.entity';
import { EscapePodSpacecraft1796637600000 } from '../migrations/20261207100000-escape-pod-spacecraft';

/** STU `LaunchEscapePods`: pods are spacecraft of "Niemand"; the old escape_pods rows become such spacecraft. */
describe('escape pod spacecraft migration (PostgreSQL)', () => {
  let source: DataSource;
  const migration = new EscapePodSpacecraft1796637600000();
  const run = async (direction: 'up' | 'down') => {
    const runner = source.createQueryRunner();
    try {
      await migration[direction](runner);
    } finally {
      await runner.release();
    }
  };

  beforeAll(async () => {
    source = await connectIntegrationDatabase();
  });
  beforeEach(async () => {
    await resetDatabase(source);
  });
  afterAll(async () => {
    await source?.destroy();
  });

  async function location() {
    const layer = await source.getRepository(Layer).save({ name: 'Kern', width: 5, height: 5, isHidden: false });
    const fieldTypeId = (await source.getRepository(GalaxyFieldType).findOneByOrFail({})).id;
    const field = await source.getRepository(GalaxyField).save({ layerId: layer.id, cx: 2, cy: 3, fieldTypeId });
    return (await source.getRepository(SpaceLocation).findOneByOrFail({ galaxyFieldId: field.id })).id;
  }

  it('turns old pods into pod spacecraft of Niemand and back', async () => {
    const owner = await createUser(source, { username: 'kapitaen' });
    const player = await createUser(source, { username: 'Niemand' });
    const locationId = await location();
    await run('down');
    try {
      const [{ id: podId }] = await source.query(
        `INSERT INTO escape_pods ("locationId", "originSpacecraftId", "originShipName", "originShipClassId", "originFaction", "presentationKey", "launchReason")
         VALUES ($1, 42, 'Tantive', 1, 'GALACTIC_EMPIRE', 'IMPERIAL_ESCAPE_PODS', 'COMBAT_DESTRUCTION') RETURNING id`,
        [locationId],
      );
      for (const name of ['A', 'B']) {
        const crew = await source.getRepository(Crew).save({ userId: owner.id, name, type: CrewType.CREWMAN });
        await source.query(
          `INSERT INTO crew_assignments ("crewId", "userId", "escapePodId") VALUES ($1, $2, $3)`,
          [crew.id, owner.id, podId],
        );
      }
    } finally {
      await run('up');
    }

    const [pod] = await source.query(
      `SELECT s.*, c.key AS "classKey", u."npcKey", u.username, u."displayName" FROM spacecraft s
         JOIN ship_class_defs c ON c.id = s."shipClassId" JOIN users u ON u.id = s."userId"`,
    );
    expect(pod).toMatchObject({
      name: 'Rettungskapseln von (42)',
      classKey: 'IMPERIAL_ESCAPE_PODS',
      npcKey: 'NOONE',
      username: '~0',
      displayName: 'Niemand',
      locationId,
      hull: 1,
      hullMax: 1,
      crew: 2,
    });
    expect(pod.userId).not.toBe(player.id);
    const crew = await source.query(`SELECT "spacecraftId", "userId" FROM crew_assignments`);
    expect(crew).toEqual([
      { spacecraftId: pod.id, userId: owner.id },
      { spacecraftId: pod.id, userId: owner.id },
    ]);
    expect(await source.query(`SELECT to_regclass('escape_pods') AS t`)).toEqual([{ t: null }]);

    await run('down');
    try {
      expect(await source.query(`SELECT count(*)::int AS n FROM spacecraft`)).toEqual([{ n: 0 }]);
      expect(await source.query(`SELECT "locationId", "presentationKey" FROM escape_pods`)).toEqual([
        { locationId, presentationKey: 'IMPERIAL_ESCAPE_PODS' },
      ]);
      expect(await source.query(`SELECT count(*)::int AS n FROM crew_assignments WHERE "escapePodId" IS NOT NULL`)).toEqual([{ n: 2 }]);
    } finally {
      await run('up');
    }
  });
});
