jest.mock('../spacecraft/crew-positions', () => ({ ...jest.requireActual('../spacecraft/crew-positions'), staffCrewPositions: jest.fn() }));
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AdminGuard } from '../auth/admin.guard';
import { User } from '../auth/user.entity';
import { Colony } from '../colony/entities/colony.entity';
import { CargoItem } from '../spacecraft/entities/cargo-item.entity';
import { Fleet } from '../spacecraft/entities/fleet.entity';
import { Spacecraft } from '../spacecraft/entities/spacecraft.entity';
import { AdminScriptsController } from './admin-scripts.controller';
import { AdminChargeRequest, AdminCreateCrewRequest, AdminCreditCommodityRequest } from './admin-scripts.dto';
import { AdminScriptsService, cleanShipNameBbCode } from './admin-scripts.service';

jest.mock('../spacecraft/crew-species', () => ({
  loadCrewSpeciesRoller: jest.fn(async () => () => ({ speciesId: 1 })),
}));

type Manager = Record<string, jest.Mock>;

function setup(manager: Manager = {}) {
  const fullManager: Manager = {
    query: jest.fn(async () => []),
    update: jest.fn(async () => undefined),
    save: jest.fn(async (row: unknown) => row),
    create: jest.fn((_entity: unknown, value: object) => ({ ...value })),
    ...manager,
  };
  const dataSource = {
    manager: fullManager,
    transaction: jest.fn(async (work: (m: Manager) => unknown) => work(fullManager)),
  };
  const deps = {
    gameData: { getCommodity: jest.fn((id: number) => (id === 21 ? { id, name: 'Deuterium' } : undefined)) },
    colonyCorrector: { run: jest.fn(async () => '3 Kolonien korrigiert') },
    missingAwards: { run: jest.fn(async () => '5 fehlende Awards vergeben') },
    colonyCrew: { createCrewOnColony: jest.fn(async (_colony: unknown, amount: number) => Array.from({ length: amount })) },
    colonyStats: { calculateSummary: jest.fn(() => ({ effectiveStorageMax: 500 })) },
    colonyStorage: { upperStorage: jest.fn(async () => 120) },
    shipyard: { installedCrewRequired: jest.fn(() => 7) },
  };
  const service = new AdminScriptsService(
    dataSource as never,
    deps.gameData as never,
    deps.colonyCorrector as never,
    deps.missingAwards as never,
    deps.colonyCrew as never,
    deps.colonyStats as never,
    deps.colonyStorage as never,
    deps.shipyard as never,
  );
  return { service, manager: fullManager, dataSource, ...deps };
}

describe('AdminScriptsController', () => {
  it('is restricted to admins', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AdminScriptsController)).toContain(AdminGuard);
  });

  it('validates crew and commodity requests', () => {
    const errors = (cls: new () => object, body: object) =>
      validateSync(plainToInstance(cls, body)).map((error) => error.property);
    expect(errors(AdminCreateCrewRequest, { target: 'COLONY', targetId: 1, amount: 10 })).toEqual([]);
    expect(errors(AdminCreateCrewRequest, { target: 'SPACECRAFT', targetId: 1, amount: 0 })).toEqual(['amount']);
    expect(errors(AdminCreateCrewRequest, { target: 'FLEET', targetId: 1, amount: 1001 })).toEqual([
      'target',
      'amount',
    ]);
    expect(
      errors(AdminCreditCommodityRequest, { target: 'COLONY', targetId: 2, commodityId: 21, amount: 50 }),
    ).toEqual([]);
    expect(
      errors(AdminCreditCommodityRequest, { target: 'USER', targetId: 2, commodityId: 21, amount: -1 }),
    ).toEqual(['target', 'amount']);
  });
});

