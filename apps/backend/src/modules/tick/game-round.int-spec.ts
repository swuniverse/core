import { DataSource } from 'typeorm';
import { connectIntegrationDatabase, createUser, resetDatabase } from '../../testing/integration/database';
import { createEscapePod } from '../../testing/integration/escape-pods';
import { MessageFolder } from '../messaging/message-folder';
import { SpacecraftKind } from '../spacecraft/entities/spacecraft.entity';
import { GameRoundStats } from './entities/game-round-stats.entity';
import { GameRound } from './entities/game-round.entity';
import { GameTickState } from './entities/game-tick-state.entity';
import { GameRoundService } from './game-round.service';
import { TickService } from './tick.service';

const HOUR = 3_600_000;

describe('game rounds (Postgres)', () => {
  let source: DataSource;
  const rounds = new GameRoundService();

  beforeAll(async () => {
    source = await connectIntegrationDatabase();
  });
  beforeEach(async () => {
    await resetDatabase(source);
    await source.getRepository(GameRound).insert({
      number: 1,
      startedAt: new Date(Date.now() - 3 * HOUR),
      endedAt: null,
    });
  });
  afterAll(async () => source?.destroy());

  function tickService(recordSnapshot: () => Promise<void> = async () => undefined) {
    return new TickService(
      source.getRepository('Colony') as never,
      source.getRepository('ColonyField') as never,
      source.getRepository('Spacecraft') as never,
      source.getRepository('User') as never,
      source.getRepository(GameTickState),
      {} as never,
      {} as never,
      {} as never,
      { processTick: async () => undefined } as never,
      { emitToAll: () => undefined } as never,
      {} as never,
      { recordSnapshot } as never,
      { recordSnapshots: async () => undefined } as never,
      { deleteExpired: async () => undefined } as never,
      undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined,
      undefined,
      rounds,
    );
  }

  const allRounds = () => source.getRepository(GameRound).find({ order: { number: 'ASC' } });
  const tickStatus = async (tickNumber: number) =>
    (await source.getRepository(GameTickState).findOneByOrFail({ tickNumber })).status;
  const nextRound = () => source.transaction((manager) => rounds.startNextRound(manager));

  it('advances once per successful main tick, scheduled or manual', async () => {
    const ticks = tickService();
    await ticks.handleTick(1000);
    const [first, second] = await allRounds();
    expect(first.endedAt).toEqual(second.startedAt);
    expect(second).toMatchObject({ number: 2, endedAt: null });

    await ticks.handleTick(1000);
    expect(await allRounds()).toHaveLength(2);

    await ticks.triggerManualTick();
    expect((await allRounds()).map(({ number, endedAt }) => [number, endedAt === null])).toEqual([
      [1, false],
      [2, false],
      [3, true],
    ]);
  });

  it('keeps the round when the tick fails and advances when it is repeated', async () => {
    let fail = true;
    const ticks = tickService(async () => {
      if (fail) throw new Error('tick failure');
    });
    await expect(ticks.handleTick(1000)).rejects.toThrow('tick failure');
    expect(await allRounds()).toEqual([expect.objectContaining({ number: 1, endedAt: null })]);

    fail = false;
    await ticks.handleTick(1000);
    expect((await allRounds()).map(({ number }) => number)).toEqual([1, 2]);
  });

  it('fails the tick and keeps the round when the round change fails', async () => {
    // Blocks the statistics row of round 2, after round 1 was already ended.
    await source.query(`ALTER TABLE game_round_stats ADD CONSTRAINT block_test CHECK ("roundNumber" <> 2)`);
    try {
      await expect(tickService().handleTick(1000)).rejects.toThrow('block_test');
    } finally {
      await source.query('ALTER TABLE game_round_stats DROP CONSTRAINT block_test');
    }
    expect(await tickStatus(1000)).toBe('FAILED');
    expect(await allRounds()).toEqual([expect.objectContaining({ number: 1, endedAt: null })]);
    expect(await source.getRepository(GameRoundStats).count()).toBe(0);
  });

  it('serializes overlapping round changes', async () => {
    await Promise.all([nextRound(), nextRound()]);
    expect((await allRounds()).map(({ number, endedAt }) => [number, endedAt === null])).toEqual([
      [1, false],
      [2, false],
      [3, true],
    ]);
  });

  it('records the statistics of the new round', async () => {
    const ago = (hours: number) => new Date(Date.now() - hours * HOUR);
    const player = await createUser(source, { lastActiveAt: ago(1) });
    await createUser(source, { lastActiveAt: ago(13 * 24), vacationMode: true, vacationStartedAt: ago(47) });
    await createUser(source, { lastActiveAt: ago(15 * 24), vacationMode: true, vacationStartedAt: ago(49) });
    await createUser(source, { lastActiveAt: null });
    const npc = await createUser(source, { isNpc: true, lastActiveAt: ago(1) });

    const layer = await source.getRepository('Layer').save({ name: 'Kern', width: 5, height: 5 });
    const fieldType = await source.getRepository('GalaxyFieldType').findOneByOrFail({});
    const field = await source
      .getRepository('GalaxyField')
      .save({ layerId: layer.id, cx: 1, cy: 1, fieldTypeId: fieldType.id });
    const system = await source.getRepository('StarSystem').save({
      name: 'Tatoo', cx: 2, cy: 2, layerId: layer.id, systemTypeId: 1, maxX: 5, maxY: 5,
    });
    const systemField = await source
      .getRepository('SystemField')
      .save({ starSystemId: system.id, sx: 2, sy: 2, fieldTypeId: fieldType.id });
    const locations = source.getRepository('SpaceLocation');
    const space = await locations.findOneByOrFail({ galaxyFieldId: field.id });
    const inSystem =
      (await locations.findOneBy({ systemFieldId: systemField.id })) ??
      (await locations.save({ kind: 'SYSTEM_FIELD', systemFieldId: systemField.id }));

    const shipClass = await source
      .getRepository('ShipClassDef')
      .save({ key: 'ROUND', name: 'Jäger', category: 'SHIP', role: 'FIGHTER', crewMin: 1 });
    const ship = (userId: number, kind = SpacecraftKind.SHIP) =>
      source
        .getRepository('Spacecraft')
        .save({ userId, kind, name: 'Schiff', shipClassId: shipClass.id, locationId: space.id });
    const man = async (spacecraftId: number) => {
      const crew = await source.getRepository('Crew').save({ userId: player.id, name: 'Crew' });
      await source.getRepository('CrewAssignment').save({ crewId: crew.id, userId: player.id, spacecraftId });
    };
    await man((await ship(player.id)).id);
    await man((await ship(player.id, SpacecraftKind.STATION)).id);
    await ship(player.id);
    await ship(npc.id);
    await createEscapePod(source, space.id);

    const posts = source.getRepository('HolonetPost');
    await posts.save({ authorId: player.id, title: 'A', body: 'A' });
    await posts.save({ authorId: player.id, title: 'B', body: 'B', deletedAt: new Date() });

    const sign = async (locationId: number, hours: number) => {
      for (let i = 0; i < 2; i += 1)
        await source.getRepository('FlightSignature').save({
          locationId, userId: player.id, spacecraftId: 1, spacecraftName: 'S',
          shipClassId: shipClass.id, shipClassName: 'J', createdAt: ago(hours),
        });
    };
    await sign(space.id, 23);
    await sign(inSystem.id, 23);
    await sign(space.id, 25);

    const message = async (folder: MessageFolder, hoursOld: number) => {
      const saved = await source.getRepository('Message').save({ recipientId: player.id, body: 'Hi', folder });
      await source.query(
        `UPDATE messages SET "createdAt" = now() - make_interval(hours => $2) WHERE id = $1`,
        [saved.id, hoursOld],
      );
    };
    await message(MessageFolder.PERSONAL, 2);
    await message(MessageFolder.PERSONAL, 4);
    await message(MessageFolder.OUTBOX, 2);

    await nextRound();

    expect(await source.getRepository(GameRoundStats).find()).toEqual([
      {
        roundNumber: 2,
        userCount: 4,
        logins24h: 1,
        inactiveCount: 1,
        vacationCount: 1,
        shipCount: 3,
        shipCountManned: 2,
        shipCountNpc: 1,
        holonetPostCount: 1,
        flightSignatures24h: 2,
        flightSignaturesSystem24h: 1,
        newMessageCount: 1,
      },
    ]);
  });
});
