import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { Type } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ContactMode, Faction, type CombatReportDto } from '@swuniverse/shared';
import { INTEGRATION_ENTITIES } from '../../testing/integration/data-source';
import {
  connectIntegrationDatabase,
  createUser,
  factionId,
  resetDatabase,
} from '../../testing/integration/database';
import { RelationshipResolverService } from '../alliance/relationship-resolver.service';
import { TypeOrmAllianceStore } from '../alliance/typeorm-alliance.store';
import { User } from '../auth/user.entity';
import { ContactService } from '../contacts/contact.service';
import { ContactStatusAdapter } from '../contacts/contact-status.adapter';
import { Contact } from '../contacts/entities/contact.entity';
import type { BattleResolutionInput, BattleResolverService } from '../combat/battle-resolver.service';
import { FactionEntity } from '../faction/entities/faction.entity';
import { GameDataService } from '../game-data/game-data.service';
import { MessagingService } from '../messaging/messaging.service';
import { StatisticsService } from '../statistics/statistics.service';
import { ExplorationService } from '../starmap/exploration.service';
import { LayerKnowledgeService } from '../starmap/layer-knowledge.service';
import { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import { Layer } from '../starmap/entities/layer.entity';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { StarSystem } from '../starmap/entities/star-system.entity';
import { SystemField } from '../starmap/entities/system-field.entity';
import { CartographyPlanService } from '../spacecraft/cartography-plan.service';
import { FlightSignature } from '../spacecraft/entities/flight-signature.entity';
import { TradePost } from '../trade/entities/trade-post.entity';
import { Fleet } from '../spacecraft/entities/fleet.entity';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';
import {
  AlertState,
  Spacecraft,
  SpacecraftOperatingMode,
  SpacecraftStatus,
} from '../spacecraft/entities/spacecraft.entity';
import { SpacecraftModule } from '../spacecraft/entities/spacecraft-module.entity';
import { FieldTransitionExecutor } from '../spacecraft/field-transition-executor';
import { FlightConsequencePipeline } from '../spacecraft/flight-consequence-pipeline';
import { FlightSignatureService } from '../spacecraft/flight-signature.service';
import { LastCombatReportService } from '../spacecraft/last-combat-report.service';
import { leaveFleetOnDestruction } from '../spacecraft/fleet-leadership';
import { MOVEMENT_REACTIONS, type MovementReaction } from '../spacecraft/movement-reaction.port';
import { ShipClassService } from '../spacecraft/ship-class.service';
import { SpacecraftCrewService } from '../spacecraft/spacecraft-crew.service';
import { SpacecraftDestructionService } from '../spacecraft/spacecraft-destruction.service';
import { SpacecraftRepairService } from '../spacecraft/spacecraft-repair.service';
import { SpacecraftRuntimeStateService } from '../spacecraft/spacecraft-runtime-state.service';
import { SpacecraftTakeoverService } from '../spacecraft/spacecraft-takeover.service';
import { SpacecraftService } from '../spacecraft/spacecraft.service';
import { FlightService } from '../spacecraft/flight.service';
import { FlightStep } from '../spacecraft/flight-step';
import { GameGateway } from '../websocket/game.gateway';
import { AlertReactionService } from './alert-reaction.service';

/**
 * Real flights, real relationship resolver (alliances and personal contacts)
 * and Postgres. The battle itself is random and covered by the combat
 * module; here a deterministic stand-in records the parties and destroys
 * chosen ships the way combat destruction does (status, fleet membership).
 */
async function flightWithAlerts(dataSource: DataSource) {
  const realServices = [
    LastCombatReportService,
    SpacecraftService,
    FlightService,
    FlightStep,
    SpacecraftCrewService,
    SpacecraftTakeoverService,
    SpacecraftDestructionService,
    SpacecraftRepairService,
    CartographyPlanService,
    SpacecraftRuntimeStateService,
    FieldTransitionExecutor,
    FlightConsequencePipeline,
    ExplorationService,
    LayerKnowledgeService,
  ];
  const dependencies: Type<unknown>[] = realServices.flatMap(
    (service) => Reflect.getMetadata('design:paramtypes', service) ?? [],
  );
  const gameData = new GameDataService();
  const classes = new ShipClassService(
    dataSource.getRepository(ShipClassDef),
    dataSource.getRepository(FactionEntity),
    gameData,
  );
  const reactions: MovementReaction[] = [];
  const module = await Test.createTestingModule({
    providers: [
      ...dependencies.map((provide) => ({ provide, useValue: {} })),
      { provide: MOVEMENT_REACTIONS, useValue: reactions },
      ...INTEGRATION_ENTITIES.map((entity) => ({
        provide: getRepositoryToken(entity),
        useValue: dataSource.getRepository(entity),
      })),
      { provide: 'BuoyRepository', useValue: {} },
      { provide: 'CrewSkillRepository', useValue: {} },
      ...realServices,
      { provide: DataSource, useValue: dataSource },
      { provide: GameDataService, useValue: gameData },
      { provide: ShipClassService, useValue: classes },
      { provide: GameGateway, useValue: { emitToUser: jest.fn(), emitToAll: jest.fn() } },
      {
        provide: MessagingService,
        useValue: { sendSystem: jest.fn(async () => undefined), sendFromPlayer: jest.fn(async () => undefined) },
      },
      {
        provide: FlightSignatureService,
        useValue: new FlightSignatureService(dataSource.getRepository(FlightSignature), classes),
      },
      { provide: StatisticsService, useValue: new StatisticsService(dataSource, []) },
    ],
  }).compile();

  const battles: BattleResolutionInput[] = [];
  let destroy: number[] = [];
  let damage: number[] = [];
  const battleResolver = {
    resolve: async (input: BattleResolutionInput): Promise<CombatReportDto> => {
      battles.push(input);
      for (const id of damage) await dataSource.getRepository(Spacecraft).decrement({ id }, 'hull', 1);
      for (const id of destroy) {
        await dataSource.transaction(async (manager) => {
          const ship = await manager.findOneByOrFail(Spacecraft, { id });
          await leaveFleetOnDestruction(manager, ship);
          await manager.update(Spacecraft, id, { status: SpacecraftStatus.DESTROYED, fleetId: null });
        });
      }
      return {
        parties: {
          attacker: input.attackers.map(({ id, name }) => ({ id, name, destroyed: destroy.includes(id) })),
          defender: input.defenders.map(({ id, name }) => ({ id, name, destroyed: destroy.includes(id) })),
        },
        rounds: [{ number: 1, lines: [{ kind: 'ENERGY_HIT', text: 'Alarmfeuer', emphasis: 'warning' }] }],
        outcome: { winner: 'ATTACKER', destroyedShipIds: destroy },
      };
    },
  };
  const relationships = new RelationshipResolverService(
    new TypeOrmAllianceStore(dataSource),
    new ContactStatusAdapter(
      new ContactService(
        dataSource.getRepository(Contact),
        dataSource.getRepository(User),
        {} as MessagingService,
      ),
    ),
  );
  const messages = { sendFromPlayer: jest.fn<Promise<undefined>, unknown[]>(async () => undefined) };
  new AlertReactionService(
    reactions,
    dataSource.getRepository(Spacecraft),
    dataSource.getRepository(Fleet),
    dataSource.getRepository(TradePost),
    relationships,
    battleResolver as unknown as BattleResolverService,
    messages as unknown as MessagingService,
  ).onModuleInit();

  return {
    service: module.get(SpacecraftService),
    flight: module.get(FlightService),
    battles,
    messages,
    destroyOnBattle: (ids: number[]) => {
      destroy = ids;
    },
    damageOnBattle: (ids: number[]) => {
      damage = ids;
    },
    close: () => module.close(),
  };
}

describe('alert reactions during flight (PostgreSQL)', () => {
  let dataSource: DataSource;
  let fixture: Awaited<ReturnType<typeof flightWithAlerts>>;
  let rebels: number;
  let empire: number;
  let pilot: User;
  let shipClassId: number;
  let galaxy: SpaceLocation[];

  beforeAll(async () => {
    dataSource = await connectIntegrationDatabase();
    fixture = await flightWithAlerts(dataSource);
  });
  afterAll(async () => {
    await fixture?.close();
    if (dataSource?.isInitialized) await dataSource.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
    fixture.battles.length = 0;
    fixture.messages.sendFromPlayer.mockClear();
    fixture.destroyOnBattle([]);
    fixture.damageOnBattle([]);
    rebels = await factionId(dataSource, Faction.REBEL_ALLIANCE);
    empire = await factionId(dataSource, Faction.GALACTIC_EMPIRE);
    pilot = await createUser(dataSource, { faction: Faction.REBEL_ALLIANCE, factionId: rebels });
    shipClassId = (
      await dataSource.getRepository(ShipClassDef).save({
        key: 'ALERT_TEST',
        name: 'Alert test ship',
        category: 'SHIP',
        role: 'SCOUT',
      })
    ).id;
    const layer = await dataSource.getRepository(Layer).save({ name: 'Alert layer', width: 5, height: 5 });
    galaxy = [];
    for (const cx of [1, 2, 3]) {
      const field = await dataSource
        .getRepository(GalaxyField)
        .save({ layerId: layer.id, cx, cy: 1, fieldTypeId: 1 });
      galaxy.push(await dataSource.getRepository(SpaceLocation).findOneByOrFail({ galaxyFieldId: field.id }));
    }
  });

  async function flyingShip(locationId: number, drive: 'HYPERDRIVE' | 'SUBLIGHT_DRIVE', fleetId?: number) {
    const ship = await dataSource.getRepository(Spacecraft).save({
      name: 'X-Wing',
      userId: pilot.id,
      shipClassId,
      locationId,
      energy: 50,
      // Galaxy flight pays from the Hyperantrieb, not EPS.
      warpdrive: 50,
      fleetId: fleetId ?? null,
      // Sensors start OFF like STU (sc-AUD-02); a pilot switches them on before flying.
      runtimeSystems: {
        LONG_RANGE_SENSORS: { active: true, integrity: 100, cooldown: 0 },
        SHORT_RANGE_SENSORS: { active: true, integrity: 100, cooldown: 0 },
      },
    });
    await dataSource.getRepository(SpacecraftModule).save([
      { spacecraftId: ship.id, category: drive, moduleType: drive, isActive: true },
      { spacecraftId: ship.id, category: 'SENSORS', moduleType: 'Sensors', isActive: true },
    ]);
    return ship;
  }

  async function alertedShip(owner: User, locationId: number, alertState: AlertState) {
    return dataSource.getRepository(Spacecraft).save({
      name: `Wache von ${owner.username}`,
      userId: owner.id,
      shipClassId,
      locationId,
      energy: 50,
      alertState,
      runtimeSystems: {},
    });
  }

  const rebel = () => createUser(dataSource, { faction: Faction.REBEL_ALLIANCE, factionId: rebels });

  /** Three system fields in a row; flying there runs on sublight, outside hyperspace. */
  async function systemRow() {
    const layer = await dataSource.getRepository(Layer).findOneByOrFail({ name: 'Alert layer' });
    const system = await dataSource.getRepository(StarSystem).save({
      name: 'Alert system',
      layerId: layer.id,
      cx: 4,
      cy: 4,
      maxX: 3,
      maxY: 1,
      systemTypeId: 1,
    });
    const fields = await dataSource
      .getRepository(SystemField)
      .save([1, 2, 3].map((sx) => ({ starSystemId: system.id, sx, sy: 1, fieldTypeId: 1 })));
    return Promise.all(
      fields.map((field) => dataSource.getRepository(SpaceLocation).findOneByOrFail({ systemFieldId: field.id })),
    );
  }

  it('lets a hyperspace flight pass a red alert unattacked like STU (IncomingBattleParty)', async () => {
    const ship = await flyingShip(galaxy[0].id, 'HYPERDRIVE');
    const imperial = await createUser(dataSource, { faction: Faction.GALACTIC_EMPIRE, factionId: empire });
    await alertedShip(imperial, galaxy[1].id, AlertState.RED);

    const { movement } = await fixture.flight.fly(ship.id, pilot.id, { route: 'GALAXY', x: 3, y: 1 });

    expect(movement).toMatchObject({
      plannedSteps: 2,
      completedSteps: 2,
      stopReason: 'ARRIVED',
      movedShipIds: [ship.id],
      combatReports: [],
    });
    expect(fixture.battles).toHaveLength(0);
    expect(fixture.messages.sendFromPlayer).not.toHaveBeenCalled();
    expect(await dataSource.getRepository(Spacecraft).findOneByOrFail({ id: ship.id })).toMatchObject({
      locationId: galaxy[2].id,
      // Two galaxy steps cost 1 Hyperantrieb each; EPS stays untouched.
      energy: 50,
      warpdrive: 48,
    });
    expect(await dataSource.getRepository(FlightSignature).count()).toBe(4);
  });

  it('fights a personal enemy of the same faction on yellow alert and flies on like STU', async () => {
    const locations = await systemRow();
    const ship = await flyingShip(locations[0].id, 'SUBLIGHT_DRIVE');
    const rival = await rebel();
    await dataSource.getRepository(Contact).save({
      userId: rival.id,
      contactUserId: pilot.id,
      mode: ContactMode.ENEMY,
    });
    const guard = await alertedShip(rival, locations[1].id, AlertState.YELLOW);

    const { movement } = await fixture.flight.fly(ship.id, pilot.id, { route: 'SYSTEM', x: 3, y: 1 });

    expect(movement).toMatchObject({
      plannedSteps: 2,
      completedSteps: 2,
      stopReason: 'ARRIVED',
      movedShipIds: [ship.id],
      combatReports: [{ parties: { attacker: [{ id: guard.id }], defender: [{ id: ship.id }] } }],
    });
    expect(fixture.battles).toHaveLength(1);
    expect(fixture.battles[0]).toMatchObject({
      initiatorShipId: guard.id,
      attackerUserId: rival.id,
      defenderUserId: pilot.id,
    });
    expect(await dataSource.getRepository(Spacecraft).findOneByOrFail({ id: ship.id })).toMatchObject({
      locationId: locations[2].id,
    });
    expect(
      fixture.messages.sendFromPlayer.mock.calls.map(([senderId, recipientId, body]) => [
        senderId,
        recipientId,
        String(body).split(', Kampf')[0],
      ]),
    ).toEqual([
      [pilot.id, rival.id, 'Eigene Schiffe auf [b][color=yellow]Alarm-Gelb[/color][/b]'],
      [rival.id, pilot.id, 'Fremde Schiffe auf [b][color=yellow]Alarm-Gelb[/color][/b]'],
    ]);
  });

  it('lets a yellow alert of a neutral player of the same faction pass', async () => {
    const locations = await systemRow();
    const ship = await flyingShip(locations[0].id, 'SUBLIGHT_DRIVE');
    await alertedShip(await rebel(), locations[1].id, AlertState.YELLOW);

    const { movement } = await fixture.flight.fly(ship.id, pilot.id, { route: 'SYSTEM', x: 3, y: 1 });

    expect(movement).toMatchObject({ completedSteps: 2, stopReason: 'ARRIVED', combatReports: [] });
    expect(fixture.battles).toHaveLength(0);
  });

  it('fights a red alert of the other faction on a system field and reaches the target', async () => {
    const locations = await systemRow();
    const ship = await flyingShip(locations[0].id, 'SUBLIGHT_DRIVE');
    const imperial = await createUser(dataSource, { faction: Faction.GALACTIC_EMPIRE, factionId: empire });
    await alertedShip(imperial, locations[1].id, AlertState.RED);

    const { movement } = await fixture.flight.fly(ship.id, pilot.id, { route: 'SYSTEM', x: 3, y: 1 });

    expect(movement).toMatchObject({ completedSteps: 2, stopReason: 'ARRIVED' });
    expect(movement.combatReports.map((report) => report.rounds[0].lines[0].text)).toEqual(['Alarmfeuer']);
    expect(await dataSource.getRepository(Spacecraft).findOneByOrFail({ id: ship.id })).toMatchObject({
      locationId: locations[2].id,
    });
  });

  it('leaves a destroyed wingman behind while the leader flies on', async () => {
    const locations = await systemRow();
    const fleet = await dataSource.getRepository(Fleet).save({ name: 'Rot-Staffel', userId: pilot.id, leaderId: 0 });
    const leader = await flyingShip(locations[0].id, 'SUBLIGHT_DRIVE', fleet.id);
    const wingman = await flyingShip(locations[0].id, 'SUBLIGHT_DRIVE', fleet.id);
    await dataSource.getRepository(Fleet).update(fleet.id, { leaderId: leader.id });
    const imperial = await createUser(dataSource, { faction: Faction.GALACTIC_EMPIRE, factionId: empire });
    await alertedShip(imperial, locations[1].id, AlertState.RED);
    fixture.destroyOnBattle([wingman.id]);

    const { movement } = await fixture.flight.fly(leader.id, pilot.id, { route: 'SYSTEM', x: 3, y: 1 });

    expect(movement).toMatchObject({
      completedSteps: 2,
      stopReason: 'ARRIVED',
      movedShipIds: [leader.id],
      destroyedShipIds: [wingman.id],
    });
    expect(fixture.battles[0].defenders.map((ship) => ship.id)).toEqual([leader.id, wingman.id]);
    const rows = await dataSource
      .getRepository(Spacecraft)
      .find({ where: { userId: pilot.id }, order: { id: 'ASC' } });
    expect(rows.map((row) => [row.id, row.locationId, row.status])).toEqual([
      [leader.id, locations[2].id, SpacecraftStatus.IDLE],
      [wingman.id, locations[1].id, SpacecraftStatus.DESTROYED],
    ]);
  });

  it('ends the flight on the reached field when the leader is destroyed', async () => {
    const locations = await systemRow();
    const ship = await flyingShip(locations[0].id, 'SUBLIGHT_DRIVE');
    const imperial = await createUser(dataSource, { faction: Faction.GALACTIC_EMPIRE, factionId: empire });
    await alertedShip(imperial, locations[1].id, AlertState.RED);
    fixture.destroyOnBattle([ship.id]);

    const { movement } = await fixture.flight.fly(ship.id, pilot.id, { route: 'SYSTEM', x: 3, y: 1 });

    expect(movement).toMatchObject({
      completedSteps: 1,
      stopReason: 'DESTROYED',
      movedShipIds: [],
      destroyedShipIds: [ship.id],
    });
    expect(await dataSource.getRepository(Spacecraft).findOneByOrFail({ id: ship.id })).toMatchObject({
      locationId: locations[1].id,
      status: SpacecraftStatus.DESTROYED,
    });
  });

  it('hands the fleet to the wingman when the leader falls and flies on to the target', async () => {
    const locations = await systemRow();
    const fleet = await dataSource.getRepository(Fleet).save({ name: 'Gold-Staffel', userId: pilot.id, leaderId: 0 });
    const leader = await flyingShip(locations[0].id, 'SUBLIGHT_DRIVE', fleet.id);
    const wingman = await flyingShip(locations[0].id, 'SUBLIGHT_DRIVE', fleet.id);
    await dataSource.getRepository(Fleet).update(fleet.id, { leaderId: leader.id });
    const imperial = await createUser(dataSource, { faction: Faction.GALACTIC_EMPIRE, factionId: empire });
    await alertedShip(imperial, locations[1].id, AlertState.RED);
    fixture.destroyOnBattle([leader.id]);

    const { ship, movement } = await fixture.flight.fly(leader.id, pilot.id, { route: 'SYSTEM', x: 3, y: 1 });

    expect(movement).toMatchObject({
      completedSteps: 2,
      stopReason: 'ARRIVED',
      movedShipIds: [wingman.id],
      destroyedShipIds: [leader.id],
    });
    expect(ship.id).toBe(wingman.id);
    expect(await dataSource.getRepository(Fleet).findOneByOrFail({ id: fleet.id })).toMatchObject({
      leaderId: wingman.id,
    });
    expect(await dataSource.getRepository(Spacecraft).findOneByOrFail({ id: wingman.id })).toMatchObject({
      locationId: locations[2].id,
      fleetId: fleet.id,
    });
  });

  describe('triggers outside a flight step (STU AlertReactionFacade callers)', () => {
    const imperialGuard = async (locationId: number) =>
      alertedShip(
        await createUser(dataSource, { faction: Faction.GALACTIC_EMPIRE, factionId: empire }),
        locationId,
        AlertState.RED,
      );

    it('lets a red alert attack a ship that drops out of hyperspace (STU DeactivateSystem)', async () => {
      const ship = await flyingShip(galaxy[1].id, 'HYPERDRIVE');
      await dataSource.getRepository(Spacecraft).update(ship.id, {
        runtimeSystems: { WARPDRIVE: { active: true, integrity: 100, cooldown: 0 } },
      });
      const guard = await imperialGuard(galaxy[1].id);

      await fixture.service.toggleSystem(ship.id, pilot.id, 'WARPDRIVE', false);

      expect(fixture.battles.map((battle) => [battle.initiatorShipId, battle.defenders.map(({ id }) => id)])).toEqual([
        [guard.id, [ship.id]],
      ]);
    });

    it('keeps quiet when the hyperdrive was already off', async () => {
      const ship = await flyingShip(galaxy[1].id, 'HYPERDRIVE');
      await imperialGuard(galaxy[1].id);

      await fixture.service.toggleSystem(ship.id, pilot.id, 'WARPDRIVE', false);

      expect(fixture.battles).toHaveLength(0);
    });

    it('lets a red alert attack a ship entering the system on the entry field', async () => {
      const layer = await dataSource.getRepository(Layer).findOneByOrFail({ name: 'Alert layer' });
      const system = await dataSource.getRepository(StarSystem).save({
        name: 'Einflug',
        layerId: layer.id,
        cx: 1,
        cy: 1,
        maxX: 1,
        maxY: 1,
        systemTypeId: 1,
      });
      await dataSource.getRepository(GalaxyField).update({ id: galaxy[0].galaxyFieldId! }, { starSystemId: system.id });
      const entry = await dataSource
        .getRepository(SystemField)
        .save({ starSystemId: system.id, sx: 1, sy: 1, fieldTypeId: 1, isPassable: true });
      const entryLocation = await dataSource.getRepository(SpaceLocation).findOneByOrFail({ systemFieldId: entry.id });
      const ship = await flyingShip(galaxy[0].id, 'SUBLIGHT_DRIVE');
      const guard = await imperialGuard(entryLocation.id);

      await fixture.flight.fly(ship.id, pilot.id, { route: 'ENTER_SYSTEM' });

      expect(fixture.battles.map((battle) => [battle.initiatorShipId, battle.defenders.map(({ id }) => id)])).toEqual([
        [guard.id, [ship.id]],
      ]);
    });
  });

  describe('towed ships (STU ShipMover with tractoring ship)', () => {
    async function towing(locationId: number, drive: 'HYPERDRIVE' | 'SUBLIGHT_DRIVE' = 'SUBLIGHT_DRIVE') {
      const tower = await flyingShip(locationId, drive);
      const towed = await dataSource.getRepository(Spacecraft).save({
        name: 'Beute',
        userId: (await rebel()).id,
        shipClassId,
        locationId,
        energy: 50,
        runtimeSystems: {},
      });
      await dataSource.getRepository(Spacecraft).update(tower.id, { tractoredShipId: towed.id });
      return { tower, towed };
    }

    it('attacks the towed ship after its puller and tows it on to the target', async () => {
      const locations = await systemRow();
      const { tower, towed } = await towing(locations[0].id);
      const imperial = await createUser(dataSource, { faction: Faction.GALACTIC_EMPIRE, factionId: empire });
      await alertedShip(imperial, locations[1].id, AlertState.RED);
      fixture.damageOnBattle([towed.id]);

      const { movement } = await fixture.flight.fly(tower.id, pilot.id, { route: 'SYSTEM', x: 3, y: 1 });

      expect(movement).toMatchObject({ completedSteps: 2, stopReason: 'ARRIVED' });
      expect(fixture.battles.map((battle) => battle.defenders.map(({ id }) => id))).toEqual([[tower.id], [towed.id]]);
      expect(movement.combatReports).toHaveLength(2);
      expect(await dataSource.getRepository(Spacecraft).findOneByOrFail({ id: towed.id })).toMatchObject({
        locationId: locations[2].id,
      });
    });

    it('exposes a ship towed through hyperspace when its puller goes to standby (STU StandBy)', async () => {
      const { tower, towed } = await towing(galaxy[1].id, 'HYPERDRIVE');
      await dataSource.getRepository(Spacecraft).update(tower.id, {
        runtimeSystems: { WARPDRIVE: { active: true, integrity: 100, cooldown: 0 } },
      });
      const guard = await alertedShip(
        await createUser(dataSource, { faction: Faction.GALACTIC_EMPIRE, factionId: empire }),
        galaxy[1].id,
        AlertState.RED,
      );

      await fixture.service.setOperatingMode(tower.id, pilot.id, SpacecraftOperatingMode.STANDBY);

      // SWU never attacks ships in standby; the towed ship left hyperspace with its puller.
      expect(fixture.battles.map((battle) => [battle.initiatorShipId, battle.defenders.map(({ id }) => id)])).toEqual([
        [guard.id, [towed.id]],
      ]);
    });

    it('flies on without a towed ship destroyed by the alert', async () => {
      const locations = await systemRow();
      const { tower, towed } = await towing(locations[0].id);
      const imperial = await createUser(dataSource, { faction: Faction.GALACTIC_EMPIRE, factionId: empire });
      await alertedShip(imperial, locations[1].id, AlertState.RED);
      fixture.destroyOnBattle([towed.id]);

      const { movement } = await fixture.flight.fly(tower.id, pilot.id, { route: 'SYSTEM', x: 3, y: 1 });

      expect(movement).toMatchObject({ completedSteps: 2, stopReason: 'ARRIVED', movedShipIds: [tower.id] });
      expect(await dataSource.getRepository(Spacecraft).findOneByOrFail({ id: towed.id })).toMatchObject({
        locationId: locations[1].id,
        status: SpacecraftStatus.DESTROYED,
      });
    });
  });
});