describe('AdminScriptsService', () => {
  it('runs the existing colony correction and missing award handlers', async () => {
    const { service, colonyCorrector, missingAwards } = setup();
    await expect(service.correctColonies()).resolves.toEqual({ message: '3 Kolonien korrigiert', count: 3 });
    await expect(service.createMissingAwards()).resolves.toEqual({ message: '5 fehlende Awards vergeben', count: 5 });
    expect(colonyCorrector.run).toHaveBeenCalledTimes(1);
    expect(missingAwards.run).toHaveBeenCalledTimes(1);
  });

  describe('BB-Code cleanup', () => {
    it('only reports names whose BB-Code is broken', () => {
      expect(cleanShipNameBbCode('[b]Falke[/b]', 'Schiffsname')).toBeNull();
      expect(cleanShipNameBbCode('Falke [x]', 'Schiffsname')).toBeNull();
      expect(cleanShipNameBbCode('[b]Falke', 'Schiffsname')).toBe('Falke');
      expect(cleanShipNameBbCode('[color=#zz]Falke[/color]', 'Schiffsname')).toBe('Falke');
      expect(cleanShipNameBbCode('[b][/b]', 'Schiffsname')).toBe('Unbenannt');
      expect(cleanShipNameBbCode(`[b]${'x'.repeat(41)}[/b]`, 'Schiffsname')).toBeNull();
    });

    function bbManager() {
      return {
        query: jest.fn(async (sql: string) => {
          if (sql.includes('"spacecraft"')) return [{ id: 1, name: '[b]Falke' }, { id: 2, name: '[i]Ok[/i]' }];
          if (sql.includes('"fleets"')) return [{ id: 3, name: '[u]Staffel' }];
          return [{ id: 4, displayNameMarkup: '[b]Name' }, { id: 5, displayNameMarkup: '[b]Spieler[/b]' }];
        }),
      };
    }

    it('previews findings without writing', async () => {
      const { service, manager } = setup(bbManager());
      await expect(service.previewBbCodes()).resolves.toEqual([
        { target: 'SPACECRAFT', id: 1, before: '[b]Falke', after: 'Falke' },
        { target: 'FLEET', id: 3, before: '[u]Staffel', after: 'Staffel' },
        { target: 'PLAYER_NAME', id: 4, before: '[b]Name', after: null },
      ]);
      expect(manager.update).not.toHaveBeenCalled();
    });

    it('cleans exactly the findings inside a transaction', async () => {
      const { service, manager } = setup(bbManager());
      await expect(service.clearBbCodes()).resolves.toMatchObject({ count: 3 });
      expect(manager.query.mock.calls.every(([sql]) => String(sql).endsWith('FOR UPDATE'))).toBe(true);
      expect(manager.update.mock.calls).toEqual([
        [Spacecraft, 1, { name: 'Falke' }],
        [Fleet, 3, { name: 'Staffel' }],
        [User, 4, { displayNameMarkup: null }],
      ]);
    });
  });

  describe('crew usage', () => {
    function crewManager() {
      let page = 0;
      return {
        query: jest.fn(async (sql: string) => {
          if (sql.startsWith('UPDATE')) return [];
          page += 1;
          return page === 1
            ? [
                { id: 10, name: 'Falke', userId: 2, shipClassId: 1, crewRequired: 5 },
                { id: 11, name: 'Adler', userId: 2, shipClassId: 1, crewRequired: 7 },
              ]
            : [];
        }),
        findOneByOrFail: jest.fn(async () => ({ id: 1 })),
        findBy: jest.fn(async () => []),
      };
    }

    it('previews ships whose stored crew differs from the shipyard calculation', async () => {
      const { service, manager, shipyard } = setup(crewManager());
      await expect(service.previewCrewUsage()).resolves.toEqual([
        { spacecraftId: 10, name: 'Falke', userId: 2, before: 5, after: 7 },
      ]);
      expect(shipyard.installedCrewRequired).toHaveBeenCalledTimes(2);
      expect(manager.findOneByOrFail).toHaveBeenCalledTimes(1);
      expect(String(manager.query.mock.calls[0][0])).toContain('NOT u."isNpc" AND s."buildPlanId" IS NOT NULL');
    });

    it('writes the new requirement and raises the crew maximum', async () => {
      const { service, manager } = setup(crewManager());
      await expect(service.recalculateCrewUsage()).resolves.toMatchObject({ count: 1 });
      const update = manager.query.mock.calls.find(([sql]) => String(sql).startsWith('UPDATE'));
      expect(update?.[0]).toContain('GREATEST("crewMax", $2)');
      expect(update?.[1]).toEqual([10, 7]);
    });
  });

  describe('crew creation', () => {
    it('creates crew on an owned colony through the colony crew service', async () => {
      const colony = { id: 8, userId: 2, isAbandoned: false, name: 'Hoth' };
      const { service, colonyCrew } = setup({ findOneBy: jest.fn(async () => colony) });
      await expect(service.createCrew({ target: 'COLONY', targetId: 8, amount: 4 })).resolves.toEqual({
        message: '4 Crewmitglieder auf Hoth erstellt',
        count: 4,
      });
      expect(colonyCrew.createCrewOnColony).toHaveBeenCalledWith(colony, 4);
    });

    it('rejects unknown and abandoned colonies', async () => {
      await expect(
        setup({ findOneBy: jest.fn(async () => null) }).service.createCrew({ target: 'COLONY', targetId: 8, amount: 1 }),
      ).rejects.toBeInstanceOf(NotFoundException);
      const abandoned = setup({ findOneBy: jest.fn(async () => ({ id: 8, userId: null, isAbandoned: true })) });
      await expect(
        abandoned.service.createCrew({ target: 'COLONY', targetId: 8, amount: 1 }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(abandoned.colonyCrew.createCrewOnColony).not.toHaveBeenCalled();
    });

    function shipManager(assigned: number) {
      let nextId = 100;
      return {
        findOne: jest.fn(async () => ({ id: 33, userId: 2, name: 'Falke', crewMax: 6 })),
        count: jest.fn(async () => assigned),
        save: jest.fn(async (row: Record<string, unknown>) => ({ id: nextId++, ...row })),
      };
    }

    it('creates crew aboard a spacecraft up to its free quarters', async () => {
      const { service, manager, colonyCrew } = setup(shipManager(4));
      await expect(service.createCrew({ target: 'SPACECRAFT', targetId: 33, amount: 5 })).resolves.toEqual({
        message: '2 Crewmitglieder auf Falke erstellt (von 5, Quartiere voll)',
        count: 2,
      });
      expect(manager.findOne).toHaveBeenCalledWith(Spacecraft, { where: { id: 33 }, lock: { mode: 'pessimistic_write' } });
      const assignments = manager.save.mock.calls
        .map(([row]) => row)
        .filter((row) => row.slot !== undefined);
      expect(assignments).toEqual([
        expect.objectContaining({ crewId: 100, userId: 2, colonyId: null, spacecraftId: 33 }),
        expect.objectContaining({ crewId: 102, userId: 2, colonyId: null, spacecraftId: 33 }),
      ]);
      expect(manager.update).toHaveBeenCalledWith(Spacecraft, 33, { crew: 6 });
      expect(colonyCrew.createCrewOnColony).not.toHaveBeenCalled();
    });

    it('rejects unknown spacecraft', async () => {
      const { service } = setup({ findOne: jest.fn(async () => null) });
      await expect(
        service.createCrew({ target: 'SPACECRAFT', targetId: 33, amount: 1 }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('charge (STU ChargeSpacecraftResources)', () => {
    const base = { spacecraftIds: [3], userIds: [2], ships: true, stations: false };
    function chargeManager(rows: Array<{ id: number; max: number }>) {
      return {
        query: jest.fn(async (sql: string) => (sql.startsWith('SELECT') ? rows : [])),
      };
    }

    it('fills to the maximum and skips spacecraft without the system', async () => {
      const { service, manager } = setup(chargeManager([{ id: 3, max: 200 }, { id: 4, max: 0 }, { id: 5, max: 80 }]));
      await expect(service.charge({ ...base, target: 'EPS', value: 'max' })).resolves.toEqual({
        message: '2 Spacecraft für EPS mit Wert max aufgeladen; 1 übersprungen, weil das System fehlt',
        count: 2,
      });
      const [select, update] = manager.query.mock.calls;
      expect(select[0]).toContain('"energyMax" AS "max"');
      expect(select[0]).toContain('FOR UPDATE');
      expect(select[1]).toEqual([[3], [2], ['SHIP']]);
      expect(update).toEqual(['UPDATE "spacecraft" SET "energy" = "energyMax" WHERE "id" = ANY($1)', [[3, 5]]]);
    });

    it('caps a number at each maximum', async () => {
      const { service, manager } = setup(chargeManager([{ id: 3, max: 50 }]));
      await service.charge({ ...base, stations: true, target: 'REACTOR', value: 120 });
      expect(manager.query.mock.calls[0][1]).toEqual([[3], [2], ['SHIP', 'STATION']]);
      expect(manager.query.mock.calls[1]).toEqual([
        'UPDATE "spacecraft" SET "reactorFuel" = LEAST($2::int, "reactorFuelMax") WHERE "id" = ANY($1)',
        [[3], 120],
      ]);
    });

    it('rejects empty selections', async () => {
      const { service } = setup(chargeManager([]));
      await expect(service.charge({ ...base, ships: false, target: 'EPS', value: 'max' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(
        service.charge({ ...base, spacecraftIds: [], userIds: [], target: 'EPS', value: 'max' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.charge({ ...base, target: 'EPS', value: 'max' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('validates the request', () => {
      const errors = (body: object) =>
        validateSync(plainToInstance(AdminChargeRequest, body)).map((error) => error.property);
      expect(errors({ ...base, target: 'SHIELDS', value: 'max' })).toEqual([]);
      expect(errors({ ...base, target: 'SHIELDS', value: 10 })).toEqual([]);
      expect(errors({ ...base, target: 'HULL', value: -1, spacecraftIds: [0] })).toEqual([
        'target',
        'value',
        'spacecraftIds',
      ]);
    });
  });

  describe('commodity credit', () => {
    it('rejects unknown commodities', async () => {
      const { service, dataSource } = setup();
      await expect(
        service.creditCommodity({ target: 'COLONY', targetId: 1, commodityId: 99, amount: 1 }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('credits a colony within its storage limit', async () => {
      const colony = { id: 8, userId: 2, isAbandoned: false };
      const { service, colonyStorage, manager } = setup({
        findOne: jest.fn(async () => colony),
        findOneOrFail: jest.fn(async () => ({ stats: {}, changeable: {} })),
        find: jest.fn(async () => []),
      });
      await expect(
        service.creditCommodity({ target: 'COLONY', targetId: 8, commodityId: 21, amount: 200 }),
      ).resolves.toEqual({ message: '120 Deuterium gutgeschrieben: Kolonie 8 (von 200, Lager voll)', count: 120 });
      expect(manager.findOne).toHaveBeenCalledWith(Colony, expect.objectContaining({ lock: { mode: 'pessimistic_write' } }));
      expect(colonyStorage.upperStorage).toHaveBeenCalledWith(colony, 21, 200, 500, manager);
    });

    it('credits spacecraft cargo up to the free cargo space', async () => {
      const cargo = [{ spacecraftId: 3, commodityId: 21, amount: 30 }, { spacecraftId: 3, commodityId: 5, amount: 50 }];
      const { service, manager } = setup({
        findOne: jest.fn(async () => ({ id: 3, cargoMax: 100 })),
        find: jest.fn(async () => cargo),
      });
      await expect(
        service.creditCommodity({ target: 'SPACECRAFT', targetId: 3, commodityId: 21, amount: 40 }),
      ).resolves.toMatchObject({ count: 20 });
      expect(cargo[0].amount).toBe(50);
      expect(manager.find).toHaveBeenCalledWith(CargoItem, expect.objectContaining({ where: { spacecraftId: 3 } }));
      expect(manager.update).toHaveBeenCalledWith(Spacecraft, 3, { cargoUsed: 100 });
    });

    it('adds a new cargo row and rejects unknown spacecraft', async () => {
      const ok = setup({ findOne: jest.fn(async () => ({ id: 3, cargoMax: 100 })), find: jest.fn(async () => []) });
      await expect(
        ok.service.creditCommodity({ target: 'SPACECRAFT', targetId: 3, commodityId: 21, amount: 10 }),
      ).resolves.toMatchObject({ count: 10 });
      expect(ok.manager.save).toHaveBeenCalledWith({ spacecraftId: 3, commodityId: 21, amount: 10 });

      const missing = setup({ findOne: jest.fn(async () => null) });
      await expect(
        missing.service.creditCommodity({ target: 'SPACECRAFT', targetId: 3, commodityId: 21, amount: 10 }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
