import { MessageTargetKind } from '@swuniverse/shared';
import { DataSource } from 'typeorm';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from '../../testing/integration/database';
import { ShipColonyContextService } from './ship-colony-context.service';
import { TransferService } from './transfer.service';
import { CrewTransferService } from './crew-transfer.service';

/** col-AUD-11c: colony-initiated beaming with foreign ships in its orbit. */
describe('colony beaming with foreign orbit ships (PostgreSQL)', () => {
  let source: DataSource;
  beforeAll(async () => {
    source = await connectIntegrationDatabase();
  });
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => source?.destroy());

  const COMMODITY = 800000338;

  async function setup({
    shields = false,
    cloak = false,
    friend = false,
  } = {}) {
    const colonist = await createUser(source);
    const captain = await createUser(source);
    const layer = await source
      .getRepository('Layer')
      .save({ name: 'Beam', width: 10, height: 10 });
    const system = await source.getRepository('StarSystem').save({
      name: 'Bespin',
      cx: 1,
      cy: 1,
      layerId: layer.id,
      systemTypeId: 1,
    });
    const fieldTypeId = (
      await source.getRepository('GalaxyFieldType').findOneByOrFail({})
    ).id;
    const systemField = await source
      .getRepository('SystemField')
      .save({ starSystemId: system.id, sx: 2, sy: 3, fieldTypeId });
    const location = await source
      .getRepository('SpaceLocation')
      .findOneByOrFail({ systemFieldId: systemField.id });
    const colony = await source.getRepository('Colony').save({
      name: 'Wolkenstadt',
      userId: colonist.id,
      starSystemId: system.id,
      systemFieldId: systemField.id,
      posX: 2,
      posY: 3,
      colonyClassId: 800800001,
    });
    await source
      .getRepository('ColonyChangeable')
      .save({ colonyId: colony.id, isBlockaded: false, energy: 50 });
    await source
      .getRepository('ColonyStorage')
      .save({ colonyId: colony.id, commodityId: COMMODITY, amount: 40 });
    const shipClass = await source.getRepository('ShipClassDef').save({
      key: 'BEAM_FREIGHTER',
      name: 'Frachter',
      category: 'SHIP',
      role: 'SHIP',
    });
    const ship = await source.getRepository('Spacecraft').save({
      name: 'Rasender Falke',
      userId: captain.id,
      shipClassId: shipClass.id,
      locationId: location.id,
      cargoMax: 100,
      runtimeSystems: {
        SHIELDS: { active: shields },
        CLOAK: { active: cloak },
      },
    });
    await source
      .getRepository('CargoItem')
      .save({ spacecraftId: ship.id, commodityId: COMMODITY, amount: 5 });

    const gameData = {
      getCommodity: () => ({ name: 'Tibanna', isBeamable: true }),
    };
    const relationships = {
      resolve: jest.fn(async () => ({
        mayTransferSafely: friend,
        mayProvisionProtectedShip: friend,
      })),
    };
    const messaging = { sendSystem: jest.fn(async () => undefined) };
    const crewEnhancement = { enhanceSpacecraft: jest.fn(async () => undefined) };
    const context = new ShipColonyContextService(
      source.getRepository('Spacecraft') as never,
      source.getRepository('Colony') as never,
      source.getRepository('ColonyStorage') as never,
      source.getRepository('CargoItem') as never,
      { getFreeStorage: async () => 500 } as never,
      gameData as never,
      { calculateSummary: () => ({ effectiveStorageMax: 1000 }) } as never,
      source.getRepository('User') as never,
      relationships as never,
      messaging as never,
    );
    const transfer = new TransferService(
      source.getRepository('CargoItem') as never,
      context,
      source,
      {} as never,
      gameData as never,
      {} as never,
      {} as never,
      undefined,
      undefined,
      crewEnhancement as never,
    );
    return { colonist, captain, colony, ship, context, transfer, messaging, crewEnhancement };
  }

  const shipCargo = async (shipId: number) =>
    (
      await source
        .getRepository('CargoItem')
        .findOneBy({ spacecraftId: shipId, commodityId: COMMODITY })
    )?.amount;
  const colonyStock = async (colonyId: number) =>
    (
      await source
        .getRepository('ColonyStorage')
        .findOneByOrFail({ colonyId, commodityId: COMMODITY })
    ).amount;
  const colonyEnergy = async (colonyId: number) =>
    (await source.getRepository('ColonyChangeable').findOneByOrFail({ colonyId }))
      .energy;

  it('beams to and from an unshielded foreign ship, charges the colony and notifies the owner', async () => {
    const { colonist, captain, colony, ship, transfer, messaging } =
      await setup();

    await transfer.loadCargo(ship.id, colonist.id, colony.id, COMMODITY, 10, 'COLONY');
    expect(await shipCargo(ship.id)).toBe(15);
    expect(await colonyStock(colony.id)).toBe(30);
    expect(await colonyEnergy(colony.id)).toBe(48);

    await transfer.unloadCargo(ship.id, colonist.id, colony.id, COMMODITY, 15, 'COLONY');
    expect(await shipCargo(ship.id)).toBeUndefined();
    expect(await colonyStock(colony.id)).toBe(45);
    expect(await colonyEnergy(colony.id)).toBe(45);

    expect(messaging.sendSystem).toHaveBeenCalledTimes(2);
    expect(messaging.sendSystem).toHaveBeenCalledWith(
      captain.id,
      'Die Kolonie Wolkenstadt hat folgende Waren zur Rasender Falke verladen: 10 Tibanna',
      undefined,
      'TRADE',
      { kind: MessageTargetKind.SPACECRAFT, id: ship.id },
    );
  });

  it('keeps the shown storage total equal to the goods after transfers and outdated saves', async () => {
    const { colonist, colony, ship, transfer } = await setup();
    const colonies = source.getRepository('Colony');
    const storageUsed = async () =>
      (await colonies.findOneByOrFail({ id: colony.id })).storageUsed;
    const outdated = await colonies.findOneByOrFail({ id: colony.id });
    expect(outdated.storageUsed).toBe(40);

    await transfer.loadCargo(ship.id, colonist.id, colony.id, COMMODITY, 40, 'COLONY');
    expect(await storageUsed()).toBe(0);
    await transfer.unloadCargo(ship.id, colonist.id, colony.id, COMMODITY, 30, 'COLONY');
    expect(await storageUsed()).toBe(30);

    await colonies.save({ ...outdated, name: 'Neuer Name' });
    expect(await storageUsed()).toBe(30);
  });

  it('trains the ship crew only when the ship beams, not when the colony does (STU BEAM_COMMODITIES)', async () => {
    const { colonist, captain, colony, ship, transfer, crewEnhancement } = await setup();

    await transfer.loadCargo(ship.id, colonist.id, colony.id, COMMODITY, 1, 'COLONY');
    expect(crewEnhancement.enhanceSpacecraft).not.toHaveBeenCalled();

    await source.getRepository('Colony').update(colony.id, { userId: captain.id });
    await transfer.loadCargo(ship.id, captain.id, colony.id, COMMODITY, 1);
    expect(crewEnhancement.enhanceSpacecraft).toHaveBeenCalledWith(ship.id, 'BEAM_COMMODITIES', expect.anything());
  });

  it('blocks shielded foreign ships for non-friends in both directions', async () => {
    const { colonist, colony, ship, transfer, messaging } = await setup({
      shields: true,
    });
    await expect(
      transfer.loadCargo(ship.id, colonist.id, colony.id, COMMODITY, 10, 'COLONY'),
    ).rejects.toThrow('Schilde müssen deaktiviert sein');
    await expect(
      transfer.unloadCargo(ship.id, colonist.id, colony.id, COMMODITY, 5, 'COLONY'),
    ).rejects.toThrow('Schilde müssen deaktiviert sein');
    expect(await colonyStock(colony.id)).toBe(40);
    expect(await colonyEnergy(colony.id)).toBe(50);
    expect(messaging.sendSystem).not.toHaveBeenCalled();
  });

  it('lets friends supply a shielded ship but not take from it', async () => {
    const { colonist, colony, ship, transfer } = await setup({
      shields: true,
      friend: true,
    });
    await transfer.loadCargo(ship.id, colonist.id, colony.id, COMMODITY, 10, 'COLONY');
    expect(await shipCargo(ship.id)).toBe(15);
    await expect(
      transfer.unloadCargo(ship.id, colonist.id, colony.id, COMMODITY, 5, 'COLONY'),
    ).rejects.toThrow('Schilde müssen deaktiviert sein');
  });

  it('rejects cloaked foreign ships, ship-initiated foreign transfers and foreign crew transfer', async () => {
    const cloaked = await setup({ cloak: true });
    await expect(
      cloaked.transfer.loadCargo(cloaked.ship.id, cloaked.colonist.id, cloaked.colony.id, COMMODITY, 1, 'COLONY'),
    ).rejects.toThrow('Schiff nicht gefunden');
    expect(
      (await cloaked.context.getQuote(cloaked.ship.id, cloaked.colonist.id, cloaked.colony.id, 'COLONY')).available,
    ).toBe(false);

    await resetDatabase(source);
    const { colonist, colony, ship, transfer } = await setup();
    await expect(
      transfer.loadCargo(ship.id, colonist.id, colony.id, COMMODITY, 1),
    ).rejects.toThrow('Schiff nicht gefunden');
    const crewTransfer = new CrewTransferService(source, {} as never, transfer, {} as never);
    await expect(
      crewTransfer.transfer(colonist.id, {
        source: { type: 'COLONY', id: colony.id },
        target: { type: 'SHIP', id: ship.id },
        isUnload: true,
        transferType: 'CREW',
        amount: 1,
      }),
    ).rejects.toThrow('Schiff nicht gefunden');
  });

  it('quotes a foreign ship without crew details and shows its cargo only when beaming from it', async () => {
    const { colonist, colony, ship, context } = await setup();
    const toShip = await context.getQuote(ship.id, colonist.id, colony.id, 'COLONY', 'TO_SHIP');
    expect(toShip).toMatchObject({
      available: true,
      cargo: { shipUsed: 5, shipMax: 100, colonyFree: 500 },
      shipCargo: [],
      colonyCargo: [{ commodityId: COMMODITY, amount: 40 }],
    });
    const toColony = await context.getQuote(ship.id, colonist.id, colony.id, 'COLONY', 'TO_COLONY');
    expect(toColony.shipCargo).toEqual([
      { commodityId: COMMODITY, commodityName: 'Tibanna', amount: 5 },
    ]);
    expect(toColony.colonyCargo).toEqual([]);
  });

  describe('own ship with a foreign colony (STU Transfer)', () => {
    async function foreignColonySetup(shield?: { shields: number; frequency: number }) {
      const ctx = await setup();
      await source.getRepository('Spacecraft').update(ctx.ship.id, { energy: 50 });
      if (shield)
        await source
          .getRepository('ColonyChangeable')
          .update({ colonyId: ctx.colony.id }, { shields: shield.shields, shieldFrequency: shield.frequency });
      return ctx;
    }

    it('beams to and from the colony, charges the ship and notifies the colony owner', async () => {
      const { colonist, captain, colony, ship, transfer, messaging } = await foreignColonySetup();

      await transfer.loadCargo(ship.id, captain.id, colony.id, COMMODITY, 10);
      expect(await shipCargo(ship.id)).toBe(15);
      expect(await colonyStock(colony.id)).toBe(30);
      await transfer.unloadCargo(ship.id, captain.id, colony.id, COMMODITY, 15);
      expect(await colonyStock(colony.id)).toBe(45);
      expect(await colonyEnergy(colony.id)).toBe(50);

      expect(messaging.sendSystem).toHaveBeenCalledWith(
        colonist.id,
        'Die Rasender Falke hat folgende Waren von der Kolonie Wolkenstadt transferiert: 10 Tibanna',
        undefined,
        'TRADE',
      );
      expect(messaging.sendSystem).toHaveBeenCalledWith(
        colonist.id,
        'Die Rasender Falke hat folgende Waren zur Kolonie Wolkenstadt transferiert: 15 Tibanna',
        undefined,
        'TRADE',
      );
    });

    it('needs the shield frequency of a shielded colony in both directions', async () => {
      const { captain, colony, ship, context, transfer } = await foreignColonySetup({ shields: 10, frequency: 4711 });

      const quote = await context.getQuote(ship.id, captain.id, colony.id, 'SHIP', 'TO_SHIP');
      expect(quote).toMatchObject({ available: true, shieldFrequencyRequired: true });
      expect(quote.settlers).toBeUndefined();

      await expect(transfer.loadCargo(ship.id, captain.id, colony.id, COMMODITY, 1)).rejects.toThrow(
        'Die Schildfrequenz ist nicht korrekt',
      );
      await expect(
        transfer.unloadCargo(ship.id, captain.id, colony.id, COMMODITY, 1, 'SHIP', 1234),
      ).rejects.toThrow('Die Schildfrequenz ist nicht korrekt');
      await transfer.loadCargo(ship.id, captain.id, colony.id, COMMODITY, 1, 'SHIP', 4711);
      expect(await colonyStock(colony.id)).toBe(39);
    });

    it('ignores the frequency when the shields are down', async () => {
      const { captain, colony, ship, context, transfer } = await foreignColonySetup({ shields: 0, frequency: 4711 });
      expect((await context.getQuote(ship.id, captain.id, colony.id)).shieldFrequencyRequired).toBe(false);
      await transfer.loadCargo(ship.id, captain.id, colony.id, COMMODITY, 1);
      expect(await colonyStock(colony.id)).toBe(39);
    });

    it('blocks colonies of players on vacation', async () => {
      const { colonist, captain, colony, ship, context, transfer } = await foreignColonySetup();
      await source
        .getRepository('User')
        .update(colonist.id, { vacationMode: true, vacationStartedAt: new Date(Date.now() - 3 * 86_400_000) });
      expect(await context.getQuote(ship.id, captain.id, colony.id)).toMatchObject({
        available: false,
        reason: 'Aktion nicht möglich, der Spieler befindet sich im Urlaubsmodus!',
      });
      await expect(transfer.loadCargo(ship.id, captain.id, colony.id, COMMODITY, 1)).rejects.toThrow('Urlaubsmodus');
    });
  });
});
