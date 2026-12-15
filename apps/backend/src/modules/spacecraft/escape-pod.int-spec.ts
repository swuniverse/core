import 'reflect-metadata';
import { type DynamicModule, type INestApplication } from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, type DataSourceOptions } from 'typeorm';
import { Faction } from '@swuniverse/shared';
import { AppModule } from '../../app.module';
import { connectIntegrationDatabase, createUser, factionId, resetDatabase } from '../../testing/integration/database';
import { AlertReactionService } from '../alert-reaction/alert-reaction.service';
import { NpcAccountService, NpcKey } from '../auth/npc-account.service';
import { User } from '../auth/user.entity';
import { ColonyCrewService } from '../colony/colony-crew.service';
import { ColonyChangeable } from '../colony/entities/colony-changeable.entity';
import { Colony } from '../colony/entities/colony.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { Crew, CrewType } from '../colony/entities/crew.entity';
import { CombatRandom } from '../combat/combat-random';
import { CombatService } from '../combat/combat.service';
import { Message } from '../messaging/entities/message.entity';
import { MessagingService } from '../messaging/messaging.service';
import { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import { GalaxyFieldType } from '../starmap/entities/galaxy-field-type.entity';
import { Layer } from '../starmap/entities/layer.entity';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { StarSystem } from '../starmap/entities/star-system.entity';
import { SystemField } from '../starmap/entities/system-field.entity';
import { GameGateway } from '../websocket/game.gateway';
import { AlertState, Spacecraft } from './entities/spacecraft.entity';
import { SpacecraftModule } from './entities/spacecraft-module.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { CrewSkill } from './entities/crew-skill.entity';
import { EscapePodService } from './escape-pod.service';
import { ShipClassService } from './ship-class.service';
import { SpacecraftDestructionService } from './spacecraft-destruction.service';
import { SpacecraftTractorService } from './spacecraft-tractor.service';
import { SpacecraftService } from './spacecraft.service';
import { SpacecraftScanService } from './spacecraft-scan.service';
import { StationConstructionService } from './station-construction.service';
import { TransferService } from './transfer.service';
import { BattleResolverService } from '../combat/battle-resolver.service';
import { SubspaceEllipseHandler } from '../anomaly/subspace-ellipse.handler';

/**
 * STU escape pods (LaunchEscapePods, SpacecraftLeaver, EscapePodHandling, PrestigeGain) through the
 * production module graph: pods are spacecraft of "Niemand" that the regular combat, tractor and
 * alert paths treat like any other ship.
 */
describe('escape pods as spacecraft (PostgreSQL, AppModule)', () => {
  let app: INestApplication;
  let source: DataSource;
  let pods: EscapePodService;

  let rebel: User;
  let imperial: User;
  let layerId: number;
  let fieldTypeId: number;
  let frigateId: number;

  beforeAll(async () => {
    const migrations = await connectIntegrationDatabase();
    await resetDatabase(migrations);
    await migrations.destroy();
    const imports: DynamicModule[] = Reflect.getMetadata(MODULE_METADATA.IMPORTS, AppModule);
    const core = imports.find((item) => item.module === TypeOrmModule)?.imports?.[0] as DynamicModule | undefined;
    const optionsProvider = core?.providers?.find(
      (provider) => typeof provider === 'object' && 'provide' in provider && provider.provide === 'TypeOrmModuleOptions',
    );
    if (!optionsProvider) throw new Error('Production datasource configuration missing');
    const config = {
      get: (key: string) =>
        ({
          DATABASE_URL: process.env.INTEGRATION_DATABASE_URL,
          JWT_SECRET: 'escape-pod-test-secret',
          NODE_ENV: 'production',
          EMAIL_BLOCKLIST_PEPPER: 'integration-pepper',
          GAME_TIMEZONE: 'UTC',
        })[key],
    };
    const optionsModule = await Test.createTestingModule({
      providers: [optionsProvider, { provide: ConfigService, useValue: config }],
    }).compile();
    const options = optionsModule.get<DataSourceOptions>('TypeOrmModuleOptions');
    await optionsModule.close();
    source = await new DataSource(options).initialize();
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      .useValue(config)
      .overrideProvider(DataSource)
      .useValue(source)
      .overrideProvider(GameGateway)
      .useValue({ emitToUser: jest.fn(), emitToAll: jest.fn() })
      // Every shot hits: the fight outcome is not what these tests are about.
      .overrideProvider(CombatRandom)
      .useValue({ next: () => 0 })
      .compile();
    app = module.createNestApplication({ logger: ['error'] });
    await app.init();
    pods = app.get(EscapePodService);
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    if (source?.isInitialized) await source.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(source);
    await app.get(NpcAccountService).seed();
    await app.get(ShipClassService).seedDefaults();
    rebel = await createUser(source, {
      username: 'Rebell',
      faction: Faction.REBEL_ALLIANCE,
      factionId: await factionId(source, Faction.REBEL_ALLIANCE),
    });
    imperial = await createUser(source, {
      username: 'Imperialer',
      faction: Faction.GALACTIC_EMPIRE,
      factionId: await factionId(source, Faction.GALACTIC_EMPIRE),
    });
    layerId = (await source.getRepository(Layer).save({ name: 'Rand', width: 10, height: 10 })).id;
    fieldTypeId = (await source.getRepository(GalaxyFieldType).findOneByOrFail({})).id;
    frigateId = (
      await source.getRepository(ShipClassDef).save({ key: 'POD_TEST_FRIGATE', name: 'Fregatte', category: 'FRIGATE', role: 'ESCORT' })
    ).id;
  });

  async function galaxyLocation(cx: number, cy: number, values: Partial<GalaxyField> = {}) {
    const field = await source.getRepository(GalaxyField).save({ layerId, cx, cy, fieldTypeId, ...values });
    return (await source.getRepository(SpaceLocation).findOneByOrFail({ galaxyFieldId: field.id })).id;
  }

  async function ship(owner: User, locationId: number, values: Partial<Spacecraft> = {}) {
    return source.getRepository(Spacecraft).save({
      name: `Schiff von ${owner.username}`,
      userId: owner.id,
      shipClassId: frigateId,
      locationId,
      runtimeSystems: {},
      ...values,
    } as Spacecraft);
  }

  /** An imperial gunship: active blaster, sensors and tractor beam, nothing else. */
  async function gunship(locationId: number, values: Partial<Spacecraft> = {}) {
    const saved = await ship(imperial, locationId, {
      energy: 100,
      runtimeSystems: {
        WEAPONS: { active: true, cooldown: 0, integrity: 100 },
        SHORT_RANGE_SENSORS: { active: true, cooldown: 0, integrity: 100 },
        TRACTOR_BEAM: { active: false, cooldown: 0, integrity: 100 },
      },
      ...values,
    });
    for (const [moduleType, category] of [
      ['Leichter Turbolaser', 'ENERGY_WEAPON'],
      ['Nahbereichssensoren', 'SENSORS'],
      ['Traktorstrahl', 'TRACTOR_BEAM'],
    ]) {
      await source.getRepository(SpacecraftModule).save({
        spacecraftId: saved.id, moduleType, category, level: 1, integrity: 100, cooldown: 0, isActive: true,
      });
    }
    return saved;
  }

  async function crewAboard(owner: User, spacecraftId: number, count: number) {
    for (let index = 0; index < count; index += 1) {
      const crew = await source.getRepository(Crew).save({ userId: owner.id, name: `Crew ${index}`, type: CrewType.CREWMAN });
      await source.getRepository(CrewAssignment).insert({ crewId: crew.id, userId: owner.id, spacecraftId, slot: null });
    }
    await source.getRepository(Spacecraft).update(spacecraftId, { crew: count });
  }

  /** A rebel pod with `crew` rebel crewmen, launched from a destroyed rebel ship. */
  async function launchedPod(locationId: number, crew: number) {
    const origin = await ship(rebel, locationId, { name: 'Tantive' });
    await crewAboard(rebel, origin.id, Math.max(crew, 1));
    await app.get(SpacecraftDestructionService).destroyFromCombat(origin.id);
    const pod = await source.getRepository(Spacecraft).findOneOrFail({
      where: { name: `Rettungskapseln von (${origin.id})` },
      relations: ['shipClass', 'user'],
    });
    if (crew === 0) {
      const aboard = await source.getRepository(CrewAssignment).findBy({ spacecraftId: pod.id });
      await source.getRepository(Crew).delete(aboard.map((member) => member.crewId));
    }
    return pod;
  }

  const crewOf = (spacecraftId: number) => source.getRepository(CrewAssignment).countBy({ spacecraftId });
  const noone = () => source.getRepository(User).findOneByOrFail({ npcKey: NpcKey.NOONE });

  describe('launch', () => {
    it('puts the crew of a destroyed ship into a pod spacecraft of its faction owned by Niemand', async () => {
      const locationId = await galaxyLocation(3, 3);
      const origin = await ship(rebel, locationId, { name: 'Tantive' });
      await crewAboard(rebel, origin.id, 3);

      const lines = await app.get(SpacecraftDestructionService).destroyFromCombat(origin.id);

      expect(lines).toEqual(['-- Die Crew hat das Schiff in den Rettungskapseln verlassen!']);
      const pod = await source.getRepository(Spacecraft).findOneOrFail({
        where: { name: `Rettungskapseln von (${origin.id})` },
        relations: ['shipClass'],
      });
      expect(pod).toMatchObject({ userId: (await noone()).id, locationId, hull: 1, hullMax: 1, crew: 3 });
      expect(pod.shipClass).toMatchObject({ key: 'REBEL_ESCAPE_PODS', category: 'ESCAPE_POD', prestige: -20 });
      const crew = await source.getRepository(CrewAssignment).findBy({ spacecraftId: pod.id });
      expect(crew.map((member) => member.userId)).toEqual([rebel.id, rebel.id, rebel.id]);
    });

    it('lands on the neighbour in the last flight direction when the field deals damage', async () => {
      const locationId = await galaxyLocation(3, 3, { damage: 10 });
      const neighbour = await galaxyLocation(4, 3);
      const origin = await ship(rebel, locationId, { lastGalaxyFlightDirection: 'RIGHT' });
      await crewAboard(rebel, origin.id, 1);

      await app.get(SpacecraftDestructionService).destroyFromCombat(origin.id);

      expect(await source.getRepository(Spacecraft).findOneByOrFail({ name: `Rettungskapseln von (${origin.id})` })).toMatchObject({
        locationId: neighbour,
      });
    });

    it('lets the crew of an NPC ship die like STU', async () => {
      const locationId = await galaxyLocation(3, 3);
      const npc = await source.getRepository(User).findOneByOrFail({ npcKey: NpcKey.EMPIRE_SUPPLY });
      const origin = await ship(npc, locationId);
      await crewAboard(npc, origin.id, 2);

      const lines = await app.get(SpacecraftDestructionService).destroyFromCombat(origin.id);

      expect(lines).toEqual(['-- Keine Rettungskapseln vorhanden, die Crew ist daher verstorben!']);
      expect(await source.getRepository(Crew).countBy({ userId: npc.id })).toBe(0);
      expect(await source.getRepository(Spacecraft).countBy({})).toBe(0);
    });

    it('keeps Niemand out of the crew owner lists: pod crew is lost crew, not crew on a foreign ship', async () => {
      const pod = await launchedPod(await galaxyLocation(3, 3), 2);

      expect(await pods.listCrewOnForeignShips(rebel.id)).toEqual([]);
      expect(await pods.listLostCrew(rebel.id)).toEqual([
        expect.objectContaining({ podId: pod.id, name: pod.name, crewCount: 2, displayName: 'Rettungskapseln der Rebellenallianz' }),
      ]);
    });
  });

  // The crew experience dependencies are @Optional(); a missing provider would silently drop the grants.
  it('injects the crew experience services into every XP source (sc-WP-CREW-5d)', () => {
    const wiring: Array<[unknown, string]> = [
      [EscapePodService, 'crewEnhancement'],
      [SpacecraftTractorService, 'crewEnhancement'],
      [StationConstructionService, 'crewEnhancement'],
      [TransferService, 'crewEnhancement'],
      [BattleResolverService, 'crewEnhancement'],
      [SpacecraftService, 'foreignCrewExperience'],
      [SpacecraftScanService, 'foreignCrewExperience'],
      [CombatService, 'foreignCrewExperience'],
    ];
    for (const [token, field] of wiring) {
      expect([String((token as { name: string }).name), Boolean(app.get(token as never)[field])]).toEqual([
        (token as { name: string }).name,
        true,
      ]);
    }
    expect(Boolean((app.get(SubspaceEllipseHandler) as never)['crewEnhancement'])).toBe(true);
  });

  describe('salvage', () => {
    it('boards own crew for 1 EPS and removes the emptied pod', async () => {
      const locationId = await galaxyLocation(3, 3);
      const pod = await launchedPod(locationId, 2);
      const rescuer = await ship(rebel, locationId, { energy: 5, crewMax: 10, crew: 0 });

      await expect(pods.salvage(rescuer.id, rebel.id, pod.id)).resolves.toMatchObject({ salvaged: 2, remaining: 0, energy: 4 });

      expect(await crewOf(rescuer.id)).toBe(2);
      expect(await source.getRepository(Spacecraft).existsBy({ id: pod.id })).toBe(false);
    });

    it('trains the technical crew of the rescuer only once the pod is emptied (STU SALVAGE_EMERGENCY_PODS)', async () => {
      const locationId = await galaxyLocation(3, 3);
      const technicianOn = async (spacecraftId: number) => {
        const crew = await source.getRepository(Crew).save({ userId: rebel.id, name: 'Technik', type: CrewType.TECHNICAL });
        await source.getRepository(CrewAssignment).insert({ crewId: crew.id, userId: rebel.id, spacecraftId, slot: CrewType.TECHNICAL });
        return crew.id;
      };
      const expertise = async (crewId: number) =>
        (await source.getRepository(CrewSkill).findOneBy({ crewId, position: CrewType.TECHNICAL }))?.expertise ?? 0;

      const emptied = await launchedPod(locationId, 1);
      const rescuer = await ship(rebel, locationId, { energy: 5, crewMax: 10, crew: 1 });
      const technician = await technicianOn(rescuer.id);
      await pods.salvage(rescuer.id, rebel.id, emptied.id);
      expect(await expertise(technician)).toBe(10);

      const partly = await launchedPod(locationId, 3);
      const full = await ship(rebel, locationId, { energy: 5, crewMax: 2, crew: 1 });
      const other = await technicianOn(full.id);
      await expect(pods.salvage(full.id, rebel.id, partly.id)).resolves.toMatchObject({ remaining: 2 });
      expect(await expertise(other)).toBe(0);
    });

    it('releases its own tractor beam when the towed pod is emptied', async () => {
      const locationId = await galaxyLocation(3, 3);
      const pod = await launchedPod(locationId, 1);
      const rescuer = await ship(rebel, locationId, {
        energy: 5,
        crewMax: 10,
        crew: 0,
        tractoredShipId: pod.id,
        runtimeSystems: { TRACTOR_BEAM: { active: true, cooldown: 0, integrity: 100 } },
      });

      await expect(pods.salvage(rescuer.id, rebel.id, pod.id)).resolves.toMatchObject({ salvaged: 1 });

      const saved = await source.getRepository(Spacecraft).findOneByOrFail({ id: rescuer.id });
      expect(saved).toMatchObject({ tractoredShipId: null, crew: 1, energy: 4 });
      expect(saved.runtimeSystems.TRACTOR_BEAM).toMatchObject({ active: false });
      expect(await source.getRepository(Spacecraft).existsBy({ id: pod.id })).toBe(false);
    });

    it('keeps the rest in the pod at full capacity and rejects ships that are no pods', async () => {
      const locationId = await galaxyLocation(3, 3);
      const pod = await launchedPod(locationId, 3);
      const rescuer = await ship(rebel, locationId, { energy: 5, crewMax: 1, crew: 0 });
      const other = await ship(imperial, locationId);

      await expect(pods.salvage(rescuer.id, rebel.id, pod.id)).resolves.toMatchObject({ salvaged: 1, remaining: 2 });
      expect(await source.getRepository(Spacecraft).findOneByOrFail({ id: pod.id })).toMatchObject({ crew: 2 });
      await expect(pods.salvage(rescuer.id, rebel.id, other.id)).rejects.toThrow('Rettungskapseln nicht gefunden');
    });

    it('marks pods with crew for the salvage action and offers no contact or transfer', async () => {
      const locationId = await galaxyLocation(3, 3);
      const pod = await launchedPod(locationId, 1);
      const viewer = await ship(rebel, locationId, {
        runtimeSystems: { SHORT_RANGE_SENSORS: { active: true, cooldown: 0, integrity: 100 } },
      });
      await source.getRepository(SpacecraftModule).save({
        spacecraftId: viewer.id, moduleType: 'Nahbereichssensoren', category: 'SENSORS', level: 1, integrity: 100, cooldown: 0, isActive: true,
      });

      const nearby = await app.get(SpacecraftService).getNearby(viewer.id, rebel.id);

      expect(nearby.ships).toEqual([
        expect.objectContaining({ id: pod.id, username: 'Niemand', shipClassKey: 'REBEL_ESCAPE_PODS', actions: expect.objectContaining({ salvagePods: true, contact: false, transfer: false, energyTransfer: false }) }),
      ]);
    });
  });

  describe('tick', () => {
    async function systemLocation() {
      const system = await source.getRepository(StarSystem).save({ name: 'Yavin', cx: 1, cy: 1, layerId, systemTypeId: 1 });
      const field = await source.getRepository(SystemField).save({ starSystemId: system.id, sx: 2, sy: 2, fieldTypeId });
      const locationId = (await source.getRepository(SpaceLocation).findOneByOrFail({ systemFieldId: field.id })).id;
      return { system, field, locationId };
    }

    it('lands own crew on a colony of its owner on the pod field and removes the empty pod', async () => {
      const { system, field, locationId } = await systemLocation();
      const colony = await source.getRepository(Colony).save({
        name: 'Basis Eins', userId: rebel.id, starSystemId: system.id, systemFieldId: field.id, posX: 2, posY: 2, colonyClassId: 800800001,
      });
      await source.getRepository(ColonyChangeable).save({ colonyId: colony.id, isBlockaded: false });
      jest.spyOn(app.get(ColonyCrewService), 'getLocalCrewLimit').mockResolvedValue(10);
      const pod = await launchedPod(locationId, 2);

      await pods.processTick();

      expect(await source.getRepository(CrewAssignment).countBy({ colonyId: colony.id })).toBe(2);
      expect(await source.getRepository(Spacecraft).existsBy({ id: pod.id })).toBe(false);
      expect(await source.getRepository(Message).findOneByOrFail({ recipientId: rebel.id })).toMatchObject({
        body: '2 deiner Crewmitglieder sind aus Rettungskapseln gelandet: 2 auf Basis Eins.',
      });
    });

    it('keeps pods away from colonies and drops empty pods (STU EscapePodHandling)', async () => {
      const locationId = await galaxyLocation(3, 3);
      const crewed = await launchedPod(locationId, 1);
      const empty = await launchedPod(locationId, 0);

      await pods.processTick();

      expect(await source.getRepository(Spacecraft).existsBy({ id: crewed.id })).toBe(true);
      expect(await source.getRepository(Spacecraft).existsBy({ id: empty.id })).toBe(false);
    });
  });

  describe('as a target', () => {
    const prestigeMessage = async (userId: number) =>
      (await source.getRepository(Message).findBy({ recipientId: userId })).map((message) => message.body);

    // STU runs `CrewEvacuation` (the pod crew dies) before `PrestigeGain`, so every pod counts five times.
    it('dies with its crew when attacked: five times its -20 prestige with a red PM, no message to Niemand', async () => {
      const locationId = await galaxyLocation(3, 3);
      const pod = await launchedPod(locationId, 2);
      const attacker = await gunship(locationId);

      const report = await app.get(CombatService).attack(attacker.id, pod.id, imperial.id);

      expect(report.outcome.destroyedShipIds).toEqual([pod.id]);
      expect(JSON.stringify(report)).toContain('-- Die Rettungskapseln wurden zerstört, die Crew ist daher verstorben!');
      expect(await source.getRepository(Crew).countBy({ userId: rebel.id })).toBe(0);
      expect(await source.getRepository(User).findOneByOrFail({ id: imperial.id })).toMatchObject({ prestige: -100 });
      expect(await prestigeMessage(imperial.id)).toContain(
        '[b][color=red]-100[/color][/b] Ansehen erhalten für die Zerstörung von: Rettungskapseln der Rebellenallianz',
      );
      expect(await source.getRepository(Message).countBy({ recipientId: (await noone()).id })).toBe(0);
      expect(await source.query(`SELECT count(*)::int AS n FROM game_events WHERE text LIKE '%Rettungskapseln von%'`)).toEqual([{ n: 1 }]);
    });

    it('costs five times the prestige when the pod is empty as well', async () => {
      const locationId = await galaxyLocation(3, 3);
      const pod = await launchedPod(locationId, 0);
      const attacker = await gunship(locationId);

      await app.get(CombatService).attack(attacker.id, pod.id, imperial.id);

      expect(await source.getRepository(User).findOneByOrFail({ id: imperial.id })).toMatchObject({ prestige: -100 });
      expect(await prestigeMessage(imperial.id)).toContain(
        '[b][color=red]-100[/color][/b] Ansehen erhalten für die Zerstörung von: Rettungskapseln der Rebellenallianz',
      );
    });

    it('can be held by a tractor beam', async () => {
      const locationId = await galaxyLocation(3, 3);
      const pod = await launchedPod(locationId, 1);
      const puller = await gunship(locationId);

      await expect(app.get(SpacecraftTractorService).activate(puller.id, imperial.id, pod.id)).resolves.toMatchObject({
        message: `Der Traktorstrahl wurde auf die ${pod.name} gerichtet`,
      });
      expect(await source.getRepository(Spacecraft).findOneByOrFail({ id: puller.id })).toMatchObject({ tractoredShipId: pod.id });
      expect(await source.getRepository(Message).countBy({ recipientId: (await noone()).id })).toBe(0);
    });

    it('is fired at by red alert when it enters a field', async () => {
      const locationId = await galaxyLocation(3, 3);
      const pod = await launchedPod(locationId, 1);
      const guard = await gunship(locationId, { alertState: AlertState.RED });
      const field = await source.getRepository(GalaxyField).findOneByOrFail({ layerId, cx: 3, cy: 3 });

      const outcome = await app.get(AlertReactionService).afterTransition({
        scope: 'GALAXY',
        fieldId: field.id,
        coordinate: { x: 3, y: 3 } as never,
        leader: pod,
        participants: [pod],
      });

      expect(outcome?.reports?.[0]?.outcome.destroyedShipIds).toEqual([pod.id]);
      expect(await source.getRepository(Spacecraft).existsBy({ id: pod.id })).toBe(false);
      expect(await source.getRepository(Spacecraft).existsBy({ id: guard.id })).toBe(true);
    });
  });

  it('drops PMs to Niemand', async () => {
    const messaging = app.get(MessagingService);
    const nobody = await noone();

    await messaging.sendFromPlayer(rebel.id, nobody.id, 'Hallo?', 'SHIP' as never);

    expect(await source.getRepository(Message).countBy({ recipientId: nobody.id })).toBe(0);
    await expect(messaging.send(rebel.id, nobody.id, 'Hallo?')).rejects.toThrow('Dieser Siedler existiert nicht');
  });

  it('accepts crew in exactly one place', async () => {
    const crew = await source.getRepository(Crew).save({ userId: rebel.id, name: 'A', type: CrewType.CREWMAN });
    await expect(
      source.getRepository(CrewAssignment).insert({ crewId: crew.id, userId: rebel.id, colonyId: null, spacecraftId: null, slot: null }),
    ).rejects.toThrow(/CHK_crew_assignments_single_location/);
  });
});
